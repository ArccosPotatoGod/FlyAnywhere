import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Menu, ChevronUp, Star } from 'lucide-react';
import { useFavoriteStore } from '../../store/favoriteStore';
import { useTaskStore } from '../../store/sessionStore';
import { useSessionStore } from '../../store/sessionStore';
import StatusIcon from '../../components/StatusIcon';
import TopTabs from '../../components/TopTabs';
import './FavoritePage.css';

export default function FavoritePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setSidebarOpen = useSessionStore((s) => s.setSidebarOpen);
  const folderId = searchParams.get('folder') ?? '';
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const folder = useFavoriteStore((s) => s.folders.find((f) => f.id === folderId));
  const entries = useFavoriteStore((s) => s.entries[folderId] ?? []);
  const isFavorited = useFavoriteStore((s) => s.isFavorited);
  const tasks = useTaskStore((s) => s.tasks);
  const imageColumns = useSessionStore((s) => s.config.imageColumns ?? 2);
  const tab = folder?.type ?? 'conversation';

  useEffect(() => {
    const saved = sessionStorage.getItem('favorites-scroll');
    const fromBack = sessionStorage.getItem('favorites-from-back');
    if (saved && fromBack === 'true' && bodyRef.current) {
      bodyRef.current.scrollTop = parseInt(saved, 10);
    }
    sessionStorage.removeItem('favorites-from-back');
  }, [folderId]);

  // Favorited conversations from this folder
  const favConversations = entries.map((e) => {
    for (const st of Object.values(tasks)) {
      const found = st.find((t) => t.id === e.targetId);
      if (found) return found;
    }
    return null;
  }).filter(Boolean);

  // Favorited images from this folder
  const favImages = entries.map((e) => {
    for (const st of Object.values(tasks)) {
      for (const t of st) {
        const msg = t.messages.find((m) => m.id === e.targetId);
        if (msg && msg.kind === 'image') return { ...msg, conversationTitle: t.promptText.slice(0, 20) };
      }
    }
    return null;
  }).filter(Boolean) as { id: string; kind: 'image'; imagePath: string; filename: string; timestamp: number; conversationTitle: string }[];

  if (!folder) {
    return (
      <div className="favorites-page">
        <header className="app-bar">
          <button className="icon-btn" onClick={() => setSidebarOpen(true)}><Menu size={22} /></button>
          <h1 className="app-title">收藏夹</h1>
          <div style={{ width: 36 }} />
        </header>
        <div className="empty-state" style={{ flex: 1 }}>
          <p style={{ color: 'var(--text-secondary)' }}>请从左边栏选择一个收藏夹</p>
        </div>
      </div>
    );
  }

  return (
    <div className="favorites-page">
      <header className="app-bar">
        <button className="icon-btn" onClick={() => setSidebarOpen(true)}>
          <Menu size={22} />
        </button>
        <TopTabs />
        <div style={{ width: 36 }} />
      </header>

      <main
        className="fav-body"
        ref={bodyRef}
        onScroll={() => {
          if (bodyRef.current) {
            sessionStorage.setItem('favorites-scroll', String(bodyRef.current.scrollTop));
          }
        }}
      >
        {tab === 'conversation' ? (
          favConversations.length === 0 ? (
            <div className="empty-state"><p style={{ color: 'var(--text-secondary)' }}>暂无收藏的对话</p></div>
          ) : (
            <div className="task-list">
              {favConversations.map((task: any) => (
                <div
                  key={task.id}
                  className="task-item"
                  style={{ position: 'relative' }}
                  onClick={() => {
                    sessionStorage.setItem('favorites-from-back', 'true');
                    navigate(`/chat/${task.id}`);
                  }}
                >
                  <button className="task-fav-star" onClick={(e) => { e.stopPropagation(); useFavoriteStore.getState().removeEntry(task.id); }}>
                    <Star size={16} fill="#f5a623" color="#f5a623" />
                  </button>
                  <StatusIcon status={task.status} />
                  <div className="task-content">
                    <span className="task-text">{task.promptText}</span>
                    <span className="task-meta">{task.componentTitle}</span>
                  </div>
                  <ChevronUp size={16} style={{ transform: 'rotate(90deg)', opacity: 0.3 }} />
                </div>
              ))}
            </div>
          )
        ) : favImages.length === 0 ? (
          <div className="empty-state"><p style={{ color: 'var(--text-secondary)' }}>暂无收藏的图片</p></div>
        ) : (
          <div className="image-grid" style={{ gridTemplateColumns: `repeat(${imageColumns}, 1fr)` }}>
            {favImages.map((img: any) => (
              <div key={img.id} className="image-thumb" style={{ position: 'relative' }}>
                <img src={img.imagePath} alt={img.filename} className="image-thumb-img" onClick={() => setViewerIndex(favImages.indexOf(img))} />
                <button className="image-thumb-star favorited" onClick={(e) => { e.stopPropagation(); useFavoriteStore.getState().removeEntry(img.id); }}>
                  <Star size={16} fill="#f5a623" color="#f5a623" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {viewerIndex !== null && (
        <div className="image-viewer-overlay" onClick={() => setViewerIndex(null)}>
          <img src={favImages[viewerIndex]?.imagePath} alt="preview" className="image-viewer-img" />
          <div style={{ position: 'fixed', top: 40, left: '50%', transform: 'translateX(-50%)', color: '#fff', zIndex: 201, fontSize: 14 }}>
            {viewerIndex + 1} / {favImages.length}
          </div>
        </div>
      )}
    </div>
  );
}
