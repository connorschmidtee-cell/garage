import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREFIX = '/garage';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

export function resolveGaragePath(pathname) {
  let rel = pathname;
  if (rel === PREFIX) return path.join(root, 'index.html');
  if (!rel.startsWith(`${PREFIX}/`)) return null;
  rel = rel.slice(PREFIX.length + 1);
  try {
    rel = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const parts = rel.split('/').filter(Boolean);
  if (parts.some((part) => part === '.' || part === '..')) return null;
  return path.join(root, ...parts);
}

export function createGarageServer() {
  return http.createServer((req, res) => {
    if (!req.url || req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/') {
      res.writeHead(302, { Location: `${PREFIX}/` });
      res.end();
      return;
    }
    if (url.pathname === PREFIX) {
      res.writeHead(302, { Location: `${PREFIX}/` });
      res.end();
      return;
    }
    const file = resolveGaragePath(url.pathname);
    if (!file || !file.startsWith(`${root}${path.sep}`)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    let stat;
    try {
      stat = statSync(file);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  });
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const port = Number(process.env.PORT) || 4173;
  const server = createGarageServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`Garage http://127.0.0.1:${port}/garage/`);
  });
}
