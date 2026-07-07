import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Plus, Send, ChevronUp, Sparkles, RefreshCw, Shuffle } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useTaskStore } from '../../store/sessionStore';
import { parseFillableComponents, postPrompt, getImageUrl, buildPrompt, fetchHistoryImages, fetchQueueState } from '../../services/comfyui';
import type { WorkflowInfo, ComponentInfo, TaskGroup, TaskStatus } from '../../types';
import { v4 as uuid } from 'uuid';
import Sidebar from '../sidebar/Sidebar';
import WorkflowSelector from '../workflow_selector/WorkflowSelector';
import StatusIcon from '../../components/StatusIcon';
import './ConversationPage.css';

export default function ConversationPage() {
  const navigate = useNavigate();
  const { sessions, currentSessionId, config, createSession, setCurrentSession, setSelectedComponent: persistComponent, getSelectedComponentId } = useSessionStore();
  // Reactive selectors for auto-update on polling events
  const tasks = useTaskStore((s) =>
    currentSessionId
      ? (s.tasks[currentSessionId] ?? []).slice().sort((a, b) => b.createdAt - a.createdAt)
      : []
  );
  const addTask = useTaskStore((s) => s.addTask);
  const updateTask = useTaskStore((s) => s.updateTask);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [workflowSheetOpen, setWorkflowSheetOpen] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [selectedComponent, setSelectedComponent] = useState<ComponentInfo | null>(null);
  const [components, setComponents] = useState<ComponentInfo[]>([]);
  const [componentPickerOpen, setComponentPickerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Restore scroll position on mount
  useEffect(() => {
    const saved = sessionStorage.getItem('conversation-scroll');
    if (saved && bodyRef.current) {
      bodyRef.current.scrollTop = parseInt(saved, 10);
    }
  }, []);

  const currentSession = sessions.find((s) => s.id === currentSessionId) ?? null;
  const setSeedBehavior = useSessionStore((s) => s.setSeedBehavior);
  const updateLastSeed = useSessionStore((s) => s.updateLastSeed);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Show toast
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Manual refresh for a single task — poll /queue and /history
  const refreshTask = useCallback(async (task: TaskGroup) => {
    if (!task.comfyuiTaskId) {
      showToast('任务尚未提交到服务器');
      return;
    }
    try {
      // Check queue state for queued tasks
      if (task.status === 'queued') {
        const queueState = await fetchQueueState();
        const runningIds = new Set<string>();
        for (const batch of queueState.queue_running) {
          for (const item of batch) {
            if (item.prompt_id) runningIds.add(item.prompt_id);
          }
        }
        if (runningIds.has(task.comfyuiTaskId)) {
          useTaskStore.getState().updateTask(task.id, { status: 'loading' });
          showToast('任务已开始执行');
          return;
        }
        // Also try history in case we missed the complete cycle
        const images = await fetchHistoryImages(task.comfyuiTaskId);
        if (images.length > 0) {
          useTaskStore.getState().updateTask(task.id, {
            status: 'success',
            images: images.map((img, i) => ({
              id: uuid(), groupId: task.id,
              localPath: getImageUrl(img.filename, img.subfolder, img.type),
              filename: img.filename, width: null, height: null, orderIndex: i,
            })),
          });
          showToast('图片已取回');
        } else {
          showToast('仍在排队中');
        }
      } else if (task.status === 'loading') {
        const images = await fetchHistoryImages(task.comfyuiTaskId);
        if (images.length > 0) {
          useTaskStore.getState().updateTask(task.id, {
            status: 'success',
            images: images.map((img, i) => ({
              id: uuid(), groupId: task.id,
              localPath: getImageUrl(img.filename, img.subfolder, img.type),
              filename: img.filename, width: null, height: null, orderIndex: i,
            })),
          });
          showToast('图片已取回');
        } else {
          showToast('仍在生成中');
        }
      } else if (task.status === 'success' || task.status === 'failed' || task.status === 'timeout') {
        showToast('任务已完成');
      }
    } catch {
      showToast('刷新失败，请检查网络');
    }
  }, [showToast]);

  // Expose overlay state for back-button handling
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('overlays', { detail: { sidebarOpen, workflowSheetOpen, componentPickerOpen } }));
  }, [sidebarOpen, workflowSheetOpen, componentPickerOpen]);

  // Listen for global toast events (e.g. from back-button handler)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { message: string };
      showToast(detail.message);
    };
    window.addEventListener('toast', handler);
    return () => window.removeEventListener('toast', handler);
  }, [showToast]);

  // Re-parse components when switching sessions (e.g. after page refresh)
  useEffect(() => {
    if (currentSession) {
      const raw = useSessionStore.getState().getWorkflow(currentSession.id);
      if (raw) {
        const comps = parseFillableComponents(raw, config.componentBlacklist, config.componentWhitelist);
        setComponents(comps);
        // Restore previously selected component, or default to first
        const savedId = getSelectedComponentId(currentSession.id);
        const restored = savedId ? comps.find((c) => c.id === savedId) : null;
        setSelectedComponent(restored ?? (comps.length > 0 ? comps[0] : null));
      } else {
        setComponents([]);
        setSelectedComponent(null);
      }
    } else {
      setComponents([]);
      setSelectedComponent(null);
    }
  }, [currentSessionId]);

  // Unified polling: /queue for status tracking, /history for results.
  // Uses a cycle counter to defer timeout on first poll — this prevents
  // incorrectly timing out tasks that completed while the app was closed.
  useEffect(() => {
    let cycle = 0;

    const timer = setInterval(async () => {
      try {
        const queueState = await fetchQueueState();

        // Collect all running prompt IDs
        const runningIds = new Set<string>();
        for (const batch of queueState.queue_running) {
          for (const item of batch) {
            if (item.prompt_id) runningIds.add(item.prompt_id);
          }
        }

        // Scan all tasks across all sessions
        const allTasks = useTaskStore.getState().tasks;
        const now = Date.now();
        const timeoutMs = config.timeoutMinutes * 60 * 1000;
        const applyTimeout = cycle > 0; // skip timeout on first cycle

        for (const sessionTasks of Object.values(allTasks)) {
          for (const t of sessionTasks) {
            if (!t.comfyuiTaskId) continue;

            if (t.status === 'queued') {
              // Check if now running on server
              if (runningIds.has(t.comfyuiTaskId)) {
                useTaskStore.getState().updateTask(t.id, { status: 'loading' });
              }
              // Also try /history — the task may have completed while app was closed
              const images = await fetchHistoryImages(t.comfyuiTaskId);
              if (images.length > 0) {
                useTaskStore.getState().updateTask(t.id, {
                  status: 'success',
                  images: images.map((img, i) => ({
                    id: uuid(), groupId: t.id,
                    localPath: getImageUrl(img.filename, img.subfolder, img.type),
                    filename: img.filename, width: null, height: null, orderIndex: i,
                  })),
                });
              }
              // Timeout for long-queued tasks (only after first rescue cycle)
              if (applyTimeout && timeoutMs > 0 && (now - t.createdAt) > timeoutMs) {
                useTaskStore.getState().updateTask(t.id, { status: 'timeout' });
              }
            } else if (t.status === 'loading') {
              // Check /history for completed results
              const images = await fetchHistoryImages(t.comfyuiTaskId);
              if (images.length > 0) {
                useTaskStore.getState().updateTask(t.id, {
                  status: 'success',
                  images: images.map((img, i) => ({
                    id: uuid(), groupId: t.id,
                    localPath: getImageUrl(img.filename, img.subfolder, img.type),
                    filename: img.filename, width: null, height: null, orderIndex: i,
                  })),
                });
              } else if (applyTimeout && timeoutMs > 0 && (now - t.createdAt) > timeoutMs) {
                useTaskStore.getState().updateTask(t.id, { status: 'timeout' });
              }
            }
          }
        }
      } catch { /* network error, ignore */ }
      cycle++;
    }, 2000);

    return () => clearInterval(timer);
  }, [config.timeoutMinutes]);

  // Create new session with workflow
  const handleCreateSession = async () => {
    setWorkflowSheetOpen(true);
  };

  const handleSelectWorkflow = async (workflow: WorkflowInfo) => {
    setWorkflowSheetOpen(false);
    const rawJson = (workflow.rawJson ?? {}) as Record<string, unknown>;
    createSession(workflow.id, workflow.name, rawJson);
    const comps = parseFillableComponents(rawJson, config.componentBlacklist, config.componentWhitelist);
    setComponents(comps);
    if (comps.length > 0) setSelectedComponent(comps[0]);
    showToast('会话已创建');
  };

  // Auto-grow textarea
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setPromptText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  };

  // Send prompt
  const handleSend = async () => {
    if (!currentSession || !selectedComponent || !promptText.trim()) return;

    const groupId = uuid();
    const now = Date.now();
    const task: TaskGroup = {
      id: groupId, sessionId: currentSession.id,
      promptText: promptText.trim(), componentId: selectedComponent.id,
      componentTitle: selectedComponent.title, comfyuiTaskId: null,
      status: 'queued', queuePosition: null, errorMessage: null,
      createdAt: now, completedAt: null, images: [],
    };

    addTask(currentSession.id, task);
    setPromptText('');
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    try {
      const rawWorkflow = useSessionStore.getState().getWorkflow(currentSession.id);
      if (!rawWorkflow) {
        updateTask(groupId, { status: 'failed', errorMessage: '未找到工作流数据' });
        showToast('请先选择工作流');
        return;
      }
      const seedBehavior = currentSession.seedBehavior ?? 'random';
      const lastSeed = currentSession.lastSeed ?? 0;
      const { workflow, newSeed } = buildPrompt(rawWorkflow, selectedComponent.id, promptText.trim(), seedBehavior, lastSeed);
      updateLastSeed(currentSession.id, newSeed);
      const promptId = await postPrompt(workflow);
      updateTask(groupId, { comfyuiTaskId: promptId, status: 'queued' });
    } catch (e: unknown) {
      console.error('Send error:', e);
      const err = e as { response?: { status?: number; data?: unknown }; message?: string };
      if (err.response?.status === 400) {
        const msg = `ComfyUI 400: ${JSON.stringify(err.response?.data).slice(0, 200)}`;
        updateTask(groupId, { status: 'failed', errorMessage: msg });
        showToast('请求被拒绝，请检查工作流格式');
      } else if (err.message?.includes('Network Error')) {
        updateTask(groupId, { status: 'failed', errorMessage: '网络错误' });
        showToast('网络错误，请检查 ComfyUI 是否运行');
      } else {
        updateTask(groupId, { status: 'failed', errorMessage: err.message ?? '未知错误' });
        showToast(`发送失败: ${err.message ?? '未知错误'}`);
      }
    }
  };

  // Handle Enter to send, Shift+Enter for newline
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="conversation-page">
      {/* AppBar */}
      <header className="app-bar">
        <button className="icon-btn" onClick={() => setSidebarOpen(true)}>
          <Menu size={22} />
        </button>
        <h1
          className="app-title"
          onClick={() => {
            if (currentSession) {
              const name = prompt('重命名会话:', currentSession.displayName);
              if (name) useSessionStore.getState().renameSession(currentSession.id, name);
            }
          }}
        >
          {currentSession?.displayName ?? 'Fly Anytime'}
        </h1>
        <button className="icon-btn" onClick={handleCreateSession}>
          <Plus size={22} />
        </button>
      </header>

      {/* Body */}
      <main
        className="conversation-body"
        ref={bodyRef}
        onScroll={() => {
          if (bodyRef.current) {
            sessionStorage.setItem('conversation-scroll', String(bodyRef.current.scrollTop));
          }
        }}
      >
        {!currentSession ? (
          <div className="empty-state">
            <Sparkles size={48} className="empty-icon" />
            <h2>欢迎使用 Fly Anytime</h2>
            <p>点击右上角 + 新建会话，选择一个工作流开始创作</p>
            <button className="btn-primary" onClick={handleCreateSession}>新建会话</button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <p style={{ color: 'var(--text-secondary)' }}>输入提示词开始创作</p>
          </div>
        ) : (
          <div className="task-list">
            {tasks.map((task) => (
              <div key={task.id} className="task-item" onClick={() => navigate(`/chat/${task.id}`)}>
                <StatusIcon status={task.status} />
                <div className="task-content">
                  <span className="task-text">{task.promptText}</span>
                  <span className="task-meta">{task.componentTitle}</span>
                </div>
                <button
                  className="task-refresh-btn"
                  title="刷新"
                  onClick={(e) => {
                    e.stopPropagation();
                    refreshTask(task);
                  }}
                >
                  <RefreshCw size={14} />
                </button>
                <ChevronUp size={16} style={{ transform: 'rotate(90deg)', opacity: 0.3 }} />
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Input Area */}
      {currentSession && (
        <footer className="input-area">
          {selectedComponent && (
            <div className="component-feedback">
              <span>▸ 将填充到: {selectedComponent.title}</span>
              {currentSession && (
                <button
                  className="seed-behavior-btn"
                  onClick={() => {
                    const behaviors: Array<'fixed' | 'random' | 'increment' | 'decrement'> = ['random', 'increment', 'decrement', 'fixed'];
                    const current = currentSession.seedBehavior ?? 'random';
                    const idx = behaviors.indexOf(current);
                    const next = behaviors[(idx + 1) % behaviors.length];
                    setSeedBehavior(currentSession.id, next);
                  }}
                  title="切换种子行为"
                >
                  <Shuffle size={11} />
                  <span>{{
                    random: '随机', increment: '递增', decrement: '递减', fixed: '固定'
                  }[currentSession.seedBehavior ?? 'random']}</span>
                </button>
              )}
            </div>
          )}
          <div className="input-row">
            <button
              className="input-btn"
              onClick={() => setComponentPickerOpen((v) => !v)}
            >
              <ChevronUp size={16} />
            </button>
            <div className="input-field-wrapper">
              <textarea
                ref={textareaRef}
                className="input-field"
                placeholder="输入提示词..."
                value={promptText}
                onChange={handleTextareaChange}
                onKeyDown={handleKeyDown}
                rows={1}
              />
            </div>
            <button
              className="input-btn send-btn"
              disabled={!selectedComponent || !promptText.trim()}
              onClick={handleSend}
            >
              <Send size={16} />
            </button>
          </div>

        </footer>
      )}

      {/* Component picker */}
      {componentPickerOpen && (
        <>
          <div className="overlay" onClick={() => setComponentPickerOpen(false)} />
          <div className="component-picker-floating">
            {components.length === 0 ? (
              <div className="component-option" style={{ color: 'var(--text-secondary)', padding: '12px 16px' }}>
                没有可填充的组件
              </div>
            ) : (
              components.map((c) => (
                <div
                  key={c.id}
                  className={`component-option ${selectedComponent?.id === c.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedComponent(c);
                    setComponentPickerOpen(false);
                    if (currentSession) persistComponent(currentSession.id, c);
                  }}
                >
                  <span>{c.title}</span>
                  <span className="comp-type">{c.type}</span>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* Sidebar */}
      {sidebarOpen && (
        <>
          <div className="overlay" onClick={() => setSidebarOpen(false)} />
          <Sidebar onClose={() => setSidebarOpen(false)} />
        </>
      )}

      {/* Workflow selector */}
      {workflowSheetOpen && (
        <WorkflowSelector
          key={Date.now()}
          onSelect={handleSelectWorkflow}
          onClose={() => setWorkflowSheetOpen(false)}
        />
      )}

      {/* Toast */}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
