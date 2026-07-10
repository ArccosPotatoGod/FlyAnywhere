import { v4 as uuid } from 'uuid';
import { useSessionStore } from '../store/sessionStore';
import { useTaskStore } from '../store/sessionStore';
import { buildPrompt, postPrompt } from './comfyui';
import type { LatentSettings } from '../types';

/// Submit a prompt to ComfyUI and return the prompt_id.
/// Handles workflow building, seed control, latent injection, and error reporting.
/// Returns null on failure (task store already updated with error message).
export async function submitPromptToComfyUI(
  sessionId: string,
  promptText: string,
  groupId: string,
  latent?: LatentSettings,
): Promise<string | null> {
  const session = useSessionStore.getState().sessions.find((s) => s.id === sessionId);
  if (!session) return null;

  try {
    const rawWorkflow = useSessionStore.getState().getWorkflow(session.id);
    if (!rawWorkflow) {
      useTaskStore.getState().updateTask(groupId, {
        status: 'failed',
        messages: [{ id: uuid(), kind: 'text', text: '未找到工作流数据', timestamp: Date.now() }],
      });
      return null;
    }
    const compId = useSessionStore.getState().selectedComponents[session.id]?.id ?? '';
    console.log('[prompt]', promptText);
    const { config } = useSessionStore.getState();
    const { workflow, newSeed } = buildPrompt(
      rawWorkflow, compId, promptText,
      session.seedBehavior ?? 'random', session.lastSeed ?? 0,
      config.seedBlacklist ?? [],
      latent,
    );
    useSessionStore.getState().updateLastSeed(session.id, newSeed);
    const promptId = await postPrompt(workflow);
    return promptId;
  } catch (e: unknown) {
    const err = e as { response?: { status?: number; data?: unknown }; message?: string };
    let errMsg: string;
    if (err.response?.status === 400) {
      errMsg = `ComfyUI 400: ${JSON.stringify(err.response?.data).slice(0, 200)}`;
    } else if (err.message?.includes('Network Error')) {
      errMsg = '网络错误';
    } else {
      errMsg = err.message ?? '未知错误';
    }
    useTaskStore.getState().updateTask(groupId, {
      status: 'failed',
      messages: [{ id: uuid(), kind: 'text', text: errMsg, timestamp: Date.now() }],
    });
    return null;
  }
}
