import { useEffect, useState, type ChangeEvent } from 'react';
import { api, uploadGame } from '../lib/api';
import type { CategoryWithCount, ControllerConfig } from '../lib/types';
import { Icon } from '../components/Icons';

export interface GameFormInitial {
  name?: string;
  shortDescription?: string;
  description?: string;
  categorySlug?: string;
  playerMin?: number;
  playerMax?: number;
  devices?: string[];
  inputs?: string[];
  playModes?: string[];
  aspectRatio?: string;
  controllerConfig?: unknown;
}

interface Props {
  endpoint: string;
  submitLabel: string;
  initial?: GameFormInitial;
  admin?: boolean;
  onSuccess: (data: Record<string, unknown>) => void;
  compact?: boolean;
}

const DEVICES = [
  { value: 'DESKTOP', label: 'Desktop' },
  { value: 'TABLET', label: 'Tablet' },
  { value: 'MOBILE', label: 'Phone' },
];
const INPUTS = [
  { value: 'KEYBOARD', label: 'Keyboard' },
  { value: 'MOUSE', label: 'Mouse' },
  { value: 'TOUCH', label: 'Touch' },
  { value: 'GAME_CONTROLLER', label: 'Gamepad' },
];
const MODES = [
  { value: 'SOLO', label: 'Solo' },
  { value: 'LOCAL_MULTIPLAYER', label: 'Local multiplayer' },
  { value: 'BIG_SCREEN', label: 'Big screen + phones' },
];

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

function controllerInitial(value: unknown): { layout: string; accent: string; hints: string; buttons: string } {
  if (value && typeof value === 'object') {
    const config = value as Partial<ControllerConfig>;
    return {
      layout: config.layout === 'dpad' ? 'dpad' : 'joystick',
      accent: config.accent ?? '#7855C7',
      hints: config.hints ?? '',
      buttons: (config.buttons ?? []).map((button) => button.label).join(', '),
    };
  }
  return { layout: 'joystick', accent: '#7855C7', hints: '', buttons: 'A, B' };
}

function extractErrors(error: unknown): string[] {
  const payload = (error as { details?: any }).details;
  const fieldErrors = payload?.details?.fieldErrors ?? payload?.fieldErrors;
  if (Array.isArray(fieldErrors)) {
    return fieldErrors.map((entry: any) => (entry?.field ? `${entry.field}: ${entry.message}` : String(entry?.message ?? entry)));
  }
  const validation = payload?.details?.validation ?? payload?.validation;
  if (validation?.errors?.length) return validation.errors as string[];
  return [(error as Error).message];
}

export function GameUploadForm({ endpoint, submitLabel, initial, admin, onSuccess, compact }: Props) {
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [name, setName] = useState(initial?.name ?? '');
  const [shortDescription, setShortDescription] = useState(initial?.shortDescription ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [categorySlug, setCategorySlug] = useState(initial?.categorySlug ?? 'action');
  const [playerMin, setPlayerMin] = useState(initial?.playerMin ?? 1);
  const [playerMax, setPlayerMax] = useState(initial?.playerMax ?? 1);
  const [devices, setDevices] = useState<string[]>(initial?.devices?.length ? initial.devices : ['DESKTOP']);
  const [inputs, setInputs] = useState<string[]>(initial?.inputs?.length ? initial.inputs : ['KEYBOARD']);
  const [playModes, setPlayModes] = useState<string[]>(initial?.playModes?.length ? initial.playModes : ['SOLO']);
  const [aspectRatio, setAspectRatio] = useState(initial?.aspectRatio ?? '16 / 9');
  const [entryFile, setEntryFile] = useState('index.html');
  const [controller, setController] = useState(() => controllerInitial(initial?.controllerConfig));

  const [packageFile, setPackageFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [screenshots, setScreenshots] = useState<File[]>([]);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [controllerFile, setControllerFile] = useState<File | null>(null);

  const [studioLabel, setStudioLabel] = useState('Cartel Studio');
  const [featured, setFeatured] = useState(false);
  const [publish, setPublish] = useState(true);

  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ categories: CategoryWithCount[] }>('/home')
      .then((data) => {
        if (cancelled) return;
        const visible = (data.categories ?? []).filter((category) => category.slug);
        setCategories(visible);
        setCategorySlug((current) => current || visible[0]?.slug || 'action');
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const bigScreen = playModes.includes('BIG_SCREEN');
  const localOrBig = bigScreen || playModes.includes('LOCAL_MULTIPLAYER');

  const changeDevice = (value: string) => {
    const next = toggle(devices, value);
    setDevices(next);
    if (next.includes('MOBILE') && !inputs.includes('TOUCH')) setInputs((current) => [...current, 'TOUCH']);
  };

  const changeMode = (value: string) => {
    const next = toggle(playModes, value);
    setPlayModes(next);
    if (next.includes('BIG_SCREEN') && playerMax < 2) setPlayerMax(2);
    if (next.includes('LOCAL_MULTIPLAYER') && playerMax < 2) setPlayerMax(2);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: string[] = [];
    if (!packageFile) nextErrors.push('Choose a ZIP build to upload.');
    if (!coverFile) nextErrors.push('Choose a cover image.');
    if (!bannerFile) nextErrors.push('Choose a banner image.');
    if (!categorySlug) nextErrors.push('Choose a category.');
    if (nextErrors.length) {
      setErrors(nextErrors);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      const config = {
        version: 1,
        layout: controller.layout === 'dpad' ? 'dpad' : 'joystick',
        accent: controller.accent,
        hints: controller.hints.trim() || undefined,
        buttons: controller.buttons
          .split(',')
          .map((label) => label.trim())
          .filter(Boolean)
          .slice(0, 4)
          .map((label, index) => ({
            id: label.toLowerCase().replace(/[^a-z0-9_-]/g, '') || `btn${index + 1}`,
            label: label.slice(0, 3),
          })),
      };
      const data = await uploadGame(
        endpoint,
        {
          name,
          shortDescription,
          description,
          categorySlug,
          playerMin: String(playerMin),
          playerMax: String(playerMax),
          devices: devices.join(','),
          inputs: inputs.join(','),
          playModes: playModes.join(','),
          aspectRatio,
          entryFile,
          controllerConfig: bigScreen || initial?.controllerConfig ? JSON.stringify(config) : undefined,
          ...(admin
            ? {
                studioLabel,
                featured: featured ? 'true' : 'false',
                publish: publish ? 'true' : 'false',
              }
            : {}),
        },
        {
          package: packageFile,
          cover: coverFile,
          banner: bannerFile,
          screenshots,
          source: sourceFile,
          controller: controllerFile,
        },
      );
      onSuccess((data ?? {}) as Record<string, unknown>);
    } catch (error) {
      setErrors(extractErrors(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit}>
      {errors.length ? (
        <div className="form-error">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      ) : null}

      <div className="panel" style={compact ? { padding: 18 } : undefined}>
        <div className="panel-head">
          <h3>Game details</h3>
        </div>
        <div className="form" style={{ gap: 14 }}>
          <div className="form-row">
            <div className="field">
              <label htmlFor="game-name">Game name</label>
              <input
                id="game-name"
                className="input"
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="game-category">Category</label>
              <select
                id="game-category"
                className="select-full"
                required
                value={categorySlug}
                onChange={(event) => setCategorySlug(event.target.value)}
              >
                {categories.length ? (
                  categories.map((category) => (
                    <option key={category.slug} value={category.slug}>
                      {category.name}
                    </option>
                  ))
                ) : (
                  <option value={categorySlug || 'action'}>Action</option>
                )}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="game-short">Short description</label>
            <input
              id="game-short"
              className="input"
              required
              minLength={10}
              maxLength={160}
              value={shortDescription}
              onChange={(event) => setShortDescription(event.target.value)}
              placeholder="One sentence that sells the game."
            />
            <span className="field-hint">{shortDescription.length}/160</span>
          </div>
          <div className="field">
            <label htmlFor="game-description">Description</label>
            <textarea
              id="game-description"
              className="textarea"
              required
              minLength={30}
              maxLength={6000}
              rows={5}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="How it plays, what makes it different, controls, tips…"
            />
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="game-aspect">Aspect ratio</label>
              <input
                id="game-aspect"
                className="input"
                required
                value={aspectRatio}
                onChange={(event) => setAspectRatio(event.target.value)}
                placeholder="16 / 9"
              />
              <span className="field-hint">Used to letterbox the player, e.g. 16 / 9 or 4 / 3.</span>
            </div>
            <div className="field">
              <label htmlFor="game-entry">Entry file</label>
              <input
                id="game-entry"
                className="input"
                value={entryFile}
                onChange={(event) => setEntryFile(event.target.value)}
                placeholder="index.html"
              />
              <span className="field-hint">Relative path inside the ZIP. Defaults to index.html.</span>
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Players, devices and input</h3>
        </div>
        <div className="form" style={{ gap: 14 }}>
          <div className="form-row">
            <div className="field">
              <label htmlFor="player-min">Minimum players</label>
              <input
                id="player-min"
                className="input"
                type="number"
                min={1}
                max={8}
                value={playerMin}
                onChange={(event) => setPlayerMin(Math.max(1, Math.min(8, Number(event.target.value) || 1)))}
              />
            </div>
            <div className="field">
              <label htmlFor="player-max">Maximum players</label>
              <input
                id="player-max"
                className="input"
                type="number"
                min={1}
                max={8}
                value={playerMax}
                onChange={(event) => setPlayerMax(Math.max(1, Math.min(8, Number(event.target.value) || 1)))}
              />
            </div>
          </div>
          <div className="field">
            <span className="field-hint">Play modes</span>
            <div className="check-row">
              {MODES.map((mode) => (
                <label key={mode.value} className="check">
                  <input
                    type="checkbox"
                    checked={playModes.includes(mode.value)}
                    onChange={() => changeMode(mode.value)}
                  />
                  {mode.label}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-hint">Devices</span>
            <div className="check-row">
              {DEVICES.map((device) => (
                <label key={device.value} className="check">
                  <input
                    type="checkbox"
                    checked={devices.includes(device.value)}
                    onChange={() => changeDevice(device.value)}
                  />
                  {device.label}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-hint">Input methods</span>
            <div className="check-row">
              {INPUTS.map((input) => (
                <label key={input.value} className="check">
                  <input
                    type="checkbox"
                    checked={inputs.includes(input.value)}
                    onChange={() => setInputs((current) => toggle(current, input.value))}
                  />
                  {input.label}
                </label>
              ))}
            </div>
            {devices.includes('MOBILE') && !inputs.includes('TOUCH') ? (
              <span className="field-error">Phone support needs touch input.</span>
            ) : null}
          </div>
          {localOrBig && playerMax < 2 ? (
            <span className="field-error">Multiplayer modes need room for at least 2 players.</span>
          ) : null}
        </div>
      </div>

      {bigScreen ? (
        <div className="panel">
          <div className="panel-head">
            <h3>Phone controller layout</h3>
          </div>
          <div className="form" style={{ gap: 14 }}>
            <p className="small muted">
              The platform renders a touch controller on each phone. Choose the movement layout and up to four action
              buttons. A custom controller ZIP can replace this entirely.
            </p>
            <div className="form-row">
              <div className="field">
                <label htmlFor="controller-layout">Movement</label>
                <select
                  id="controller-layout"
                  className="select-full"
                  value={controller.layout}
                  onChange={(event) => setController((current) => ({ ...current, layout: event.target.value }))}
                >
                  <option value="joystick">Joystick</option>
                  <option value="dpad">D-pad</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="controller-buttons">Action buttons</label>
                <input
                  id="controller-buttons"
                  className="input"
                  value={controller.buttons}
                  onChange={(event) => setController((current) => ({ ...current, buttons: event.target.value }))}
                  placeholder="A, B"
                />
                <span className="field-hint">Comma separated labels, 1–3 characters each.</span>
              </div>
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="controller-accent">Accent colour</label>
                <input
                  id="controller-accent"
                  className="input"
                  type="color"
                  value={controller.accent}
                  onChange={(event) => setController((current) => ({ ...current, accent: event.target.value }))}
                  style={{ height: 40, padding: 4 }}
                />
              </div>
              <div className="field">
                <label htmlFor="controller-hints">On-screen hint</label>
                <input
                  id="controller-hints"
                  className="input"
                  maxLength={140}
                  value={controller.hints}
                  onChange={(event) => setController((current) => ({ ...current, hints: event.target.value }))}
                  placeholder="Drag to move, tap A to dash."
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="panel">
        <div className="panel-head">
          <h3>Build package</h3>
          <span className="badge neutral">ZIP</span>
        </div>
        <div className="form" style={{ gap: 12 }}>
          <label className="drop-zone">
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setPackageFile(event.target.files?.[0] ?? null)}
            />
            <Icon name="upload" size={22} />
            <strong>{packageFile ? packageFile.name : 'Choose the game ZIP'}</strong>
            <span>{packageFile ? `${(packageFile.size / 1024 / 1024).toFixed(2)} MB selected` : 'HTML5 build, up to 80 MB'}</span>
          </label>
          <div className="callout">
            <Icon name="shield" size={15} />
            <span>
              The archive is checked for path traversal, unsafe extensions, entry limits and compression bombs. The
              entry file must exist and resolve inside the ZIP.
            </span>
          </div>
          <label className="drop-zone">
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(event) => setControllerFile(event.target.files?.[0] ?? null)}
            />
            <Icon name="phone" size={20} />
            <strong>{controllerFile ? controllerFile.name : 'Optional: custom controller ZIP'}</strong>
            <span>Only for Big Screen games. Must contain index.html.</span>
          </label>
          {controllerFile ? (
            <button type="button" className="text-btn" onClick={() => setControllerFile(null)}>
              Remove custom controller
            </button>
          ) : null}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Artwork</h3>
          <span className="badge neutral">PNG · JPG · WEBP</span>
        </div>
        <div className="form" style={{ gap: 12 }}>
          <div className="form-row">
            <label className="drop-zone">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
              />
              <Icon name="grid" size={20} />
              <strong>{coverFile ? coverFile.name : 'Cover image'}</strong>
              <span>Card artwork, roughly 16:10</span>
            </label>
            <label className="drop-zone">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setBannerFile(event.target.files?.[0] ?? null)}
              />
              <Icon name="monitor" size={20} />
              <strong>{bannerFile ? bannerFile.name : 'Banner image'}</strong>
              <span>Wide hero artwork, roughly 21:9</span>
            </label>
          </div>
          <label className="drop-zone">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(event) => setScreenshots(Array.from(event.target.files ?? []).slice(0, 5))}
            />
            <Icon name="eye" size={20} />
            <strong>{screenshots.length ? `${screenshots.length} screenshot(s) selected` : 'Screenshots (optional, up to 5)'}</strong>
            <span>PNG, JPG or WEBP, up to 6 MB each</span>
          </label>
          {screenshots.length ? (
            <button type="button" className="text-btn" onClick={() => setScreenshots([])}>
              Clear screenshots
            </button>
          ) : null}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Private source (optional)</h3>
        </div>
        <label className="drop-zone">
          <input type="file" accept=".zip,application/zip" onChange={(event) => setSourceFile(event.target.files?.[0] ?? null)} />
          <Icon name="shield" size={20} />
          <strong>{sourceFile ? sourceFile.name : 'Attach a source ZIP for reviewers'}</strong>
          <span>Stored privately, never served to players.</span>
        </label>
      </div>

      {admin ? (
        <div className="panel">
          <div className="panel-head">
            <h3>Internal publishing</h3>
          </div>
          <div className="form" style={{ gap: 14 }}>
            <div className="field">
              <label htmlFor="studio-label">Studio label</label>
              <input
                id="studio-label"
                className="input"
                value={studioLabel}
                maxLength={80}
                onChange={(event) => setStudioLabel(event.target.value)}
              />
            </div>
            <div className="check-row">
              <label className="check">
                <input type="checkbox" checked={featured} onChange={(event) => setFeatured(event.target.checked)} />
                Feature on the homepage
              </label>
              <label className="check">
                <input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} />
                Publish immediately
              </label>
            </div>
            <span className="field-hint">
              Unpublished builds stay private and can be previewed from the games table before going live.
            </span>
          </div>
        </div>
      ) : null}

      <div className="inline-actions">
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? <span className="spinner spinner-sm" /> : <Icon name="upload" size={16} />}
          {busy ? 'Uploading and validating…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
