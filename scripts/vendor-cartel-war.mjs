/**
 * Vendors the CDN modules CARTEL WAR's import map points at, so the game runs
 * under the platform's `script-src 'self'` content security policy and does not
 * depend on jsdelivr being reachable while a match loads.
 *
 * Usage:
 *   node scripts/vendor-cartel-war.mjs <game-build-dir>
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const buildDir = process.argv[2];
if (!buildDir) {
  console.error('usage: node scripts/vendor-cartel-war.mjs <game-build-dir>');
  process.exit(1);
}

const CDN = 'https://cdn.jsdelivr.net/npm';
const THREE_VERSION = 'three@0.186.1';
const RAPIER_VERSION = '@dimforge/rapier3d-compat@0.21.0';

const seen = new Set();

async function fetchText(url, target) {
  if (seen.has(url)) return;
  seen.add(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const text = await res.text();
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, text);
  return text;
}

/** Bare specifiers resolved by the import map; everything relative is downloaded. */
function specifiers(code) {
  const out = [];
  const patterns = [
    /(?:^|\s)from\s*["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /(?:^|\s)import\s*["']([^"']+)["']/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(code))) out.push(match[1]);
  }
  return [...new Set(out)];
}

async function vendorThreeFile(remotePath, localRoot) {
  // remotePath is relative to the three package root, e.g. build/three.module.js
  const url = `${CDN}/${THREE_VERSION}/${remotePath}`;
  const target = path.join(localRoot, remotePath);
  const code = await fetchText(url, target);
  if (!code) return;
  for (const spec of specifiers(code)) {
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
    const next = path.posix.normalize(path.posix.join(path.posix.dirname(remotePath), spec));
    await vendorThreeFile(next.replace(/^\.\//, ''), localRoot);
  }
}

async function vendorRapier(localRoot) {
  const url = `${CDN}/${RAPIER_VERSION}/dist/rapier.mjs`;
  const target = path.join(localRoot, 'rapier.mjs');
  const code = await fetchText(url, target);
  for (const spec of specifiers(code)) {
    if (!spec.startsWith('.')) continue;
    const next = path.posix.normalize(path.posix.join('.', spec));
    await fetchText(`${CDN}/${RAPIER_VERSION}/dist/${next.replace(/^\.\//, '')}`, path.join(localRoot, next));
  }
}

const threeRoot = path.join(buildDir, 'vendor', 'three');
const rapierRoot = path.join(buildDir, 'vendor', 'rapier');

for (const entry of [
  'build/three.module.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/postprocessing/EffectComposer.js',
  'examples/jsm/postprocessing/RenderPass.js',
  'examples/jsm/postprocessing/UnrealBloomPass.js',
  'examples/jsm/postprocessing/OutputPass.js',
  'examples/jsm/utils/SkeletonUtils.js',
]) {
  await vendorThreeFile(entry, threeRoot);
}
await vendorRapier(rapierRoot);

const indexPath = path.join(buildDir, 'index.html');
let html = await fs.readFile(indexPath, 'utf8');
html = html
  .replace(/"three":\s*"[^"]+"/, '"three": "./vendor/three/build/three.module.js"')
  .replace(/"three\/addons\/":\s*"[^"]+"/, '"three/addons/": "./vendor/three/examples/jsm/"')
  .replace(/"@dimforge\/rapier3d-compat":\s*"[^"]+"/, '"@dimforge/rapier3d-compat": "./vendor/rapier/rapier.mjs"')
  .replace(/\s*<script[^>]+gstatic\.com\/pillowfort[^>]*><\/script>/i, '');
await fs.writeFile(indexPath, html);

console.log(`vendored ${seen.size} module files into ${path.relative(process.cwd(), buildDir)}`);

