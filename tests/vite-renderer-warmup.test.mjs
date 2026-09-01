import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { warmRendererGraph } from '../scripts/vite-renderer-warmup.mjs';

function withServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('No test server address.'));
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}/` });
    });
  });
}

test('cold renderer warmup fetches main module and transitive startup imports', async (t) => {
  const hits = [];
  const routes = new Map([
    ['/@vite/client', `export const ready = true;`],
    ['/src/main.js', `import React from '/node_modules/.vite/deps/react.js?v=abc'; import App from '/src/App.jsx'; import '/src/styles.css'; console.log(React, App);`],
    ['/src/App.jsx', `export { default } from '/src/View.jsx';`],
    ['/src/View.jsx', `export default function View(){ return null; }`],
    ['/node_modules/.vite/deps/react.js?v=abc', `export default {};`],
    ['/src/styles.css', `body{background:#000}`],
  ]);
  const { server, baseUrl } = await withServer((req, res) => {
    hits.push(req.url);
    const body = routes.get(req.url);
    if (body === undefined) { res.writeHead(404); res.end('missing'); return; }
    const js = !req.url.endsWith('.css');
    res.writeHead(200, { 'content-type': js ? 'application/javascript' : 'text/css' });
    res.end(body);
  });
  t.after(() => server.close());

  const result = await warmRendererGraph(baseUrl, { hardDeadlineMs: 4_000, moduleTimeoutMs: 1_000 });
  assert.ok(result.fetched >= 5);
  for (const expected of ['/@vite/client', '/src/main.js', '/src/App.jsx', '/src/View.jsx', '/node_modules/.vite/deps/react.js?v=abc', '/src/styles.css']) {
    assert.ok(hits.includes(expected), `expected warmup request ${expected}`);
  }
});

test('cold renderer warmup fails before Electron when the main entry cannot transform', async (t) => {
  const { server, baseUrl } = await withServer((req, res) => {
    if (req.url === '/@vite/client') { res.writeHead(200, { 'content-type': 'application/javascript' }); res.end('export {};'); return; }
    res.writeHead(500); res.end('transform failed');
  });
  t.after(() => server.close());
  await assert.rejects(() => warmRendererGraph(baseUrl, { hardDeadlineMs: 2_000, moduleTimeoutMs: 300 }), /renderer entry module did not finish/i);
});
