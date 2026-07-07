import { useEffect } from 'react';
import { useTaskStore, useSessionStore } from '../store/sessionStore';
import { fetchHistoryImages, fetchQueueState, getImageUrl } from './comfyui';
import type { TaskGroup } from '../types';
import { v4 as uuid } from 'uuid';

function findGroup(tasks: Record<string, TaskGroup[]>, groupId: string): TaskGroup | undefined {
  for (const sessionTasks of Object.values(tasks)) {
    const found = sessionTasks.find((t) => t.id === groupId);
    if (found) return found;
  }
  return undefined;
}

/// Renders nothing — just runs the polling setInterval for the global task queue
export default function TaskPoller() {
  const timeoutMinutes = useSessionStore((s) => s.config.timeoutMinutes);

  useEffect(() => {
    let cycle = 0;

    const timer = setInterval(async () => {
      const store = useTaskStore.getState();
      const head = store.queue[0];
      cycle++;

      if (!head) {
        for (const sessionTasks of Object.values(store.tasks)) {
          for (const t of sessionTasks) {
            if (t.status !== 'success' && t.status !== 'timeout' && t.status !== 'failed') {
              useTaskStore.getState().updateTask(t.id, { status: 'success', completedAt: Date.now() });
            }
          }
        }
        return;
      }

      try {
        const now = Date.now();
        const timeoutMs = timeoutMinutes * 60 * 1000;

        // 1. Check /history
        const images = await fetchHistoryImages(head.comfyuiTaskId);
        if (images.length > 0) {
          store.dequeue();
          const group = findGroup(store.tasks, head.groupId);
          const newMsgs = [...(group?.messages ?? []), ...images.map((img) => ({
            id: uuid(), kind: 'image' as const,
            imagePath: getImageUrl(img.filename, img.subfolder, img.type),
            filename: img.filename, timestamp: now,
          }))];
          const remaining = useTaskStore.getState().queue.length;
          useTaskStore.getState().updateTask(head.groupId, {
            messages: newMsgs,
            status: remaining === 0 ? 'success' : 'queued',
            completedAt: remaining === 0 ? now : null,
          });
          return;
        }

        // 2. Check /queue
        const queueState = await fetchQueueState();
        let inComfyQueue = false;
        for (const list of [queueState.queue_running, queueState.queue_pending]) {
          for (const batch of list) {
            for (const item of batch) {
              if (item.prompt_id === head.comfyuiTaskId) { inComfyQueue = true; break; }
            }
            if (inComfyQueue) break;
          }
          if (inComfyQueue) break;
        }

        if (inComfyQueue) {
          const group = findGroup(useTaskStore.getState().tasks, head.groupId);
          if (group && group.status !== 'loading') {
            useTaskStore.getState().updateTask(head.groupId, { status: 'loading' });
          }
          return;
        }

        // 3. Timeout
        if (cycle <= 1) return;
        const group = findGroup(useTaskStore.getState().tasks, head.groupId);
        if (group && timeoutMs > 0 && (now - group.createdAt) > timeoutMs) {
          store.dequeue();
          const newMsgs = [...group.messages, { id: uuid(), kind: 'text' as const, text: '生成超时', timestamp: now }];
          useTaskStore.getState().updateTask(head.groupId, {
            messages: newMsgs,
            status: useTaskStore.getState().queue.length === 0 ? 'timeout' : 'queued',
          });
        }
      } catch (e) {
        console.error('[polling error]', e);
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [timeoutMinutes]);

  return null;
}
