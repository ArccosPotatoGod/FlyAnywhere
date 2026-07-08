import { useState, useRef, useCallback } from 'react';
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

/// Get images around the current index for carousel effect
function getVisibleImages(images: ImageItem[], index: number) {
  const result: { image: ImageItem; position: number }[] = [];
  result.push({ image: images[index], position: 0 });
  if (index > 0) result.push({ image: images[index - 1], position: -1 });
  if (index < images.length - 1) result.push({ image: images[index + 1], position: 1 });
  return result;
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
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 375;

  const current = images[index];
  if (!current) return null;
  const visibleImages = getVisibleImages(images, index);

  const handleDownload = async () => {
    try {
      setDownloaded(false);
      const resp = await fetch(current.imagePath);
      const blob = await resp.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onloadend = () => { const s = r.result as string; const c = s.indexOf(','); resolve(c >= 0 ? s.slice(c + 1) : s); };
        r.onerror = reject;
        r.readAsDataURL(blob);
      });
      await Filesystem.writeFile({ path: current.filename ?? 'image.png', data: base64, directory: Directory.Documents, recursive: true });
      setDownloaded(true);
    } catch {
      try { window.open(current.imagePath, '_system'); } catch { /* ignore */ }
    }
  };

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipeDir.current = null;
    didMove.current = false;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;

    if (swipeDir.current === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      swipeDir.current = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      didMove.current = true;
    }

    if (swipeDir.current === 'h') {
      const atStart = index === 0 && dx > 0;
      const atEnd = index === images.length - 1 && dx < 0;
      if (atStart || atEnd) {
        setSwipeOffset(Math.sign(dx) * Math.pow(Math.abs(dx), 0.7) * 3);
      } else {
        setSwipeOffset(dx);
      }
    } else {
      setVerticalOffset(dy > 0 ? dy * 0.8 : dy * 0.3);
    }
  }, [index, images.length]);

  const handleTouchEnd = useCallback(() => {
    const threshold = 80;
    if (swipeDir.current === 'h') {
      if (swipeOffset < -threshold && index < images.length - 1) {
        setIndex(index + 1);
      } else if (swipeOffset > threshold && index > 0) {
        setIndex(index - 1);
      }
      setSwipeOffset(0);
    } else if (swipeDir.current === 'v') {
      if (verticalOffset > 120) onClose();
      setVerticalOffset(0);
    } else if (!didMove.current) {
      onClose();
    }
    swipeDir.current = null;
  }, [index, swipeOffset, verticalOffset, images.length, onClose]);

  const handleOverlayClick = () => {
    if (!didMove.current) onClose();
  };

  return (
    <div
      className="image-viewer-overlay"
      onClick={handleOverlayClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="image-viewer-track"
        style={{
          transform: `translateX(${swipeOffset}px)`,
          transition: swipeOffset === 0 ? 'transform 0.3s ease' : 'none',
        }}
      >
        {visibleImages.map(({ image, position }) => (
          <img
            key={image.imagePath + position}
            src={image.imagePath}
            alt=""
            className="image-viewer-img"
            style={{
              position: 'absolute',
              left: `${50 + position * 100}%`,
              transform: `translate(-50%, 0) translateY(${position === 0 ? verticalOffset : 0}px) scale(${position === 0 ? Math.max(0.5, 1 - Math.abs(verticalOffset) / 800) : 1})`,
            }}
          />
        ))}
      </div>
      {images.length > 1 && (
        <div className="image-viewer-counter">{index + 1} / {images.length}</div>
      )}
      <button className={`image-download-btn ${downloaded ? 'downloaded' : ''}`} onClick={(e) => { e.stopPropagation(); handleDownload(); }}>
        {downloaded ? <Check size={20} /> : <Download size={20} />}
      </button>
    </div>
  );
}
