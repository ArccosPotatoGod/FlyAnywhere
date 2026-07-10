import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ChevronUp, Sparkles, Shuffle, Star } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useTaskStore } from '../../store/sessionStore';
import { parseFillableComponents } from '../../services/comfyui';
import { submitPromptToComfyUI } from '../../services/promptSubmit';
import type { WorkflowInfo, ComponentInfo, TaskGroup } from '../../types';
import { v4 as uuid } from 'uuid';
import WorkflowSelector from '../workflow_selector/WorkflowSelector';
import StatusIcon from '../../components/StatusIcon';
import PullToRefresh from '../../components/PullToRefresh';
import FavoriteFolderPicker from '../../components/FavoriteFolderPicker';
import { useFavoriteStore } from '../../store/favoriteStore';
import { pollHeadTask } from '../../services/pollQueue';
import Overlay from '../../components/Overlay';
import { useToast } from '../../hooks/useToast';
import FloatingActionButton from '../../components/FloatingActionButton';
import LatentPanel from '../../components/LatentPanel';
import QueuePanel from '../../components/QueuePanel';
import { Image, SlidersHorizontal, ListOrdered } from 'lucide-react';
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

  const [workflowSheetOpen, setWorkflowSheetOpen] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [selectedComponent, setSelectedComponent] = useState<ComponentInfo | null>(null);
  const [components, setComponents] = useState<ComponentInfo[]>([]);
  const [componentPickerOpen, setComponentPickerOpen] = useState(false);
  const { toast, showToast } = useToast();
  const [favPicker, setFavPicker] = useState<{ type: 'conversation'; targetId: string } | null>(null);
  const [latentPanelOpen, setLatentPanelOpen] = useState(false);
  const [queuePanelOpen, setQueuePanelOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isConvFavorited = useFavoriteStore((s) => s.isFavorited);

  // Restore scroll position on mount
  useEffect(() => {
    const saved = sessionStorage.getItem('conversation-scroll');
    if (saved && bodyRef.current) {
      bodyRef.current.scrollTop = parseInt(saved, 10);
    }
  }, []);

  const currentSession = sessions.find((s) => s.id === currentSessionId) ?? null;
  const setSeedBehavior = useSessionStore((s) => s.setSeedBehavior);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Listen for global toast events (e.g. from back-button handler)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { message: string };
      showToast(detail.message);
    };
    window.addEventListener('toast', handler);
    return () => window.removeEventListener('toast', handler);
  }, [showToast]);

  // Listen for create-session event from sidebar
  useEffect(() => {
    const handler = () => { setWorkflowSheetOpen(true); };
    window.addEventListener('create-session', handler);
    return () => window.removeEventListener('create-session', handler);
  }, []);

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
  }, [currentSessionId, config.componentBlacklist, config.componentWhitelist]);

  // Create new session with workflow
  const handleCreateSession = async () => {
    setWorkflowSheetOpen(true);
  };

  const handleSelectWorkflow = async (workflow: WorkflowInfo) => {
    setWorkflowSheetOpen(false);
    const rawJson = (workflow.rawJson ?? {}) as Record<string, unknown>;
    const session = createSession(workflow.id, workflow.name, rawJson);
    const comps = parseFillableComponents(rawJson, config.componentBlacklist, config.componentWhitelist);
    setComponents(comps);
    if (comps.length > 0) {
      setSelectedComponent(comps[0]);
      // Also persist to store — submitPromptToComfyUI reads from store, not React state
      persistComponent(session.id, comps[0]);
    }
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

    const promptId = await submitPromptToComfyUI(currentSession.id, promptText.trim(), groupId, currentSession.latentSettings);
    if (promptId) {
      useTaskStore.getState().enqueue({ comfyuiTaskId: promptId, groupId, enqueuedAt: Date.now() });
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
      {/* Body */}
      <PullToRefresh
        scrollRef={bodyRef}
        onScroll={() => {
          if (bodyRef.current) {
            sessionStorage.setItem('conversation-scroll', String(bodyRef.current.scrollTop));
          }
        }}
        onRefresh={async () => {
          const result = await pollHeadTask(config.timeoutMinutes, 99);
          if (result === 'idle') showToast('暂无新结果');
          else if (result === 'completed') showToast('图片已取回');
          else if (result === 'error') showToast('刷新失败');
        }}
      >
      <main className="conversation-body">
        {!currentSession ? (
          <div className="empty-state">
            <Sparkles size={48} className="empty-icon" />
            <h2>欢迎使用 Fly Anytime</h2>
            <p>点击左侧菜单中的 + 新建会话</p>
            <button className="btn-primary" onClick={handleCreateSession}>新建会话</button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <p style={{ color: 'var(--text-secondary)' }}>输入提示词开始创作</p>
          </div>
        ) : (
          <div className="task-list">
            {tasks.map((task) => (
              <div key={task.id} className="task-item" style={{ position: 'relative' }} onClick={() => navigate(`/chat/${task.id}`)}>
                <button
                  className="task-fav-star"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFavPicker({ type: 'conversation', targetId: task.id });
                  }}
                >
                  <Star size={16} fill={isConvFavorited(task.id) ? '#f5a623' : 'none'} color={isConvFavorited(task.id) ? '#f5a623' : 'var(--text-secondary)'} />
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
        )}
      </main>
      </PullToRefresh>

      {/* Input Area */}
      {currentSession && (
        <footer className="input-area" style={{ position: 'relative' }}>
          {/* Floating latent settings button */}
          <FloatingActionButton
            icon={<SlidersHorizontal size={20} />}
            items={[
              { icon: <ListOrdered size={16} />, label: '任务队列', onClick: () => setQueuePanelOpen(true) },
              { icon: <Image size={16} />, label: 'Latent 参数', onClick: () => setLatentPanelOpen(true) },
            ]}
          />

          <div className="input-card">
            <textarea
              ref={textareaRef}
              className="input-field"
              placeholder="输入提示词..."
              value={promptText}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <div className="input-bottom-row">
              <button
                className="component-pill"
                onClick={() => setComponentPickerOpen((v) => !v)}
              >
                <span className="component-pill-text">
                  {selectedComponent ? selectedComponent.title : '选择组件'}
                </span>
                <ChevronUp size={14} className="component-pill-chevron" />
              </button>
              <div className="input-bottom-spacer" />
              <button
                className="seed-behavior-btn"
                onClick={() => {
                  const behaviors: Array<'fixed' | 'random' | 'increment' | 'decrement'> = ['random', 'increment', 'decrement', 'fixed'];
                  const current = currentSession.seedBehavior ?? 'random';
                  const idx = behaviors.indexOf(current);
                  const next = behaviors[(idx + 1) % behaviors.length];
                  setSeedBehavior(currentSession.id, next);
                }}
              >
                <Shuffle size={11} />
                <span>{{
                  random: '随机', increment: '递增', decrement: '递减', fixed: '固定'
                }[currentSession.seedBehavior ?? 'random']}</span>
              </button>
              <button
                className="send-btn"
                disabled={!selectedComponent || !promptText.trim()}
                onClick={handleSend}
              >
                <ArrowUp size={18} />
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Component picker */}
      {componentPickerOpen && (
        <>
          <Overlay onClick={() => setComponentPickerOpen(false)} />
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

      {/* Workflow selector */}
      {workflowSheetOpen && (
        <WorkflowSelector
          onSelect={handleSelectWorkflow}
          onClose={() => setWorkflowSheetOpen(false)}
        />
      )}

      {/* Queue panel */}
      {queuePanelOpen && <QueuePanel onClose={() => setQueuePanelOpen(false)} />}

      {/* Latent settings panel */}
      {latentPanelOpen && currentSession && (
        <LatentPanel
          initial={currentSession.latentSettings}
          onApply={(s) => {
            useSessionStore.getState().updateLatentSettings(currentSession.id, s);
          }}
          onClose={() => setLatentPanelOpen(false)}
        />
      )}

      {/* Toast */}
      {toast && <div className="toast">{toast}</div>}

      {/* Favorite folder picker */}
      {favPicker && (
        <FavoriteFolderPicker
          type={favPicker.type}
          targetId={favPicker.targetId}
          onClose={() => setFavPicker(null)}
        />
      )}
    </div>
  );
}
