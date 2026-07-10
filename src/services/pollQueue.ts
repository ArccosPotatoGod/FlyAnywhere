import { useTaskStore } from '../store/sessionStore';
import { fetchHistoryImages, fetchQueueState, getImageUrl, cancelTask, interruptExecution } from './comfyui';
import { downloadToLocal } from './imageStorage';
import { v4 as uuid } from 'uuid';

export type PollResult = 'completed' | 'active' | 'idle' | 'error';

export async function pollHeadTask(timeoutMinutes: number, cycle: number): Promise<PollResult> {
  const store = useTaskStore.getState();

  // 0. Process pending cancellations — check server queue to confirm
  const pending = store.pendingCancel;
  if (pending.length > 0) {
    try {
      const serverState = await fetchQueueState();
      const serverIds = new Set([
        ...serverState.queue_running.flatMap((batch) => batch.map((e) => e.prompt_id)),
        ...serverState.queue_pending.flatMap((batch) => batch.map((e) => e.prompt_id)),
      ]);

      const stillPending: typeof pending = [];
      for (const entry of pending) {
        if (serverIds.has(entry.comfyuiTaskId)) {
          // Still on server — send cancel or interrupt
          const group = store.getGroup(entry.groupId);
          if (group?.status === 'loading') {
            interruptExecution();
          }
          cancelTask(entry.comfyuiTaskId);
          stillPending.push(entry); // keep for next verification
        } else {
          // No longer on server — cancellation confirmed
          const group = store.getGroup(entry.groupId);
          if (group) {
            const newMsg = { id: uuid(), kind: 'text' as const, text: '任务已取消', timestamp: Date.now() };
            useTaskStore.getState().updateTask(entry.groupId, {
              status: 'cancelled',
              messages: [...group.messages, newMsg],
            });
          }
        }
      }
      useTaskStore.setState({ pendingCancel: stillPending });
    } catch { /* retry next cycle */ }
  }

  const head = store.queue[0];
  if (!head) return 'idle';

  try {
    const now = Date.now();
    const timeoutMs = timeoutMinutes * 60 * 1000;

    // 1. Check /history
    const images = await fetchHistoryImages(head.comfyuiTaskId);
    if (images.length > 0) {
      store.dequeue();
      const groupId = head.groupId;
      const group = store.getGroup(groupId);
      // Download to local cache, store local path
      const msgEntries = await Promise.all(images.map(async (img) => {
        const remote = getImageUrl(img.filename, img.subfolder, img.type);
        const local = await downloadToLocal(remote, img.filename);
        return { id: uuid(), kind: 'image' as const, imagePath: local, filename: img.filename, timestamp: now };
      }));
      const newMsgs = [...(group?.messages ?? []), ...msgEntries];
      const hasMoreForThisGroup = useTaskStore.getState().queue.some((e) => e.groupId === groupId);
      useTaskStore.getState().updateTask(groupId, {
        messages: newMsgs,
        status: hasMoreForThisGroup ? 'queued' : 'success',
        completedAt: hasMoreForThisGroup ? null : now,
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
      const group = useTaskStore.getState().getGroup(head.groupId);
      if (group && group.status !== 'loading') {
        useTaskStore.getState().updateTask(head.groupId, { status: 'loading' });
      }
      return 'active';
    }

    // 3. Timeout
    if (cycle <= 1) return 'idle';
    const group = useTaskStore.getState().getGroup(head.groupId);
    if (group && timeoutMs > 0 && (now - head.enqueuedAt) > timeoutMs) {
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
  } finally {
    // Sync all conversation statuses with queue membership
    const activeGroupIds = new Set(useTaskStore.getState().queue.map((e) => e.groupId));
    const allTasks = useTaskStore.getState().tasks;
    for (const sessionTasks of Object.values(allTasks)) {
      for (const t of sessionTasks) {
        if ((t.status === 'queued' || t.status === 'loading') && !activeGroupIds.has(t.id)) {
          useTaskStore.getState().updateTask(t.id, { status: 'success', completedAt: Date.now() });
        }
      }
    }
  }
}
