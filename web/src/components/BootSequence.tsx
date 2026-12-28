import { useEffect, useState } from 'react';
import { BrandLoading } from './BrandLoading';

interface BootSequenceProps {
  onDone?: () => void;
  ready?: boolean;
}

export function BootSequence({ onDone, ready = false }: BootSequenceProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!ready) return;
    setExiting(true);
    const timer = window.setTimeout(() => onDone?.(), 320);
    return () => window.clearTimeout(timer);
  }, [ready, onDone]);

  return <BrandLoading label="Starting Cartel Play" fullscreen className={exiting ? 'is-exiting' : ''} />;
}
