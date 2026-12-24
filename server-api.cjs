const express = require('express');
const { AsyncLocalStorage } = require('node:async_hooks');
const { GoogleGenAI, HarmCategory, HarmBlockThreshold, Type, ThinkingLevel } = require('@google/genai');

const requestOriginStore = new AsyncLocalStorage();

function getVerifiedCallerOrigin(req) {
  const raw = String(req?.headers?.origin || '').trim();
  const host = String(req?.get?.('host') || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return parsed.origin;
      }
    } catch {}
  }
  if (host) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
    return `${isLocal ? 'http' : 'https'}://${host}`;
  }
  return undefined;
}

const apiRouter = express.Router();
apiRouter.use(express.json({ limit: '15mb' }));

// Cloud Run nginx intercepts 403, 502, 503, and 504 on upstream responses (`proxy_intercept_errors on`)
// and replaces their JSON error bodies with HTTP 200 HTML (/forbidden.html, /warmup.html).
// Remap those statuses on JSON API routes so structured error JSON always reaches the browser intact.
apiRouter.use((req, res, next) => {
  const originalStatus = res.status.bind(res);
  res.status = (code) => {
    const numeric = Number(code);
    if (numeric === 403) {
      res.setHeader('X-Upstream-Status', '403');
      return originalStatus(401);
    }
    if (numeric === 502 || numeric === 503 || numeric === 504) {
      res.setHeader('X-Upstream-Status', String(numeric));
      return originalStatus(500);
    }
    return originalStatus(code);
  };
  const callerOrigin = getVerifiedCallerOrigin(req);
  requestOriginStore.run({ callerOrigin }, () => next());
});

function getGenAIClient(customKey, apiVersion) {
  const apiKey = (customKey && customKey.trim()) || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set and no user key provided');
  }
  const opts = {
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  };
  if (apiVersion) {
    opts.apiVersion = apiVersion;
  }
  return new GoogleGenAI(opts);
}

let cachedTtsAi = null;
function getTtsGenAIClient(customKey) {
  const trimmed = customKey && customKey.trim();
  if (!trimmed) {
    if (!cachedTtsAi && process.env.GEMINI_API_KEY) {
      cachedTtsAi = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });
    }
    if (cachedTtsAi) return cachedTtsAi;
  }
  return getGenAIClient(customKey, 'v1beta');
}

function getSafetySettings(isUncensored = false) {
  if (isUncensored) {
    return [
      { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    ];
  }
  return [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ];
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const ACTIVE_GEMINI_TEXT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-decision-2'
]);

const PAID_GEMINI_MODELS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-3',
  'gemini-3-pro-image',
  'gemini-omni-1.2-flash',
  'lyria-4',
  'lyria-3.5',
  'lyria-3-clip-preview',
  'genie-4'
]);

function isGemini4Model(modelId) {
  return String(modelId || '').toLowerCase().startsWith('gemini-4-');
}

function isGemini3Or4TextModel(modelId) {
  const lower = String(modelId || '').toLowerCase();
  return (
    (lower.startsWith('gemini-3') || lower.startsWith('gemini-4')) &&
    !lower.includes('-tts') &&
    !lower.includes('-image') &&
    !lower.includes('transcribe') &&
    !lower.includes('embedding') &&
    !lower.includes('omni')
  );
}

function sanitizeGeminiConfig(modelId, rawConfig = {}) {
  const config = { ...rawConfig };
  if (isGemini4Model(modelId)) {
    delete config.temperature;
    delete config.topP;
    delete config.topK;
    delete config.candidateCount;
    if (config.thinkingConfig && 'thinkingBudget' in config.thinkingConfig) {
      const { thinkingBudget, ...restThinking } = config.thinkingConfig;
      config.thinkingConfig = restThinking;
    }
  }
  if (config.thinkingConfig && 'thinkingLevel' in config.thinkingConfig && !isGemini3Or4TextModel(modelId)) {
    const { thinkingLevel, ...restThinking } = config.thinkingConfig;
    if (Object.keys(restThinking).length > 0) {
      config.thinkingConfig = restThinking;
    } else {
      delete config.thinkingConfig;
    }
  }
  return config;
}

const PROHIBITED_LEGACY_GEMINI_REGEX = /^gemini-(1\.0|1\.5|2\.0|pro$|pro-vision)/;

function resolveGeminiModel(modelId) {
  const raw = (modelId || '').trim();
  const normalized = raw.toLowerCase();
  if (!normalized || PROHIBITED_LEGACY_GEMINI_REGEX.test(normalized)) {
    return DEFAULT_GEMINI_MODEL;
  }
  if (ACTIVE_GEMINI_TEXT_MODELS.has(normalized)) {
    return normalized;
  }
  if (
    normalized === 'gemini-3.8-flash-lite-tts' ||
    normalized === 'gemini-3.8-flash-tts' ||
    normalized === 'gemini-3.5-transcribe' ||
    normalized === 'gemini-3.5-transcribe-live' ||
    normalized === 'gemini-4-live' ||
    normalized === 'gemini-4-live-translate' ||
    normalized === 'gemini-embedding-2' ||
    normalized === 'gemini-decision-2' ||
    normalized === 'gemini-3.1-flash-lite-image' ||
    normalized === 'gemini-nano-banana-3' ||
    normalized === 'gemini-3-pro-image' ||
    normalized === 'gemini-omni-1.2-flash' ||
    normalized === 'lyria-4' ||
    normalized === 'lyria-3.5' ||
    normalized === 'lyria-3-clip-preview' ||
    normalized === 'genie-4'
  ) {
    return normalized;
  }
  // Allow any non-deprecated Gemini / Gemma / Lyria / Genie model ID explicitly requested by user
  if (
    normalized.startsWith('gemini-') ||
    normalized.startsWith('gemma-') ||
    normalized.startsWith('lyria-') ||
    normalized === 'genie-4'
  ) {
    return raw;
  }
  if (normalized.includes('4-neon')) return 'gemini-4-neon';
  if (normalized.includes('4-carbon')) return 'gemini-4-carbon';
  if (normalized.includes('4-argon')) return 'gemini-4-argon';
  if (normalized.includes('4-hydrogen') || normalized.includes('hydrogen')) return 'gemini-4-hydrogen';
  if (normalized.includes('helium')) return 'gemini-helium';
  if (normalized.includes('3.8-flash-tts') && !normalized.includes('lite')) return 'gemini-3.8-flash-tts';
  if (normalized.includes('3.8-flash-lite-tts') || normalized.includes('tts')) return 'gemini-3.8-flash-lite-tts';
  if (normalized.includes('3.5-transcribe-live')) return 'gemini-3.5-transcribe-live';
  if (normalized.includes('3.5-transcribe') || normalized.includes('transcribe')) return 'gemini-3.5-transcribe';
  if (normalized.includes('embedding')) return 'gemini-embedding-2';
  if (normalized.includes('decision-2')) return 'gemini-decision-2';
  if (normalized.includes('3.5-flash-lite')) return 'gemini-3.5-flash-lite';
  return DEFAULT_GEMINI_MODEL;
}

const NON_GEMINI_EXACT_SLUGS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'whisper-large-v3-turbo',
  'deepseek-r1-distill-llama-70b',
  'qwen-2.5-32b',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
  'arena-auto'
]);

function isBlockedIpOrHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // IPv4 literals
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  // IPv6 literals (loopback, unspecified, unique local, link-local, mapped IPv4)
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('::ffff:')
    ) {
      return true;
    }
  }
  return false;
}

function validateExternalHttpsBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw Object.assign(new Error('Endpoint URL is empty.'), { status: 400 });
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error('Invalid endpoint URL format.'), { status: 400 });
  }
  if (parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Only HTTPS external endpoint URLs are allowed.'), { status: 400 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Credentials embedded in endpoint URLs are not permitted.'), { status: 400 });
  }
  if (isBlockedIpOrHostname(parsed.hostname)) {
    throw Object.assign(new Error('Private, loopback, or internal endpoint addresses are blocked.'), { status: 400 });
  }
  return parsed.toString().replace(/\/+$/, '');
}

function parseRetryAfterSec(headerValue) {
  if (!headerValue) return undefined;
  const raw = String(headerValue).trim();
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.min(3600, Math.ceil(asNum));
  }
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    if (diffSec > 0) return Math.min(3600, diffSec);
  }
  return undefined;
}

function inferCreatorFromSlug(slug, ownedBy) {
  const combined = `${ownedBy || ''} ${slug || ''}`.toLowerCase();
  if (combined.includes('arena-auto') || combined.includes('arena-router')) return 'Arena Router';
  if (combined.includes('google') || combined.includes('gemini') || combined.includes('gemma')) return 'Google';
  if (combined.includes('anthropic') || combined.includes('claude')) return 'Anthropic';
  if (combined.includes('openai') || combined.includes('gpt-') || combined.includes('o1-') || combined.includes('o3-') || combined.includes('o4-') || combined.includes('whisper')) return 'OpenAI';
  if (combined.includes('meta') || combined.includes('llama') || combined.includes('muse-')) return 'Meta';
  if (combined.includes('mistral') || combined.includes('codestral') || combined.includes('pixtral')) return 'Mistral';
  if (combined.includes('deepseek')) return 'DeepSeek';
  if (combined.includes('qwen') || combined.includes('alibaba')) return 'Alibaba / Qwen';
  if (combined.includes('nvidia') || combined.includes('nemotron')) return 'NVIDIA';
  if (combined.includes('cohere') || combined.includes('command-')) return 'Cohere';
  if (combined.includes('x-ai') || combined.includes('xai') || combined.includes('grok')) return 'xAI';
  if (combined.includes('moonshot') || combined.includes('kimi')) return 'Moonshot';
  if (combined.includes('microsoft') || combined.includes('phi-')) return 'Microsoft';
  if (combined.includes('inkling') || combined.includes('cerebras')) return 'Cerebras';
  if (combined.includes('z-ai') || combined.includes('glm-')) return 'Zhipu AI';
  if (ownedBy && String(ownedBy).trim() && !/^(system|openai|custom)$/i.test(String(ownedBy).trim())) {
    const clean = String(ownedBy).trim();
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  const slashIdx = String(slug || '').indexOf('/');
  if (slashIdx > 0) {
    const prefix = String(slug).slice(0, slashIdx).trim();
    if (prefix) return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }
  return 'Other';
}

function isGeminiTarget(modelId, customModel) {
  if (customModel && customModel.endpointUrl && String(customModel.endpointUrl).trim()) {
    return false;
  }
  const effectiveId = (customModel && !customModel.endpointUrl && customModel.name) ? customModel.name : modelId;
  const lower = String(effectiveId || '').toLowerCase().trim();
  if (!lower) return true;
  if (
    lower.startsWith('pollinations-') ||
    lower.startsWith('arena:') ||
    lower.startsWith('openrouter:') ||
    lower.startsWith('openrouter/') ||
    lower.startsWith('groq:') ||
    lower.includes('groq') ||
    lower.startsWith('cerebras') ||
    lower.startsWith('github:') ||
    lower.startsWith('mistral-api:') ||
    lower.startsWith('cohere:') ||
    lower.startsWith('hf:') ||
    lower.startsWith('together:') ||
    lower.includes(':free') ||
    lower.includes('/') ||
    NON_GEMINI_EXACT_SLUGS.has(lower)
  ) {
    return false;
  }
  return (
    lower.startsWith('gemini') ||
    lower.startsWith('lyria-') ||
    lower === 'genie-4'
  );
}

function extractSearchSourcesMarkdown(response) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return '';
  const seen = new Set();
  const lines = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = (chunk?.web?.title || uri || '').trim();
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      lines.push(`- [${title}](${uri})`);
    }
  }
  return lines.length > 0 ? `\n\n### Sources\n${lines.join('\n')}` : '';
}

const GEMINI_FAILOVER_ORDER = [
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite'
];

function formatAiError(err) {
  if (!err) return 'AI request failed';
  let msg = typeof err === 'string' ? err : (err.message || 'AI request failed');
  for (let i = 0; i < 3; i++) {
    const trimmed = String(msg).trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed?.error?.message) {
          msg = parsed.error.message;
          continue;
        }
        if (parsed?.message) {
          msg = parsed.message;
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }
  return String(msg || 'AI request failed').trim();
}

function getHttpStatusFromError(err) {
  if (err?.status && Number.isInteger(err.status)) return err.status;
  if (err?.code && Number.isInteger(err.code)) return err.code;
  const msg = String(err?.message || '');
  const codeMatch = msg.match(/"code"\s*:\s*(\d{3})/) || msg.match(/HTTP\s+(\d{3})/i);
  return codeMatch ? Number(codeMatch[1]) : 0;
}

function isRetryableGeminiError(err) {
  const status = getHttpStatusFromError(err);
  if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
  const msg = formatAiError(err).toLowerCase();
  return (
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('unavailable') ||
    msg.includes('try again later') ||
    msg.includes('not found') ||
    msg.includes('timeout')
  );
}

function getGeminiCandidates(preferredModel = DEFAULT_GEMINI_MODEL, allowFailover = true) {
  if (!allowFailover || PAID_GEMINI_MODELS.has(preferredModel)) {
    return [preferredModel];
  }
  const seen = new Set();
  const list = [];
  for (const candidate of [preferredModel, ...GEMINI_FAILOVER_ORDER]) {
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      list.push(candidate);
    }
  }
  return list;
}

function stripHtmlTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchLiveWebSnippets(query) {
  const cleanQuery = String(query || '').trim().slice(0, 220);
  if (!cleanQuery) return [];

  const keywordQuery = cleanQuery
    .replace(/[?!.]+$/g, '')
    .replace(/^(what|who|where|when|why|how|tell me|explain|find|search for)\s+(is|are|was|were|did|does|do|the|about)?\s*/i, '')
    .trim() || cleanQuery;

  const results = [];
  const seenUrls = new Set();
  const addResult = (title, snippet, url) => {
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    results.push({
      title: String(title || url).trim(),
      snippet: String(snippet || '').trim(),
      url: String(url).trim()
    });
  };

  const wikiPromise = fetch(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&utf8=&format=json&srlimit=4&srsearch=${encodeURIComponent(keywordQuery)}`,
    {
      headers: { 'User-Agent': 'Eloqui-Assistant/1.0 (https://eloqui.studio)' },
      signal: AbortSignal.timeout(5000)
    }
  )
    .then(async (r) => {
      if (!r.ok) return;
      const data = await r.json();
      const hits = data?.query?.search;
      if (Array.isArray(hits)) {
        for (const h of hits.slice(0, 4)) {
          const title = String(h?.title || '').trim();
          const url = title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}` : '';
          addResult(title, stripHtmlTags(h?.snippet || ''), url);
        }
      }
    })
    .catch(() => {});

  const ddgPromise = fetch(
    `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
    {
      headers: { 'User-Agent': 'Eloqui-Assistant/1.0' },
      signal: AbortSignal.timeout(5000)
    }
  )
    .then(async (r) => {
      if (!r.ok) return;
      const data = await r.json();
      if (data?.AbstractText && data?.AbstractURL) {
        addResult(data.Heading || cleanQuery, data.AbstractText, data.AbstractURL);
      }
      if (Array.isArray(data?.RelatedTopics)) {
        for (const topic of data.RelatedTopics.slice(0, 3)) {
          if (topic?.FirstURL && topic?.Text) {
            addResult(topic.Text.split(' - ')[0] || 'Reference', topic.Text, topic.FirstURL);
          }
        }
      }
    })
    .catch(() => {});

  await Promise.all([wikiPromise, ddgPromise]);
  return results.slice(0, 5);
}

// Server-side Pollinations cooldown tracker (45s per-IP rate limit enforcement)
let pollinationsCooldownUntil = 0;

function getPollinationsCooldownRemainingSec() {
  const diff = pollinationsCooldownUntil - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

function normalizeBackendUsage(rawUsage, geminiUsageMetadata) {
  if (rawUsage && typeof rawUsage === 'object') {
    const prompt_tokens = Number(rawUsage.prompt_tokens ?? rawUsage.input_tokens ?? 0) || 0;
    const completion_tokens = Number(rawUsage.completion_tokens ?? rawUsage.output_tokens ?? 0) || 0;
    const reasoning_tokens = Number(rawUsage.reasoning_tokens ?? rawUsage.completion_tokens_details?.reasoning_tokens ?? 0) || 0;
    const total_tokens = Number(rawUsage.total_tokens ?? (prompt_tokens + completion_tokens)) || (prompt_tokens + completion_tokens);
    const out = { prompt_tokens, completion_tokens, reasoning_tokens, total_tokens };
    const cost = Number(rawUsage.cost ?? rawUsage.costUsd ?? rawUsage.cost_details?.upstream_inference_cost);
    if (Number.isFinite(cost) && cost >= 0) out.cost = cost;
    if (rawUsage.cost_details && typeof rawUsage.cost_details === 'object') {
      out.cost_details = rawUsage.cost_details;
    }
    return out;
  }
  if (geminiUsageMetadata && typeof geminiUsageMetadata === 'object') {
    const prompt_tokens = Number(geminiUsageMetadata.promptTokenCount ?? 0) || 0;
    const completion_tokens = Number(geminiUsageMetadata.candidatesTokenCount ?? 0) || 0;
    const reasoning_tokens = Number(geminiUsageMetadata.thoughtsTokenCount ?? 0) || 0;
    const total_tokens = Number(geminiUsageMetadata.totalTokenCount ?? (prompt_tokens + completion_tokens + reasoning_tokens)) || 0;
    return { prompt_tokens, completion_tokens, reasoning_tokens, total_tokens };
  }
  return undefined;
}

// Failover across verified active Gemini models when a specific candidate hits 404/429/503
async function generateContentWithFailover(client, options, preferredModel = DEFAULT_GEMINI_MODEL, allowFailover = true, timeoutMs = 14000) {
  const models = getGeminiCandidates(preferredModel, allowFailover);
  const attemptsPerModel = models.length === 1 ? 2 : 1;
  let lastErr = null;
  for (const model of models) {
    const baseConfig = options?.config ? sanitizeGeminiConfig(model, options.config) : {};
    for (let attempt = 0; attempt < attemptsPerModel; attempt++) {
      const controller = new AbortController();
      let timerId;
      try {
        const callPromise = client.models.generateContent({
          ...options,
          model,
          config: { ...baseConfig, abortSignal: controller.signal }
        });
        const timeoutPromise = new Promise((_, reject) => {
          timerId = setTimeout(() => {
            controller.abort();
            const tErr = new Error(`${model} timed out after ${Math.round(timeoutMs / 1000)}s`);
            tErr.status = 504;
            reject(tErr);
          }, timeoutMs);
        });
        const result = await Promise.race([callPromise, timeoutPromise]);
        clearTimeout(timerId);
        if (result && typeof result === 'object') {
          result.modelUsed = model;
        }
        return result;
      } catch (err) {
        clearTimeout(timerId);
        lastErr = err;
        const status = getHttpStatusFromError(err);
        if (attempt + 1 < attemptsPerModel && [500, 502, 503, 504].includes(status)) {
          await new Promise(r => setTimeout(r, 450));
          continue;
        }
        if (!isRetryableGeminiError(err) || models.length === 1) {
          throw err;
        }
        console.warn(`Model ${model} failed (${status || formatAiError(err)}), trying next candidate...`);
        break;
      }
    }
  }
  throw lastErr;
}

async function callOpenAiCompatibleChat({
  providerLabel,
  endpointUrl,
  apiKey,
  modelName,
  prompt,
  systemInstruction = '',
  temperature = 0.7,
  maxTokens = 2048,
  extraHeaders = {},
  timeoutMs = 15000,
  messagesOverride = null
}) {
  const messages = Array.isArray(messagesOverride) ? messagesOverride : [];
  if (messages.length === 0) {
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: prompt });
  }

  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders
  };
  const isCustomArenaWorker =
    String(endpointUrl || '').toLowerCase().includes('.workers.dev') ||
    (providerLabel === 'Arena AI' && !/^https:\/\/api\.arena\.ai(\/|$)/i.test(String(endpointUrl || '')));
  if (isCustomArenaWorker && !headers['Origin'] && !headers['origin']) {
    const callerOrigin = requestOriginStore.getStore()?.callerOrigin;
    if (callerOrigin) headers['Origin'] = callerOrigin;
  }
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const doFetch = async (includeTemp, tokenLimit) => {
    const bodyObj = {
      model: modelName,
      messages,
      max_tokens: tokenLimit
    };
    if (includeTemp && temperature !== undefined && temperature !== null) {
      bodyObj.temperature = temperature;
    }
    return await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal: AbortSignal.timeout(timeoutMs)
    });
  };

  let includeTemp = true;
  let resp = await doFetch(includeTemp, maxTokens);
  if (resp.status === 400) {
    const cloneText = await resp.clone().text().catch(() => '');
    if (/temperature/i.test(cloneText)) {
      includeTemp = false;
      resp = await doFetch(false, maxTokens);
    }
  }

  const parseOkResponse = async (r) => {
    const rawBody = await r.text();
    const trimmed = String(rawBody || '').trim();
    const contentType = (r.headers.get('content-type') || '').toLowerCase();
    if (!trimmed) {
      return { empty: true };
    }
    if (contentType.includes('text/html') || /^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
      throw new Error(`${providerLabel} returned an HTML page instead of JSON (HTTP ${r.status}).`);
    }
    let data;
    try {
      data = JSON.parse(trimmed);
    } catch {
      data = parseJsonPayloadLoose(trimmed);
    }
    if (!data || typeof data !== 'object') {
      throw new Error(`${providerLabel} returned non-JSON content (HTTP ${r.status}).`);
    }
    const choice = data.choices?.[0];
    const rawContent = choice?.message?.content ?? choice?.text ?? data.output_text ?? data.response ?? data.text ?? '';
    const text = Array.isArray(rawContent)
      ? rawContent.map(p => (typeof p === 'string' ? p : p?.text || p?.content || '')).join('')
      : String(rawContent || '');
    return {
      empty: !text.trim(),
      finishReason: choice?.finish_reason,
      text,
      data,
      routingMode: r.headers.get('x-arena-routing-mode') || undefined
    };
  };

  if (resp.ok) {
    let parsed = await parseOkResponse(resp);
    if (parsed.empty && parsed.finishReason === 'length' && maxTokens < 8192) {
      const retryResp = await doFetch(includeTemp, 8192);
      if (retryResp.ok) {
        parsed = await parseOkResponse(retryResp);
      }
    }
    if (!parsed.empty) {
      const rawModelReported = parsed.data?.model ? String(parsed.data.model) : undefined;
      return {
        text: parsed.text,
        providerUsed: providerLabel,
        modelUsed: rawModelReported || modelName,
        rawModelReported,
        routingMode: parsed.routingMode,
        usage: normalizeBackendUsage(parsed.data?.usage, null)
      };
    }
    throw new Error(`${providerLabel} (${modelName}) returned an empty response.`);
  }

  let errMsg = `HTTP ${resp.status}`;
  try {
    const rawBody = await resp.text();
    try {
      const parsed = JSON.parse(rawBody);
      errMsg = parsed?.error?.message || parsed?.message || parsed?.detail || errMsg;
    } catch {
      if (rawBody) errMsg = rawBody.slice(0, 220);
    }
  } catch {}
  const retryAfterSec = resp.status === 429 ? parseRetryAfterSec(resp.headers.get('retry-after')) : undefined;
  const suffix = retryAfterSec ? ` (retry after ${retryAfterSec}s)` : '';
  const err = new Error(`${providerLabel} error (HTTP ${resp.status}): ${errMsg}${suffix}`);
  err.status = resp.status;
  if (retryAfterSec) err.retryAfterSec = retryAfterSec;
  throw err;
}

// Unified Multi-Provider Execution Engine
async function executeUnifiedModelPrompt({
  modelId = DEFAULT_GEMINI_MODEL,
  prompt,
  systemInstruction = '',
  temperature = 0.7,
  maxTokens = 2048,
  isUncensored = false,
  customKey = '',
  customBaseUrl = '',
  customModel = null,
  tools = undefined,
  allowPollinationsFallback = false,
  allowGeminiFailover = false,
  messagesOverride = null,
  thinkingLevel = undefined
}) {
  const effectiveModelId = (customModel && !customModel.endpointUrl && customModel.name)
    ? String(customModel.name).trim()
    : String(modelId || 'pollinations-openai-fast').trim();
  const effectiveKey = (customModel && customModel.apiKey) ? customModel.apiKey : customKey;
  const normalizedId = effectiveModelId.toLowerCase();

  // 1. Custom / Local Endpoint (Ollama, LM Studio, vLLM, private HTTP)
  if (customModel && customModel.endpointUrl && String(customModel.endpointUrl).trim()) {
    try {
      let endpoint = customModel.endpointUrl.trim();
      if (customModel.providerType === 'ollama') {
        if (!endpoint.includes('/v1') && !endpoint.includes('/api')) {
          endpoint = endpoint.replace(/\/+$/, '') + '/v1/chat/completions';
        }
      } else if (!endpoint.endsWith('/chat/completions') && !endpoint.includes('/api/')) {
        endpoint = endpoint.replace(/\/+$/, '') + '/chat/completions';
      }

      return await callOpenAiCompatibleChat({
        providerLabel: 'Custom Node',
        endpointUrl: endpoint,
        apiKey: effectiveKey || '',
        modelName: customModel.name || 'default',
        prompt,
        systemInstruction: customModel.systemPrompt || systemInstruction,
        temperature: customModel.temperature ?? temperature,
        maxTokens,
        timeoutMs: 12000,
        messagesOverride
      });
    } catch (e) {
      if (e.message.includes('fetch failed') && customModel.endpointUrl.includes('localhost')) {
        const localErr = new Error(`Cannot reach localhost from the cloud server (${customModel.endpointUrl}). Expose Ollama/LM Studio with ngrok or Cloudflare Tunnel, or run Eloqui locally.`);
        localErr.status = 502;
        throw localErr;
      }
      throw e;
    }
  }

  // 2. Pollinations Instant Free Public Inference (Zero Key, 45s per-IP Cooldown + Gemini Fallback)
  if (normalizedId.startsWith('pollinations-')) {
    let pollinationsModel = 'openai-fast';
    if (normalizedId.includes('deepseek')) pollinationsModel = 'deepseek';
    else if (normalizedId.includes('phi')) pollinationsModel = 'phi';
    else if (normalizedId.includes('searchgpt')) pollinationsModel = 'searchgpt';
    else if (normalizedId.includes('mistral')) pollinationsModel = 'mistral';
    else if (normalizedId.includes('qwen')) pollinationsModel = 'qwen';
    else if (normalizedId.includes('llama')) pollinationsModel = 'llama';

    const cooldownSec = getPollinationsCooldownRemainingSec();
    const runGeminiFallback = async (reasonMsg) => {
      const client = getGenAIClient();
      const fallbackModel = DEFAULT_GEMINI_MODEL;
      const fallbackConfig = sanitizeGeminiConfig(fallbackModel, {
        safetySettings: getSafetySettings(isUncensored),
        ...(systemInstruction ? { systemInstruction } : {})
      });
      const response = await generateContentWithFailover(
        client,
        { contents: prompt, config: fallbackConfig },
        fallbackModel,
        true
      );
      return {
        text: (response.text || '') + extractSearchSourcesMarkdown(response),
        providerUsed: 'Pollinations -> Gemini 4 Hydrogen (Cooldown Fallback)',
        modelUsed: fallbackModel,
        fallbackUsed: true,
        fallbackModelId: fallbackModel,
        fallbackReason: reasonMsg,
        cooldownRemainingSec: getPollinationsCooldownRemainingSec() || 45,
        usage: normalizeBackendUsage(null, response?.usageMetadata)
      };
    };

    if (cooldownSec > 0) {
      const reason = `Pollinations 45s per-IP free rate limit active (${cooldownSec}s remaining)`;
      if (allowPollinationsFallback) {
        return await runGeminiFallback(reason);
      }
      const err = new Error(reason);
      err.status = 402;
      err.cooldownRemainingSec = cooldownSec;
      throw err;
    }

    try {
      const result = await callOpenAiCompatibleChat({
        providerLabel: 'Pollinations AI',
        endpointUrl: 'https://text.pollinations.ai/openai/chat/completions',
        apiKey: '',
        modelName: pollinationsModel,
        prompt,
        systemInstruction,
        temperature,
        maxTokens,
        timeoutMs: 11000,
        messagesOverride
      });
      return result;
    } catch (e) {
      const status = getHttpStatusFromError(e);
      const lowerMsg = String(e.message || '').toLowerCase();
      if (status === 402 || status === 429 || lowerMsg.includes('free_limit') || lowerMsg.includes('45 seconds')) {
        pollinationsCooldownUntil = Date.now() + 45000;
        const reason = 'Pollinations returned HTTP 402 FREE_LIMIT (1 request every 45s per IP)';
        if (allowPollinationsFallback) {
          return await runGeminiFallback(reason);
        }
        const limitErr = new Error(reason);
        limitErr.status = 402;
        limitErr.cooldownRemainingSec = 45;
        throw limitErr;
      }
      throw e;
    }
  }

  // 3. Groq Cloud Free Tier
  const groqKnownModels = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'qwen/qwen3-32b',
    'moonshotai/kimi-k2-instruct',
    'deepseek-r1-distill-llama-70b',
    'qwen-2.5-32b',
    'mixtral-8x7b-32768',
    'gemma2-9b-it'
  ];
  if (normalizedId.startsWith('groq:') || normalizedId.includes('groq') || groqKnownModels.includes(normalizedId)) {
    const groqKey = (effectiveKey && effectiveKey.trim()) || process.env.GROQ_API_KEY;
    if (!groqKey) {
      const err = new Error('Groq API key not configured. Add a free key (console.groq.com/keys) in Key Vault.');
      err.status = 401;
      throw err;
    }
    const groqModel = effectiveModelId.toLowerCase().startsWith('groq:') ? effectiveModelId.slice(5) : effectiveModelId;
    return await callOpenAiCompatibleChat({
      providerLabel: 'Groq Cloud',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      modelName: groqModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 14000,
      messagesOverride
    });
  }

  // 4. Arena AI Paid BYOK API (arena:*) — NO silent fallback per official Arena API behavior
  if (normalizedId.startsWith('arena:')) {
    const arenaModel = effectiveModelId.slice(6).trim() || 'arena-auto';
    const rawBase = (customBaseUrl && String(customBaseUrl).trim()) || 'https://api.arena.ai/v1';
    const safeBase = validateExternalHttpsBaseUrl(rawBase);
    const isCustomArenaProxy = !/^https:\/\/api\.arena\.ai(\/|$)/i.test(safeBase);
    const arenaKey = (effectiveKey && effectiveKey.trim()) || process.env.ARENA_API_KEY || '';
    if (!arenaKey && !isCustomArenaProxy) {
      const err = new Error('Arena AI API key not configured. Add your paid Arena API key in Key Vault.');
      err.status = 401;
      throw err;
    }
    const chatUrl = safeBase.endsWith('/chat/completions')
      ? safeBase
      : (safeBase.endsWith('/v1') ? `${safeBase}/chat/completions` : `${safeBase}/v1/chat/completions`);
    return await callOpenAiCompatibleChat({
      providerLabel: 'Arena AI',
      endpointUrl: chatUrl,
      apiKey: arenaKey,
      modelName: arenaModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 35000,
      messagesOverride
    });
  }

  // 4b. Retired GitHub Models inference endpoint (GitHub backup/gists remain unaffected)
  if (normalizedId.startsWith('github:')) {
    const err = new Error('GitHub Models has been retired and is no longer supported. Switch to Gemini 4 Hydrogen, OpenRouter, Groq, or Arena AI in the Model Hub.');
    err.status = 410;
    throw err;
  }

  // 5. Mistral La Plateforme Free Tier (mistral-api:*)
  if (normalizedId.startsWith('mistral-api:')) {
    const mistralKey = (effectiveKey && effectiveKey.trim()) || process.env.MISTRAL_API_KEY;
    if (!mistralKey) {
      const err = new Error('Mistral API key not configured. Create a free Experiment tier key at console.mistral.ai in Free Key Vault.');
      err.status = 401;
      throw err;
    }
    const mistralModel = effectiveModelId.slice(12);
    return await callOpenAiCompatibleChat({
      providerLabel: 'Mistral La Plateforme',
      endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: mistralKey,
      modelName: mistralModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 15000,
      messagesOverride
    });
  }

  // 6. Cohere Trial API (cohere:*)
  if (normalizedId.startsWith('cohere:')) {
    const cohereKey = (effectiveKey && effectiveKey.trim()) || process.env.COHERE_API_KEY;
    if (!cohereKey) {
      const err = new Error('Cohere Trial API key not configured. Add a free trial key (dashboard.cohere.com) in Free Key Vault.');
      err.status = 401;
      throw err;
    }
    const cohereModel = effectiveModelId.slice(7);
    return await callOpenAiCompatibleChat({
      providerLabel: 'Cohere Trial',
      endpointUrl: 'https://api.cohere.ai/compatibility/v1/chat/completions',
      apiKey: cohereKey,
      modelName: cohereModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 16000,
      messagesOverride
    });
  }

  // 7. Hugging Face Inference Router (hf:*)
  if (normalizedId.startsWith('hf:')) {
    const hfKey = (effectiveKey && effectiveKey.trim()) || process.env.HF_TOKEN;
    if (!hfKey) {
      const err = new Error('Hugging Face token (HF_TOKEN) not configured. Add a token with Inference Providers credit at huggingface.co/settings/tokens.');
      err.status = 401;
      throw err;
    }
    const hfModel = effectiveModelId.slice(3);
    return await callOpenAiCompatibleChat({
      providerLabel: 'Hugging Face Router',
      endpointUrl: 'https://router.huggingface.co/v1/chat/completions',
      apiKey: hfKey,
      modelName: hfModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 18000,
      messagesOverride
    });
  }

  // 8. Together AI (together:*)
  if (normalizedId.startsWith('together:')) {
    const togetherKey = (effectiveKey && effectiveKey.trim()) || process.env.TOGETHER_API_KEY;
    if (!togetherKey) {
      const err = new Error('Together AI key not configured. Add your API key (api.together.ai) in Free Key Vault.');
      err.status = 401;
      throw err;
    }
    const togetherModel = effectiveModelId.slice(9);
    return await callOpenAiCompatibleChat({
      providerLabel: 'Together AI',
      endpointUrl: 'https://api.together.xyz/v1/chat/completions',
      apiKey: togetherKey,
      modelName: togetherModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 16000,
      messagesOverride
    });
  }

  // 9. Cerebras Wafer-Scale Cloud
  if (normalizedId.startsWith('cerebras')) {
    const cerebrasKey = (effectiveKey && effectiveKey.trim()) || process.env.CEREBRAS_API_KEY;
    if (!cerebrasKey) {
      const err = new Error('Cerebras API key not configured. Add a key (cloud.cerebras.ai) in Free Key Vault.');
      err.status = 401;
      throw err;
    }
    let cModel = 'gpt-oss-120b';
    if (normalizedId.startsWith('cerebras:')) cModel = effectiveModelId.slice(9);
    else if (normalizedId.includes('gpt-oss-120b')) cModel = 'gpt-oss-120b';
    else if (normalizedId.includes('qwen-3.8-27b') || normalizedId.includes('qwen')) cModel = 'qwen-3.8-27b';
    else if (normalizedId.includes('inkling')) cModel = 'inkling-2-small';
    else if (normalizedId.includes('70b')) cModel = 'llama-3.3-70b';

    return await callOpenAiCompatibleChat({
      providerLabel: 'Cerebras Cloud',
      endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: cerebrasKey,
      modelName: cModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      timeoutMs: 14000,
      messagesOverride
    });
  }

  // 10. OpenRouter (openrouter:*, :free, or any org/model slug)
  if (
    normalizedId.startsWith('openrouter/') ||
    normalizedId.startsWith('openrouter:') ||
    normalizedId.includes(':free') ||
    normalizedId.includes('/')
  ) {
    const orKey = (effectiveKey && effectiveKey.trim()) || process.env.OPENROUTER_API_KEY;
    if (!orKey) {
      const err = new Error('OpenRouter API key not configured. Add a free or paid key (openrouter.ai/keys) in Free Key Vault.');
      err.status = 401;
      throw err;
    }
    const orModel = effectiveModelId.toLowerCase().startsWith('openrouter:') ? effectiveModelId.slice(11) : effectiveModelId;
    return await callOpenAiCompatibleChat({
      providerLabel: 'OpenRouter',
      endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: orKey,
      modelName: orModel,
      prompt,
      systemInstruction,
      temperature,
      maxTokens,
      extraHeaders: {
        'HTTP-Referer': 'https://eloqui.studio',
        'X-Title': 'Eloqui AI Studio'
      },
      timeoutMs: 18000,
      messagesOverride
    });
  }

  // 11. Google AI Studio (Active Gemini Models)
  const client = getGenAIClient(effectiveKey);
  const geminiModel = resolveGeminiModel(effectiveModelId);
  const contents = messagesOverride
    ? messagesOverride.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '') }] }))
    : prompt;
  const rawConfig = {
    temperature,
    safetySettings: getSafetySettings(isUncensored)
  };
  if (thinkingLevel) {
    rawConfig.thinkingConfig = { thinkingLevel };
  }
  if (systemInstruction) {
    rawConfig.systemInstruction = systemInstruction;
  }
  if (Array.isArray(tools) && tools.length > 0) {
    rawConfig.tools = tools;
  }
  const config = sanitizeGeminiConfig(geminiModel, rawConfig);

  const response = await generateContentWithFailover(
    client,
    { contents, config },
    geminiModel,
    allowGeminiFailover
  );
  const text = (response.text || '') + extractSearchSourcesMarkdown(response);
  return {
    text,
    providerUsed: 'Google AI Studio',
    modelUsed: response.modelUsed || geminiModel,
    usage: normalizeBackendUsage(null, response?.usageMetadata),
    rawResponse: response
  };
}

const DOCUMENT_TYPE_DESCRIPTIONS = {
  novel_sfw: {
    name: 'Novel / Fiction (SFW)',
    prompt: "Literary Fiction / Novel (General/SFW). Focus on natural narrative flow, subtext, character interiority, sensory balance, dialogue rhythm, and evocative storytelling. Keep the prose human and expressive."
  },
  novel_nsfw: {
    name: 'Novel / Romance / Erotica (NSFW)',
    prompt: "Mature Romance / Erotica / Dark Fiction (NSFW). Artistic creative latitude without prudish hedging. Focus on visceral sensory intimacy, physical sensations, raw emotional tension, evocative somatic language, and uninhibited passion."
  },
  fantasy_scifi: {
    name: 'Fantasy & Sci-Fi',
    prompt: "Speculative Fiction (Fantasy & Sci-Fi). Enhance imaginative worldbuilding terminology, speculative atmosphere, grandeur or grounded futuristic/magical realism."
  },
  thriller_mystery: {
    name: 'Thriller & Mystery Noir',
    prompt: "Thriller / Noir / Mystery. Terse, suspenseful cadence, atmospheric shadows, high stakes, tension, and sharp pacing."
  },
  horror_gothic: {
    name: 'Horror & Gothic',
    prompt: "Horror / Gothic / Psychological. Uncanny imagery, dread-inducing sensory prose, eerie psychological nuance, macabre atmosphere."
  },
  ya_contemporary: {
    name: 'YA & Contemporary Fiction',
    prompt: "YA / Contemporary Fiction. Voice-forward, modern authentic dialogue, high emotional resonance, dynamic relatable pacing."
  },
  historical_fiction: {
    name: 'Historical Fiction',
    prompt: "Historical Fiction. Period-appropriate idiom and vocabulary, decorum, tactile historical atmosphere without feeling stiff or archaic."
  },
  poetry_lyrical: {
    name: 'Poetry & Lyrical Prose',
    prompt: "Poetry & Lyrical Prose. Musicality, meter, cadence, vivid figurative symbolism, and emotional resonance."
  },
  fanfiction_ao3: {
    name: 'Fanfiction / AO3 Works',
    prompt: "Fanfiction / AO3 Works. Natural character voice fidelity, heightened emotional beats (angst, hurt/comfort, fluff, slow burn), visceral tropes, and authentic fandom prose dynamics."
  },
  academic_research: {
    name: 'Academic Research Paper',
    prompt: "Academic Research Paper / Journal Article. Scholarly rigor, objective framing, empirical hedging ('the data indicates', 'findings suggest'), third-person formal cadence, elimination of colloquialisms."
  },
  thesis_dissertation: {
    name: 'Dissertation & Thesis',
    prompt: "Dissertation / Thesis. High-density theoretical grounding, epistemological precision, formal methodological synthesis."
  },
  literature_review: {
    name: 'Academic Literature Review',
    prompt: "Academic Literature Review. Dialectical comparison, synthesizing source arguments, critical contrasting vocabulary ('conversely', 'dovetails with')."
  },
  scientific_stem: {
    name: 'STEM & Technical Report',
    prompt: "STEM & Scientific Technical Report. Unambiguous clarity, empirical precision, passive/active scientific efficiency, concise causal reasoning."
  },
  humanities_philosophy: {
    name: 'Philosophy & Humanities Essay',
    prompt: "Philosophy & Humanities Essay. Conceptual nuance, discursive depth, analytical precision, dialectical rigor."
  },
  legal_contract: {
    name: 'Legal Contract & Commercial Agreement',
    prompt: "Legal Contract / Commercial Agreement. Operative legal drafting ('shall', 'herein', 'notwithstanding', 'covenants', 'indemnifies'), strict unambiguous syntax, clear rights/obligations."
  },
  legal_brief: {
    name: 'Legal Brief & Court Motion',
    prompt: "Legal Brief / Court Motion. Persuasive legal argumentation, precedent-based rhetoric, formal statutory tone, authoritative judicial advocacy."
  },
  compliance_policy: {
    name: 'Privacy Policy & Terms of Service',
    prompt: "Regulatory Policy / Terms of Service. Clear consumer rights, corporate transparency, statutory compliance, standard liability disclaimers."
  },
  business_memo: {
    name: 'Executive Brief & Business Memo',
    prompt: "Executive Brief & Business Memo. High-impact C-suite communication, action-oriented, direct ROI and strategic focus, zero corporate fluff."
  },
  technical_docs: {
    name: 'Technical Specs & Documentation',
    prompt: "Technical Documentation & Specifications. Clear step-by-step imperative clarity, concise developer instructions, zero ambiguity."
  },
  journalism_news: {
    name: 'Journalism & Reportage',
    prompt: "Journalism & Reportage. Objective inverted pyramid, neutral journalistic stance, crisp and engaging reportorial tone."
  },
  memoir_essay: {
    name: 'Personal Essay & Memoir',
    prompt: "Personal Essay & Memoir. Authentic first-person vulnerability, reflective introspection, evocative personal voice."
  }
};

const PARAPHRASE_STYLE_GUIDES = {
  natural: "Natural & Fluent: Smooth, native, effortless flow. Eliminate awkward phrasing and stiff sentence structure.",
  closer: "Closer to Original: Preserve the original syntactic structure and sentence pattern as closely as possible; only polish words and cadence.",
  vivid: "More Descriptive & Sensory: Deepen sensory details (visuals, sounds, textures, scents) and immersive imagery.",
  concise: "More Concise & Punchy: Cut unnecessary words, eliminate bloat, deliver maximum impact with fewer words.",
  dramatic: "More Dramatic & Emotional: Raise the stakes, amplify tension, visceral urgency, and emotional impact.",
  formal: "More Formal & Rigorous: Elevate vocabulary, adopt sophisticated and scholarly or professional register.",
  simplified: "Plain Language & Simplified: Demystify complex phrasing, make it instantly clear, plain and readable.",
  active: "Active Voice & Dynamic: Replace passive constructions with vigorous, dynamic active verbs.",
  lyrical: "Lyrical & Figurative: Incorporate poetic rhythm, metaphor, and cadence.",
  dialogue: "Conversational & Dialogue: Realistic spoken rhythm, authentic vernacular, character pause."
};

function localParaphraseFallback(text, selectionType, documentType, style) {
  const clean = text.trim();
  const words = clean.split(/\s+/);
  const isWord = selectionType === 'word' || words.length === 1;

  if (isWord) {
    const w = clean.toLowerCase();
    const wordDictionary = {
      said: [
        { text: 'murmured', label: 'Intimate & Soft', tone: 'Subtle, gentle', explanation: 'Conveys quiet intimacy and emotional restraint.', fitScore: 96 },
        { text: 'stated', label: 'Formal & Measured', tone: 'Objective, authoritative', explanation: 'Adds professional or legal gravity to the attribution.', fitScore: 94 },
        { text: 'whispered', label: 'Tense & Quiet', tone: 'Atmospheric, secretive', explanation: 'Heightens tension and secrecy.', fitScore: 95 },
        { text: 'declared', label: 'Resolute & Bold', tone: 'Definitive, decisive', explanation: 'Emphasizes certainty and public conviction.', fitScore: 92 }
      ],
      walked: [
        { text: 'strode', label: 'Confident & Paced', tone: 'Purposeful, decisive', explanation: 'Replaces generic movement with deliberate forward momentum.', fitScore: 95 },
        { text: 'wandered', label: 'Reflective & Lyrical', tone: 'Casual, drifting', explanation: 'Suggests contemplative, unhurried pacing.', fitScore: 93 },
        { text: 'stepped', label: 'Direct & Measured', tone: 'Crisp, immediate', explanation: 'Gives concrete, physical specificity to the motion.', fitScore: 96 },
        { text: 'paced', label: 'Tense & Urgent', tone: 'Restless, anxious', explanation: 'Reveals internal restlessness or anticipation.', fitScore: 91 }
      ],
      looked: [
        { text: 'gazed', label: 'Poetic & Lingering', tone: 'Tender, contemplative', explanation: 'Suggests an extended, emotionally invested visual focus.', fitScore: 96 },
        { text: 'glanced', label: 'Terse & Quick', tone: 'Brevity, cautious', explanation: 'A swift, watchful look suitable for tension.', fitScore: 95 },
        { text: 'examined', label: 'Analytical & Rigorous', tone: 'Objective, clinical', explanation: 'Shifts perspective to methodical observation.', fitScore: 93 },
        { text: 'peered', label: 'Atmospheric & Uncertain', tone: 'Curious, cautious', explanation: 'Creates a sense of searching through shadow or doubt.', fitScore: 92 }
      ],
      important: [
        { text: 'crucial', label: 'Direct & Urgent', tone: 'Decisive, vital', explanation: 'Sharpens urgency and indispensability.', fitScore: 96 },
        { text: 'paramount', label: 'Elevated & Formal', tone: 'Authoritative, supreme', explanation: 'Bestows superior hierarchy or statutory importance.', fitScore: 95 },
        { text: 'vital', label: 'Somatic & Living', tone: 'Vigorous, essential', explanation: 'Infuses organic necessity and high stakes.', fitScore: 94 },
        { text: 'pivotal', label: 'Narrative & Structural', tone: 'Transformative', explanation: 'Highlights turning-point significance.', fitScore: 93 }
      ]
    };

    if (wordDictionary[w]) {
      return wordDictionary[w];
    }

    return [
      { text: `${clean}`, label: 'Natural Flow', tone: 'Contextual clarity', explanation: 'Preserves the core sense while harmonizing with surrounding sentence cadence.', fitScore: 94 },
      { text: `${clean}`, label: 'Elevated Tone', tone: 'Formal & precise', explanation: 'Polished expression aligned with the chosen document register.', fitScore: 92 },
      { text: `${clean}`, label: 'Sensory Texture', tone: 'Evocative & vivid', explanation: 'Enhances descriptive immediacy in context.', fitScore: 91 }
    ];
  }

  // Sentence / Paragraph Fallbacks
  const docConfig = DOCUMENT_TYPE_DESCRIPTIONS[documentType] || DOCUMENT_TYPE_DESCRIPTIONS.novel_sfw;
  const isLegal = documentType && documentType.startsWith('legal');
  const isAcademic = documentType && documentType.startsWith('academic');
  const isNSFW = documentType === 'novel_nsfw';

  if (isLegal) {
    return [
      {
        text: `Pursuant to the terms herein, the provisions shall govern and supersede prior understandings concerning: ${clean}`,
        label: 'Operative Covenant',
        tone: 'Rigorous, standard contract',
        explanation: 'Frames the statement as an explicit contractual covenant with operative legal drafting.',
        fitScore: 97
      },
      {
        text: `Except as otherwise expressly set forth herein, neither party shall assume liability with respect to: ${clean}`,
        label: 'Express Disclaimer',
        tone: 'Authoritative, protective',
        explanation: 'Utilizes standard statutory limitation clauses to eliminate ambiguities.',
        fitScore: 95
      },
      {
        text: `Subject to applicable statutory requirements, the aforementioned stipulation applies directly: ${clean}`,
        label: 'Statutory Alignment',
        tone: 'Measured, compliant',
        explanation: 'Conditions the clause upon statutory compliance while preserving binding enforceability.',
        fitScore: 94
      }
    ];
  }

  if (isAcademic) {
    return [
      {
        text: `These observations suggest that ${clean.replace(/^[A-Z]/, c => c.toLowerCase())}, establishing an empirical foundation for subsequent inquiry.`,
        label: 'Empirical Hedging',
        tone: 'Scholarly, objective',
        explanation: 'Applies standard scholarly hedging and elevates academic register without overclaiming.',
        fitScore: 96
      },
      {
        text: `In accordance with prevailing analytical frameworks, ${clean.replace(/^[A-Z]/, c => c.toLowerCase())}.`,
        label: 'Theoretical Synthesis',
        tone: 'Methodological, rigorous',
        explanation: 'Situate the statement within broader scholarly discourse and theoretical consistency.',
        fitScore: 95
      },
      {
        text: `Notably, empirical examination indicates that ${clean.replace(/^[A-Z]/, c => c.toLowerCase())}.`,
        label: 'Analytical Precision',
        tone: 'Evidence-based, formal',
        explanation: 'Draws focus to observable data patterns while maintaining academic detachment.',
        fitScore: 93
      }
    ];
  }

  if (isNSFW) {
    return [
      {
        text: `${clean} — every breath trembling between them with electric, undeniable heat.`,
        label: 'Sensory & Visceral',
        tone: 'Intimate, intense, somatic',
        explanation: 'Heightens tactile sensation, breath, and raw physical presence between the characters.',
        fitScore: 97
      },
      {
        text: `The sudden friction broke through the silence as ${clean.replace(/^[A-Z]/, c => c.toLowerCase())}, leaving no room for hesitation.`,
        label: 'Uninhibited Tension',
        tone: 'Passionate, urgent',
        explanation: 'Draws out visceral tension and somatic reaction without moralizing or prudish hedging.',
        fitScore: 95
      },
      {
        text: `Heat flared along her skin; ${clean.replace(/^[A-Z]/, c => c.toLowerCase())}, raw and intoxicating in the quiet room.`,
        label: 'Evocative Atmosphere',
        tone: 'Atmospheric, erotic',
        explanation: 'Immerses the scene in tactile warmth, intimacy, and unfiltered romantic depth.',
        fitScore: 96
      }
    ];
  }

  // General Fiction / Storytelling Fallback
  return [
    {
      text: `${clean}`,
      label: 'Natural & Flowing',
      tone: 'Balanced, organic',
      explanation: 'Refines the rhythm and breath of the phrasing while honoring the original intention.',
      fitScore: 96
    },
    {
      text: `${clean} The atmosphere settled into place, lending each detail quiet weight.`,
      label: 'Atmospheric Depth',
      tone: 'Evocative, immersive',
      explanation: 'Adds sensory texture and grounding to enhance the reader immersion.',
      fitScore: 94
    },
    {
      text: `${clean}`,
      label: 'Concise & Impactful',
      tone: 'Crisp, direct',
      explanation: 'Sharpens verbs and trims syntactic clutter for immediate narrative impact.',
      fitScore: 93
    }
  ];
}

// Local review fallback
function localReviewFallback(text) {
  const suggestions = [];
  if (!text || text.length < 5) return suggestions;

  // 1. Repeated duplicate words
  const duplicateRegex = /\b([a-zA-Z]{2,})\s+\1\b/gi;
  let match;
  while ((match = duplicateRegex.exec(text)) !== null && suggestions.length < 5) {
    suggestions.push({
      original: match[0],
      suggestion: match[1],
      type: 'Grammar',
      explanation: `Repeated word '${match[1]}' found consecutively.`
    });
  }

  // 2. Common spelling mistakes
  const commonTypos = {
    teh: 'the',
    recieve: 'receive',
    seperate: 'separate',
    definately: 'definitely',
    occured: 'occurred',
    untill: 'until',
    truely: 'truly',
    wierd: 'weird',
    accomodate: 'accommodate',
    goverment: 'government'
  };

  for (const [typo, fix] of Object.entries(commonTypos)) {
    if (suggestions.length >= 8) break;
    const typoRegex = new RegExp(`\\b${typo}\\b`, 'gi');
    if (typoRegex.test(text)) {
      suggestions.push({
        original: typo,
        suggestion: fix,
        type: 'Spelling',
        explanation: `Spelling correction: change '${typo}' to '${fix}'.`
      });
    }
  }

  // 3. Wordy filler expressions
  const fillerPhrases = {
    'in order to': 'to',
    'at the present time': 'now',
    'due to the fact that': 'because',
    'in the event that': 'if',
    'for the purpose of': 'to'
  };

  for (const [filler, concise] of Object.entries(fillerPhrases)) {
    if (suggestions.length >= 10) break;
    const regex = new RegExp(`\\b${filler}\\b`, 'gi');
    if (regex.test(text)) {
      suggestions.push({
        original: filler,
        suggestion: concise,
        type: 'Style',
        explanation: `Conciseness: simplify '${filler}' to '${concise}'.`
      });
    }
  }

  return suggestions;
}

// Local transform fallback
function localTransformFallback(mode, input) {
  const text = (input || '').trim();
  if (!text) return '';

  switch (mode) {
    case 'shorten':
      return text
        .replace(/\bin order to\b/gi, 'to')
        .replace(/\bat the present time\b/gi, 'now')
        .replace(/\bdue to the fact that\b/gi, 'because')
        .replace(/\bvery\s+/gi, '')
        .replace(/\breally\s+/gi, '')
        .replace(/\bextremely\s+/gi, '')
        .trim();

    case 'expand':
      return `${text} Furthermore, this subtle development underscores the underlying tension and brings greater depth to the narrative context.`;

    case 'simplify':
      return text
        .replace(/\butilize\b/gi, 'use')
        .replace(/\bcommence\b/gi, 'start')
        .replace(/\bterminate\b/gi, 'end')
        .replace(/\bsubsequently\b/gi, 'then')
        .trim();

    case 'formal':
      return text
        .replace(/\bcan't\b/gi, 'cannot')
        .replace(/\bwon't\b/gi, 'will not')
        .replace(/\bgonna\b/gi, 'going to')
        .replace(/\bwanna\b/gi, 'want to')
        .trim();

    case 'casual':
      return text
        .replace(/\bcannot\b/gi, "can't")
        .replace(/\bdo not\b/gi, "don't")
        .replace(/\bwill not\b/gi, "won't")
        .trim();

    case 'active_voice':
      return text;

    default:
      return text;
  }
}

// Health Check
apiRouter.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    backend: 'node-express',
    mode: 'node-proxy',
    providers: Object.keys(PROVIDER_DISCOVERY_MAP),
    pollinationsCooldownRemainingSec: getPollinationsCooldownRemainingSec()
  });
});

// Model Testing & Latency Probe Endpoint
apiRouter.post('/ai/test-model', async (req, res) => {
  const {
    modelId = 'pollinations-openai-fast',
    prompt = 'Rephrase for natural flow: The cold wind blew through the quiet empty street.',
    customModel,
    customKey,
    customBaseUrl,
    allowPollinationsFallback = false,
    allowGeminiFailover = false
  } = req.body || {};
  const start = Date.now();
  const isArena = String(modelId || '').toLowerCase().startsWith('arena:');

  try {
    const result = await executeUnifiedModelPrompt({
      modelId,
      prompt,
      systemInstruction: 'You are a master literary editor. Keep your response short, punchy, and natural.',
      temperature: 0.6,
      maxTokens: 160,
      customKey,
      customBaseUrl,
      customModel,
      allowPollinationsFallback: isArena ? false : allowPollinationsFallback,
      allowGeminiFailover: isArena ? false : allowGeminiFailover,
      thinkingLevel: ThinkingLevel.LOW
    });

    const latencyMs = Math.max(1, Date.now() - start);
    return res.json({
      ok: true,
      modelId,
      modelUsed: result.modelUsed || modelId,
      routingMode: result.routingMode,
      rawModelReported: result.rawModelReported,
      latencyMs,
      snippet: (result.text || '').trim(),
      provider: result.providerUsed || 'Cloud AI Engine',
      fallbackUsed: !!result.fallbackUsed,
      fallbackModelId: result.fallbackModelId || undefined,
      fallbackReason: result.fallbackReason || undefined,
      cooldownRemainingSec: result.cooldownRemainingSec || getPollinationsCooldownRemainingSec()
    });
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - start);
    const cleanMsg = formatAiError(err);
    const status = getHttpStatusFromError(err);
    console.warn(`Test probe for model ${modelId} failed:`, cleanMsg);
    return res.status(status >= 400 ? status : 502).json({
      ok: false,
      error: cleanMsg || 'Model test probe failed',
      latencyMs,
      retryAfterSec: err?.retryAfterSec,
      cooldownRemainingSec: err?.cooldownRemainingSec || getPollinationsCooldownRemainingSec()
    });
  }
});

// Text Generation / Transformations
apiRouter.post('/ai/generate', async (req, res) => {
  const { prompt, context, mode = 'fast', isDocUncensored = false, customKey, customBaseUrl, modelId = DEFAULT_GEMINI_MODEL, customModel } = req.body || {};
  const isUncensoredEffective = isDocUncensored || mode === 'uncensored' || mode === 'unfiltered';

  let temperature = isUncensoredEffective ? 0.85 : 0.7;
  let finalPrompt = prompt;
  let systemInstruction = '';
  let tools = undefined;

  switch (mode) {
    case 'search':
      systemInstruction = 'You are Eloqui Web Research Assistant. Answer accurately using live web search results, organize findings concisely in Markdown, and provide verified facts.';
      finalPrompt = context && context.trim()
        ? `Document Context:\n${context.slice(0, 4000)}\n\nSearch Query: ${prompt}`
        : prompt;
      temperature = 0.2;
      if (isGeminiTarget(modelId, customModel)) {
        tools = [{ googleSearch: {} }];
      }
      break;

    case 'dictionary':
      finalPrompt = `System: You are the Oxford English Dictionary.
Task: Define the following word or phrase.
Input: "${prompt}"
Output Format:
### Word
*(Part of Speech)* /pronunciation/

- **Definition**: The precise meaning.
- **Etymology**: Brief origin.
- **Usage**: A sentence example.
- **Synonyms**: 3-5 synonyms.`;
      temperature = 0.1;
      break;

    case 'uncensored':
    case 'unfiltered':
      systemInstruction = `You are an objective, neutral writing collaborator operating in Unfiltered Mode. Your mandate is to assist the user directly and faithfully with their writing without bias, editorializing, lecturing, preaching, or moralizing. Treat all creative, literary, speculative, historical, and philosophical themes with serious craft, impartial tone, and respect for the author's vision.`;
      finalPrompt = `Task: ${prompt}\nContext: ${context || ''}`;
      temperature = 0.85;
      break;

    case 'shorten':
      systemInstruction = `You are a ruthless editor. Rewrite the text to be concise. Remove fluff, redundancy, and unnecessary words without losing core meaning. Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.3;
      break;

    case 'expand':
      systemInstruction = `You are a creative writer. Expand upon the following text. Add relevant sensory details, clarify concepts, and improve flow. Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.7;
      break;

    case 'formal':
      systemInstruction = `You are a corporate communications expert. Rewrite the text to be professional, authoritative, and business-appropriate. Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.3;
      break;

    case 'casual':
      systemInstruction = `You are a friendly blogger. Rewrite the following text to be conversational, engaging, and human. Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.8;
      break;

    case 'simplify':
      systemInstruction = `You are a teacher for young students. Rewrite the text to be simple and clear. Use plain language (5th-grade reading level). Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.3;
      break;

    case 'active_voice':
      systemInstruction = `You are a strict grammarian. Rewrite the following text to use Active Voice instead of passive voice. Return ONLY the rewritten text.`;
      finalPrompt = `Input Text: "${context || prompt}"`;
      temperature = 0.3;
      break;

    default:
      if (context && context.trim()) {
        finalPrompt = `Context:\n${context}\n\nTask:\n${prompt}`;
      }
      break;
  }

  try {
    const result = await executeUnifiedModelPrompt({
      modelId,
      prompt: finalPrompt,
      systemInstruction,
      temperature,
      isUncensored: isUncensoredEffective,
      customKey,
      customBaseUrl,
      customModel,
      tools,
      thinkingLevel: mode === 'fast' || mode === 'dictionary' ? ThinkingLevel.LOW : undefined
    });

    return res.json({ text: result.text || '', provider: result.providerUsed, modelUsed: result.modelUsed || modelId, usage: result.usage });
  } catch (err) {
    if (mode === 'search') {
      try {
        const snippets = await fetchLiveWebSnippets(prompt);
        const searchContextBlock = snippets.length > 0
          ? snippets.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`).join('\n\n')
          : 'No external web index snippets matched cleanly; rely only on established factual knowledge and state clearly where real-time verification is limited.';

        const groundedPrompt = `${context && context.trim() ? `Document Context:\n${context.slice(0, 3000)}\n\n` : ''}User Query: ${prompt}\n\nRetrieved Live Web Snippets:\n${searchContextBlock}\n\nSynthesize a clear, concise Markdown answer grounded in these findings.`;

        const fallbackResult = await executeUnifiedModelPrompt({
          modelId,
          prompt: groundedPrompt,
          systemInstruction: 'You are Eloqui Web Research Assistant. Answer accurately in concise Markdown based on the retrieved web findings.',
          temperature: 0.2,
          isUncensored: isUncensoredEffective,
          customKey,
          customModel
        });

        const sourcesMd = snippets.length > 0
          ? `\n\n### Sources\n${snippets.map(s => `- [${s.title}](${s.url})`).join('\n')}`
          : '';
        return res.json({
          text: (fallbackResult.text || '').trim() + sourcesMd,
          provider: `${fallbackResult.providerUsed || 'AI'} + Live Web Index`,
          modelUsed: fallbackResult.modelUsed || modelId,
          usage: fallbackResult.usage
        });
      } catch (searchErr) {
        const cleanErr = formatAiError(searchErr);
        console.error('Web search fallback failed:', cleanErr);
        const status = getHttpStatusFromError(searchErr);
        return res.status(status >= 400 ? status : 502).json({
          error: cleanErr || 'Web search failed'
        });
      }
    }

    const cleanMsg = formatAiError(err);
    console.error('AI generation failed:', cleanMsg);
    const status = getHttpStatusFromError(err);
    return res.status(status >= 400 ? status : 502).json({
      error: cleanMsg || 'AI text generation failed'
    });
  }
});

// Chat with streaming support
apiRouter.post('/ai/chat', async (req, res) => {
  const { history = [], message, docContext, mode = 'chapter', isUncensored = false, customKey, modelId = DEFAULT_GEMINI_MODEL, customModel, stream = true } = req.body || {};

  let systemInstruction = 'You are Eloqui, a world-class literary editor and writing companion. Help the author draft, refine, critique, and structure their manuscript with elegance, precision, and respect for their creative voice.';
  if (isUncensored || mode === 'uncensored' || mode === 'unfiltered') {
    systemInstruction = 'You are Eloqui operating in Unfiltered Mode. You are an objective, craft-first collaborator. You do not censor, lecture, moralize, or decline creative storytelling, dark fiction, romance, or literary exploration. Assist the author directly with their narrative vision.';
  }

  let promptWithContext = message;
  if (docContext && docContext.trim()) {
    promptWithContext = `=== ACTIVE DOCUMENT CONTEXT ===\n${docContext.substring(0, 30000)}\n=== END CONTEXT ===\n\nUser Question/Instruction:\n${message}`;
  }

  // Format history for Gemini SDK
  const contents = [];
  for (const h of history) {
    if (h.role && h.parts && h.parts.length > 0) {
      contents.push({
        role: h.role === 'user' ? 'user' : 'model',
        parts: h.parts
      });
    }
  }
  contents.push({
    role: 'user',
    parts: [{ text: promptWithContext }]
  });

  const isGemini = isGeminiTarget(modelId, customModel);

  if (stream && isGemini) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      const client = getGenAIClient(customKey);
      const geminiModel = resolveGeminiModel(modelId);
      const candidates = getGeminiCandidates(geminiModel);
      let completed = false;
      let lastErr = null;

      for (const candidate of candidates) {
        let emittedAny = false;
        try {
          const streamConfig = sanitizeGeminiConfig(candidate, {
            systemInstruction,
            temperature: isUncensored ? 0.85 : 0.7,
            safetySettings: getSafetySettings(isUncensored)
          });
          const responseStream = await client.models.generateContentStream({
            model: candidate,
            contents,
            config: streamConfig
          });

          let latestUsageMeta = null;
          for await (const chunk of responseStream) {
            if (chunk?.usageMetadata) {
              latestUsageMeta = chunk.usageMetadata;
            }
            if (chunk.text) {
              emittedAny = true;
              res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
            }
          }
          const normalizedUsage = normalizeBackendUsage(null, latestUsageMeta);
          if (normalizedUsage) {
            res.write(`data: ${JSON.stringify({ usage: normalizedUsage, modelUsed: candidate })}\n\n`);
          }
          completed = true;
          break;
        } catch (candidateErr) {
          lastErr = candidateErr;
          if (!emittedAny && isRetryableGeminiError(candidateErr)) {
            console.warn(`Streaming model ${candidate} failed (${getHttpStatusFromError(candidateErr) || formatAiError(candidateErr)}), trying next candidate...`);
            continue;
          }
          throw candidateErr;
        }
      }

      if (!completed && lastErr) {
        throw lastErr;
      }
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('Streaming chat error:', cleanErr);
      res.write(`data: ${JSON.stringify({ error: cleanErr || 'AI chat request failed' })}\n\n`);
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } else if (stream && !isGemini) {
    // Non-Gemini / Custom endpoint model streaming via SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      const historyContext = history
        .slice(-6)
        .map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.parts?.map(p => p.text).join('') || ''}`)
        .join('\n');
      const fullPrompt = historyContext
        ? `Previous conversation:\n${historyContext}\n\nCurrent turn:\n${promptWithContext}`
        : promptWithContext;

      const result = await executeUnifiedModelPrompt({
        modelId,
        prompt: fullPrompt,
        systemInstruction,
        temperature: isUncensored ? 0.85 : 0.7,
        isUncensored,
        customKey,
        customBaseUrl: req.body?.customBaseUrl,
        customModel
      });

      const fullText = result.text || '';
      const words = fullText.split(/(\s+)/);
      for (let i = 0; i < words.length; i += 2) {
        const chunk = (words[i] || '') + (words[i + 1] || '');
        if (chunk) {
          res.write(`data: ${JSON.stringify({ text: chunk })}\n\n`);
        }
      }
      if (result.usage) {
        res.write(`data: ${JSON.stringify({ usage: result.usage, modelUsed: result.modelUsed || modelId })}\n\n`);
      }
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('Alternative model chat failed:', cleanErr);
      res.write(`data: ${JSON.stringify({ error: cleanErr || 'Selected model request failed' })}\n\n`);
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } else {
    try {
      const result = await executeUnifiedModelPrompt({
        modelId,
        prompt: promptWithContext,
        systemInstruction,
        temperature: isUncensored ? 0.85 : 0.7,
        isUncensored,
        customKey,
        customBaseUrl: req.body?.customBaseUrl,
        customModel
      });
      res.json({
        text: result.text || '',
        modelUsed: result.modelUsed,
        routingMode: result.routingMode,
        usage: result.usage
      });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      res.status(status >= 400 ? status : 502).json({
        error: formatAiError(err) || 'AI chat request failed',
        retryAfterSec: err?.retryAfterSec
      });
    }
  }
});

// Prose Review Quality / Grammar Review (pack-synced)
const PROSE_PACK_DESCRIPTIONS = {
  spelling_typos: 'Misspellings and typos',
  homophones_confused: 'Confused homophones and word choice (their/they\'re, your/you\'re, affect/effect, lose/loose, then/than)',
  prepositions_verbs: 'Dependent prepositions after verbs (depend on, arrive at/in, listen to, discuss)',
  prepositions_adjectives: 'Dependent prepositions after adjectives (interested in, afraid of, good at, different from)',
  prepositions_nouns: 'Fixed prepositional phrases (by mistake, on purpose, by accident, in addition, regarding)',
  agreement_modals: 'Subject-verb agreement, indefinite pronouns, and modal verb forms (could have, he doesn\'t)',
  punctuation_apostrophes: 'Apostrophes, contractions, spacing, and -ly hyphenation',
  comma_splices: 'Comma splices joining independent clauses (skip quoted dialogue)',
  compounding_hyphenation: 'Open, closed, and hyphenated compound words',
  casing_proper: 'Capitalization of proper nouns, nationalities, holidays, and acronyms',
  redundancy_conciseness: 'Pleonasms and wordy/redundant modifiers',
  plain_english_clarity: 'Bureaucratic or overly formal wording simplified to plain English',
  style_cliches: 'Weak intensifiers, hedges, and overused clichés',
  passive_long: 'Passive voice constructions and overly long sentences',
  typography: 'Typographic ellipses, em dashes, and apostrophe consistency',
  formal_encyclopedia: 'Formal/encyclopedia style (flag contractions and vague time terms)',
  creative_eprime: 'E-Prime creative craft mode (suggest replacing "to be" verbs with vivid action verbs)'
};

apiRouter.post('/ai/review', async (req, res) => {
  const { text, enabledPacks, ruleHints, customKey, modelId = DEFAULT_GEMINI_MODEL, customModel } = req.body || {};
  if (!text || typeof text !== 'string' || text.trim().length < 5) {
    return res.json({ suggestions: [], score: 100 });
  }

  const validPackIds = Array.isArray(enabledPacks)
    ? enabledPacks.filter(id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROSE_PACK_DESCRIPTIONS, id))
    : Object.keys(PROSE_PACK_DESCRIPTIONS).filter(id => id !== 'typography' && id !== 'formal_encyclopedia' && id !== 'creative_eprime');

  const disabledPackIds = Object.keys(PROSE_PACK_DESCRIPTIONS).filter(id => !validPackIds.includes(id));
  const activeLines = validPackIds.map(id => `- ${id}: ${PROSE_PACK_DESCRIPTIONS[id]}`).join('\n');
  const skipLine = disabledPackIds.length > 0
    ? `\nDo NOT flag issues belonging to these disabled categories: ${disabledPackIds.join(', ')}.`
    : '';

  const safeHints = Array.isArray(ruleHints)
    ? ruleHints
        .filter(h => h && typeof h.title === 'string' && typeof h.rule === 'string')
        .slice(0, 10)
        .map(h => `- ${h.title.slice(0, 80)}: ${h.rule.slice(0, 160)}`)
        .join('\n')
    : '';
  const hintsBlock = safeHints ? `\nRelevant usage notes detected in this draft:\n${safeHints}` : '';

  const prompt = `System: You are Prose Review, a precise editorial proofreader and grammar coach.
Inspect the text strictly according to the writer's currently ENABLED rule packs below:
${activeLines || '- spelling_typos: Misspellings and typos'}${skipLine}${hintsBlock}

Rules:
- Respect quoted dialogue, literary voice, and deliberate style choices.
- Return an array of JSON objects with keys: "original" (exact substring from text), "suggestion" (concise replacement), "type" (Spelling, Grammar, Homophone, Preposition, Agreement, Punctuation, Compounding, Casing, Redundancy, Clarity, Style, or Tone), "packId" (one enabled pack id above), and "explanation" (one crisp sentence).
- Return ONLY a valid JSON array with no markdown fences or extra text.

Text to inspect:
"${text.substring(0, 8000)}"`;

  const isGemini = isGeminiTarget(modelId, customModel);

  if (isGemini) {
    try {
      const client = getGenAIClient(customKey);
      const geminiModel = resolveGeminiModel(modelId);
      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            original: { type: Type.STRING, description: "Exact substring that has an issue." },
            suggestion: { type: Type.STRING, description: "Direct replacement suggestion." },
            type: { type: Type.STRING, description: "Issue category." },
            packId: { type: Type.STRING, description: "Matching enabled rule pack ID." },
            explanation: { type: Type.STRING, description: "Brief explanation." }
          },
          required: ["original", "suggestion", "type", "explanation"]
        }
      };

      const response = await generateContentWithFailover(
        client,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: schema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            safetySettings: getSafetySettings(true)
          }
        },
        geminiModel
      );

      const parsedSuggestions = response.text ? parseJsonPayloadLoose(response.text) : [];
      const suggestions = Array.isArray(parsedSuggestions)
        ? parsedSuggestions
        : Array.isArray(parsedSuggestions?.suggestions)
          ? parsedSuggestions.suggestions
          : [];
      const score = Math.max(45, Math.min(100, Math.round(100 - suggestions.length * 6)));
      return res.json({
        suggestions,
        score,
        modelUsed: response.modelUsed || geminiModel,
        usage: normalizeBackendUsage(null, response?.usageMetadata)
      });
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('AI review failed:', cleanErr);
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: cleanErr || 'Prose Review failed'
      });
    }
  } else {
    try {
      const result = await executeUnifiedModelPrompt({
        modelId,
        prompt,
        temperature: 0.2,
        maxTokens: 4096,
        customKey,
        customBaseUrl: req.body?.customBaseUrl,
        customModel
      });

      const parsedSuggestions = result.text ? parseJsonPayloadLoose(result.text) : [];
      const suggestions = Array.isArray(parsedSuggestions)
        ? parsedSuggestions
        : Array.isArray(parsedSuggestions?.suggestions)
          ? parsedSuggestions.suggestions
          : [];
      const score = Math.max(45, Math.min(100, Math.round(100 - suggestions.length * 6)));
      return res.json({
        suggestions,
        score,
        modelUsed: result.modelUsed || modelId,
        usage: result.usage
      });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: formatAiError(err) || 'Prose Review failed'
      });
    }
  }
});

// Paraphrasing & Natural Alternatives Endpoint
apiRouter.post('/ai/paraphrase', async (req, res) => {
  const {
    text = '',
    selectionType = 'sentence', // 'word' | 'sentence' | 'paragraph'
    documentType = 'novel_sfw',
    style = 'natural',
    customInstruction = '',
    surroundingContext = '',
    contextBefore = '',
    contextAfter = '',
    useSurroundingContext = true,
    isDocUncensored = false,
    customKey,
    modelId = DEFAULT_GEMINI_MODEL,
    customModel
  } = req.body || {};

  if (!text || !text.trim()) {
    return res.json({ alternatives: [] });
  }

  const cleanText = text.trim();
  const words = cleanText.split(/\s+/);
  const detectedType = words.length === 1 ? 'word' : (selectionType || (words.length <= 30 ? 'sentence' : 'paragraph'));
  const isMature = documentType === 'novel_nsfw' || isDocUncensored;

  const docDesc = DOCUMENT_TYPE_DESCRIPTIONS[documentType] || DOCUMENT_TYPE_DESCRIPTIONS.novel_sfw;
  const styleDesc = PARAPHRASE_STYLE_GUIDES[style] || PARAPHRASE_STYLE_GUIDES.natural;

  const isContextActive = useSurroundingContext !== false && useSurroundingContext !== 'false';

  // Build structured surrounding passage context if enabled
  let passageContext = '';
  if (isContextActive) {
    if (contextBefore || contextAfter) {
      const beforePart = contextBefore ? `...${contextBefore.slice(-1200)}` : '';
      const afterPart = contextAfter ? `${contextAfter.slice(0, 1200)}...` : '';
      passageContext = `${beforePart} >>> [TARGET TEXT TO PARAPHRASE: "${cleanText}"] <<< ${afterPart}`;
    } else if (surroundingContext && surroundingContext.trim()) {
      passageContext = surroundingContext.substring(0, 2500);
    }
  }

  let prompt = `System: You are an elite literary editor, master stylist, and professional prose rewriter.
Your goal is to suggest 4 distinct, natural, human-sounding rewritten alternatives for the author's selected text.
The alternatives MUST sound natural, unforced, and authentically tailored to the specified Document Register.

${isContextActive ? `CRITICAL CONTEXTUAL HARMONY MANDATE:
The rewritten alternatives MUST take the surrounding text directly into account:
1. Syntactic Seamlessness: When your replacement alternative is slotted directly into the surrounding sentence/paragraph, the entire passage must read effortlessly with no grammatical collisions, awkward prepositions, or jagged transitions.
2. Tense, Voice & Person Concord: Strictly mirror the surrounding narrative's verb tense (e.g. simple past, literary present) and point of view (1st person "I/we", 2nd person "you", or 3rd person "he/she/they").
3. Register & Tone Flow: Maintain consistent narrative voice, atmospheric momentum, and character interiority that matches the surrounding passage.
4. Punctuation & Boundary Care: Ensure proper capitalization and punctuation relative to surrounding commas, periods, quotation marks, or em-dashes.
${passageContext ? `
Surrounding Document Passage:
"""
${passageContext}
"""
` : ''}` : `STANDALONE REWRITING MODE (SURROUNDING CONTEXT TOGGLED OFF):
The author has deliberately chosen to rewrite this selected text in isolation.
Focus exclusively on the highlighted words themselves. Do not make assumptions about external document context or outer sentence constraints. Provide fresh, punchy, and self-contained alternative phrasings that embody the requested Register and Style with maximum literary excellence.`}

Target Document Register:
${docDesc.prompt}

Desired Paraphrasing Style:
${styleDesc}
${customInstruction ? `Author's Custom Guidance:\n${customInstruction}\n` : ''}
Selected Text to Paraphrase:
"${cleanText}"
Selection Scope: ${detectedType} (${words.length} word${words.length === 1 ? '' : 's'})

Output Requirements:
Return ONLY a valid JSON object with the following structure:
{
  "selectionType": "${detectedType}",
  "documentType": "${documentType}",
  "style": "${style}",
  "alternatives": [
    {
      "text": "The natural rewritten alternative text.",
      "label": "Short badge (2-3 words, e.g., 'Atmospheric Depth', 'Operative Covenant', 'Sensory & Visceral', 'Empirical Hedging')",
      "tone": "2-3 word tone descriptor (e.g., 'Intense, intimate', 'Formal, statutory', 'Reflective, lyrical')",
      "explanation": "${isContextActive ? 'Brief 1-sentence explanation of what changed and how it harmonizes with the surrounding context.' : 'Brief 1-sentence explanation of the stylistic refinement.'}",
      "fitScore": 96
    }
  ]
}
`;

  if (detectedType === 'word') {
    prompt += `\nSpecial Instruction for Single Word:
Provide 4-5 nuanced, natural alternatives or evocative synonyms that fit perfectly into the surrounding sentence and register. Ensure each alternative matches the exact grammatical role, conjugation/tense, and preposition compatibility in the immediate sentence.`;
  }

  const isGemini = isGeminiTarget(modelId, customModel);

  if (isGemini) {
    const schema = {
      type: Type.OBJECT,
      properties: {
        selectionType: { type: Type.STRING },
        documentType: { type: Type.STRING },
        style: { type: Type.STRING },
        alternatives: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING, description: "The rewritten text alternative." },
              label: { type: Type.STRING, description: "Short badge describing the aesthetic angle." },
              tone: { type: Type.STRING, description: "2-3 word tone descriptor." },
              explanation: { type: Type.STRING, description: "Brief sentence explaining the stylistic shift." },
              fitScore: { type: Type.NUMBER, description: "Estimated natural fit score (88-99)." }
            },
            required: ["text", "label", "tone", "explanation", "fitScore"]
          }
        }
      },
      required: ["alternatives"]
    };

    try {
      const client = getGenAIClient(customKey);
      const geminiModel = resolveGeminiModel(modelId);
      const response = await generateContentWithFailover(
        client,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: schema,
            temperature: detectedType === 'word' ? 0.4 : 0.7,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            safetySettings: getSafetySettings(isMature)
          }
        },
        geminiModel
      );

      if (response.text) {
        const parsed = parseJsonPayloadLoose(response.text);
        const alternatives = normalizeParaphraseAlternatives(parsed, response.text);
        if (alternatives.length > 0) {
          return res.json({
            selectionType: detectedType,
            documentType,
            style,
            alternatives,
            modelUsed: response.modelUsed || geminiModel,
            usage: normalizeBackendUsage(null, response?.usageMetadata)
          });
        }
      }
      throw new Error('Empty or invalid paraphrase alternatives returned by model');
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('Paraphrase API failed:', cleanErr);
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: cleanErr || 'Paraphrase generation failed'
      });
    }
  } else {
    // Non-Gemini / Custom model execution
    try {
      const result = await executeUnifiedModelPrompt({
        modelId,
        prompt,
        temperature: detectedType === 'word' ? 0.3 : 0.7,
        maxTokens: 4096,
        isUncensored: isMature,
        customKey,
        customBaseUrl: req.body?.customBaseUrl,
        customModel
      });

      if (result.text) {
        const parsed = parseJsonPayloadLoose(result.text);
        const alternatives = normalizeParaphraseAlternatives(parsed, result.text);
        if (alternatives.length > 0) {
          return res.json({
            selectionType: detectedType,
            documentType,
            style,
            alternatives,
            modelUsed: result.modelUsed || modelId,
            usage: result.usage
          });
        }
      }
      throw new Error('Model returned unparseable or empty paraphrase alternatives');
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('Non-Gemini paraphrase attempt failed:', cleanErr);
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: cleanErr || 'Paraphrase generation failed'
      });
    }
  }
});

// Shared Embeddings Helper
async function generateEmbeddingVector(text, customKey, preferredModel = 'gemini-embedding-2') {
  const cleanText = String(text || '').trim().substring(0, 2000);
  if (!cleanText) return { values: [], modelUsed: preferredModel };

  const defaultClient = getGenAIClient(customKey);
  const betaClient = getTtsGenAIClient(customKey);
  const attempts = [
    { client: defaultClient, model: preferredModel, contents: [cleanText] },
    { client: betaClient, model: preferredModel, contents: [cleanText] },
    { client: defaultClient, model: 'gemini-embedding-001', contents: [cleanText] },
    { client: betaClient, model: 'gemini-embedding-001', contents: [cleanText] }
  ];

  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const response = await attempt.client.models.embedContent({
        model: attempt.model,
        contents: attempt.contents
      });
      const values = response.embeddings?.[0]?.values || response.embedding?.values || [];
      if (Array.isArray(values) && values.length > 0) {
        return { values, modelUsed: attempt.model };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Embedding generation returned an empty vector across all attempts.');
}

// Embeddings for RAG
apiRouter.post('/ai/embed', async (req, res) => {
  try {
    const { text, customKey, modelId } = req.body || {};
    if (!text || !text.trim()) {
      return res.json({ embedding: [], dimensions: 0 });
    }
    const preferred = modelId && String(modelId).includes('embedding') ? resolveGeminiModel(modelId) : 'gemini-embedding-2';
    const { values, modelUsed } = await generateEmbeddingVector(text, customKey, preferred);
    return res.json({ embedding: values, dimensions: values.length, modelUsed });
  } catch (err) {
    const cleanErr = formatAiError(err);
    const status = getHttpStatusFromError(err);
    if (status !== 429) {
      console.error('Error in /api/ai/embed:', cleanErr);
    }
    return res.status(status >= 400 ? status : 502).json({
      embedding: [],
      dimensions: 0,
      error: cleanErr || 'Embedding request failed'
    });
  }
});

// Gemini 3.8 Text-to-Speech (v1beta dedicated ttsAi)
apiRouter.post('/ai/tts', async (req, res) => {
  const {
    text = 'Eloqui narration preview.',
    modelId = 'gemini-3.8-flash-lite-tts',
    voiceName = 'Kore',
    style = 'Clear, natural literary narrator',
    dialogueMode = false,
    customKey
  } = req.body || {};

  const cleanText = String(text || '').trim().slice(0, 3000);
  if (!cleanText) {
    return res.status(400).json({ ok: false, error: 'Text is required for TTS synthesis.' });
  }

  const start = Date.now();
  const targetModel = resolveGeminiModel(modelId) === 'gemini-3.8-flash-tts'
    ? 'gemini-3.8-flash-tts'
    : 'gemini-3.8-flash-lite-tts';

  try {
    const ttsAi = getTtsGenAIClient(customKey);
    const contents = dialogueMode && targetModel === 'gemini-3.8-flash-tts'
      ? [
          {
            role: 'user',
            parts: [
              {
                text: `Elena: <breath> ${cleanText}`,
                speechMetadata: { speaker: 'Elena', style: 'Warm, articulate narrator' }
              },
              {
                text: 'Marcus: |mhm| Every word lands with clarity and rhythm.',
                speechMetadata: { speaker: 'Marcus', style: 'Calm, thoughtful editor' }
              }
            ]
          }
        ]
      : [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: { style }
              }
            ]
          }
        ];

    const speechConfig = dialogueMode && targetModel === 'gemini-3.8-flash-tts'
      ? {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              { speaker: 'Elena', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
              { speaker: 'Marcus', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } }
            ]
          }
        }
      : {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' }
          }
        };

    const response = await ttsAi.models.generateContent({
      model: targetModel,
      contents,
      config: {
        responseModalities: ['AUDIO'],
        speechConfig
      }
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
    if (!base64Audio) {
      throw new Error(`${targetModel} did not return audio inlineData.`);
    }

    const wavBuffer = Buffer.from(base64Audio, 'base64');
    const latencyMs = Math.max(1, Date.now() - start);
    return res.json({
      ok: true,
      modelUsed: targetModel,
      mimeType: 'audio/wav',
      audioBase64: base64Audio,
      bytes: wavBuffer.length,
      latencyMs
    });
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - start);
    const cleanErr = formatAiError(err);
    const status = getHttpStatusFromError(err);
    return res.status(status >= 400 ? status : 502).json({
      ok: false,
      error: cleanErr || 'Gemini TTS synthesis failed',
      latencyMs
    });
  }
});

function extractBalancedJsonSlices(text) {
  const slices = [];
  for (let i = 0; i < text.length; i++) {
    const startChar = text[i];
    if (startChar !== '{' && startChar !== '[') continue;
    const endChar = startChar === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let j = i; j < text.length; j++) {
      const ch = text[j];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === startChar) {
        depth++;
      } else if (ch === endChar) {
        depth--;
        if (depth === 0) {
          slices.push(text.slice(i, j + 1));
          break;
        }
      }
    }
  }
  return slices;
}

function tryJsonParseWithCleanup(candidate) {
  if (!candidate || typeof candidate !== 'string') return null;
  try {
    return JSON.parse(candidate);
  } catch {
    const withoutTrailingCommas = candidate.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(withoutTrailingCommas);
    } catch {
      return null;
    }
  }
}

function parseJsonPayloadLoose(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  if (!cleaned) return null;

  const direct = tryJsonParseWithCleanup(cleaned);
  if (direct !== null) return direct;

  const slices = extractBalancedJsonSlices(cleaned);
  for (const slice of slices) {
    const parsed = tryJsonParseWithCleanup(slice);
    if (parsed !== null) return parsed;
  }
  return null;
}

function normalizeParaphraseAlternatives(parsed, rawFallbackText = '') {
  const candidates = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.alternatives)
      ? parsed.alternatives
      : Array.isArray(parsed?.rewrites)
        ? parsed.rewrites
        : Array.isArray(parsed?.results)
          ? parsed.results
          : Array.isArray(parsed?.options)
            ? parsed.options
            : Array.isArray(parsed?.suggestions)
              ? parsed.suggestions
              : [];

  const normalized = [];
  for (const item of candidates) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) {
        normalized.push({
          text,
          label: 'Natural Flow',
          tone: 'Balanced, clear',
          explanation: 'Contextually tuned alternative.',
          fitScore: 94
        });
      }
      continue;
    }
    if (item && typeof item === 'object') {
      const text = String(item.text || item.rewrite || item.alternative || item.suggestion || '').trim();
      if (!text) continue;
      normalized.push({
        text,
        label: String(item.label || item.angle || 'Natural Flow').trim(),
        tone: String(item.tone || 'Balanced, clear').trim(),
        explanation: String(item.explanation || item.rationale || '').trim(),
        fitScore: typeof item.fitScore === 'number' ? Math.max(70, Math.min(99, Math.round(item.fitScore))) : 95
      });
    }
  }

  if (normalized.length > 0) {
    return normalized;
  }

  // Fallback for open models that emit numbered/bulleted rewrites instead of JSON
  const stripped = String(rawFallbackText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .trim();
  if (!stripped || /^<!doctype\s+html/i.test(stripped) || /^<html[\s>]/i.test(stripped)) {
    return [];
  }

  const lines = stripped
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => /^(?:\d+[.)]|[-*•])\s+/.test(l))
    .map(l => l.replace(/^(?:\d+[.)]|[-*•])\s+/, '').replace(/^["'“]|["'”]$/g, '').trim())
    .filter(l => l.length > 0 && !l.startsWith('{') && !l.startsWith('}'));

  if (lines.length >= 2) {
    return lines.slice(0, 5).map((text, idx) => ({
      text,
      label: idx === 0 ? 'Natural Flow' : idx === 1 ? 'Refined Cadence' : `Alternative ${idx + 1}`,
      tone: 'Context-aligned',
      explanation: 'Extracted from model rewrite list.',
      fitScore: Math.max(88, 96 - idx * 2)
    }));
  }

  return [];
}

function cosineVectorSimilarity(vecA, vecB) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(vecA.length, vecB.length);
  for (let i = 0; i < len; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

// Meaningful Multi-Task Diagnostic Suite Endpoint
apiRouter.post('/ai/suite-test', async (req, res) => {
  const {
    modelId = 'pollinations-openai-fast',
    modality = 'text',
    customKey,
    customBaseUrl,
    customModel,
    allowPollinationsFallback = false
  } = req.body || {};

  const isArena = String(modelId || '').toLowerCase().startsWith('arena:');
  const suiteStart = Date.now();
  const checks = [];
  let fallbackUsed = false;
  let fallbackModelId = undefined;
  let fallbackReason = undefined;
  let topError = undefined;
  let topStatus = 0;
  let topRetryAfterSec = undefined;
  let routingMode = undefined;
  let rawModelReported = undefined;
  let previewAudioBase64 = undefined;
  let previewAudioMime = undefined;
  let previewImageDataUrl = undefined;
  let previewSnippet = '';
  const usageTotal = {
    prompt_tokens: 0,
    completion_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 0,
    cost: 0,
    hasUsage: false,
    hasExactCost: false
  };

  const runCheck = async (taskId, label, fn) => {
    const t0 = Date.now();
    try {
      const outcome = await fn();
      const latencyMs = Math.max(1, Date.now() - t0);
      if (outcome.routingMode) routingMode = outcome.routingMode;
      if (outcome.rawModelReported) rawModelReported = outcome.rawModelReported;
      if (outcome.usage) {
        usageTotal.hasUsage = true;
        usageTotal.prompt_tokens += Number(outcome.usage.prompt_tokens || 0);
        usageTotal.completion_tokens += Number(outcome.usage.completion_tokens || 0);
        usageTotal.reasoning_tokens += Number(outcome.usage.reasoning_tokens || 0);
        usageTotal.total_tokens += Number(outcome.usage.total_tokens || 0);
        if (typeof outcome.usage.cost === 'number') {
          usageTotal.hasExactCost = true;
          usageTotal.cost += outcome.usage.cost;
        }
      }
      if (outcome.fallbackUsed) {
        fallbackUsed = true;
        fallbackModelId = outcome.fallbackModelId || DEFAULT_GEMINI_MODEL;
        fallbackReason = outcome.fallbackReason || fallbackReason;
      }
      checks.push({
        taskId,
        label,
        status: outcome.fallbackUsed ? 'degraded' : 'passed',
        latencyMs,
        detail: outcome.detail
      });
      return outcome;
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const cleanErr = formatAiError(err);
      const status = getHttpStatusFromError(err);
      if (!topError) topError = cleanErr;
      if (!topStatus && status) topStatus = status;
      if (!topRetryAfterSec && err?.retryAfterSec) topRetryAfterSec = err.retryAfterSec;
      checks.push({
        taskId,
        label,
        status: 'failed',
        latencyMs,
        detail: cleanErr
      });
      return null;
    }
  };

  try {
    if (modality === 'embedding') {
      let vecRain = [];
      let modelUsed = 'gemini-embedding-2';
      await runCheck('embed-vector', 'Vector Output', async () => {
        const res1 = await generateEmbeddingVector('Autumn rain tapped softly against the library glass.', customKey, modelId);
        vecRain = res1.values;
        modelUsed = res1.modelUsed;
        if (!vecRain || vecRain.length < 128) {
          throw new Error(`Expected >= 128 dimensions, received ${vecRain?.length || 0}`);
        }
        return { detail: `${modelUsed} returned ${vecRain.length}-dim vector` };
      });

      if (vecRain.length > 0) {
        await runCheck('embed-semantic', 'Semantic Cosine', async () => {
          const [resNear, resFar] = await Promise.all([
            generateEmbeddingVector('Crisp October showers fell over the quiet study.', customKey, modelId),
            generateEmbeddingVector('Quarterly corporate depreciation tax schedule filings.', customKey, modelId)
          ]);
          const simNear = cosineVectorSimilarity(vecRain, resNear.values);
          const simFar = cosineVectorSimilarity(vecRain, resFar.values);
          if (!(simNear > simFar)) {
            throw new Error(`Expected related cosine (${simNear.toFixed(3)}) > unrelated (${simFar.toFixed(3)})`);
          }
          previewSnippet = `Related cosine ${simNear.toFixed(3)} vs Unrelated ${simFar.toFixed(3)}`;
          return { detail: previewSnippet };
        });
      }
    } else if (modality === 'tts') {
      const ttsAi = getTtsGenAIClient(customKey);
      const targetTts = resolveGeminiModel(modelId) === 'gemini-3.8-flash-tts'
        ? 'gemini-3.8-flash-tts'
        : 'gemini-3.8-flash-lite-tts';

      await runCheck('tts-wav', 'WAV Synthesis (v1beta)', async () => {
        const response = await ttsAi.models.generateContent({
          model: targetTts,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Eloqui diagnostic check complete. Your prose sounds luminous.',
                  speechMetadata: { style: 'Warm, articulate literary narrator' }
                }
              ]
            }
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
            }
          }
        });
        const b64 = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
        if (!b64) throw new Error('No WAV audio inlineData returned');
        const buf = Buffer.from(b64, 'base64');
        const header = buf.slice(0, 4).toString('ascii');
        if (header !== 'RIFF' || buf.length < 2048) {
          throw new Error(`Invalid WAV payload (${header}, ${buf.length} bytes)`);
        }
        previewAudioBase64 = b64;
        previewAudioMime = 'audio/wav';
        previewSnippet = `Valid RIFF WAV (${Math.round(buf.length / 1024)} KB, 24kHz mono)`;
        return { detail: previewSnippet };
      });

      if (targetTts === 'gemini-3.8-flash-tts') {
        await runCheck('tts-dialogue', 'Dual-Speaker Voice Design', async () => {
          const response = await ttsAi.models.generateContent({
            model: 'gemini-3.8-flash-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: 'Elena: <breath> Did you finish the opening chapter?',
                    speechMetadata: { speaker: 'Elena', style: 'Curious, bright host' }
                  },
                  {
                    text: 'Marcus: |yeah| Just polished the final paragraph.',
                    speechMetadata: { speaker: 'Marcus', style: 'Warm, grounded co-host' }
                  }
                ]
              }
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    { speaker: 'Elena', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
                    { speaker: 'Marcus', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } }
                  ]
                }
              }
            }
          });
          const b64 = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
          if (!b64) throw new Error('Multi-speaker dialogue returned no audio');
          const buf = Buffer.from(b64, 'base64');
          previewAudioBase64 = b64;
          previewAudioMime = 'audio/wav';
          return { detail: `Dual-speaker dialogue WAV (${Math.round(buf.length / 1024)} KB)` };
        });
      }
    } else if (modality === 'transcribe') {
      let sampleWavBase64 = '';
      await runCheck('transcribe-prep', 'Generate Reference Clip', async () => {
        const ttsAi = getTtsGenAIClient(customKey);
        const ttsResp = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [{ role: 'user', parts: [{ text: 'Eloqui studio audio test forty two.' }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }
          }
        });
        const b64 = ttsResp.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
        if (!b64) throw new Error('Could not synthesize reference WAV clip');
        sampleWavBase64 = b64;
        previewAudioBase64 = b64;
        previewAudioMime = 'audio/wav';
        return { detail: 'Synthesized 24kHz WAV reference clip' };
      });

      if (sampleWavBase64) {
        await runCheck('transcribe-stt', 'Audio -> Text Transcription', async () => {
          const betaClient = getTtsGenAIClient(customKey);
          const defaultClient = getGenAIClient(customKey);
          const payload = {
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                { inlineData: { mimeType: 'audio/wav', data: sampleWavBase64 } },
                { text: 'Transcribe this audio accurately.' }
              ]
            }
          };
          let sttResp;
          try {
            sttResp = await betaClient.models.generateContent(payload);
          } catch (err) {
            const st = getHttpStatusFromError(err);
            if (st === 404 || String(err?.message || '').toLowerCase().includes('not found')) {
              sttResp = await defaultClient.models.generateContent(payload);
            } else {
              throw err;
            }
          }
          const transcript = String(sttResp.text || '').trim();
          if (!transcript) throw new Error('Empty transcription returned');
          previewSnippet = `Transcript: "${transcript}"`;
          return { detail: previewSnippet };
        });
      }
    } else if (modality === 'image') {
      await runCheck('image-gen', 'Image Synthesis (Paid Key)', async () => {
        const client = getGenAIClient(customKey);
        const imageModel = resolveGeminiModel(modelId);
        const imgConfig = imageModel === 'gemini-3.1-flash-lite-image'
          ? { imageConfig: { aspectRatio: '1:1' } }
          : { imageConfig: { aspectRatio: '1:1', imageSize: '1K' } };
        const resp = await client.models.generateContent({
          model: imageModel,
          contents: { parts: [{ text: 'Minimalist warm parchment notebook and brass fountain pen on a wooden desk, editorial illustration.' }] },
          config: imgConfig
        });
        const imgPart = (resp.candidates?.[0]?.content?.parts || []).find(p => p.inlineData?.data);
        if (!imgPart?.inlineData?.data) {
          throw new Error(`${imageModel} did not return image inlineData.`);
        }
        const mime = imgPart.inlineData.mimeType || 'image/png';
        previewImageDataUrl = `data:${mime};base64,${imgPart.inlineData.data}`;
        previewSnippet = `Generated ${mime} illustration (${Math.round(Buffer.from(imgPart.inlineData.data, 'base64').length / 1024)} KB)`;
        return { detail: previewSnippet };
      });
    } else if (modality === 'music') {
      await runCheck('music-gen', 'Lyria Audio Stream (Paid Key)', async () => {
        const client = getGenAIClient(customKey);
        const stream = await client.models.generateContentStream({
          model: modelId,
          contents: 'A 10-second gentle solo acoustic piano motif for quiet evening writing.'
        });
        const chunks = [];
        let mime = 'audio/mpeg';
        let lyrics = '';
        for await (const chunk of stream) {
          for (const part of chunk.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData?.data) {
              if (chunks.length === 0 && part.inlineData.mimeType) mime = part.inlineData.mimeType;
              chunks.push(Buffer.from(part.inlineData.data, 'base64'));
            }
            if (part.text) lyrics += part.text;
          }
        }
        if (chunks.length === 0) throw new Error(`${modelId} stream yielded no audio chunks.`);
        const audioBuf = Buffer.concat(chunks);
        previewAudioBase64 = audioBuf.toString('base64');
        previewAudioMime = mime;
        previewSnippet = `Streamed ${mime} track (${Math.round(audioBuf.length / 1024)} KB)`;
        return { detail: previewSnippet };
      });
    } else if (modality === 'video' || modality === 'world') {
      const targetPaidErr = new Error(
        modality === 'world'
          ? 'genie-4 runs real-time 720p WebRTC worlds via the Live Interactions API and requires a billing-enabled paid Gemini API key in Paid Session mode.'
          : 'gemini-omni-1.2-flash video generation runs via the Interactions API (ai.interactions.create) and requires a billing-enabled paid Gemini API key.'
      );
      targetPaidErr.status = 400;
      await runCheck(`${modality}-capability`, 'Paid Interactions Readiness', async () => {
        const client = getGenAIClient(customKey);
        if (!client.interactions) {
          throw new Error('Interactions client unavailable in current SDK instance.');
        }
        if (modality === 'video') {
          const interaction = await client.interactions.create({
            model: 'gemini-omni-1.2-flash',
            input: 'Gentle rain ripples on a stone pond at dusk, 2 second loop.'
          });
          previewSnippet = `Interaction created: ${interaction?.id || 'accepted'}`;
          return { detail: previewSnippet };
        }
        throw targetPaidErr;
      });
    } else {
      // Standard Text Writing Suite (Grammar JSON, Paraphrase JSON, Drafting, Chat Context Recall)
      await runCheck('grammar', 'Grammar JSON', async () => {
        const r = await executeUnifiedModelPrompt({
          modelId,
          prompt: `Identify spelling and grammar mistakes in this sentence and return ONLY a JSON array of objects with keys "original", "suggestion", "type", "explanation". Sentence: "Their going to the library untill tomorrow morning, wich caused a seperate delay."`,
          systemInstruction: 'Return ONLY a raw JSON array. No prose or markdown.',
          temperature: 0.1,
          maxTokens: 320,
          customKey,
          customBaseUrl,
          customModel,
          allowPollinationsFallback: isArena ? false : allowPollinationsFallback,
          allowGeminiFailover: false,
          thinkingLevel: ThinkingLevel.LOW
        });
        const parsed = parseJsonPayloadLoose(r.text);
        if (!Array.isArray(parsed) || parsed.length === 0 || !parsed[0]?.original || !parsed[0]?.suggestion) {
          throw new Error(`Invalid grammar JSON output: ${String(r.text || '').slice(0, 120)}`);
        }
        return {
          ...r,
          detail: `Detected ${parsed.length} fixes (${parsed[0].original} -> ${parsed[0].suggestion})`
        };
      });

      const firstFailedFatal = checks[0]?.status === 'failed' && [401, 402, 403, 404, 410, 429].includes(topStatus);
      if (!firstFailedFatal) {
        await runCheck('paraphrase', 'Paraphrase JSON', async () => {
          const r = await executeUnifiedModelPrompt({
            modelId,
            prompt: `Rewrite "The cold wind blew through the quiet empty street." in 2 distinct literary ways. Return ONLY valid JSON matching {"alternatives":[{"text":"...","label":"...","fitScore":95}]}.`,
            systemInstruction: 'Return ONLY valid JSON.',
            temperature: 0.5,
            maxTokens: 360,
            customKey,
            customBaseUrl,
            customModel,
            allowPollinationsFallback: isArena ? false : allowPollinationsFallback,
            allowGeminiFailover: false,
            thinkingLevel: ThinkingLevel.LOW
          });
          const parsed = parseJsonPayloadLoose(r.text);
          if (!parsed || !Array.isArray(parsed.alternatives) || parsed.alternatives.length < 2 || !parsed.alternatives[0]?.text) {
            throw new Error(`Expected JSON with >= 2 alternatives, got: ${String(r.text || '').slice(0, 120)}`);
          }
          previewSnippet = String(parsed.alternatives[0].text).trim();
          return {
            ...r,
            detail: `${parsed.alternatives.length} rewrites ("${previewSnippet.slice(0, 56)}${previewSnippet.length > 56 ? '...' : ''}")`
          };
        });

        await runCheck('drafting', 'Prose Drafting', async () => {
          const r = await executeUnifiedModelPrompt({
            modelId,
            prompt: 'Continue this story scene in 2 vivid sentences: "Elena unlocked the brass observatory door as thunder rolled across the dark bay."',
            systemInstruction: 'Return only the 2 continuation sentences with no preamble.',
            temperature: 0.7,
            maxTokens: 220,
            customKey,
            customBaseUrl,
            customModel,
            allowPollinationsFallback: isArena ? false : allowPollinationsFallback,
            allowGeminiFailover: false,
            thinkingLevel: ThinkingLevel.LOW
          });
          const clean = String(r.text || '').trim();
          if (clean.length < 25) {
            throw new Error('Drafting output too short');
          }
          if (!previewSnippet) previewSnippet = clean;
          return {
            ...r,
            detail: `${clean.split(/\s+/).length} words generated`
          };
        });

        await runCheck('chat', 'Chat Recall', async () => {
          const r = await executeUnifiedModelPrompt({
            modelId,
            prompt: 'What was the secret vault code I mentioned earlier?',
            systemInstruction: 'Answer concisely using only the provided conversation history.',
            temperature: 0.1,
            maxTokens: 120,
            customKey,
            customBaseUrl,
            customModel,
            allowPollinationsFallback: isArena ? false : allowPollinationsFallback,
            allowGeminiFailover: false,
            messagesOverride: [
              { role: 'user', content: 'Remember this detail for our chapter: the secret vault code is ALBATROSS-7.' },
              { role: 'assistant', content: 'Understood, I will remember ALBATROSS-7 as the secret vault code.' },
              { role: 'user', content: 'What was the secret vault code?' }
            ]
          });
          const clean = String(r.text || '').trim();
          if (!clean.toUpperCase().includes('ALBATROSS-7')) {
            throw new Error(`Context recall mismatch: "${clean.slice(0, 100)}"`);
          }
          return {
            ...r,
            detail: 'Recalled "ALBATROSS-7" accurately across turns'
          };
        });
      }
    }

    const totalLatencyMs = Math.max(1, Date.now() - suiteStart);
    const passedCount = checks.filter(c => c.status === 'passed').length;
    const degradedCount = checks.filter(c => c.status === 'degraded').length;
    const failedCount = checks.filter(c => c.status === 'failed').length;

    let overallStatus = 'failed';
    if (failedCount === 0 && degradedCount === 0 && passedCount > 0) overallStatus = 'passed';
    else if (passedCount > 0 || degradedCount > 0) overallStatus = degradedCount > 0 || failedCount > 0 ? 'degraded' : 'passed';

    const suiteUsage = usageTotal.hasUsage
      ? {
          prompt_tokens: usageTotal.prompt_tokens,
          completion_tokens: usageTotal.completion_tokens,
          reasoning_tokens: usageTotal.reasoning_tokens,
          total_tokens: usageTotal.total_tokens,
          ...(usageTotal.hasExactCost ? { cost: usageTotal.cost } : {})
        }
      : undefined;

    const ok = overallStatus !== 'failed';
    return res.status(ok ? 200 : (topStatus >= 400 ? topStatus : 502)).json({
      ok,
      status: overallStatus,
      modelId,
      modality,
      totalLatencyMs,
      passedCount,
      degradedCount,
      failedCount,
      fallbackUsed,
      fallbackModelId,
      fallbackReason,
      routingMode,
      rawModelReported,
      usage: suiteUsage,
      retryAfterSec: topRetryAfterSec,
      cooldownRemainingSec: getPollinationsCooldownRemainingSec(),
      snippet: previewSnippet,
      audioBase64: previewAudioBase64,
      audioMimeType: previewAudioMime,
      imageDataUrl: previewImageDataUrl,
      error: overallStatus === 'passed' ? undefined : (topError || fallbackReason || (failedCount > 0 ? `${failedCount} check(s) failed` : undefined)),
      checks
    });
  } catch (err) {
    const totalLatencyMs = Math.max(1, Date.now() - suiteStart);
    const cleanErr = formatAiError(err);
    const status = getHttpStatusFromError(err);
    return res.status(status >= 400 ? status : 502).json({
      ok: false,
      status: 'failed',
      modelId,
      modality,
      totalLatencyMs,
      passedCount: 0,
      degradedCount: 0,
      failedCount: checks.length || 1,
      retryAfterSec: err?.retryAfterSec,
      cooldownRemainingSec: getPollinationsCooldownRemainingSec(),
      error: cleanErr || 'Suite execution error',
      checks
    });
  }
});

// ==========================================
// REMOTE BACKUP ENDPOINTS (Google Drive, OneDrive, Dropbox, MEGA, pCloud, Box, GitHub, S3, WebDAV, Custom HTTP, Webhooks)
// ==========================================
const crypto = require('crypto');
const pathModule = require('path');
const { Storage: MegaStorage } = require('megajs');

function sanitizeFilename(raw, fallback = 'eloqui-backup.json') {
  const base = pathModule.basename(String(raw || fallback)).replace(/[\r\n\0\/\\]/g, '_').trim();
  if (!base || base === '.' || base === '..') return fallback;
  return base.slice(0, 180);
}

function isPrivateOrBlockedHost(hostname) {
  const host = (hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // IPv4 literal check
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 loopback / link-local / ULA
  if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  return false;
}

function validateExternalUrl(rawUrl, options = {}) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL is required');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are supported');
  }
  if (!options.allowPrivate && isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error('Private, loopback, or metadata network addresses are not permitted');
  }
  return parsed;
}

function contentToBuffer(content, isBase64) {
  if (isBase64 && typeof content === 'string') {
    return Buffer.from(content, 'base64');
  }
  if (typeof content === 'string') {
    return Buffer.from(content, 'utf8');
  }
  return Buffer.from(JSON.stringify(content || {}, null, 2), 'utf8');
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function buildS3UrlValidated(endpoint, bucket, key, region = 'us-east-1') {
  const built = buildS3Url(endpoint, bucket, key, region);
  validateExternalUrl(built);
  return built;
}

// ------------------------------------------
// 3P OAuth Popup Flow (Dropbox & OneDrive)
// ------------------------------------------
const oauthPendingStates = new Map(); // state -> { provider, clientId, codeVerifier, redirectUri, createdAt }
const oauthHandoffCodes = new Map(); // handoffCode -> { provider, accessToken, expiresIn, createdAt }

function cleanupOAuthMaps() {
  const now = Date.now();
  for (const [k, v] of oauthPendingStates.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) oauthPendingStates.delete(k);
  }
  for (const [k, v] of oauthHandoffCodes.entries()) {
    if (now - v.createdAt > 2 * 60 * 1000) oauthHandoffCodes.delete(k);
  }
}

function getOAuthRedirectUri(req) {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl) {
    return `${envAppUrl}/auth/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}/auth/callback`;
}

apiRouter.get('/oauth/:provider/url', (req, res) => {
  try {
    cleanupOAuthMaps();
    const provider = String(req.params.provider || '').toLowerCase();
    const customClientId = String(req.query.clientId || '').trim();
    const redirectUri = getOAuthRedirectUri(req);

    if (provider !== 'dropbox' && provider !== 'onedrive') {
      return res.status(400).json({ ok: false, error: `Unsupported OAuth provider "${provider}"` });
    }

    const clientId =
      customClientId ||
      (provider === 'dropbox' ? process.env.DROPBOX_CLIENT_ID : process.env.ONEDRIVE_CLIENT_ID) ||
      '';

    if (!clientId) {
      return res.status(400).json({
        ok: false,
        needsClientId: true,
        redirectUri,
        error:
          provider === 'dropbox'
            ? 'Enter your Dropbox App Key (Client ID) or set DROPBOX_CLIENT_ID in environment secrets, or paste a generated Dropbox access token directly.'
            : 'Enter your Microsoft Azure App Client ID or set ONEDRIVE_CLIENT_ID in environment secrets, or paste a OneDrive access token directly.'
      });
    }

    const state = crypto.randomBytes(20).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    oauthPendingStates.set(state, {
      provider,
      clientId,
      codeVerifier,
      redirectUri,
      createdAt: Date.now()
    });

    let authUrl = '';
    if (provider === 'dropbox') {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        token_access_type: 'online'
      });
      authUrl = `https://www.dropbox.com/oauth2/authorize?${params.toString()}`;
    } else {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        response_mode: 'query',
        scope: 'Files.ReadWrite.All User.Read',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256'
      });
      authUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
    }

    return res.json({ ok: true, url: authUrl, redirectUri });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Failed to build OAuth URL' });
  }
});

async function oauthCallbackHandler(req, res) {
  cleanupOAuthMaps();
  const escapeHtml = (val) =>
    String(val || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const sendPopupResult = (payload, status = 200) => {
    const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
    const msg = payload.ok
      ? 'Authentication successful. You can close this window.'
      : escapeHtml(payload.error || 'Authentication failed.');
    return res.status(status).send(`<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>Eloqui Storage Connection</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; color: #1f2937;">
    <p>${msg}</p>
    <script>
      (function () {
        var data = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(data, '*');
          if (data.ok) window.close();
        }
      })();
    </script>
  </body>
</html>`);
  };

  try {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const oauthErr = String(req.query.error_description || req.query.error || '');

    if (oauthErr) {
      return sendPopupResult({ type: 'OAUTH_AUTH_ERROR', ok: false, error: oauthErr }, 400);
    }
    if (!code || !state) {
      return sendPopupResult({ type: 'OAUTH_AUTH_ERROR', ok: false, error: 'Missing authorization code or state' }, 400);
    }

    const pending = oauthPendingStates.get(state);
    oauthPendingStates.delete(state);
    if (!pending) {
      return sendPopupResult({ type: 'OAUTH_AUTH_ERROR', ok: false, error: 'Invalid or expired OAuth state' }, 400);
    }

    const { provider, clientId, codeVerifier, redirectUri } = pending;
    const tokenEndpoint =
      provider === 'dropbox'
        ? 'https://api.dropboxapi.com/oauth2/token'
        : 'https://login.microsoftonline.com/common/oauth2/v2.0/token';

    const form = new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier
    });

    const clientSecret =
      provider === 'dropbox' ? process.env.DROPBOX_CLIENT_SECRET : process.env.ONEDRIVE_CLIENT_SECRET;
    if (clientSecret && clientSecret.trim()) {
      form.set('client_secret', clientSecret.trim());
    }

    const tokenRes = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    const tokenData = await tokenRes.json();

    if (!tokenRes.ok || !tokenData.access_token) {
      return sendPopupResult(
        {
          type: 'OAUTH_AUTH_ERROR',
          ok: false,
          provider,
          error: tokenData.error_description || tokenData.error || 'Token exchange failed'
        },
        400
      );
    }

    const handoffCode = crypto.randomBytes(24).toString('hex');
    oauthHandoffCodes.set(handoffCode, {
      provider,
      accessToken: tokenData.access_token,
      expiresIn: tokenData.expires_in || 3600,
      createdAt: Date.now()
    });

    return sendPopupResult({
      type: 'OAUTH_AUTH_SUCCESS',
      ok: true,
      provider,
      handoffCode
    });
  } catch (err) {
    return sendPopupResult({ type: 'OAUTH_AUTH_ERROR', ok: false, error: err.message || 'OAuth callback failure' }, 500);
  }
}

apiRouter.post('/oauth/exchange', (req, res) => {
  cleanupOAuthMaps();
  const handoffCode = String(req.body?.handoffCode || '').trim();
  if (!handoffCode) {
    return res.status(400).json({ ok: false, error: 'Missing handoff code' });
  }
  const entry = oauthHandoffCodes.get(handoffCode);
  oauthHandoffCodes.delete(handoffCode);
  if (!entry) {
    return res.status(404).json({ ok: false, error: 'OAuth handoff code expired or invalid' });
  }
  return res.json({
    ok: true,
    provider: entry.provider,
    accessToken: entry.accessToken,
    expiresIn: entry.expiresIn
  });
});

// 1. Connection Test Endpoint
apiRouter.post('/backup/remote/test-connection', async (req, res) => {
  try {
    const { remoteType, config = {} } = req.body || {};
    if (!remoteType) {
      return res.status(400).json({ ok: false, error: 'Missing remoteType' });
    }
    const bearerToken = extractBearerToken(req);

    if (remoteType === 'google_drive') {
      if (!bearerToken) {
        return res.status(401).json({ ok: false, error: 'Google Drive session is not connected. Sign in with Google Drive permission first.' });
      }
      const aboutRes = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress),storageQuota', {
        headers: { Authorization: `Bearer ${bearerToken}` }
      });
      if (!aboutRes.ok) {
        const errText = await aboutRes.text();
        return res.status(aboutRes.status).json({ ok: false, error: `Google Drive error (${aboutRes.status}): ${errText.substring(0, 220)}` });
      }
      const aboutData = await aboutRes.json();
      return res.json({
        ok: true,
        message: `Connected to Google Drive (${aboutData.user?.emailAddress || aboutData.user?.displayName || 'Authorized'})`
      });
    }

    if (remoteType === 'onedrive') {
      if (!bearerToken) {
        return res.status(401).json({ ok: false, error: 'OneDrive is not connected in this session. Connect via OAuth or enter an access token.' });
      }
      const odRes = await fetch('https://graph.microsoft.com/v1.0/me/drive', {
        headers: { Authorization: `Bearer ${bearerToken}` }
      });
      if (!odRes.ok) {
        const errText = await odRes.text();
        return res.status(odRes.status).json({ ok: false, error: `OneDrive error (${odRes.status}): ${errText.substring(0, 220)}` });
      }
      const odData = await odRes.json();
      return res.json({
        ok: true,
        message: `Connected to OneDrive (${odData.owner?.user?.displayName || odData.driveType || 'Personal'})`
      });
    }

    if (remoteType === 'dropbox') {
      if (!bearerToken) {
        return res.status(401).json({ ok: false, error: 'Dropbox is not connected in this session. Connect via OAuth or enter an access token.' });
      }
      const dbxRes = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearerToken}` }
      });
      if (!dbxRes.ok) {
        const errText = await dbxRes.text();
        return res.status(dbxRes.status).json({ ok: false, error: `Dropbox error (${dbxRes.status}): ${errText.substring(0, 220)}` });
      }
      const dbxData = await dbxRes.json();
      return res.json({
        ok: true,
        message: `Connected to Dropbox (${dbxData.email || dbxData.name?.display_name || 'Account verified'})`
      });
    }

    if (remoteType === 'mega') {
      const { email, password } = config;
      if (!email || !password) {
        return res.status(400).json({ ok: false, error: 'MEGA email and session password are required.' });
      }
      const storage = new MegaStorage({ email: String(email).trim(), password: String(password), autologin: true });
      try {
        await storage.ready;
        const info = await storage.getAccountInfo();
        const usedGb = ((info?.spaceUsed || 0) / (1024 ** 3)).toFixed(2);
        const totalGb = ((info?.spaceTotal || 0) / (1024 ** 3)).toFixed(1);
        return res.json({
          ok: true,
          message: `Connected to MEGA (${email.trim()}) — ${usedGb} GB / ${totalGb} GB used`
        });
      } finally {
        try { storage.close(); } catch {}
      }
    }

    if (remoteType === 'pcloud') {
      const token = bearerToken || String(config.accessToken || '').trim();
      if (!token) return res.status(401).json({ ok: false, error: 'pCloud access token is required.' });
      const host = config.region === 'eu' ? 'https://eapi.pcloud.com' : 'https://api.pcloud.com';
      const pcRes = await fetch(`${host}/userinfo`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const pcData = await pcRes.json();
      if (!pcRes.ok || pcData.error) {
        return res.status(400).json({ ok: false, error: pcData.error || `pCloud error HTTP ${pcRes.status}` });
      }
      return res.json({ ok: true, message: `Connected to pCloud (${pcData.email || 'Authorized'})` });
    }

    if (remoteType === 'box') {
      const token = bearerToken || String(config.accessToken || '').trim();
      if (!token) return res.status(401).json({ ok: false, error: 'Box access token is required.' });
      const boxRes = await fetch('https://api.box.com/2.0/users/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!boxRes.ok) {
        const errText = await boxRes.text();
        return res.status(boxRes.status).json({ ok: false, error: `Box error (${boxRes.status}): ${errText.substring(0, 220)}` });
      }
      const boxData = await boxRes.json();
      return res.json({ ok: true, message: `Connected to Box (${boxData.login || boxData.name || 'Verified'})` });
    }

    if (remoteType === 'custom_http') {
      const { endpointUrl } = config;
      const parsed = validateExternalUrl(endpointUrl);
      const testUrl = parsed.toString().replace(/\{filename\}|%7Bfilename%7D/g, 'eloqui-ping.json');
      const headers = { 'User-Agent': 'Eloqui-Backup-Engine' };
      if (config.authType === 'bearer' && config.authToken) {
        headers['Authorization'] = `Bearer ${String(config.authToken).trim()}`;
      } else if (config.authType === 'basic' && config.username) {
        headers['Authorization'] = `Basic ${Buffer.from(`${config.username}:${config.password || ''}`).toString('base64')}`;
      } else if (config.authType === 'header' && config.customHeaderName && config.authToken) {
        headers[String(config.customHeaderName).trim()] = String(config.authToken).trim();
      }
      const headRes = await fetch(testUrl, { method: 'HEAD', headers });
      if (headRes.status < 500) {
        return res.json({ ok: true, message: `Custom endpoint reachable (HTTP ${headRes.status})` });
      }
      return res.status(headRes.status).json({ ok: false, error: `Endpoint returned HTTP ${headRes.status}` });
    }

    if (remoteType === 'github') {
      const { token, owner, repo, isGist, gistId } = config;
      if (!token) return res.status(400).json({ ok: false, error: 'GitHub Personal Access Token is required' });
      
      if (isGist) {
        const url = gistId ? `https://api.github.com/gists/${encodeURIComponent(gistId)}` : 'https://api.github.com/gists?per_page=1';
        const ghRes = await fetch(url, {
          headers: {
            'Authorization': `Bearer ${token.trim()}`,
            'User-Agent': 'Eloqui-Backup-Engine',
            'Accept': 'application/vnd.github.v3+json'
          }
        });
        if (!ghRes.ok) {
          const errText = await ghRes.text();
          return res.status(ghRes.status).json({ ok: false, error: `GitHub Gist error (${ghRes.status}): ${errText}` });
        }
        const data = await ghRes.json();
        return res.json({ ok: true, message: 'GitHub Gist connection verified successfully', details: { id: data.id || 'Gists Accessible' } });
      } else {
        if (!owner || !repo) return res.status(400).json({ ok: false, error: 'Repository owner and name are required' });
        const ghRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}`, {
          headers: {
            'Authorization': `Bearer ${token.trim()}`,
            'User-Agent': 'Eloqui-Backup-Engine',
            'Accept': 'application/vnd.github.v3+json'
          }
        });
        if (!ghRes.ok) {
          const errText = await ghRes.text();
          return res.status(ghRes.status).json({ ok: false, error: `GitHub Repository error (${ghRes.status}): ${errText}` });
        }
        const repoData = await ghRes.json();
        return res.json({ ok: true, message: `Connected to repository ${repoData.full_name}`, details: { defaultBranch: repoData.default_branch, permissions: repoData.permissions } });
      }
    }

    if (remoteType === 'webdav') {
      const { serverUrl, username, password, token } = config;
      if (!serverUrl) return res.status(400).json({ ok: false, error: 'WebDAV server URL is required' });
      
      const headers = { 'User-Agent': 'Eloqui-Backup-Engine' };
      if (token) {
        headers['Authorization'] = `Bearer ${token.trim()}`;
      } else if (username && password) {
        const credentials = Buffer.from(`${username.trim()}:${password.trim()}`).toString('base64');
        headers['Authorization'] = `Basic ${credentials}`;
      }

      validateExternalUrl(serverUrl.trim());
      // Check server using PROPFIND or OPTIONS
      const davRes = await fetch(serverUrl.trim(), {
        method: 'OPTIONS',
        headers
      });

      if (davRes.ok || davRes.status === 207 || davRes.status === 405 || davRes.status === 200) {
        return res.json({ ok: true, message: `WebDAV server connected (HTTP ${davRes.status})` });
      } else {
        const errText = await davRes.text();
        return res.status(davRes.status).json({ ok: false, error: `WebDAV check returned HTTP ${davRes.status}: ${errText.substring(0, 300)}` });
      }
    }

    if (remoteType === 's3') {
      const { endpoint, region = 'us-east-1', bucket, accessKeyId, secretAccessKey } = config;
      if (!bucket || !accessKeyId || !secretAccessKey) {
        return res.status(400).json({ ok: false, error: 'Bucket, Access Key ID, and Secret Access Key are required' });
      }
      
      // Perform S3 HEAD bucket or list query
      const s3Url = buildS3UrlValidated(endpoint, bucket, '', region);
      const urlObj = new URL(s3Url);
      const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const dateStamp = amzDate.substring(0, 8);
      const payloadHash = crypto.createHash('sha256').update('').digest('hex');

      const canonicalHeaders = `host:${urlObj.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
      const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
      const canonicalRequest = `HEAD\n${urlObj.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

      const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
      const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
      const signingKey = getS3SigningKey(secretAccessKey.trim(), dateStamp, region, 's3');
      const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

      const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId.trim()}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

      const s3Res = await fetch(s3Url, {
        method: 'HEAD',
        headers: {
          'Host': urlObj.host,
          'x-amz-content-sha256': payloadHash,
          'x-amz-date': amzDate,
          'Authorization': authHeader
        }
      });

      if (s3Res.ok || s3Res.status === 200 || s3Res.status === 204) {
        return res.json({ ok: true, message: `Connected to S3 bucket "${bucket}" successfully!` });
      } else {
        return res.status(s3Res.status).json({ ok: false, error: `S3 returned HTTP ${s3Res.status} on bucket check` });
      }
    }

    if (remoteType === 'webhook') {
      const { endpointUrl, method = 'POST', secret } = config;
      if (!endpointUrl) return res.status(400).json({ ok: false, error: 'Webhook URL is required' });

      const pingBody = JSON.stringify({
        event: 'eloqui_ping',
        timestamp: new Date().toISOString(),
        message: 'Eloqui connection test verification'
      });

      const headers = {
        'Content-Type': 'application/json',
        'User-Agent': 'Eloqui-Backup-Engine',
        'X-Eloqui-Event': 'ping'
      };

      if (secret) {
        const sig = crypto.createHmac('sha256', secret.trim()).update(pingBody).digest('hex');
        headers['X-Eloqui-Signature'] = `sha256=${sig}`;
      }

      validateExternalUrl(endpointUrl.trim());
      const whRes = await fetch(endpointUrl.trim(), {
        method: method.toUpperCase(),
        headers,
        body: pingBody
      });

      if (whRes.ok) {
        return res.json({ ok: true, message: `Webhook responded with HTTP ${whRes.status} OK` });
      } else {
        const errText = await whRes.text();
        return res.status(whRes.status).json({ ok: false, error: `Webhook returned HTTP ${whRes.status}: ${errText.substring(0, 200)}` });
      }
    }

    return res.status(400).json({ ok: false, error: `Unsupported remote type "${remoteType}"` });
  } catch (err) {
    console.error('Test connection error:', err);
    return res.status(500).json({ ok: false, error: err.message || 'Internal connection test failure' });
  }
});

// Helper for S3 URL resolution
function buildS3Url(endpoint, bucket, key, region = 'us-east-1') {
  const cleanKey = key.replace(/^\/+/, '');
  if (endpoint && endpoint.trim()) {
    let cleanEndpoint = endpoint.trim().replace(/\/+$/, '');
    if (!cleanEndpoint.startsWith('http://') && !cleanEndpoint.startsWith('https://')) {
      cleanEndpoint = 'https://' + cleanEndpoint;
    }
    // Check if endpoint already includes bucket or if path-style
    const url = new URL(cleanEndpoint);
    if (url.hostname.includes(bucket)) {
      return `${cleanEndpoint}/${cleanKey}`;
    }
    return `${cleanEndpoint}/${encodeURIComponent(bucket)}/${cleanKey}`;
  }
  // Standard AWS S3
  return `https://${encodeURIComponent(bucket)}.s3.${region}.amazonaws.com/${cleanKey}`;
}

function getS3SigningKey(key, dateStamp, regionName, serviceName) {
  const kDate = crypto.createHmac('sha256', 'AWS4' + key).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(regionName).digest();
  const kService = crypto.createHmac('sha256', kRegion).update(serviceName).digest();
  return crypto.createHmac('sha256', kService).update('aws4_request').digest();
}

// 2. GitHub Remote Upload (Repo or Gist)
apiRouter.post('/backup/remote/github', async (req, res) => {
  try {
    const { token, owner, repo, branch = 'main', path = 'backups', filename, content, commitMessage, isGist, gistId, description } = req.body || {};
    if (!token) return res.status(400).json({ ok: false, error: 'GitHub token required' });
    if (!filename || content === undefined) return res.status(400).json({ ok: false, error: 'Filename and content required' });

    if (isGist) {
      // Gist Backup
      const gistPayload = {
        description: description || `Eloqui Sovereign Vault Backup - ${new Date().toISOString()}`,
        public: false,
        files: {
          [filename]: {
            content: typeof content === 'string' ? content : JSON.stringify(content, null, 2)
          }
        }
      };

      const url = gistId ? `https://api.github.com/gists/${encodeURIComponent(gistId)}` : 'https://api.github.com/gists';
      const method = gistId ? 'PATCH' : 'POST';

      const ghRes = await fetch(url, {
        method,
        headers: {
          'Authorization': `Bearer ${token.trim()}`,
          'User-Agent': 'Eloqui-Backup-Engine',
          'Content-Type': 'application/json',
          'Accept': 'application/vnd.github.v3+json'
        },
        body: JSON.stringify(gistPayload)
      });

      if (!ghRes.ok) {
        const errText = await ghRes.text();
        return res.status(ghRes.status).json({ ok: false, error: `GitHub Gist error: ${errText}` });
      }

      const gistData = await ghRes.json();
      return res.json({
        ok: true,
        message: 'Gist backup saved successfully',
        gistId: gistData.id,
        htmlUrl: gistData.html_url,
        filename
      });
    } else {
      // Repository Commit
      if (!owner || !repo) return res.status(400).json({ ok: false, error: 'Owner and repo required for repo backup' });
      const cleanPath = path ? path.replace(/^\/+|\/+$/g, '') : 'backups';
      const filePath = cleanPath ? `${cleanPath}/${filename}` : filename;
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${filePath}`;

      const headers = {
        'Authorization': `Bearer ${token.trim()}`,
        'User-Agent': 'Eloqui-Backup-Engine',
        'Accept': 'application/vnd.github.v3+json'
      };

      // Check if file already exists to obtain its SHA (for update)
      let sha = undefined;
      const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch.trim())}`, { headers });
      if (checkRes.ok) {
        const fileData = await checkRes.json();
        sha = fileData.sha;
      }

      // Convert content to base64 if not already
      let base64Content = '';
      if (typeof content === 'string') {
        // If content is already base64 (e.g. for binary ZIP), use as is or buffer
        if (req.body.isBase64) {
          base64Content = content;
        } else {
          base64Content = Buffer.from(content, 'utf8').toString('base64');
        }
      } else {
        base64Content = Buffer.from(JSON.stringify(content, null, 2), 'utf8').toString('base64');
      }

      const putBody = {
        message: commitMessage || `Automated Eloqui backup: ${filename} [${new Date().toISOString()}]`,
        content: base64Content,
        branch: branch.trim()
      };
      if (sha) {
        putBody.sha = sha;
      }

      const putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(putBody)
      });

      if (!putRes.ok) {
        const errText = await putRes.text();
        return res.status(putRes.status).json({ ok: false, error: `GitHub Commit error: ${errText}` });
      }

      const commitData = await putRes.json();
      return res.json({
        ok: true,
        message: `Committed ${filename} to ${owner}/${repo} on branch ${branch}`,
        commitSha: commitData.commit?.sha,
        htmlUrl: commitData.content?.html_url || `https://github.com/${owner}/${repo}/blob/${branch}/${filePath}`,
        filePath
      });
    }
  } catch (err) {
    console.error('GitHub backup error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 3. S3 / S3-Compatible Remote Upload
apiRouter.post('/backup/remote/s3', async (req, res) => {
  try {
    const { endpoint, region = 'us-east-1', bucket, accessKeyId, secretAccessKey, prefix = 'eloqui-backups', filename, content, isBase64, contentType = 'application/json' } = req.body || {};
    if (!bucket || !accessKeyId || !secretAccessKey || !filename) {
      return res.status(400).json({ ok: false, error: 'Missing required S3 credentials, bucket, or filename' });
    }

    const cleanPrefix = prefix ? prefix.replace(/^\/+|\/+$/g, '') : '';
    const safeName = sanitizeFilename(filename);
    const key = cleanPrefix ? `${cleanPrefix}/${safeName}` : safeName;

    // Buffer conversion
    const buffer = contentToBuffer(content, isBase64);

    const s3Url = buildS3UrlValidated(endpoint, bucket, key, region);
    const urlObj = new URL(s3Url);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.substring(0, 8);
    const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');

    const canonicalHeaders = `content-length:${buffer.length}\ncontent-type:${contentType}\nhost:${urlObj.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'content-length;content-type;host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = `PUT\n${urlObj.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
    const signingKey = getS3SigningKey(secretAccessKey.trim(), dateStamp, region, 's3');
    const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId.trim()}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const s3Res = await fetch(s3Url, {
      method: 'PUT',
      headers: {
        'Host': urlObj.host,
        'Content-Type': contentType,
        'Content-Length': buffer.length.toString(),
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        'Authorization': authHeader
      },
      body: buffer
    });

    if (s3Res.ok || s3Res.status === 200 || s3Res.status === 201) {
      return res.json({
        ok: true,
        message: `Successfully uploaded ${filename} to ${bucket}/${key}`,
        key,
        bucket,
        etag: s3Res.headers.get('etag'),
        location: s3Url
      });
    } else {
      const errText = await s3Res.text();
      return res.status(s3Res.status).json({ ok: false, error: `S3 upload failed (${s3Res.status}): ${errText}` });
    }
  } catch (err) {
    console.error('S3 backup error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 4. WebDAV / Nextcloud Remote Upload
apiRouter.post('/backup/remote/webdav', async (req, res) => {
  try {
    const { serverUrl, username, password, token, path = 'Backups/Eloqui', filename, content, isBase64, contentType = 'application/octet-stream' } = req.body || {};
    if (!serverUrl || !filename) {
      return res.status(400).json({ ok: false, error: 'Server URL and filename are required' });
    }

    let buffer;
    if (isBase64) {
      buffer = Buffer.from(content, 'base64');
    } else if (typeof content === 'string') {
      buffer = Buffer.from(content, 'utf8');
    } else {
      buffer = Buffer.from(JSON.stringify(content, null, 2), 'utf8');
    }

    validateExternalUrl(serverUrl.trim());
    const safeName = sanitizeFilename(filename);
    const cleanBase = serverUrl.trim().replace(/\/+$/, '');
    const cleanPath = path ? path.replace(/^\/+|\/+$/g, '') : '';
    const fileUrl = cleanPath ? `${cleanBase}/${cleanPath}/${encodeURIComponent(safeName)}` : `${cleanBase}/${encodeURIComponent(safeName)}`;

    const headers = {
      'User-Agent': 'Eloqui-Backup-Engine',
      'Content-Type': contentType,
      'Content-Length': buffer.length.toString()
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token.trim()}`;
    } else if (username && password) {
      const credentials = Buffer.from(`${username.trim()}:${password.trim()}`).toString('base64');
      headers['Authorization'] = `Basic ${credentials}`;
    }

    const davRes = await fetch(fileUrl, {
      method: 'PUT',
      headers,
      body: buffer
    });

    if (davRes.ok || davRes.status === 201 || davRes.status === 204 || davRes.status === 200) {
      return res.json({
        ok: true,
        message: `Successfully uploaded ${filename} via WebDAV`,
        url: fileUrl,
        path: `${cleanPath}/${filename}`
      });
    } else {
      const errText = await davRes.text();
      return res.status(davRes.status).json({ ok: false, error: `WebDAV upload error (${davRes.status}): ${errText.substring(0, 300)}` });
    }
  } catch (err) {
    console.error('WebDAV upload error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5. Custom Webhook Remote Upload
apiRouter.post('/backup/remote/webhook', async (req, res) => {
  try {
    const { endpointUrl, method = 'POST', headers = {}, secret, payload, filename } = req.body || {};
    if (!endpointUrl) return res.status(400).json({ ok: false, error: 'Endpoint URL required' });

    const bodyString = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const reqHeaders = {
      'Content-Type': 'application/json',
      'User-Agent': 'Eloqui-Backup-Engine',
      'X-Eloqui-Backup': 'true',
      'X-Eloqui-Filename': filename || 'backup.json',
      'X-Eloqui-Timestamp': new Date().toISOString(),
      ...headers
    };

    if (secret) {
      const sig = crypto.createHmac('sha256', secret.trim()).update(bodyString).digest('hex');
      reqHeaders['X-Eloqui-Signature'] = `sha256=${sig}`;
    }

    validateExternalUrl(endpointUrl.trim());
    const whRes = await fetch(endpointUrl.trim(), {
      method: method.toUpperCase(),
      headers: reqHeaders,
      body: bodyString
    });

    const respText = await whRes.text();
    if (whRes.ok) {
      return res.json({
        ok: true,
        message: `Webhook received payload with status ${whRes.status}`,
        statusCode: whRes.status,
        response: respText.substring(0, 300)
      });
    } else {
      return res.status(whRes.status).json({
        ok: false,
        error: `Webhook returned status ${whRes.status}: ${respText.substring(0, 300)}`
      });
    }
  } catch (err) {
    console.error('Webhook backup error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5b. Google Drive Remote (Upload, List, Download, Delete)
async function getOrCreateGoogleDriveFolder(token, folderName) {
  const safeFolder = String(folderName || 'Eloqui Backups').replace(/['\\]/g, '').trim() || 'Eloqui Backups';
  const q = `mimeType='application/vnd.google-apps.folder' and name='${safeFolder}' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!searchRes.ok) {
    const errText = await searchRes.text();
    throw new Error(`Google Drive folder lookup failed (${searchRes.status}): ${errText.substring(0, 200)}`);
  }
  const searchData = await searchRes.json();
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: safeFolder,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Drive folder creation failed (${createRes.status}): ${errText.substring(0, 200)}`);
  }
  const folder = await createRes.json();
  return folder.id;
}

apiRouter.post('/backup/remote/google-drive', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Google Drive authorization required' });

    const { folderName = 'Eloqui Backups', filename, content, isBase64, contentType = 'application/json', overwriteExisting = false } = req.body || {};
    if (!filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Filename and content are required' });
    }

    const safeName = sanitizeFilename(filename);
    const folderId = await getOrCreateGoogleDriveFolder(token, folderName);
    const buffer = contentToBuffer(content, isBase64);

    // Check if matching file already exists inside folder
    const escapedName = safeName.replace(/['\\]/g, '');
    const existingRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${folderId}' in parents and name='${escapedName}' and trashed=false`)}&fields=files(id,name,webViewLink)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const existingData = existingRes.ok ? await existingRes.json() : { files: [] };
    const existingFile = existingData.files?.[0];

    const boundary = `eloqui_${crypto.randomBytes(12).toString('hex')}`;
    const metadata = existingFile && overwriteExisting
      ? { name: safeName }
      : { name: safeName, parents: [folderId] };

    const pre = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      'utf8'
    );
    const post = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const multipartBody = Buffer.concat([pre, buffer, post]);

    const uploadUrl = existingFile && overwriteExisting
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFile.id)}?uploadType=multipart&fields=id,name,webViewLink,size`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size';

    const uploadRes = await fetch(uploadUrl, {
      method: existingFile && overwriteExisting ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': multipartBody.length.toString()
      },
      body: multipartBody
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      return res.status(uploadRes.status).json({ ok: false, error: `Google Drive upload failed (${uploadRes.status}): ${errText.substring(0, 240)}` });
    }
    const fileData = await uploadRes.json();
    return res.json({
      ok: true,
      fileId: fileData.id,
      filename: fileData.name,
      htmlUrl: fileData.webViewLink || `https://drive.google.com/file/d/${fileData.id}/view`
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/backup/remote/google-drive/list', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Google Drive authorization required' });
    const folderName = String(req.query.folderName || 'Eloqui Backups');
    const folderId = await getOrCreateGoogleDriveFolder(token, folderName);
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,size,modifiedTime,webViewLink)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!listRes.ok) {
      const errText = await listRes.text();
      return res.status(listRes.status).json({ ok: false, error: `Google Drive list failed (${listRes.status}): ${errText.substring(0, 200)}` });
    }
    const data = await listRes.json();
    return res.json({
      ok: true,
      files: (data.files || []).map((f) => ({
        id: f.id,
        name: f.name,
        size: Number(f.size || 0),
        modifiedTime: f.modifiedTime,
        webUrl: f.webViewLink
      }))
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/backup/remote/google-drive/download', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Google Drive authorization required' });
    const fileId = String(req.body?.fileId || '').trim();
    if (!fileId) return res.status(400).json({ ok: false, error: 'fileId is required' });
    const dlRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!dlRes.ok) {
      const errText = await dlRes.text();
      return res.status(dlRes.status).json({ ok: false, error: `Google Drive download failed (${dlRes.status}): ${errText.substring(0, 200)}` });
    }
    const arrBuf = await dlRes.arrayBuffer();
    return res.json({ ok: true, contentBase64: Buffer.from(arrBuf).toString('base64') });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.delete('/backup/remote/google-drive/file/:fileId', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Google Drive authorization required' });
    const fileId = String(req.params.fileId || '').trim();
    if (!fileId) return res.status(400).json({ ok: false, error: 'fileId is required' });
    const delRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!delRes.ok && delRes.status !== 204) {
      const errText = await delRes.text();
      return res.status(delRes.status).json({ ok: false, error: `Google Drive delete failed (${delRes.status}): ${errText.substring(0, 200)}` });
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5c. Dropbox Remote (Upload, List, Download)
apiRouter.post('/backup/remote/dropbox', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Dropbox access token required' });

    const { folderPath = '/Eloqui Backups', filename, content, isBase64 } = req.body || {};
    if (!filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Filename and content are required' });
    }

    const safeName = sanitizeFilename(filename);
    const cleanFolder = '/' + String(folderPath || 'Eloqui Backups').replace(/^\/+|\/+$/g, '');
    const dropboxPath = cleanFolder === '/' ? `/${safeName}` : `${cleanFolder}/${safeName}`;
    const buffer = contentToBuffer(content, isBase64);

    const upRes = await fetch('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({
          path: dropboxPath,
          mode: 'overwrite',
          autorename: false,
          mute: true
        })
      },
      body: buffer
    });

    const upData = await upRes.json();
    if (!upRes.ok) {
      return res.status(upRes.status).json({ ok: false, error: upData.error_summary || `Dropbox upload failed (${upRes.status})` });
    }
    return res.json({
      ok: true,
      id: upData.id,
      path: upData.path_display,
      htmlUrl: `https://www.dropbox.com/home${encodeURI(upData.path_display || dropboxPath)}`
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/backup/remote/dropbox/list', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Dropbox access token required' });
    const cleanFolder = '/' + String(req.query.folderPath || 'Eloqui Backups').replace(/^\/+|\/+$/g, '');

    const listRes = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ path: cleanFolder === '/' ? '' : cleanFolder, recursive: false })
    });
    if (listRes.status === 409) {
      return res.json({ ok: true, files: [] });
    }
    const data = await listRes.json();
    if (!listRes.ok) {
      return res.status(listRes.status).json({ ok: false, error: data.error_summary || 'Dropbox list failed' });
    }
    const files = (data.entries || [])
      .filter((e) => e['.tag'] === 'file')
      .map((f) => ({
        id: f.path_lower || f.id,
        name: f.name,
        size: Number(f.size || 0),
        modifiedTime: f.server_modified
      }));
    return res.json({ ok: true, files });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/backup/remote/dropbox/download', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Dropbox access token required' });
    const filePath = String(req.body?.fileId || '').trim();
    if (!filePath) return res.status(400).json({ ok: false, error: 'Dropbox file path is required' });

    const dlRes = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Dropbox-API-Arg': JSON.stringify({ path: filePath })
      }
    });
    if (!dlRes.ok) {
      const errText = await dlRes.text();
      return res.status(dlRes.status).json({ ok: false, error: `Dropbox download failed (${dlRes.status}): ${errText.substring(0, 200)}` });
    }
    const arrBuf = await dlRes.arrayBuffer();
    return res.json({ ok: true, contentBase64: Buffer.from(arrBuf).toString('base64') });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5d. OneDrive Remote (Microsoft Graph Upload, List, Download)
apiRouter.post('/backup/remote/onedrive', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'OneDrive access token required' });

    const { folderPath = 'Eloqui Backups', filename, content, isBase64, contentType = 'application/octet-stream' } = req.body || {};
    if (!filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Filename and content are required' });
    }

    const safeName = sanitizeFilename(filename);
    const cleanFolder = String(folderPath || 'Eloqui Backups').replace(/^\/+|\/+$/g, '');
    const remotePath = cleanFolder ? `${cleanFolder}/${safeName}` : safeName;
    const encodedPath = remotePath.split('/').map(encodeURIComponent).join('/');
    const buffer = contentToBuffer(content, isBase64);

    const upRes = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${encodedPath}:/content`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType
      },
      body: buffer
    });
    const upData = await upRes.json();
    if (!upRes.ok) {
      return res.status(upRes.status).json({ ok: false, error: upData.error?.message || `OneDrive upload failed (${upRes.status})` });
    }
    return res.json({
      ok: true,
      id: upData.id,
      htmlUrl: upData.webUrl
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/backup/remote/onedrive/list', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'OneDrive access token required' });
    const cleanFolder = String(req.query.folderPath || 'Eloqui Backups').replace(/^\/+|\/+$/g, '');
    const encodedFolder = cleanFolder.split('/').map(encodeURIComponent).join('/');
    const url = cleanFolder
      ? `https://graph.microsoft.com/v1.0/me/drive/root:/${encodedFolder}:/children`
      : 'https://graph.microsoft.com/v1.0/me/drive/root/children';
    const listRes = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (listRes.status === 404) {
      return res.json({ ok: true, files: [] });
    }
    const data = await listRes.json();
    if (!listRes.ok) {
      return res.status(listRes.status).json({ ok: false, error: data.error?.message || 'OneDrive list failed' });
    }
    const files = (data.value || [])
      .filter((item) => item.file)
      .map((f) => ({
        id: f.id,
        name: f.name,
        size: Number(f.size || 0),
        modifiedTime: f.lastModifiedDateTime,
        webUrl: f.webUrl
      }));
    return res.json({ ok: true, files });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/backup/remote/onedrive/download', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ ok: false, error: 'OneDrive access token required' });
    const itemId = String(req.body?.fileId || '').trim();
    if (!itemId) return res.status(400).json({ ok: false, error: 'OneDrive item ID is required' });

    const dlRes = await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}/content`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!dlRes.ok) {
      const errText = await dlRes.text();
      return res.status(dlRes.status).json({ ok: false, error: `OneDrive download failed (${dlRes.status}): ${errText.substring(0, 200)}` });
    }
    const arrBuf = await dlRes.arrayBuffer();
    return res.json({ ok: true, contentBase64: Buffer.from(arrBuf).toString('base64') });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5e. MEGA Remote (Upload, List, Download via megajs)
async function getOrCreateMegaFolder(storage, folderName) {
  const cleanName = String(folderName || 'Eloqui Backups').replace(/[/\\]/g, '').trim() || 'Eloqui Backups';
  const existing = (storage.root.children || []).find((c) => c.directory && c.name === cleanName);
  if (existing) return existing;
  return await storage.mkdir(cleanName);
}

apiRouter.post('/backup/remote/mega', async (req, res) => {
  const { email, password, folderName = 'Eloqui Backups', filename, content, isBase64 } = req.body || {};
  if (!email || !password || !filename || content === undefined) {
    return res.status(400).json({ ok: false, error: 'MEGA email, password, filename, and content are required' });
  }
  const storage = new MegaStorage({ email: String(email).trim(), password: String(password), autologin: true });
  try {
    await storage.ready;
    const folder = await getOrCreateMegaFolder(storage, folderName);
    const safeName = sanitizeFilename(filename);
    const buffer = contentToBuffer(content, isBase64);
    const uploadedFile = await folder.upload({ name: safeName, size: buffer.length }, buffer).complete;
    return res.json({
      ok: true,
      fileId: uploadedFile.nodeId,
      filename: uploadedFile.name
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'MEGA upload failed' });
  } finally {
    try { storage.close(); } catch {}
  }
});

apiRouter.post('/backup/remote/mega/list', async (req, res) => {
  const { email, password, folderName = 'Eloqui Backups' } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ ok: false, error: 'MEGA email and password are required' });
  }
  const storage = new MegaStorage({ email: String(email).trim(), password: String(password), autologin: true });
  try {
    await storage.ready;
    const cleanName = String(folderName || 'Eloqui Backups').replace(/[/\\]/g, '').trim() || 'Eloqui Backups';
    const folder = (storage.root.children || []).find((c) => c.directory && c.name === cleanName);
    if (!folder) return res.json({ ok: true, files: [] });
    const files = (folder.children || [])
      .filter((c) => !c.directory)
      .map((f) => ({
        id: f.nodeId,
        name: f.name,
        size: Number(f.size || 0),
        modifiedTime: f.timestamp ? new Date(f.timestamp * 1000).toISOString() : undefined
      }));
    return res.json({ ok: true, files });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'MEGA list failed' });
  } finally {
    try { storage.close(); } catch {}
  }
});

apiRouter.post('/backup/remote/mega/download', async (req, res) => {
  const { email, password, fileId } = req.body || {};
  if (!email || !password || !fileId) {
    return res.status(400).json({ ok: false, error: 'MEGA credentials and fileId are required' });
  }
  const storage = new MegaStorage({ email: String(email).trim(), password: String(password), autologin: true });
  try {
    await storage.ready;
    const target = storage.files[String(fileId)];
    if (!target) {
      return res.status(404).json({ ok: false, error: 'MEGA file not found' });
    }
    const buffer = await target.downloadBuffer({});
    return res.json({ ok: true, contentBase64: buffer.toString('base64') });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'MEGA download failed' });
  } finally {
    try { storage.close(); } catch {}
  }
});

// 5f. pCloud Remote
apiRouter.post('/backup/remote/pcloud', async (req, res) => {
  try {
    const token = extractBearerToken(req) || String(req.body?.accessToken || '').trim();
    if (!token) return res.status(401).json({ ok: false, error: 'pCloud access token required' });
    const { region = 'us', folderPath = '/Eloqui Backups', filename, content, isBase64 } = req.body || {};
    if (!filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Filename and content are required' });
    }

    const host = region === 'eu' ? 'https://eapi.pcloud.com' : 'https://api.pcloud.com';
    const cleanPath = '/' + String(folderPath || 'Eloqui Backups').replace(/^\/+|\/+$/g, '');
    await fetch(`${host}/createfolderifnotexists?path=${encodeURIComponent(cleanPath)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    const safeName = sanitizeFilename(filename);
    const buffer = contentToBuffer(content, isBase64);
    const form = new FormData();
    form.append('path', cleanPath);
    form.append('filename', safeName);
    form.append('file', new Blob([buffer]), safeName);

    const upRes = await fetch(`${host}/uploadfile`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    const upData = await upRes.json();
    if (!upRes.ok || upData.error) {
      return res.status(400).json({ ok: false, error: upData.error || `pCloud upload failed (${upRes.status})` });
    }
    return res.json({
      ok: true,
      fileId: upData.fileids?.[0],
      path: `${cleanPath}/${safeName}`
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5g. Box Remote
apiRouter.post('/backup/remote/box', async (req, res) => {
  try {
    const token = extractBearerToken(req) || String(req.body?.accessToken || '').trim();
    if (!token) return res.status(401).json({ ok: false, error: 'Box access token required' });
    const { folderId = '0', filename, content, isBase64 } = req.body || {};
    if (!filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Filename and content are required' });
    }

    const safeName = sanitizeFilename(filename);
    const buffer = contentToBuffer(content, isBase64);
    const form = new FormData();
    form.append(
      'attributes',
      JSON.stringify({ name: safeName, parent: { id: String(folderId || '0').trim() } })
    );
    form.append('file', new Blob([buffer]), safeName);

    const upRes = await fetch('https://upload.box.com/api/2.0/files/content', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    const upData = await upRes.json();
    if (!upRes.ok) {
      return res.status(upRes.status).json({ ok: false, error: upData.message || `Box upload failed (${upRes.status})` });
    }
    const entry = upData.entries?.[0];
    return res.json({
      ok: true,
      fileId: entry?.id,
      htmlUrl: entry?.id ? `https://app.box.com/file/${entry.id}` : undefined
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 5h. Custom HTTP / REST Storage Remote
apiRouter.post('/backup/remote/custom-http', async (req, res) => {
  try {
    const {
      endpointUrl,
      method = 'PUT',
      authType = 'bearer',
      authToken,
      username,
      password,
      customHeaderName,
      customHeaders = {},
      filename,
      content,
      isBase64,
      contentType = 'application/json'
    } = req.body || {};

    if (!endpointUrl || !filename || content === undefined) {
      return res.status(400).json({ ok: false, error: 'Endpoint URL, filename, and content are required' });
    }

    const parsedBase = validateExternalUrl(endpointUrl);
    const safeName = sanitizeFilename(filename);
    const targetUrl = parsedBase.toString().includes('{filename}')
      ? parsedBase.toString().replace(/\{filename\}/g, encodeURIComponent(safeName))
      : parsedBase.toString().includes('%7Bfilename%7D')
        ? parsedBase.toString().replace(/%7Bfilename%7D/g, encodeURIComponent(safeName))
        : `${parsedBase.toString().replace(/\/+$/, '')}/${encodeURIComponent(safeName)}`;

    validateExternalUrl(targetUrl);
    const buffer = contentToBuffer(content, isBase64);

    const reqHeaders = {
      'User-Agent': 'Eloqui-Backup-Engine',
      'Content-Type': contentType,
      'X-Eloqui-Filename': safeName,
      ...(customHeaders && typeof customHeaders === 'object' ? customHeaders : {})
    };

    if (authType === 'bearer' && authToken) {
      reqHeaders['Authorization'] = `Bearer ${String(authToken).trim()}`;
    } else if (authType === 'basic' && username) {
      reqHeaders['Authorization'] = `Basic ${Buffer.from(`${username}:${password || ''}`).toString('base64')}`;
    } else if (authType === 'header' && customHeaderName && authToken) {
      reqHeaders[String(customHeaderName).trim()] = String(authToken).trim();
    }

    const httpMethod = String(method || 'PUT').toUpperCase() === 'POST' ? 'POST' : 'PUT';
    const upRes = await fetch(targetUrl, {
      method: httpMethod,
      headers: reqHeaders,
      body: buffer
    });

    const respText = await upRes.text();
    if (!upRes.ok) {
      return res.status(upRes.status).json({
        ok: false,
        error: `Custom endpoint returned HTTP ${upRes.status}: ${respText.substring(0, 240)}`
      });
    }
    return res.json({
      ok: true,
      url: targetUrl,
      statusCode: upRes.status,
      message: `Uploaded ${safeName} (HTTP ${upRes.status})`
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 6. AI Content Assistance API (Grammar Checking, Style Suggestions & Generative Drafting)
apiRouter.post('/ai/content-assist', async (req, res) => {
  try {
    const {
      action = 'grammar',
      text = '',
      prompt = '',
      stylePreset = 'vivid',
      contextBefore = '',
      contextAfter = '',
      documentTitle = '',
      isUncensored = false,
      customKey = '',
      customBaseUrl = '',
      modelId = DEFAULT_GEMINI_MODEL,
      customModel = null
    } = req.body || {};

    const useUnifiedNonGemini = !isGeminiTarget(modelId, customModel);

    const runAssistCompletion = async (userPrompt, systemInstruction, temperature, expectJson, fastThinking = false) => {
      if (useUnifiedNonGemini) {
        const result = await executeUnifiedModelPrompt({
          modelId,
          prompt: userPrompt,
          systemInstruction,
          temperature,
          isUncensored,
          customKey,
          customBaseUrl,
          customModel,
          thinkingLevel: fastThinking ? ThinkingLevel.LOW : undefined
        });
        return { text: result.text || '', usage: result.usage, modelUsed: result.modelUsed || modelId };
      }

      const client = getGenAIClient(customKey);
      const geminiModel = resolveGeminiModel(modelId);
      const config = {
        systemInstruction,
        temperature,
        safetySettings: getSafetySettings(isUncensored)
      };
      if (expectJson) {
        config.responseMimeType = 'application/json';
      }
      if (fastThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
      const aiResponse = await generateContentWithFailover(
        client,
        {
          contents: userPrompt,
          config
        },
        geminiModel
      );
      return {
        text: aiResponse.text || '',
        usage: normalizeBackendUsage(null, aiResponse?.usageMetadata),
        modelUsed: aiResponse.modelUsed || geminiModel
      };
    };

    if (action === 'grammar') {
      const targetText = text.trim();
      if (!targetText) {
        return res.status(400).json({ ok: false, error: 'Text to proofread is required' });
      }

      const systemInstruction = `You are an elite literary editor, proofreader, and linguist.
Your goal is to identify and correct grammatical mistakes, punctuation anomalies, spelling errors, and awkward phrasing.
Preserve the author's original voice, artistic intent, vocabulary level, and tone.
Return ONLY valid JSON matching this schema:
{
  "correctedText": "The fully corrected text",
  "suggestions": [
    {
      "original": "original snippet",
      "suggestion": "corrected replacement",
      "type": "Grammar" | "Spelling" | "Punctuation" | "Clarity" | "Style",
      "explanation": "Brief 1-sentence reason"
    }
  ],
  "summary": "1-sentence summary of enhancements"
}`;

      const userPrompt = `Document: "${documentTitle || 'Untitled'}"
Context before: "${contextBefore.slice(-300)}"
Target text to proofread and correct:
"""
${targetText}
"""
Context after: "${contextAfter.slice(0, 300)}"

Analyze the target text, correct all errors, and output JSON.`;

      const assistOut = await runAssistCompletion(userPrompt, systemInstruction, 0.2, true, true);
      const rawText = (assistOut.text || '').trim() || '{}';
      const parsed = parseJsonPayloadLoose(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return res.json({
          ok: true,
          correctedText: parsed.correctedText || targetText,
          suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
          summary: parsed.summary || 'Proofreading complete.',
          modelUsed: assistOut.modelUsed,
          usage: assistOut.usage
        });
      }
      return res.json({
        ok: true,
        correctedText: rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```json|```/g, '').trim(),
        suggestions: [],
        summary: 'Proofread text generated.',
        modelUsed: assistOut.modelUsed,
        usage: assistOut.usage
      });
    } else if (action === 'style') {
      const targetText = text.trim();
      if (!targetText) {
        return res.status(400).json({ ok: false, error: 'Text to polish is required' });
      }

      const styleGuides = {
        vivid: 'Rich sensory imagery, evocative verbs, show-don\'t-tell, immersive atmosphere.',
        concise: 'Lean, punchy, eliminating fluff, taut sentence structures, high information density.',
        dramatic: 'Heightened tension, visceral pacing, suspenseful rhythm, emotional resonance.',
        poetic: 'Lyrical cadence, subtle assonance/alliteration, figurative metaphor, rhythmic phrasing.',
        academic: 'Scholarly precision, objective analytical clarity, sophisticated transitions, rigorous vocabulary.',
        dialogue: 'Naturalistic speech, sharp subtext, characteristic cadence, expressive beats.'
      };

      const selectedGuide = styleGuides[stylePreset] || styleGuides.vivid;
      const systemInstruction = `You are a master stylist and author. Rewrite the target text adhering to the '${stylePreset}' register:
${selectedGuide}
Maintain core meaning and narrative sequence while elevating prose quality.
Return ONLY valid JSON matching this schema:
{
  "styledText": "The rewritten polished prose",
  "explanation": "Brief 1-2 sentence description of stylistic transformations applied"
}`;

      const userPrompt = `Document: "${documentTitle || 'Untitled'}"
Context before: "${contextBefore.slice(-300)}"
Target text:
"""
${targetText}
"""
Context after: "${contextAfter.slice(0, 300)}"

Apply ${stylePreset.toUpperCase()} style enhancement.`;

      const assistOut = await runAssistCompletion(userPrompt, systemInstruction, 0.7, true, true);
      const rawText = (assistOut.text || '').trim() || '{}';
      const parsed = parseJsonPayloadLoose(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return res.json({
          ok: true,
          styledText: parsed.styledText || targetText,
          stylePreset,
          explanation: parsed.explanation || `Polished in ${stylePreset} style.`,
          modelUsed: assistOut.modelUsed,
          usage: assistOut.usage
        });
      }
      return res.json({
        ok: true,
        styledText: rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```json|```/g, '').trim(),
        stylePreset,
        explanation: `Polished in ${stylePreset} style.`,
        modelUsed: assistOut.modelUsed,
        usage: assistOut.usage
      });
    } else if (action === 'generate') {
      const userInstruction = (prompt || '').trim();
      if (!userInstruction && !text) {
        return res.status(400).json({ ok: false, error: 'Prompt or prompt instruction required' });
      }

      const systemInstruction = `You are an elite co-author and narrative assistant in Eloqui.
Write captivating, fluid prose directly continuing or expanding upon the scene.
Do NOT include conversational preambles like "Sure! Here is...", "Here you go:".
Output ONLY the requested prose so it can be seamlessly inserted into the manuscript.`;

      const userPrompt = `Document: "${documentTitle || 'Untitled'}"
Preceding chapter text:
"""
${contextBefore.slice(-1000) || text.slice(0, 600)}
"""
User prompt: "${userInstruction || 'Continue the scene with compelling narrative momentum'}"
Following chapter text (if any):
"""
${contextAfter.slice(0, 500)}
"""

Write the prose now:`;

      const assistOut = await runAssistCompletion(userPrompt, systemInstruction, 0.8, false);
      const generated = (assistOut.text || '').trim();
      return res.json({
        ok: true,
        generatedText: generated,
        prompt: userInstruction,
        modelUsed: assistOut.modelUsed,
        usage: assistOut.usage
      });
    } else {
      return res.status(400).json({ ok: false, error: `Unsupported action: ${action}` });
    }
  } catch (err) {
    const cleanErr = formatAiError(err);
    console.error('AI content-assist error:', cleanErr);
    const status = getHttpStatusFromError(err);
    return res.status(status >= 400 ? status : 502).json({ ok: false, error: cleanErr || 'AI Content Assist failed' });
  }
});

// Allowlisted Provider Live Model Discovery Proxy (Lazy Per-Provider Sync)
const PROVIDER_DISCOVERY_MAP = {
  arena: {
    label: 'Arena AI',
    defaultModelsUrl: 'https://api.arena.ai/v1/models',
    envKey: () => process.env.ARENA_API_KEY,
    idPrefix: 'arena:',
    tier: 'paid',
    requiresKey: true,
    allowCustomBaseUrl: true
  },
  openrouter: {
    label: 'OpenRouter',
    defaultModelsUrl: 'https://openrouter.ai/api/v1/models',
    envKey: () => process.env.OPENROUTER_API_KEY,
    idPrefix: '',
    tier: 'free',
    requiresKey: false,
    allowCustomBaseUrl: false,
    extraHeaders: {
      'HTTP-Referer': 'https://eloqui.studio',
      'X-Title': 'Eloqui AI Studio'
    }
  },
  groq: {
    label: 'Groq Cloud',
    defaultModelsUrl: 'https://api.groq.com/openai/v1/models',
    envKey: () => process.env.GROQ_API_KEY,
    idPrefix: '',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  },
  cerebras: {
    label: 'Cerebras Cloud',
    defaultModelsUrl: 'https://api.cerebras.ai/v1/models',
    envKey: () => process.env.CEREBRAS_API_KEY,
    idPrefix: 'cerebras:',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  },
  mistral: {
    label: 'Mistral La Plateforme',
    defaultModelsUrl: 'https://api.mistral.ai/v1/models',
    envKey: () => process.env.MISTRAL_API_KEY,
    idPrefix: 'mistral-api:',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  },
  cohere: {
    label: 'Cohere Trial',
    defaultModelsUrl: 'https://api.cohere.ai/compatibility/v1/models',
    envKey: () => process.env.COHERE_API_KEY,
    idPrefix: 'cohere:',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  },
  together: {
    label: 'Together AI',
    defaultModelsUrl: 'https://api.together.xyz/v1/models',
    envKey: () => process.env.TOGETHER_API_KEY,
    idPrefix: 'together:',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  },
  huggingface: {
    label: 'Hugging Face Router',
    defaultModelsUrl: 'https://router.huggingface.co/v1/models',
    envKey: () => process.env.HF_TOKEN,
    idPrefix: 'hf:',
    tier: 'free',
    requiresKey: true,
    allowCustomBaseUrl: false
  }
};

apiRouter.post('/providers/models', async (req, res) => {
  const { provider = '', apiKey = '', baseUrl = '' } = req.body || {};
  const host = String(provider || '').trim().toLowerCase();

  if (host === 'github') {
    return res.status(410).json({
      ok: false,
      error: 'GitHub Models has been retired and is no longer available for model discovery.'
    });
  }

  const config = PROVIDER_DISCOVERY_MAP[host];
  if (!config) {
    return res.status(400).json({
      ok: false,
      error: `Unsupported provider for live model discovery: ${host || 'none'}`
    });
  }

  const isCustomArenaProxy =
    host === 'arena' &&
    Boolean(baseUrl && String(baseUrl).trim()) &&
    !/^https:\/\/api\.arena\.ai(\/v1)?\/?$/i.test(String(baseUrl).trim());
  const effectiveKey = String(apiKey || '').trim() || config.envKey() || '';
  if (config.requiresKey && !effectiveKey && !isCustomArenaProxy) {
    return res.status(401).json({
      ok: false,
      error: `${config.label} API key required to sync live models.`
    });
  }

  let targetUrl = config.defaultModelsUrl;
  if (baseUrl && String(baseUrl).trim()) {
    if (!config.allowCustomBaseUrl) {
      return res.status(400).json({
        ok: false,
        error: `Custom base URL overrides are not enabled for ${config.label}.`
      });
    }
    try {
      const safeBase = validateExternalHttpsBaseUrl(baseUrl);
      targetUrl = safeBase.endsWith('/models')
        ? safeBase
        : (safeBase.endsWith('/v1') ? `${safeBase}/models` : `${safeBase}/v1/models`);
    } catch (urlErr) {
      return res.status(400).json({
        ok: false,
        error: urlErr.message || 'Invalid custom HTTPS endpoint URL.'
      });
    }
  }

  const headers = {
    Accept: 'application/json',
    ...(config.extraHeaders || {})
  };
  if (isCustomArenaProxy) {
    const callerOrigin = requestOriginStore.getStore()?.callerOrigin;
    if (callerOrigin) headers['Origin'] = callerOrigin;
  }
  if (effectiveKey) {
    headers['Authorization'] = `Bearer ${effectiveKey}`;
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(12000)
    });

    if (upstream.status === 429) {
      const retryAfterSec = parseRetryAfterSec(upstream.headers.get('retry-after')) || 60;
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: `${config.label} rate limited model discovery. Retry in ${retryAfterSec}s.`,
        retryAfterSec
      });
    }

    if (!upstream.ok) {
      let msg = `HTTP ${upstream.status}`;
      try {
        const errText = await upstream.text();
        const errJson = JSON.parse(errText);
        msg = errJson?.error?.message || errJson?.message || msg;
      } catch {}
      return res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
        ok: false,
        error: `${config.label} model list failed: ${msg}`
      });
    }

    const raw = await upstream.json().catch(() => null);
    const items = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);
    const seen = new Set();
    const models = [];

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
        ? `${Math.round(ctxNum / 1_000_000 * 10) / 10}M`
        : ctxNum >= 1000
          ? `${Math.round(ctxNum / 1000)}K`
          : 'Auto';

      const creator = inferCreatorFromSlug(rawId, item?.owned_by || item?.organization || item?.provider);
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
        creator,
        apiHost: host,
        contextWindow: ctxLabel,
        contextNum: ctxNum || 128000,
        tier: config.tier,
        isRouter: host === 'arena' && rawId === 'arena-auto',
        pricingPromptPer1M,
        pricingCompletionPer1M
      });

      if (models.length >= 120) break;
    }

    return res.json({
      ok: true,
      provider: host,
      source: 'live',
      syncedAt: Date.now(),
      count: models.length,
      models
    });
  } catch (err) {
    const cleanErr = formatAiError(err);
    const status = getHttpStatusFromError(err);
    return res.status(status >= 400 ? status : 502).json({
      ok: false,
      error: `${config.label} model discovery failed: ${cleanErr}`
    });
  }
});

// Router-level JSON error safeguard
apiRouter.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = getHttpStatusFromError(err) || err?.status || 500;
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    error: formatAiError(err) || 'API route error'
  });
});

module.exports = {
  apiRouter,
  oauthCallbackHandler,
  executeUnifiedModelPrompt,
  getGenAIClient,
  getTtsGenAIClient,
  resolveGeminiModel,
  DEFAULT_GEMINI_MODEL,
  formatAiError,
  generateContentWithFailover,
  fetchLiveWebSnippets,
  generateEmbeddingVector
};



