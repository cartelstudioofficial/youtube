import type { Game } from './types';

export interface ControlButton {
  id: string;
  label: string;
  code: string;
}

export interface GameControls {
  layout: 'joystick' | 'dpad' | 'steer' | 'gamepad';
  movement: { up: string; down: string; left: string; right: string };
  buttons: ControlButton[];
  hints: string;
  /** Keyboard legend shown on the desktop gate. */
  keys: string;
  /** Game-specific words printed under the face buttons on the full pad. */
  padCaptions?: Partial<Record<string, string>>;
  /** Keyboard map used for player two's phone when the game shares one screen. */
  playerTwo?: {
    movement: GameControls['movement'];
    buttons: ControlButton[];
  };
  /** Two phones share the screen: render two copies of the game, one per player. */
  splitPlayers?: boolean;
  /** The build ships its own polished touch controls, so mobile mode skips the overlay pad. */
  nativeTouch?: boolean;
  /** Fixed-timestep versus build with lockstep online 1v1 over room codes. */
  online?: boolean;
}

const GAMEPAD_LABELS: Record<string, string> = {
  lt: 'LT',
  lb: 'LB',
  rt: 'RT',
  rb: 'RB',
  y: 'Y',
  x: 'X',
  b: 'B',
  a: 'A',
  guide: 'Guide',
  back: 'Back',
  start: 'Start',
};

/** Builds the button legend for the full Xbox-style pad. Unknown ids map to no key. */
function gamepadButtons(codes: Partial<Record<keyof typeof GAMEPAD_LABELS, string>>): ControlButton[] {
  return Object.entries(GAMEPAD_LABELS).map(([id, label]) => ({
    id,
    label,
    code: codes[id as keyof typeof GAMEPAD_LABELS] ?? '',
  }));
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
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: gamepadButtons({
      a: 'KeyW',
      b: 'KeyS',
      x: 'KeyR',
      y: 'KeyC',
      lt: 'KeyW',
      rt: 'Space',
      lb: 'KeyA',
      rb: 'KeyD',
      back: 'Escape',
      start: 'Enter',
      guide: 'KeyP',
    }),
    hints: 'Stick steers · A accelerate · B brake · X reset · Y camera · shoulders shift.',
    keys: 'W accelerate · A / D steer · S brake · Enter start · R reset',
    padCaptions: { a: 'Gas', b: 'Brake', x: 'Reset', y: 'Cam' },
    splitPlayers: true,
  },
  'pelican-campus-quest': {
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: gamepadButtons({
      a: 'Space',
      b: 'KeyB',
      x: 'KeyC',
      y: 'KeyM',
      lt: 'ShiftLeft',
      rt: 'Space',
      lb: 'KeyQ',
      rb: 'KeyE',
      back: 'Escape',
      start: 'Enter',
      guide: 'KeyP',
    }),
    hints: 'Stick rides · A hop · B bell · X camera · Y map · right stick looks around.',
    keys: 'WASD ride · Space hop · B bell · C camera · M map',
    padCaptions: { a: 'Hop', b: 'Bell', x: 'Cam', y: 'Map' },
  },
  'sparrow-sim': {
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: gamepadButtons({
      a: 'Space',
      b: 'KeyE',
      x: 'KeyQ',
      y: 'ShiftLeft',
      lt: 'ShiftLeft',
      rt: 'Space',
      lb: 'KeyQ',
      rb: 'KeyE',
      back: 'Escape',
      start: 'Enter',
      guide: 'KeyP',
    }),
    hints: 'Stick flies · A hop / take off · B peck · X chirp · Y dive · right stick looks.',
    keys: 'WASD fly · Space hop / double-tap to fly · E peck · Q chirp · Shift dive',
    padCaptions: { a: 'Hop', b: 'Peck', x: 'Chirp', y: 'Dive' },
  },
  'sky-delivery-rush': {
    layout: 'gamepad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: gamepadButtons({
      a: 'Space',
      b: 'KeyE',
      x: 'KeyR',
      y: 'KeyC',
      lt: 'ShiftLeft',
      rt: 'Space',
      lb: 'KeyQ',
      rb: 'KeyE',
      back: 'Escape',
      start: 'Enter',
      guide: 'KeyP',
    }),
    hints: 'Pad flies · A boost · B ascend · X restart · Y camera · right stick looks.',
    keys: 'Arrows / WASD fly · Space boost · E ascend · Enter start · Esc pause',
    padCaptions: { a: 'Boost', b: 'Up', x: 'Retry', y: 'Cam' },
    nativeTouch: true,
  },
  'wizard-chess-3d': {
    layout: 'gamepad',
    movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: gamepadButtons({
      a: 'Enter',
      b: 'Escape',
      x: 'KeyR',
      y: 'KeyH',
      lt: 'ShiftLeft',
      rt: 'Space',
      lb: 'KeyQ',
      rb: 'KeyE',
      back: 'Escape',
      start: 'Enter',
      guide: 'KeyP',
    }),
    hints: 'Right stick orbits the camera · Trackpad taps the board · A confirms.',
    keys: 'Click pieces · Enter confirm · Esc cancel · R restart',
    padCaptions: { a: 'Select', b: 'Cancel', x: 'Reset', y: 'UI' },
    nativeTouch: true,
  },
  'cartel-war': {
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: gamepadButtons({
      a: 'Mouse0',
      b: 'Space',
      x: 'KeyR',
      y: 'KeyC',
      lt: 'ShiftLeft',
      rt: 'Mouse0',
      lb: 'KeyQ',
      rb: 'Digit1',
      back: 'Tab',
      start: 'Escape',
      guide: 'KeyM',
    }),
    hints: 'Left stick moves · right stick looks · A fires · B jumps · X reloads · Y crouches.',
    keys: 'WASD move · Mouse fire · Space jump · R reload · C crouch · Shift sprint',
    padCaptions: { a: 'Fire', b: 'Jump', x: 'Reload', y: 'Crouch' },
    // CARTEL WAR ships its own in-game touch HUD; mobile play uses that
    // directly instead of drawing the site controller over it.
    nativeTouch: true,
  },
  'cartel-combat': {
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      ...gamepadButtons({
        a: 'KeyJ',
        b: 'KeyK',
        x: 'Space',
        y: 'KeyL',
        lt: 'KeyH',
        rt: 'KeyO',
        lb: 'KeyU',
        rb: 'KeyI',
        back: 'Escape',
        start: 'Enter',
        guide: 'KeyF',
      }),
      { id: 'sp4', label: 'SP4', code: 'KeyY' },
      { id: 'max', label: 'MAX', code: 'KeyP' },
    ],
    hints: 'Stick moves/jumps. A light, B heavy, X dash, Y block. LB/RB/LT/SP4 specials, RT ult, MAX, Guide finisher. Block+LB shield, Block+A throw.',
    keys: 'WASD move/jump, J light, K heavy, Space dash, L block, U/I/H/Y specials, O ultimate, P MAX, F finisher',
    padCaptions: { a: 'Light', b: 'Heavy', x: 'Dash', y: 'Block', lb: 'Low', rb: 'Med', lt: 'High', rt: 'Ult', sp4: 'Special', max: 'Power', guide: 'Finisher' },
    // Second phone in Console mode drives the game's local player two.
    playerTwo: {
      movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
      buttons: [
        ...gamepadButtons({
          a: 'Numpad1',
          b: 'Numpad2',
          x: 'Numpad0',
          y: 'Numpad3',
          lt: 'Numpad7',
          rt: 'Numpad6',
          lb: 'Numpad4',
          rb: 'Numpad5',
          back: 'Escape',
          start: 'Enter',
          guide: 'Numpad9',
        }),
        { id: 'sp4', label: 'SP4', code: 'NumpadDivide' },
        { id: 'max', label: 'MAX', code: 'NumpadMultiply' },
      ],
    },
    // Game ships its own Pillowfort mobile touch controls.
    nativeTouch: true,
    online: true,
  },
  'primal-clash-arena': {
    layout: 'gamepad',
    movement: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [
      ...gamepadButtons({
        a: 'KeyJ',
        b: 'KeyK',
        x: 'Space',
        y: 'KeyL',
        lt: 'KeyH',
        rt: 'KeyO',
        lb: 'KeyU',
        rb: 'KeyI',
        back: 'Escape',
        start: 'Enter',
        guide: 'KeyF',
      }),
      { id: 'sp4', label: 'SP4', code: 'KeyY' },
      { id: 'max', label: 'MAX', code: 'KeyP' },
    ],
    hints: 'Stick moves/jumps. A light, B heavy, X dash, Y block. LB/RB/LT/SP4 specials, RT ult, MAX, Guide finisher. Block+LB shield, Block+A throw.',
    keys: 'WASD move/jump, J light, K heavy, Space dash, L block, U/I/H/Y specials, O ultimate, P MAX, F finisher',
    padCaptions: { a: 'Light', b: 'Heavy', x: 'Dash', y: 'Block', lb: 'Low', rb: 'Med', lt: 'High', rt: 'Ult', sp4: 'Special', max: 'Power', guide: 'Finisher' },
    playerTwo: {
      movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
      buttons: [
        ...gamepadButtons({
          a: 'Numpad1',
          b: 'Numpad2',
          x: 'Numpad0',
          y: 'Numpad3',
          lt: 'Numpad7',
          rt: 'Numpad6',
          lb: 'Numpad4',
          rb: 'Numpad5',
          back: 'Escape',
          start: 'Enter',
          guide: 'Numpad9',
        }),
        { id: 'sp4', label: 'SP4', code: 'NumpadDivide' },
        { id: 'max', label: 'MAX', code: 'NumpadMultiply' },
      ],
    },
    nativeTouch: true,
    online: true,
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
    playerTwo: {
      movement: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
      buttons: [
        { id: 'serve', label: 'SERVE', code: 'Space' },
        { id: 'start', label: 'GO', code: 'Enter' },
      ],
    },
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

/** Look up a control preset by slug, for pages that only know the slug. */
export function controlsForSlug(slug: string | null | undefined): GameControls | null {
  if (!slug) return null;
  const preset = PRESETS[slug];
  if (!preset) return null;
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

export function buttonKeyMap(controls: Pick<GameControls, 'buttons'>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const button of controls.buttons) map[button.id] = button.code;
  return map;
}
