import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Plus, Send, ChevronUp, Sparkles, RefreshCw, Shuffle } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useTaskStore } from '../../store/sessionStore';
import { parseFillableComponents, getImageUrl, fetchHistoryImages, fetchQueueState } from '../../services/comfyui';
import { submitPromptToComfyUI } from '../../services/promptSubmit';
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

  // Manual refresh — check the global queue head
  const refreshTask = useCallback(async (task: TaskGroup) => {
    const store = useTaskStore.getState();
    const head = store.queue[0];
    if (!head) {
      showToast('任务队列为空');
      return;
    }
    try {
      const images = await fetchHistoryImages(head.comfyuiTaskId);
      if (images.length > 0) {
        store.dequeue();
        const newMsgs = [...task.messages, ...images.map((img) => ({
          id: uuid(), kind: 'image' as const,
          imagePath: getImageUrl(img.filename, img.subfolder, img.type),
          filename: img.filename, timestamp: Date.now(),
        }))];
        useTaskStore.getState().updateTask(head.groupId, {
          messages: newMsgs,
          status: useTaskStore.getState().queue.length === 0 ? 'success' : 'queued',
          completedAt: useTaskStore.getState().queue.length === 0 ? Date.now() : null,
        });
        showToast('图片已取回');
        return;
      }

      const queueState = await fetchQueueState();
      const activeIds = new Set<string>();
      for (const list of [queueState.queue_running, queueState.queue_pending]) {
        for (const batch of list) {
          for (const item of batch) {
            if (item.prompt_id) activeIds.add(item.prompt_id);
          }
        }
      }
      if (activeIds.has(head.comfyuiTaskId)) {
        showToast('任务在队列中');
      } else {
        showToast('任务不在 ComfyUI 队列中');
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

  // Unified polling — only check the HEAD of the global FIFO queue.
  // When it completes, pop it and check the next. Update corresponding conversation.
  useEffect(() => {
    let cycle = 0;

    const timer = setInterval(async () => {
      try {
        const store = useTaskStore.getState();
        const head = store.queue[0];
        if (!head) return; // nothing to do

        const now = Date.now();
        const timeoutMs = config.timeoutMinutes * 60 * 1000;

        // Track which conversations have pending tasks
        const activeGroupIds = new Set(store.queue.map((e) => e.groupId));
        // Update all conversation statuses
        for (const sessionTasks of Object.values(store.tasks)) {
          for (const t of sessionTasks) {
            if (activeGroupIds.has(t.id)) {
              // Conversation has pending tasks — update status
              if (t.status !== 'queued' && t.status !== 'loading') {
                useTaskStore.getState().updateTask(t.id, { status: 'queued' });
              }
            } else {
              // No pending tasks → done
              if (t.status !== 'success' && t.messages.length > 0) {
                useTaskStore.getState().updateTask(t.id, { status: 'success', completedAt: t.completedAt ?? now });
              }
            }
          }
        }

        // Check ComfyUI queue for head task
        const queueState = await fetchQueueState();
        const activeIds = new Set<string>();
        for (const list of [queueState.queue_running, queueState.queue_pending]) {
          for (const batch of list) {
            for (const item of batch) {
              if (item.prompt_id) activeIds.add(item.prompt_id);
            }
          }
        }

        // Check /history for head
        const images = await fetchHistoryImages(head.comfyuiTaskId);
        if (images.length > 0) {
          // Head completed → pop and add to conversation
          store.dequeue();
          const target = useTaskStore.getState().tasks;
          let group: TaskGroup | undefined;
          for (const st of Object.values(target)) {
            group = st.find((t) => t.id === head.groupId);
            if (group) break;
          }
          if (group) {
            const newMsgs = [...group.messages, ...images.map((img) => ({
              id: uuid(), kind: 'image' as const,
              imagePath: getImageUrl(img.filename, img.subfolder, img.type),
              filename: img.filename, timestamp: now,
            }))];
            useTaskStore.getState().updateTask(head.groupId, {
              messages: newMsgs,
              status: useTaskStore.getState().queue.length === 0 ? 'success' : 'queued',
              completedAt: useTaskStore.getState().queue.length === 0 ? now : null,
            });
          }
          return;
        }

        // Update status based on queue presence
        if (activeIds.has(head.comfyuiTaskId)) {
          useTaskStore.getState().updateTask(head.groupId, { status: 'loading' });
        } else if (cycle > 0 && timeoutMs > 0) {
          // Not in /history, not in /queue — check timeout
          const target = useTaskStore.getState().tasks;
          let group: TaskGroup | undefined;
          for (const st of Object.values(target)) {
            group = st.find((t) => t.id === head.groupId);
            if (group) break;
          }
          if (group && (now - group.createdAt) > timeoutMs) {
            // Timeout: pop and add error message
            store.dequeue();
            const newMsgs = [...group.messages, { id: uuid(), kind: 'text' as const, text: '生成超时', timestamp: now }];
            useTaskStore.getState().updateTask(head.groupId, {
              messages: newMsgs,
              status: useTaskStore.getState().queue.length === 0 ? 'timeout' : 'queued',
            });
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

  // Send prompt — creates new TaskGroup
  const handleSend = async () => {
    if (!currentSession || !selectedComponent || !promptText.trim()) return;

    const groupId = uuid();
    const now = Date.now();
    const task: TaskGroup = {
      id: groupId, sessionId: currentSession.id,
      promptText: promptText.trim(), componentId: selectedComponent.id,
      componentTitle: selectedComponent.title,
      status: 'queued', queuePosition: null,
      createdAt: now, completedAt: null, messages: [],
    };

    addTask(currentSession.id, task);
    setPromptText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const promptId = await submitPromptToComfyUI(currentSession.id, promptText.trim(), groupId);
    if (promptId) {
      useTaskStore.getState().enqueue({ comfyuiTaskId: promptId, groupId });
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

          {currentSession && (
            <div className="seed-display">
              种子: {currentSession.lastSeed || '—'}
            </div>
          )}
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
          onSelect={handleSelectWorkflow}
          onClose={() => setWorkflowSheetOpen(false)}
        />
      )}

      {/* Toast */}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
