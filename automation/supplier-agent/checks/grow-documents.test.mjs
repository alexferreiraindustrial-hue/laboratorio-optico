import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { prepareGrowDocuments } from '../src/grow-documents.mjs';

const origin = 'https://grownopticalpedidos.essilorluxottica.com';
const order = { supplierId: '20421', invoiceNumber: '91015', storeId: '99001', kind: 'garantia' };

function fixture(options = {}) {
  // Models the observed Grow UI and popup signals; no external portal or real IDs.
  const ctx = new EventEmitter(), events = [];
  ctx.newPage = async () => {
    let path, searched = false, value, checked, pendingPopup;
    const page = {
      goto: async url => { path = new URL(url).pathname; return { ok: () => true }; },
      url: () => origin + (options.signedOut ? '/auth/login' : path),
      context: () => ctx,
      getByRole: (role, { name }) => locator(role === 'heading' ? 'result' : name instanceof RegExp ? 'store' : name),
      locator, close: async () => { events.push(['close-search', path]); },
      waitForEvent: () => new Promise(resolve => { pendingPopup = resolve; }),
    };
    const popup = p => {
      const docPath = p === '/nfe' ? '/comprovantePDF/Visualizar' : '/espelhoPDF';
      const child = {
        waitForURL: async predicate => {
          if (!predicate(new URL(child.url()))) throw Error('wrong route');
        },
        url: () => origin + docPath,
        close: async () => { events.push(['close-pdf', p]); },
      };
      ctx.emit('response', {
        url: child.url, ok: () => true, frame: () => ({ page: () => child }),
        headers: () => ({ 'content-type': options.htmlAt === p ? 'text/html' : 'application/pdf' }),
        finished: async () => null,
      });
      pendingPopup(child);
    };
    function locator(key) {
      const count = () => {
        if (key === 'result') return Number(searched);
        if (key === 'store' && options.wrongStore) return 0;
        if (key === 'invoice-identity' && options.wrongInvoiceAt === path) return 0;
        if (key.includes('view_nfe') && options.ambiguousInvoice) return 2;
        if (key === 'GERAR ESPELHO' && options.noMirror) return 0;
        return 1;
      };
      return {
        filter: () => locator(key), first: () => locator(key),
        count: async () => count(),
        waitFor: async () => { if (!count()) throw new Error('missing'); },
        getByRole: page.getByRole,
        getByText: pattern => { assert(pattern.test(order.invoiceNumber)); return locator('invoice-identity'); },
        locator,
        fill: async text => { value = text; },
        inputValue: async () => value,
        click: async () => {
          if (key === 'PESQUISAR') { searched = true; events.push(['search', path, value]); }
          if (key.includes('view_nfe')) { events.push(['print-invoice']); popup(path); }
          if (key === 'GERAR ESPELHO') { events.push(['print-mirror', checked]); popup(path); }
        },
        check: async () => { checked = key.match(/value="([GD])"/)?.[1]; },
        isChecked: async () => !!checked && !options.kindNotSet,
      };
    }
    return page;
  };
  return { ctx, events };
}
for (const [kind, selected] of [['garantia', 'G'], ['devolucao', 'D']]) {
  test('pairs the same ID with only the selected ' + kind, async () => {
    const { ctx, events } = fixture();
    const docs = await prepareGrowDocuments(ctx, { ...order, kind });
    assert.equal(docs.kind, kind);
    assert.match(docs.invoice.url(), /\/comprovantePDF\/Visualizar$/);
    assert.match(docs.mirror.url(), /\/espelhoPDF$/);
    assert.deepEqual(events.filter(e => e[0] === 'search').map(e => e[2]), [order.supplierId, order.supplierId]);
    assert.deepEqual(events.filter(e => e[0] === 'print-mirror'), [['print-mirror', selected]]);
    assert.equal(ctx.listenerCount('response'), 0);
  });
}
test('rejects absent choice, unauthenticated and wrong store before portal actions', async () => {
  for (const [options, request, reason] of [
    [{}, { ...order, kind: undefined }, /grow_request_invalid/],
    [{ signedOut: true }, order, /grow_sign_in_or_navigation/],
    [{ wrongStore: true }, order, /grow_store_not_confirmed/],
  ]) {
    const { ctx, events } = fixture(options);
    await assert.rejects(prepareGrowDocuments(ctx, request), reason);
    assert(!events.some(e => e[0] === 'search'));
  }
});
test('withholds incorrect, ambiguous, incomplete and HTML results', async () => {
  for (const [options, reason] of [
    [{ wrongInvoiceAt: '/nfe' }, /grow_invoice_not_confirmed/],
    [{ ambiguousInvoice: true }, /grow_invoice_ambiguous/],
    [{ wrongInvoiceAt: '/espelhos' }, /grow_invoice_not_confirmed/],
    [{ kindNotSet: true }, /grow_document_kind_not_confirmed/],
    [{ htmlAt: '/espelhos' }, /grow_pdf_not_confirmed/],
  ]) {
    const { ctx, events } = fixture(options);
    await assert.rejects(prepareGrowDocuments(ctx, order), reason);
    if (events.some(e => e[0] === 'print-invoice')) assert(events.some(e => e[0] === 'close-pdf' && e[1] === '/nfe'));
    assert.equal(ctx.listenerCount('response'), 0);
  }
});