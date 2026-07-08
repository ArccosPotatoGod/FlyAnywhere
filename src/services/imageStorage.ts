import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

const dataUrlCache = new Map<string, string>();

/// Download a remote image to local cache. Returns a WebView-compatible URL.
/// Falls back to the remote URL on any error.
export async function downloadToLocal(remoteUrl: string, filename: string): Promise<string> {
  try {
    // Already cached in this session?
    const hit = dataUrlCache.get(remoteUrl);
    if (hit) return hit;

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
    await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Cache, recursive: true });

    // Convert native path to a WebView-compatible URL
    const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Cache });
    const webUrl = Capacitor.convertFileSrc(uri);
    dataUrlCache.set(remoteUrl, webUrl);
    return webUrl;
  } catch {
    return remoteUrl;
  }
}
