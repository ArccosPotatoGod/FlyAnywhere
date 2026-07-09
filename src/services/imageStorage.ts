import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

const sessionCache = new Map<string, string>();

/// Download a remote image to local storage, returning a WebView-compatible URL.
/// On native platforms, images are persisted to the app data directory and served
/// via Capacitor's local file server (http://localhost/_capacitor_file_/…).
/// On web (dev mode), returns the remote URL unchanged.
export async function downloadToLocal(remoteUrl: string, filename: string): Promise<string> {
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
    const safeName = 'img_' + filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Data, recursive: true });

    // Get the native file URI then convert to a WebView-loadable URL.
    // native-bridge.js convertFileSrcServerUrl handles file://, /absolute/path, and content://.
    const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Data });
    const webUrl = Capacitor.convertFileSrc(uri);
    sessionCache.set(remoteUrl, webUrl);
    return webUrl;
  } catch {
    return remoteUrl;
  }
}
