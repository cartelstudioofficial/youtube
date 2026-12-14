import { Icon } from './Icons';
import {
  CONTROLLER_SCALE_MAX,
  CONTROLLER_SCALE_MIN,
  DEFAULT_CONTROLLER_PREFS,
  type ControllerPrefs,
} from '../lib/controllerPrefs';

interface ControllerTuneProps {
  open: boolean;
  prefs: ControllerPrefs;
  onChange: (prefs: ControllerPrefs) => void;
  onClose: () => void;
  /** Opens the drag-and-drop HUD editor. Hidden when no pad is on screen. */
  onEditHud?: () => void;
}

/**
 * Bottom sheet for tuning the phone pad. Everything applies live: the sliders
 * write CSS custom properties on the controller page, so buttons resize while
 * the player drags.
 */
export function ControllerTune({ open, prefs, onChange, onClose, onEditHud }: ControllerTuneProps) {
  if (!open) return null;
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  return (
    <div className="tune-backdrop" role="presentation" onClick={onClose}>
      <section
        className="tune-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tune-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="tune-head">
          <div>
            <div className="eyebrow">Controller</div>
            <h2 id="tune-title">Customize buttons</h2>
          </div>
          <button type="button" className="tune-close" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {onEditHud ? (
          <button type="button" className="tune-edit-hud" onClick={onEditHud}>
            <span className="tune-edit-hud-icon">
              <Icon name="gamepad" size={18} />
            </span>
            <span>
              Edit HUD layout
              <small>Drag, resize and place every control, like a shooter HUD</small>
            </span>
            <Icon name="chevron-right" size={16} />
          </button>
        ) : null}

        <label className="tune-row" htmlFor="tune-button-size">
          <span className="tune-label">
            Button size
            <small>Face buttons, shoulders and centre keys</small>
          </span>
          <span className="tune-value">{percent(prefs.buttonScale)}</span>
          <input
            id="tune-button-size"
            type="range"
            min={CONTROLLER_SCALE_MIN}
            max={CONTROLLER_SCALE_MAX}
            step={0.05}
            value={prefs.buttonScale}
            onChange={(event) => onChange({ ...prefs, buttonScale: Number(event.target.value) })}
          />
        </label>

        <label className="tune-row" htmlFor="tune-stick-size">
          <span className="tune-label">
            Stick size
            <small>Both analog sticks</small>
          </span>
          <span className="tune-value">{percent(prefs.stickScale)}</span>
          <input
            id="tune-stick-size"
            type="range"
            min={CONTROLLER_SCALE_MIN}
            max={CONTROLLER_SCALE_MAX}
            step={0.05}
            value={prefs.stickScale}
            onChange={(event) => onChange({ ...prefs, stickScale: Number(event.target.value) })}
          />
        </label>

        <label className="tune-toggle" htmlFor="tune-haptics">
          <span className="tune-label">
            Vibration
            <small>Small buzz when you press and release</small>
          </span>
          <input
            id="tune-haptics"
            type="checkbox"
            checked={prefs.haptics}
            onChange={(event) => onChange({ ...prefs, haptics: event.target.checked })}
          />
        </label>

        <div className="tune-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(DEFAULT_CONTROLLER_PREFS)}>
            <Icon name="reset" size={13} />
            Reset
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
