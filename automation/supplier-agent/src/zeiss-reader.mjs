import { authenticationFields } from './browser-guards.mjs';
import { providerFor, recordingGate } from './config.mjs';

const provider = providerFor('zeiss');
const detailFields = {
  'Produto': 'product',
  'Tratamento': 'treatment',
  'Ponte, altura, aro, diagonal maior': 'frame_dimensions',
  'Distância naso-pupilar (DNP)': 'pupillary_distance',
  'Altura de montagem': 'fitting_height',
  'Material': 'frame_material',
  'Formato e referência': 'frame_shape_and_reference',
  'Espessura mínima': 'minimum_thickness',
};

export function normalizeZeissDetails({ orderText, reference, fields, eyeRows, account }, summary, expectedAccount) {
  if (expectedAccount && account !== expectedAccount.toUpperCase()) {
    const error = new Error('Conta ZEISS divergente.');
    error.code = 'account_mismatch';
    throw error;
  }
  const orderId = /\bPedido\s+(\d+)\b/i.exec(orderText)?.[1];
  if (orderId !== summary.supplier_id || reference.toUpperCase() !== summary.query_ref.toUpperCase()) {
    throw new Error('O comprovante ZEISS não corresponde à OS consultada.');
  }
  const clean = value => {
    const text = value?.trim();
    return text && text.length <= 180 && !/^(?:-|—|não informado)$/iu.test(text)
      && !/R\s*\$|@|\b(?:BRL|USD|EUR)\b/i.test(text) ? text : null;
  };
  const details = {};
  for (const [label, field] of Object.entries(detailFields)) {
    const value = clean(fields[label]);
    if (value) details[field] = value;
  }
  const prescription = {};
  for (const [eye, sphere, cylinder, axis, addition] of eyeRows) {
    if (eye !== 'OD' && eye !== 'OE') continue;
    if (Object.hasOwn(prescription, eye)) throw new Error('Olho duplicado no comprovante ZEISS.');
    prescription[eye] = Object.fromEntries(Object.entries({ sphere, cylinder, axis, addition })
      .filter(([, value]) => /^[+−-]?\d+(?:[.,]\d+)?°?$/u.test(value)));
  }
  return { ...summary, details, prescription };
}

/** O portal mostra etapas como "Surfaçagem" ou "Em produção na Alemanha", além de "Pedido ...". */
function isStage(value) {
  return Boolean(value) && value.length <= 100 && /^\p{L}[\p{L}\p{N}\s().,/-]*$/u.test(value)
    && !/^(?:OS|Pedido|Entrada|Entrega|Status|Ver detalhes|Família de lentes)\b:?\s*\d*$/iu.test(value);
}

export function readZeissSummary(headings, reference) {
  const matches = [];
  for (let index = 1; index < headings.length - 2; index += 1) {
    const os = /^OS\s+([\p{L}\p{N}-]+)$/iu.exec(headings[index]);
    if (os?.[1].toUpperCase() !== reference.toUpperCase()) continue;
    const supplierId = headings[index - 1];
    const status = headings[index + 1];
    const delivery = /^Entrega em:\s*(\d{2}\/\d{2}\/\d{4})$/iu.exec(headings[index + 2]);
    if (/^\d+$/.test(supplierId) && isStage(status) && delivery) {
      matches.push({ supplier_id: supplierId, last_stage: status, expected_delivery_raw: delivery[1] });
    }
  }
  if (matches.length !== 1) throw new Error('Pedido ZEISS não confirmado de forma única.');
  return matches[0];
}

export function readZeissDesktopSummary(cards, reference) {
  const matches = [];
  for (const { supplierId, lines } of cards) {
    const id = lines.find(line => /^Pedido:\s*\d+$/i.test(line))?.split(':')[1].trim();
    const os = lines.find(line => /^OS:/i.test(line))?.slice(3).trim();
    const label = lines.findIndex(line => /^STATUS:?$/i.test(line));
    const labelled = label >= 0 ? lines[label + 1] : undefined;
    const status = isStage(labelled) ? labelled : lines.find(line => /^Pedido [\p{L}\s]+$/iu.test(line));
    const delivery = lines.map(line => /^Entrega (?:até|em):\s*(\d{2}\/\d{2}\/\d{4})$/iu.exec(line)).find(Boolean);
    if (id === supplierId && os?.toUpperCase() === reference.toUpperCase() && status && delivery) {
      matches.push({ supplier_id: id, last_stage: status, expected_delivery_raw: delivery[1] });
    }
  }
  if (matches.length !== 1) throw new Error('Pedido ZEISS não confirmado de forma única.');
  return matches[0];
}

export async function readZeissOrder(page, reference, expectedAccount, isManualOpen = () => false, progress = () => {}) {
  progress('session');
  if (!/^[\p{L}\p{N}-]{1,40}$/u.test(reference)) throw new Error('Referência ZEISS inválida.');
  const url = new URL(page.url());
  const auth = await authenticationFields(page);
  if (url.pathname !== '/orders' || !recordingGate({
    currentUrl: url.href,
    provider,
    sensitiveInputVisible: auth.exposed > 0,
    humanConfirmed: true,
  }).ok) throw new Error('Abra Pedidos na sessão autenticada do Mais ZEISS.');

  if (isManualOpen()) throw new Error('Controle manual ativo.');
  progress('search');
  const search = page.locator('input[id="searchOrder"]:visible');
  await search.waitFor({ state: 'visible', timeout: 10000 });
  progress('filling_search');
  await search.fill(reference, { timeout: 10000 });
  progress('matching_card');
  await page.waitForFunction(ref => {
    const search = [...document.querySelectorAll('input[id="searchOrder"]')].find(input => input.getClientRects().length);
    if (search?.value.toUpperCase() !== ref) return false;
    return [...document.querySelectorAll('span, p, div, h2, strong, small, label')]
      .some(element => element.getClientRects().length && /^OS:?\s+(\S+)$/iu.exec(element.innerText.trim().replace(/\s+/g, ' '))?.[1].toUpperCase() === ref);
  }, reference.toUpperCase(), { timeout: 10000, polling: 250 });
  const cards = await page.locator('a[href^="/orders/"]:visible').evaluateAll(links => links.flatMap(link => {
    const supplierId = /^\/orders\/(\d+)$/.exec(link.getAttribute('href'))?.[1];
    if (!supplierId || link.innerText.trim() !== 'Ver detalhes') return [];
    for (let parent = link.parentElement; parent; parent = parent.parentElement) {
      if (parent.querySelectorAll('a[href^="/orders/"]').length !== 1) return [];
      const lines = parent.innerText.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (lines.some(line => /^OS:/i.test(line)) && lines.some(line => /^Entrega /i.test(line))) {
        return [{ supplierId, lines }];
      }
    }
    return [];
  }));
  const result = cards.length ? readZeissDesktopSummary(cards, reference) : readZeissSummary(
    await page.locator('h1:visible, h2:visible, h3:visible').evaluateAll(elements =>
      elements.filter(element => !element.parentElement.closest('h1,h2,h3'))
        .map(element => element.innerText.replace(/\s+/g, ' ').trim())
    ), reference
  );
  const summary = { provider: 'zeiss', query_ref: reference, ...result };
  const detailsUrl = new URL(`/orders/${summary.supplier_id}`, provider.url);
  if (isManualOpen()) throw new Error('Controle manual ativo.');
  progress('receipt');
  await page.goto(detailsUrl.href, { waitUntil: 'domcontentloaded', timeout: 15000 });
  const receipt = page.locator('#pdfConfirmacaoPedido');
  await receipt.waitFor({ state: 'visible', timeout: 10000 });
  if (page.url() !== detailsUrl.href) throw new Error('Rota do comprovante ZEISS divergente.');
  const details = await receipt.evaluate((root, labels) => {
    const text = node => node?.innerText?.replace(/\s+/g, ' ').trim() ?? '';
    const spans = [...root.querySelectorAll('span')];
    const valueOf = label => {
      const matches = spans.filter(span => text(span) === label);
      return matches.length === 1 ? text(matches[0].parentElement.nextElementSibling) : '';
    };
    const columns = ['Olho', 'Esférico', 'Cilíndrico', 'Eixo', 'Adição'];
    const header = [...root.querySelectorAll('div')].find(element =>
      element.children.length === columns.length
      && [...element.children].every((child, index) => text(child) === columns[index])
    );
    return {
      account: /\b(CN\d+)\s+Pedido\s+\d+\b/i.exec(text(root))?.[1]?.toUpperCase() ?? '',
      orderText: /\bPedido\s+\d+\b/i.exec(text(root))?.[0] ?? '',
      reference: valueOf('OS do cliente') || text(spans.find(span => text(span) === 'OS do cliente')?.nextElementSibling),
      fields: Object.fromEntries(labels.map(label => [label, valueOf(label)])),
      eyeRows: header ? [...header.parentElement.children].filter(row => row !== header)
        .map(row => [...row.children].map(text)).filter(row => row.length === columns.length) : [],
    };
  }, Object.keys(detailFields));
  if (isManualOpen()) throw new Error('Controle manual ativo.');
  progress('receipt_identity');
  return normalizeZeissDetails(details, summary, expectedAccount);
}
