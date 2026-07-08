const CACHE_NAME = 'fly-anytime-images';
const pending = new Map<string, Promise<string>>();

async function openCache(): Promise<Cache> {
  return caches.open(CACHE_NAME);
}

/// Returns a blob: URL for the image, backed by the browser's Cache API.
/// No Capacitor bridge calls — fully async, never blocks the main thread.
export function getCachedImageUrl(remoteUrl: string): Promise<string> {
  // Deduplicate in-flight requests for the same URL
  const inflight = pending.get(remoteUrl);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const cache = await openCache();
      // Check cache
      let resp = await cache.match(remoteUrl);
      if (!resp) {
        // Download and store
        resp = await fetch(remoteUrl);
        if (resp.ok) cache.put(remoteUrl, resp.clone());
      }
      const blob = await resp.blob();
      return URL.createObjectURL(blob);
    } catch {
      return remoteUrl; // fallback to original URL
    } finally {
      pending.delete(remoteUrl);
    }
  })();

  pending.set(remoteUrl, promise);
  return promise;
}
