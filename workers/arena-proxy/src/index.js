const DEFAULT_ALLOWED_ORIGIN = "https://eloqui.ai.studio";
const ARENA_BASE = "https://api.arena.ai";
const ALLOWED_METHODS = ["GET", "POST"];
const ALLOWED_PATHS = {
  "/v1/models": "GET",
  "/v1/chat/completions": "POST",
  "/v1/messages": "POST",
};
const FORWARD_SAFE = ["content-type", "anthropic-version", "anthropic-beta", "accept"];
const STRIP_RESPONSE = [
  "set-cookie",
  "set-cookie2",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
];
const DEFAULT_AUTH_STYLE = "bearer";
const DEFAULT_UPSTREAM_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BODY_BYTES = 1_048_576; // 1 MiB

// Key mode:
// - ALLOW_BYOK="false" (default): Worker secret only (ARENA_API_KEY). Client auth
//   headers are omitted from Access-Control-Allow-Headers so browser misuse fails
//   loudly at preflight instead of being stripped silently.
// - ALLOW_BYOK="true": Dual override mode. A client-supplied key (Authorization:
//   Bearer or x-api-key) wins deterministically; otherwise falls back to
//   ARENA_API_KEY if configured (or returns 401 if neither is present).

function parseAllowedOrigins(raw) {
  const source = typeof raw === "string" && raw.trim() ? raw : DEFAULT_ALLOWED_ORIGIN;
  const set = new Set();
  for (const part of source.split(",")) {
    const trimmed = part.trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        set.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries.
    }
  }
  return set;
}

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function extractClientKey(headers) {
  // Deterministic single-key extraction: prefer Authorization: Bearer, else x-api-key.
  const auth = (headers.get("authorization") || "").trim();
  if (auth) {
    const bearerMatch = /^bearer\s+(.+)$/i.exec(auth);
    const token = (bearerMatch ? bearerMatch[1] : auth).trim();
    if (token) return token;
  }
  const apiKey = (headers.get("x-api-key") || "").trim();
  return apiKey || "";
}

function applyUpstreamAuth(forwardHeaders, key, authStyle) {
  const style = String(authStyle || DEFAULT_AUTH_STYLE).toLowerCase();
  if (style === "x-api-key") {
    forwardHeaders.set("x-api-key", key);
  } else if (style === "both") {
    forwardHeaders.set("authorization", "Bearer " + key);
    forwardHeaders.set("x-api-key", key);
  } else {
    forwardHeaders.set("authorization", "Bearer " + key);
  }
}

async function readBoundedBody(request, maxBytes) {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader !== null) {
    const declared = Number(lenHeader);
    if (!Number.isInteger(declared) || declared < 0) {
      return { ok: false, status: 400, message: "Invalid Content-Length" };
    }
    if (declared > maxBytes) {
      return { ok: false, status: 413, message: "Request body too large" };
    }
    return { ok: true, body: request.body };
  }

  if (!request.body) return { ok: true, body: undefined };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, message: "Request body too large" };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, body: merged };
}

async function timingSafeEqualText(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a || ""))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b || ""))),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

function logEvent(reqId, method, path, status, startedAt, extra) {
  // Structured metadata only — never log API keys, headers, cookies, prompts, or bodies.
  const entry = {
    reqId,
    method,
    path,
    status,
    durationMs: Date.now() - startedAt,
    ...(extra || {}),
  };
  if (status >= 500) {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export default {
  async fetch(request, env) {
    const reqId = crypto.randomUUID();
    const startedAt = Date.now();
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Unauthenticated liveness probe for uptime checks and post-deploy smoke tests.
    if (path === "/health") {
      if (method !== "GET") {
        logEvent(reqId, method, path, 405, startedAt);
        return new Response("Method not allowed", {
          status: 405,
          headers: { Allow: "GET", "X-Request-Id": reqId },
        });
      }
      logEvent(reqId, method, path, 200, startedAt);
      return new Response(
        JSON.stringify({ ok: true, service: "eloqui-arena-proxy" }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "X-Request-Id": reqId,
          },
        }
      );
    }

    const allowByok = String(env.ALLOW_BYOK || "false").toLowerCase() === "true";
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGIN);
    const origin = (request.headers.get("Origin") || "").trim();

    // Layer 1: Strict Origin check BEFORE OPTIONS.
    // Origin is CORS hygiene (blocks cross-site browsers), NOT authentication.
    // Omit Access-Control-Allow-Origin completely on disallowed/missing origins.
    if (!origin || !allowedOrigins.has(origin)) {
      logEvent(reqId, method, path, 403, startedAt, { reason: "origin_rejected" });
      return new Response("Forbidden origin", {
        status: 403,
        headers: { "X-Request-Id": reqId },
      });
    }

    const allowHeaders = [
      ...(allowByok ? ["Authorization", "x-api-key"] : []),
      "Content-Type",
      "anthropic-version",
      "anthropic-beta",
      "anthropic-dangerous-direct-browser-access",
      "x-proxy-secret",
      "x-stainless-lang",
      "x-stainless-package-version",
      "x-stainless-os",
      "x-stainless-arch",
      "x-stainless-runtime",
      "x-stainless-runtime-version",
      "x-stainless-timeout",
      "x-stainless-retry-count",
    ].join(", ");

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": allowHeaders,
      "Access-Control-Expose-Headers":
        "x-request-id, request-id, retry-after, x-arena-routing-mode, anthropic-ratelimit-requests-limit, anthropic-ratelimit-requests-remaining, anthropic-ratelimit-tokens-limit, anthropic-ratelimit-tokens-remaining",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
      "X-Request-Id": reqId,
    };

    // Answer preflight AFTER Origin check and BEFORE rate-limit / secret checks.
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (!ALLOWED_METHODS.includes(method)) {
      logEvent(reqId, method, path, 405, startedAt, { reason: "method_not_allowed" });
      return new Response("Method not allowed", { status: 405, headers: cors });
    }

    if (!Object.hasOwn(ALLOWED_PATHS, path)) {
      logEvent(reqId, method, path, 404, startedAt, { reason: "path_not_allowed" });
      return new Response("Not found", { status: 404, headers: cors });
    }

    const expectedMethod = ALLOWED_PATHS[path];
    if (method !== expectedMethod) {
      logEvent(reqId, method, path, 405, startedAt, { reason: "wrong_method" });
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...cors, Allow: expectedMethod + ", OPTIONS" },
      });
    }

    // Layer 2: Per-IP + per-path rate limiting BEFORE secret verification so
    // floods of wrong-secret requests are bounded before SHA-256 hashing.
    if (env.RATE_LIMITER) {
      const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.RATE_LIMITER.limit({
        key: clientIp + ":" + path,
      });
      if (!success) {
        logEvent(reqId, method, path, 429, startedAt, { rate_limited: true });
        return new Response("Too many requests", {
          status: 429,
          headers: { ...cors, "Retry-After": "60" },
        });
      }
    }

    // Layer 3: Optional shared secret header (constant-time digest compare).
    // Active only when PROXY_SECRET is configured via `wrangler secret put PROXY_SECRET`.
    if (env.PROXY_SECRET) {
      const provided = request.headers.get("x-proxy-secret") || "";
      if (!(await timingSafeEqualText(provided, env.PROXY_SECRET))) {
        logEvent(reqId, method, path, 401, startedAt, { reason: "secret_rejected" });
        return new Response("Unauthorized", { status: 401, headers: cors });
      }
    }

    // Enforce bounded request size on POST routes before forwarding upstream.
    let outboundBody = undefined;
    if (method === "POST") {
      const maxBodyBytes = clampInt(env.MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES, 1024, 10_485_760);
      const bounded = await readBoundedBody(request, maxBodyBytes);
      if (!bounded.ok) {
        logEvent(reqId, method, path, bounded.status, startedAt, { reason: "body_rejected" });
        return new Response(bounded.message, { status: bounded.status, headers: cors });
      }
      outboundBody = bounded.body;
    }

    // Build upstream headers safely. Never forward cookies or untrusted headers.
    const forwardHeaders = new Headers();
    for (const key of FORWARD_SAFE) {
      const val = request.headers.get(key);
      if (val) forwardHeaders.set(key, val);
    }
    forwardHeaders.set("x-request-id", reqId);

    const serverKey = typeof env.ARENA_API_KEY === "string" ? env.ARENA_API_KEY.trim() : "";
    const clientKey = allowByok ? extractClientKey(request.headers) : "";
    const activeKey = allowByok ? (clientKey || serverKey) : serverKey;
    const keySource = clientKey ? "client" : (serverKey ? "server" : "none");

    if (!activeKey) {
      const status = allowByok ? 401 : 500;
      const msg = allowByok ? "Missing API key" : "Server key not configured";
      logEvent(reqId, method, path, status, startedAt, { reason: "missing_key" });
      return new Response(msg, { status, headers: cors });
    }

    // Arena accepts Authorization: Bearer across all three paths; AUTH_STYLE stays as an escape hatch.
    applyUpstreamAuth(forwardHeaders, activeKey, env.AUTH_STYLE || DEFAULT_AUTH_STYLE);

    const targetUrl = ARENA_BASE + path + url.search;
    const timeoutMs = clampInt(env.UPSTREAM_TIMEOUT_MS, DEFAULT_UPSTREAM_TIMEOUT_MS, 1000, 120_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let upstream;
    try {
      upstream = await fetch(targetUrl, {
        method,
        headers: forwardHeaders,
        body: method === "GET" ? undefined : outboundBody,
        redirect: "manual",
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = err && err.name === "AbortError";
      const status = isTimeout ? 504 : 502;
      logEvent(reqId, method, path, status, startedAt, {
        keySource,
        upstream_timeout: Boolean(isTimeout),
      });
      return new Response(isTimeout ? "Upstream timeout" : "Upstream request failed", {
        status,
        headers: cors,
      });
    } finally {
      // Clear timer as soon as response headers arrive so long SSE streams are never truncated.
      clearTimeout(timer);
    }

    // Refuse redirects so credentials are never forwarded across origins.
    if (upstream.status >= 300 && upstream.status < 400) {
      logEvent(reqId, method, path, 502, startedAt, { keySource, reason: "upstream_redirect" });
      return new Response("Upstream redirect refused", { status: 502, headers: cors });
    }

    const responseHeaders = new Headers(upstream.headers);
    for (const h of STRIP_RESPONSE) responseHeaders.delete(h);
    for (const [k, v] of Object.entries(cors)) responseHeaders.set(k, v);

    const authRejected = upstream.status === 401 || upstream.status === 403;
    logEvent(reqId, method, path, upstream.status, startedAt, {
      keySource,
      ...(authRejected ? { upstream_auth_rejected: true } : {}),
    });

    // Stream upstream.body untouched so Content-Encoding stays intact.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  },
};
