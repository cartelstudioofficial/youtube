import { Link } from 'react-router-dom';
import { Icon } from '../components/Icons';

function Code({ children }: { children: string }) {
  return (
    <pre
      style={{
        margin: 0,
        padding: 14,
        borderRadius: 10,
        background: '#121016',
        border: '1px solid var(--line)',
        overflow: 'auto',
        fontSize: 12,
        lineHeight: 1.65,
        fontFamily: "ui-monospace, 'Cascadia Mono', Consolas, monospace",
        color: '#d8d0e6',
      }}
    >
      <code>{children}</code>
    </pre>
  );
}

export function DeveloperDocs() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="panel">
        <p className="eyebrow">Integration guide</p>
        <h2 style={{ fontSize: 26, letterSpacing: '-0.03em', marginTop: 6 }}>Ship an HTML5 build</h2>
        <p className="muted" style={{ marginTop: 8, maxWidth: 700 }}>
          Cartel Play runs each game in a sandboxed iframe on a separate origin. You do not need a backend, a launcher
          or a framework: a ZIP with an entry HTML file is enough. The platform injects nothing into your build except
          the optional SDK script you include yourself.
        </p>
      </div>

      <div className="detail-section">
        <h3>Package layout</h3>
        <Code>{`my-game.zip
├─ index.html          ← entry point (configurable)
├─ game.js
├─ style.css
└─ assets/
   ├─ sprite.png
   └─ music.ogg`}</Code>
        <div className="check-list" style={{ marginTop: 14 }}>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Supported file types: HTML, JS, CSS, JSON, WASM, images, audio, video, fonts and Unity web payloads.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>All paths must be relative. Absolute paths, `..` segments, symlinks and executables are rejected.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Limits: 80 MB archive, 300 MB extracted, 4,000 entries, compression ratio capped at 220:1.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Cover and banner images are required; screenshots are optional. Images are re-encoded and served from the game origin.</span>
          </div>
        </div>
      </div>

      <div className="detail-section">
        <h3>Big screen + phone controllers</h3>
        <p className="small muted">
          Add the SDK before your game script. It exposes session state, player lists and controller input. The SDK is
          served from the game origin; do not bundle it.
        </p>
        <Code>{`<script src="/sdk/cartel-play-sdk.js"></script>
<script>
  const cp = window.CartelPlay;

  cp.on('session', ({ players, started }) => {
    renderLobby(players);
    if (started) startMatch();
  });

  cp.on('input', ({ playerId, slot, input }) => {
    if (input.kind === 'move') movePlayer(playerId, input.x, input.y);
    if (input.kind === 'button' && input.down) action(playerId, input.id);
  });

  cp.on('start', () => startMatch());
  cp.on('end', () => endMatch());

  cp.ready({ name: 'My Game', players: true });
</script>`}</Code>
        <p className="small muted" style={{ marginTop: 12 }}>
          Inputs arrive only while the room is started and are validated server-side against your declared button ids.
          Movement values are clamped to −1…1. The host display is not a controller.
        </p>
      </div>

      <div className="detail-section">
        <h3>Custom phone controller (optional)</h3>
        <p className="small muted">
          If the generated joystick and buttons are not enough, upload a second ZIP containing a touch controller. It
          runs in a sandboxed frame on the phone and talks to the platform through the controller SDK.
        </p>
        <Code>{`<script src="/sdk/cartel-controller-sdk.js"></script>
<script>
  const controller = window.CartelController;

  controller.on('context', ({ player, controllerConfig, game }) => {
    document.body.dataset.player = player.slot;
  });

  stick.addEventListener('pointermove', () => {
    controller.send({ kind: 'move', x, y });
  });
  jumpButton.addEventListener('pointerdown', () => {
    controller.send({ kind: 'button', id: 'a', down: true });
  });
</script>`}</Code>
        <p className="small muted" style={{ marginTop: 12 }}>
          Accepted inputs: <code>move</code> (x, y), <code>button</code> (id, down) and <code>dpad</code> (direction,
          down). Only ids declared in the controller configuration are accepted.
        </p>
      </div>

      <div className="detail-section">
        <h3>Review and publishing</h3>
        <div className="check-list">
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Validation runs synchronously before the submission is stored.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Preview links are signed, short-lived and scoped to your build path — no public URL exists before approval.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Approval publishes atomically and emits a catalogue event over WebSocket. Rejection unpublishes immediately.</span>
          </div>
          <div className="check-item ok">
            <Icon name="check" size={15} />
            <span>Resubmission creates a new version linked to the original record and keeps the review history.</span>
          </div>
        </div>
        <div className="inline-actions" style={{ marginTop: 16 }}>
          <Link to="/developer/new" className="btn btn-primary btn-sm">
            <Icon name="upload" size={14} />
            Submit a build
          </Link>
          <a href="/api/health" className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer">
            <Icon name="external" size={13} />
            API health
          </a>
        </div>
      </div>
    </div>
  );
}
