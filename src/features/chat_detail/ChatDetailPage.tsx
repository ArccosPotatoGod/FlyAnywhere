import { useState, useCallback, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Check } from 'lucide-react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { useTaskStore } from '../../store/sessionStore';
import { submitPromptToComfyUI } from '../../services/promptSubmit';
import StatusIcon from '../../components/StatusIcon';
import type { ChatMessage, TaskGroup } from '../../types';
import './ChatDetailPage.css';

export default function ChatDetailPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { tasks } = useTaskStore();
  const [viewerImage, setViewerImage] = useState<string | null>(null);
  const [viewerFilename, setViewerFilename] = useState<string>('image.png');
  const [downloaded, setDownloaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);


  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }, []);

  const handleDownload = useCallback(async (url: string, filename: string) => {
    try {
      setDownloaded(false);
      const response = await fetch(url);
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
      await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      setDownloaded(true);
      showToast(`已保存: ${filename}`);
    } catch {
      try {
        window.open(url, '_system');
        showToast('已打开系统浏览器查看');
      } catch {
        showToast('保存失败，请检查存储权限');
      }
    }
  }, [showToast]);

  // Continue generate — same prompt, new ComfyUI task added to queue
  const handleContinueGenerate = async () => {
    if (!task || !groupId) return;
    const promptId = await submitPromptToComfyUI(task.sessionId, task.promptText, groupId);
    if (promptId) {
      const newQueue = [...task.uncompletedComfyuiTaskIds, promptId];
      useTaskStore.getState().updateTask(groupId, {
        uncompletedComfyuiTaskIds: newQueue,
        status: 'queued',
      });
      showToast('已提交生成请求');
      // Scroll to bottom after a brief delay (wait for loading bubble to render)
      setTimeout(() => {
        if (bodyRef.current) {
          bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
        }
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

  // Scroll to bottom when messages change or status changes
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [task.messages.length, task.status]);

  const time = new Date(task.createdAt).toLocaleString('zh-CN');
  const isRunning = task.uncompletedComfyuiTaskIds && task.uncompletedComfyuiTaskIds.length > 0;

  const renderMessage = (msg: ChatMessage) => {
    if (msg.kind === 'image') {
      return (
        <img
          key={msg.id}
          src={msg.imagePath}
          alt={msg.filename ?? 'result'}
          className="bubble-image"
          onClick={() => { setViewerImage(msg.imagePath); setViewerFilename(msg.filename ?? 'image.png'); setDownloaded(false); }}
        />
      );
    }
    return (
      <div key={msg.id} className="bubble-error">
        <StatusIcon status="failed" />
        <span>{msg.text}</span>
      </div>
    );
  };

  return (
    <div className="chat-detail-page">
      <header className="chat-detail-bar">
        <button className="icon-btn" onClick={() => navigate(-1)}><ArrowLeft size={22} /></button>
        <span className="chat-detail-title">{task.promptText.slice(0, 30)}</span>
      </header>

      <main className="chat-detail-body" ref={bodyRef}>
        <div className="chat-time">{time}</div>

        <div className="chat-bubble user-bubble">
          <p>{task.promptText}</p>
        </div>

        {/* Messages (images + text) */}
        {task.messages.length > 0 && (
          <div className="chat-bubble assistant-bubble">
            <div className="bubble-images">
              {task.messages.map(renderMessage)}
            </div>
          </div>
        )}

        {/* Pending/running indicator — shown while queue has items */}
        {isRunning && (
          <div className="chat-bubble assistant-bubble">
            <div className="bubble-loading">
              <StatusIcon status={task.status} />
              <span>
                {task.status === 'queued' ? '排队中...' : '生成中...'}
                {task.uncompletedComfyuiTaskIds.length > 1 && ` (剩余 ${task.uncompletedComfyuiTaskIds.length} 个任务)`}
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

      <footer className="chat-detail-footer">
        <button className="continue-generate-btn" onClick={handleContinueGenerate}>
          继续生成
        </button>
      </footer>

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

      {toast && <div className="image-viewer-toast">{toast}</div>}
    </div>
  );
}
