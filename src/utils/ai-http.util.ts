export type HtmlResponseKind = 'warmup' | 'forbidden' | 'spa_index' | 'unknown';

export interface ParsedApiResponse<T = any> {
  data: T | null;
  rawText: string;
  isHtml: boolean;
  htmlKind: HtmlResponseKind | null;
  htmlTitle: string;
}

export interface BrowserCorsTarget {
  providerLabel: string;
  endpointUrl: string;
  apiKey: string;
  modelName: string;
  extraHeaders?: Record<string, string>;
}

export async function parseApiResponseText<T = any>(resp: Response): Promise<ParsedApiResponse<T>> {
  const rawText = await resp.text();
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const isHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed);

  if (!trimmed) {
    return { data: null, rawText, isHtml: false, htmlKind: null, htmlTitle: '' };
  }

  if (isHtml) {
    const lower = trimmed.toLowerCase();
    const titleMatch = trimmed.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const htmlTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    let htmlKind: HtmlResponseKind = 'unknown';
    if (
      lower.includes('starting up') ||
      lower.includes('warming up') ||
      lower.includes('please wait') ||
      lower.includes('warmup')
    ) {
      htmlKind = 'warmup';
    } else if (lower.includes('forbidden') || lower.includes('access denied')) {
      htmlKind = 'forbidden';
    } else if (
      lower.includes('<app-root') ||
      lower.includes('eloqui - private ai') ||
      /src=["']\.?\/?main-[a-z0-9]+\.js/i.test(lower)
    ) {
      htmlKind = 'spa_index';
    }
    return { data: null, rawText, isHtml: true, htmlKind, htmlTitle };
  }

  try {
    return { data: JSON.parse(trimmed) as T, rawText, isHtml: false, htmlKind: null, htmlTitle: '' };
  } catch {
    const unfenced = trimmed
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    try {
      return { data: JSON.parse(unfenced) as T, rawText, isHtml: false, htmlKind: null, htmlTitle: '' };
    } catch {
      return { data: null, rawText, isHtml: false, htmlKind: null, htmlTitle: '' };
    }
  }
}

export function normalizeArenaBaseUrl(raw?: string): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return 'https://api.arena.ai/v1';
  if (cleaned.endsWith('/chat/completions')) return cleaned.replace(/\/chat\/completions$/i, '');
  if (cleaned.endsWith('/models')) return cleaned.replace(/\/models$/i, '');
  return cleaned;
}

export function isCustomArenaBaseUrl(raw?: string): boolean {
  const normalized = normalizeArenaBaseUrl(raw).toLowerCase();
  return (
    normalized !== 'https://api.arena.ai' &&
    normalized !== 'https://api.arena.ai/v1'
  );
}

export function resolveBrowserCorsTarget(
  modelId: string,
  customKey?: string,
  customModel?: any,
  customBaseUrl?: string
): BrowserCorsTarget | null {
  const effectiveId =
    customModel && !customModel.endpointUrl && customModel.name
      ? String(customModel.name).trim()
      : String(modelId || '').trim();
  const effectiveKey = (customModel?.apiKey || customKey || '').trim();
  const lower = effectiveId.toLowerCase();

  if (customModel?.endpointUrl && String(customModel.endpointUrl).trim()) {
    let endpoint = String(customModel.endpointUrl).trim();
    if (!endpoint.endsWith('/chat/completions') && !endpoint.includes('/api/')) {
      endpoint = endpoint.replace(/\/+$/, '') + '/v1/chat/completions';
    }
    return {
      providerLabel: 'Custom Node',
      endpointUrl: endpoint,
      apiKey: effectiveKey,
      modelName: customModel.name || 'default',
    };
  }

  if (lower.startsWith('pollinations-')) {
    let pm = 'openai-fast';
    if (lower.includes('deepseek')) pm = 'deepseek';
    else if (lower.includes('mistral')) pm = 'mistral';
    else if (lower.includes('llama')) pm = 'llama';
    return {
      providerLabel: 'Pollinations AI',
      endpointUrl: 'https://text.pollinations.ai/openai/chat/completions',
      apiKey: '',
      modelName: pm,
    };
  }

  if (lower.startsWith('arena:')) {
    const base = normalizeArenaBaseUrl(customBaseUrl);
    if (!effectiveKey && !isCustomArenaBaseUrl(base)) {
      return null;
    }
    const endpointUrl = base.endsWith('/v1')
      ? `${base}/chat/completions`
      : `${base}/v1/chat/completions`;
    return {
      providerLabel: 'Arena AI',
      endpointUrl,
      apiKey: effectiveKey,
      modelName: effectiveId.slice(6),
    };
  }

  if (!effectiveKey) return null;

  if (lower.startsWith('github:')) {
    return null;
  }

  if (
    lower.startsWith('groq:') ||
    lower.includes('groq') ||
    ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'].includes(lower)
  ) {
    return {
      providerLabel: 'Groq Cloud',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: lower.startsWith('groq:') ? effectiveId.slice(5) : effectiveId,
    };
  }
  if (lower.startsWith('mistral-api:')) {
    return {
      providerLabel: 'Mistral La Plateforme',
      endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: effectiveId.slice(12),
    };
  }
  if (lower.startsWith('cohere:')) {
    return {
      providerLabel: 'Cohere Trial',
      endpointUrl: 'https://api.cohere.ai/compatibility/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: effectiveId.slice(7),
    };
  }
  if (lower.startsWith('together:')) {
    return {
      providerLabel: 'Together AI',
      endpointUrl: 'https://api.together.xyz/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: effectiveId.slice(9),
    };
  }
  if (lower.startsWith('hf:')) {
    return {
      providerLabel: 'Hugging Face Router',
      endpointUrl: 'https://router.huggingface.co/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: effectiveId.slice(3),
    };
  }
  if (lower.startsWith('cerebras')) {
    return {
      providerLabel: 'Cerebras Cloud',
      endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: lower.startsWith('cerebras:')
        ? effectiveId.slice(9)
        : lower.includes('qwen')
          ? 'qwen-3.8-27b'
          : lower.includes('inkling')
            ? 'inkling-2-small'
            : 'gpt-oss-120b',
    };
  }
  if (
    lower.startsWith('openrouter:') ||
    lower.startsWith('openrouter/') ||
    lower.includes(':free') ||
    lower.includes('/')
  ) {
    return {
      providerLabel: 'OpenRouter',
      endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: effectiveKey,
      modelName: lower.startsWith('openrouter:') ? effectiveId.slice(11) : effectiveId,
      extraHeaders: {
        'HTTP-Referer': 'https://eloqui.studio',
        'X-Title': 'Eloqui AI Studio',
      },
    };
  }

  return null;
}

export interface DirectDiscoveryModel {
  id: string;
  rawId: string;
  name: string;
  creator: string;
  apiHost: string;
  contextWindow: string;
  contextNum: number;
  tier: 'free' | 'paid';
  isRouter?: boolean;
  pricingPromptPer1M?: number;
  pricingCompletionPer1M?: number;
}

export interface DirectDiscoveryResult {
  ok: boolean;
  models?: DirectDiscoveryModel[];
  syncedAt?: number;
  status?: number;
  retryAfterSec?: number;
  corsBlocked?: boolean;
  error?: string;
}

interface DirectProviderConfig {
  label: string;
  defaultModelsUrl: string;
  idPrefix: string;
  tier: 'free' | 'paid';
  requiresKey: boolean;
  allowCustomBaseUrl?: boolean;
  proxyRequiredHint?: string;
  extraHeaders?: Record<string, string>;
}

const DIRECT_PROVIDER_DISCOVERY_MAP: Record<string, DirectProviderConfig> = {
  arena: {
    label: 'Arena AI',
    defaultModelsUrl: 'https://api.arena.ai/v1/models',
    idPrefix: 'arena:',
    tier: 'paid',
    requiresKey: true,
    allowCustomBaseUrl: true,
    proxyRequiredHint: 'Arena AI blocked a direct browser CORS request. Deploy the hardened Cloudflare Worker proxy (workers/arena-proxy) and paste its /v1 URL.',
  },
  openrouter: {
    label: 'OpenRouter',
    defaultModelsUrl: 'https://openrouter.ai/api/v1/models',
    idPrefix: '',
    tier: 'free',
    requiresKey: false,
    extraHeaders: {
      'HTTP-Referer': 'https://eloqui.studio',
      'X-Title': 'Eloqui AI Studio',
    },
  },
  groq: {
    label: 'Groq Cloud',
    defaultModelsUrl: 'https://api.groq.com/openai/v1/models',
    idPrefix: '',
    tier: 'free',
    requiresKey: true,
  },
  cerebras: {
    label: 'Cerebras Cloud',
    defaultModelsUrl: 'https://api.cerebras.ai/v1/models',
    idPrefix: 'cerebras:',
    tier: 'free',
    requiresKey: true,
  },
  mistral: {
    label: 'Mistral La Plateforme',
    defaultModelsUrl: 'https://api.mistral.ai/v1/models',
    idPrefix: 'mistral-api:',
    tier: 'free',
    requiresKey: true,
  },
  cohere: {
    label: 'Cohere Trial',
    defaultModelsUrl: 'https://api.cohere.ai/compatibility/v1/models',
    idPrefix: 'cohere:',
    tier: 'free',
    requiresKey: true,
  },
  together: {
    label: 'Together AI',
    defaultModelsUrl: 'https://api.together.xyz/v1/models',
    idPrefix: 'together:',
    tier: 'free',
    requiresKey: true,
  },
  huggingface: {
    label: 'Hugging Face Router',
    defaultModelsUrl: 'https://router.huggingface.co/v1/models',
    idPrefix: 'hf:',
    tier: 'free',
    requiresKey: true,
  },
};

function inferCreatorLabel(rawId: string, ownedBy?: string): string {
  const hint = `${ownedBy || ''} ${rawId || ''}`.toLowerCase();
  if (hint.includes('openai') || hint.includes('gpt-oss')) return 'OpenAI';
  if (hint.includes('anthropic') || hint.includes('claude')) return 'Anthropic';
  if (hint.includes('meta') || hint.includes('llama')) return 'Meta';
  if (hint.includes('mistral') || hint.includes('mixtral') || hint.includes('codestral')) return 'Mistral';
  if (hint.includes('qwen') || hint.includes('alibaba')) return 'Qwen';
  if (hint.includes('deepseek')) return 'DeepSeek';
  if (hint.includes('cohere') || hint.includes('command')) return 'Cohere';
  if (hint.includes('nvidia') || hint.includes('nemotron')) return 'NVIDIA';
  if (hint.includes('moonshot') || hint.includes('kimi')) return 'Moonshot';
  if (hint.includes('z-ai') || hint.includes('glm') || hint.includes('zhipu')) return 'Z.ai';
  if (hint.includes('x-ai') || hint.includes('grok')) return 'xAI';
  if (rawId.includes('/')) {
    const org = rawId.split('/')[0].trim();
    if (org) return org.charAt(0).toUpperCase() + org.slice(1);
  }
  if (ownedBy && ownedBy.trim()) {
    const o = ownedBy.trim();
    return o.charAt(0).toUpperCase() + o.slice(1);
  }
  return 'Other';
}

function parseDirectRetryAfterSec(headerValue: string | null): number {
  if (!headerValue) return 0;
  const trimmed = headerValue.trim();
  const asNum = Number(trimmed);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.min(Math.max(Math.ceil(asNum), 5), 1800);
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diffSec = Math.ceil((parsedDate - Date.now()) / 1000);
    if (diffSec > 0) return Math.min(Math.max(diffSec, 5), 1800);
  }
  return 0;
}

export async function discoverProviderModelsDirectly(
  provider: string,
  apiKey?: string,
  baseUrl?: string
): Promise<DirectDiscoveryResult> {
  const host = String(provider || '').trim().toLowerCase();
  const config = DIRECT_PROVIDER_DISCOVERY_MAP[host];
  if (!config) {
    return { ok: false, status: 400, error: `Direct discovery is not configured for ${host || 'this provider'}.` };
  }

  const effectiveKey = String(apiKey || '').trim();
  const usingCustomArenaWorker = host === 'arena' && isCustomArenaBaseUrl(baseUrl);
  if (config.requiresKey && !effectiveKey && !usingCustomArenaWorker) {
    return { ok: false, status: 401, error: `${config.label} API key required to sync live models.` };
  }

  let targetUrl = config.defaultModelsUrl;
  if (baseUrl && String(baseUrl).trim() && config.allowCustomBaseUrl) {
    const clean = String(baseUrl).trim().replace(/\/+$/, '');
    targetUrl = clean.endsWith('/models')
      ? clean
      : (clean.endsWith('/v1') ? `${clean}/models` : `${clean}/v1/models`);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(config.extraHeaders || {}),
  };
  if (effectiveKey) {
    headers['Authorization'] = `Bearer ${effectiveKey}`;
  }

  try {
    const resp = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(12000),
    });

    if (resp.status === 429) {
      const retryAfterSec = parseDirectRetryAfterSec(resp.headers.get('retry-after')) || 60;
      return {
        ok: false,
        status: 429,
        retryAfterSec,
        error: `${config.label} rate limited model discovery. Retry in ${retryAfterSec}s.`,
      };
    }

    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try {
        const errJson = await resp.json();
        msg = errJson?.error?.message || errJson?.message || msg;
      } catch {}
      return { ok: false, status: resp.status, error: `${config.label} model list failed: ${msg}` };
    }

    const raw = await resp.json().catch(() => null);
    const items = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);
    const seen = new Set<string>();
    const models: DirectDiscoveryModel[] = [];

    for (const item of items) {
      const rawId = String(item?.id || item?.name || '').trim();
      if (!rawId) continue;

      if (host === 'openrouter') {
        const isFreeSlug = rawId.toLowerCase().includes(':free') || rawId.toLowerCase() === 'openrouter/free';
        const pPrompt = Number(item?.pricing?.prompt);
        const pComp = Number(item?.pricing?.completion);
        const isZeroPrice = Number.isFinite(pPrompt) && Number.isFinite(pComp) && pPrompt === 0 && pComp === 0;
        if (!isFreeSlug && !isZeroPrice) continue;
      }
      if (host === 'groq' && /whisper|guard|tts|embed|orpheus|playai/i.test(rawId)) {
        continue;
      }

      const appId = config.idPrefix && !rawId.toLowerCase().startsWith(config.idPrefix.toLowerCase())
        ? `${config.idPrefix}${rawId}`
        : rawId;
      if (seen.has(appId.toLowerCase())) continue;
      seen.add(appId.toLowerCase());

      const ctxNum = Number(item?.context_length || item?.context_window || item?.max_context_length || 0);
      const ctxLabel = ctxNum >= 1_000_000
        ? `${Math.round((ctxNum / 1_000_000) * 10) / 10}M`
        : ctxNum >= 1000
          ? `${Math.round(ctxNum / 1000)}K`
          : 'Auto';

      const rawName = String(item?.name || '').trim();
      const displayName = rawName && rawName !== rawId
        ? rawName
        : rawId.replace(/^(arena:|openrouter:|groq:|cerebras:|mistral-api:|cohere:|together:|hf:)/i, '');

      const pPromptRaw = Number(item?.pricing?.prompt ?? item?.pricing?.input);
      const pCompRaw = Number(item?.pricing?.completion ?? item?.pricing?.output);
      const pricingPromptPer1M = Number.isFinite(pPromptRaw) && pPromptRaw >= 0
        ? Math.round(pPromptRaw * 1_000_000 * 10000) / 10000
        : undefined;
      const pricingCompletionPer1M = Number.isFinite(pCompRaw) && pCompRaw >= 0
        ? Math.round(pCompRaw * 1_000_000 * 10000) / 10000
        : undefined;

      models.push({
        id: appId,
        rawId,
        name: displayName,
        creator: inferCreatorLabel(rawId, item?.owned_by || item?.organization || item?.provider),
        apiHost: host,
        contextWindow: ctxLabel,
        contextNum: ctxNum || 128000,
        tier: config.tier,
        isRouter: host === 'arena' && rawId === 'arena-auto',
        pricingPromptPer1M,
        pricingCompletionPer1M,
      });

      if (models.length >= 120) break;
    }

    return { ok: true, models, syncedAt: Date.now(), status: resp.status };
  } catch (err: any) {
    const msg = String(err?.message || '');
    const isCorsOrNetwork = err?.name === 'TypeError' || /failed to fetch|networkerror|cors/i.test(msg);
    if (isCorsOrNetwork) {
      return {
        ok: false,
        status: 0,
        corsBlocked: true,
        error: config.proxyRequiredHint || `${config.label} blocked direct browser discovery (CORS). Run with the Node backend (node server.ts) to sync this provider.`,
      };
    }
    return {
      ok: false,
      status: 0,
      error: `${config.label} direct discovery failed: ${msg || 'Unknown error'}`,
    };
  }
}

export interface ArenaCorsTestResult {
  state: 'allowed' | 'blocked' | 'error';
  httpStatus: number;
  latencyMs: number;
  modelCount: number;
  targetUrl: string;
  message: string;
}

export interface ArenaWorkerOptions {
  allowedOrigin?: string;
  allowByok?: boolean;
  includeSecretHeader?: boolean;
}

function sanitizeAllowedOrigin(raw?: string): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '').replace(/["'`\\\r\n]/g, '');
  if (!cleaned || cleaned === '*') return 'https://eloqui.ai.studio';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'https://eloqui.ai.studio';
    }
    return parsed.origin;
  } catch {
    return 'https://eloqui.ai.studio';
  }
}

export async function testArenaBrowserCors(
  apiKey: string,
  baseUrl?: string,
  proxySecret?: string
): Promise<ArenaCorsTestResult> {
  const key = String(apiKey || '').trim();
  const base = normalizeArenaBaseUrl(baseUrl);
  const usingCustomWorker = isCustomArenaBaseUrl(base);
  const targetUrl = base.endsWith('/v1') ? `${base}/models` : `${base}/v1/models`;
  const t0 = performance.now();

  if (!key && !usingCustomWorker) {
    return {
      state: 'error',
      httpStatus: 0,
      latencyMs: 0,
      modelCount: 0,
      targetUrl,
      message: 'Save an Arena API key first, or enter your secret-backed Cloudflare Worker /v1 URL to test browser CORS.'
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json'
  };
  if (key) {
    headers['Authorization'] = `Bearer ${key}`;
  }
  const secret = String(proxySecret || '').trim();
  if (secret && usingCustomWorker) {
    headers['X-Proxy-Secret'] = secret;
  }

  try {
    const resp = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(10000)
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));

    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const errJson = await resp.json();
        detail = errJson?.error?.message || errJson?.message || detail;
      } catch {
        const txt = await resp.text().catch(() => '');
        if (txt && txt.length < 160) detail = txt.trim();
      }
      const statusHint =
        resp.status === 401
          ? 'Unauthorized — check X-Proxy-Secret or your Arena API key.'
          : resp.status === 403
            ? 'Forbidden origin — ensure ALLOWED_ORIGIN in the Worker matches this site.'
            : resp.status === 404
              ? 'Path blocked or missing — verify the base URL ends in /v1.'
              : resp.status === 429
                ? 'Rate limited by Worker or Arena — wait and retry.'
                : resp.status === 502
                  ? 'Worker upstream error or refused redirect (502).'
                  : `CORS reachable, but endpoint returned ${detail}.`;
      return {
        state: 'error',
        httpStatus: resp.status,
        latencyMs,
        modelCount: 0,
        targetUrl,
        message: `${statusHint} (HTTP ${resp.status}, ${latencyMs}ms)`
      };
    }

    const data = await resp.json().catch(() => null);
    const items = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
    return {
      state: 'allowed',
      httpStatus: resp.status,
      latencyMs,
      modelCount: items.length,
      targetUrl,
      message: `CORS Allowed — ${items.length} models reachable in ${latencyMs}ms.`
    };
  } catch (err: any) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    const msg = String(err?.message || '');
    const isCors = err?.name === 'TypeError' || /failed to fetch|networkerror|cors/i.test(msg);
    return {
      state: isCors ? 'blocked' : 'error',
      httpStatus: 0,
      latencyMs,
      modelCount: 0,
      targetUrl,
      message: isCors
        ? `CORS blocked or network error reaching ${targetUrl}. Deploy the hardened Cloudflare Worker below and paste its /v1 URL.`
        : (msg || 'Arena CORS check failed.')
    };
  }
}

export function buildArenaCloudflareWorkerCode(input?: string | ArenaWorkerOptions): string {
  const opts: ArenaWorkerOptions = typeof input === 'string' ? { allowedOrigin: input } : (input || {});
  const safeOrigin = sanitizeAllowedOrigin(opts.allowedOrigin);
  const allowByokDefault = opts.allowByok === true;
  const includeSecretHeader = opts.includeSecretHeader !== false;

  const secretHelperBlock = includeSecretHeader
    ? `
async function timingSafeEqualText(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a || ""))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b || ""))),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}
`
    : '';

  const secretHeaderEntry = includeSecretHeader ? `\n      "x-proxy-secret",` : '';

  const secretCheckBlock = includeSecretHeader
    ? `
    // Layer 3: Optional shared secret header (constant-time digest compare).
    // Active only when PROXY_SECRET is configured via \`wrangler secret put PROXY_SECRET\`.
    if (env.PROXY_SECRET) {
      const provided = request.headers.get("x-proxy-secret") || "";
      if (!(await timingSafeEqualText(provided, env.PROXY_SECRET))) {
        logEvent(reqId, method, path, 401, startedAt, { reason: "secret_rejected" });
        return new Response("Unauthorized", { status: 401, headers: cors });
      }
    }
`
    : '';

  const modeNote = allowByokDefault
    ? `// Key mode: ALLOW_BYOK="true" default in wrangler.jsonc (dual override mode).
// A client-supplied key wins deterministically; otherwise falls back to ARENA_API_KEY.`
    : `// Key mode: ALLOW_BYOK="false" default (Worker secret only: ARENA_API_KEY).
// Client auth headers are omitted from Access-Control-Allow-Headers so misuse fails loudly.
// Flip ALLOW_BYOK="true" in wrangler.jsonc for dual override mode (client key wins, else ARENA_API_KEY).`;

  return `const DEFAULT_ALLOWED_ORIGIN = "${safeOrigin}";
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

${modeNote}

function parseAllowedOrigins(raw) {
  const source = typeof raw === "string" && raw.trim() ? raw : DEFAULT_ALLOWED_ORIGIN;
  const set = new Set();
  for (const part of source.split(",")) {
    const trimmed = part.trim().replace(/\\/+$/, "");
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
    const bearerMatch = /^bearer\\s+(.+)$/i.exec(auth);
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
${secretHelperBlock}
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

    const allowByok = String(env.ALLOW_BYOK || "${allowByokDefault ? 'true' : 'false'}").toLowerCase() === "true";
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGIN);
    const origin = (request.headers.get("Origin") || "").trim();

    // Layer 1: Strict Origin check BEFORE OPTIONS.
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
      "anthropic-dangerous-direct-browser-access",${secretHeaderEntry}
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
${secretCheckBlock}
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
};`;
}

export function buildArenaWranglerConfig(input?: ArenaWorkerOptions): string {
  const opts: ArenaWorkerOptions = input || {};
  const safeOrigin = sanitizeAllowedOrigin(opts.allowedOrigin);
  const allowByok = opts.allowByok === true;
  const includeSecretHeader = opts.includeSecretHeader !== false;

  const secretComment = includeSecretHeader
    ? `  // Optional Layer 3 speed bump (not real auth if bundled in frontend JS):
  //   npx wrangler secret put PROXY_SECRET`
    : `  // Optional shared secret disabled in generated Worker code.`;

  return `{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "eloqui-arena-proxy",
  "main": "src/index.js",
  "compatibility_date": "2026-01-15",
  "vars": {
    // Override per environment (single origin or comma-separated exact origins; never "*").
    "ALLOWED_ORIGIN": "${safeOrigin}",
    // "false": Worker secret only (ARENA_API_KEY); client auth headers omitted from CORS preflight.
    // "true": Dual override mode (client key wins when provided, else falls back to ARENA_API_KEY).
    "ALLOW_BYOK": "${allowByok ? 'true' : 'false'}",
    // Confirmed default per Arena docs; escape hatches: "x-api-key" or "both".
    "AUTH_STYLE": "bearer",
    // Header-phase-only timeout (cleared once headers arrive so SSE streams never truncate).
    "UPSTREAM_TIMEOUT_MS": "15000",
    // Maximum POST body size in bytes (1 MiB).
    "MAX_BODY_BYTES": "1048576"
  },
  "ratelimits": [
    {
      "name": "RATE_LIMITER",
      "namespace_id": "1001",
      "simple": {
        "limit": 60,
        "period": 60
      }
    }
  ]
  // Secrets (never commit values to git):
  //   npx wrangler secret put ARENA_API_KEY
${secretComment}
  //
  // Edge defense: also add a Cloudflare WAF Rate Limiting Rule on this
  // hostname so cost stays bounded even if a client-side secret leaks.
}`;
}
