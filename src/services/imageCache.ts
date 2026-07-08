import { Filesystem, Directory } from '@capacitor/filesystem';

const cache = new Map<string, string>(); // url → local file path

/// Get the local (cached) URL for a ComfyUI image. Downloads on first access.
/// Returns the local file:// path, or falls back to the original URL on error.
export async function getCachedImageUrl(remoteUrl: string): Promise<string> {
  // Check memory cache
  const hit = cache.get(remoteUrl);
  if (hit) return hit;

  // Derive a filename from the URL
  const params = new URL(remoteUrl).searchParams;
  const filename = params.get('filename') ?? 'img.png';
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');

  try {
    // Check if already on disk
    try {
      await Filesystem.stat({ path: `cache/${safeName}`, directory: Directory.Cache });
      const localUrl = await Filesystem.getUri({ path: `cache/${safeName}`, directory: Directory.Cache });
      cache.set(remoteUrl, localUrl.uri);
      return localUrl.uri;
    } catch { /* not cached yet */ }

    // Download and save
    const response = await fetch(remoteUrl);
    const blob = await response.blob();
    const base64 = await blobToBase64(blob);

    await Filesystem.writeFile({
      path: `cache/${safeName}`,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });

    const localUrl = await Filesystem.getUri({ path: `cache/${safeName}`, directory: Directory.Cache });
    cache.set(remoteUrl, localUrl.uri);
    return localUrl.uri;
  } catch {
    return remoteUrl; // fallback to original URL
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
