// On-demand PDF pairing. No worker queue, credential handling, disk or server upload.
const origin = 'https://grownopticalpedidos.essilorluxottica.com';
const types = new Map([['garantia', 'G'], ['devolucao', 'D']]);
const digits = value => typeof value === 'string' && /^\d{1,20}$/.test(value);
const shown = { timeout: 9_000 };

function stop(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

export function documentRequest({ supplierId, invoiceNumber, storeId, kind } = {}) {
  if (!digits(supplierId) || !digits(invoiceNumber) || !digits(storeId) || !types.has(kind)) stop('grow_request_invalid');
  return { supplierId, invoiceNumber, storeId, kind, portalKind: types.get(kind) };
}

async function unique(locator, code) {
  try { await locator.first().waitFor({ state: 'visible', ...shown }); } catch { stop(code); }
  if (await locator.count() !== 1) stop(code);
  return locator;
}

async function verifyStore(page, storeId, path) {
  const url = new URL(page.url());
  if (url.origin !== origin || url.pathname !== path) stop('grow_sign_in_or_navigation');
  const store = new RegExp('^Loja:\\s*' + storeId + '\\s*-', 'i');
  await unique(page.getByRole('link', { name: store }).filter({ visible: true }), 'grow_store_not_confirmed');
}

async function lookUp(page, path, filter, input, request) {
  const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 20_000 });
  if (!response?.ok()) stop('grow_sign_in_or_navigation');
  await verifyStore(page, request.storeId, path);
  const output = page.getByRole('heading', { name: 'Resultado da Consulta', exact: true }).filter({ visible: true });
  if (await output.count()) stop('grow_result_already_present');
  await (await unique(page.getByRole('link', { name: filter, exact: true }).filter({ visible: true }), 'grow_search_unconfirmed')).click(shown);
  const field = await unique(page.locator(input).filter({ visible: true }), 'grow_search_unconfirmed');
  await field.fill(request.supplierId, shown);
  if (await field.inputValue(shown) !== request.supplierId) stop('grow_search_unconfirmed');
  await (await unique(page.getByRole('link', { name: 'PESQUISAR', exact: true }).filter({ visible: true }), 'grow_search_unconfirmed')).click(shown);
  await unique(output, 'grow_no_confirmed_result');
  await verifyStore(page, request.storeId, path);
  if (await field.inputValue(shown) !== request.supplierId) stop('grow_search_unconfirmed');
  const resultScope = page.locator('#Conteudo');
  // The already-known invoice number must be visible in the new result.
  // Do not fall back to choosing the first row, or to the ID echoed in the search box.
  const expected = new RegExp('^(?:(?:NF-?e|N[úu]mero\\s+(?:da\\s+)?nota|Nota(?:\\s+fiscal)?)\\s*[:#-]?\\s*)?' + request.invoiceNumber + '$', 'i');
  const matches = resultScope.getByText(expected).filter({ visible: true });
  try { await matches.first().waitFor({ state: 'visible', ...shown }); } catch { stop('grow_invoice_not_confirmed'); }
  return resultScope;
}

function isExpectedViewer(value, pathname) {
  try {
    const url = new URL(value);
    return url.origin === origin && url.pathname === pathname;
  } catch { return false; }
}

async function openViewer(page, action, path) {
  const context = page.context();
  const responses = [];
  const record = response => {
    if (isExpectedViewer(response.url(), path)) responses.push(response);
  };
  context.on('response', record);
  let popup;
  try {
    const waiting = page.waitForEvent('popup', { timeout: 12_000 });
    try { [, popup] = await Promise.all([action(), waiting]); } catch (error) {
      // Also close any popup created before a Playwright action error.
      popup = await waiting.catch(() => null);
      throw error;
    }
    await popup.waitForURL(url => isExpectedViewer(url.href, path), { timeout: 12_000 });
    const result = responses.find(response => {
      try {
        return response.frame().page() === popup && response.ok()
          && (response.headers()['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/pdf';
      } catch { return false; }
    });
    if (!result || await result.finished() !== null || !isExpectedViewer(popup.url(), path)) stop('grow_pdf_not_confirmed');
    return popup;
  } catch {
    await popup?.close().catch(() => {});
    stop('grow_pdf_not_confirmed');
  } finally { context.off('response', record); }
}

export async function prepareGrowDocuments(context, input) {
  const request = documentRequest(input);
  const scratch = [], pdfs = [];
  try {
    const invoicePage = await context.newPage();
    scratch.push(invoicePage);
    const invoice = await lookUp(invoicePage, '/nfe', 'ID PEDIDO', '#IDPedido', request);
    const print = await unique(invoice.locator('a#view_nfe[data-original-title="Imprimir NF-e"]').filter({ visible: true }), 'grow_invoice_ambiguous');
    await verifyStore(invoicePage, request.storeId, '/nfe');
    pdfs.push(await openViewer(invoicePage, () => print.click(shown), '/comprovantePDF/Visualizar'));

    const mirrorPage = await context.newPage();
    scratch.push(mirrorPage);
    const mirror = await lookUp(mirrorPage, '/espelhos', 'ID', '#NumeroId', request);
    const option = await unique(mirror.locator('input[name="Radio_Status"][value="' + request.portalKind + '"]').filter({ visible: true }), 'grow_document_kind_missing');
    await option.check(shown);
    if (!await option.isChecked()) stop('grow_document_kind_not_confirmed');
    const generate = await unique(mirror.getByRole('link', { name: 'GERAR ESPELHO', exact: true }).filter({ visible: true }), 'grow_mirror_ambiguous');
    await verifyStore(mirrorPage, request.storeId, '/espelhos');
    pdfs.push(await openViewer(mirrorPage, () => generate.click(shown), '/espelhoPDF'));
    return { invoice: pdfs[0], mirror: pdfs[1], kind: request.kind };
  } catch (error) {
    await Promise.all(pdfs.map(page => page.close().catch(() => {})));
    // Don't relay portal URLs, pages, invoice fields or exception text.
    stop(typeof error?.code === 'string' && /^grow_[a-z_]+$/.test(error.code) ? error.code : 'grow_portal_unconfirmed');
  } finally {
    await Promise.all(scratch.map(page => page.close().catch(() => {})));
  }
}
