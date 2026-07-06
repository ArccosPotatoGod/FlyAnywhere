import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Plus, Send, ChevronUp, Sparkles } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useTaskStore } from '../../store/sessionStore';
import { parseFillableComponents, postPrompt, connectWebSocket, getImageUrl, buildPrompt, fetchHistoryImages } from '../../services/comfyui';
import type { WorkflowInfo, ComponentInfo, TaskGroup, TaskStatus } from '../../types';
import { v4 as uuid } from 'uuid';
import Sidebar from '../sidebar/Sidebar';
import WorkflowSelector from '../workflow_selector/WorkflowSelector';
import StatusIcon from '../../components/StatusIcon';
import './ConversationPage.css';

export default function ConversationPage() {
  const navigate = useNavigate();
  const { sessions, currentSessionId, config, createSession, setCurrentSession, setSelectedComponent: persistComponent, getSelectedComponentId } = useSessionStore();
  // Reactive selectors for auto-update on WS events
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

  const currentSession = sessions.find((s) => s.id === currentSessionId) ?? null;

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

  // Fallback: fetch results from /history when WS executed is missing
  const fetchResultFromHistory = async (groupId: string, promptId: string) => {
    try {
      const images = await fetchHistoryImages(promptId);
      if (images.length > 0) {
        useTaskStore.getState().updateTask(groupId, {
          status: 'success',
          images: images.map((img, i) => ({
            id: uuid(), groupId,
            localPath: getImageUrl(img.filename, img.subfolder, img.type),
            filename: img.filename, width: null, height: null, orderIndex: i,
          })),
        });
      }
    } catch { /* ignore */ }
  };

  // WebSocket connection for task status updates
  useEffect(() => {
    // Map comfyuiTaskId → our groupId
    const getGroupId = (promptId: string): string | null => {
      const all = useTaskStore.getState().tasks;
      for (const sessionTasks of Object.values(all)) {
        const found = sessionTasks.find((t) => t.comfyuiTaskId === promptId);
        if (found) return found.id;
      }
      return null;
    };

    const cleanup = connectWebSocket((msg) => {
      if (msg.type === 'execution_start') {
        const gid = getGroupId(msg.data.prompt_id);
        if (gid) updateTask(gid, { status: 'loading' });
      } else if (msg.type === 'executed') {
        const gid = getGroupId(msg.data.prompt_id);
        const images = msg.data.output?.images as { filename: string; subfolder?: string; type?: string }[] | undefined;
        if (gid && images && images.length > 0) {
          updateTask(gid, {
            status: 'success',
            images: images.map((img, i) => ({
              id: uuid(), groupId: gid,
              localPath: getImageUrl(img.filename, img.subfolder, img.type),
              filename: img.filename, width: null, height: null, orderIndex: i,
            })),
          });
        }
      } else if (msg.type === 'execution_error') {
        const gid = getGroupId(msg.data.prompt_id);
        if (gid) updateTask(gid, { status: 'failed', errorMessage: msg.data.exception });
      }
    });
    return cleanup;
  }, []);

  // Poll /history for tasks stuck in loading state (no executed event from ComfyUI)
  useEffect(() => {
    const timer = setInterval(() => {
      const all = useTaskStore.getState().tasks;
      for (const sessionTasks of Object.values(all)) {
        for (const t of sessionTasks) {
          if (t.status === 'loading' && t.comfyuiTaskId) {
            fetchResultFromHistory(t.id, t.comfyuiTaskId);
          }
        }
      }
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  // Show toast
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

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

    try {
      const rawWorkflow = useSessionStore.getState().getWorkflow(currentSession.id);
      if (!rawWorkflow) {
        updateTask(groupId, { status: 'failed', errorMessage: '未找到工作流数据' });
        showToast('请先选择工作流');
        return;
      }
      const workflow = buildPrompt(rawWorkflow, selectedComponent.id, promptText.trim());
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
      <main className="conversation-body">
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
              ▸ 将填充到: {selectedComponent.title}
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
              <input
                className="input-field"
                type="text"
                placeholder="输入提示词..."
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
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

      {/* Component picker — rendered at page level to avoid clipping */}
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
