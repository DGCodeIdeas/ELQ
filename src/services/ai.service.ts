import { Injectable, inject, signal } from '@angular/core';
import { PrivacyService } from './privacy.service';
import { ModelService, isSmartPresetId } from './model.service';
import { UsageTrackerService, isFreeModelHint, isLocalModelHint, type AiTaskCategory, type ModelUsageSnapshot } from './usage-tracker.service';
import { ManuscriptMemoryService } from './manuscript-memory.service';
import { ParaphraseRequest, ParaphraseResponse } from './paraphrase.types';
import { HtmlResponseKind, isCustomArenaBaseUrl, parseApiResponseText, resolveBrowserCorsTarget } from '../utils/ai-http.util';

export interface Suggestion {
  original: string;
  suggestion: string;
  type: string;
  explanation: string;
  packId?: string;
}

export type AiMode = 'fast' | 'think' | 'search' | 'dictionary' | 'uncensored' | 'unfiltered' | 'shorten' | 'expand' | 'formal' | 'casual' | 'simplify' | 'continue' | 'active_voice' | 'vivid' | 'alternatives';

export interface ContinuityAuditIssue {
  id: string;
  category: 'character_name' | 'continuity' | 'voice' | 'timeline';
  severity: 'critical' | 'suggestion';
  source: 'local' | 'ai';
  chapterId: string;
  chapterTitle: string;
  quote: string;
  explanation: string;
  suggestedFix?: string;
}

function levenshteinDist(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export function runLocalConsistencyScan(
  chapters: Array<{ id: string; title: string; text: string }>,
  canonicalNames: string[]
): ContinuityAuditIssue[] {
  const normalizedCanon = Array.from(
    new Set(
      canonicalNames
        .flatMap(n => String(n || '').trim().split(/\s+/))
        .map(w => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ'-]/g, ''))
        .filter(w => w.length >= 4)
    )
  );
  if (normalizedCanon.length === 0) return [];

  const issues: ContinuityAuditIssue[] = [];
  const seen = new Set<string>();

  for (const ch of chapters) {
    const plain = String(ch.text || '').replace(/<[^>]*>/g, ' ');
    const tokens = plain.match(/\b[A-Z][a-zÀ-ÖØ-öø-ÿ'-]{3,}\b/g) || [];
    for (const token of tokens) {
      const lowerTok = token.toLowerCase();
      if (normalizedCanon.some(c => c.toLowerCase() === lowerTok)) continue;
      for (const canon of normalizedCanon) {
        const lowerCanon = canon.toLowerCase();
        if (Math.abs(lowerTok.length - lowerCanon.length) > 1) continue;
        if (levenshteinDist(lowerTok, lowerCanon) === 1) {
          const dedupKey = `${ch.id}::${lowerTok}->${lowerCanon}`;
          if (seen.has(dedupKey)) break;
          seen.add(dedupKey);
          issues.push({
            id: `local-name-${issues.length}-${Date.now()}`,
            category: 'character_name',
            severity: 'critical',
            source: 'local',
            chapterId: ch.id,
            chapterTitle: ch.title || 'Untitled Chapter',
            quote: token,
            explanation: `Possible name drift "${token}" vs. canonical "${canon}" in Manuscript Memory.`,
            suggestedFix: canon
          });
          break;
        }
      }
      if (issues.length >= 12) break;
    }
    if (issues.length >= 12) break;
  }

  return issues;
}

@Injectable({
  providedIn: 'root'
})
export class AiService {
  private privacy = inject(PrivacyService);
  private modelService = inject(ModelService);
  private usageTracker = inject(UsageTrackerService);
  private manuscriptMemory = inject(ManuscriptMemoryService);

  proseScore = signal<number | null>(null);
  lastReviewUsage = signal<ModelUsageSnapshot | null>(null);
  lastGenerateUsage = signal<ModelUsageSnapshot | null>(null);

  resetSessionState() {
    this.proseScore.set(null);
    this.lastReviewUsage.set(null);
    this.lastGenerateUsage.set(null);
  }

  private isRecordedSnapshot(raw: any): raw is ModelUsageSnapshot {
    return Boolean(raw && typeof raw === 'object' && typeof raw.promptTokens === 'number' && typeof raw.timestamp === 'number');
  }

  private recordTaskUsage(params: {
    modelId: string;
    customModel?: any;
    task: AiTaskCategory;
    rawUsage?: any;
    promptText?: string;
    outputText?: string;
    modelName?: string;
    providerLabel?: string;
  }): ModelUsageSnapshot {
    if (this.isRecordedSnapshot(params.rawUsage)) {
      return params.rawUsage;
    }
    const curated = this.modelService.allModels.find(m => m.id === params.modelId);
    return this.usageTracker.recordUsageFromPayload({
      modelId: params.modelId,
      modelName: params.customModel?.name || curated?.name || params.modelName || params.modelId,
      providerLabel: curated?.apiHostLabel || params.providerLabel || curated?.provider,
      task: params.task,
      rawUsage: params.rawUsage,
      promptTextForEstimate: params.promptText,
      outputTextForEstimate: params.outputText,
      tier: curated?.tier,
      endpointUrl: params.customModel?.endpointUrl,
      providerType: params.customModel?.providerType,
      pricingPromptPer1M: curated?.pricingPromptPer1M,
      pricingCompletionPer1M: curated?.pricingCompletionPer1M
    });
  }

  private parseJsonLoose(raw: string): any {
    const stripped = String(raw || '').replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const objMatch = stripped.match(/\{[\s\S]*\}/);
      if (objMatch) {
        try { return JSON.parse(objMatch[0]); } catch {}
      }
      const arrMatch = stripped.match(/\[[\s\S]*\]/);
      if (arrMatch) {
        try { return JSON.parse(arrMatch[0]); } catch {}
      }
      return null;
    }
  }

  private extractOpenAiContent(json: any): string {
    const choice = json?.choices?.[0];
    const msg = choice?.message;
    const raw = msg?.content ?? choice?.text ?? json?.output_text ?? json?.response ?? json?.text ?? '';
    if (Array.isArray(raw)) {
      return raw
        .map((p: any) => (typeof p === 'string' ? p : (p?.text || p?.content || '')))
        .join('')
        .trim();
    }
    return String(raw || '').trim();
  }

  private async tryStaticSpaExternalFallback(url: string, body: any): Promise<any | null> {
    if (!body || typeof body !== 'object') return null;
    const target = resolveBrowserCorsTarget(body.modelId, body.customKey, body.customModel, body.customBaseUrl);
    if (!target) return null;

    let systemPrompt = 'You are Eloqui, an expert literary editor.';
    let userPrompt = '';
    if (url.endsWith('/paraphrase')) {
      const ctxLines = [
        body.useSurroundingContext && body.contextBefore ? `Preceding text: "...${String(body.contextBefore).slice(-400)}"` : '',
        body.useSurroundingContext && body.contextAfter ? `Following text: "${String(body.contextAfter).slice(0, 400)}..."` : '',
        body.customInstruction ? `Custom guidance: ${String(body.customInstruction)}` : ''
      ].filter(Boolean).join('\n');
      systemPrompt = 'You are a literary prose rewriter. Return ONLY valid JSON matching {"alternatives":[{"text":"...","label":"...","tone":"...","explanation":"...","fitScore":95}]}.';
      userPrompt = `Provide 4 distinct ${body.style || 'natural'} alternatives (register: ${body.documentType || 'novel_sfw'}, scope: ${body.selectionType || 'sentence'}) for:\n"${body.text}"${ctxLines ? `\n\n${ctxLines}` : ''}`;
    } else if (url.endsWith('/review')) {
      const packsLine = Array.isArray(body.enabledPacks) && body.enabledPacks.length > 0
        ? `\nActive rule packs to prioritize: ${body.enabledPacks.join(', ')}.`
        : '';
      const hintsLine = Array.isArray(body.ruleHints) && body.ruleHints.length > 0
        ? `\nKnown usage watchpoints:\n${body.ruleHints.slice(0, 10).map((h: any) => `- ${h.title}: ${h.rule}`).join('\n')}`
        : '';
      systemPrompt = 'Return ONLY a valid JSON array of objects with keys: "original", "suggestion", "type", "explanation".';
      userPrompt = `Proofread and list grammar/spelling fixes for:${packsLine}${hintsLine}\n"${String(body.text || '').slice(0, 6000)}"`;
    } else if (url.endsWith('/generate')) {
      userPrompt = body.context ? `Context:\n${body.context}\n\nTask:\n${body.prompt}` : String(body.prompt || '');
    } else if (url.endsWith('/chat')) {
      const historyLines = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .map((h: any) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${Array.isArray(h.parts) ? h.parts.map((p: any) => p.text || '').join('') : ''}`)
            .filter(Boolean)
            .join('\n')
        : '';
      const contextPrefix = body.docContext ? `Document Context:\n${String(body.docContext).slice(0, 12000)}\n\n` : '';
      userPrompt = historyLines
        ? `${contextPrefix}Conversation:\n${historyLines}\n\nUser:\n${String(body.message || '')}`
        : `${contextPrefix}${String(body.message || '')}`;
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

    const executeCompletion = async (includeTemp: boolean, maxTokens: number) => {
      const payload: Record<string, any> = {
        model: target.modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        max_tokens: maxTokens
      };
      if (includeTemp) {
        payload['temperature'] = 0.65;
      }
      return await fetch(target.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
    };

    let includeTemp = true;
    let resp = await executeCompletion(includeTemp, 4096);
    if (resp.status === 400) {
      const errJson = await resp.clone().json().catch(() => null);
      const msg = String(errJson?.error?.message || errJson?.message || '');
      if (/temperature/i.test(msg)) {
        includeTemp = false;
        resp = await executeCompletion(false, 4096);
      }
    }

    if (!resp.ok) {
      const errJson = await resp.json().catch(() => null);
      const retryAfter = resp.status === 429 ? resp.headers.get('retry-after') : '';
      const suffix = retryAfter ? ` (retry after ${retryAfter}s)` : '';
      const errMsg = (errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`) + suffix;
      throw new Error(errMsg);
    }

    let json = await resp.json().catch(() => null);
    let content = this.extractOpenAiContent(json);
    const finishReason = String(json?.choices?.[0]?.finish_reason || '');

    // Some reasoning models spend the token limit on thinking tokens and leave message.content empty;
    // retry once with a larger token ceiling before reporting an empty response.
    if (!content && finishReason === 'length') {
      const retryResp = await executeCompletion(includeTemp, 8192);
      if (retryResp.ok) {
        json = await retryResp.json().catch(() => null);
        content = this.extractOpenAiContent(json);
      }
    }

    if (!content) {
      throw new Error(`${target.providerLabel} (${target.modelName}) returned an empty response.`);
    }

    const fallbackTask: AiTaskCategory = url.endsWith('/paraphrase')
      ? 'paraphrase'
      : url.endsWith('/review')
        ? 'review'
        : url.endsWith('/chat')
          ? 'chat'
          : url.endsWith('/content-assist')
            ? 'assist'
            : 'drafting';

    const recordedUsage = this.recordTaskUsage({
      modelId: body.modelId || target.modelName,
      customModel: body.customModel,
      task: fallbackTask,
      rawUsage: json?.usage,
      promptText: `${systemPrompt}\n${userPrompt}`,
      outputText: content,
      modelName: target.modelName,
      providerLabel: target.providerLabel
    });

    if (url.endsWith('/paraphrase')) {
      const parsed = this.parseJsonLoose(content);
      const rawAlts = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.alternatives) ? parsed.alternatives : []);
      const alternatives = rawAlts
        .map((a: any, i: number) => ({
          text: String(a?.text || a || '').trim(),
          label: String(a?.label || `Option ${i + 1}`),
          tone: String(a?.tone || body.style || 'natural'),
          explanation: String(a?.explanation || ''),
          fitScore: Number(a?.fitScore) || 92
        }))
        .filter((a: any) => Boolean(a.text));
      if (alternatives.length === 0) {
        throw new Error(`${target.providerLabel} returned unparseable paraphrase alternatives.`);
      }
      return { alternatives, modelUsed: target.modelName, usage: recordedUsage };
    }
    if (url.endsWith('/review')) {
      const parsed = this.parseJsonLoose(content);
      const suggestions = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.suggestions) ? parsed.suggestions : []);
      return { suggestions, score: Math.max(45, 100 - suggestions.length * 7), modelUsed: target.modelName, usage: recordedUsage };
    }
    if (url.endsWith('/content-assist')) {
      if (body.action === 'generate') return { ok: true, generatedText: content, modelUsed: target.modelName, usage: recordedUsage };
      const parsed = this.parseJsonLoose(content);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error(`${target.providerLabel} returned unparseable JSON payload.`);
      }
      return { ok: true, ...parsed, modelUsed: target.modelName, usage: recordedUsage };
    }
    return { text: content, provider: target.providerLabel, modelUsed: target.modelName, usage: recordedUsage };
  }

  private async postJsonApi<T = any>(url: string, body: unknown, operationLabel: string): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(`You appear to be offline. Reconnect to run ${operationLabel}.`);
    }

    // Short-circuit straight to Direct Browser Mode on static hosts or when Arena uses a custom Worker URL
    const reqBody = body as Record<string, any> | null;
    const isCustomWorkerEndpoint = typeof reqBody?.customModel?.endpointUrl === 'string' && /\.workers\.dev(\/|$)/i.test(reqBody.customModel.endpointUrl);
    const isCustomArenaWorkerCall = Boolean(
      reqBody &&
      ((typeof reqBody.modelId === 'string' &&
        reqBody.modelId.toLowerCase().startsWith('arena:') &&
        isCustomArenaBaseUrl(reqBody.customBaseUrl)) ||
        isCustomWorkerEndpoint)
    );
    if (this.modelService.backendHealth().state === 'static_spa' || isCustomArenaWorkerCall) {
      const directFallback = await this.tryStaticSpaExternalFallback(url, body);
      if (directFallback) {
        return directFallback as T;
      }
      if (this.modelService.backendHealth().state === 'static_spa') {
        throw new Error(`${operationLabel} requires the Node backend (node server.ts) for this provider on a static host.`);
      }
    }

    const retryDelaysMs = [600, 1400, 2500];
    let lastStatus = 0;
    let lastWasHtml = false;
    let lastHtmlKind: HtmlResponseKind | null = null;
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
      const { data, isHtml, htmlKind, htmlTitle } = await parseApiResponseText<T & { error?: string; message?: string }>(resp);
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

      // If /api/* returned the static SPA index.html (static-only deployment), mark health and try CORS non-Gemini fallback
      if (htmlKind === 'spa_index') {
        this.modelService.markStaticSpaDetected(resp.status);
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

  private isFallbackRecoverableError(err: any): boolean {
    const msg = String(err?.message || '').toLowerCase();
    return (
      msg.includes('429') ||
      msg.includes('402') ||
      msg.includes('502') ||
      msg.includes('503') ||
      msg.includes('504') ||
      msg.includes('rate limit') ||
      msg.includes('quota') ||
      msg.includes('cooldown') ||
      msg.includes('empty response') ||
      msg.includes('timed out') ||
      msg.includes('timeout') ||
      msg.includes('network error')
    );
  }

  private buildPayloadForModelId(modelId: string) {
    const customModel = this.modelService.customModels().find(m => m.id === modelId);
    const customKey = customModel?.apiKey || this.modelService.resolveVaultKeyForModel(modelId);
    const customBaseUrl = this.modelService.resolveVaultEndpointForModel(modelId);

    return {
      modelId,
      customKey,
      customBaseUrl,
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

  private async postJsonWithSmartFallback<T>(
    url: string,
    bodyBuilder: (modelPayload: ReturnType<AiService['resolveModelPayload']>) => any,
    primaryPayload: ReturnType<AiService['resolveModelPayload']>,
    operationLabel: string
  ): Promise<{ data: T; usedPayload: ReturnType<AiService['resolveModelPayload']> }> {
    try {
      const data = await this.postJsonApi<T>(url, bodyBuilder(primaryPayload), operationLabel);
      return { data, usedPayload: primaryPayload };
    } catch (err: any) {
      const canFallback =
        this.modelService.autoFallbackEnabled() &&
        this.isFallbackRecoverableError(err) &&
        !isLocalModelHint(primaryPayload.modelId, primaryPayload.customModel?.endpointUrl, primaryPayload.customModel?.providerType);
      if (!canFallback) {
        throw err;
      }
      const candidates = this.modelService.getFallbackModelChain(primaryPayload.modelId);
      for (const candidateId of candidates) {
        const nextPayload = { ...this.buildPayloadForModelId(candidateId), rawSelectionId: primaryPayload.rawSelectionId };
        try {
          const data = await this.postJsonApi<T>(url, bodyBuilder(nextPayload), operationLabel);
          this.privacy.logEvent({
            category: 'ai_inference',
            action: 'Auto-Fallback Routed',
            details: `${primaryPayload.modelId} failed (${err?.message || 'transient error'}); succeeded via ${candidateId}.`,
            userEmail: 'current_user',
            status: 'processed'
          });
          return { data, usedPayload: nextPayload };
        } catch {}
      }
      throw err;
    }
  }

  private resolveModelPayload(taskRole: 'generation' | 'chat' | 'review' | 'paraphrase') {
    const roles = this.modelService.taskRoles();
    const roleKeyMap: Record<'generation' | 'chat' | 'review' | 'paraphrase', keyof typeof roles> = {
      generation: 'draftingModelId',
      chat: 'chatModelId',
      review: 'grammarModelId',
      paraphrase: 'paraphraseModelId'
    };
    const roleKey = roleKeyMap[taskRole];
    const rawSelectionId = roles[roleKey] || 'pollinations-openai-fast';

    let modelId = isSmartPresetId(rawSelectionId)
      ? this.modelService.resolveEffectiveModelId(rawSelectionId, roleKey)
      : rawSelectionId;

    // Enforce soft session spend cap if enabled & current model is paid
    if (this.usageTracker.isBudgetExceeded() && this.usageTracker.autoFallbackOnBudget()) {
      const curated = this.modelService.allModels.find(m => m.id === modelId);
      const customModel = this.modelService.customModels().find(m => m.id === modelId);
      const isFree =
        isLocalModelHint(modelId, customModel?.endpointUrl, customModel?.providerType) ||
        isFreeModelHint(modelId, curated?.tier, curated?.pricingPromptPer1M, curated?.pricingCompletionPer1M);
      if (!isFree) {
        modelId = this.modelService.resolveEffectiveModelId('auto:free', roleKey, { forceFree: true });
      }
    }

    return {
      ...this.buildPayloadForModelId(modelId),
      rawSelectionId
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

  private withManuscriptMemoryContext(context?: string, maxMemoryChars = 1500): string {
    const memoryBlock = this.manuscriptMemory.formatForPrompt(maxMemoryChars);
    const trimmedContext = String(context || '').trim();
    if (!memoryBlock) return trimmedContext;
    if (!trimmedContext) return memoryBlock;
    return `${memoryBlock}\n\n${trimmedContext}`;
  }

  // --- Text Generation & Inline Transformations ---
  async generateText(prompt: string, context: string, mode: AiMode = 'fast', isDocUncensored: boolean = false): Promise<string> {
    const taskRole = mode === 'search' || mode === 'dictionary' ? 'chat' : 'generation';
    const primaryPayload = this.resolveModelPayload(taskRole);
    const contextWithMemory = this.withManuscriptMemoryContext(context);
    const { data, usedPayload } = await this.postJsonWithSmartFallback<{ text?: string; modelUsed?: string; provider?: string; usage?: any }>(
      '/api/ai/generate',
      (p) => ({
        prompt,
        context: contextWithMemory,
        mode,
        isDocUncensored,
        modelId: p.modelId,
        customKey: p.customKey,
        customBaseUrl: p.customBaseUrl,
        customModel: p.customModel
      }),
      primaryPayload,
      'AI generation'
    );
    const outText = data.text || '';
    const snap = this.recordTaskUsage({
      modelId: usedPayload.modelId,
      customModel: usedPayload.customModel,
      task: taskRole === 'chat' ? 'chat' : 'drafting',
      rawUsage: data.usage,
      promptText: `${prompt}\n${contextWithMemory}`,
      outputText: outText,
      modelName: data.modelUsed,
      providerLabel: data.provider
    });
    this.lastGenerateUsage.set(snap);
    return outText;
  }

  // --- Quality & Grammar Review ---
  async reviewText(
    text: string,
    options?: { enabledPacks?: string[]; ruleHints?: Array<{ title: string; rule: string }> }
  ): Promise<Suggestion[]> {
    if (!text || text.length < 5) {
      this.proseScore.set(100);
      return [];
    }

    const primaryPayload = this.resolveModelPayload('review');
    const baseHints = Array.isArray(options?.ruleHints) ? options!.ruleHints!.slice(0, 8) : [];
    const memoryBlock = this.manuscriptMemory.formatForPrompt(900);
    const mergedHints = memoryBlock
      ? [{ title: 'Manuscript Memory Continuity & Voice', rule: memoryBlock }, ...baseHints].slice(0, 10)
      : baseHints;

    try {
      const { data, usedPayload } = await this.postJsonWithSmartFallback<{ score?: number; suggestions?: Suggestion[]; modelUsed?: string; usage?: any }>(
        '/api/ai/review',
        (p) => ({
          text,
          enabledPacks: Array.isArray(options?.enabledPacks) ? options.enabledPacks.slice(0, 20) : undefined,
          ruleHints: mergedHints.length > 0 ? mergedHints : undefined,
          modelId: p.modelId,
          customKey: p.customKey,
          customBaseUrl: p.customBaseUrl,
          customModel: p.customModel
        }),
        primaryPayload,
        'Prose Review'
      );

      if (typeof data.score === 'number') {
        this.proseScore.set(data.score);
      }
      if (Array.isArray(data.suggestions)) {
        const snap = this.recordTaskUsage({
          modelId: usedPayload.modelId,
          customModel: usedPayload.customModel,
          task: 'review',
          rawUsage: data.usage,
          promptText: text,
          outputText: JSON.stringify(data.suggestions),
          modelName: data.modelUsed
        });
        this.lastReviewUsage.set(snap);
        this.privacy.logEvent({
          category: 'ai_inference',
          action: 'Prose Review',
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
        this.proseScore.set(Math.max(60, 100 - fallback.length * 8));
        return fallback;
      }
      throw err;
    }
  }

  // --- Synonyms and Alternatives ---
  async getAlternatives(text: string): Promise<Suggestion[]> {
    if (!text || text.length < 3) return [];
    const primaryPayload = this.resolveModelPayload('paraphrase');
    const contextWithMemory = this.withManuscriptMemoryContext(text, 800);
    try {
      const { data, usedPayload } = await this.postJsonWithSmartFallback<{ text?: string; modelUsed?: string; usage?: any }>(
        '/api/ai/generate',
        (p) => ({
          prompt: `Identify 1-3 weak or repetitive words in this text and suggest stronger alternatives. Return as JSON array with properties: original, suggestion, type ('Alternative'), explanation.`,
          context: contextWithMemory,
          mode: 'fast',
          modelId: p.modelId,
          customKey: p.customKey,
          customBaseUrl: p.customBaseUrl,
          customModel: p.customModel
        }),
        primaryPayload,
        'Alternatives'
      );
      this.recordTaskUsage({
        modelId: usedPayload.modelId,
        customModel: usedPayload.customModel,
        task: 'paraphrase',
        rawUsage: data.usage,
        promptText: contextWithMemory,
        outputText: data.text || '',
        modelName: data.modelUsed
      });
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
    const primaryPayload = this.resolveModelPayload('chat');
    const contextWithMemory = this.withManuscriptMemoryContext(context);
    const { data, usedPayload } = await this.postJsonWithSmartFallback<{ text?: string; modelUsed?: string; usage?: any }>(
      '/api/ai/chat',
      (p) => ({
        history,
        message,
        docContext: contextWithMemory,
        mode,
        isUncensored: isDocUncensored || mode === 'uncensored' || mode === 'unfiltered',
        stream: false,
        modelId: p.modelId,
        customKey: p.customKey,
        customBaseUrl: p.customBaseUrl,
        customModel: p.customModel
      }),
      primaryPayload,
      'AI chat'
    );
    const reply = data.text || '';
    this.recordTaskUsage({
      modelId: usedPayload.modelId,
      customModel: usedPayload.customModel,
      task: 'chat',
      rawUsage: data.usage,
      promptText: `${contextWithMemory}\n${message}`,
      outputText: reply,
      modelName: data.modelUsed
    });
    return reply;
  }

  private async *streamDirectBrowserChat(
    modelPayload: ReturnType<AiService['resolveModelPayload']>,
    history: { role: string, parts: { text: string }[] }[],
    message: string,
    context?: string
  ): AsyncGenerator<string> {
    const target = resolveBrowserCorsTarget(
      modelPayload.modelId,
      modelPayload.customKey,
      modelPayload.customModel,
      modelPayload.customBaseUrl
    );
    if (!target) {
      throw new Error('This model is not configured for direct browser streaming. Add an API key or run with the Node backend (node server.ts).');
    }

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: 'You are Eloqui, an expert literary editor and writing assistant.' }
    ];
    if (context && context.trim()) {
      messages.push({ role: 'system', content: `Document Context:\n${String(context).slice(0, 12000)}` });
    }
    if (Array.isArray(history)) {
      for (const h of history.slice(-8)) {
        const text = Array.isArray(h.parts) ? h.parts.map((p: any) => p.text || '').join('') : '';
        if (!text.trim()) continue;
        messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content: text });
      }
    }
    messages.push({ role: 'user', content: String(message || '') });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(target.extraHeaders || {})
    };
    if (target.apiKey) {
      headers['Authorization'] = `Bearer ${target.apiKey}`;
    }

    const runStreamFetch = async (includeTemp: boolean, includeUsageOpt: boolean) => {
      const payload: Record<string, any> = {
        model: target.modelName,
        messages,
        stream: true,
        max_tokens: 4096
      };
      if (includeUsageOpt) payload['stream_options'] = { include_usage: true };
      if (includeTemp) payload['temperature'] = 0.65;
      return await fetch(target.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
    };

    let includeTemp = true;
    let includeUsageOpt = true;
    let resp = await runStreamFetch(includeTemp, includeUsageOpt);
    if (resp.status === 400) {
      const errJson = await resp.clone().json().catch(() => null);
      const msg = String(errJson?.error?.message || errJson?.message || '');
      if (/temperature/i.test(msg)) includeTemp = false;
      if (/stream_options|include_usage/i.test(msg)) includeUsageOpt = false;
      if (!includeTemp || !includeUsageOpt) {
        resp = await runStreamFetch(includeTemp, includeUsageOpt);
      }
    }

    if (!resp.ok) {
      const errJson = await resp.json().catch(() => null);
      const errMsg = errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`;
      throw new Error(errMsg);
    }

    const promptCombined = messages.map(m => m.content).join('\n');
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/event-stream') || !resp.body) {
      const json = await resp.json().catch(() => null);
      const text = this.extractOpenAiContent(json);
      if (!text) throw new Error(`${target.providerLabel} (${target.modelName}) returned an empty response.`);
      this.recordTaskUsage({
        modelId: modelPayload.modelId,
        customModel: modelPayload.customModel,
        task: 'chat',
        rawUsage: json?.usage,
        promptText: promptCombined,
        outputText: text,
        modelName: target.modelName,
        providerLabel: target.providerLabel
      });
      yield text;
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let streamUsage: any = null;
    let accumulatedOut = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            if (parsed?.usage && typeof parsed.usage === 'object') {
              streamUsage = parsed.usage;
            }
            const token = parsed?.choices?.[0]?.delta?.content;
            if (typeof token === 'string' && token.length > 0) {
              accumulatedOut += token;
              yield token;
            }
          } catch {
            // Ignore partial SSE JSON chunks
          }
        }
      }
    } finally {
      if (accumulatedOut.length > 0 || streamUsage) {
        this.recordTaskUsage({
          modelId: modelPayload.modelId,
          customModel: modelPayload.customModel,
          task: 'chat',
          rawUsage: streamUsage,
          promptText: promptCombined,
          outputText: accumulatedOut,
          modelName: target.modelName,
          providerLabel: target.providerLabel
        });
      }
    }
  }

  // --- Streaming Chat ---
  private async *executeChatStreamSingleModel(
    modelPayload: ReturnType<AiService['resolveModelPayload']>,
    history: { role: string, parts: { text: string }[] }[],
    message: string,
    contextWithMemory: string,
    mode: 'doc' | 'think' | 'uncensored' | 'unfiltered',
    isUncensoredEffective: boolean
  ): AsyncGenerator<string> {
    const isCustomArenaWorkerChat =
      modelPayload.modelId.toLowerCase().startsWith('arena:') &&
      isCustomArenaBaseUrl(modelPayload.customBaseUrl);
    if (this.modelService.backendHealth().state === 'static_spa' || isCustomArenaWorkerChat) {
      yield* this.streamDirectBrowserChat(modelPayload, history, message, contextWithMemory);
      return;
    }

    const streamRetryDelays = [600, 1400];
    let resp: Response | null = null;
    for (let attempt = 0; attempt <= streamRetryDelays.length; attempt++) {
      resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history,
          message,
          docContext: contextWithMemory,
          mode,
          isUncensored: isUncensoredEffective,
          stream: true,
          modelId: modelPayload.modelId,
          customKey: modelPayload.customKey,
          customBaseUrl: modelPayload.customBaseUrl,
          customModel: modelPayload.customModel
        })
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        const probe = await parseApiResponseText(resp.clone());
        if (probe.htmlKind === 'spa_index') {
          break;
        }
      }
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
    if (!resp.ok || !respContentType.includes('text/event-stream')) {
      const { data: errData, isHtml, htmlKind, htmlTitle } = await parseApiResponseText<{ error?: string; message?: string; text?: string }>(resp);
      if (resp.ok && errData?.text) {
        yield errData.text;
        return;
      }
      if (isHtml) {
        if (htmlKind === 'spa_index') {
          this.modelService.markStaticSpaDetected(resp.status);
          yield* this.streamDirectBrowserChat(modelPayload, history, message, contextWithMemory);
          return;
        }
        if (htmlKind === 'forbidden') {
          throw new Error(`AI Chat request was blocked by the hosting proxy (HTTP ${resp.status}).`);
        }
        const titleHint = htmlTitle ? ` (${htmlTitle})` : '';
        throw new Error(`AI Chat received an unexpected HTML response${titleHint} instead of a stream (HTTP ${resp.status}). The AI backend may still be starting up—please retry.`);
      }
      throw new Error(errData?.error || errData?.message || `AI chat service error (HTTP ${resp.status})`);
    }

    if (!resp.body) {
      throw new Error('No response stream received from assistant.');
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let serverStreamUsage: any = null;
    let accumulatedOut = '';
    let reportedModel = modelPayload.modelId;

    try {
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
          if (parsed?.usage) {
            serverStreamUsage = parsed.usage;
          }
          if (parsed?.modelUsed) {
            reportedModel = parsed.modelUsed;
          }
          if (parsed?.text) {
            accumulatedOut += parsed.text;
            yield parsed.text;
          }
        }
      }
    } finally {
      if (accumulatedOut.length > 0 || serverStreamUsage) {
        this.recordTaskUsage({
          modelId: modelPayload.modelId,
          customModel: modelPayload.customModel,
          task: 'chat',
          rawUsage: serverStreamUsage,
          promptText: `${contextWithMemory}\n${message}`,
          outputText: accumulatedOut,
          modelName: reportedModel
        });
      }
    }
  }

  async *chatStream(
    history: { role: string, parts: { text: string }[] }[],
    message: string,
    context?: string,
    mode: 'doc' | 'think' | 'uncensored' | 'unfiltered' = 'doc',
    isDocUncensored: boolean = false
  ): AsyncGenerator<string> {
    const isUncensoredEffective = isDocUncensored || mode === 'uncensored' || mode === 'unfiltered';
    const primaryPayload = this.resolveModelPayload('chat');
    const contextWithMemory = this.withManuscriptMemoryContext(context);

    let yieldedAny = false;
    try {
      for await (const chunk of this.executeChatStreamSingleModel(
        primaryPayload,
        history,
        message,
        contextWithMemory,
        mode,
        isUncensoredEffective
      )) {
        yieldedAny = true;
        yield chunk;
      }
      return;
    } catch (primaryErr: any) {
      const canFallback =
        !yieldedAny &&
        this.modelService.autoFallbackEnabled() &&
        this.isFallbackRecoverableError(primaryErr) &&
        !isLocalModelHint(primaryPayload.modelId, primaryPayload.customModel?.endpointUrl, primaryPayload.customModel?.providerType);

      if (!canFallback) {
        throw primaryErr;
      }

      const candidates = this.modelService.getFallbackModelChain(primaryPayload.modelId);
      for (const candidateId of candidates) {
        const nextPayload = { ...this.buildPayloadForModelId(candidateId), rawSelectionId: primaryPayload.rawSelectionId };
        let candidateYielded = false;
        try {
          for await (const chunk of this.executeChatStreamSingleModel(
            nextPayload,
            history,
            message,
            contextWithMemory,
            mode,
            isUncensoredEffective
          )) {
            candidateYielded = true;
            yield chunk;
          }
          if (candidateYielded) {
            this.privacy.logEvent({
              category: 'ai_inference',
              action: 'Auto-Fallback Routed',
              details: `${primaryPayload.modelId} stream failed (${primaryErr?.message || 'transient error'}); succeeded via ${candidateId}.`,
              userEmail: 'current_user',
              status: 'processed'
            });
            return;
          }
        } catch {
          if (candidateYielded) {
            throw primaryErr;
          }
        }
      }
      throw primaryErr;
    }
  }

  // --- Document-Type & Register Aware Paraphrasing ---
  async paraphraseText(params: ParaphraseRequest): Promise<ParaphraseResponse> {
    const primaryPayload = this.resolveModelPayload('paraphrase');
    const surroundingWithMemory = params.useSurroundingContext !== false
      ? this.withManuscriptMemoryContext(params.surroundingContext, 1200)
      : (params.surroundingContext || '');
    const customInstrWithMemory = (() => {
      const memoryNote = this.manuscriptMemory.formatForPrompt(700);
      const base = String(params.customInstruction || '').trim();
      if (!memoryNote || params.useSurroundingContext !== false) return base || undefined;
      return base ? `${base}\n\n${memoryNote}` : memoryNote;
    })();

    const { data, usedPayload } = await this.postJsonWithSmartFallback<ParaphraseResponse>(
      '/api/ai/paraphrase',
      (p) => ({
        text: params.text,
        selectionType: params.selectionType,
        documentType: params.documentType || 'novel_sfw',
        style: params.style || 'natural',
        customInstruction: customInstrWithMemory,
        surroundingContext: surroundingWithMemory || undefined,
        contextBefore: params.contextBefore,
        contextAfter: params.contextAfter,
        useSurroundingContext: params.useSurroundingContext,
        isDocUncensored: params.isDocUncensored,
        modelId: p.modelId,
        customKey: p.customKey,
        customBaseUrl: p.customBaseUrl,
        customModel: p.customModel
      }),
      primaryPayload,
      'Paraphrase'
    );

    if (!data || !Array.isArray(data.alternatives)) {
      throw new Error('Paraphrase service returned an unexpected payload without alternatives.');
    }
    const snap = this.recordTaskUsage({
      modelId: usedPayload.modelId,
      customModel: usedPayload.customModel,
      task: 'paraphrase',
      rawUsage: (data as any).usage,
      promptText: params.text,
      outputText: JSON.stringify(data.alternatives),
      modelName: data.modelUsed
    });
    return { ...data, usage: snap };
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
    modelUsed?: string;
    usage?: ModelUsageSnapshot;
    error?: string;
  }> {
    const taskRole = req.action === 'grammar' ? 'review' : req.action === 'style' ? 'paraphrase' : 'generation';
    const primaryPayload = this.resolveModelPayload(taskRole);
    const contextBeforeWithMemory = this.withManuscriptMemoryContext(req.contextBefore, 900);

    try {
      const { data, usedPayload } = await this.postJsonWithSmartFallback<{
        ok: boolean;
        correctedText?: string;
        suggestions?: Suggestion[];
        summary?: string;
        styledText?: string;
        stylePreset?: string;
        explanation?: string;
        generatedText?: string;
        prompt?: string;
        modelUsed?: string;
        usage?: any;
        error?: string;
      }>(
        '/api/ai/content-assist',
        (p) => ({
          action: req.action,
          text: req.text,
          prompt: req.prompt,
          stylePreset: req.stylePreset || 'vivid',
          contextBefore: contextBeforeWithMemory || req.contextBefore,
          contextAfter: req.contextAfter,
          documentTitle: req.documentTitle,
          isUncensored: req.isUncensored,
          modelId: p.modelId,
          customKey: p.customKey,
          customBaseUrl: p.customBaseUrl,
          customModel: p.customModel
        }),
        primaryPayload,
        'AI Content Assist'
      );
      const snap = this.recordTaskUsage({
        modelId: usedPayload.modelId,
        customModel: usedPayload.customModel,
        task: 'assist',
        rawUsage: data.usage,
        promptText: `${req.prompt || ''}\n${req.text || ''}`,
        outputText: data.correctedText || data.styledText || data.generatedText || '',
        modelName: data.modelUsed
      });
      return { ...data, usage: snap };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Error connecting to AI Content Assist.'
      };
    }
  }

  /**
   * Generates 1 to 4 distinct rewrite variants for the inline word-level diff popover.
   */
  async generateRewriteVariants(params: {
    action: string;
    text: string;
    tone?: string;
    targetLanguage?: string;
    documentType?: string;
    style?: string;
    useContext?: boolean;
    customInstruction?: string;
    count?: number;
    contextBefore?: string;
    contextAfter?: string;
    documentTitle?: string;
    isUncensored?: boolean;
  }): Promise<{ ok: boolean; variants: string[]; usage?: ModelUsageSnapshot; error?: string }> {
    const sourceText = String(params.text || '').trim();
    if (!sourceText) {
      return { ok: false, variants: [], error: 'Select a passage first to rewrite.' };
    }

    const desiredCount = Math.max(1, Math.min(4, params.count ?? 4));
    const actionInstructions: Record<string, string> = {
      improve: 'Improve clarity, flow, and phrasing while keeping the original meaning and voice.',
      humanize: 'Make the prose sound naturally human, warm, and idiomatic with varied sentence rhythm.',
      shorter: 'Make the text noticeably shorter and tighter while keeping every essential point.',
      longer: 'Expand the passage with natural nuance, richer detail, and smoother transitions.',
      simplify: 'Simplify vocabulary and sentence structure so it reads effortlessly and clearly.',
      grammar: 'Fix spelling, grammar, punctuation, and awkward phrasing with minimal unnecessary changes.',
      summarize: 'Distill the passage into a crisp, faithful summary.',
      tone: `Rewrite the passage in a ${params.tone || 'confident'} tone while preserving its core meaning.`,
      translate: `Translate the passage accurately and idiomatically into ${params.targetLanguage || 'Spanish'}.`,
      custom: params.customInstruction?.trim() || 'Refine the passage cleanly.'
    };

    const goal = actionInstructions[params.action] || params.customInstruction?.trim() || actionInstructions['improve'];
    const registerLine = [
      params.documentType ? `Register: ${params.documentType}` : '',
      params.style && params.style !== 'natural' ? `Style: ${params.style}` : ''
    ].filter(Boolean).join(' · ');
    const includeSurrounding = params.useContext !== false;
    const contextSnippet = includeSurrounding
      ? [
          params.contextBefore ? `Before: ${params.contextBefore.slice(-300)}` : '',
          params.contextAfter ? `After: ${params.contextAfter.slice(0, 300)}` : ''
        ].filter(Boolean).join('\n')
      : '';

    const prompt = desiredCount === 1
      ? `${goal}\n${params.documentTitle ? `Document: ${params.documentTitle}\n` : ''}${registerLine ? `${registerLine}\n` : ''}${contextSnippet ? `\n${contextSnippet}\n` : ''}\nRewrite this passage. Return ONLY the rewritten text without commentary, quotes, or markdown fences:\n\n${sourceText}`
      : `${goal}\n${params.documentTitle ? `Document: ${params.documentTitle}\n` : ''}${registerLine ? `${registerLine}\n` : ''}${contextSnippet ? `\n${contextSnippet}\n` : ''}\nProduce exactly ${desiredCount} genuinely distinct rewrite options for the passage below.\nReturn ONLY a valid JSON array of ${desiredCount} plain strings (e.g. ["option 1", "option 2"]). No preamble, no numbering, no markdown.\n\nPassage:\n${sourceText}`;

    try {
      const raw = await this.generateText(prompt, contextSnippet, 'fast', !!params.isUncensored);
      const usage = this.lastGenerateUsage() || undefined;
      const trimmed = String(raw || '').trim();
      if (!trimmed) {
        return { ok: false, variants: [], usage, error: 'The model returned an empty response.' };
      }

      if (desiredCount === 1) {
        return { ok: true, variants: [trimmed.replace(/^["']|["']$/g, '').trim()], usage };
      }

      const unfenced = trimmed.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      let variants: string[] = [];
      try {
        const parsed = JSON.parse(unfenced);
        if (Array.isArray(parsed)) {
          variants = parsed.map(x => (typeof x === 'string' ? x.trim() : String(x?.text || '').trim())).filter(Boolean);
        } else if (parsed && Array.isArray(parsed.variants)) {
          variants = parsed.variants.map((x: any) => String(x || '').trim()).filter(Boolean);
        }
      } catch {
        const bracketMatch = unfenced.match(/\[[\s\S]*\]/);
        if (bracketMatch) {
          try {
            const parsed = JSON.parse(bracketMatch[0]);
            if (Array.isArray(parsed)) {
              variants = parsed.map(x => String(x || '').trim()).filter(Boolean);
            }
          } catch {}
        }
      }

      if (variants.length === 0) {
        const lines = unfenced
          .split(/\n{2,}/)
          .map(l => l.replace(/^\d+[\.)]\s*/, '').replace(/^[-*]\s*/, '').trim())
          .filter(Boolean);
        variants = lines.length > 0 ? lines.slice(0, desiredCount) : [unfenced];
      }

      const unique = Array.from(new Set(variants)).slice(0, desiredCount);
      return { ok: true, variants: unique, usage };
    } catch (err: any) {
      return {
        ok: false,
        variants: [],
        error: err?.message || 'Rewrite request failed. Check your active model settings.'
      };
    }
  }

  /**
   * Extract structured Manuscript Memory (characters, lore, tone, continuity) from chapter text.
   */
  async extractManuscriptMemoryFromChapter(chapterText: string, docTitle?: string): Promise<{
    toneAndVoice?: string;
    styleRules?: string;
    continuityNotes?: string;
    characters: Array<{ name: string; role?: string; traits?: string }>;
    worldAndLore: Array<{ term: string; details?: string }>;
  }> {
    const clean = String(chapterText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length < 40) {
      throw new Error('Write at least a few sentences in the active chapter before extracting memory.');
    }
    const sample = clean.slice(0, 7500);
    const prompt = `Analyze this manuscript excerpt${docTitle ? ` ("${docTitle}")` : ''} and extract key story memory for continuity.
Return ONLY valid JSON matching this schema (no markdown fences):
{
  "toneAndVoice": "1 concise sentence describing narrative POV, tense, and emotional tone",
  "styleRules": "1 concise sentence describing prose rhythm or stylistic conventions",
  "continuityNotes": "Key timeline facts, physical states, or unresolved plot threads",
  "characters": [{"name": "Full/Known Name", "role": "Protagonist / Ally / etc.", "traits": "Key voice, appearance, or motivation"}],
  "worldAndLore": [{"term": "Location, Organization, or Concept", "details": "Brief canonical fact"}]
}

Excerpt:
${sample}`;

    const raw = await this.generateText(prompt, '', 'fast', true);
    const parsed = this.parseJsonLoose(raw);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Could not parse structured memory from model output.');
    }
    return {
      toneAndVoice: typeof parsed.toneAndVoice === 'string' ? parsed.toneAndVoice : '',
      styleRules: typeof parsed.styleRules === 'string' ? parsed.styleRules : '',
      continuityNotes: typeof parsed.continuityNotes === 'string' ? parsed.continuityNotes : '',
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      worldAndLore: Array.isArray(parsed.worldAndLore) ? parsed.worldAndLore : []
    };
  }

  /**
   * Audit one or more chapters against Manuscript Memory for character names, voice consistency,
   * and timeline/lore continuity. Merges zero-cost offline name-drift checks with AI review.
   */
  async auditManuscriptContinuity(
    chapters: Array<{ id: string; title: string; text: string }>,
    scopeLabel = 'Manuscript'
  ): Promise<ContinuityAuditIssue[]> {
    const cleanChapters = chapters
      .map(c => ({
        id: c.id,
        title: (c.title || 'Untitled Chapter').trim(),
        text: String(c.text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      }))
      .filter(c => c.text.length > 0);

    if (cleanChapters.length === 0) {
      return [];
    }

    const mem = this.manuscriptMemory.memory();
    const canonicalNames = [
      ...mem.characters.map(c => c.name),
      ...mem.worldAndLore.map(w => w.term)
    ];
    const localIssues = runLocalConsistencyScan(cleanChapters, canonicalNames);

    const perChapterBudget = Math.max(700, Math.floor(9000 / cleanChapters.length));
    const digest = cleanChapters
      .map((c, idx) => `### Chapter ${idx + 1}: ${c.title}\n${c.text.slice(0, perChapterBudget)}`)
      .join('\n\n---\n\n');
    const memoryBlock = this.manuscriptMemory.formatForPrompt(1600);

    const prompt = `You are a meticulous developmental line editor auditing ${scopeLabel} for continuity, character names, timeline logic, and narrative voice consistency.
${memoryBlock ? `\n${memoryBlock}\n` : '\n(No explicit Manuscript Memory saved yet — check internal consistency across the chapters below.)\n'}
Return ONLY a valid JSON array (no markdown fences) of up to 10 concrete issues. Each item must match:
{
  "category": "character_name" | "continuity" | "voice" | "timeline",
  "severity": "critical" | "suggestion",
  "chapterTitle": "Exact chapter title where the issue appears",
  "quote": "Exact short phrase (3-12 words) from that chapter",
  "explanation": "Concise 1-sentence reason referencing canonical fact or cross-chapter drift",
  "suggestedFix": "Optional exact replacement for quote if a direct fix applies, otherwise empty string"
}
If everything is consistent, return [].

Chapters:
${digest}`;

    try {
      const raw = await this.generateText(prompt, '', 'fast', true);
      const parsed = this.parseJsonLoose(raw);
      const aiList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.issues)
          ? parsed.issues
          : [];

      const mappedAi: ContinuityAuditIssue[] = aiList
        .filter((x: any) => x && (x.explanation || x.quote))
        .slice(0, 12)
        .map((x: any, idx: number) => {
          const chTitle = String(x.chapterTitle || cleanChapters[0].title).trim();
          const matchedChapter = cleanChapters.find(
            c => c.title.toLowerCase() === chTitle.toLowerCase()
          ) || cleanChapters.find(
            c => chTitle.toLowerCase().includes(c.title.toLowerCase()) || c.title.toLowerCase().includes(chTitle.toLowerCase())
          );
          const rawCat = String(x.category || 'continuity');
          const category: ContinuityAuditIssue['category'] =
            rawCat === 'character_name' || rawCat === 'voice' || rawCat === 'timeline'
              ? rawCat
              : 'continuity';
          return {
            id: `ai-cont-${idx}-${Date.now()}`,
            category,
            severity: x.severity === 'critical' ? 'critical' : 'suggestion',
            source: 'ai',
            chapterId: matchedChapter?.id || cleanChapters[0].id,
            chapterTitle: matchedChapter?.title || chTitle,
            quote: String(x.quote || '').trim(),
            explanation: String(x.explanation || '').trim(),
            suggestedFix: typeof x.suggestedFix === 'string' && x.suggestedFix.trim() ? x.suggestedFix.trim() : undefined
          };
        });

      const merged = [...localIssues];
      const seenQuotes = new Set(localIssues.map(i => `${i.chapterId}::${i.quote.toLowerCase()}`));
      for (const issue of mappedAi) {
        const key = `${issue.chapterId}::${issue.quote.toLowerCase()}`;
        if (issue.quote && seenQuotes.has(key)) continue;
        seenQuotes.add(key);
        merged.push(issue);
      }
      return merged;
    } catch (err) {
      if (localIssues.length > 0) return localIssues;
      throw err;
    }
  }

  /**
   * Expand concise scene beats / outline bullet points into polished draft prose respecting Manuscript Memory.
   */
  async expandSceneBeatsToDraft(params: {
    chapterTitle: string;
    beatsText: string;
    synopsis?: string;
    existingProse?: string;
    documentType?: string;
  }): Promise<string> {
    const beats = String(params.beatsText || '').trim();
    if (!beats) {
      throw new Error('Add at least one scene beat before expanding into prose.');
    }
    const baseContext = [
      params.synopsis ? `Chapter Synopsis: ${params.synopsis}` : '',
      params.existingProse ? `Recent Prose Tail:\n${params.existingProse.slice(-1000)}` : ''
    ].filter(Boolean).join('\n\n');
    const contextWithMemory = this.withManuscriptMemoryContext(baseContext, 1200);

    const prompt = `Write rich, publication-ready narrative prose for "${params.chapterTitle || 'Untitled Chapter'}" (${params.documentType || 'novel_sfw'}) by expanding every scene beat below in sequence.
Match the tone, tense, POV, and character details from Manuscript Memory. Output clean Markdown prose only (paragraphs, dialogue, and optional ### scene breaks) with no commentary or bullet lists.

Scene Beats:
${beats}`;

    const result = await this.generateText(prompt, contextWithMemory, 'fast', true);
    const trimmed = String(result || '').trim();
    if (!trimmed) {
      throw new Error('The model returned an empty draft.');
    }
    return trimmed;
  }
}


