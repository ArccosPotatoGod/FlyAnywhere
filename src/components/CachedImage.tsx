import { useState, useEffect, useRef } from 'react';
import { getCachedImageUrl } from '../services/imageCache';

interface Props {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}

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

  if (!localSrc) {
    return <div ref={ref} className={className} style={{ ...style, background: 'var(--surface)' }} />;
  }

  return (
    <img ref={ref as any} src={localSrc} alt={alt ?? ''} className={className} style={style} onClick={onClick} />
  );
}
