import { useEffect, useRef, useState } from 'react';
import type { Game } from '../lib/types';

// Only generated, local gameplay recordings are allowed here. Hover never
// mounts or starts a game build inside the card or featured banner.
const gameplayClipSlugs = new Set([
  'arena-clash',
  'astro-drift',
  'blockfall',
  'cartel-combat',
  'cartel-war',
  'desk-racer',
  'memory-grid',
  'neon-runner',
  'paddle-duel',
  'pelican-campus-quest',
  'pixel-breakout',
  'snake-circuit',
  'sky-delivery-rush',
  'sparrow-sim',
  'wizard-chess-3d',
]);

export function GameArtworkPreview({ game, className = '', autoPlay = false }: { game: Game; className?: string; autoPlay?: boolean }) {
  const [active, setActive] = useState(autoPlay);
  const [clipFailed, setClipFailed] = useState(false);
  const hoverTimer = useRef<number | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const poster = game.bannerUrl || game.coverUrl || game.screenshots[0] || null;
  const hasClip = gameplayClipSlugs.has(game.slug) && !clipFailed;
  const clipUrl = `${import.meta.env.BASE_URL}game-previews/${game.slug}.webm`;

  const startPreview = () => {
    if (hoverTimer.current != null) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setActive(true), 240);
  };

  const stopPreview = () => {
    if (hoverTimer.current != null) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
    if (autoPlay) return;
    setActive(false);
    if (video.current) {
      video.current.pause();
      video.current.currentTime = 0;
    }
  };

  useEffect(() => {
    if (!active || !hasClip || !video.current) return;
    void video.current.play().catch(() => {
      // Autoplay can be blocked by a browser policy. The poster remains visible.
    });
  }, [active, hasClip]);

  useEffect(() => () => {
    if (hoverTimer.current != null) window.clearTimeout(hoverTimer.current);
  }, []);

  return (
    <div
      className={`game-art-preview ${active ? 'is-previewing' : ''} ${active && hasClip ? 'has-gameplay-clip' : ''} ${className}`}
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
      onFocus={startPreview}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) stopPreview();
      }}
    >
      {poster ? <img src={poster} alt="" loading="lazy" /> : <span className="game-art-fallback" aria-hidden="true" />}
      {hasClip ? (
        <video
          ref={video}
          src={clipUrl}
          muted
          loop
          playsInline
          preload={autoPlay ? 'metadata' : 'none'}
          aria-hidden="true"
          tabIndex={-1}
          onError={() => setClipFailed(true)}
        />
      ) : null}
    </div>
  );
}
