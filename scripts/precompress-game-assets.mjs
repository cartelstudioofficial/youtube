#!/usr/bin/env node
// Pre-compress static game files (`.br` / `.gz` sidecars) at image build time.
//
// The game content server can compress on the fly, but on a small free-tier
// container compressing tens of megabytes of GLB/JS with brotli for the first
// player after every deploy or cold start adds tens of seconds to load time.
// Writing sidecars once during `docker build` removes that cost at runtime.
//
// Usage: node scripts/precompress-game-assets.mjs [storage/games]
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const brotliAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const root = path.resolve(process.argv[2] ?? 'storage/games');
const EXTS = new Set(['.js', '.mjs', '.css', '.json', '.svg', '.txt', '.glb', '.gltf', '.wav']);
const MIN_BYTES = 1024;

async function collect(dir, out) {
  let items;
  try {
    items = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const item of items) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      await collect(full, out);
    } else if (item.isFile()) {
      const ext = path.extname(item.name).toLowerCase();
      if (EXTS.has(ext)) out.push(full);
    }
  }
}

async function freshSidecar(srcStat, sidecar) {
  try {
    const stat = await fsp.stat(sidecar);
    // Allow tiny timestamp skew from image layers.
    return stat.isFile() && stat.size > 0 && stat.mtimeMs + 1000 >= srcStat.mtimeMs;
  } catch {
    return false;
  }
}

async function compressOne(file) {
  const stat = await fsp.stat(file);
  if (stat.size < MIN_BYTES) return { files: 0, raw: 0, out: 0 };
  const brFile = `${file}.br`;
  const gzFile = `${file}.gz`;
  const needBr = !(await freshSidecar(stat, brFile));
  const needGz = !(await freshSidecar(stat, gzFile));
  if (!needBr && !needGz) return { files: 0, raw: 0, out: 0 };

  const body = await fsp.readFile(file);
  let out = 0;
  if (needBr) {
    const br = await brotliAsync(body, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length,
      },
    });
    await fsp.writeFile(brFile, br);
    out += br.length;
  }
  if (needGz) {
    const gz = await gzipAsync(body, { level: 7 });
    await fsp.writeFile(gzFile, gz);
    out += gz.length;
  }
  return { files: 1, raw: body.length, out };
}

async function main() {
  if (!fs.existsSync(root)) {
    console.log(`[precompress] ${root} not found, skipping`);
    return;
  }
  const files = [];
  await collect(root, files);
  files.sort();

  let done = 0;
  let raw = 0;
  let out = 0;
  const started = Date.now();
  const queue = [...files];
  const worker = async () => {
    for (;;) {
      const file = queue.shift();
      if (!file) return;
      try {
        const result = await compressOne(file);
        done += result.files;
        raw += result.raw;
        out += result.out;
      } catch (error) {
        console.warn(`[precompress] skipped ${path.relative(root, file)}: ${error.message}`);
      }
    }
  };
  // Keep memory bounded on small build machines.
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `[precompress] ${done} file(s) from ${(raw / 1048576).toFixed(1)} MB -> ${(out / 1048576).toFixed(1)} MB (br+gz) in ${secs}s`,
  );
}

await main();
