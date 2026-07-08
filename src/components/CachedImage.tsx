import { useState, useEffect, useRef } from 'react';
import { getCachedImageUrl } from '../services/imageCache';

interface Props {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
  onClick?: () => void;
}

/// Renders an <img> with local caching. On first load, downloads from remoteUrl
/// and caches via Capacitor Filesystem. Subsequent renders use the cached file.
export default function CachedImage({ src, alt, className, style, loading, onClick }: Props) {
  const [localSrc, setLocalSrc] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    getCachedImageUrl(src).then((url) => {
      if (mounted.current) setLocalSrc(url);
    });
    return () => { mounted.current = false; };
  }, [src]);

  // Show a transparent placeholder while loading
  return (
    <img
      src={localSrc ?? ''}
      alt={alt ?? ''}
      className={className}
      style={{ ...style, opacity: localSrc ? 1 : 0 }}
      loading={loading ?? 'lazy'}
      onClick={onClick}
    />
  );
}
