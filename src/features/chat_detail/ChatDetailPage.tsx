import React, { useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Check } from 'lucide-react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { useTaskStore } from '../../store/sessionStore';
import StatusIcon from '../../components/StatusIcon';
import './ChatDetailPage.css';

export default function ChatDetailPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { tasks } = useTaskStore();
  const [viewerImage, setViewerImage] = useState<string | null>(null);
  const [viewerFilename, setViewerFilename] = useState<string>('image.png');
  const [downloaded, setDownloaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }, []);

  // Download image using Capacitor Filesystem → saved to app documents
  const handleDownload = useCallback(async (url: string, filename: string) => {
    try {
      setDownloaded(false);
      // Fetch image as base64
      const response = await fetch(url);
      const blob = await response.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          // Strip data:image/...;base64, prefix
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      // Save to app's Documents directory (accessible via file manager)
      await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });

      setDownloaded(true);
      showToast(`已保存: ${filename}`);
    } catch (e) {
      console.error('Download error:', e);
      // Fallback: open image URL in system browser
      try {
        window.open(url, '_system');
        showToast('已打开系统浏览器查看');
      } catch {
        showToast('保存失败，请检查存储权限');
      }
    }
  }, [showToast]);

  // Find the task across all sessions
  let task = null;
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

  const time = new Date(task.createdAt).toLocaleString('zh-CN');

  return (
    <div className="chat-detail-page">
      <header className="chat-detail-bar">
        <button className="icon-btn" onClick={() => navigate(-1)}><ArrowLeft size={22} /></button>
        <span className="chat-detail-title">{task.promptText.slice(0, 30)}</span>
      </header>

      <main className="chat-detail-body">
        <div className="chat-time">{time}</div>

        {/* User prompt bubble */}
        <div className="chat-bubble user-bubble">
          <p>{task.promptText}</p>
        </div>

        {/* Assistant image bubble */}
        <div className="chat-bubble assistant-bubble">
          {task.status === 'queued' || task.status === 'loading' ? (
            <div className="bubble-loading">
              <StatusIcon status={task.status} />
              <span>{task.status === 'queued' ? '排队中...' : '生成中...'}</span>
            </div>
          ) : task.status === 'success' ? (
            <div className="bubble-images">
              {task.images.map((img) => (
                <img
                  key={img.id}
                  src={img.localPath}
                  alt={img.filename}
                  className="bubble-image"
                  onClick={() => { setViewerImage(img.localPath); setViewerFilename(img.filename); setDownloaded(false); }}
                />
              ))}
            </div>
          ) : task.status === 'timeout' ? (
            <div className="bubble-error">
              <StatusIcon status="timeout" />
              <span>生成超时</span>
            </div>
          ) : (
            <div className="bubble-error">
              <StatusIcon status="failed" />
              <span>{task.errorMessage ?? '生成失败'}</span>
            </div>
          )}
        </div>
      </main>

      {/* Image viewer modal */}
      {viewerImage && (
        <div className="image-viewer-overlay" onClick={() => setViewerImage(null)}>
          <img src={viewerImage} alt="preview" className="image-viewer-img" />
          <button
            className={`image-download-btn ${downloaded ? 'downloaded' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              handleDownload(viewerImage, viewerFilename);
            }}
          >
            {downloaded ? <Check size={20} /> : <Download size={20} />}
          </button>
        </div>
      )}

      {/* Toast */}
      {toast && <div className="image-viewer-toast">{toast}</div>}
    </div>
  );
}
