import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  HUD_ITEM_IDS,
  HUD_ITEM_LABELS,
  HUD_SCALE_MAX,
  HUD_SCALE_MIN,
  type HudItemId,
  type HudLayout,
} from '../lib/controllerPrefs';

export type PadInput =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'look'; x: number; y: number }
  | { kind: 'button'; id: string; down: boolean };

export type GamepadButtonId =
  | 'lt'
  | 'lb'
  | 'rt'
  | 'rb'
  | 'y'
  | 'x'
  | 'b'
  | 'a'
  | 'guide'
  | 'back'
  | 'start'
  | 'sp4'
  | 'max';

const DEFAULT_LABELS: Record<GamepadButtonId, string> = {
  lt: 'LT',
  lb: 'LB',
  rt: 'RT',
  rb: 'RB',
  y: 'Y',
  x: 'X',
  b: 'B',
  a: 'A',
  guide: 'Guid',
  back: 'Back',
  start: 'Start',
  sp4: 'SP4',
  max: 'MAX',
};

interface FullGamepadProps {
  onInput: (input: PadInput) => void;
  labels?: Partial<Record<GamepadButtonId, string>>;
  /** Small action words printed under the face-button letters, e.g. A → Hop. */
  captions?: Partial<Record<GamepadButtonId, string>>;
  accent?: string;
  compact?: boolean;
  className?: string;
  showHint?: string;
  /** Vibration feedback; users can switch it off from the controller settings. */
  haptics?: boolean;
  /** Custom layout of every control, edited by the player. */
  hud?: HudLayout;
  onHudChange?: (hud: HudLayout) => void;
  editingHud?: boolean;
  onEditingHudChange?: (editing: boolean) => void;
}

interface Vector {
  x: number;
  y: number;
}

interface HudBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ZERO: Vector = { x: 0, y: 0 };

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, round1(value)));
}

/**
 * Xbox-style on-screen controller used by mobile play and the phone remote.
 * Left stick and D-pad drive movement, the right stick drives look/camera,
 * and every labelled button maps to a keyboard code through the game presets.
 *
 * When `editingHud` is on, every control becomes a draggable, resizable box:
 * the player arranges the pad like a shooter HUD and the layout is stored on
 * their device.
 */
export function FullGamepad({
  onInput,
  labels,
  captions,
  accent,
  compact,
  className,
  showHint,
  haptics = true,
  hud,
  onHudChange,
  editingHud = false,
  onEditingHudChange,
}: FullGamepadProps) {
  const stickMove = useRef<Vector>(ZERO);
  const dpadMove = useRef<Vector>(ZERO);
  const dpadPressed = useRef<Set<string>>(new Set());
  const shellRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: HudItemId;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    rect: DOMRect;
  } | null>(null);
  const [boxes, setBoxes] = useState<Partial<Record<HudItemId, HudBox>>>({});
  const [selected, setSelected] = useState<HudItemId | null>(null);

  const emitMove = () => {
    onInput({
      kind: 'move',
      x: clamp(stickMove.current.x + dpadMove.current.x),
      y: clamp(stickMove.current.y + dpadMove.current.y),
    });
  };

  const setStickMove = (vector: Vector) => {
    stickMove.current = vector;
    emitMove();
  };

  const setDpad = (direction: string, down: boolean) => {
    if (down) dpadPressed.current.add(direction);
    else dpadPressed.current.delete(direction);
    let x = 0;
    let y = 0;
    if (dpadPressed.current.has('left')) x -= 1;
    if (dpadPressed.current.has('right')) x += 1;
    if (dpadPressed.current.has('up')) y -= 1;
    if (dpadPressed.current.has('down')) y += 1;
    dpadMove.current = { x: clamp(x), y: clamp(y) };
    emitMove();
  };

  const label = (id: GamepadButtonId) => labels?.[id] ?? DEFAULT_LABELS[id];

  // Every control gets a free position and size once the player edits the HUD.
  const hudStyle = (id: HudItemId): React.CSSProperties | undefined => {
    const item = hud?.[id];
    if (!item) return undefined;
    const base = id.startsWith('stick') ? 'var(--cp-stick-scale, 1)' : 'var(--cp-btn-scale, 1)';
    return {
      left: `${item.x}%`,
      top: `${item.y}%`,
      right: 'auto',
      bottom: 'auto',
      transform: `translate(-50%, -50%) scale(calc(${base} * ${item.scale}))`,
      transformOrigin: '50% 50%',
      zIndex: 2,
    };
  };

  // Fill in a starting layout the first time the editor opens, measured from
  // the untouched pad so nothing jumps when editing begins.
  useEffect(() => {
    if (!editingHud || !onHudChange) return;
    const shell = shellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const next: HudLayout = { ...(hud ?? {}) };
    let changed = false;
    shell.querySelectorAll<HTMLElement>('[data-hud-id]').forEach((element) => {
      const id = element.dataset.hudId as HudItemId;
      if (!id || next[id]) return;
      const box = element.getBoundingClientRect();
      next[id] = {
        x: clampPercent(((box.left + box.width / 2 - rect.left) / rect.width) * 100),
        y: clampPercent(((box.top + box.height / 2 - rect.top) / rect.height) * 100),
        scale: 1,
      };
      changed = true;
    });
    if (changed) onHudChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingHud]);

  // Keep the editor boxes glued to the rendered controls as they move and grow.
  useLayoutEffect(() => {
    if (!editingHud) return;
    const shell = shellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const next: Partial<Record<HudItemId, HudBox>> = {};
    shell.querySelectorAll<HTMLElement>('[data-hud-id]').forEach((element) => {
      const id = element.dataset.hudId as HudItemId;
      const box = element.getBoundingClientRect();
      next[id] = {
        x: round1(((box.left + box.width / 2 - rect.left) / rect.width) * 100),
        y: round1(((box.top + box.height / 2 - rect.top) / rect.height) * 100),
        w: round1((box.width / rect.width) * 100),
        h: round1((box.height / rect.height) * 100),
      };
    });
    setBoxes(next);
  }, [editingHud, hud]);

  const startDrag = (id: HudItemId, event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setSelected(id);
    const shell = shellRef.current;
    const item = hud?.[id];
    if (!shell || !item || !onHudChange) return;
    const rect = shell.getBoundingClientRect();
    dragRef.current = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX: item.x,
      origY: item.y,
      rect,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers cannot capture */
    }
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onHudChange) return;
    event.preventDefault();
    const x = clampPercent(drag.origX + ((event.clientX - drag.startX) / drag.rect.width) * 100);
    const y = clampPercent(drag.origY + ((event.clientY - drag.startY) / drag.rect.height) * 100);
    const current = hud?.[drag.id];
    onHudChange({ ...(hud ?? {}), [drag.id]: { x, y, scale: current?.scale ?? 1 } });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const adjustScale = (delta: number) => {
    if (!selected || !onHudChange) return;
    const item = hud?.[selected];
    if (!item) return;
    const scale = Math.round(Math.max(HUD_SCALE_MIN, Math.min(HUD_SCALE_MAX, item.scale + delta)) * 100) / 100;
    onHudChange({ ...(hud ?? {}), [selected]: { ...item, scale } });
  };

  const resetAll = () => {
    if (!onHudChange) return;
    onHudChange({});
    setSelected(null);
    onEditingHudChange?.(false);
  };

  const selectedScale = selected ? Math.round((hud?.[selected]?.scale ?? 1) * 100) : 100;

  return (
    <div
      className={`cp-pad ${compact ? 'compact' : ''} ${editingHud ? 'is-editing-hud' : ''} ${className ?? ''}`}
      style={accent ? ({ '--cp-pad-accent': accent } as React.CSSProperties) : undefined}
    >
      <div className="cp-pad-shell" ref={shellRef}>
        <PadButton
          hudId="lt"
          hudStyle={hudStyle('lt')}
          id="lt"
          label={label('lt')}
          className="cp-key lt"
          onInput={onInput}
          haptics={haptics}
        />
        <PadButton
          hudId="lb"
          hudStyle={hudStyle('lb')}
          id="lb"
          label={label('lb')}
          className="cp-key lb"
          onInput={onInput}
          haptics={haptics}
        />
        <PadButton
          hudId="rt"
          hudStyle={hudStyle('rt')}
          id="rt"
          label={label('rt')}
          className="cp-key rt"
          onInput={onInput}
          haptics={haptics}
        />
        <PadButton
          hudId="rb"
          hudStyle={hudStyle('rb')}
          id="rb"
          label={label('rb')}
          className="cp-key rb"
          onInput={onInput}
          haptics={haptics}
        />

        <div className="cp-dpad" aria-label="Direction pad" data-hud-id="dpad" style={hudStyle('dpad')}>
          {(['up', 'left', 'right', 'down'] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              className={`cp-dpad-key ${direction}`}
              aria-label={direction}
              onPointerDown={(event) => {
                event.preventDefault();
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  /* synthetic pointers cannot capture */
                }
                setDpad(direction, true);
                if (haptics) navigator.vibrate?.(6);
              }}
              onPointerUp={() => setDpad(direction, false)}
              onPointerCancel={() => setDpad(direction, false)}
              onPointerLeave={() => setDpad(direction, false)}
              onContextMenu={(event) => event.preventDefault()}
            />
          ))}
        </div>

        <PadButton
          hudId="guide"
          hudStyle={hudStyle('guide')}
          id="guide"
          label={label('guide')}
          className="cp-key guide"
          onInput={onInput}
          haptics={haptics}
        />
        <PadButton
          hudId="back"
          hudStyle={hudStyle('back')}
          id="back"
          label={label('back')}
          className="cp-key back"
          onInput={onInput}
          haptics={haptics}
        />
        <PadButton
          hudId="start"
          hudStyle={hudStyle('start')}
          id="start"
          label={label('start')}
          className="cp-key start"
          onInput={onInput}
          haptics={haptics}
        />
        {/* Optional extra power buttons (fighting games ship both through
            captions, e.g. a 4th special and a MAX-power move). */}
        {captions?.sp4 ? (
          <PadButton
            id="sp4"
            label={label('sp4')}
            caption={captions.sp4}
            className="cp-key sp4"
            onInput={onInput}
            haptics={haptics}
          />
        ) : null}
        {captions?.max ? (
          <PadButton
            id="max"
            label={label('max')}
            caption={captions.max}
            className="cp-key max"
            onInput={onInput}
            haptics={haptics}
          />
        ) : null}

        <div className="cp-face" aria-label="Action buttons" data-hud-id="face" style={hudStyle('face')}>
          <PadButton id="y" label={label('y')} caption={captions?.y} className="cp-key face y" onInput={onInput} haptics={haptics} />
          <PadButton id="x" label={label('x')} caption={captions?.x} className="cp-key face x" onInput={onInput} haptics={haptics} />
          <PadButton id="b" label={label('b')} caption={captions?.b} className="cp-key face b" onInput={onInput} haptics={haptics} />
          <PadButton id="a" label={label('a')} caption={captions?.a} className="cp-key face a" onInput={onInput} haptics={haptics} />
        </div>

        <PadStick
          hudId="stick-left"
          hudStyle={hudStyle('stick-left')}
          axis="move"
          label="Movement stick"
          className="cp-stick left"
          onChange={setStickMove}
          haptics={haptics}
        />
        <PadStick
          hudId="stick-right"
          hudStyle={hudStyle('stick-right')}
          axis="look"
          label="Camera stick"
          className="cp-stick right"
          haptics={haptics}
          onChange={(vector) => {
            const magnitude = Math.hypot(vector.x, vector.y);
            onInput({ kind: 'look', x: magnitude < 0.18 ? 0 : vector.x, y: magnitude < 0.18 ? 0 : vector.y });
          }}
        />

        {editingHud ? (
          <>
            <div className="cp-hud-editor" aria-hidden="true">
              {HUD_ITEM_IDS.map((id) => {
                const box = boxes[id];
                if (!box) return null;
                return (
                  <div
                    key={id}
                    className={`cp-hud-box ${selected === id ? 'is-selected' : ''}`}
                    style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }}
                    onPointerDown={(event) => startDrag(id, event)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <span className="cp-hud-box-label">{HUD_ITEM_LABELS[id]}</span>
                  </div>
                );
              })}
            </div>
            <div className="cp-hud-toolbar" role="toolbar" aria-label="HUD editor">
              <span className="cp-hud-toolbar-title">{selected ? HUD_ITEM_LABELS[selected] : 'Tap a control'}</span>
              <div className="cp-hud-toolbar-group">
                <button type="button" aria-label="Smaller" disabled={!selected} onClick={() => adjustScale(-0.1)}>
                  −
                </button>
                <span className="cp-hud-toolbar-value">{selectedScale}%</span>
                <button type="button" aria-label="Bigger" disabled={!selected} onClick={() => adjustScale(0.1)}>
                  +
                </button>
              </div>
              <div className="cp-hud-toolbar-group">
                <button type="button" onClick={resetAll}>
                  Reset
                </button>
                <button type="button" className="cp-hud-done" onClick={() => onEditingHudChange?.(false)}>
                  Done
                </button>
              </div>
            </div>
          </>
        ) : null}
      </div>
      {showHint ? <div className="cp-pad-hint">{showHint}</div> : null}
    </div>
  );
}

function PadButton({
  id,
  label,
  caption,
  className,
  onInput,
  haptics = true,
  hudId,
  hudStyle,
}: {
  id: GamepadButtonId;
  label: string;
  caption?: string;
  className: string;
  onInput: (input: PadInput) => void;
  haptics?: boolean;
  hudId?: HudItemId;
  hudStyle?: React.CSSProperties;
}) {
  const [pressed, setPressed] = useState(false);
  const release = () => {
    if (!pressed) return;
    setPressed(false);
    onInput({ kind: 'button', id, down: false });
  };
  return (
    <button
      type="button"
      className={`cp-button ${className} ${pressed ? 'pressed' : ''}`}
      aria-label={`Button ${label}`}
      data-hud-id={hudId}
      style={hudStyle}
      onPointerDown={(event) => {
        event.preventDefault();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* synthetic pointers and older engines cannot capture */
        }
        setPressed(true);
        if (haptics) navigator.vibrate?.(10);
        onInput({ kind: 'button', id, down: true });
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span>{label}</span>
      {caption ? <small className="cp-button-caption">{caption}</small> : null}
    </button>
  );
}

function PadStick({
  axis,
  label,
  className,
  onChange,
  haptics = true,
  hudId,
  hudStyle,
}: {
  axis: 'move' | 'look';
  label: string;
  className: string;
  onChange: (vector: Vector) => void;
  haptics?: boolean;
  hudId?: HudItemId;
  hudStyle?: React.CSSProperties;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const latest = useRef<Vector>(ZERO);
  const timer = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [knob, setKnob] = useState<Vector>(ZERO);
  const [engaged, setEngaged] = useState(false);

  const updateFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.34;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const distance = Math.hypot(dx, dy);
    if (distance > max) {
      dx = (dx / distance) * max;
      dy = (dy / distance) * max;
    }
    latest.current = { x: dx / max, y: dy / max };
    setKnob({ x: dx, y: dy });
  };

  const start = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!areaRef.current) return;
    active.current = event.pointerId;
    setEngaged(true);
    try {
      areaRef.current.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers and older engines cannot capture */
    }
    updateFromEvent(event);
    onChangeRef.current(latest.current);
    if (timer.current) window.clearInterval(timer.current);
    // Both axes repeat while held: movement keeps walking and the camera keeps
    // turning without needing a new pointermove for every tick. The camera stick
    // repeats faster so look tracks the thumb more smoothly.
    timer.current = window.setInterval(() => onChangeRef.current(latest.current), axis === 'look' ? 30 : 45);
  };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    event.preventDefault();
    updateFromEvent(event);
    if (axis === 'look') onChangeRef.current(latest.current);
  };

  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    active.current = null;
    latest.current = ZERO;
    setKnob(ZERO);
    setEngaged(false);
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    onChangeRef.current(ZERO);
    if (haptics) navigator.vibrate?.(8);
  };

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return (
    <div
      ref={areaRef}
      className={`cp-stick-base ${className} ${engaged ? 'is-active' : ''}`}
      role="application"
      aria-label={label}
      data-hud-id={hudId}
      style={hudStyle}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={(event) => {
        if (active.current === event.pointerId) end(event);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="cp-stick-ring" aria-hidden="true" />
      <span
        className="cp-stick-knob"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        aria-hidden="true"
      />
    </div>
  );
}
