import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Session, TaskGroup, AppConfig, SeedBehavior } from '../types';
import { defaultConfig } from '../types';
import { v4 as uuid } from 'uuid';
import { registerStorageKey, backupToPreferences } from './storage';

interface SessionState {
  sessions: Session[];
  currentSessionId: string | null;
  config: AppConfig;
  workflows: Record<string, Record<string, unknown>>;
  selectedComponents: Record<string, { id: string; title: string; type: string; widgetValues: unknown[] }>;

  createSession: (workflowId: string, workflowName: string, rawJson?: Record<string, unknown>) => Session;
  deleteSession: (id: string) => void;
  renameSession: (id: string, name: string) => void;
  setCurrentSession: (id: string | null) => void;
  getWorkflow: (sessionId: string) => Record<string, unknown> | null;
  setSeedBehavior: (sessionId: string, behavior: SeedBehavior) => void;
  updateLastSeed: (sessionId: string, seed: number) => void;
  setSelectedComponent: (sessionId: string, comp: { id: string; title: string; type: string; widgetValues: unknown[] } | null) => void;
  getSelectedComponentId: (sessionId: string) => string | null;
  updateConfig: (partial: Partial<AppConfig>) => void;
  clearCache: () => void;
}

const SESSIONS_KEY = 'fly-anytime-sessions';
registerStorageKey(SESSIONS_KEY);

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => ({
      sessions: [],
      currentSessionId: null,
      config: { ...defaultConfig, componentBlacklist: [], componentWhitelist: [] },
      selectedComponents: {},
      workflows: {},

      createSession: (workflowId, workflowName, rawJson) => {
        const now = Date.now();
        const id = uuid();
        const session: Session = {
          id, workflowId, workflowName,
          displayName: '新会话',
          seedBehavior: 'random',
          lastSeed: 0,
          createdAt: now, updatedAt: now,
        };
        set((s) => ({
          sessions: [session, ...s.sessions],
          currentSessionId: id,
          workflows: rawJson ? { ...s.workflows, [id]: rawJson } : s.workflows,
        }));
        return session;
      },

      deleteSession: (id) => {
        set((s) => {
          const newWorkflows = { ...s.workflows };
          delete newWorkflows[id];
          return {
            sessions: s.sessions.filter((ses) => ses.id !== id),
            currentSessionId: s.currentSessionId === id ? null : s.currentSessionId,
            workflows: newWorkflows,
          };
        });
        useTaskStore.getState().deleteTasksBySession(id);
      },

      renameSession: (id, name) => {
        set((s) => ({
          sessions: s.sessions.map((ses) =>
            ses.id === id ? { ...ses, displayName: name, updatedAt: Date.now() } : ses
          ),
        }));
      },

      setCurrentSession: (id) => set({ currentSessionId: id }),
      getWorkflow: (sessionId) => get().workflows[sessionId] ?? null,

      setSelectedComponent: (sessionId, comp) => {
        set((s) => {
          if (comp) {
            return { selectedComponents: { ...s.selectedComponents, [sessionId]: comp } };
          }
          const { [sessionId]: _, ...rest } = s.selectedComponents;
          return { selectedComponents: rest };
        });
      },
      getSelectedComponentId: (sessionId) => get().selectedComponents[sessionId]?.id ?? null,

      setSeedBehavior: (sessionId, behavior) => {
        set((s) => ({
          sessions: s.sessions.map((ses) =>
            ses.id === sessionId ? { ...ses, seedBehavior: behavior } : ses
          ),
        }));
      },

      updateLastSeed: (sessionId, seed) => {
        set((s) => ({
          sessions: s.sessions.map((ses) =>
            ses.id === sessionId ? { ...ses, lastSeed: seed } : ses
          ),
        }));
      },

      updateConfig: (partial) => {
        set((s) => ({ config: { ...s.config, ...partial } }));
      },

      clearCache: () => {
        set({ sessions: [], currentSessionId: null, workflows: {}, selectedComponents: {} });
        useTaskStore.getState().clearAll();
      },
    }),
    {
      name: SESSIONS_KEY,
      merge: (persisted, current) => {
        const p = persisted as Partial<SessionState>;
        return {
          ...current,
          ...p,
          // Migrate old sessions that don't have seedBehavior
          sessions: (p.sessions ?? current.sessions).map((s) => ({
            ...s,
            seedBehavior: s.seedBehavior ?? 'random' as SeedBehavior,
            lastSeed: s.lastSeed ?? 0,
          })),
          config: {
            ...defaultConfig,
            ...p.config,
            componentBlacklist: Array.isArray(p.config?.componentBlacklist) ? p.config!.componentBlacklist! : [],
            componentWhitelist: Array.isArray(p.config?.componentWhitelist) ? p.config!.componentWhitelist! : [],
          },
        };
      },
    }
  )
);

// ===== Task Store =====

interface TaskState {
  tasks: Record<string, TaskGroup[]>;
  getSessionTasks: (sessionId: string) => TaskGroup[];
  addTask: (sessionId: string, task: TaskGroup) => void;
  updateTask: (taskId: string, updates: Partial<TaskGroup>) => void;
  deleteTasksBySession: (sessionId: string) => void;
  clearAll: () => void;
}

const TASKS_KEY = 'fly-anytime-tasks';
registerStorageKey(TASKS_KEY);

export const useTaskStore = create<TaskState>()(
  persist(
    (set, get) => ({
      tasks: {},

      getSessionTasks: (sessionId) => {
        const t = get().tasks[sessionId];
        return t ? t.slice().sort((a, b) => b.createdAt - a.createdAt) : [];
      },

      addTask: (sessionId, task) => {
        set((s) => {
          const existing = s.tasks[sessionId] || [];
          return { tasks: { ...s.tasks, [sessionId]: [task, ...existing] } };
        });
      },

      updateTask: (taskId, updates) => {
        set((s) => {
          const newTasks = { ...s.tasks };
          for (const [sid, tasks] of Object.entries(newTasks)) {
            const idx = tasks.findIndex((t) => t.id === taskId);
            if (idx >= 0) {
              newTasks[sid] = [...tasks];
              newTasks[sid][idx] = { ...newTasks[sid][idx], ...updates };
              break;
            }
          }
          return { tasks: newTasks };
        });
      },

      deleteTasksBySession: (sessionId) => {
        set((s) => {
          const newTasks = { ...s.tasks };
          delete newTasks[sessionId];
          return { tasks: newTasks };
        });
      },

      clearAll: () => set({ tasks: {} }),
    }),
    {
      name: TASKS_KEY,
      merge: (persisted, current) => {
        const p = persisted as Partial<TaskState>;
        const tasks = p.tasks ?? current.tasks;
        // Migrate old TaskGroup format to new
        const migrated: Record<string, TaskGroup[]> = {};
        for (const [sid, taskList] of Object.entries(tasks)) {
          migrated[sid] = taskList.map((t: Record<string, unknown>) => {
            const old = t as { images?: { id: string; localPath: string; filename: string; orderIndex: number }[]; errorMessage?: string | null; comfyuiTaskId?: string | null; uncompletedComfyuiTaskIds?: string[]; messages?: { id: string; kind: string }[]; status?: string };
            // Already migrated — but fix corrupted data from previous buggy migration
            if (old.uncompletedComfyuiTaskIds !== undefined) {
              const isTerminal = old.status === 'success' || old.status === 'timeout' || old.status === 'failed';
              if (isTerminal && old.uncompletedComfyuiTaskIds.length > 0) {
                return { ...t, uncompletedComfyuiTaskIds: [] } as TaskGroup;
              }
              return t as TaskGroup;
            }
            // Migrate from old format
            const msgs: { id: string; kind: string; text?: string; imagePath?: string; filename?: string; timestamp: number }[] = [];
            if (old.errorMessage) {
              msgs.push({ id: old.id + '-err', kind: 'text', text: old.errorMessage, timestamp: Date.now() });
            }
            if (old.images) {
              for (const img of old.images) {
                msgs.push({ id: img.id, kind: 'image', imagePath: img.localPath, filename: img.filename, timestamp: Date.now() });
              }
            }
            const wasRunning = old.status === 'queued' || old.status === 'loading';
            return {
              ...t,
              uncompletedComfyuiTaskIds: (wasRunning && old.comfyuiTaskId) ? [old.comfyuiTaskId] : [],
              messages: msgs,
            };
          }) as TaskGroup[];
        }
        return { ...current, tasks: migrated };
      },
    }
  )
);
