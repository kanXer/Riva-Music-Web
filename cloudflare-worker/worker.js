/**
 * Riva Music — Cloudflare Worker Proxy
 *
 * Proxies YouTube Music / YouTube InnerTube, Audio Streams (googlevideo.com),
 * JioSaavn, and cover art requests through Cloudflare's edge network.
 *
 * Endpoint:
 *   ALL /?url=<encoded_target_url>
 *   GET /health
 */

const ALLOWED_HOST_SUFFIXES = [
  "youtube.com",
  "music.youtube.com",
  "youtu.be",
  "googlevideo.com",
  "ytimg.com",
  "ggpht.com",
  "googleusercontent.com",
  "jiosaavn.com",
  "saavncdn.com",
];

// Headers that must NOT be forwarded from the incoming request to upstream
const STRIP_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "cf-worker",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "x-proxy-secret",
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, X-Proxy-Secret, X-Youtube-Client-Name, X-Youtube-Client-Version, X-Goog-Visitor-Id",
  "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type, X-Upstream-Set-Cookie",
};

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase();
  return ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

function withCors(headers, status = 200, body = null) {
  const out = new Headers(headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    out.set(k, v);
  }
  return new Response(body, { status, headers: out });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return withCors({}, 204, null);
    }

    const reqUrl = new URL(request.url);

    // Quick health check
    if (reqUrl.pathname === "/health" && !reqUrl.searchParams.has("url")) {
      return withCors(
        { "Content-Type": "application/json" },
        200,
        JSON.stringify({ ok: true, service: "riva-music-cf-worker" })
      );
    }

    // Optional shared-secret protection (set PROXY_SECRET in Cloudflare Worker vars/secrets)
    if (env.PROXY_SECRET) {
      const provided = request.headers.get("x-proxy-secret");
      if (provided !== env.PROXY_SECRET) {
        return withCors(
          { "Content-Type": "application/json" },
          401,
          JSON.stringify({ error: "Unauthorized: invalid X-Proxy-Secret" })
        );
      }
    }

    const targetParam = reqUrl.searchParams.get("url");
    if (!targetParam) {
      return withCors(
        { "Content-Type": "application/json" },
        400,
        JSON.stringify({
          error: "Missing ?url= query parameter",
          usage: "/?url=https%3A%2F%2Fmusic.youtube.com%2Fyoutubei%2Fv1%2Fsearch",
        })
      );
    }

    let targetUrl;
    try {
      targetUrl = new URL(targetParam);
    } catch {
      return withCors(
        { "Content-Type": "application/json" },
        400,
        JSON.stringify({ error: "Invalid target url" })
      );
    }

    if (targetUrl.protocol !== "https:" && targetUrl.protocol !== "http:") {
      return withCors(
        { "Content-Type": "application/json" },
        400,
        JSON.stringify({ error: "Only http/https protocols allowed" })
      );
    }

    if (!isAllowedHost(targetUrl.hostname)) {
      return withCors(
        { "Content-Type": "application/json" },
        403,
        JSON.stringify({ error: `Host not allowed: ${targetUrl.hostname}` })
      );
    }

    // Build clean upstream headers
    const upstreamHeaders = new Headers();
    for (const [key, value] of request.headers.entries()) {
      if (!STRIP_REQUEST_HEADERS.has(key.toLowerCase())) {
        upstreamHeaders.set(key, value);
      }
    }

    // Support custom header overrides if caller passed them via x-proxy-* headers
    const overrideOrigin = request.headers.get("x-proxy-origin");
    const overrideReferer = request.headers.get("x-proxy-referer");
    const overrideUa = request.headers.get("x-proxy-ua");
    if (overrideOrigin) {
      upstreamHeaders.set("Origin", overrideOrigin);
      upstreamHeaders.delete("x-proxy-origin");
    }
    if (overrideReferer) {
      upstreamHeaders.set("Referer", overrideReferer);
      upstreamHeaders.delete("x-proxy-referer");
    }
    if (overrideUa) {
      upstreamHeaders.set("User-Agent", overrideUa);
      upstreamHeaders.delete("x-proxy-ua");
    }

    const hasBody = request.method !== "GET" && request.method !== "HEAD";

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        body: hasBody ? request.body : undefined,
        redirect: "follow",
      });

      const responseHeaders = new Headers(upstreamRes.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) {
        responseHeaders.set(k, v);
      }

      // Preserve Set-Cookie values in an explicit header as well, in case any runtime strips Set-Cookie
      const setCookies =
        typeof upstreamRes.headers.getSetCookie === "function"
          ? upstreamRes.headers.getSetCookie()
          : [];
      if (setCookies.length > 0) {
        responseHeaders.set("X-Upstream-Set-Cookie", JSON.stringify(setCookies));
      }

      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: responseHeaders,
      });
    } catch (err) {
      return withCors(
        { "Content-Type": "application/json" },
        502,
        JSON.stringify({
          error: "Upstream fetch failed",
          message: err?.message || String(err),
        })
      );
    }
  },
};
