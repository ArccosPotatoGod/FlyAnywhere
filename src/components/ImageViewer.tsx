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

export default function ImageViewer({ images, initialIndex, onClose }: Props) {
  const [index, setIndex] = useState(initialIndex);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [verticalOffset, setVerticalOffset] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const swipeDir = useRef<'h' | 'v' | null>(null);
  const didMove = useRef(false);

  const current = images[index];
  if (!current) return null;

  const handleDownload = async () => {
    try {
      setDownloaded(false);
      const response = await fetch(current.imagePath);
      const blob = await response.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const fname = current.filename ?? 'image.png';
      await Filesystem.writeFile({ path: fname, data: base64, directory: Directory.Documents, recursive: true });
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
      if (verticalOffset > 120) { onClose(); }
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
      <img
        src={current.imagePath}
        alt="preview"
        className="image-viewer-img"
        style={{
          transform: `translateX(${swipeOffset}px) translateY(${verticalOffset}px) scale(${Math.max(0.5, 1 - Math.abs(verticalOffset) / 800)})`,
          transition: swipeOffset === 0 && verticalOffset === 0 ? 'transform 0.3s ease' : 'none',
        }}
      />
      {images.length > 1 && (
        <div className="image-viewer-counter">{index + 1} / {images.length}</div>
      )}
      <button className={`image-download-btn ${downloaded ? 'downloaded' : ''}`} onClick={(e) => { e.stopPropagation(); handleDownload(); }}>
        {downloaded ? <Check size={20} /> : <Download size={20} />}
      </button>
    </div>
  );
}
