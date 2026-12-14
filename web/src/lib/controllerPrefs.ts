/** Per-phone controller preferences, kept on the device that plays. */
export interface ControllerPrefs {
  /** Scale of the face buttons, shoulders and centre keys (0.8 - 1.35). */
  buttonScale: number;
  /** Scale of the two analog sticks (0.8 - 1.35). */
  stickScale: number;
  /** Vibration feedback on button and stick release. */
  haptics: boolean;
  /** Custom HUD layout: free positions and per-element sizes. */
  hud: HudLayout;
}

/** Every movable element of the pad. */
export type HudItemId =
  | 'lt'
  | 'lb'
  | 'rt'
  | 'rb'
  | 'guide'
  | 'back'
  | 'start'
  | 'face'
  | 'dpad'
  | 'stick-left'
  | 'stick-right';

export interface HudItem {
  /** Centre of the element, in percent of the pad shell. */
  x: number;
  y: number;
  /** Size multiplier on top of the global button / stick scale. */
  scale: number;
}

export type HudLayout = Partial<Record<HudItemId, HudItem>>;

export const HUD_ITEM_LABELS: Record<HudItemId, string> = {
  lt: 'LT',
  lb: 'LB',
  rt: 'RT',
  rb: 'RB',
  guide: 'Guide',
  back: 'Back',
  start: 'Start',
  face: 'A B X Y',
  dpad: 'D-pad',
  'stick-left': 'Left stick',
  'stick-right': 'Right stick',
};

export const HUD_ITEM_IDS: HudItemId[] = [
  'lt',
  'lb',
  'rt',
  'rb',
  'guide',
  'back',
  'start',
  'face',
  'dpad',
  'stick-left',
  'stick-right',
];

export const DEFAULT_CONTROLLER_PREFS: ControllerPrefs = {
  buttonScale: 1,
  stickScale: 1,
  haptics: true,
  hud: {},
};

const STORAGE_KEY = 'cp_controller_prefs';
const MIN_SCALE = 0.8;
const MAX_SCALE = 1.35;
const MIN_HUD_SCALE = 0.5;
const MAX_HUD_SCALE = 2;

function clampScale(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, number)) * 100) / 100;
}

function clampHudScale(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.round(Math.max(MIN_HUD_SCALE, Math.min(MAX_HUD_SCALE, number)) * 100) / 100;
}

function sanitiseHud(value: unknown): HudLayout {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  const out: HudLayout = {};
  for (const id of HUD_ITEM_IDS) {
    const item = source[id] as Partial<HudItem> | undefined;
    if (!item || typeof item !== 'object') continue;
    const x = Number(item.x);
    const y = Number(item.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out[id] = {
      x: Math.max(0, Math.min(100, Math.round(x * 10) / 10)),
      y: Math.max(0, Math.min(100, Math.round(y * 10) / 10)),
      scale: clampHudScale(item.scale),
    };
  }
  return out;
}

export function loadControllerPrefs(): ControllerPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONTROLLER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ControllerPrefs>;
    return {
      buttonScale: clampScale(parsed.buttonScale),
      stickScale: clampScale(parsed.stickScale),
      haptics: parsed.haptics !== false,
      hud: sanitiseHud(parsed.hud),
    };
  } catch {
    return DEFAULT_CONTROLLER_PREFS;
  }
}

export function saveControllerPrefs(prefs: ControllerPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

/** CSS custom properties consumed by the full gamepad layout. */
export function controllerPrefStyle(prefs: ControllerPrefs): Record<string, string> {
  return {
    '--cp-btn-scale': String(clampScale(prefs.buttonScale)),
    '--cp-stick-scale': String(clampScale(prefs.stickScale)),
  };
}

export const CONTROLLER_SCALE_MIN = MIN_SCALE;
export const CONTROLLER_SCALE_MAX = MAX_SCALE;
export const HUD_SCALE_MIN = MIN_HUD_SCALE;
export const HUD_SCALE_MAX = MAX_HUD_SCALE;
