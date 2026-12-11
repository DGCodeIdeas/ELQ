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
  }> {
    const rawText = await resp.text();
    const trimmed = rawText.replace(/^\uFEFF/, '').trim();
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const isHtml =
      contentType.includes('text/html') ||
      /^<!doctype\s+html/i.test(trimmed) ||
      /^<html[\s>]/i.test(trimmed);

    if (!trimmed || isHtml) {
      return { data: null, rawText, isHtml };
    }

    try {
      return { data: JSON.parse(trimmed) as T, rawText, isHtml: false };
    } catch {
      const unfenced = trimmed
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      try {
        return { data: JSON.parse(unfenced) as T, rawText, isHtml: false };
      } catch {
        return { data: null, rawText, isHtml: false };
      }
    }
  }

  private async postJsonApi<T = any>(url: string, body: unknown, operationLabel: string): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(`You appear to be offline. Reconnect to run ${operationLabel}.`);
    }

    let lastStatus = 0;
    let lastWasHtml = false;
    let lastErrorMessage = '';

    for (let attempt = 0; attempt < 2; attempt++) {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(body)
      });

      lastStatus = resp.status;
      const { data, isHtml } = await this.safeParseJsonResponse<T & { error?: string; message?: string }>(resp);
      lastWasHtml = isHtml;

      if (resp.ok && data !== null) {
        return data;
      }

      if (data && (data.error || data.message)) {
        lastErrorMessage = data.error || data.message || '';
        throw new Error(lastErrorMessage);
      }

      const shouldRetry = attempt === 0 && (isHtml || !data || [502, 503, 504].includes(resp.status));
      if (shouldRetry) {
        await new Promise(resolve => setTimeout(resolve, 450));
        continue;
      }

      break;
    }

    if (lastWasHtml) {
      throw new Error(`${operationLabel} received an unexpected HTML response instead of JSON (HTTP ${lastStatus}). The AI backend may still be starting up—please retry.`);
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

    const resp = await fetch('/api/ai/chat', {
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

    if (!resp.ok) {
      const { data: errData } = await this.safeParseJsonResponse<{ error?: string }>(resp);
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

