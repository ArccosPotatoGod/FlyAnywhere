import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import StorageAccess from '../plugins/storage-access';

// ===== Storage permission (for legacy Documents fallback) =====

export async function ensureStoragePermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage === 'granted') return true;
    const result = await Filesystem.requestPermissions();
    return result.publicStorage === 'granted';
  } catch {
    return false;
  }
}

// ===== SAF tree URI persistence =====

const SAF_URI_KEY = 'fly-anytime-saf-uri';

export async function getStoredSafUri(): Promise<string | null> {
  try {
    const { value } = await Preferences.get({ key: SAF_URI_KEY });
    return value || null;
  } catch {
    return null;
  }
}

async function setStoredSafUri(uri: string): Promise<void> {
  try {
    await Preferences.set({ key: SAF_URI_KEY, value: uri });
  } catch {}
}

/// Open the folder picker and store the resulting URI.
/// Returns the URI string, or null if the user cancelled.
export async function authorizeSafFolder(): Promise<string | null> {
  try {
    const result = await StorageAccess.openFolderPicker();
    if (result.uri) {
      await setStoredSafUri(result.uri);
      return result.uri;
    }
    return null;
  } catch {
    return null;
  }
}

// ===== Paths =====

/// Primary backup: External directory (reliable, survives app updates).
const BACKUP_DIR = Directory.External;
const BACKUP_PATH = 'FlyAnytime/backup';

/// localStorage key → backup filename
const KEY_MAP: Record<string, string> = {
  'fly-anytime-sessions': 'sessions.json',
  'fly-anytime-tasks': 'tasks.json',
  'fly-anytime-favorites': 'favorites.json',
  'fly-anytime-theme': 'theme.json',
};

const BACKUP_KEYS = Object.keys(KEY_MAP);

// ===== Write =====

/// Write a backup file to BOTH External (reliable) and SAF folder (survives uninstall).
async function writeExternalBackup(key: string, value: string): Promise<void> {
  const filename = KEY_MAP[key];
  if (!filename) return;

  // Primary: External (always works, survives updates)
  try {
    await Filesystem.writeFile({
      path: `${BACKUP_PATH}/${filename}`,
      data: value,
      directory: BACKUP_DIR,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  } catch (err) {
    console.error('[externalStorage] External write failed:', err);
  }

  // Secondary: SAF folder (survives uninstall, requires user authorization)
  const safUri = await getStoredSafUri();
  if (safUri) {
    try {
      await StorageAccess.writeFileToTree({
        treeUri: safUri,
        path: `backup/${filename}`,
        data: value,
      });
    } catch (err) {
      console.error('[externalStorage] SAF write failed:', err);
    }
  }
}

async function deleteExternalBackup(key: string): Promise<void> {
  const filename = KEY_MAP[key];
  if (!filename) return;
  try { await Filesystem.deleteFile({ path: `${BACKUP_PATH}/${filename}`, directory: BACKUP_DIR }); } catch {}
}

// ===== Dual StateStorage =====

export const dualStorage = {
  getItem: (name: string): string | null => localStorage.getItem(name),

  setItem: (name: string, value: string): void => {
    localStorage.setItem(name, value);
    writeExternalBackup(name, value);
  },

  removeItem: (name: string): void => {
    localStorage.removeItem(name);
    deleteExternalBackup(name);
  },
};

// ===== Check backup =====

export interface BackupInfo {
  exists: boolean;
  source: 'external' | 'saf' | 'none';
  timestamp: number | null;
  keys: string[];
}

export async function checkBackup(): Promise<BackupInfo> {
  // Try SAF first
  const safUri = await getStoredSafUri();
  if (safUri) {
    const keys: string[] = [];
    for (const key of BACKUP_KEYS) {
      const filename = KEY_MAP[key];
      try {
        await StorageAccess.readFileFromTree({ treeUri: safUri, path: `backup/${filename}` });
        keys.push(key);
      } catch {}
    }
    if (keys.length > 0) return { exists: true, source: 'saf', timestamp: null, keys };
  }

  // Fall back to External
  const keys: string[] = [];
  for (const key of BACKUP_KEYS) {
    const filename = KEY_MAP[key];
    try {
      await Filesystem.stat({ path: `${BACKUP_PATH}/${filename}`, directory: BACKUP_DIR });
      keys.push(key);
    } catch {}
  }
  return { exists: keys.length > 0, source: keys.length > 0 ? 'external' : 'none', timestamp: null, keys };
}

// ===== Restore =====

export interface RestoreResult {
  success: boolean;
  restored: string[];
  errors: string[];
}

/// Restore backup files from SAF tree URI into localStorage.
async function restoreFromSaf(safUri: string): Promise<{ restored: string[]; errors: string[] }> {
  const restored: string[] = [];
  const errors: string[] = [];

  for (const key of BACKUP_KEYS) {
    const filename = KEY_MAP[key];
    try {
      const result = await StorageAccess.readFileFromTree({ treeUri: safUri, path: `backup/${filename}` });
      const content = result.data;
      if (!content || content.length === 0) { errors.push(`${filename}: 文件为空`); continue; }
      JSON.parse(content);
      localStorage.setItem(key, content);
      restored.push(key);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof SyntaxError) {
        errors.push(`${filename}: JSON 格式损坏`);
      } else {
        errors.push(`${filename}: ${msg}`);
      }
    }
  }
  return { restored, errors };
}

/// Restore from External directory.
async function restoreFromExternal(): Promise<{ restored: string[]; errors: string[] }> {
  const restored: string[] = [];
  const errors: string[] = [];

  for (const key of BACKUP_KEYS) {
    const filename = KEY_MAP[key];
    try {
      const result = await Filesystem.readFile({
        path: `${BACKUP_PATH}/${filename}`,
        directory: BACKUP_DIR,
        encoding: Encoding.UTF8,
      });
      const content = result.data as string;
      if (!content || content.length === 0) { errors.push(`${filename}: 文件为空`); continue; }
      JSON.parse(content);
      localStorage.setItem(key, content);
      restored.push(key);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof SyntaxError) {
        errors.push(`${filename}: JSON 格式损坏`);
      } else {
        errors.push(`${filename}: ${msg}`);
      }
    }
  }
  return { restored, errors };
}

export async function restoreFromBackup(): Promise<RestoreResult> {
  // Try SAF first (survives uninstall)
  const safUri = await getStoredSafUri();
  if (safUri) {
    const result = await restoreFromSaf(safUri);
    if (result.restored.length > 0) {
      rehydrateAllStores();
      return { success: true, ...result };
    }
  }

  // Fall back to External (reliable within same install)
  const result = await restoreFromExternal();
  if (result.restored.length > 0) {
    rehydrateAllStores();
    return { success: true, ...result };
  }

  return { success: false, restored: [], errors: result.errors };
}

// ===== Store rehydration registry =====
// Stores register callbacks to be rehydrated after restore.

const rehydrateCallbacks: Array<() => void> = [];

export function registerRehydrateCallback(cb: () => void) {
  rehydrateCallbacks.push(cb);
}

function rehydrateAllStores() {
  for (const cb of rehydrateCallbacks) {
    try { cb(); } catch {}
  }
}