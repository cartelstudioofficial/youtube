import type { Game } from './types';

export interface ControlButton {
  id: string;
  label: string;
  code: string;
}

export interface GameControls {
  layout: 'joystick' | 'dpad' | 'steer';
  movement: { up: string; down: string; left: string; right: string };
  buttons: ControlButton[];
  hints: string;
  /** Keyboard legend shown on the desktop gate. */
  keys: string;
  /** The build ships its own polished touch controls, so mobile mode skips the overlay pad. */
  nativeTouch?: boolean;
}

const GENERIC: GameControls = {
  layout: 'joystick',
  movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
  buttons: [
    { id: 'a', label: 'A', code: 'Space' },
    { id: 'b', label: 'B', code: 'Enter' },
  ],
  hints: 'Move with the stick, tap A or B to act.',
  keys: 'Arrows / WASD · Space · Enter',
};

const PRESETS: Record<string, Partial<GameControls>> = {
  'desk-racer': {
    layout: 'steer',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      { id: 'accel', label: 'ACCEL', code: 'KeyW' },
      { id: 'brake', label: 'BRAKE', code: 'KeyS' },
      { id: 'start', label: 'GO', code: 'Enter' },
      { id: 'reset', label: 'RST', code: 'KeyR' },
    ],
    hints: 'Hold ACCEL · steer ◀ ▶ · tap GO to start · RST restarts.',
    keys: 'W accelerate · A / D steer · S brake · Enter start · R reset',
  },
  'pelican-campus-quest': {
    layout: 'joystick',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      { id: 'hop', label: 'HOP', code: 'Space' },
      { id: 'bell', label: 'BELL', code: 'KeyB' },
      { id: 'cam', label: 'CAM', code: 'KeyC' },
      { id: 'map', label: 'MAP', code: 'KeyM' },
    ],
    hints: 'Stick rides · HOP bunny-hops · BELL rings · CAM and MAP switch views.',
    keys: 'WASD ride · Space hop · B bell · C camera · M map',
  },
  'sparrow-sim': {
    layout: 'joystick',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      { id: 'hop', label: 'HOP', code: 'Space' },
      { id: 'peck', label: 'PECK', code: 'KeyE' },
      { id: 'chirp', label: 'CHIRP', code: 'KeyQ' },
      { id: 'dive', label: 'DIVE', code: 'ShiftLeft' },
    ],
    hints: 'Stick flies · HOP takes off · PECK interacts · CHIRP sings · DIVE drops.',
    keys: 'WASD fly · Space hop / double-tap to fly · E peck · Q chirp · Shift dive',
  },
  'sky-delivery-rush': {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'boost', label: 'BOOST', code: 'Space' },
      { id: 'ascend', label: 'ASCEND', code: 'KeyE' },
      { id: 'start', label: 'GO', code: 'Enter' },
      { id: 'pause', label: 'PAUSE', code: 'Escape' },
    ],
    hints: 'Pad flies · hold BOOST · ASCEND climbs · GO starts · PAUSE stops.',
    keys: 'Arrows / WASD fly · Space boost · E ascend · Enter start · Esc pause',
    nativeTouch: true,
  },
  'arena-clash': {
    layout: 'joystick',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      { id: 'dash', label: 'DASH', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Stick moves · DASH charges · GO starts the match.',
    keys: 'WASD move · Space dash · Enter start',
  },
  'astro-drift': {
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'fire', label: 'FIRE', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Stick rotates and thrusts · FIRE shoots · GO restarts.',
    keys: 'Arrows / WASD fly · Space shoot · Enter restart',
  },
  'neon-runner': {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'jump', label: 'JUMP', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Pad runs · JUMP leaps · GO restarts.',
    keys: 'Arrows / WASD run · Space jump · Enter restart',
  },
  blockfall: {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'drop', label: 'DROP', code: 'Space' },
      { id: 'pause', label: 'PAUSE', code: 'KeyP' },
    ],
    hints: 'Pad moves and rotates · DROP slams the piece.',
    keys: 'Arrows move / rotate · Space hard drop · P pause',
  },
  'echo-maze': {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'pulse', label: 'PULSE', code: 'Space' },
      { id: 'pause', label: 'PAUSE', code: 'KeyP' },
    ],
    hints: 'Pad walks · PULSE reveals the maze.',
    keys: 'Arrows / WASD walk · Space pulse · P pause',
  },
  'memory-grid': {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'pick', label: 'PICK', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Pad selects · PICK flips the card.',
    keys: 'Arrows select · Space pick · Enter start',
  },
  'pixel-breakout': {
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'serve', label: 'SERVE', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Stick slides the paddle · SERVE launches.',
    keys: 'Left / right slide · Space serve · Enter restart',
  },
  'paddle-duel': {
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      { id: 'serve', label: 'SERVE', code: 'Space' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Stick moves player one · SERVE starts the rally.',
    keys: 'W / S player one · Arrows player two · Space serve',
  },
  'snake-circuit': {
    layout: 'dpad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [
      { id: 'pause', label: 'PAUSE', code: 'KeyP' },
      { id: 'start', label: 'GO', code: 'Enter' },
    ],
    hints: 'Pad turns the snake · GO restarts.',
    keys: 'Arrows / WASD turn · Enter restart · P pause',
  },
};

export function controlsForGame(game: Game | null | undefined): GameControls {
  if (!game) return GENERIC;
  const preset = PRESETS[game.slug];
  if (!preset) return GENERIC;
  return {
    ...GENERIC,
    ...preset,
    movement: { ...GENERIC.movement, ...(preset.movement ?? {}) },
    buttons: preset.buttons ?? GENERIC.buttons,
  };
}

export function controlMap(controls: GameControls): GameControls['movement'] {
  return controls.movement;
}

export function buttonKeyMap(controls: GameControls): Record<string, string> {
  const map: Record<string, string> = {};
  for (const button of controls.buttons) map[button.id] = button.code;
  return map;
}
