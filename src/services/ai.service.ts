import { Injectable, inject, signal } from '@angular/core';
import { CryptoService } from './crypto.service';
import { PrivacyService } from './privacy.service';
import { ModelService } from './model.service';
import { ParaphraseRequest, ParaphraseResponse, ParaphraseAlternative } from './paraphrase.types';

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
  private crypto = inject(CryptoService);
  private privacy = inject(PrivacyService);
  private modelService = inject(ModelService);

  linguixScore = signal<number | null>(null);

  resetSessionState() {
    this.linguixScore.set(null);
  }

  private getCustomKey(): string | undefined {
    const key = this.crypto.getActiveKeyForProvider('gemini');
    return key && key.trim().length > 0 ? key : undefined;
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

    let customKey: string | undefined = undefined;

    const curated = this.modelService.freeModels.find(m => m.id === modelId);

    if (customModel && customModel.apiKey) {
      customKey = customModel.apiKey;
    } else if (curated) {
      if (curated.category === 'gemini') {
        customKey = this.crypto.getActiveKeyForProvider('gemini') || undefined;
      } else if (curated.category === 'groq') {
        customKey = this.crypto.getActiveKeyForProvider('groq') || undefined;
      } else if (curated.category === 'openrouter') {
        customKey = this.crypto.getActiveKeyForProvider('openrouter') || undefined;
      } else if (curated.category === 'cerebras') {
        customKey = this.crypto.getActiveKeyForProvider('cerebras') || undefined;
      }
    } else if (modelId.startsWith('gemini')) {
      customKey = this.crypto.getActiveKeyForProvider('gemini') || undefined;
    } else if (modelId.includes('groq')) {
      customKey = this.crypto.getActiveKeyForProvider('groq') || undefined;
    } else if (modelId.includes('openrouter') || modelId.includes(':free')) {
      customKey = this.crypto.getActiveKeyForProvider('openrouter') || undefined;
    } else if (modelId.includes('cerebras')) {
      customKey = this.crypto.getActiveKeyForProvider('cerebras') || undefined;
    }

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
      const resp = await fetch('/api/ai/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          customKey: this.getCustomKey()
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        return data.embedding || [];
      }
    } catch (e) {
      console.warn('Embedding request failed', e);
    }
    return [];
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
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        context,
        mode,
        isDocUncensored,
        modelId: modelPayload.modelId,
        customKey: modelPayload.customKey,
        customModel: modelPayload.customModel
      })
    });

    if (resp.ok) {
      const data = await resp.json();
      return data.text || '';
    }

    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData.error || `AI service error (HTTP ${resp.status})`);
  }

  // --- Quality & Grammar Review ---
  async reviewText(text: string): Promise<Suggestion[]> {
    if (!text || text.length < 5) {
      this.linguixScore.set(100);
      return [];
    }

    const modelPayload = this.resolveModelPayload('review');
    try {
      const resp = await fetch('/api/ai/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          modelId: modelPayload.modelId,
          customKey: modelPayload.customKey,
          customModel: modelPayload.customModel
        })
      });

      if (resp.ok) {
        const data = await resp.json();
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
      }
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Linguix review failed (HTTP ${resp.status})`);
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
      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Identify 1-3 weak or repetitive words in this text and suggest stronger alternatives. Return as JSON array with properties: original, suggestion, type ('Alternative'), explanation.`,
          context: text,
          mode: 'fast',
          modelId: modelPayload.modelId,
          customKey: modelPayload.customKey,
          customModel: modelPayload.customModel
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const jsonMatch = data.text?.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]);
        }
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
    const resp = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        history,
        message,
        docContext: context,
        mode,
        isUncensored: isDocUncensored || mode === 'uncensored' || mode === 'unfiltered',
        stream: false,
        modelId: modelPayload.modelId,
        customKey: modelPayload.customKey,
        customModel: modelPayload.customModel
      })
    });
    if (resp.ok) {
      const data = await resp.json();
      return data.text || '';
    }
    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData.error || `Chat request failed (HTTP ${resp.status})`);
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
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `AI chat service error (HTTP ${resp.status})`);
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
    const resp = await fetch('/api/ai/paraphrase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
      })
    });

    if (resp.ok) {
      return await resp.json();
    }
    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData.error || `Paraphrase request failed (HTTP ${resp.status})`);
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
      const resp = await fetch('/api/ai/content-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        return data;
      }
      return {
        ok: false,
        error: data.error || `Content assist failed (HTTP ${resp.status})`
      };
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          ok: false,
          error: 'You appear to be offline. Reconnect to run AI Content Assist.'
        };
      }
      return {
        ok: false,
        error: err?.message || 'Network error connecting to AI Content Assist.'
      };
    }
  }
}

