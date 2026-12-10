import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { rawRequest } from '../../src/api/transport';

test('the browser request times out after headers when the response body stalls', { timeout: 5000 }, async (t) => {
  const native = window.otNative;
  delete window.otNative;
  t.after(() => { window.otNative = native; });

  let sentHeaders = false;
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{');
    sentHeaders = true;
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  await assert.rejects(
    rawRequest({ url: `http://127.0.0.1:${address.port}/api/v1/sync`, method: 'POST', headers: {} }, 500),
    { name: /^(AbortError|TimeoutError)$/ },
  );
  assert.ok(sentHeaders);
});
