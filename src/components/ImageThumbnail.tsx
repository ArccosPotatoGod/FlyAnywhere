import { Star } from 'lucide-react';
import CachedImage from './CachedImage';

interface Props {
  src: string;
  filename: string;
  width?: number | string;
  height?: number | string;
  favorited: boolean;
  onFavorite: () => void;
  onClick: () => void;
}

export default function ImageThumbnail({ src, filename, favorited, onFavorite, onClick, width, height }: Props) {
  return (
    <div className="image-thumb" style={{ width: width ?? '100%', height: height ?? 'auto', position: 'relative' }}>
      <CachedImage
        src={src}
        alt={filename}
        className="image-thumb-img"
        onClick={onClick}
      />
      <button
        className={`image-thumb-star ${favorited ? 'favorited' : ''}`}
        onClick={(e) => { e.stopPropagation(); onFavorite(); }}
      >
        <Star size={16} fill={favorited ? '#f5a623' : 'none'} color={favorited ? '#f5a623' : '#fff'} />
      </button>
    </div>
  );
}
