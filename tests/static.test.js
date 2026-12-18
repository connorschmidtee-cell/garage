import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return readFileSync(path.join(root, rel), 'utf8');
}

function precache(source) {
  const start = source.indexOf('const ASSETS = [');
  const end = source.indexOf('];', start);
  return [...source.slice(start, end).matchAll(/"(\.\/[^"]*)"/g)].map((match) => match[1]);
}

describe('static GitHub Pages shell', () => {
  it('keeps the app local, relative, and free of runtime hosts', () => {
    const html = read('index.html');
    const files = ['index.html', 'css/app.css', 'js/app.js', 'js/calc.js', 'js/db.js', 'js/starters.js', 'js/theme-boot.js', 'sw.js', 'manifest.webmanifest', 'icons/favicon.svg'];
    const allow = new Set(['http://www.w3.org/2000/svg']);
    for (const file of files) {
      const source = read(file);
      const urls = source.match(/https?:\/\/[^\s"'`)]+/g) || [];
      for (const url of urls) assert.ok(allow.has(url), `${file} references ${url}`);
    }
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
    assert.doesNotMatch(html, /\sstyle=/);
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const ref = match[1];
      assert.ok(ref.startsWith('./') || ref.startsWith('#'), ref);
      if (ref.startsWith('./')) assert.ok(readFileSync(path.join(root, ref.slice(2))).length > 0, ref);
    }
    assert.match(read('js/app.js'), /register\('\.\/sw\.js', \{ scope: '\.\/' \}\)/);
    assert.match(read('js/db.js'), /export const DB_NAME = 'garage'/);
    assert.ok(readFileSync(path.join(root, '.nojekyll')).length >= 0);

    const manifest = JSON.parse(read('manifest.webmanifest'));
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    assert.equal(manifest.display, 'standalone');
    for (const icon of manifest.icons) {
      assert.ok(icon.src.startsWith('./'));
      assert.ok(readFileSync(path.join(root, icon.src.slice(2))).length > 32);
    }

    const assets = precache(read('sw.js'));
    assert.ok(assets.includes('./'));
    assert.ok(assets.includes('./index.html'));
    assert.ok(assets.includes('./js/calc.js'));
    for (const asset of assets) {
      if (asset === './') continue;
      assert.ok(readFileSync(path.join(root, asset.slice(2))).length > 0, asset);
    }
  });

  it('ships square PNG icons at the manifest sizes', () => {
    const expected = {
      'icons/icon-192.png': 192,
      'icons/icon-512.png': 512,
      'icons/icon-maskable-192.png': 192,
      'icons/icon-maskable-512.png': 512,
      'icons/apple-touch-icon.png': 180,
    };
    for (const [file, size] of Object.entries(expected)) {
      const bytes = readFileSync(path.join(root, file));
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(bytes.readUInt32BE(16), size);
      assert.equal(bytes.readUInt32BE(20), size);
    }
  });
});
