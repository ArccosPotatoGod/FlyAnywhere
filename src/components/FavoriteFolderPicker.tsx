import React from 'react';
import { X } from 'lucide-react';
import { useFavoriteStore } from '../store/favoriteStore';

interface Props {
  type: 'conversation' | 'image';
  targetId: string;
  onClose: () => void;
}

export default function FavoriteFolderPicker({ type, targetId, onClose }: Props) {
  const folders = useFavoriteStore((s) => s.getFoldersByType(type));
  const addEntry = useFavoriteStore((s) => s.addEntry);
  const removeEntry = useFavoriteStore((s) => s.removeEntry);
  const isFavorited = useFavoriteStore((s) => s.isFavorited(targetId));

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="folder-picker">
        <div className="folder-picker-header">
          <span>选择收藏夹</span>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="folder-picker-list">
          {folders.map((f) => {
            const isInThis = useFavoriteStore.getState().entries[f.id]?.some((e) => e.targetId === targetId);
            return (
              <div
                key={f.id}
                className={`folder-picker-item ${isInThis ? 'selected' : ''}`}
                onClick={() => {
                  if (isInThis) {
                    removeEntry(targetId);
                  } else {
                    addEntry(f.id, targetId);
                  }
                  onClose();
                }}
              >
                <span>{f.name}</span>
                {f.isDefault && <span className="folder-picker-default">默认</span>}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
