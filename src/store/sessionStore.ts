import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Session, TaskGroup, AppConfig, SeedBehavior, QueueEntry, LatentSettings } from '../types';
import { defaultConfig, defaultLatentSettings } from '../types';
import { v4 as uuid } from 'uuid';
import { useFavoriteStore } from './favoriteStore';
import { dualStorage, registerRehydrateCallback } from '../services/externalStorage';

interface SessionState {
  sessions: Session[];
  currentSessionId: string | null;
  config: AppConfig;
  workflows: Record<string, Record<string, unknown>>;
  selectedComponents: Record<string, { id: string; title: string; type: string; widgetValues: unknown[] }>;
  sidebarOpen: boolean;

  createSession: (workflowId: string, workflowName: string, rawJson?: Record<string, unknown>) => Session;
  deleteSession: (id: string) => void;
  renameSession: (id: string, name: string) => void;
  setCurrentSession: (id: string | null) => void;
  getWorkflow: (sessionId: string) => Record<string, unknown> | null;
  setSeedBehavior: (sessionId: string, behavior: SeedBehavior) => void;
  updateLastSeed: (sessionId: string, seed: number) => void;
  updateLatentSettings: (sessionId: string, latent: LatentSettings) => void;
  setSelectedComponent: (sessionId: string, comp: { id: string; title: string; type: string; widgetValues: unknown[] } | null) => void;
  getSelectedComponentId: (sessionId: string) => string | null;
  updateConfig: (partial: Partial<AppConfig>) => void;
  clearCache: () => void;
  setSidebarOpen: (open: boolean) => void;
}

const SESSIONS_KEY = 'fly-anytime-sessions';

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
          latentSettings: { ...defaultLatentSettings },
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
          const newSessions = s.sessions.filter((ses) => ses.id !== id);
          const newWorkflows = { ...s.workflows };
          delete newWorkflows[id];
          // If deleting current session, auto-switch to the first remaining one
          let nextId = s.currentSessionId === id
            ? (newSessions.length > 0 ? newSessions[0].id : null)
            : s.currentSessionId;
          return {
            sessions: newSessions,
            currentSessionId: nextId,
            workflows: newWorkflows,
          };
        });
        useTaskStore.getState().deleteTasksBySession(id);
        useFavoriteStore.getState().removeEntriesForConversation(id);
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

      updateLatentSettings: (sessionId, latent) => {
        set((s) => ({
          sessions: s.sessions.map((ses) =>
            ses.id === sessionId ? { ...ses, latentSettings: latent, updatedAt: Date.now() } : ses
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

      sidebarOpen: false,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
    }),
    {
      name: SESSIONS_KEY,
      storage: createJSONStorage(() => dualStorage),
      partialize: (state) => {
        const { sidebarOpen, ...rest } = state;
        return rest;
      },
      merge: (persisted, current) => {
        const p = persisted as Partial<SessionState>;
        return {
          ...current,
          ...p,
          // Migrate old sessions that don't have seedBehavior / latentSettings
          sessions: (p.sessions ?? current.sessions).map((s) => ({
            ...s,
            seedBehavior: s.seedBehavior ?? 'random' as SeedBehavior,
            lastSeed: s.lastSeed ?? 0,
            latentSettings: s.latentSettings ?? { ...defaultLatentSettings },
          })),
          config: {
            ...defaultConfig,
            ...p.config,
            componentBlacklist: Array.isArray(p.config?.componentBlacklist) ? p.config!.componentBlacklist! : [],
            componentWhitelist: Array.isArray(p.config?.componentWhitelist) ? p.config!.componentWhitelist! : [],
            seedBlacklist: Array.isArray(p.config?.seedBlacklist) ? p.config!.seedBlacklist! : [],
            imageColumns: typeof p.config?.imageColumns === 'number' ? p.config!.imageColumns! : 2,
          },
        };
      },
    }
  )
);
registerRehydrateCallback(() => { useSessionStore.persist.rehydrate(); });

// ===== Task Store =====

interface PendingCancel {
  comfyuiTaskId: string;
  groupId: string;
}

interface TaskState {
  tasks: Record<string, TaskGroup[]>;
  /// Global FIFO queue of ComfyUI tasks pending completion
  queue: QueueEntry[];
  /// Tasks marked for cancellation — processed on next poll against server state
  pendingCancel: PendingCancel[];
  addTask: (sessionId: string, task: TaskGroup) => void;
  updateTask: (taskId: string, updates: Partial<TaskGroup>) => void;
  deleteTasksBySession: (sessionId: string) => void;
  clearAll: () => void;
  enqueue: (entry: QueueEntry) => void;
  dequeue: () => QueueEntry | undefined;
  markForCancel: (comfyuiTaskId: string, groupId: string) => void;
  getGroup: (groupId: string) => TaskGroup | undefined;
}

const TASKS_KEY = 'fly-anytime-tasks';

export const useTaskStore = create<TaskState>()(
  persist(
    (set, get) => ({
      tasks: {},
      queue: [],
      pendingCancel: [],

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
          // Also clean queue of orphaned entries
          const deletedIds = new Set((s.tasks[sessionId] ?? []).map((t) => t.id));
          return {
            tasks: newTasks,
            queue: s.queue.filter((e) => !deletedIds.has(e.groupId)),
          };
        });
      },

      clearAll: () => set({ tasks: {}, queue: [], pendingCancel: [] }),

      enqueue: (entry) => set((s) => ({ queue: [...s.queue, entry] })),

      dequeue: () => {
        const state = get();
        if (state.queue.length === 0) return undefined;
        const [head, ...rest] = state.queue;
        set({ queue: rest });
        return head;
      },

      markForCancel: (comfyuiTaskId, groupId) => {
        set((s) => ({
          queue: s.queue.filter((e) => e.comfyuiTaskId !== comfyuiTaskId),
          pendingCancel: [...s.pendingCancel, { comfyuiTaskId, groupId }],
        }));
      },

      getGroup: (groupId) => {
        for (const sessionTasks of Object.values(get().tasks)) {
          const found = sessionTasks.find((t) => t.id === groupId);
          if (found) return found;
        }
        return undefined;
      },
    }),
    {
      name: TASKS_KEY,
      storage: createJSONStorage(() => dualStorage),
      merge: (persisted, current) => {
        const p = persisted as Partial<TaskState & { queue?: QueueEntry[] }>;
        // Migrate old per-conversation uncompletedComfyuiTaskIds → global queue
        const oldTasks = p.tasks ?? current.tasks;
        const migrated: Record<string, TaskGroup[]> = {};
        const globalQueue: QueueEntry[] = p.queue ?? [];
        for (const [sid, taskList] of Object.entries(oldTasks)) {
          migrated[sid] = taskList.map((t) => {
            const old = t as unknown as {
              id: string;
              images?: { id: string; localPath: string; filename: string; orderIndex: number }[];
              errorMessage?: string | null;
              comfyuiTaskId?: string | null;
              uncompletedComfyuiTaskIds?: string[];
              messages?: { id: string; kind: string }[];
              status?: string;
            };
            // Migrate old per-conversation queue to global queue
            if (old.uncompletedComfyuiTaskIds && old.uncompletedComfyuiTaskIds.length > 0) {
              for (const tid of old.uncompletedComfyuiTaskIds) {
                globalQueue.push({ comfyuiTaskId: tid, groupId: old.id as string, enqueuedAt: Date.now() });
              }
            } else if (old.comfyuiTaskId && !old.uncompletedComfyuiTaskIds && (old.status === 'queued' || old.status === 'loading')) {
              // Legacy single task
              const wasRunning = old.status === 'queued' || old.status === 'loading';
              if (wasRunning) {
                globalQueue.push({ comfyuiTaskId: old.comfyuiTaskId, groupId: old.id as string, enqueuedAt: Date.now() });
              }
            }
            // Migrate images/errorMessage → messages
            let msgs = (old.messages ?? []) as { id: string; kind: string; text?: string; imagePath?: string; filename?: string; timestamp: number }[];
            if (msgs.length === 0 && (old.images || old.errorMessage)) {
              if (old.errorMessage) {
                msgs.push({ id: old.id + '-err', kind: 'text', text: old.errorMessage, timestamp: Date.now() });
              }
              if (old.images) {
                for (const img of old.images) {
                  msgs.push({ id: img.id, kind: 'image', imagePath: img.localPath, filename: img.filename, timestamp: Date.now() });
                }
              }
            }
            const { uncompletedComfyuiTaskIds, comfyuiTaskId, errorMessage, images, ...rest } = old;
            return { ...rest, messages: msgs } as unknown as TaskGroup;
          }) as TaskGroup[];
        }
        return { ...current, tasks: migrated, queue: globalQueue, pendingCancel: p.pendingCancel ?? [] };
      },
    }
  )
);
registerRehydrateCallback(() => { useTaskStore.persist.rehydrate(); });
