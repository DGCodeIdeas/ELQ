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

export function resolveBrowserCorsTarget(
  modelId: string,
  customKey?: string,
  customModel?: any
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
    else if (lower.includes('gemini')) pm = 'gemini-fast';
    else if (lower.includes('mistral')) pm = 'mistral';
    else if (lower.includes('llama')) pm = 'llama';
    return {
      providerLabel: 'Pollinations AI',
      endpointUrl: 'https://text.pollinations.ai/openai/chat/completions',
      apiKey: '',
      modelName: pm,
    };
  }

  if (!effectiveKey) return null;

  if (lower.startsWith('arena:') || lower.startsWith('github:')) {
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
    (lower.includes('/') && !lower.startsWith('gemini'))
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
