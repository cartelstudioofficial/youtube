import { useEffect, useRef, useState } from 'react';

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
  | 'start';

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
}

interface Vector {
  x: number;
  y: number;
}

const ZERO: Vector = { x: 0, y: 0 };

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

/**
 * Xbox-style on-screen controller used by mobile play and the phone remote.
 * Left stick and D-pad drive movement, the right stick drives look/camera,
 * and every labelled button maps to a keyboard code through the game presets.
 */
export function FullGamepad({ onInput, labels, captions, accent, compact, className, showHint, haptics = true }: FullGamepadProps) {
  const stickMove = useRef<Vector>(ZERO);
  const dpadMove = useRef<Vector>(ZERO);
  const dpadPressed = useRef<Set<string>>(new Set());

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

  return (
    <div
      className={`cp-pad ${compact ? 'compact' : ''} ${className ?? ''}`}
      style={accent ? ({ '--cp-pad-accent': accent } as React.CSSProperties) : undefined}
    >
      <div className="cp-pad-shell">
        <PadButton id="lt" label={label('lt')} className="cp-key lt" onInput={onInput} haptics={haptics} />
        <PadButton id="lb" label={label('lb')} className="cp-key lb" onInput={onInput} haptics={haptics} />
        <PadButton id="rt" label={label('rt')} className="cp-key rt" onInput={onInput} haptics={haptics} />
        <PadButton id="rb" label={label('rb')} className="cp-key rb" onInput={onInput} haptics={haptics} />

        <div className="cp-dpad" aria-label="Direction pad">
          {(['up', 'left', 'right', 'down'] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              className={`cp-dpad-key ${direction}`}
              aria-label={direction}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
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

        <PadButton id="guide" label={label('guide')} className="cp-key guide" onInput={onInput} haptics={haptics} />
        <PadButton id="back" label={label('back')} className="cp-key back" onInput={onInput} haptics={haptics} />
        <PadButton id="start" label={label('start')} className="cp-key start" onInput={onInput} haptics={haptics} />

        <div className="cp-face" aria-label="Action buttons">
          <PadButton id="y" label={label('y')} caption={captions?.y} className="cp-key face y" onInput={onInput} haptics={haptics} />
          <PadButton id="x" label={label('x')} caption={captions?.x} className="cp-key face x" onInput={onInput} haptics={haptics} />
          <PadButton id="b" label={label('b')} caption={captions?.b} className="cp-key face b" onInput={onInput} haptics={haptics} />
          <PadButton id="a" label={label('a')} caption={captions?.a} className="cp-key face a" onInput={onInput} haptics={haptics} />
        </div>

        <PadStick
          axis="move"
          label="Movement stick"
          className="cp-stick left"
          onChange={setStickMove}
          haptics={haptics}
        />
        <PadStick
          axis="look"
          label="Camera stick"
          className="cp-stick right"
          haptics={haptics}
          onChange={(vector) => {
            const magnitude = Math.hypot(vector.x, vector.y);
            onInput({ kind: 'look', x: magnitude < 0.18 ? 0 : vector.x, y: magnitude < 0.18 ? 0 : vector.y });
          }}
        />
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
}: {
  id: GamepadButtonId;
  label: string;
  caption?: string;
  className: string;
  onInput: (input: PadInput) => void;
  haptics?: boolean;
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
}: {
  axis: 'move' | 'look';
  label: string;
  className: string;
  onChange: (vector: Vector) => void;
  haptics?: boolean;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const latest = useRef<Vector>(ZERO);
  const timer = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [knob, setKnob] = useState<Vector>(ZERO);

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
    try {
      areaRef.current.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers and older engines cannot capture */
    }
    updateFromEvent(event);
    onChangeRef.current(latest.current);
    if (timer.current) window.clearInterval(timer.current);
    if (axis === 'move') {
      timer.current = window.setInterval(() => onChangeRef.current(latest.current), 45);
    }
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
      className={`cp-stick-base ${className}`}
      role="application"
      aria-label={label}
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
