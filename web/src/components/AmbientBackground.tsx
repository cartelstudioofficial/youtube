/**
 * Quiet backdrop for the storefront: two barely-there lavender washes drifting
 * over pure black. No particles, no glow, no pointer tracking.
 */
export function AmbientBackground() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="ambient-wash wash-a" />
      <div className="ambient-wash wash-b" />
      <div className="ambient-vignette" />
    </div>
  );
}
