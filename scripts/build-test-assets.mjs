// Generates deterministic upload fixtures used by the Playwright suite:
// a real PNG cover/banner, an invalid build (executable + no entry point) and a
// ZIP that attempts path traversal. Run with `node scripts/build-test-assets.mjs`.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'fixtures', 'test-assets');
fs.mkdirSync(out, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = -1;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function png(width, height, top, bottom) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const offset = y * (width * 3 + 1);
    raw[offset] = 0;
    const mix = y / Math.max(1, height - 1);
    const r = Math.round(top[0] + (bottom[0] - top[0]) * mix);
    const g = Math.round(top[1] + (bottom[1] - top[1]) * mix);
    const b = Math.round(top[2] + (bottom[2] - top[2]) * mix);
    for (let x = 0; x < width; x += 1) {
      const at = offset + 1 + x * 3;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.writeFileSync(path.join(out, 'cover.png'), png(960, 600, [42, 34, 51], [120, 85, 199]));
fs.writeFileSync(path.join(out, 'banner.png'), png(1280, 540, [23, 21, 29], [76, 51, 144]));

const bad = new AdmZip();
bad.addFile('evil.exe', Buffer.from('MZ fake executable'));
bad.addFile('notes.txt', Buffer.from('no entry point here'));
bad.writeZip(path.join(out, 'bad-build.zip'));

const traversal = new AdmZip();
traversal.addFile('index.html', Buffer.from('<!doctype html><title>escape</title>'));
traversal.addFile('../../escaped.html', Buffer.from('<h1>escaped</h1>'));
traversal.writeZip(path.join(out, 'traversal-build.zip'));

console.log(`[test-assets] wrote upload fixtures to ${out}`);
