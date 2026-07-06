import React, { useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import { useTaskStore } from '../../store/sessionStore';
import StatusIcon from '../../components/StatusIcon';
import './ChatDetailPage.css';

export default function ChatDetailPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { tasks, updateTask } = useTaskStore();
  const [viewerImage, setViewerImage] = useState<string | null>(null);
  const [viewerFilename, setViewerFilename] = useState<string>('image.png');

  // Download image to device
  const handleDownload = useCallback(async (url: string, filename: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Fallback: open in new tab
      window.open(url, '_blank');
    }
  }, []);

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
                  onClick={() => { setViewerImage(img.localPath); setViewerFilename(img.filename); }}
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
            className="image-download-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleDownload(viewerImage, viewerFilename);
            }}
          >
            <Download size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
