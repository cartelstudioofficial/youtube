import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConsole } from '../context/ConsoleContext';
import { Icon } from '../components/Icons';

export function Console() {
  const navigate = useNavigate();
  const { session, info, connection, phonesConnected, startConsole, endConsole } = useConsole();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    setCreating(true);
    setError('');
    try {
      await startConsole();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  if (!session) {
    return (
      <div className="console-hub">
        <div className="console-hub-head">
          <div className="eyebrow">Cartel console</div>
          <h1>Turn this screen into the console.</h1>
          <p>
            Start a session, scan the code with your phone, and the phone becomes a trackpad and gamepad for the whole
            site. Pick any game afterwards — its controls follow automatically.
          </p>
          {error ? <div className="form-error">{error}</div> : null}
          <div className="console-hub-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void create()} disabled={creating}>
              <Icon name="gamepad" size={18} />
              {creating ? 'Creating session…' : 'Start console session'}
            </button>
            <Link to="/games" className="btn btn-secondary btn-lg">
              Browse games
            </Link>
          </div>
          <div className="console-steps">
            <div><span>1</span><strong>Start a session</strong><p>A six-character code and QR appear on this screen.</p></div>
            <div><span>2</span><strong>Connect a phone</strong><p>Open the remote link and give the controller a name.</p></div>
            <div><span>3</span><strong>Control everything</strong><p>Drag to move, tap to click, scroll with two fingers, play with the pad.</p></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="console-hub">
      <div className="console-hub-head">
        <div className="eyebrow">
          <span className={`console-dot ${connection === 'live' ? 'live' : ''}`} /> Console {session.code}
        </div>
        <h1>Your phone is the controller.</h1>
        <p>
          Keep this tab open on the big screen. The phone can scroll and click this entire site, and when a game is
          running its controls become that game's controls.
        </p>
      </div>

      <div className="console-hub-grid">
        <div className="console-pair-card">
          <div className="console-qr" dangerouslySetInnerHTML={{ __html: session.qrSvg }} aria-label={`QR code for console ${session.code}`} />
          <div className="console-code-block">
            <span>Console code</span>
            <strong>{session.code}</strong>
            <code>{session.joinUrl}</code>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void navigator.clipboard?.writeText(session.joinUrl).catch(() => undefined)}
            >
              <Icon name="copy" size={14} />
              Copy join link
            </button>
          </div>
        </div>

        <div className="console-phones-card">
          <div className="console-phones-head">
            <h2>Controllers</h2>
            <span className="badge neutral">{phonesConnected} / {session.maxPhones}</span>
          </div>
          <div className="console-phone-list">
            {(info?.phones ?? []).length ? (
              (info?.phones ?? []).map((phone) => (
                <div key={phone.id} className={`console-phone-row ${phone.connected ? 'is-live' : ''}`}>
                  <span className="console-phone-dot" style={{ background: phone.color }} />
                  <strong>{phone.nickname}</strong>
                  <span>P{phone.slot}</span>
                  <em>{phone.connected ? 'connected' : 'offline'}</em>
                </div>
              ))
            ) : (
              <p className="console-empty">No phones yet. Scan the QR or open the join link on your phone.</p>
            )}
          </div>
          <div className="console-phone-actions">
            <Link to="/games" className="btn btn-primary">
              <Icon name="grid" size={16} />
              Pick a game
            </Link>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void endConsole();
                navigate('/');
              }}
            >
              End console
            </button>
          </div>
          <p className="console-note">
            Two-finger drag scrolls. Tap to click. In a game, press <strong>Pointer</strong> on the phone to reach the
            site again.
          </p>
        </div>
      </div>

      <div className="console-hub-foot">
        <div className="console-legend">
          <span><Icon name="touch" size={15} /> Drag to move the cursor</span>
          <span><Icon name="check" size={15} /> Tap to click</span>
          <span><Icon name="gamepad" size={15} /> Pad appears per game</span>
        </div>
        <Link to="/games" className="console-banner-link">Browse the catalogue →</Link>
      </div>
    </div>
  );
}
