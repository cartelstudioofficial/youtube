/** Slow ember glows and fine motion give every route a shared cinematic backdrop. */
export function AmbientBackground() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="ambient-wash wash-a" />
      <div className="ambient-wash wash-b" />
      <div className="ambient-drift ambient-drift-a" />
      <div className="ambient-drift ambient-drift-b" />
      <div className="ambient-grid" />
      <div className="ambient-particles">
        <i /><i /><i /><i /><i /><i /><i /><i />
      </div>
      <div className="ambient-vignette" />
    </div>
  );
}
