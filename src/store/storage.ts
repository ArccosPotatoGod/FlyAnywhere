import { Preferences } from '@capacitor/preferences';

// Hybrid storage: localStorage as primary (sync, works with Zustand persist),
// Capacitor Preferences as durable backup (Android SharedPreferences).
//
// localStorage is read synchronously during Zustand's create() at import time,
// which is before Capacitor plugins are ready. Preferences serves as a backup
// that survives WebView data clear / Android app data reset scenarios.

const BACKED_UP = new Set<string>();

/// Register a storage key to be backed up to Capacitor Preferences.
export function registerStorageKey(key: string) {
  BACKED_UP.add(key);
}

/// Sync localStorage → Preferences for all registered keys.
/// Call after React mounts (Capacitor plugins are only available then).
export function backupToPreferences(): void {
  for (const key of BACKED_UP) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) {
        Preferences.set({ key, value }).catch(() => {});
      }
    } catch { /* ignore */ }
  }
}

/// Restore from Preferences → localStorage if localStorage is empty.
/// Call once before Zustand stores are created.
export async function restoreFromPreferences(): Promise<void> {
  for (const key of BACKED_UP) {
    // Only restore if localStorage is missing (fresh install or data wipe)
    if (localStorage.getItem(key) !== null) continue;
    try {
      const { value } = await Preferences.get({ key });
      if (value !== null) {
        localStorage.setItem(key, value);
      }
    } catch { /* ignore */ }
  }
}
