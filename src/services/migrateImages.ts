import { Capacitor } from '@capacitor/core';
import { useTaskStore } from '../store/sessionStore';
import { downloadToLocal } from './imageStorage';

export type CheckResult = { migrated: number; skipped: number; errors: number };

/// Scan all conversations for images that need migration:
/// - Remote HTTP URLs → download to local
/// - Stale file:// URLs → re-resolve via Capacitor
/// - Already-valid capacitor_file URLs → skip
export async function checkCompatibility(): Promise<CheckResult> {
  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  const process = async (url: string, filename: string): Promise<string> => {
    // Already a valid capacitor_file URL — nothing to do
    if (url.includes('/_capacitor_file_')) { skipped++; return url; }
    // Stale file:// URL — try to re-resolve via convertFileSrc
    if (url.startsWith('file://')) {
      try {
        const resolved = Capacitor.convertFileSrc(url);
        if (resolved !== url) { migrated++; return resolved; }
      } catch { /* fall through to error */ }
      errors++;
      return url;
    }
    // Remote HTTP URL — download to local storage
    if (url.startsWith('http')) {
      try {
        const local = await downloadToLocal(url, filename);
        if (local !== url) { migrated++; return local; }
      } catch { /* fall through to error */ }
      errors++;
      return url;
    }
    skipped++;
    return url;
  };

  // Process all conversations
  const taskStore = useTaskStore.getState();
  const newTasks = { ...taskStore.tasks };
  for (const [sessionId, taskList] of Object.entries(newTasks)) {
    const migratedList = await Promise.all(taskList.map(async (t) => {
      const newMsgs = await Promise.all(t.messages.map(async (m) => {
        if (m.kind !== 'image') return m;
        const newPath = await process(m.imagePath, m.filename);
        return { ...m, imagePath: newPath };
      }));
      return { ...t, messages: newMsgs };
    }));
    newTasks[sessionId] = migratedList;
  }
  useTaskStore.setState({ tasks: newTasks });

  return { migrated, skipped, errors };
}
