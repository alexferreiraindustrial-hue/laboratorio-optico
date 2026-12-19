import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { documentRequest, prepareGrowDocuments } from './grow-documents.mjs';

export function createLookupLock() {
  let locked = false;
  return () => {
    if (locked) return null;
    locked = true;
    let released = false;
    return () => {
      if (!released) { released = true; locked = false; }
    };
  };
}

const port = 61788;
const host = '127.0.0.1';

const boot = String.raw`
const form = document.querySelector('form');
const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const clean = value => /^\d{1,20}$/.test(value ?? '') ? value : '';
const kind = params.get('kind');
form.elements.supplierId.value = clean(params.get('supplierId'));
form.elements.invoiceNumber.value = clean(params.get('invoiceNumber'));
if (kind === 'garantia' || kind === 'devolucao') form.elements.kind.value = kind;
form.addEventListener('submit', () => {
  form.querySelector('button').disabled = true;
});
`;

const panel = token => '<h1>Documentos da Grow</h1><p>Confira o pedido e o tipo. Os PDFs serão abertos no navegador do robô, sem imprimir automaticamente.</p>'
  + '<form method="post" action="/grow"><input type="hidden" name="csrf" value="' + token + '">'
  + '<label>ID do pedido <input name="supplierId" required pattern="[0-9]{1,20}" inputmode="numeric" readonly></label>'
  + '<label>Número da NF-e <input name="invoiceNumber" required pattern="[0-9]{1,20}" inputmode="numeric" readonly></label>'
  + '<label>Tipo de espelho <select name="kind" required><option value="">Escolher</option><option value="garantia">Garantia</option><option value="devolucao">Devolução</option></select></label>'
  + '<p>Se os campos não aparecerem, volte ao histórico e abra o robô a partir do pedido.</p><button>Confirmar e abrir os PDFs</button></form><script src="/grow.js"></script>';

function reply(res, status, body, js = false) {
  res.writeHead(status, {
    'Content-Type': js ? 'application/javascript; charset=utf-8' : 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(js ? body : '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Documentos Grow · Lab Gold</title><main>' + body + '</main></html>');
}

async function formBody(req) {
  const chunks = []; let length = 0;
  for await (const buffer of req) {
    length += buffer.length;
    if (length > 720) return null;
    chunks.push(buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

export async function startGrowLocalBridge({ context, storeId, prepare = prepareGrowDocuments, acquireLookup = createLookupLock(), listenPort = port }) {
  if (typeof storeId !== 'string' || !/^\d{1,20}$/.test(storeId)) throw Error('grow_store_not_configured');
  const tokens = new Map();
  let active = false, last = 0, localOrigin;
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 8192 }, async (req, res) => {
    try {
      if (!localOrigin || req.headers.host !== new URL(localOrigin).host || req.socket.remoteAddress !== host) return reply(res, 403, 'Acesso local somente.');
      if (req.method === 'GET' && req.url === '/grow.js') return reply(res, 200, boot, true);
      if (req.method === 'GET' && req.url === '/grow') {
        const now = Date.now();
        for (const [k, until] of tokens) if (until <= now) tokens.delete(k);
        if (tokens.size >= 32) return reply(res, 429, 'Muitas confirmações abertas.');
        const token = randomBytes(24).toString('base64url');
        tokens.set(token, now + 180_000);
        return reply(res, 200, panel(token));
      }
      if (req.method !== 'POST' || req.url !== '/grow') return reply(res, 404, 'Página não encontrada.');
      if (req.headers.origin !== localOrigin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
          || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] ?? '')) return reply(res, 403, 'Confirmação local necessária.');
      const body = await formBody(req);
      if (!body || [...body].length !== 4 || ['csrf','supplierId','invoiceNumber','kind'].some(key => body.getAll(key).length !== 1)) return reply(res, 400, 'Dados de confirmação inválidos.');
      const token = body.get('csrf');
      const tokenUntil = tokens.get(token);
      if (!tokenUntil || tokenUntil <= Date.now()) return reply(res, 403, 'Confirmação expirada. Volte ao histórico e tente de novo.');
      tokens.delete(token);
      if (active || Date.now() - last < 12_000) return reply(res, 429, 'Já existe uma consulta recente. Aguarde e tente pelo histórico.');
      let request;
      try {
        request = documentRequest({ storeId, supplierId: body.get('supplierId'), invoiceNumber: body.get('invoiceNumber'), kind: body.get('kind') });
      } catch { return reply(res, 400, 'Confira o ID, o número da nota e o tipo.'); }
      const releaseLookup = acquireLookup();
      if (!releaseLookup) return reply(res, 429, 'O robô está consultando a Grow. Volte ao histórico e tente de novo em instantes.');
      active = true;
      last = Date.now();
      try {
        const result = await prepare(context, request);
        await result.mirror.bringToFront().catch(() => {});
        return reply(res, 200, '<h1>Nota e espelho abertos</h1><p>As duas abas estão no navegador do robô. Confira os documentos antes de imprimir.</p>');
      } catch {
        return reply(res, 422, '<h1>Documentos não confirmados</h1><p>Confira se a Grow está logada na loja correta. Se continuar, use os atalhos manuais do histórico.</p>');
      } finally { releaseLookup(); active = false; }
    } catch { if (!res.headersSent && !res.destroyed) reply(res, 500, 'Não foi possível consultar os documentos.'); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, host, () => {
      localOrigin = 'http://' + host + ':' + server.address().port;
      server.off('error', reject);
      resolve();
    });
  });
  return server;
}
