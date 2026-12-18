import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../icons');

const BG = [36, 31, 27, 255];
const DOOR = [244, 239, 230, 255];
const AMBER = [227, 154, 86, 255];
const GROOVE = [36, 31, 27, 255];

function crc32(buffer) {
  let crc = ~0;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const start = y * (width * 4 + 1);
    raw[start] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width * 4, width * 4).copy(raw, start + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function inRoundRect(u, v, x, y, w, h, r) {
  const cx = Math.min(Math.max(u, x + r), x + w - r);
  const cy = Math.min(Math.max(v, y + r), y + h - r);
  const dx = u - cx;
  const dy = v - cy;
  return dx * dx + dy * dy <= r * r;
}

function sample(u, v, maskable) {
  const doorW = maskable ? 0.42 : 0.56;
  const doorH = maskable ? 0.5 : 0.66;
  const x = 0.5 - doorW / 2;
  const y = 0.5 - doorH / 2 + (maskable ? 0.01 : 0.02);
  const radius = Math.min(doorW, doorH) * 0.08;
  if (!inRoundRect(u, v, x, y, doorW, doorH, radius)) return BG;
  const transom = y + doorH * 0.22;
  if (v <= transom) return AMBER;
  const grooves = [0.42, 0.6, 0.78];
  const left = x + doorW * 0.14;
  const right = x + doorW * 0.86;
  const thickness = doorH * 0.035;
  for (const stop of grooves) {
    const gy = y + doorH * stop;
    if (v >= gy && v <= gy + thickness && u >= left && u <= right) return GROOVE;
  }
  return DOOR;
}

function draw(size, maskable) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  const samples = 4;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const color = sample((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size, maskable);
          r += color[0];
          g += color[1];
          b += color[2];
          a += color[3];
        }
      }
      const count = samples * samples;
      const index = (y * size + x) * 4;
      pixels[index] = Math.round(r / count);
      pixels[index + 1] = Math.round(g / count);
      pixels[index + 2] = Math.round(b / count);
      pixels[index + 3] = Math.round(a / count);
    }
  }
  return encodePng(size, size, pixels);
}

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="7" fill="#241f1b"/>
  <rect x="8" y="6.5" width="16" height="19" rx="2.2" fill="#f4efe6"/>
  <rect x="8" y="6.5" width="16" height="5" rx="2.2" fill="#e39a56"/>
  <rect x="8" y="9.4" width="16" height="2.1" fill="#e39a56"/>
  <rect x="10.2" y="14" width="11.6" height="1.3" rx="0.4" fill="#241f1b"/>
  <rect x="10.2" y="17.6" width="11.6" height="1.3" rx="0.4" fill="#241f1b"/>
  <rect x="10.2" y="21.2" width="11.6" height="1.3" rx="0.4" fill="#241f1b"/>
</svg>
`;

mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'favicon.svg'), svg);
writeFileSync(path.join(outDir, 'icon-192.png'), draw(192, false));
writeFileSync(path.join(outDir, 'icon-512.png'), draw(512, false));
writeFileSync(path.join(outDir, 'icon-maskable-192.png'), draw(192, true));
writeFileSync(path.join(outDir, 'icon-maskable-512.png'), draw(512, true));
writeFileSync(path.join(outDir, 'apple-touch-icon.png'), draw(180, false));
console.log('Wrote garage icons');
