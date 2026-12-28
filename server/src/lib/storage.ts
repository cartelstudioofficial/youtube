import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { config } from '../config.js';

export const dirs = {
  assets: path.join(config.storageDir, 'assets'),
  packages: path.join(config.storageDir, 'packages'),
  submissions: path.join(config.storageDir, 'submissions'),
  games: path.join(config.storageDir, 'games'),
  private: path.join(config.storageDir, 'private'),
  controllers: path.join(config.storageDir, 'controllers'),
};

export async function ensureStorage(): Promise<void> {
  await Promise.all(Object.values(dirs).map((dir) => fs.mkdir(dir, { recursive: true })));
}

export interface ImageInfo {
  ext: 'png' | 'jpg' | 'gif' | 'webp' | 'svg';
  mime: string;
}

const MIME_BY_EXT: Record<ImageInfo['ext'], string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

export function imageMime(ext: string): string {
  return MIME_BY_EXT[(ext.replace('.', '') as ImageInfo['ext']) ?? 'png'] ?? 'application/octet-stream';
}

export function validateImage(buffer: Buffer, originalName: string): ImageInfo {
  if (buffer.length === 0) throw new Error('Image file is empty.');
  if (buffer.length > config.uploads.maxImageBytes) throw new Error('Image is larger than the 6 MB limit.');
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return { ext: 'gif', mime: 'image/gif' };
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  const head = buffer.subarray(0, 2048).toString('utf8').trimStart();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    const text = buffer.toString('utf8');
    const lowered = text.toLowerCase();
    const forbidden = ['<script', 'javascript:', '<foreignobject', 'onload=', 'onerror=', 'onclick=', '<iframe'];
    if (forbidden.some((needle) => lowered.includes(needle))) {
      throw new Error('SVG contains active content. Upload a PNG, JPEG or WebP image instead.');
    }
    if (/href\s*=\s*["']\s*(?:https?:)?\/\//i.test(text) || /xlink:href\s*=\s*["']\s*(?:https?:)?\/\//i.test(text)) {
      throw new Error('SVG references external resources. Upload a PNG, JPEG or WebP image instead.');
    }
    return { ext: 'svg', mime: 'image/svg+xml' };
  }
  if (/\.svg$/i.test(originalName)) {
    throw new Error('File is not a valid SVG image.');
  }
  throw new Error('Images must be PNG, JPEG, GIF, WebP or SVG.');
}

export async function saveImage(buffer: Buffer, prefix: string): Promise<string> {
  const info = validateImage(buffer, 'upload');
  const key = `${prefix}-${crypto.randomUUID()}.${info.ext}`;
  await fs.writeFile(path.join(dirs.assets, key), buffer);
  return key;
}

export async function writeAssetFile(key: string, buffer: Buffer): Promise<void> {
  const file = path.join(dirs.assets, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buffer);
}

export async function removeKey(key: string): Promise<void> {
  await fs.rm(path.join(dirs.assets, key), { force: true });
}

export function assetUrl(key: string): string {
  // Served under /media rather than /assets: in single-origin deployments
  // /assets is the web app's own bundle directory, so covers must not collide.
  return `${config.gameOrigin}/media/${encodeURIComponent(key)}`;
}

export async function savePackage(buffer: Buffer, id: string): Promise<string> {
  const key = `${id}.zip`;
  await fs.writeFile(path.join(dirs.packages, key), buffer);
  return key;
}

export async function readPackage(key: string): Promise<Buffer> {
  return fs.readFile(path.join(dirs.packages, path.basename(key)));
}

export async function savePrivateSource(buffer: Buffer, id: string): Promise<string> {
  const key = `${id}-source.zip`;
  await fs.mkdir(path.join(dirs.private, 'source'), { recursive: true });
  await fs.writeFile(path.join(dirs.private, 'source', key), buffer);
  return key;
}

// ---------------------------------------------------------------------------
// Game package validation
// ---------------------------------------------------------------------------

const ALLOWED_EXTENSIONS = new Set([
  '.html', '.htm', '.js', '.mjs', '.css', '.wasm', '.json', '.txt', '.xml', '.csv', '.map',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp', '.avif',
  '.mp3', '.ogg', '.wav', '.m4a', '.aac', '.mp4', '.webm', '.ogv',
  '.glb', '.gltf', '.bin', '.data', '.unityweb', '.mem', '.symbols', '.bundle', '.ktx2', '.basis', '.hdr',
  '.woff', '.woff2', '.ttf', '.otf', '.fnt', '.atlas',
  '.br', '.gz', '.pak', '.res', '.pck', '.wasm2',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.com', '.msi', '.scr', '.ps1', '.psm1', '.sh', '.bash', '.zsh',
  '.php', '.phtml', '.asp', '.aspx', '.jsp', '.jspx', '.cgi', '.pl', '.py', '.rb', '.jar', '.class',
  '.so', '.dylib', '.node', '.vbs', '.vbe', '.jsx', '.ts', '.tsx', '.env', '.sql', '.war', '.ear',
]);

export interface PackageFile {
  name: string;
  size: number;
  compressedSize: number;
}

export interface PackageValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  checks: { name: string; ok: boolean; message: string }[];
  entryFile: string;
  files: PackageFile[];
  totalBytes: number;
  entryCount: number;
  checksum: string;
}

export function normalizeEntryPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function isUnsafeEntryPath(name: string): boolean {
  if (!name || name.includes('\u0000')) return true;
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return true;
  if (name.split('/').some((segment) => segment === '..')) return true;
  if (name.includes('\\')) return true;
  return false;
}

export function validateGamePackage(buffer: Buffer, requestedEntry?: string): PackageValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const checks: { name: string; ok: boolean; message: string }[] = [];
  const files: PackageFile[] = [];
  const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
  let entryCount = 0;
  let totalBytes = 0;
  const entryFile = normalizeEntryPath(requestedEntry?.trim() || 'index.html');
  const seen = new Set<string>();

  const addCheck = (name: string, ok: boolean, message: string) => {
    checks.push({ name, ok, message });
    if (!ok) errors.push(message);
  };

  addCheck('zip_format', true, 'Package is a readable ZIP archive.');

  let zip: AdmZip;
  try {
    zip = new AdmZip(buffer);
  } catch {
    addCheck('zip_format', false, 'The upload is not a valid ZIP archive.');
    return { ok: false, errors, warnings, checks, entryFile, files, totalBytes, entryCount, checksum };
  }

  let entries: AdmZip.IZipEntry[];
  try {
    entries = zip.getEntries();
  } catch {
    addCheck('zip_structure', false, 'The ZIP central directory is malformed.');
    return { ok: false, errors, warnings, checks, entryFile, files, totalBytes, entryCount, checksum };
  }

  if (!entryFile.toLowerCase().endsWith('.html') && !entryFile.toLowerCase().endsWith('.htm')) {
    addCheck('entry_point', false, 'The entry file must be an HTML file such as index.html.');
  }
  if (isUnsafeEntryPath(entryFile) || entryFile === '') {
    addCheck('entry_point', false, 'The configured entry file path is not safe.');
  }

  if (entries.length === 0) {
    addCheck('zip_structure', false, 'The ZIP archive is empty.');
  }
  if (entries.length > config.uploads.maxEntries) {
    addCheck('entry_count', false, `The archive has too many files (limit ${config.uploads.maxEntries}).`);
  }

  let hasEntry = false;
  let entryHtml = '';

  for (const entry of entries) {
    const original = entry.entryName;
    const name = normalizeEntryPath(original);
    if (entry.isDirectory) continue;
    if (name.startsWith('__MACOSX/') || name.endsWith('.DS_Store') || name === 'Thumbs.db') {
      warnings.push(`Ignored system metadata file: ${name}`);
      continue;
    }
    entryCount += 1;
    if (isUnsafeEntryPath(name)) {
      errors.push(`Unsafe path in archive: ${name}`);
      continue;
    }
    if (seen.has(name)) {
      errors.push(`Duplicate file path in archive: ${name}`);
      continue;
    }
    seen.add(name);

    const ext = path.extname(name).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      errors.push(`File type not allowed in a game build: ${name}`);
      continue;
    }
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      errors.push(`Unsupported file type "${ext || '(none)'}" in ${name}. Only browser game assets are accepted.`);
      continue;
    }

    const size = entry.header.size;
    const compressedSize = entry.header.compressedSize;
    if ((entry.header.flags & 0x1) !== 0) {
      errors.push(`Encrypted ZIP entries are not supported: ${name}`);
      continue;
    }
    if (size > config.uploads.maxEntryBytes) {
      errors.push(`File exceeds the 80 MB per-file limit: ${name}`);
      continue;
    }
    if (size > 1024 * 1024 && compressedSize > 0 && size / compressedSize > config.uploads.maxCompressionRatio) {
      errors.push(`Suspicious compression ratio for ${name}. The archive may be a ZIP bomb.`);
      continue;
    }
    totalBytes += size;
    files.push({ name, size, compressedSize });

    if (name === entryFile) {
      hasEntry = true;
      try {
        entryHtml = entry.getData().toString('utf8');
      } catch {
        errors.push('The configured entry file could not be read from the archive.');
      }
    }
  }

  if (totalBytes > config.uploads.maxExtractedBytes) {
    errors.push('The extracted build exceeds the 300 MB limit.');
  }
  if (entryCount > config.uploads.maxEntries) {
    errors.push(`Too many files after ignoring metadata (limit ${config.uploads.maxEntries}).`);
  }
  const compressedTotal = buffer.length || 1;
  if (totalBytes > 50 * 1024 * 1024 && totalBytes / compressedTotal > 150) {
    errors.push('Archive compression ratio is suspiciously high. The upload was rejected as a possible ZIP bomb.');
  }

  addCheck('path_safety', !errors.some((e) => e.includes('path') || e.includes('Unsafe') || e.includes('Duplicate')),
    errors.some((e) => /Unsafe path|Duplicate file/.test(e))
      ? 'Archive contains unsafe or duplicate paths.'
      : 'All archive paths are safe.');
  addCheck('file_types', !errors.some((e) => /File type|Unsupported file/.test(e)),
    errors.some((e) => /File type|Unsupported file/.test(e))
      ? 'Archive contains disallowed file types.'
      : 'All files use allowed browser asset types.');
  addCheck('size_limits', !errors.some((e) => /limit|ZIP bomb|ratio|exceeds/i.test(e)),
    errors.some((e) => /limit|ZIP bomb|ratio|exceeds/i.test(e))
      ? 'Archive exceeds size or compression limits.'
      : `Archive size is within limits (${(buffer.length / 1024 / 1024).toFixed(1)} MB compressed, ${(totalBytes / 1024 / 1024).toFixed(1)} MB unpacked).`);

  if (!hasEntry) {
    addCheck('entry_point', false, `Entry file "${entryFile}" was not found in the package.`);
  } else {
    addCheck('entry_point', true, `Entry file "${entryFile}" found.`);
  }

  if (hasEntry && entryHtml) {
    const lowerHtml = entryHtml.toLowerCase();
    if (entryHtml.trim().length < 80) {
      errors.push('The entry file is nearly empty. Upload a complete game build.');
    }
    if (!/<html|<body|<canvas|<script|<iframe|<div/i.test(entryHtml)) {
      errors.push('The entry file does not look like an HTML document.');
    }
    if (/<meta[^>]+http-equiv\s*=\s*["']?refresh/i.test(entryHtml)) {
      errors.push('The entry file uses an automatic meta refresh, which is not allowed.');
    }
    if (/<base\s/i.test(entryHtml)) {
      errors.push('The entry file uses a <base> tag, which is not allowed in game builds.');
    }
    if (/<script[^>]+src\s*=\s*["'](?:https?:)?\/\//i.test(entryHtml)) {
      warnings.push('The entry file loads a script from an external URL. Game content is blocked from external network access by policy.');
    }

    const refs = new Set<string>();
    const refRegex = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = refRegex.exec(entryHtml))) {
      const ref = match[1]!.trim();
      if (!ref || /^(?:[a-z]+:|\/\/|#)/i.test(ref)) {
        if (/^https?:\/\//i.test(ref)) warnings.push(`External resource referenced: ${ref.slice(0, 200)}`);
        continue;
      }
      if (ref.startsWith('/')) {
        errors.push(`Root-relative asset path is not portable: ${ref}`);
        continue;
      }
      refs.add(ref);
    }
    const entryDir = path.posix.dirname(entryFile) === '.' ? '' : path.posix.dirname(entryFile) + '/';
    const fileSet = new Set(files.map((f) => f.name));
    for (const ref of refs) {
      const clean = decodeURIComponentSafe(ref.split('?')[0]!.split('#')[0]!);
      if (!clean || clean.endsWith('/')) continue;
      const resolved = path.posix.normalize(entryDir + clean);
      if (!fileSet.has(resolved)) {
        errors.push(`The entry file references a missing asset: ${resolved}`);
      }
    }
    addCheck('asset_references', !errors.some((e) => e.startsWith('The entry file references')),
      errors.some((e) => e.startsWith('The entry file references'))
        ? 'The entry file references files that are missing from the ZIP.'
        : 'All local entry-file asset references resolve inside the package.');
  }

  const ok = errors.length === 0;
  return { ok, errors: [...new Set(errors)], warnings: [...new Set(warnings)], checks, entryFile, files, totalBytes, entryCount, checksum };
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function extractPackage(buffer: Buffer, dest: string): Promise<void> {
  const zip = new AdmZip(buffer);
  const root = path.resolve(dest);
  await fs.mkdir(root, { recursive: true });
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    let name = normalizeEntryPath(entry.entryName);
    if (name.startsWith('__MACOSX/') || name.endsWith('.DS_Store') || name === 'Thumbs.db') continue;
    if (isUnsafeEntryPath(name)) throw new Error(`Unsafe archive entry: ${name}`);
    const target = path.resolve(root, name);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new Error(`Archive entry escapes the extraction directory: ${name}`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, entry.getData());
  }
}

export async function copyDirectory(from: string, to: string): Promise<void> {
  await fs.cp(from, to, { recursive: true });
}

export async function removeDirectory(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
