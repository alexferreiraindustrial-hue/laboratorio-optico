import assert from 'node:assert/strict';
import { test, onTestFinished } from 'vitest';
import { createLookupLock, startGrowLocalBridge } from '../src/grow-documents-local.mjs';

test('accepts only explicit same-origin confirmation, once; no documents served over HTTP', async () => {
  const selected = [];
  const server = await startGrowLocalBridge({ context: {}, storeId: '77701', listenPort: 0,
    prepare: async (_context, request) => {
      selected.push(request);
      return { mirror: { bringToFront: async () => {} } };
    } });
  onTestFinished(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  const panel = await fetch(url + '/grow');
  assert.equal(panel.status, 200);
  assert.match(panel.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const token = (await panel.text()).match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal(selected.length, 0);
  const body = new URLSearchParams({ csrf: token, kind: 'devolucao', supplierId: '55502', invoiceNumber: '77712' });
  const submit = origin => fetch(url + '/grow', { method: 'POST', headers: { origin }, body });
  assert.equal((await submit('https://example.invalid')).status, 403);
  assert.equal(selected.length, 0);
  const done = await submit(url);
  assert.equal(done.status, 200);
  assert.match(await done.text(), /Nota e espelho abertos/);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].portalKind, 'D');
  assert.equal(selected[0].storeId, '77701');
  assert.equal((await submit(url)).status, 403);
  assert.equal((await fetch(url + '/download')).status, 404);
});
test('status e documentos não podem consultar em paralelo', () => {
  const acquire = createLookupLock(), first = acquire();
  assert.equal(acquire(), null);
  first();
  const second = acquire();
  first(); // A liberação duplicada não destrava o trabalho posterior.
  assert.equal(acquire(), null);
  second();
  assert.equal(typeof acquire(), 'function');
});
