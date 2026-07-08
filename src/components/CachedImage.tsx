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

export default function CachedImage({ src, alt, className, style, loading, onClick }: Props) {
  const [localSrc, setLocalSrc] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    getCachedImageUrl(src).then((url) => {
      if (mounted.current) setLocalSrc(url);
    });
    return () => { mounted.current = false; };
  }, [src]);

  if (!localSrc) {
    return <div className={className} style={{ ...style, background: 'var(--surface)' }} />;
  }

  return (
    <img
      src={localSrc}
      alt={alt ?? ''}
      className={className}
      style={style}
      loading={loading ?? 'lazy'}
      onClick={onClick}
    />
  );
}
