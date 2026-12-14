import { useEffect, useRef, useState } from 'react';
import type { GameControls } from '../lib/controls';
import type { HudLayout } from '../lib/controllerPrefs';
import { FullGamepad, type GamepadButtonId } from './FullGamepad';

export type GamepadInput =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'look'; x: number; y: number }
  | { kind: 'button'; id: string; down: boolean };

interface TouchGamepadProps {
  controls: GameControls;
  onInput: (input: GamepadInput) => void;
  accent?: string;
  compact?: boolean;
  haptics?: boolean;
  hud?: HudLayout;
  onHudChange?: (hud: HudLayout) => void;
  editingHud?: boolean;
  onEditingHudChange?: (editing: boolean) => void;
}

export function TouchGamepad({
  controls,
  onInput,
  accent,
  compact,
  haptics,
  hud,
  onHudChange,
  editingHud,
  onEditingHudChange,
}: TouchGamepadProps) {
  if (controls.layout === 'gamepad') {
    const labels: Partial<Record<GamepadButtonId, string>> = {};
    for (const button of controls.buttons) {
      labels[button.id as GamepadButtonId] = button.label;
    }
    return (
      <FullGamepad
        onInput={onInput}
        labels={labels}
        captions={controls.padCaptions}
        accent={accent}
        compact={compact}
        haptics={haptics}
        hud={hud}
        onHudChange={onHudChange}
        editingHud={editingHud}
        onEditingHudChange={onEditingHudChange}
      />
    );
  }
  return (
    <div
      className={`touch-gamepad ${compact ? 'compact' : ''}`}
      style={accent ? ({ '--pad-accent': accent } as React.CSSProperties) : undefined}
    >
      <div className="touch-gamepad-move">
        {controls.layout === 'dpad' ? (
          <TouchDpad onInput={onInput} />
        ) : controls.layout === 'steer' ? (
          <TouchSteer onInput={onInput} />
        ) : (
          <TouchJoystick onInput={onInput} />
        )}
      </div>
      <div className="touch-gamepad-actions">
        {controls.buttons.map((button) => (
          <TouchButton
            key={button.id}
            id={button.id}
            label={button.label}
            onInput={onInput}
            wide={controls.buttons.length <= 2}
          />
        ))}
      </div>
    </div>
  );
}

function TouchJoystick({ onInput }: { onInput: (input: GamepadInput) => void }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const latest = useRef({ x: 0, y: 0 });
  const timer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const updateFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.33;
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
    areaRef.current.setPointerCapture(event.pointerId);
    updateFromEvent(event);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      onInput({ kind: 'move', x: latest.current.x, y: latest.current.y });
    }, 45);
    onInput({ kind: 'move', x: latest.current.x, y: latest.current.y });
  };

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    event.preventDefault();
    updateFromEvent(event);
  };

  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current !== event.pointerId) return;
    active.current = null;
    latest.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    onInput({ kind: 'move', x: 0, y: 0 });
    navigator.vibrate?.(8);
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
      className="touch-stick"
      role="application"
      aria-label="Movement joystick"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={(event) => {
        if (active.current === event.pointerId) end(event);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="touch-stick-ring" aria-hidden="true" />
      <span
        className="touch-stick-knob"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        aria-hidden="true"
      />
    </div>
  );
}

const DPAD_VECTORS: Record<string, { x: number; y: number; arrow: string; area: string }> = {
  up: { x: 0, y: -1, arrow: '↑', area: 'up' },
  left: { x: -1, y: 0, arrow: '←', area: 'left' },
  right: { x: 1, y: 0, arrow: '→', area: 'right' },
  down: { x: 0, y: 1, arrow: '↓', area: 'down' },
};

function TouchDpad({ onInput }: { onInput: (input: GamepadInput) => void }) {
  const pressed = useRef<Set<string>>(new Set());
  const timer = useRef<number | null>(null);

  const emit = () => {
    let x = 0;
    let y = 0;
    for (const direction of pressed.current) {
      x += DPAD_VECTORS[direction]?.x ?? 0;
      y += DPAD_VECTORS[direction]?.y ?? 0;
    }
    onInput({ kind: 'move', x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) });
  };

  const start = (direction: string) => {
    pressed.current.add(direction);
    emit();
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(emit, 45);
    navigator.vibrate?.(6);
  };

  const end = (direction: string) => {
    pressed.current.delete(direction);
    if (!pressed.current.size && timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    emit();
  };

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return (
    <div className="touch-dpad" aria-label="Direction pad">
      {Object.entries(DPAD_VECTORS).map(([direction, vector]) => (
        <button
          key={direction}
          type="button"
          className={vector.area}
          aria-label={direction}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start(direction);
          }}
          onPointerUp={() => end(direction)}
          onPointerCancel={() => end(direction)}
          onPointerLeave={() => end(direction)}
          onContextMenu={(event) => event.preventDefault()}
        >
          {vector.arrow}
        </button>
      ))}
      <span className="center" aria-hidden="true" />
    </div>
  );
}

function TouchSteer({ onInput }: { onInput: (input: GamepadInput) => void }) {
  const pressed = useRef<Set<string>>(new Set());
  const timer = useRef<number | null>(null);

  const emit = () => {
    const x = pressed.current.has('right') ? 1 : pressed.current.has('left') ? -1 : 0;
    onInput({ kind: 'move', x, y: 0 });
  };

  const start = (direction: string) => {
    pressed.current.add(direction);
    emit();
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(emit, 45);
    navigator.vibrate?.(6);
  };

  const end = (direction: string) => {
    pressed.current.delete(direction);
    if (!pressed.current.size && timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    emit();
  };

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  return (
    <div className="touch-steer" aria-label="Steering pad">
      {(
        [
          { direction: 'left', arrow: '←', label: 'Steer left' },
          { direction: 'right', arrow: '→', label: 'Steer right' },
        ] as const
      ).map(({ direction, arrow, label }) => (
        <button
          key={direction}
          type="button"
          className={direction}
          aria-label={label}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start(direction);
          }}
          onPointerUp={() => end(direction)}
          onPointerCancel={() => end(direction)}
          onPointerLeave={() => end(direction)}
          onContextMenu={(event) => event.preventDefault()}
        >
          {arrow}
        </button>
      ))}
    </div>
  );
}

function TouchButton({
  id,
  label,
  onInput,
  wide,
}: {
  id: string;
  label: string;
  onInput: (input: GamepadInput) => void;
  wide?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  const release = () => {
    setPressed(false);
    onInput({ kind: 'button', id, down: false });
  };
  return (
    <button
      type="button"
      className={`touch-action ${pressed ? 'pressed' : ''} ${wide ? 'wide' : ''}`}
      aria-label={`Button ${label}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setPressed(true);
        navigator.vibrate?.(10);
        onInput({ kind: 'button', id, down: true });
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={() => {
        if (pressed) release();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}
