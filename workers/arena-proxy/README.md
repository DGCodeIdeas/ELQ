# Eloqui Arena AI Cloudflare Worker Proxy

Hardened, metadata-only logging proxy for `https://api.arena.ai` enforcing:

- **Env-configured `ALLOWED_ORIGIN` (no hardcoded dev URLs)**: Single exact origin or comma-separated exact origins (wildcards like `*` are ignored). Set per environment in `wrangler.jsonc` or the Cloudflare Dashboard.
- **Unauthenticated `GET /health`**: Returns `200 { ok: true, service: "eloqui-arena-proxy" }` before the Origin gate so uptime checks and `curl` smoke tests work without spoofing an `Origin` header.
- **Exact 3-path allowlist**: `GET /v1/models`, `POST /v1/chat/completions`, and `POST /v1/messages`. Everything else returns `404` (or `405` for wrong HTTP verbs).
- **Universal Bearer auth with `upstream_auth_rejected` tripwire**: `AUTH_STYLE` defaults to `"bearer"` on all three paths (with `"x-api-key"` and `"both"` available as escape hatches). Upstream `401`/`403` responses emit `upstream_auth_rejected: true` in structured logs.
- **Clear key modes (`ALLOW_BYOK`)**:
  - `ALLOW_BYOK = "false"` *(default)*: Strictly Worker-secret-only (`ARENA_API_KEY`). `Authorization` and `x-api-key` are omitted from `Access-Control-Allow-Headers` so accidental browser keys fail loudly at preflight instead of being silently stripped.
  - `ALLOW_BYOK = "true"`: Dual override mode. A client key (preferring `Authorization: Bearer`, else `x-api-key` — never forwarding both ambiguously) wins deterministically; otherwise falls back to `ARENA_API_KEY` if configured, or returns `401`.
- **Three-layer abuse guard (ordered to bound cost first)**:
  1. **Strict `Origin` check before `OPTIONS`** — CORS hygiene only (stops cross-site browsers, not `curl`). Disallowed origins receive `403` with no `Access-Control-Allow-Origin` header.
  2. **Per-IP + per-path rate limiting (`RATE_LIMITER`)** — Runs *before* secret verification so wrong-secret floods are bounded before SHA-256 hashing. Returns `429` with `Retry-After: 60`.
  3. **Optional `X-Proxy-Secret` header** — Verified via SHA-256 + `crypto.subtle.timingSafeEqual`.
- **Header-phase-only upstream timeout & body cap**: `AbortController` clears as soon as response headers arrive (default `15000` ms) so hung upstreams return `504` without truncating long SSE streams. `POST` bodies are capped at `1 MiB` (`MAX_BODY_BYTES`), returning `413` on oversized declared or chunked payloads.
- **Header hygiene, streaming & correlation**: Forwards `content-type`, `anthropic-version`, `anthropic-beta`, and `accept`; refuses `3xx` redirects (`502`); strips `set-cookie`, `set-cookie2`, `content-length`, `transfer-encoding`, `connection`, and `keep-alive`; exposes `x-request-id`, `request-id`, `retry-after`, and `x-arena-routing-mode`; emits one-line JSON logs with `reqId`, `status`, and `durationMs` (never keys, headers, prompts, or bodies).

## Deploy

1. Set `ALLOWED_ORIGIN` in `wrangler.jsonc` (or Cloudflare Dashboard vars) to your production origin.
2. From `workers/arena-proxy`:

```bash
npx wrangler secret put ARENA_API_KEY
# Optional speed bump against casual non-browser callers:
npx wrangler secret put PROXY_SECRET
npx wrangler deploy
```

3. Verify with `curl https://<your-worker>.<your-subdomain>.workers.dev/health`.
4. Add a Cloudflare WAF Rate Limiting Rule on your Worker hostname (Dashboard → Security → WAF → Rate limiting rules) as an edge backstop.
5. In Eloqui, open **Models Hub → BYOK → Paid Keys → Arena AI**, paste `https://<your-worker>.<your-subdomain>.workers.dev/v1` into **Base URL**, and click **Test Browser CORS**.
