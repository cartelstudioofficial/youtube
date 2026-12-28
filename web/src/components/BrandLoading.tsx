interface BrandLoadingProps {
  label?: string;
  className?: string;
  fullscreen?: boolean;
}

/** Minimal Cartel Studio splash used while a platform screen is resolving data. */
export function BrandLoading({ label = 'Loading Cartel Play', className = '', fullscreen = false }: BrandLoadingProps) {
  return (
    <div
      className={`brand-loading ${fullscreen ? 'is-fullscreen' : ''} ${className}`}
      role="status"
      aria-label={label}
    >
      <img src={`${import.meta.env.BASE_URL}cartel-studio-splash.png`} alt="Cartel Studio" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
