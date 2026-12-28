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
        <div className="console-stage console-stage-intro">
          <div className="console-stage-visual" aria-hidden="true">
            <div className="console-device">
              <div className="console-device-screen">
                <span className="console-device-brand">CARTEL PLAY</span>
                <span className="console-device-title">Console mode</span>
                <span className="console-device-sub">Your phone becomes the controller.</span>
              </div>
              <div className="console-device-pad">
                <div className="pad-stick" />
                <div className="pad-buttons">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          </div>
          <div className="console-stage-copy">
            <div className="eyebrow">Cartel console</div>
            <h1>One screen. Phones as controllers.</h1>
            <p>
              Start a console session, scan the QR with your phone, and use it to control the site and supported games.
              No extra app install.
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
              <div><span>1</span><strong>Start session</strong><p>Get a real room code and QR on this screen.</p></div>
              <div><span>2</span><strong>Scan or enter code</strong><p>Open the join link on your phone and name your controller.</p></div>
              <div><span>3</span><strong>Play</strong><p>Navigate the site and control supported games from your phone.</p></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const phones = info?.phones ?? [];
  return (
    <div className="console-hub">
      <div className="console-hub-head">
        <div className="eyebrow">
          <span className={`console-dot ${connection === 'live' ? 'live' : ''}`} /> Console {session.code}
        </div>
        <h1>Pair your phone</h1>
        <p>Keep this screen open. Scan the QR or use the join link. Connected players appear below.</p>
      </div>

      <div className="console-stage">
        <div className="console-stage-visual" aria-hidden="true">
          <div className="console-device">
            <div className="console-device-screen">
              <span className="console-device-brand">CARTEL PLAY</span>
              <span className="console-device-title">Room {session.code}</span>
              <span className="console-device-sub">{phonesConnected > 0 ? `${phonesConnected} controller connected` : 'Waiting for a phone…'}</span>
            </div>
            <div className="console-device-pad">
              <div className="pad-stick" />
              <div className="pad-buttons">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
          <div className="console-player-slots">
            {[0, 1, 2, 3].map((i) => {
              const p = phones[i];
              return (
                <div key={i} className={`console-slot ${p?.connected ? 'connected' : ''}`}>
                  <span className="console-slot-dot" style={{ background: p?.color || 'rgba(216,204,184,0.18)' }} />
                  <div>
                    <strong>{p ? p.nickname : `Player ${i + 1}`}</strong>
                    <span>{p ? (p.connected ? `Connected · P${p.slot}` : 'Disconnected') : 'Open slot'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="console-pair-card">
          <div className="console-pair-top">
            <div className="console-pair-lead">
              <div className="eyebrow">Scan to connect</div>
              <h2>Use your phone as the controller</h2>
            </div>
            <span className={`badge ${phonesConnected > 0 ? '' : 'neutral'}`}>{phonesConnected > 0 ? 'Connected' : 'Waiting'}</span>
          </div>

          <div className="console-qr-section">
            <div className="console-qr-wrap">
              <div className="console-qr" dangerouslySetInnerHTML={{ __html: session.qrSvg }} aria-label={`QR code for console ${session.code}`} />
            </div>

            <div className="console-code-block">
              <div className="console-code-top">
                <span className="console-code-label">Room code</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(session.code).catch(() => undefined)} title="Copy code">
                  <Icon name="copy" size={13} />
                </button>
              </div>
              <strong>{session.code}</strong>
              <code>{session.joinUrl}</code>
              <div className="console-code-actions">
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
          </div>

          <div className="console-players-section">
            <div className="console-section-head">
              <h2>Players</h2>
              <span className="badge neutral">{phonesConnected}</span>
            </div>
            <div className="console-player-list">
              {[0, 1, 2, 3].map((i) => {
                const p = phones[i];
                return (
                  <div key={i} className={`console-player-row ${p?.connected ? 'connected' : ''}`}>
                    <span className="console-slot-dot" style={{ background: p?.color || 'rgba(216,204,184,0.18)' }} />
                    <div>
                      <strong>{p ? p.nickname : `Player ${i + 1}`}</strong>
                      <span>{p ? (p.connected ? `Connected · P${p.slot}` : 'Disconnected') : 'Open slot'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="console-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => { void endConsole(); navigate('/'); }}>
              <Icon name="logout" size={17} /> End console
            </button>
          </div>
          <p className="console-note">
            Tip: tap to click, two-finger drag to scroll. In a game, press <strong>Pointer</strong> on the phone to return to site control.
          </p>
        </div>
      </div>
    </div>
  );
}
