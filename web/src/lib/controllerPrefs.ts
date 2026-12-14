/** Per-phone controller preferences, kept on the device that plays. */
export interface ControllerPrefs {
  /** Scale of the face buttons, shoulders and centre keys (0.8 - 1.35). */
  buttonScale: number;
  /** Scale of the two analog sticks (0.8 - 1.35). */
  stickScale: number;
  /** Vibration feedback on button and stick release. */
  haptics: boolean;
}

export const DEFAULT_CONTROLLER_PREFS: ControllerPrefs = {
  buttonScale: 1,
  stickScale: 1,
  haptics: true,
};

const STORAGE_KEY = 'cp_controller_prefs';
const MIN_SCALE = 0.8;
const MAX_SCALE = 1.35;

function clampScale(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, number)) * 100) / 100;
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
