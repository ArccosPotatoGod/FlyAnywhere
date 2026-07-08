import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTaskStore } from '../../store/sessionStore';
import { submitPromptToComfyUI } from '../../services/promptSubmit';
import { fetchHistoryImages, getImageUrl } from '../../services/comfyui';
import { v4 as uuid } from 'uuid';
import StatusIcon from '../../components/StatusIcon';
import PullToRefresh from '../../components/PullToRefresh';
import ImageThumbnail from '../../components/ImageThumbnail';
import ImageViewer from '../../components/ImageViewer';
import FavoriteFolderPicker from '../../components/FavoriteFolderPicker';
import { useFavoriteStore } from '../../store/favoriteStore';
import type { TaskGroup } from '../../types';
import './ChatDetailPage.css';

export default function ChatDetailPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { tasks } = useTaskStore();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [imgFavPicker, setImgFavPicker] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isImgFavorited = useFavoriteStore((s) => s.isFavorited);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }, []);

  // Continue generate — same prompt, new ComfyUI task added to queue
  const handleContinueGenerate = async () => {
    if (!task || !groupId) return;
    const promptId = await submitPromptToComfyUI(task.sessionId, task.promptText, groupId);
    if (promptId) {
      useTaskStore.getState().enqueue({ comfyuiTaskId: promptId, groupId });
      useTaskStore.getState().updateTask(groupId, { status: 'queued' });
      setTimeout(() => {
        bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
      }, 100);
    }
  };

  // Find the task across all sessions
  let task: TaskGroup | undefined;
  for (const sessionTasks of Object.values(tasks)) {
    task = sessionTasks.find((t) => t.id === groupId);
    if (task) break;
  }

  if (!task) {
    return (
      <div className="chat-detail-page">
        <header className="chat-detail-bar">
          <button className="icon-btn" onClick={() => navigate(-1)}><ArrowLeft size={22} /></button>
          <span>未找到记录</span>
        </header>
      </div>
    );
  }

  // Scroll to bottom only when new messages arrive (not on initial mount)
  const prevMsgLen = useRef(task.messages.length);
  useEffect(() => {
    if (task.messages.length > prevMsgLen.current) {
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
    }
    prevMsgLen.current = task.messages.length;
  }, [task.messages.length]);

  const time = new Date(task.createdAt).toLocaleString('zh-CN');
  const globalQueue = useTaskStore((s) => s.queue);
  const isRunning = globalQueue.some((e) => e.groupId === groupId);
  const pendingCount = globalQueue.filter((e) => e.groupId === groupId).length;

  // Collect all image messages for swipe browsing
  const imageMessages = useMemo(() =>
    task.messages.filter((m) => m.kind === 'image'),
    [task.messages]
  );
  const currentImage = viewerIndex !== null ? imageMessages[viewerIndex] : null;

  return (
    <div className="chat-detail-page">
      <header className="chat-detail-bar">
        <button className="icon-btn" onClick={() => navigate(-1)}><ArrowLeft size={22} /></button>
        <span className="chat-detail-title">{task.promptText.slice(0, 30)}</span>
      </header>

      <PullToRefresh
        scrollRef={bodyRef}
        onRefresh={async () => {
          const store = useTaskStore.getState();
          const head = store.queue[0];
          if (!head) { showToast('任务队列为空'); return; }
          const images = await fetchHistoryImages(head.comfyuiTaskId);
          if (images.length > 0) {
            store.dequeue();
            const msgs = [...(task?.messages ?? []), ...images.map((img) => ({
              id: uuid(), kind: 'image' as const,
              imagePath: getImageUrl(img.filename, img.subfolder, img.type),
              filename: img.filename, timestamp: Date.now(),
            }))];
            useTaskStore.getState().updateTask(head.groupId, {
              messages: msgs,
              status: useTaskStore.getState().queue.length === 0 ? 'success' : 'queued',
              completedAt: useTaskStore.getState().queue.length === 0 ? Date.now() : null,
            });
            showToast('图片已取回');
          } else {
            showToast('暂无新结果');
          }
        }}
      >
      <main className="chat-detail-body">
        <div className="chat-time">{time}</div>

        <div className="chat-bubble user-bubble">
          <p>{task.promptText}</p>
        </div>

        {/* Messages — each as its own bubble */}
        {task.messages.map((msg) => (
          <div key={msg.id} className="chat-bubble assistant-bubble">
            {msg.kind === 'image' ? (
              <ImageThumbnail
                src={msg.imagePath}
                filename={msg.filename ?? 'result'}
                favorited={isImgFavorited(msg.id)}
                onFavorite={() => setImgFavPicker(msg.id)}
                onClick={() => { const idx = imageMessages.findIndex((m) => m.id === msg.id); setViewerIndex(idx >= 0 ? idx : 0); setDownloaded(false); }}
              />
            ) : (
              <div className="bubble-text">
                <span>{msg.text}</span>
              </div>
            )}
          </div>
        ))}

        {/* Pending/running indicator — shown while queue has items */}
        {isRunning && (
          <div className="chat-bubble assistant-bubble">
            <div className="bubble-loading">
              <StatusIcon status={task.status} />
              <span>
                {task.status === 'queued' ? '排队中...' : '生成中...'}
                {pendingCount > 1 && ` (剩余 ${pendingCount} 个任务)`}
              </span>
            </div>
          </div>
        )}

        {/* Terminal states with no messages and no running tasks */}
        {!isRunning && task.messages.length === 0 && task.status === 'timeout' && (
          <div className="chat-bubble assistant-bubble">
            <div className="bubble-error">
              <StatusIcon status="timeout" />
              <span>生成超时</span>
            </div>
          </div>
        )}
        {!isRunning && task.messages.length === 0 && task.status === 'failed' && (
          <div className="chat-bubble assistant-bubble">
            <div className="bubble-error">
              <StatusIcon status="failed" />
              <span>生成失败</span>
            </div>
          </div>
        )}
      </main>
      </PullToRefresh>

      <footer className="chat-detail-footer">
        <button className="continue-generate-btn" onClick={handleContinueGenerate}>
          继续生成
        </button>
      </footer>

      {viewerIndex !== null && (
        <ImageViewer
          images={imageMessages.map((m) => ({ imagePath: m.imagePath, filename: m.filename ?? 'image.png' }))}
          initialIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}

      {toast && <div className="image-viewer-toast">{toast}</div>}

      {imgFavPicker && (
        <FavoriteFolderPicker
          type="image"
          targetId={imgFavPicker}
          onClose={() => setImgFavPicker(null)}
        />
      )}
    </div>
  );
}
