import * as THREE from 'three';
import type { SkinRarity, WeaponId } from './types';

export type SkinPatternType =
  | 'brushed_steel'
  | 'desert_sand'
  | 'woodland_camo'
  | 'arctic_frost'
  | 'urban_splinter'
  | 'crimson_anodized'
  | 'carbon_weave'
  | 'royal_gold'
  | 'digital_camo'
  | 'shadow_damascus'
  | 'jungle_stripe'
  | 'crimson_chevron'
  | 'digital_blue'
  | 'urban_hex';

export interface WeaponSkinSpec {
  id: string;
  weaponId: WeaponId;
  name: string;
  rarity: SkinRarity;
  appearance: string;
  compatibility: string;
  starter?: boolean;
  pattern: SkinPatternType;
  baseColor: string;
  secondaryColor: string;
  detailColor: string;
  accentHex: number;
  metalness: number;
  roughness: number;
  previewCss: string;
}

export const WEAPON_SKINS: WeaponSkinSpec[] = [
  // ========================================================
  // SHOTGUN SKINS (10 DISTINCT PBR SKINS)
  // ========================================================
  {
    id: 'sg_classic_steel',
    weaponId: 'shotgun',
    name: 'Classic Steel',
    rarity: 'Common',
    appearance: 'Brushed gunmetal steel receiver with matte tactical polymer',
    compatibility: 'BREACHER-12 Shotgun',
    starter: true,
    pattern: 'brushed_steel',
    baseColor: '#475569',
    secondaryColor: '#334155',
    detailColor: '#64748b',
    accentHex: 0x38bdf8,
    metalness: 0.72,
    roughness: 0.38,
    previewCss: 'linear-gradient(135deg, #475569 0%, #1e293b 55%, #64748b 100%)',
  },
  {
    id: 'sg_desert_sand',
    weaponId: 'shotgun',
    name: 'Desert Sand',
    rarity: 'Common',
    appearance: 'Matte sandstone ceramic coat with wind-worn arid grain',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'desert_sand',
    baseColor: '#c2a06d',
    secondaryColor: '#9f7f4f',
    detailColor: '#dec598',
    accentHex: 0xf59e0b,
    metalness: 0.22,
    roughness: 0.68,
    previewCss: 'linear-gradient(135deg, #d8bc8e 0%, #a58452 60%, #7d623b 100%)',
  },
  {
    id: 'sg_forest_camo',
    weaponId: 'shotgun',
    name: 'Forest Camo',
    rarity: 'Common',
    appearance: 'Multi-tone woodland olive, pine, and earth camouflage',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'woodland_camo',
    baseColor: '#3f5733',
    secondaryColor: '#25361e',
    detailColor: '#6b5b3b',
    accentHex: 0x4ade80,
    metalness: 0.18,
    roughness: 0.72,
    previewCss: 'linear-gradient(135deg, #4c6b3b 0%, #2b3d22 50%, #6b583a 100%)',
  },
  {
    id: 'sg_arctic_frost',
    weaponId: 'shotgun',
    name: 'Arctic Frost',
    rarity: 'Rare',
    appearance: 'Alpine snow-white & glacier-slate crystalline winter camo',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'arctic_frost',
    baseColor: '#e2ecf5',
    secondaryColor: '#9fb7cc',
    detailColor: '#ffffff',
    accentHex: 0x7dd3fc,
    metalness: 0.32,
    roughness: 0.34,
    previewCss: 'linear-gradient(135deg, #f8fafc 0%, #bae6fd 55%, #64748b 100%)',
  },
  {
    id: 'sg_urban_grey',
    weaponId: 'shotgun',
    name: 'Urban Grey',
    rarity: 'Common',
    appearance: 'Concrete-grey & slate angular urban splinter pattern',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'urban_splinter',
    baseColor: '#6b7280',
    secondaryColor: '#374151',
    detailColor: '#9ca3af',
    accentHex: 0x94a3b8,
    metalness: 0.42,
    roughness: 0.52,
    previewCss: 'linear-gradient(135deg, #9ca3af 0%, #4b5563 50%, #1f2937 100%)',
  },
  {
    id: 'sg_crimson',
    weaponId: 'shotgun',
    name: 'Crimson',
    rarity: 'Rare',
    appearance: 'Deep anodized crimson alloy with satin dark steel trim',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'crimson_anodized',
    baseColor: '#991b1b',
    secondaryColor: '#450a0a',
    detailColor: '#ef4444',
    accentHex: 0xf87171,
    metalness: 0.68,
    roughness: 0.30,
    previewCss: 'linear-gradient(135deg, #dc2626 0%, #7f1d1d 55%, #1c1917 100%)',
  },
  {
    id: 'sg_carbon_black',
    weaponId: 'shotgun',
    name: 'Carbon Black',
    rarity: 'Epic',
    appearance: 'Woven carbon-fiber twill weave with gloss tactical clearcoat',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'carbon_weave',
    baseColor: '#1e2128',
    secondaryColor: '#0f1115',
    detailColor: '#3b4252',
    accentHex: 0x38bdf8,
    metalness: 0.56,
    roughness: 0.26,
    previewCss: 'repeating-linear-gradient(45deg, #1f242d 0px, #1f242d 6px, #0d1015 6px, #0d1015 12px)',
  },
  {
    id: 'sg_royal_gold',
    weaponId: 'shotgun',
    name: 'Royal Gold',
    rarity: 'Legendary',
    appearance: 'Engraved 24K brushed gold alloy with obsidian filigree inlays',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'royal_gold',
    baseColor: '#d4a238',
    secondaryColor: '#8a6214',
    detailColor: '#fde68a',
    accentHex: 0xfbbf24,
    metalness: 0.92,
    roughness: 0.22,
    previewCss: 'linear-gradient(135deg, #fef08a 0%, #d97706 48%, #78350f 100%)',
  },
  {
    id: 'sg_digital_camo',
    weaponId: 'shotgun',
    name: 'Digital Camo',
    rarity: 'Epic',
    appearance: 'High-contrast pixelated tactical camo in khaki, slate & charcoal',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'digital_camo',
    baseColor: '#525b4c',
    secondaryColor: '#2d332c',
    detailColor: '#9c957e',
    accentHex: 0xa3e635,
    metalness: 0.28,
    roughness: 0.56,
    previewCss: 'linear-gradient(135deg, #8b876f 0%, #4b5545 50%, #1f241f 100%)',
  },
  {
    id: 'sg_shadow_edition',
    weaponId: 'shotgun',
    name: 'Shadow Edition',
    rarity: 'Legendary',
    appearance: 'Stealth obsidian Damascus steel with subtle violet-steel sheen',
    compatibility: 'BREACHER-12 Shotgun',
    pattern: 'shadow_damascus',
    baseColor: '#161421',
    secondaryColor: '#2b2246',
    detailColor: '#7c3aed',
    accentHex: 0xa855f7,
    metalness: 0.78,
    roughness: 0.24,
    previewCss: 'linear-gradient(135deg, #0f0d18 0%, #3b1d6e 55%, #a855f7 100%)',
  },

  // ========================================================
  // ASSAULT RIFLE SKINS (10 DISTINCT PBR SKINS)
  // ========================================================
  {
    id: 'ar_classic_tactical',
    weaponId: 'ar',
    name: 'Classic Tactical',
    rarity: 'Common',
    appearance: 'Parkerized matte charcoal steel with factory tactical polymer',
    compatibility: 'VEX-47 Assault Rifle',
    starter: true,
    pattern: 'brushed_steel',
    baseColor: '#363f4d',
    secondaryColor: '#232a35',
    detailColor: '#526075',
    accentHex: 0x38bdf8,
    metalness: 0.65,
    roughness: 0.42,
    previewCss: 'linear-gradient(135deg, #475569 0%, #1e2430 60%, #0f172a 100%)',
  },
  {
    id: 'ar_desert_camo',
    weaponId: 'ar',
    name: 'Desert Camo',
    rarity: 'Common',
    appearance: 'Arid ochre, tan, and coyote-brown desert combat pattern',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'desert_sand',
    baseColor: '#c7a46c',
    secondaryColor: '#8d6e42',
    detailColor: '#e6d0a8',
    accentHex: 0xf59e0b,
    metalness: 0.20,
    roughness: 0.66,
    previewCss: 'linear-gradient(135deg, #e5cca0 0%, #b38c52 55%, #6e522d 100%)',
  },
  {
    id: 'ar_jungle_camo',
    weaponId: 'ar',
    name: 'Jungle Camo',
    rarity: 'Common',
    appearance: 'Dense rainforest emerald, moss, and dark bark tiger-stripe',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'jungle_stripe',
    baseColor: '#2d5a36',
    secondaryColor: '#18331e',
    detailColor: '#557a46',
    accentHex: 0x22c55e,
    metalness: 0.20,
    roughness: 0.68,
    previewCss: 'linear-gradient(135deg, #22c55e 0%, #166534 55%, #14281d 100%)',
  },
  {
    id: 'ar_arctic_white',
    weaponId: 'ar',
    name: 'Arctic White',
    rarity: 'Rare',
    appearance: 'Matte alpine snow-white receiver with ice-grey tactical seams',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'arctic_frost',
    baseColor: '#eef4fa',
    secondaryColor: '#b5c7d9',
    detailColor: '#ffffff',
    accentHex: 0x38bdf8,
    metalness: 0.28,
    roughness: 0.36,
    previewCss: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 60%, #64748b 100%)',
  },
  {
    id: 'ar_urban_steel',
    weaponId: 'ar',
    name: 'Urban Steel',
    rarity: 'Common',
    appearance: 'Machined stainless hex-plate finish in cool metallic slate',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'urban_hex',
    baseColor: '#788496',
    secondaryColor: '#475569',
    detailColor: '#cbd5e1',
    accentHex: 0x60a5fa,
    metalness: 0.78,
    roughness: 0.32,
    previewCss: 'linear-gradient(135deg, #cbd5e1 0%, #64748b 55%, #334155 100%)',
  },
  {
    id: 'ar_crimson_strike',
    weaponId: 'ar',
    name: 'Crimson Strike',
    rarity: 'Rare',
    appearance: 'Matte gunmetal with bold crimson tactical chevrons & red trim',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'crimson_chevron',
    baseColor: '#27272f',
    secondaryColor: '#b91c1c',
    detailColor: '#ef4444',
    accentHex: 0xef4444,
    metalness: 0.58,
    roughness: 0.34,
    previewCss: 'linear-gradient(135deg, #ef4444 0%, #7f1d1d 45%, #18181b 100%)',
  },
  {
    id: 'ar_carbon_fibre',
    weaponId: 'ar',
    name: 'Carbon Fibre',
    rarity: 'Epic',
    appearance: 'Precision diagonal carbon-fibre weave with smoked titanium trim',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'carbon_weave',
    baseColor: '#222630',
    secondaryColor: '#101319',
    detailColor: '#434c5e',
    accentHex: 0x60a5fa,
    metalness: 0.62,
    roughness: 0.25,
    previewCss: 'repeating-linear-gradient(45deg, #272c38 0px, #272c38 5px, #11141b 5px, #11141b 10px)',
  },
  {
    id: 'ar_royal_gold',
    weaponId: 'ar',
    name: 'Royal Gold',
    rarity: 'Legendary',
    appearance: 'Mirror-brushed gold alloy plating with dark ebony engraved accents',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'royal_gold',
    baseColor: '#dfb040',
    secondaryColor: '#8c6416',
    detailColor: '#fef08a',
    accentHex: 0xfacc15,
    metalness: 0.94,
    roughness: 0.20,
    previewCss: 'linear-gradient(135deg, #fef08a 0%, #eab308 50%, #713f12 100%)',
  },
  {
    id: 'ar_digital_blue',
    weaponId: 'ar',
    name: 'Digital Blue',
    rarity: 'Epic',
    appearance: 'Naval slate, cobalt, and ice-blue pixelated digital camo finish',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'digital_blue',
    baseColor: '#1e3a5f',
    secondaryColor: '#0f1f36',
    detailColor: '#38bdf8',
    accentHex: 0x38bdf8,
    metalness: 0.45,
    roughness: 0.38,
    previewCss: 'linear-gradient(135deg, #38bdf8 0%, #1d4ed8 50%, #0f172a 100%)',
  },
  {
    id: 'ar_shadow_edition',
    weaponId: 'ar',
    name: 'Shadow Edition',
    rarity: 'Legendary',
    appearance: 'Stealth matte-black titanium with Damascus contour & violet glow',
    compatibility: 'VEX-47 Assault Rifle',
    pattern: 'shadow_damascus',
    baseColor: '#14131e',
    secondaryColor: '#2a1f45',
    detailColor: '#8b5cf6',
    accentHex: 0xa855f7,
    metalness: 0.80,
    roughness: 0.24,
    previewCss: 'linear-gradient(135deg, #0b0a12 0%, #4c1d95 58%, #c084fc 100%)',
  },

  // ========================================================
  // SMG SKINS (KRAKEN-9)
  // ========================================================
  {
    id: 'smg_graphite_ops',
    weaponId: 'smg',
    name: 'Graphite Ops',
    rarity: 'Common',
    appearance: 'Matte tactical graphite alloy with steel-blue trim',
    compatibility: 'KRAKEN-9 SMG',
    starter: true,
    pattern: 'brushed_steel',
    baseColor: '#334155',
    secondaryColor: '#1e293b',
    detailColor: '#64748b',
    accentHex: 0x38bdf8,
    metalness: 0.62,
    roughness: 0.42,
    previewCss: 'linear-gradient(135deg, #475569 0%, #1e293b 60%, #0f172a 100%)',
  },
  {
    id: 'smg_cobalt_hex',
    weaponId: 'smg',
    name: 'Cobalt Hex',
    rarity: 'Rare',
    appearance: 'Precision cobalt-blue hexagonal tactical weave',
    compatibility: 'KRAKEN-9 SMG',
    pattern: 'urban_hex',
    baseColor: '#1d4ed8',
    secondaryColor: '#0f172a',
    detailColor: '#60a5fa',
    accentHex: 0x60a5fa,
    metalness: 0.54,
    roughness: 0.34,
    previewCss: 'linear-gradient(135deg, #60a5fa 0%, #1d4ed8 55%, #0f172a 100%)',
  },
  {
    id: 'smg_crimson_strike',
    weaponId: 'smg',
    name: 'Crimson Strike',
    rarity: 'Epic',
    appearance: 'Anodized crimson chevron striping over dark carbon',
    compatibility: 'KRAKEN-9 SMG',
    pattern: 'crimson_chevron',
    baseColor: '#991b1b',
    secondaryColor: '#18181b',
    detailColor: '#f87171',
    accentHex: 0xef4444,
    metalness: 0.68,
    roughness: 0.28,
    previewCss: 'linear-gradient(135deg, #ef4444 0%, #7f1d1d 55%, #18181b 100%)',
  },
  {
    id: 'smg_sovereign_gold',
    weaponId: 'smg',
    name: 'Sovereign Gold',
    rarity: 'Legendary',
    appearance: 'Brushed 24K gold receiver with obsidian grip panels',
    compatibility: 'KRAKEN-9 SMG',
    pattern: 'royal_gold',
    baseColor: '#d4a238',
    secondaryColor: '#78350f',
    detailColor: '#fef08a',
    accentHex: 0xfbbf24,
    metalness: 0.90,
    roughness: 0.22,
    previewCss: 'linear-gradient(135deg, #fef08a 0%, #d97706 50%, #451a03 100%)',
  },

  // ========================================================
  // SNIPER RIFLE SKINS (SPECTRE-50)
  // ========================================================
  {
    id: 'sr_obsidian_recon',
    weaponId: 'sniper',
    name: 'Obsidian Recon',
    rarity: 'Common',
    appearance: 'Parkerized dark matte steel chassis with polymer stock',
    compatibility: 'SPECTRE-50 Sniper',
    starter: true,
    pattern: 'brushed_steel',
    baseColor: '#27303f',
    secondaryColor: '#151a23',
    detailColor: '#475569',
    accentHex: 0x60a5fa,
    metalness: 0.66,
    roughness: 0.44,
    previewCss: 'linear-gradient(135deg, #334155 0%, #1e293b 55%, #0b0f17 100%)',
  },
  {
    id: 'sr_alpine_ghost',
    weaponId: 'sniper',
    name: 'Alpine Ghost',
    rarity: 'Rare',
    appearance: 'Snow-white winter overwatch finish with frost-slate accents',
    compatibility: 'SPECTRE-50 Sniper',
    pattern: 'arctic_frost',
    baseColor: '#e2ecf5',
    secondaryColor: '#94a3b8',
    detailColor: '#ffffff',
    accentHex: 0x7dd3fc,
    metalness: 0.30,
    roughness: 0.36,
    previewCss: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 55%, #64748b 100%)',
  },
  {
    id: 'sr_carbon_stealth',
    weaponId: 'sniper',
    name: 'Carbon Stealth',
    rarity: 'Epic',
    appearance: 'Twill carbon-fiber chassis with satin gunmetal barrel',
    compatibility: 'SPECTRE-50 Sniper',
    pattern: 'carbon_weave',
    baseColor: '#1a1e26',
    secondaryColor: '#0c0f14',
    detailColor: '#3b4252',
    accentHex: 0x38bdf8,
    metalness: 0.58,
    roughness: 0.25,
    previewCss: 'repeating-linear-gradient(45deg, #1f242d 0px, #1f242d 6px, #0d1015 6px, #0d1015 12px)',
  },
  {
    id: 'sr_shadow_damascus',
    weaponId: 'sniper',
    name: 'Shadow Damascus',
    rarity: 'Legendary',
    appearance: 'Obsidian Damascus steel with subtle violet contour sheen',
    compatibility: 'SPECTRE-50 Sniper',
    pattern: 'shadow_damascus',
    baseColor: '#151320',
    secondaryColor: '#2a1f45',
    detailColor: '#8b5cf6',
    accentHex: 0xa855f7,
    metalness: 0.82,
    roughness: 0.22,
    previewCss: 'linear-gradient(135deg, #0b0a12 0%, #4c1d95 58%, #c084fc 100%)',
  },
];

export const DEFAULT_SKIN_BY_WEAPON: Record<WeaponId, string> = {
  ar: 'ar_classic_tactical',
  shotgun: 'sg_classic_steel',
  smg: 'smg_graphite_ops',
  sniper: 'sr_obsidian_recon',
};

export function getWeaponSkinSpec(skinId: string, weaponId?: WeaponId): WeaponSkinSpec {
  const found = WEAPON_SKINS.find((s) => s.id === skinId);
  if (found && (!weaponId || found.weaponId === weaponId)) return found;
  const fallbackId = weaponId ? DEFAULT_SKIN_BY_WEAPON[weaponId] : 'ar_classic_tactical';
  return WEAPON_SKINS.find((s) => s.id === fallbackId) ?? WEAPON_SKINS[0];
}

export function getSkinsForWeapon(weaponId: WeaponId): WeaponSkinSpec[] {
  return WEAPON_SKINS.filter((s) => s.weaponId === weaponId);
}

interface CachedSkinTextures {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const textureCache = new Map<string, CachedSkinTextures>();

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function generateSkinTextures(spec: WeaponSkinSpec): CachedSkinTextures {
  const existing = textureCache.get(spec.id);
  if (existing) return existing;

  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;

  const rghCanvas = document.createElement('canvas');
  rghCanvas.width = size;
  rghCanvas.height = size;
  const rctx = rghCanvas.getContext('2d')!;

  const rand = seededRand(hashString(spec.id) + 17);

  // Base fill
  ctx.fillStyle = spec.baseColor;
  ctx.fillRect(0, 0, size, size);

  const baseRough = Math.round(spec.roughness * 255);
  rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rctx.fillRect(0, 0, size, size);

  switch (spec.pattern) {
    case 'brushed_steel': {
      for (let y = 0; y < size; y += 2) {
        ctx.fillStyle = rand() > 0.5 ? spec.secondaryColor : spec.detailColor;
        ctx.globalAlpha = 0.08 + rand() * 0.12;
        ctx.fillRect(0, y, size, 1);
        const rv = Math.max(40, Math.min(240, baseRough + Math.round((rand() - 0.5) * 45)));
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(0, y, size, 2);
      }
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = spec.detailColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 12, size - 24, size - 24);
      break;
    }

    case 'desert_sand': {
      // Soft dune patches + fine sand speckles
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 === 0 ? spec.secondaryColor : spec.detailColor;
        ctx.globalAlpha = 0.32;
        ctx.beginPath();
        ctx.ellipse(
          rand() * size,
          rand() * size,
          18 + rand() * 44,
          10 + rand() * 24,
          rand() * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.globalAlpha = 0.16;
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#3a2d1b';
        ctx.fillRect(rand() * size, rand() * size, 2, 2);
      }
      break;
    }

    case 'woodland_camo': {
      const colors = [spec.secondaryColor, spec.detailColor, '#1b2416', '#556b43'];
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = colors[i % colors.length];
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        const cx = rand() * size;
        const cy = rand() * size;
        const rx = 18 + rand() * 34;
        const ry = 12 + rand() * 24;
        ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'jungle_stripe': {
      ctx.globalAlpha = 0.85;
      for (let i = -2; i < 14; i++) {
        ctx.strokeStyle = i % 2 === 0 ? spec.secondaryColor : spec.detailColor;
        ctx.lineWidth = 10 + rand() * 14;
        ctx.beginPath();
        const y0 = i * 24;
        ctx.moveTo(0, y0);
        for (let x = 0; x <= size; x += 32) {
          ctx.lineTo(x, y0 + Math.sin(x * 0.05 + i) * 16 + (rand() - 0.5) * 8);
        }
        ctx.stroke();
      }
      break;
    }

    case 'arctic_frost': {
      // Angular glacial shards
      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = i % 3 === 0 ? spec.detailColor : i % 3 === 1 ? spec.secondaryColor : '#cbd5e1';
        ctx.globalAlpha = 0.72;
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 90, y + (rand() - 0.5) * 70);
        ctx.lineTo(x + (rand() - 0.5) * 90, y + (rand() - 0.5) * 70);
        ctx.closePath();
        ctx.fill();
      }
      // Subtle frost shimmer lines
      rctx.fillStyle = 'rgb(70,70,70)';
      for (let i = 0; i < 16; i++) {
        rctx.fillRect(rand() * size, rand() * size, 24, 3);
      }
      break;
    }

    case 'urban_splinter': {
      for (let i = 0; i < 32; i++) {
        ctx.fillStyle = i % 2 === 0 ? spec.secondaryColor : spec.detailColor;
        ctx.globalAlpha = 0.82;
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 25 + rand() * 55, y - 15 + rand() * 35);
        ctx.lineTo(x + 10 + rand() * 40, y + 20 + rand() * 45);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'urban_hex': {
      ctx.strokeStyle = spec.secondaryColor;
      ctx.lineWidth = 2;
      const r = 16;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let row = -1; row < size / dy + 2; row++) {
        for (let col = -1; col < size / dx + 2; col++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
          ctx.fillStyle = (row + col) % 3 === 0 ? spec.detailColor : spec.baseColor;
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k;
            const px = cx + Math.cos(a) * (r - 1.5);
            const py = cy + Math.sin(a) * (r - 1.5);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 0.75;
          ctx.stroke();
        }
      }
      break;
    }

    case 'crimson_anodized': {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, spec.secondaryColor);
      grad.addColorStop(0.45, spec.baseColor);
      grad.addColorStop(0.55, spec.detailColor);
      grad.addColorStop(1, spec.secondaryColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      ctx.globalAlpha = 0.14;
      for (let y = 0; y < size; y += 3) {
        ctx.fillStyle = y % 6 === 0 ? '#ffffff' : '#000000';
        ctx.fillRect(0, y, size, 1);
      }
      break;
    }

    case 'crimson_chevron': {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = spec.secondaryColor;
      ctx.lineWidth = 18;
      for (let y = -size; y < size * 2; y += 52) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size * 0.5, y + 48);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.strokeStyle = spec.detailColor;
      ctx.lineWidth = 4;
      for (let y = -size + 14; y < size * 2; y += 52) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size * 0.5, y + 48);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      break;
    }

    case 'carbon_weave': {
      const step = 12;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          const even = ((x / step) + (y / step)) % 2 === 0;
          ctx.fillStyle = even ? spec.baseColor : spec.secondaryColor;
          ctx.fillRect(x, y, step, step);
          ctx.fillStyle = spec.detailColor;
          ctx.globalAlpha = even ? 0.42 : 0.18;
          ctx.fillRect(x + 1, y + 1, step - 3, 4);
          ctx.globalAlpha = 1;

          const rv = even ? 52 : 98;
          rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
          rctx.fillRect(x, y, step, step);
        }
      }
      break;
    }

    case 'royal_gold': {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, spec.secondaryColor);
      grad.addColorStop(0.35, spec.baseColor);
      grad.addColorStop(0.55, spec.detailColor);
      grad.addColorStop(0.8, spec.baseColor);
      grad.addColorStop(1, spec.secondaryColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Ornate filigree diamond etching
      ctx.strokeStyle = '#3b2504';
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      for (let y = 0; y < size; y += 32) {
        for (let x = 0; x < size; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x + 16, y + 2);
          ctx.lineTo(x + 30, y + 16);
          ctx.lineTo(x + 16, y + 30);
          ctx.lineTo(x + 2, y + 16);
          ctx.closePath();
          ctx.stroke();
        }
      }
      // Subtle brushed metallic grain
      rctx.fillStyle = 'rgb(48,48,48)';
      rctx.fillRect(0, 0, size, size);
      rctx.fillStyle = 'rgb(95,95,95)';
      for (let y = 0; y < size; y += 4) {
        rctx.fillRect(0, y, size, 1);
      }
      break;
    }

    case 'digital_camo':
    case 'digital_blue': {
      const cell = 16;
      const palette =
        spec.pattern === 'digital_blue'
          ? [spec.baseColor, spec.secondaryColor, spec.detailColor, '#2563eb', '#172554']
          : [spec.baseColor, spec.secondaryColor, spec.detailColor, '#3f4539', '#6e6a59'];
      for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
          ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
          ctx.fillRect(x, y, cell, cell);
          if (rand() > 0.6) {
            ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
            ctx.fillRect(x + 4, y + 4, cell / 2, cell / 2);
          }
        }
      }
      break;
    }

    case 'shadow_damascus': {
      ctx.fillStyle = spec.baseColor;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 24; i++) {
        ctx.strokeStyle = i % 3 === 0 ? spec.detailColor : spec.secondaryColor;
        ctx.globalAlpha = i % 3 === 0 ? 0.42 : 0.7;
        ctx.lineWidth = i % 3 === 0 ? 2.2 : 5.5;
        ctx.beginPath();
        const baseY = i * 12;
        for (let x = 0; x <= size; x += 8) {
          const wave = Math.sin(x * 0.055 + i * 0.7) * 14 + Math.cos(x * 0.025 - i) * 8;
          if (x === 0) ctx.moveTo(x, baseY + wave);
          else ctx.lineTo(x, baseY + wave);
        }
        ctx.stroke();
      }
      // Alternating matte & glossy wave bands
      rctx.fillStyle = 'rgb(45,45,45)';
      for (let i = 0; i < 16; i++) {
        rctx.fillRect(0, i * 16, size, 6);
      }
      break;
    }
  }

  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rghCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const entry = { map, roughnessMap };
  textureCache.set(spec.id, entry);
  return entry;
}

/**
 * Applies a full PBR weapon skin (procedural albedo + roughness textures + metalness + accent glow)
 * to a 3D weapon group while keeping shells/glass/optics readable.
 */
export function applyWeaponSkinToObject(
  weaponRoot: THREE.Object3D,
  weaponId: WeaponId,
  skinId: string
): void {
  const spec = getWeaponSkinSpec(skinId, weaponId);
  const { map, roughnessMap } = generateSkinTextures(spec);

  weaponRoot.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nextMats = mats.map((m) => {
      const sm = m as THREE.MeshStandardMaterial | undefined;
      if (!sm || !sm.isMeshStandardMaterial) return m;
      const name = sm.name || '';
      if (
        name.includes('Visor') ||
        name.includes('Glass') ||
        name.includes('ShellRed') ||
        name.includes('ShellBrass')
      ) {
        return m;
      }

      const cloned = sm.clone();
      if (name.includes('Accent')) {
        cloned.color.setHex(spec.accentHex);
        cloned.emissive.setHex(spec.accentHex);
        cloned.emissiveIntensity = 0.65;
        cloned.roughness = 0.28;
        cloned.metalness = 0.25;
        return cloned;
      }

      if (name.includes('Receiver')) {
        cloned.color.setHex(0xffffff);
        cloned.map = map;
        cloned.roughnessMap = roughnessMap;
        cloned.metalness = spec.metalness;
        cloned.roughness = 1.0; // modulated by roughnessMap
        cloned.needsUpdate = true;
        return cloned;
      }

      if (name.includes('Gunmetal')) {
        cloned.color.setHex(0xffffff);
        cloned.map = map;
        cloned.roughnessMap = roughnessMap;
        cloned.metalness = Math.min(0.95, spec.metalness + 0.14);
        cloned.roughness = 0.85;
        cloned.needsUpdate = true;
        return cloned;
      }

      // Polymer / grips get a darker harmonized tint so weapon silhouette stays tactical
      cloned.color.set(spec.secondaryColor).multiplyScalar(0.75);
      cloned.map = null;
      cloned.roughnessMap = null;
      cloned.metalness = Math.max(0.1, spec.metalness * 0.35);
      cloned.roughness = Math.min(0.78, spec.roughness + 0.22);
      cloned.needsUpdate = true;
      return cloned;
    });

    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
  });
}

/**
 * Lightweight shared 3D weapon card preview renderer.
 * Renders crisp rotating 3D models of Shotgun & Assault Rifle onto 2D canvases without creating multiple WebGL contexts.
 */
export class WeaponCardPreviewer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 20);
  private readonly pivot = new THREE.Group();
  private readonly models = new Map<WeaponId, THREE.Group>();
  private readonly appliedSkin = new Map<WeaponId, string>();
  private rotAngle = 0.4;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setSize(420, 220);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene.add(this.pivot);
    const hemi = new THREE.HemisphereLight(0xf1f5ff, 0x2a3140, 2.2);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ed, 2.8);
    key.position.set(2.5, 3.0, 3.2);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x60a5fa, 1.8);
    rim.position.set(-2.5, 1.2, -2.5);
    this.scene.add(rim);

    this.camera.position.set(0, 0.12, 1.48);
    this.camera.lookAt(0, -0.02, 0);
  }

  public setTemplates(templates: Map<WeaponId, THREE.Group>): void {
    for (const [id, tpl] of templates.entries()) {
      const cloned = tpl.clone(true);
      // Orient weapon sideways (+X = barrel) for crisp profile card framing
      cloned.rotation.set(0, -Math.PI / 2, 0);
      const box = new THREE.Box3().setFromObject(cloned);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const targetSpan = 1.15;
      const scaleFactor = targetSpan / maxDim;
      cloned.scale.multiplyScalar(scaleFactor);
      const scaledBox = new THREE.Box3().setFromObject(cloned);
      const center = scaledBox.getCenter(new THREE.Vector3());
      cloned.position.sub(center);
      cloned.visible = false;
      this.pivot.add(cloned);
      this.models.set(id, cloned);
    }
  }

  public renderToCanvas(
    targetCanvas: HTMLCanvasElement | null,
    weaponId: WeaponId,
    skinId: string,
    dt: number
  ): void {
    if (!targetCanvas || targetCanvas.width <= 0 || targetCanvas.height <= 0) return;
    const model = this.models.get(weaponId);
    if (!model) return;

    const gl = this.renderer.getContext();
    if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) return;

    const srcCanvas = this.renderer.domElement;
    if (!srcCanvas || srcCanvas.width <= 0 || srcCanvas.height <= 0) {
      this.renderer.setSize(420, 220, false);
      if (!srcCanvas || srcCanvas.width <= 0 || srcCanvas.height <= 0) return;
    }

    if (this.appliedSkin.get(weaponId) !== skinId) {
      applyWeaponSkinToObject(model, weaponId, skinId);
      this.appliedSkin.set(weaponId, skinId);
    }

    this.rotAngle += dt * 0.55;
    for (const [id, m] of this.models.entries()) {
      m.visible = id === weaponId;
    }
    this.pivot.rotation.y = Math.sin(this.rotAngle) * 0.42;
    this.pivot.rotation.x = 0.08 + Math.cos(this.rotAngle * 0.7) * 0.04;

    this.renderer.render(this.scene, this.camera);

    const ctx = targetCanvas.getContext('2d');
    if (ctx && srcCanvas.width > 0 && srcCanvas.height > 0 && targetCanvas.width > 0 && targetCanvas.height > 0) {
      try {
        ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.drawImage(srcCanvas, 0, 0, targetCanvas.width, targetCanvas.height);
      } catch {
        // Guard against transient 0-size or lost-context canvas states
      }
    }
  }
}
