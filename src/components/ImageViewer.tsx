import { useState, useCallback, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { Download, Check } from 'lucide-react';
import { Filesystem, Directory } from '@capacitor/filesystem';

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
  const [offset, setOffset] = useState(0);       // px offset from center
  const [transitioning, setTransitioning] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const vw = window.innerWidth;
  // Reset downloaded indicator when switching images
  useEffect(() => { setDownloaded(false); }, [index]);

  const current = images[index];
  if (!current) return null;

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
    } catch { /* ignore */ }
  };

  const finishSwipe = useCallback((dx: number) => {
    const threshold = vw * 0.15;
    if (dx < -threshold && index < images.length - 1) {
      setTransitioning(true);
      setOffset(-vw);
      setTimeout(() => {
        flushSync(() => { setIndex((i) => i + 1); setOffset(0); setTransitioning(false); });
      }, 300);
    } else if (dx > threshold && index > 0) {
      setTransitioning(true);
      setOffset(vw);
      setTimeout(() => {
        flushSync(() => { setIndex((i) => i - 1); setOffset(0); setTransitioning(false); });
      }, 300);
    } else {
      setTransitioning(true);
      setOffset(0);
      setTimeout(() => setTransitioning(false), 300);
    }
  }, [index, images.length, vw]);

  // --- Native event blocker (prevents clicks passing through portal) ---
  const overlayRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const prevent = (e: Event) => { e.preventDefault(); };
    el.addEventListener('touchstart', prevent, { capture: true, passive: false });
    el.addEventListener('touchend', prevent, { capture: true, passive: false });
    el.addEventListener('click', prevent, { capture: true });
  }, []);

  // Build the three visible slots
  const prevImg = index > 0 ? images[index - 1] : null;
  const nextImg = index < images.length - 1 ? images[index + 1] : null;

  const imgStyle: React.CSSProperties = {
    maxWidth: '95vw', maxHeight: '95vh', objectFit: 'contain',
    pointerEvents: 'none', userSelect: 'none',
  };

  return createPortal(
    <div
      ref={overlayRef}
      className="image-viewer-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="image-viewer-track"
        style={{
          transform: `translateX(${offset}px)`,
          transition: transitioning ? 'transform 0.3s ease' : 'none',
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          setTransitioning(false);
          const el = e.currentTarget;
          const startX = e.touches[0].clientX;
          const startY = e.touches[0].clientY;
          let dx = 0;
          let dy = 0;
          let dir: 'h' | 'v' | null = null;

          const onMove = (ev: TouchEvent) => {
            dx = ev.touches[0].clientX - startX;
            dy = ev.touches[0].clientY - startY;
            if (dir === null && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
              dir = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
            }
            if (dir === 'v') {
              setOffset(dy > 0 ? dy * 0.8 : dy * 0.3);
            } else {
              if ((index === 0 && dx > 0) || (index === images.length - 1 && dx < 0)) {
                setOffset(Math.sign(dx) * Math.pow(Math.abs(dx), 0.7) * 2);
              } else {
                setOffset(dx);
              }
            }
          };
          const onEnd = () => {
            el.removeEventListener('touchmove', onMove);
            el.removeEventListener('touchend', onEnd);
            if (dir === 'v' && dy > 100) {
              onClose();
            } else if (dir === 'h') {
              finishSwipe(dx);
            } else if (dir === null) {
              onClose(); // tap
            } else {
              setOffset(0); // vertical snap back
            }
          };
          el.addEventListener('touchmove', onMove, { passive: true });
          el.addEventListener('touchend', onEnd);
        }}
      >
        {/* Prev */}
        <div className="image-viewer-slot">
          {prevImg && <img src={prevImg.imagePath} alt="" style={imgStyle} />}
        </div>
        {/* Current */}
        <div className="image-viewer-slot">
          <img src={current.imagePath} alt="" style={imgStyle} />
        </div>
        {/* Next */}
        <div className="image-viewer-slot">
          {nextImg && <img src={nextImg.imagePath} alt="" style={imgStyle} />}
        </div>
      </div>

      {images.length > 1 && (
        <div className="image-viewer-counter">{index + 1} / {images.length}</div>
      )}
      <button className={`image-download-btn ${downloaded ? 'downloaded' : ''}`} onClick={(e) => { e.stopPropagation(); handleDownload(); }}>
        {downloaded ? <Check size={20} /> : <Download size={20} />}
      </button>
    </div>,
    document.body
  );
}
