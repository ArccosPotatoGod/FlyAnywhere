import { useTaskStore } from '../store/sessionStore';
import { useFavoriteStore } from '../store/favoriteStore';
import { downloadToLocal } from './imageStorage';

export type CheckResult = { migrated: number; skipped: number; errors: number };

/// Scan all conversations and favorites for remote image URLs, download to local
/// cache, and replace paths. Uses a transient cache to avoid re-downloading
/// the same URL multiple times within a single check.
export async function checkCompatibility(): Promise<CheckResult> {
  const cache = new Map<string, string>(); // remoteUrl → localPath
  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  // Helper: process a single imagePath
  const process = async (url: string, filename: string): Promise<string> => {
    // Already local
    if (!url.startsWith('http')) { skipped++; return url; }
    // Check transient cache
    const hit = cache.get(url);
    if (hit) { migrated++; return hit; }
    // Download
    try {
      const local = await downloadToLocal(url, filename);
      if (local !== url) {
        cache.set(url, local);
        migrated++;
        return local;
      }
      errors++;
      return url;
    } catch {
      errors++;
      return url;
    }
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

  // Process favorites images (stored as entries pointing to message IDs)
  // Actually favorite entries point to message IDs, so updating the messages
  // above already covers them. The FavoritePage renders from taskStore data.
  // No additional work needed.

  return { migrated, skipped, errors };
}
