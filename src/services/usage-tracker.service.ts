import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { VaultContextService } from './vault-context.service';

export type AiTaskCategory =
  | 'chat'
  | 'paraphrase'
  | 'rewrite'
  | 'review'
  | 'drafting'
  | 'assist'
  | 'suite';

export interface ModelUsageSnapshot {
  modelId: string;
  modelName?: string;
  providerLabel?: string;
  task?: AiTaskCategory;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  costUsd: number;
  promptCostUsd?: number;
  completionCostUsd?: number;
  isFree: boolean;
  isEstimatedTokens: boolean;
  isEstimatedCost: boolean;
  timestamp: number;
}

export interface ModelUsageAggregate {
  modelId: string;
  modelName: string;
  providerLabel: string;
  calls: number;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  hasExactCost: boolean;
  observedPromptPer1M?: number;
  observedCompletionPer1M?: number;
  lastCall?: ModelUsageSnapshot;
  lastUpdatedAt: number;
}

export interface ModelRateSummary {
  label: string;
  shortLabel: string;
  isFree: boolean;
  isLocal: boolean;
  promptPer1M?: number;
  completionPer1M?: number;
  source: 'free' | 'local' | 'catalog' | 'observed' | 'metered';
}

export function formatTokenCount(tokens: number): string {
  const n = Math.max(0, Math.round(Number(tokens) || 0));
  if (n >= 1_000_000) {
    const val = n / 1_000_000;
    return `${val >= 10 ? val.toFixed(1) : val.toFixed(2).replace(/\.00$/, '')}M`;
  }
  if (n >= 1_000) {
    const val = n / 1_000;
    return `${val >= 100 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(n);
}

export function formatCostUsd(costUsd: number, isFree = false): string {
  if (isFree) return '$0.00';
  const n = Number(costUsd);
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  if (n < 0.00005) return '<$0.0001';
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}

export function formatRatePer1M(per1M: number): string {
  const n = Number(per1M);
  if (!Number.isFinite(n) || n <= 0) return '$0';
  if (n < 0.01) return `$${n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  if (n < 10) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(1)}`;
}

export function isLocalModelHint(modelId: string, endpointUrl?: string, providerType?: string): boolean {
  const lower = String(modelId || '').toLowerCase().trim();
  const ep = String(endpointUrl || '').toLowerCase();
  return (
    lower === 'ollama-local' ||
    lower.startsWith('ollama:') ||
    providerType === 'ollama' ||
    ep.includes('localhost') ||
    ep.includes('127.0.0.1') ||
    ep.includes(':11434') ||
    ep.includes(':1234')
  );
}

export function isFreeModelHint(
  modelId: string,
  tier?: 'free' | 'paid',
  pricingPromptPer1M?: number,
  pricingCompletionPer1M?: number
): boolean {
  const lower = String(modelId || '').toLowerCase().trim();
  if (
    lower.startsWith('pollinations-') ||
    lower.includes(':free') ||
    lower === 'openrouter/free' ||
    lower === 'ollama-local'
  ) {
    return true;
  }
  if (
    typeof pricingPromptPer1M === 'number' &&
    typeof pricingCompletionPer1M === 'number' &&
    pricingPromptPer1M === 0 &&
    pricingCompletionPer1M === 0
  ) {
    return true;
  }
  if (tier === 'free' && pricingPromptPer1M === undefined && pricingCompletionPer1M === undefined) {
    return true;
  }
  return false;
}

@Injectable({
  providedIn: 'root'
})
export class UsageTrackerService {
  private readonly STORAGE_BASE = 'eloqui_model_usage_v1';
  private readonly BUDGET_BASE = 'eloqui_session_budget_v1';
  private vaultContext = inject(VaultContextService);

  readonly modelUsageMap = signal<Record<string, ModelUsageAggregate>>({});
  readonly lastReceipt = signal<ModelUsageSnapshot | null>(null);
  readonly taskReceipts = signal<Partial<Record<AiTaskCategory, ModelUsageSnapshot>>>({});
  readonly sessionBudgetUsd = signal<number | null>(null);
  readonly autoFallbackOnBudget = signal<boolean>(true);

  readonly totalCalls = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.calls || 0), 0)
  );

  readonly totalPromptTokens = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.promptTokens || 0), 0)
  );

  readonly totalCompletionTokens = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.completionTokens || 0), 0)
  );

  readonly totalReasoningTokens = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.reasoningTokens || 0), 0)
  );

  readonly totalTokens = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.totalTokens || 0), 0)
  );

  readonly totalCostUsd = computed(() =>
    Object.values(this.modelUsageMap()).reduce((sum, m) => sum + (m.totalCostUsd || 0), 0)
  );

  readonly isBudgetExceeded = computed(() => {
    const cap = this.sessionBudgetUsd();
    return typeof cap === 'number' && cap > 0 && this.totalCostUsd() >= cap;
  });

  readonly budgetProgressPct = computed(() => {
    const cap = this.sessionBudgetUsd();
    if (typeof cap !== 'number' || cap <= 0) return 0;
    return Math.min(100, Math.round((this.totalCostUsd() / cap) * 100));
  });

  readonly sortedModelUsage = computed<ModelUsageAggregate[]>(() =>
    Object.values(this.modelUsageMap())
      .filter(m => m.calls > 0)
      .sort((a, b) => b.totalCostUsd - a.totalCostUsd || b.totalTokens - a.totalTokens || b.lastUpdatedAt - a.lastUpdatedAt)
  );

  private lastNamespace = '';

  constructor() {
    this.reloadForNamespace(this.vaultContext.activeNamespace());
    effect(() => {
      const ns = this.vaultContext.activeNamespace();
      this.vaultContext.sessionEpoch();
      if (ns !== this.lastNamespace) {
        this.reloadForNamespace(ns);
      }
    });
  }

  private storageKey(ns?: string): string {
    const resolved = ns ? this.vaultContext.normalizeNamespace(ns) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(resolved, this.STORAGE_BASE);
  }

  private budgetStorageKey(ns?: string): string {
    const resolved = ns ? this.vaultContext.normalizeNamespace(ns) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(resolved, this.BUDGET_BASE);
  }

  reloadForNamespace(ns: string) {
    this.lastNamespace = this.vaultContext.normalizeNamespace(ns);
    this.lastReceipt.set(null);
    this.taskReceipts.set({});
    try {
      const rawBudget = localStorage.getItem(this.budgetStorageKey(this.lastNamespace));
      if (rawBudget) {
        const parsedB = JSON.parse(rawBudget);
        this.sessionBudgetUsd.set(typeof parsedB?.cap === 'number' && parsedB.cap > 0 ? parsedB.cap : null);
        this.autoFallbackOnBudget.set(parsedB?.autoFallback !== false);
      } else {
        this.sessionBudgetUsd.set(null);
        this.autoFallbackOnBudget.set(true);
      }
    } catch {
      this.sessionBudgetUsd.set(null);
      this.autoFallbackOnBudget.set(true);
    }
    try {
      const raw = localStorage.getItem(this.storageKey(this.lastNamespace));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.modelUsageMap.set(parsed);
          return;
        }
      }
    } catch {}
    this.modelUsageMap.set({});
  }

  private persistBudget() {
    try {
      localStorage.setItem(this.budgetStorageKey(), JSON.stringify({
        cap: this.sessionBudgetUsd(),
        autoFallback: this.autoFallbackOnBudget()
      }));
    } catch {}
  }

  setSessionBudget(usd: number | null) {
    const val = typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? Math.round(usd * 100) / 100 : null;
    this.sessionBudgetUsd.set(val);
    this.persistBudget();
  }

  setAutoFallbackOnBudget(enabled: boolean) {
    this.autoFallbackOnBudget.set(Boolean(enabled));
    this.persistBudget();
  }

  private persist(map: Record<string, ModelUsageAggregate>) {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(map));
    } catch {}
  }

  resetAllUsage() {
    this.modelUsageMap.set({});
    this.lastReceipt.set(null);
    this.taskReceipts.set({});
    try {
      localStorage.removeItem(this.storageKey());
    } catch {}
  }

  getUsageForModel(modelId: string): ModelUsageAggregate | undefined {
    const key = String(modelId || '').trim();
    if (!key) return undefined;
    const map = this.modelUsageMap();
    if (map[key]) return map[key];
    const lower = key.toLowerCase();
    const matchKey = Object.keys(map).find(k => k.toLowerCase() === lower);
    return matchKey ? map[matchKey] : undefined;
  }

  getRateSummary(params: {
    modelId: string;
    tier?: 'free' | 'paid';
    endpointUrl?: string;
    providerType?: string;
    pricingPromptPer1M?: number;
    pricingCompletionPer1M?: number;
  }): ModelRateSummary {
    const isLocal = isLocalModelHint(params.modelId, params.endpointUrl, params.providerType);
    if (isLocal) {
      return {
        label: 'Local ($0)',
        shortLabel: 'Local',
        isFree: true,
        isLocal: true,
        promptPer1M: 0,
        completionPer1M: 0,
        source: 'local'
      };
    }

    const isFree = isFreeModelHint(
      params.modelId,
      params.tier,
      params.pricingPromptPer1M,
      params.pricingCompletionPer1M
    );
    if (isFree) {
      return {
        label: 'Free ($0 / 1M)',
        shortLabel: 'Free',
        isFree: true,
        isLocal: false,
        promptPer1M: 0,
        completionPer1M: 0,
        source: 'free'
      };
    }

    if (
      typeof params.pricingPromptPer1M === 'number' ||
      typeof params.pricingCompletionPer1M === 'number'
    ) {
      const p = Number(params.pricingPromptPer1M || 0);
      const c = Number(params.pricingCompletionPer1M || 0);
      return {
        label: `${formatRatePer1M(p)} / ${formatRatePer1M(c)} per 1M`,
        shortLabel: `${formatRatePer1M(p)}/${formatRatePer1M(c)}`,
        isFree: p === 0 && c === 0,
        isLocal: false,
        promptPer1M: p,
        completionPer1M: c,
        source: 'catalog'
      };
    }

    const agg = this.getUsageForModel(params.modelId);
    if (
      agg &&
      (typeof agg.observedPromptPer1M === 'number' || typeof agg.observedCompletionPer1M === 'number')
    ) {
      const p = Number(agg.observedPromptPer1M || 0);
      const c = Number(agg.observedCompletionPer1M || 0);
      return {
        label: `${formatRatePer1M(p)} / ${formatRatePer1M(c)} per 1M`,
        shortLabel: `${formatRatePer1M(p)}/${formatRatePer1M(c)}`,
        isFree: false,
        isLocal: false,
        promptPer1M: p,
        completionPer1M: c,
        source: 'observed'
      };
    }

    return {
      label: 'Metered BYOK',
      shortLabel: 'Metered',
      isFree: false,
      isLocal: false,
      source: 'metered'
    };
  }

  recordUsageFromPayload(params: {
    modelId: string;
    modelName?: string;
    providerLabel?: string;
    task?: AiTaskCategory;
    rawUsage?: any;
    promptTextForEstimate?: string;
    outputTextForEstimate?: string;
    tier?: 'free' | 'paid';
    endpointUrl?: string;
    providerType?: string;
    pricingPromptPer1M?: number;
    pricingCompletionPer1M?: number;
  }): ModelUsageSnapshot {
    const modelId = String(params.modelId || '').trim() || 'unknown';
    const raw = params.rawUsage || {};

    const rawPrompt = Number(raw.prompt_tokens ?? raw.promptTokenCount ?? raw.input_tokens);
    const rawComp = Number(raw.completion_tokens ?? raw.candidatesTokenCount ?? raw.output_tokens);
    const rawReasoning = Number(
      raw.reasoning_tokens ??
      raw.completion_tokens_details?.reasoning_tokens ??
      raw.thoughtsTokenCount ??
      0
    );
    const rawTotal = Number(raw.total_tokens ?? raw.totalTokenCount);

    const hasExactTokens =
      (Number.isFinite(rawPrompt) && rawPrompt > 0) ||
      (Number.isFinite(rawComp) && rawComp > 0) ||
      (Number.isFinite(rawTotal) && rawTotal > 0);

    const estPrompt = params.promptTextForEstimate
      ? Math.max(1, Math.ceil(String(params.promptTextForEstimate).length / 4))
      : 0;
    const estComp = params.outputTextForEstimate
      ? Math.max(1, Math.ceil(String(params.outputTextForEstimate).length / 4))
      : 0;

    const promptTokens = Number.isFinite(rawPrompt) && rawPrompt >= 0 && hasExactTokens ? Math.round(rawPrompt) : estPrompt;
    const completionTokens = Number.isFinite(rawComp) && rawComp >= 0 && hasExactTokens ? Math.round(rawComp) : estComp;
    const reasoningTokens = Number.isFinite(rawReasoning) && rawReasoning > 0 ? Math.round(rawReasoning) : 0;
    const totalTokens =
      Number.isFinite(rawTotal) && rawTotal > 0
        ? Math.round(rawTotal)
        : promptTokens + completionTokens;

    const isLocal = isLocalModelHint(modelId, params.endpointUrl, params.providerType);
    const isFree =
      isLocal ||
      isFreeModelHint(modelId, params.tier, params.pricingPromptPer1M, params.pricingCompletionPer1M);

    const rawCost = Number(raw.costUsd ?? raw.cost ?? raw.cost_details?.upstream_inference_cost);
    const rawPromptCost = Number(raw.promptCostUsd ?? raw.cost_details?.upstream_inference_prompt_cost);
    const rawCompCost = Number(raw.completionCostUsd ?? raw.cost_details?.upstream_inference_completions_cost);

    let costUsd = 0;
    let isEstimatedCost = false;

    if (isFree) {
      costUsd = 0;
      isEstimatedCost = false;
    } else if (Number.isFinite(rawCost) && rawCost >= 0) {
      costUsd = rawCost;
      isEstimatedCost = Boolean(raw.isEstimatedCost);
    } else {
      const rate = this.getRateSummary({
        modelId,
        tier: params.tier,
        endpointUrl: params.endpointUrl,
        providerType: params.providerType,
        pricingPromptPer1M: params.pricingPromptPer1M,
        pricingCompletionPer1M: params.pricingCompletionPer1M
      });
      if (typeof rate.promptPer1M === 'number' || typeof rate.completionPer1M === 'number') {
        const pCost = (promptTokens / 1_000_000) * Number(rate.promptPer1M || 0);
        const cCost = (completionTokens / 1_000_000) * Number(rate.completionPer1M || 0);
        costUsd = pCost + cCost;
        isEstimatedCost = true;
      } else {
        costUsd = 0;
        isEstimatedCost = true;
      }
    }

    const snapshot: ModelUsageSnapshot = {
      modelId,
      modelName: params.modelName,
      providerLabel: params.providerLabel,
      task: params.task,
      promptTokens,
      completionTokens,
      reasoningTokens,
      totalTokens,
      costUsd,
      promptCostUsd: Number.isFinite(rawPromptCost) && rawPromptCost >= 0 ? rawPromptCost : undefined,
      completionCostUsd: Number.isFinite(rawCompCost) && rawCompCost >= 0 ? rawCompCost : undefined,
      isFree,
      isEstimatedTokens: !hasExactTokens && raw.isEstimatedTokens !== false,
      isEstimatedCost,
      timestamp: Date.now()
    };

    this.commitSnapshot(snapshot);
    return snapshot;
  }

  private commitSnapshot(snap: ModelUsageSnapshot) {
    const key = snap.modelId;
    const now = snap.timestamp || Date.now();

    this.modelUsageMap.update(curr => {
      const prev: ModelUsageAggregate = curr[key] || {
        modelId: key,
        modelName: snap.modelName || key,
        providerLabel: snap.providerLabel || '',
        calls: 0,
        promptTokens: 0,
        completionTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0,
        totalCostUsd: 0,
        hasExactCost: snap.isFree,
        lastUpdatedAt: now
      };

      let observedPromptPer1M = prev.observedPromptPer1M;
      let observedCompletionPer1M = prev.observedCompletionPer1M;
      if (!snap.isFree && !snap.isEstimatedCost) {
        if (typeof snap.promptCostUsd === 'number' && snap.promptTokens > 0) {
          observedPromptPer1M = (snap.promptCostUsd / snap.promptTokens) * 1_000_000;
        }
        if (typeof snap.completionCostUsd === 'number' && snap.completionTokens > 0) {
          observedCompletionPer1M = (snap.completionCostUsd / snap.completionTokens) * 1_000_000;
        }
      }

      const updated: ModelUsageAggregate = {
        ...prev,
        modelName: snap.modelName || prev.modelName,
        providerLabel: snap.providerLabel || prev.providerLabel,
        calls: prev.calls + 1,
        promptTokens: prev.promptTokens + snap.promptTokens,
        completionTokens: prev.completionTokens + snap.completionTokens,
        reasoningTokens: prev.reasoningTokens + snap.reasoningTokens,
        totalTokens: prev.totalTokens + snap.totalTokens,
        totalCostUsd: prev.totalCostUsd + snap.costUsd,
        hasExactCost: prev.hasExactCost || !snap.isEstimatedCost || snap.isFree,
        observedPromptPer1M,
        observedCompletionPer1M,
        lastCall: snap,
        lastUpdatedAt: now
      };

      const nextMap = { ...curr, [key]: updated };
      this.persist(nextMap);
      return nextMap;
    });

    this.lastReceipt.set(snap);
    if (snap.task) {
      this.taskReceipts.update(curr => ({ ...curr, [snap.task!]: snap }));
    }
  }

  formatCompactUsage(snap?: ModelUsageSnapshot | null): string {
    if (!snap) return '';
    const prefix = snap.isEstimatedTokens ? '~' : '';
    const tokStr = `${prefix}${formatTokenCount(snap.totalTokens)} tok`;
    const thinkStr = snap.reasoningTokens > 0 ? ` (${formatTokenCount(snap.reasoningTokens)} think)` : '';
    const costStr = snap.isFree
      ? 'Free'
      : snap.costUsd > 0
        ? `${snap.isEstimatedCost ? '~' : ''}${formatCostUsd(snap.costUsd)}`
        : 'Metered';
    return `${tokStr}${thinkStr} · ${costStr}`;
  }
}
