import { Injectable, inject, signal } from '@angular/core';
import { PrivacyService } from './privacy.service';
import { ModelService } from './model.service';
import { ParaphraseRequest, ParaphraseResponse } from './paraphrase.types';

export interface Suggestion {
  original: string;
  suggestion: string;
  type: string;
  explanation: string;
}

export type AiMode = 'fast' | 'think' | 'search' | 'dictionary' | 'uncensored' | 'unfiltered' | 'shorten' | 'expand' | 'formal' | 'casual' | 'simplify' | 'continue' | 'active_voice' | 'vivid' | 'alternatives';

@Injectable({
  providedIn: 'root'
})
export class AiService {
  private privacy = inject(PrivacyService);
  private modelService = inject(ModelService);

  linguixScore = signal<number | null>(null);

  resetSessionState() {
    this.linguixScore.set(null);
  }

  private async safeParseJsonResponse<T = any>(resp: Response): Promise<{
    data: T | null;
    rawText: string;
    isHtml: boolean;
    htmlKind: 'warmup' | 'forbidden' | 'spa_index' | 'unknown' | null;
    htmlTitle: string;
  }> {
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
      let htmlKind: 'warmup' | 'forbidden' | 'spa_index' | 'unknown' = 'unknown';
      if (lower.includes('starting up') || lower.includes('warming up') || lower.includes('please wait') || lower.includes('warmup')) {
        htmlKind = 'warmup';
      } else if (lower.includes('forbidden') || lower.includes('access denied')) {
        htmlKind = 'forbidden';
      } else if (lower.includes('<app-root') || lower.includes('eloqui - private ai') || /src=["']\.?\/?main-[a-z0-9]+\.js/i.test(lower)) {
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

  private resolveCorsExternalTarget(modelId: string, customKey?: string, customModel?: any): {
    providerLabel: string;
    endpointUrl: string;
    apiKey: string;
    modelName: string;
    extraHeaders?: Record<string, string>;
  } | null {
    const effectiveId = (customModel && !customModel.endpointUrl && customModel.name)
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
        modelName: customModel.name || 'default'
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
        modelName: pm
      };
    }

    if (!effectiveKey) return null;

    if (lower.startsWith('groq:') || lower.includes('groq') || ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'].includes(lower)) {
      return {
        providerLabel: 'Groq Cloud',
        endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: lower.startsWith('groq:') ? effectiveId.slice(5) : effectiveId
      };
    }
    if (lower.startsWith('mistral-api:')) {
      return {
        providerLabel: 'Mistral La Plateforme',
        endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: effectiveId.slice(12)
      };
    }
    if (lower.startsWith('together:')) {
      return {
        providerLabel: 'Together AI',
        endpointUrl: 'https://api.together.xyz/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: effectiveId.slice(9)
      };
    }
    if (lower.startsWith('hf:')) {
      return {
        providerLabel: 'Hugging Face Router',
        endpointUrl: 'https://router.huggingface.co/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: effectiveId.slice(3)
      };
    }
    if (lower.startsWith('cerebras')) {
      return {
        providerLabel: 'Cerebras Cloud',
        endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: lower.startsWith('cerebras:') ? effectiveId.slice(9) : (lower.includes('70b') ? 'llama-3.3-70b' : 'llama3.1-8b')
      };
    }
    if (lower.startsWith('openrouter:') || lower.startsWith('openrouter/') || lower.includes(':free') || lower.includes('/')) {
      return {
        providerLabel: 'OpenRouter',
        endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: effectiveKey,
        modelName: lower.startsWith('openrouter:') ? effectiveId.slice(11) : effectiveId,
        extraHeaders: {
          'HTTP-Referer': 'https://eloqui.studio',
          'X-Title': 'Eloqui AI Studio'
        }
      };
    }
    return null;
  }

  private async tryStaticSpaExternalFallback(url: string, body: any): Promise<any | null> {
    if (!body || typeof body !== 'object') return null;
    const target = this.resolveCorsExternalTarget(body.modelId, body.customKey, body.customModel);
    if (!target) return null;

    let systemPrompt = 'You are Eloqui, an expert literary editor.';
    let userPrompt = '';
    if (url.endsWith('/paraphrase')) {
      systemPrompt = 'You are a literary prose rewriter. Return ONLY valid JSON matching {"alternatives":[{"text":"...","label":"...","tone":"...","explanation":"...","fitScore":95}]}.';
      userPrompt = `Provide 4 distinct ${body.style || 'natural'} alternatives (${body.documentType || 'novel_sfw'}) for: "${body.text}"`;
    } else if (url.endsWith('/review')) {
      systemPrompt = 'Return ONLY a valid JSON array of objects with keys: "original", "suggestion", "type", "explanation".';
      userPrompt = `Proofread and list grammar/spelling fixes for:\n"${String(body.text || '').slice(0, 6000)}"`;
    } else if (url.endsWith('/generate')) {
      userPrompt = body.context ? `Context:\n${body.context}\n\nTask:\n${body.prompt}` : String(body.prompt || '');
    } else if (url.endsWith('/chat')) {
      userPrompt = String(body.message || '');
    } else if (url.endsWith('/content-assist')) {
      if (body.action === 'grammar') {
        systemPrompt = 'Return ONLY valid JSON: {"correctedText":"...","suggestions":[],"summary":"..."}';
        userPrompt = `Proofread and correct:\n"${body.text}"`;
      } else if (body.action === 'style') {
        systemPrompt = `Rewrite in ${body.stylePreset || 'vivid'} style. Return ONLY valid JSON: {"styledText":"...","explanation":"..."}`;
        userPrompt = String(body.text || '');
      } else {
        userPrompt = String(body.prompt || body.text || '');
      }
    } else {
      return null;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(target.extraHeaders || {})
    };
    if (target.apiKey) {
      headers['Authorization'] = `Bearer ${target.apiKey}`;
    }

    const resp = await fetch(target.endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: target.modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.65,
        max_tokens: 1800
      })
    });
    if (!resp.ok) {
      const errJson = await resp.json().catch(() => null);
      const errMsg = errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`;
      throw new Error(errMsg);
    }
    const json = await resp.json().catch(() => null);
    const content = String(json?.choices?.[0]?.message?.content || '').trim();
    if (!content) {
      throw new Error(`${target.providerLabel} returned an empty response.`);
    }

    if (url.endsWith('/paraphrase')) {
      const cleaned = content.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      const alternatives = Array.isArray(parsed) ? parsed : (parsed?.alternatives || []);
      return { alternatives, modelUsed: target.modelName };
    }
    if (url.endsWith('/review')) {
      const cleaned = content.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      const suggestions = Array.isArray(parsed) ? parsed : (parsed?.suggestions || []);
      return { suggestions, score: Math.max(45, 100 - suggestions.length * 7), modelUsed: target.modelName };
    }
    if (url.endsWith('/content-assist')) {
      if (body.action === 'generate') return { ok: true, generatedText: content };
      const cleaned = content.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      return { ok: true, ...parsed };
    }
    return { text: content, provider: target.providerLabel, modelUsed: target.modelName };
  }

  private async postJsonApi<T = any>(url: string, body: unknown, operationLabel: string): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(`You appear to be offline. Reconnect to run ${operationLabel}.`);
    }

    const retryDelaysMs = [600, 1400, 2500];
    let lastStatus = 0;
    let lastWasHtml = false;
    let lastHtmlKind: 'warmup' | 'forbidden' | 'spa_index' | 'unknown' | null = null;
    let lastHtmlTitle = '';
    let lastErrorMessage = '';

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(body)
        });
      } catch (netErr: any) {
        if (attempt < retryDelaysMs.length) {
          await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
          continue;
        }
        throw new Error(netErr?.message || `Network error contacting ${operationLabel} endpoint.`);
      }

      lastStatus = resp.status;
      const { data, isHtml, htmlKind, htmlTitle } = await this.safeParseJsonResponse<T & { error?: string; message?: string }>(resp);
      lastWasHtml = isHtml;
      lastHtmlKind = htmlKind;
      lastHtmlTitle = htmlTitle;

      if (resp.ok && data !== null) {
        return data;
      }

      if (data && (data.error || data.message)) {
        lastErrorMessage = data.error || data.message || '';
        throw new Error(lastErrorMessage);
      }

      // If /api/* returned the static SPA index.html (static-only deployment), check CORS non-Gemini fallback
      if (htmlKind === 'spa_index') {
        const directFallback = await this.tryStaticSpaExternalFallback(url, body);
        if (directFallback) {
          return directFallback as T;
        }
        break;
      }

      const shouldRetry = attempt < retryDelaysMs.length && (isHtml || !data || [502, 503, 504].includes(resp.status));
      if (shouldRetry) {
        await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
        continue;
      }

      break;
    }

    if (lastWasHtml) {
      if (lastHtmlKind === 'spa_index') {
        throw new Error(`${operationLabel} endpoint returned the web app page instead of JSON (HTTP ${lastStatus}). Ensure the server backend is running or select a BYOK external model.`);
      }
      if (lastHtmlKind === 'forbidden') {
        throw new Error(`${operationLabel} request was blocked by the hosting proxy (HTTP ${lastStatus}).`);
      }
      const titleHint = lastHtmlTitle ? ` (${lastHtmlTitle})` : '';
      throw new Error(`${operationLabel} received an unexpected HTML response${titleHint} instead of JSON (HTTP ${lastStatus}). The AI backend may still be starting up—please retry.`);
    }
    throw new Error(lastErrorMessage || `${operationLabel} returned invalid or empty JSON (HTTP ${lastStatus || 502}).`);
  }

  private resolveModelPayload(taskRole: 'generation' | 'chat' | 'review' | 'paraphrase') {
    const roles = this.modelService.taskRoles();
    const roleKeyMap: Record<'generation' | 'chat' | 'review' | 'paraphrase', keyof typeof roles> = {
      generation: 'draftingModelId',
      chat: 'chatModelId',
      review: 'grammarModelId',
      paraphrase: 'paraphraseModelId'
    };
    const modelId = roles[roleKeyMap[taskRole]] || 'gemini-4-hydrogen';
    const customModel = this.modelService.customModels().find(m => m.id === modelId);

    const customKey = customModel?.apiKey || this.modelService.resolveVaultKeyForModel(modelId);

    return {
      modelId,
      customKey,
      customModel: customModel ? {
        id: customModel.id,
        name: customModel.name,
        providerType: customModel.providerType,
        endpointUrl: customModel.endpointUrl,
        apiKey: customModel.apiKey,
        temperature: customModel.temperature,
        systemPrompt: customModel.systemPrompt
      } : undefined
    };
  }

  // Fallback linguistic reviewer if offline or server returns an error
  private localLinguisticReview(text: string): Suggestion[] {
    const suggestions: Suggestion[] = [];
    if (!text || text.length < 5) return suggestions;

    // 1. Repeated duplicate words
    const duplicateRegex = /\b([a-zA-Z]{2,})\s+\1\b/gi;
    let match: RegExpExecArray | null;
    while ((match = duplicateRegex.exec(text)) !== null && suggestions.length < 5) {
      suggestions.push({
        original: match[0],
        suggestion: match[1],
        type: 'Grammar',
        explanation: `Repeated word '${match[1]}' found consecutively.`
      });
    }

    // 2. Common spelling typos
    const commonTypos: Record<string, string> = {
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
    const fillerPhrases: Record<string, string> = {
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

  // --- Embeddings for RAG ---
  async getEmbedding(text: string): Promise<number[]> {
    if (!text || !text.trim()) return [];
    try {
      const data = await this.postJsonApi<{ embedding?: number[] }>('/api/ai/embed', { text }, 'Embeddings');
      return Array.isArray(data?.embedding) ? data.embedding : [];
    } catch (e) {
      console.warn('Embedding request failed', e);
    }
    return [];
  }

  // --- Gemini 3.8 Speech Synthesis (TTS) ---
  async synthesizeSpeech(params: {
    text: string;
    modelId?: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
    voiceName?: string;
    style?: string;
    dialogueMode?: boolean;
  }): Promise<{ audioBase64: string; mimeType: string; bytes: number; modelUsed: string }> {
    const data = await this.postJsonApi<{ audioBase64?: string; mimeType?: string; bytes?: number; modelUsed?: string; error?: string }>('/api/ai/tts', params, 'Speech synthesis');
    if (!data?.audioBase64) {
      throw new Error(data?.error || 'Speech synthesis returned no audio payload.');
    }
    return {
      audioBase64: data.audioBase64,
      mimeType: data.mimeType || 'audio/wav',
      bytes: data.bytes || 0,
      modelUsed: data.modelUsed || params.modelId || 'gemini-3.8-flash-lite-tts'
    };
  }

  async getBatchEmbeddings(texts: string[], concurrency = 3): Promise<number[][]> {
    const results: number[][] = new Array(texts.length);
    const queue = texts.map((text, index) => ({ text, index }));

    const worker = async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        try {
          results[item.index] = await this.getEmbedding(item.text);
        } catch {
          results[item.index] = [];
        }
      }
    };

    const workers = Array(concurrency).fill(null).map(() => worker());
    await Promise.all(workers);
    return results;
  }

  // --- Text Generation & Inline Transformations ---
  async generateText(prompt: string, context: string, mode: AiMode = 'fast', isDocUncensored: boolean = false): Promise<string> {
    const taskRole = mode === 'search' || mode === 'dictionary' ? 'chat' : 'generation';
    const modelPayload = this.resolveModelPayload(taskRole);
    const data = await this.postJsonApi<{ text?: string }>('/api/ai/generate', {
      prompt,
      context,
      mode,
      isDocUncensored,
      modelId: modelPayload.modelId,
      customKey: modelPayload.customKey,
      customModel: modelPayload.customModel
    }, 'AI generation');
    return data.text || '';
  }

  // --- Quality & Grammar Review ---
  async reviewText(text: string): Promise<Suggestion[]> {
    if (!text || text.length < 5) {
      this.linguixScore.set(100);
      return [];
    }

    const modelPayload = this.resolveModelPayload('review');
    try {
      const data = await this.postJsonApi<{ score?: number; suggestions?: Suggestion[] }>('/api/ai/review', {
        text,
        modelId: modelPayload.modelId,
        customKey: modelPayload.customKey,
        customModel: modelPayload.customModel
      }, 'Linguix review');

      if (typeof data.score === 'number') {
        this.linguixScore.set(data.score);
      }
      if (Array.isArray(data.suggestions)) {
        this.privacy.logEvent({
          category: 'ai_inference',
          action: 'Linguix Quality Review',
          details: `Completed review (${text.length} chars). ${data.suggestions.length} suggestions found.`,
          userEmail: 'current_user',
          status: 'processed'
        });
        return data.suggestions;
      }
      return [];
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const fallback = this.localLinguisticReview(text);
        this.linguixScore.set(Math.max(60, 100 - fallback.length * 8));
        return fallback;
      }
      throw err;
    }
  }

  // --- Synonyms and Alternatives ---
  async getAlternatives(text: string): Promise<Suggestion[]> {
    if (!text || text.length < 3) return [];
    const modelPayload = this.resolveModelPayload('paraphrase');
    try {
      const data = await this.postJsonApi<{ text?: string }>('/api/ai/generate', {
        prompt: `Identify 1-3 weak or repetitive words in this text and suggest stronger alternatives. Return as JSON array with properties: original, suggestion, type ('Alternative'), explanation.`,
        context: text,
        mode: 'fast',
        modelId: modelPayload.modelId,
        customKey: modelPayload.customKey,
        customModel: modelPayload.customModel
      }, 'Alternatives');
      const jsonMatch = data?.text?.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (e) {
      console.warn('Alternatives failed', e);
    }
    return [];
  }

  // --- Chat (Non-streaming) ---
  async chat(
    history: { role: string, parts: { text: string }[] }[],
    message: string,
    context?: string,
    mode: 'doc' | 'think' | 'uncensored' | 'unfiltered' = 'doc',
    isDocUncensored: boolean = false
  ): Promise<string> {
    const modelPayload = this.resolveModelPayload('chat');
    const data = await this.postJsonApi<{ text?: string }>('/api/ai/chat', {
      history,
      message,
      docContext: context,
      mode,
      isUncensored: isDocUncensored || mode === 'uncensored' || mode === 'unfiltered',
      stream: false,
      modelId: modelPayload.modelId,
      customKey: modelPayload.customKey,
      customModel: modelPayload.customModel
    }, 'AI chat');
    return data.text || '';
  }

  // --- Streaming Chat ---
  async *chatStream(
    history: { role: string, parts: { text: string }[] }[],
    message: string,
    context?: string,
    mode: 'doc' | 'think' | 'uncensored' | 'unfiltered' = 'doc',
    isDocUncensored: boolean = false
  ): AsyncGenerator<string> {
    const isUncensoredEffective = isDocUncensored || mode === 'uncensored' || mode === 'unfiltered';
    const modelPayload = this.resolveModelPayload('chat');

    const streamRetryDelays = [600, 1400];
    let resp: Response | null = null;
    for (let attempt = 0; attempt <= streamRetryDelays.length; attempt++) {
      resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history,
          message,
          docContext: context,
          mode,
          isUncensored: isUncensoredEffective,
          stream: true,
          modelId: modelPayload.modelId,
          customKey: modelPayload.customKey,
          customModel: modelPayload.customModel
        })
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const isWarmupOrBadGateway = ct.includes('text/html') || [502, 503, 504].includes(resp.status);
      if (isWarmupOrBadGateway && attempt < streamRetryDelays.length) {
        await new Promise(resolve => setTimeout(resolve, streamRetryDelays[attempt]));
        continue;
      }
      break;
    }

    if (!resp) {
      throw new Error('Unable to reach AI chat service.');
    }

    const respContentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || respContentType.includes('text/html')) {
      const { data: errData, isHtml, htmlKind } = await this.safeParseJsonResponse<{ error?: string }>(resp);
      if (isHtml) {
        if (htmlKind === 'spa_index') {
          const fallback = await this.tryStaticSpaExternalFallback('/api/ai/chat', {
            message,
            modelId: modelPayload.modelId,
            customKey: modelPayload.customKey,
            customModel: modelPayload.customModel
          });
          if (fallback?.text) {
            yield fallback.text;
            return;
          }
        }
        throw new Error(`AI chat received an unexpected HTML response instead of a stream (HTTP ${resp.status}). Please retry.`);
      }
      throw new Error(errData?.error || `AI chat service error (HTTP ${resp.status})`);
    }

    if (!resp.body) {
      throw new Error('No response stream received from assistant.');
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.substring(5).trim();
        if (dataStr === '[DONE]') return;
        let parsed: any = null;
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          continue;
        }
        if (parsed?.error) {
          throw new Error(parsed.error);
        }
        if (parsed?.text) {
          yield parsed.text;
        }
      }
    }
  }

  // --- Document-Type & Register Aware Paraphrasing ---
  async paraphraseText(params: ParaphraseRequest): Promise<ParaphraseResponse> {
    const modelPayload = this.resolveModelPayload('paraphrase');
    const data = await this.postJsonApi<ParaphraseResponse>('/api/ai/paraphrase', {
      text: params.text,
      selectionType: params.selectionType,
      documentType: params.documentType || 'novel_sfw',
      style: params.style || 'natural',
      customInstruction: params.customInstruction,
      surroundingContext: params.surroundingContext,
      contextBefore: params.contextBefore,
      contextAfter: params.contextAfter,
      useSurroundingContext: params.useSurroundingContext,
      isDocUncensored: params.isDocUncensored,
      modelId: modelPayload.modelId,
      customKey: modelPayload.customKey,
      customModel: modelPayload.customModel
    }, 'Paraphrase');

    if (!data || !Array.isArray(data.alternatives)) {
      throw new Error('Paraphrase service returned an unexpected payload without alternatives.');
    }
    return data;
  }

  /**
   * Unified AI Content Assistance: Grammar Checking, Style Suggestions & Generative Drafting
   */
  async contentAssist(req: {
    action: 'grammar' | 'style' | 'generate';
    text?: string;
    prompt?: string;
    stylePreset?: 'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue';
    contextBefore?: string;
    contextAfter?: string;
    documentTitle?: string;
    isUncensored?: boolean;
  }): Promise<{
    ok: boolean;
    correctedText?: string;
    suggestions?: Suggestion[];
    summary?: string;
    styledText?: string;
    stylePreset?: string;
    explanation?: string;
    generatedText?: string;
    prompt?: string;
    error?: string;
  }> {
    const taskRole = req.action === 'grammar' ? 'review' : req.action === 'style' ? 'paraphrase' : 'generation';
    const modelPayload = this.resolveModelPayload(taskRole);

    try {
      const data = await this.postJsonApi<{
        ok: boolean;
        correctedText?: string;
        suggestions?: Suggestion[];
        summary?: string;
        styledText?: string;
        stylePreset?: string;
        explanation?: string;
        generatedText?: string;
        prompt?: string;
        error?: string;
      }>('/api/ai/content-assist', {
        action: req.action,
        text: req.text,
        prompt: req.prompt,
        stylePreset: req.stylePreset || 'vivid',
        contextBefore: req.contextBefore,
        contextAfter: req.contextAfter,
        documentTitle: req.documentTitle,
        isUncensored: req.isUncensored,
        modelId: modelPayload.modelId,
        customKey: modelPayload.customKey,
        customModel: modelPayload.customModel
      }, 'AI Content Assist');
      return data;
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Error connecting to AI Content Assist.'
      };
    }
  }
}

