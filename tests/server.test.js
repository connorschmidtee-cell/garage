import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createGarageServer } from '../scripts/serve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('local /garage server', () => {
  it('serves the Pages root and refuses paths outside it', async () => {
    const server = createGarageServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    try {
      const rootResponse = await fetch(`${base}/`, { redirect: 'manual' });
      assert.equal(rootResponse.status, 302);
      assert.equal(rootResponse.headers.get('location'), '/garage/');

      const page = await fetch(`${base}/garage/`);
      assert.equal(page.status, 200);
      assert.match(page.headers.get('content-type'), /text\/html/);
      const html = await page.text();
      assert.match(html, /<title>Garage<\/title>/);
      assert.match(html, /href="\.\/manifest\.webmanifest"/);

      const swSource = readFileSync(path.join(root, 'sw.js'), 'utf8');
      const assets = [...swSource.matchAll(/"(\.\/[^"]+)"/g)].map((match) => match[1]);
      for (const asset of assets) {
        if (asset === './') continue;
        const response = await fetch(`${base}/garage/${asset.slice(2)}`);
        assert.equal(response.status, 200, asset);
        await response.arrayBuffer();
      }

      const css = await fetch(`${base}/garage/css/app.css`);
      assert.match(css.headers.get('content-type'), /text\/css/);
      const manifest = await fetch(`${base}/garage/manifest.webmanifest`);
      assert.match(manifest.headers.get('content-type'), /manifest\+json/);
      const script = await fetch(`${base}/garage/js/app.js`);
      assert.match(script.headers.get('content-type'), /javascript/);

      const slipped = await fetch(`${base}/garage/%2e%2e/package.json`);
      assert.notEqual(slipped.status, 200);
      assert.doesNotMatch(await slipped.text(), /"private"/);

      const posted = await fetch(`${base}/garage/`, { method: 'POST' });
      assert.equal(posted.status, 405);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  });
});
