import type { TaskGroup } from '../types';

export function findGroup(tasks: Record<string, TaskGroup[]>, groupId: string): TaskGroup | undefined {
  for (const sessionTasks of Object.values(tasks)) {
    const found = sessionTasks.find((t) => t.id === groupId);
    if (found) return found;
  }
  return undefined;
}
