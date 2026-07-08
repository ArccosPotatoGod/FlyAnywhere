import { Filesystem, Directory } from '@capacitor/filesystem';

/// Download a remote image to local cache. Returns local file:// URI.
/// Falls back to the remote URL on any error.
export async function downloadToLocal(remoteUrl: string, filename: string): Promise<string> {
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
    await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Cache, recursive: true });
    const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Cache });
    return uri;
  } catch {
    return remoteUrl;
  }
}
