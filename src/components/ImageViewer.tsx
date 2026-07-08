import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, Check } from 'lucide-react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import CachedImage from './CachedImage';

interface ImageItem {
  imagePath: string;
  filename?: string;
}

interface Props {
  images: ImageItem[];
  initialIndex: number;
  onClose: () => void;
}

export default function ImageViewer({ images, initialIndex, onClose }: Props) {
  const [index, setIndex] = useState(initialIndex);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [verticalOffset, setVerticalOffset] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const swipeDir = useRef<'h' | 'v' | null>(null);
  const didMove = useRef(false);
  const touching = useRef(false);
  const skipTransition = useRef(false);
  const locked = useRef(false);

  if (!images[index]) return null;

  const vw = window.innerWidth;
  const prev = index > 0 ? images[index - 1] : null;
  const current = images[index];
  const next = index < images.length - 1 ? images[index + 1] : null;

  const handleDownload = async () => {
    try {
      setDownloaded(false);
      const resp = await fetch(current.imagePath);
      const blob = await resp.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onloadend = () => { const s = r.result as string; resolve(s.slice(s.indexOf(',') + 1)); };
        r.onerror = reject;
        r.readAsDataURL(blob);
      });
      await Filesystem.writeFile({ path: current.filename ?? 'image.png', data: base64, directory: Directory.Documents, recursive: true });
      setDownloaded(true);
    } catch {
      try { window.open(current.imagePath, '_system'); } catch { /* ignore */ }
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    // Always record position even if locked (prevents stale coordinates on unlock)
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    if (locked.current) return;
    touching.current = true;
    swipeDir.current = null;
    didMove.current = false;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (locked.current) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;

    if (swipeDir.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      swipeDir.current = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      didMove.current = true;
    }

    if (swipeDir.current === 'h') {
      const atStart = index === 0 && dx > 0;
      const atEnd = index === images.length - 1 && dx < 0;
      setSwipeOffset(atStart || atEnd ? Math.sign(dx) * Math.pow(Math.abs(dx), 0.7) * 2 : dx);
    } else {
      setVerticalOffset(dy > 0 ? dy * 0.7 : dy * 0.2);
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (locked.current) { swipeDir.current = null; return; }
    const threshold = 60;
    const vw = window.innerWidth;
    if (swipeDir.current === 'h') {
      if (swipeOffset < -threshold && index < images.length - 1) {
        locked.current = true;
        setSwipeOffset(-vw);
        setTimeout(() => {
          if (index >= images.length - 1) { locked.current = false; return; }
          skipTransition.current = true;
          setIndex((i) => i + 1);
          setSwipeOffset(0);
          requestAnimationFrame(() => { skipTransition.current = false; locked.current = false; });
        }, 300);
      } else if (swipeOffset > threshold && index > 0) {
        locked.current = true;
        setSwipeOffset(vw);
        setTimeout(() => {
          if (index <= 0) { locked.current = false; return; }
          skipTransition.current = true;
          setIndex((i) => i - 1);
          setSwipeOffset(0);
          requestAnimationFrame(() => { skipTransition.current = false; locked.current = false; });
        }, 300);
      } else {
        setSwipeOffset(0);
      }
    } else if (swipeDir.current === 'v') {
      if (verticalOffset > 100) onClose();
      setVerticalOffset(0);
    } else if (!didMove.current) {
      onClose();
    }
    swipeDir.current = null;
    touching.current = false;
  };

  const overlayRef = useRef<HTMLDivElement>(null);
  const onClickBg = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    if (e.target === e.currentTarget) onClose();
  };

  const scale = Math.max(0.5, 1 - Math.abs(verticalOffset) / 800);
  const animate = !touching.current && !skipTransition.current;

  // Block native touch → click chain at DOM level.
  // stopPropagation in React doesn't prevent native events from reaching elements
  // behind a portal. preventDefault on touchstart prevents the browser from
  // dispatching click events to elements underneath the overlay.
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const prevent = (e: Event) => { e.preventDefault(); };
    el.addEventListener('touchstart', prevent, { capture: true, passive: false });
    el.addEventListener('touchend', prevent, { capture: true, passive: false });
    el.addEventListener('click', prevent, { capture: true });
    return () => {
      el.removeEventListener('touchstart', prevent, true);
      el.removeEventListener('touchend', prevent, true);
      el.removeEventListener('click', prevent, true);
    };
  }, []);

  return createPortal(
    <div ref={overlayRef} className="image-viewer-overlay" onClick={onClickBg} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <div style={{
        position: 'absolute', top: 0, left: 0, width: '300vw', height: '100vh',
        transform: `translateX(${swipeOffset - vw}px)`,
        transition: animate ? 'transform 0.3s ease' : 'none',
      }}>
        {/* Previous */}
        {prev && (
          <div style={{ position: 'absolute', left: 0, width: '100vw', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CachedImage src={prev.imagePath} alt="" style={{ maxWidth: '95vw', maxHeight: '95vh', objectFit: 'contain', pointerEvents: 'none', userSelect: 'none' }} />
          </div>
        )}
        {/* Current */}
        <div style={{
          position: 'absolute', left: '100vw', width: '100vw', height: '100vh',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transform: `translateY(${verticalOffset}px) scale(${scale})`,
          transition: animate ? 'transform 0.3s ease' : 'none',
        }}>
          <img src={current.imagePath} alt="" style={{ maxWidth: '95vw', maxHeight: '95vh', objectFit: 'contain', pointerEvents: 'none', userSelect: 'none' }} />
        </div>
        {/* Next */}
        {next && (
          <div style={{ position: 'absolute', left: '200vw', width: '100vw', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={next.imagePath} alt="" style={{ maxWidth: '95vw', maxHeight: '95vh', objectFit: 'contain', pointerEvents: 'none', userSelect: 'none' }} />
          </div>
        )}
      </div>
      {images.length > 1 && <div className="image-viewer-counter">{index + 1} / {images.length}</div>}
      <button className={`image-download-btn ${downloaded ? 'downloaded' : ''}`} onClick={(e) => { e.stopPropagation(); handleDownload(); }}>
        {downloaded ? <Check size={20} /> : <Download size={20} />}
      </button>
    </div>,
    document.body
  );
}
