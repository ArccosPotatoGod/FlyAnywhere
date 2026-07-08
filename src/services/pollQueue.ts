import { useTaskStore } from '../store/sessionStore';
import { fetchHistoryImages, fetchQueueState, getImageUrl } from './comfyui';
import { findGroup } from '../store/helpers';
import { v4 as uuid } from 'uuid';

export type PollResult = 'completed' | 'active' | 'idle' | 'error';

/// Poll the global queue head: check /history, then /queue.
/// - 'completed': images retrieved and appended to conversation, head dequeued
/// - 'active': head task is still in ComfyUI's queue
/// - 'idle': head task not in ComfyUI queue (may be starting up)
/// - 'error': network error
export async function pollHeadTask(timeoutMinutes: number, cycle: number): Promise<PollResult> {
  const store = useTaskStore.getState();
  const head = store.queue[0];
  if (!head) return 'idle';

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
      return 'completed';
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
      return 'active';
    }

    // 3. Timeout
    if (cycle <= 1) return 'idle';
    const group = findGroup(useTaskStore.getState().tasks, head.groupId);
    if (group && timeoutMs > 0 && (now - group.createdAt) > timeoutMs) {
      store.dequeue();
      const newMsgs = [...group.messages, { id: uuid(), kind: 'text' as const, text: '生成超时', timestamp: now }];
      useTaskStore.getState().updateTask(head.groupId, {
        messages: newMsgs,
        status: useTaskStore.getState().queue.length === 0 ? 'timeout' : 'queued',
      });
    }
    return 'idle';
  } catch (e) {
    console.error('[poll error]', e);
    return 'error';
  }
}
