/**
 * Centralized fetch helper that routes Music API requests through
 * the configured Cloudflare Worker proxy (`CF_WORKER_URL`), falling
 * back to direct `fetch` when `CF_WORKER_URL` is not set.
 */
export function getCfWorkerConfig() {
  const url = (process.env.CF_WORKER_URL || "").trim().replace(/\/+$/, "");
  const secret = (process.env.CF_WORKER_SECRET || "").trim();
  return { url, secret };
}

export function buildWorkerProxyUrl(targetUrl: string): string {
  const { url } = getCfWorkerConfig();
  if (!url) return targetUrl;
  return `${url}/?url=${encodeURIComponent(targetUrl)}`;
}

export async function musicFetch(
  targetUrl: string,
  init: RequestInit = {}
): Promise<Response> {
  const { url: workerUrl, secret } = getCfWorkerConfig();
  if (!workerUrl) {
    return fetch(targetUrl, init);
  }

  const headers = new Headers(init.headers);
  if (secret) {
    headers.set("X-Proxy-Secret", secret);
  }

  // Forward sensitive headers via x-proxy-* as well so edge/runtime
  // never strips or overrides Origin/Referer/User-Agent before reaching upstream.
  const origin = headers.get("origin");
  const referer = headers.get("referer");
  const ua = headers.get("user-agent");
  if (origin) headers.set("X-Proxy-Origin", origin);
  if (referer) headers.set("X-Proxy-Referer", referer);
  if (ua) headers.set("X-Proxy-UA", ua);

  return fetch(buildWorkerProxyUrl(targetUrl), {
    ...init,
    headers,
  });
}
