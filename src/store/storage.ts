import { Preferences } from '@capacitor/preferences';

// Capacitor Preferences-based storage adapter for Zustand persist.
// Preferences uses Android SharedPreferences / iOS UserDefaults — survives
// app updates and is more reliable than WebView localStorage.
//
// Since Preferences is async but Zustand's persist middleware needs sync getItem/setItem,
// we eagerly load from Preferences into a memory cache on app init.

const cache = new Map<string, string>();
let loaded = false;

const KEYS = new Set<string>();

export function registerStorageKey(key: string) {
  KEYS.add(key);
}

/// Call once on app startup to load persisted data into the sync cache.
export async function initStorage(): Promise<void> {
  for (const key of KEYS) {
    try {
      const { value } = await Preferences.get({ key });
      if (value !== null) {
        cache.set(key, value);
      }
    } catch { /* ignore */ }
  }
  loaded = true;
}

export function createPreferencesStorage(key: string) {
  return {
    getItem: (_name: string): string | null => {
      return cache.get(key) ?? null;
    },
    setItem: (_name: string, value: string): void => {
      cache.set(key, value);
      if (loaded) {
        Preferences.set({ key, value }).catch(() => {});
      }
    },
    removeItem: (_name: string): void => {
      cache.delete(key);
      if (loaded) {
        Preferences.remove({ key }).catch(() => {});
      }
    },
  };
}
