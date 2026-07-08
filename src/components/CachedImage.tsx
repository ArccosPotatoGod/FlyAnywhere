import { useState, useEffect, useRef } from 'react';
import { getCachedImageUrl } from '../services/imageCache';

interface Props {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}

/// Renders an <img> with disk caching. Only starts loading when the element
/// scrolls into view (IntersectionObserver), so pages with many images don't
/// download everything at once.
export default function CachedImage({ src, alt, className, style, onClick }: Props) {
  const [localSrc, setLocalSrc] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const el = ref.current;
    if (!el) return;

    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        obs.disconnect();
        getCachedImageUrl(src).then((url) => {
          if (mounted.current) setLocalSrc(url);
        });
      }
    }, { rootMargin: '200px' });

    obs.observe(el);
    return () => { mounted.current = false; obs.disconnect(); };
  }, [src]);

  return (
    <div ref={ref} style={{ width: '100%', height: '100%' }}>
      {localSrc ? (
        <img src={localSrc} alt={alt ?? ''} className={className} style={style} onClick={onClick} />
      ) : (
        <div className={className} style={{ ...style, background: 'var(--surface)' }} />
      )}
    </div>
  );
}
