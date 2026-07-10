import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { v4 as uuid } from 'uuid';
import StorageAccess from '../plugins/storage-access';

// ===== In-memory caches =====

/// remoteUrl → capacitor_file URL (single-session dedup)
const sessionCache = new Map<string, string>();

/// id → remoteUrl, lazy-loaded from backup
let imageIndex: Record<string, string> | null = null;
let imageIndexLoaded = false;

// ===== SAF URI (inline to avoid circular dep with externalStorage) =====

const SAF_URI_KEY = 'fly-anytime-saf-uri';

async function getStoredSafUri(): Promise<string | null> {
  try {
    const { value } = await Preferences.get({ key: SAF_URI_KEY });
    return value || null;
  } catch {
    return null;
  }
}

// ===== Image index persistence =====

const IMAGE_INDEX_PATH = 'FlyAnytime/backup/image_index.json';

/// Load image index from backup (SAF first, then External).
async function loadImageIndex(): Promise<Record<string, string>> {
  if (imageIndexLoaded && imageIndex) return imageIndex;

  // Try SAF first (survives uninstall)
  const safUri = await getStoredSafUri();
  if (safUri) {
    try {
      const result = await StorageAccess.readFileFromTree({ treeUri: safUri, path: 'backup/image_index.json' });
      const parsed = JSON.parse(result.data);
      imageIndex = parsed.images ?? {};
      imageIndexLoaded = true;
      return imageIndex!;
    } catch { /* fall through to External */ }
  }

  // Fall back to External
  try {
    const result = await Filesystem.readFile({
      path: IMAGE_INDEX_PATH,
      directory: Directory.External,
      encoding: Encoding.UTF8,
    });
    const parsed = JSON.parse(result.data as string);
    imageIndex = parsed.images ?? {};
    imageIndexLoaded = true;
    return imageIndex!;
  } catch { /* no existing index */ }

  imageIndex = {};
  imageIndexLoaded = true;
  return imageIndex;
}

/// Write the image index to both External and SAF (fire-and-forget).
async function saveImageIndex(index: Record<string, string>): Promise<void> {
  const content = JSON.stringify({ images: index });

  // Primary: External (reliable)
  try {
    await Filesystem.writeFile({
      path: IMAGE_INDEX_PATH,
      data: content,
      directory: Directory.External,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  } catch (err) {
    console.error('[imageStorage] External write failed:', err);
  }

  // Secondary: SAF folder (survives uninstall)
  const safUri = await getStoredSafUri();
  if (safUri) {
    try {
      await StorageAccess.writeFileToTree({
        treeUri: safUri,
        path: 'backup/image_index.json',
        data: content,
      });
    } catch (err) {
      console.error('[imageStorage] SAF write failed:', err);
    }
  }
}

/// Record an id → remoteUrl mapping in the persistent index.
async function recordImageMapping(id: string, remoteUrl: string): Promise<void> {
  const index = await loadImageIndex();
  index[id] = remoteUrl;
  imageIndex = index;
  saveImageIndex(index); // fire-and-forget (don't block image display)
}

// ===== Download =====

/// Download a remote image to local storage, returning a WebView-compatible URL.
/// On native platforms, images are persisted to the app data directory with a
/// UUID-based filename and served via Capacitor's local file server.
/// On web (dev mode), returns the remote URL unchanged.
export async function downloadToLocal(remoteUrl: string, _filename?: string): Promise<string> {
  // On web platform there is no native file server — use remote URL directly
  if (!Capacitor.isNativePlatform()) {
    return remoteUrl;
  }

  const hit = sessionCache.get(remoteUrl);
  if (hit) return hit;

  try {
    const resp = await fetch(remoteUrl);
    if (!resp.ok) return remoteUrl;
    const blob = await resp.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => { const s = r.result as string; resolve(s.slice(s.indexOf(',') + 1)); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });

    // Use UUID as filename — guarantees uniqueness and survives restore
    const id = uuid();
    const safeName = `${id}.png`;
    await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Data, recursive: true });

    // Get the native file URI then convert to a WebView-loadable URL
    const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Data });
    const webUrl = Capacitor.convertFileSrc(uri);
    sessionCache.set(remoteUrl, webUrl);

    // Persist id→remoteUrl mapping so images can be re-downloaded after uninstall
    recordImageMapping(id, remoteUrl);

    return webUrl;
  } catch {
    return remoteUrl;
  }
}

// ===== Restore =====

export interface RestoreImagesResult {
  restored: number;
  errors: number;
}

/// Re-download all images recorded in the persistent image index.
/// Called after config restore to recover images that were lost on uninstall.
export async function restoreImages(): Promise<RestoreImagesResult> {
  if (!Capacitor.isNativePlatform()) return { restored: 0, errors: 0 };

  // Force reload the index from disk (may have been restored from backup)
  imageIndexLoaded = false;
  imageIndex = null;
  const index = await loadImageIndex();
  const entries = Object.entries(index);
  let restored = 0;
  let errors = 0;

  for (const [id, remoteUrl] of entries) {
    try {
      const safeName = `${id}.png`;

      // Skip if already cached locally
      try {
        await Filesystem.stat({ path: safeName, directory: Directory.Data });
        restored++;
        continue;
      } catch { /* not cached yet, download below */ }

      // Re-download from server
      const resp = await fetch(remoteUrl);
      if (!resp.ok) { errors++; continue; }
      const blob = await resp.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onloadend = () => { const s = r.result as string; resolve(s.slice(s.indexOf(',') + 1)); };
        r.onerror = reject;
        r.readAsDataURL(blob);
      });

      await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Data, recursive: true });

      // Pre-populate session cache so subsequent display is instant
      const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Data });
      const webUrl = Capacitor.convertFileSrc(uri);
      sessionCache.set(remoteUrl, webUrl);

      restored++;
    } catch {
      errors++;
    }
  }

  return { restored, errors };
}
