import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';

const root = process.cwd();
const fixtures = path.join(root, 'fixtures');
const gamesDir = path.join(fixtures, 'games');
const metaDir = path.join(fixtures, 'meta');
const buildDir = path.join(fixtures, 'build');
const coversDir = path.join(fixtures, 'covers');

fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(coversDir, { recursive: true });

// The Arena Clash fixture ships the SDK file with the build, exactly as a developer would.
const sdkSource = path.join(root, 'server', 'sdk', 'cartel-play-sdk.js');
const arenaSdk = path.join(gamesDir, 'arena-clash', 'cartel-play-sdk.js');
if (fs.existsSync(sdkSource)) fs.copyFileSync(sdkSource, arenaSdk);

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, rel));
    else out.push({ rel, full });
  }
  return out;
}

function seedRandom(seedText) {
  const hash = crypto.createHash('sha256').update(seedText).digest();
  let index = 0;
  return () => {
    const value = hash[index % hash.length] / 255;
    index += 1;
    return value;
  };
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function motifShapes(motif, accent, accent2, wide, rand) {
  const W = wide ? 1600 : 960;
  const H = wide ? 600 : 540;
  const cx = wide ? W * 0.72 : W * 0.55;
  const cy = H * 0.52;
  const shapes = [];

  if (motif === 'runner') {
    for (let i = 0; i < 14; i += 1) {
      const y = 60 + rand() * (H - 120);
      const len = 60 + rand() * 280;
      shapes.push(`<rect x="${cx - len}" y="${y.toFixed(0)}" width="${len.toFixed(0)}" height="${(1 + rand() * 3).toFixed(1)}" rx="2" fill="${accent}" opacity="${(0.06 + rand() * 0.2).toFixed(2)}"/>`);
    }
    shapes.push(`<circle cx="${cx}" cy="${cy - 40}" r="120" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>`);
    shapes.push(`<circle cx="${cx}" cy="${cy - 40}" r="70" fill="${accent2}" opacity="0.25"/>`);
    shapes.push(`<rect x="${cx + 120}" y="${cy + 30}" width="46" height="46" rx="8" fill="${accent}" opacity="0.55"/>`);
    shapes.push(`<rect x="${cx + 190}" y="${cy - 10}" width="26" height="86" rx="6" fill="${accent2}" opacity="0.65"/>`);
  } else if (motif === 'blocks') {
    const colors = [accent, accent2, '#F2C879', '#7ED9C3'];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 6; col += 1) {
        if (rand() < 0.24) continue;
        const size = 54;
        const x = cx - 180 + col * (size + 10);
        const y = cy - 170 + row * (size + 10);
        shapes.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="9" fill="${colors[Math.floor(rand() * colors.length)]}" opacity="${(0.16 + rand() * 0.5).toFixed(2)}"/>`);
        shapes.push(`<rect x="${x + 8}" y="${y + 8}" width="${size - 16}" height="5" rx="2" fill="#F6F3FA" opacity="0.14"/>`);
      }
    }
  } else if (motif === 'orbit') {
    for (let i = 0; i < 5; i += 1) {
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${60 + i * 46}" fill="none" stroke="${i % 2 ? accent : accent2}" stroke-opacity="${(0.4 - i * 0.05).toFixed(2)}" stroke-width="1.5"/>`);
    }
    shapes.push(`<circle cx="${cx}" cy="${cy}" r="46" fill="${accent}" opacity="0.5"/>`);
    shapes.push(`<circle cx="${cx - 16}" cy="${cy - 16}" r="12" fill="#F6F3FA" opacity="0.35"/>`);
    for (let i = 0; i < 34; i += 1) {
      const a = rand() * Math.PI * 2;
      const r = 90 + rand() * 260;
      shapes.push(`<circle cx="${(cx + Math.cos(a) * r).toFixed(0)}" cy="${(cy + Math.sin(a) * r).toFixed(0)}" r="${(0.8 + rand() * 1.8).toFixed(1)}" fill="${accent}" opacity="${(0.15 + rand() * 0.5).toFixed(2)}"/>`);
    }
  } else if (motif === 'grid') {
    const size = 58;
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const x = cx - (4 * size) / 2 + col * (size + 12);
        const y = cy - (4 * size) / 2 + row * (size + 12);
        shapes.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="12" fill="${(row + col) % 3 === 0 ? accent : accent2}" opacity="${(0.16 + rand() * 0.36).toFixed(2)}"/>`);
        if (rand() < 0.5) shapes.push(`<circle cx="${x + size / 2}" cy="${y + size / 2}" r="9" fill="#F6F3FA" opacity="0.25"/>`);
      }
    }
  } else if (motif === 'snake') {
    let x = cx - 240;
    let y = cy + 100;
    let dir = { x: 1, y: 0 };
    for (let i = 0; i < 34; i += 1) {
      shapes.push(`<rect x="${x}" y="${y}" width="24" height="24" rx="5" fill="${i === 0 ? accent : accent2}" opacity="${(0.55 - i * 0.012).toFixed(2)}"/>`);
      if (rand() < 0.3) dir = rand() < 0.5 ? { x: dir.y, y: dir.x } : { x: -dir.y, y: -dir.x };
      x += dir.x * 26;
      y += dir.y * 26;
      if (x < cx - 280 || x > cx + 260) dir = { x: -dir.x, y: Math.abs(dir.y) ? 0 : 1 };
      if (y < cy - 150 || y > cy + 150) dir = { x: Math.abs(dir.x) ? 0 : 1, y: -dir.y };
    }
    shapes.push(`<circle cx="${cx + 190}" cy="${cy - 120}" r="14" fill="#F2C879" opacity="0.8"/>`);
  } else if (motif === 'paddles') {
    shapes.push(`<line x1="${cx}" y1="${cy - 170}" x2="${cx}" y2="${cy + 170}" stroke="${accent}" stroke-opacity="0.25" stroke-width="2" stroke-dasharray="8 14"/>`);
    shapes.push(`<rect x="${cx - 260}" y="${cy - 70}" width="14" height="140" rx="7" fill="${accent}" opacity="0.8"/>`);
    shapes.push(`<rect x="${cx + 246}" y="${cy - 40}" width="14" height="140" rx="7" fill="${accent2}" opacity="0.8"/>`);
    shapes.push(`<circle cx="${cx + 40}" cy="${cy + 10}" r="10" fill="#F6F3FA" opacity="0.8"/>`);
  } else if (motif === 'bricks') {
    const colors = [accent, accent2, '#F2C879', '#7ED9C3'];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        if (rand() < 0.18) continue;
        shapes.push(`<rect x="${cx - 350 + col * 80}" y="${cy - 140 + row * 40}" width="68" height="28" rx="4" fill="${colors[row % colors.length]}" opacity="${(0.25 + rand() * 0.4).toFixed(2)}"/>`);
      }
    }
    shapes.push(`<rect x="${cx - 90}" y="${cy + 140}" width="180" height="14" rx="7" fill="${accent}" opacity="0.8"/>`);
  } else if (motif === 'arena') {
    for (let i = 1; i <= 5; i += 1) {
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${i * 46}" fill="none" stroke="${i % 2 ? accent : '#F6F3FA'}" stroke-opacity="${(0.22 - i * 0.02).toFixed(2)}" stroke-width="1.5"/>`);
    }
    const colors = ['#B9A4ED', '#F2C879', '#7ED9C3', '#F58F9A', '#8FB8FF'];
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      shapes.push(`<circle cx="${(cx + Math.cos(a) * 150).toFixed(0)}" cy="${(cy + Math.sin(a) * 150).toFixed(0)}" r="20" fill="${colors[i]}" opacity="0.75"/>`);
    }
    for (let i = 0; i < 9; i += 1) {
      shapes.push(`<circle cx="${(cx - 120 + rand() * 240).toFixed(0)}" cy="${(cy - 120 + rand() * 240).toFixed(0)}" r="5" fill="#F2C879" opacity="0.6"/>`);
    }
  } else if (motif === 'maze') {
    const cell = 34;
    const cols = wide ? 16 : 13;
    const rows = 12;
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        if (rand() < 0.46) {
          shapes.push(`<rect x="${cx - (cols * cell) / 2 + x * cell}" y="${cy - (rows * cell) / 2 + y * cell}" width="${cell - 3}" height="${cell - 3}" rx="3" fill="${accent2}" opacity="${(0.12 + rand() * 0.2).toFixed(2)}"/>`);
        }
      }
    }
    shapes.push(`<rect x="${cx - (cols * cell) / 2 + cell}" y="${cy - (rows * cell) / 2 + cell}" width="${cell - 3}" height="${cell - 3}" rx="3" fill="#7ED9C3" opacity="0.8"/>`);
    shapes.push(`<rect x="${cx + (cols * cell) / 2 - cell * 2}" y="${cy + (rows * cell) / 2 - cell * 2}" width="${cell - 3}" height="${cell - 3}" rx="3" fill="#F2C879" opacity="0.8"/>`);
  }
  return shapes.join('\n');
}

function generateArt(slug, meta, wide) {
  const W = wide ? 1600 : 960;
  const H = wide ? 600 : 540;
  const accent = (meta.art && meta.art.accent) || '#B9A4ED';
  const accent2 = (meta.art && meta.art.accent2) || '#7855C7';
  const motif = (meta.art && meta.art.motif) || 'arena';
  const rand = seedRandom(slug + (wide ? '-banner' : '-cover'));
  const shapes = motifShapes(motif, accent, accent2, wide, rand);
  const vignetteId = `vg-${slug}-${wide ? 'w' : 'c'}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(meta.name)} artwork">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#17151D"/>
      <stop offset="55%" stop-color="#1D1927"/>
      <stop offset="100%" stop-color="#241E33"/>
    </linearGradient>
    <radialGradient id="glow" cx="${wide ? 0.72 : 0.58}" cy="0.45" r="0.7">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/>
      <stop offset="55%" stop-color="${accent2}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#17151D" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#17151D" stop-opacity="0.95"/>
      <stop offset="45%" stop-color="#17151D" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#17151D" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <g>${shapes}</g>
  <g opacity="0.18" stroke="${accent}" stroke-width="1">
    <path d="M 0 ${H - 1} L ${W} ${H - 1}"/>
    <path d="M ${W - 1} 0 L ${W - 1} ${H}"/>
  </g>
  ${wide ? `<rect width="${W}" height="${H}" fill="url(#fade)"/>` : ''}
</svg>
`;
}

const metas = fs.readdirSync(metaDir).filter((f) => f.endsWith('.json'));
const manifest = [];
for (const file of metas) {
  const meta = JSON.parse(fs.readFileSync(path.join(metaDir, file), 'utf8'));
  const slug = file.replace(/\.json$/, '');
  const buildSource = path.join(gamesDir, slug);
  if (!fs.existsSync(buildSource)) {
    console.warn(`[fixtures] missing game build for ${slug}`);
    continue;
  }
  const zip = new AdmZip();
  for (const entry of walk(buildSource)) zip.addFile(entry.rel, fs.readFileSync(entry.full));
  const zipPath = path.join(buildDir, `${slug}.zip`);
  zip.writeZip(zipPath);
  fs.writeFileSync(path.join(coversDir, `${slug}-cover.svg`), generateArt(slug, meta, false));
  fs.writeFileSync(path.join(coversDir, `${slug}-banner.svg`), generateArt(slug, meta, true));
  manifest.push({
    slug,
    name: meta.name,
    zipBytes: fs.statSync(zipPath).size,
    submissionOnly: Boolean(meta.submissionOnly),
  });
  console.log(`[fixtures] ${slug}: ${fs.statSync(zipPath).size} bytes, ${zip.getEntries().length} files`);
}
fs.writeFileSync(path.join(buildDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`[fixtures] built ${manifest.length} packages`);
