import { Filesystem, Directory } from '@capacitor/filesystem';

const memCache = new Map<string, string>(); // url → data: URL

/// Returns a data: URL for the image (cached to disk on first access).
export async function getCachedImageUrl(remoteUrl: string): Promise<string> {
  const hit = memCache.get(remoteUrl);
  if (hit) return hit;

  const params = new URL(remoteUrl).searchParams;
  const filename = params.get('filename') ?? 'img.png';
  const safeName = 'img_' + filename.replace(/[^a-zA-Z0-9._-]/g, '_');

  try {
    // Try reading from disk cache
    const data = await Filesystem.readFile({ path: safeName, directory: Directory.Cache });
    const mime = filename.endsWith('.png') ? 'image/png' : filename.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    const dataUrl = `data:${mime};base64,${data.data as string}`;
    memCache.set(remoteUrl, dataUrl);
    return dataUrl;
  } catch {
    // Not cached yet — download
  }

  try {
    const resp = await fetch(remoteUrl);
    const blob = await resp.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => { const s = r.result as string; resolve(s.slice(s.indexOf(',') + 1)); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });

    await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Cache, recursive: true });

    const mime = blob.type || 'image/png';
    const dataUrl = `data:${mime};base64,${base64}`;
    memCache.set(remoteUrl, dataUrl);
    return dataUrl;
  } catch {
    // Fallback: use original URL directly
    memCache.set(remoteUrl, remoteUrl);
    return remoteUrl;
  }
}
