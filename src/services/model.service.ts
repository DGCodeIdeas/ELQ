import { Injectable, signal, computed, inject } from '@angular/core';
import { CryptoService, ByokProviderId } from './crypto.service';
import { VaultContextService } from './vault-context.service';
import { UsageTrackerService, type ModelUsageSnapshot } from './usage-tracker.service';
import {
  discoverProviderModelsDirectly,
  isCustomArenaBaseUrl,
  parseApiResponseText,
  resolveBrowserCorsTarget
} from '../utils/ai-http.util';

export type BackendHealthState =
  | 'untested'
  | 'checking'
  | 'online'
  | 'missing_key'
  | 'static_spa'
  | 'warmup'
  | 'forbidden'
  | 'unreachable';

export interface BackendHealthStatus {
  state: BackendHealthState;
  httpStatus: number;
  latencyMs: number;
  hasGeminiKey: boolean;
  pollinationsCooldownRemainingSec: number;
  summary: string;
  detail: string;
  checkedAt: number;
}

export type ModelCapabilityTone = 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface ModelCapability {
  name: string;
  badgeColor: ModelCapabilityTone;
}

export type ModelCategory =
  | 'openrouter'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'instant-free'
  | 'local'
  | 'arena';

export type ModelApiHost =
  | 'openrouter'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'pollinations'
  | 'ollama'
  | 'arena';

export type LiveProviderHost =
  | 'openrouter'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'arena';

export interface LiveProviderTabMeta {
  id: LiveProviderHost;
  label: string;
  fullName: string;
  tier: ModelTier;
  tierLabel: 'Free / Trial' | 'Paid BYOK';
  subtitle: string;
  requirements: string;
  placeholder: string;
  signupUrl: string;
  supportsBaseUrl?: boolean;
  defaultBaseUrl?: string;
  endpointNote?: string;
  prefixNote?: string;
}

export type ModelGroupingMode = 'creator' | 'host';
export type ModelTier = 'free' | 'paid';
export type ModelModality = 'text' | 'embedding' | 'tts' | 'transcribe' | 'image' | 'video' | 'music' | 'world';
export type KeyRequirement = 'none' | 'free-key' | 'trial-credits' | 'paid-key' | 'local';

export type ProviderSyncStatus = 'idle' | 'syncing' | 'synced' | 'cooldown' | 'error';

export interface ProviderSyncState {
  status: ProviderSyncStatus;
  lastSyncedAt?: number;
  cooldownUntil?: number;
  backoffLevel: number;
  error?: string;
  count?: number;
}

export interface LiveSyncedModelEntry {
  id: string;
  rawId: string;
  name: string;
  creator: string;
  apiHost: ModelApiHost;
  contextWindow: string;
  contextNum: number;
  tier: ModelTier;
  isRouter?: boolean;
  pricingPromptPer1M?: number;
  pricingCompletionPer1M?: number;
}

export interface DiagnosticTaskCheck {
  taskId: string;
  label: string;
  status: 'passed' | 'degraded' | 'failed';
  latencyMs: number;
  detail: string;
}

export interface ModelDiagnosticSuiteResult {
  ok: boolean;
  status: 'untested' | 'running' | 'passed' | 'degraded' | 'failed';
  totalLatencyMs?: number;
  passedCount?: number;
  degradedCount?: number;
  failedCount?: number;
  fallbackUsed?: boolean;
  fallbackModelId?: string;
  fallbackReason?: string;
  routingMode?: string;
  rawModelReported?: string;
  usage?: ModelUsageSnapshot;
  retryAfterSec?: number;
  cooldownRemainingSec?: number;
  snippet?: string;
  audioBase64?: string;
  audioMimeType?: string;
  imageDataUrl?: string;
  error?: string;
  checks: DiagnosticTaskCheck[];
  lastRunAt?: number;
}

export interface CuratedModel {
  id: string;
  name: string;
  provider: string;
  creator: string;
  apiHost: ModelApiHost;
  apiHostLabel: string;
  category: ModelCategory;
  tier: ModelTier;
  modality: ModelModality;
  architecture: string;
  version: string;
  description: string;
  contextWindow: string;
  contextNum: number;
  speedTokPerSec: string;
  latencyTier: string;
  isFree: boolean;
  isLiveSynced?: boolean;
  isRouter?: boolean;
  pricingPromptPer1M?: number;
  pricingCompletionPer1M?: number;
  routingNote?: string;
  keyRequirement: KeyRequirement;
  vaultProvider?: ByokProviderId;
  authSummary: string;
  rateLimitSummary: string;
  freeTierDetails: string;
  keySetupUrl?: string;
  cooldownSeconds?: number;
  privacyTier: 'zero-leak-local' | 'zero-retention' | 'free-cloud' | 'paid-cloud';
  capabilities: ModelCapability[];
  limitations: string[];
  recommendedFor: 'grammar' | 'drafting' | 'paraphrase' | 'chat' | 'audio' | 'embedding' | 'media' | 'all';
  testedLatencyMs?: number;
  testStatus?: 'untested' | 'success' | 'degraded' | 'failed' | 'testing';
  lastTestedSnippet?: string;
  lastTestedError?: string;
}

export interface CustomModel {
  id: string;
  name: string;
  version: string;
  description: string;
  architecture: string;
  providerType: 'openai-compatible' | 'ollama' | 'custom-endpoint';
  endpointUrl: string;
  apiKey?: string;
  contextWindow: number;
  temperature: number;
  systemPrompt?: string;
  testedLatencyMs?: number;
  testStatus?: 'untested' | 'success' | 'degraded' | 'failed' | 'testing';
  lastTestedSnippet?: string;
  lastTestedError?: string;
  assignedTasks: {
    grammar: boolean;
    drafting: boolean;
    paraphrase: boolean;
    chat: boolean;
  };
  createdAt: number;
}

export interface TaskModelConfig {
  grammarModelId: string;
  draftingModelId: string;
  paraphraseModelId: string;
  chatModelId: string;
}

export interface ModelGroupSection {
  key: string;
  label: string;
  apiHost?: ModelApiHost;
  items: CuratedModel[];
}

export const DEFAULT_FREE_MODEL_ID = 'pollinations-openai-fast';

export type SmartPresetId = 'auto:best' | 'auto:free' | 'auto:quality' | 'auto:local';

export interface SmartPresetOption {
  id: SmartPresetId;
  name: string;
  shortDesc: string;
  rateLabel: string;
}

export const SMART_PRESET_OPTIONS: SmartPresetOption[] = [
  {
    id: 'auto:best',
    name: 'Smart Auto',
    shortDesc: 'Picks your best ready pinned or free cloud model with auto-fallback',
    rateLabel: 'Auto'
  },
  {
    id: 'auto:free',
    name: 'Fast & Free',
    shortDesc: 'Zero-cost cloud & Pollinations models with quota fallback',
    rateLabel: 'Free'
  },
  {
    id: 'auto:quality',
    name: 'Deep Prose',
    shortDesc: 'Prefers pinned or BYOK literary models, falls back to free tier',
    rateLabel: 'Best'
  },
  {
    id: 'auto:local',
    name: 'Local Private',
    shortDesc: 'Strictly local Ollama or self-hosted endpoints (zero cloud)',
    rateLabel: 'Local'
  }
];

export function isSmartPresetId(id?: string | null): id is SmartPresetId {
  const clean = (id || '').trim();
  return clean === 'auto:best' || clean === 'auto:free' || clean === 'auto:quality' || clean === 'auto:local';
}

export const API_HOST_LABELS: Record<ModelApiHost, string> = {
  openrouter: 'OpenRouter',
  groq: 'Groq Cloud',
  cerebras: 'Cerebras Cloud',
  mistral: 'Mistral La Plateforme',
  cohere: 'Cohere Trial',
  huggingface: 'Hugging Face Router',
  together: 'Together AI',
  pollinations: 'Pollinations AI',
  ollama: 'Local Ollama',
  arena: 'Arena AI'
};

export const LIVE_PROVIDER_TABS: LiveProviderTabMeta[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    fullName: 'OpenRouter (:free)',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Free & zero-price models routed via OpenRouter API',
    requirements: 'Free signup key (no card). 20 RPM; 50 RPD (<$10 history) or 1,000 RPD ($10+ lifetime).',
    placeholder: 'sk-or-v1-...',
    signupUrl: 'https://openrouter.ai/keys'
  },
  {
    id: 'groq',
    label: 'Groq',
    fullName: 'Groq Cloud LPU',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Low-latency LPU inference with live catalog discovery',
    requirements: 'Free signup key, no credit card. 30 RPM with generous daily quotas.',
    placeholder: 'gsk_...',
    signupUrl: 'https://console.groq.com/keys'
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    fullName: 'Cerebras Cloud',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Wafer-scale inference synced directly from Cerebras',
    requirements: 'Developer key from cloud.cerebras.ai.',
    placeholder: 'csk-...',
    signupUrl: 'https://cloud.cerebras.ai/'
  },
  {
    id: 'mistral',
    label: 'Mistral',
    fullName: 'Mistral La Plateforme',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Mistral Experiment tier models synced via /v1/models',
    requirements: 'Free Experiment tier key (console.mistral.ai). 1 RPS limit.',
    placeholder: 'mistral key...',
    signupUrl: 'https://console.mistral.ai/api-keys/'
  },
  {
    id: 'cohere',
    label: 'Cohere',
    fullName: 'Cohere Trial API',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Grounded models discovered via Cohere compatibility endpoint',
    requirements: 'Free Trial key without card. Capped at 20 RPM and 1,000 calls/month.',
    placeholder: 'cohere trial key...',
    signupUrl: 'https://dashboard.cohere.com/api-keys'
  },
  {
    id: 'huggingface',
    label: 'Hugging Face',
    fullName: 'Hugging Face Router',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Open-weight models via router.huggingface.co/v1',
    requirements: 'HF token with active monthly free Inference Providers credits.',
    placeholder: 'hf_...',
    signupUrl: 'https://huggingface.co/settings/tokens'
  },
  {
    id: 'together',
    label: 'Together',
    fullName: 'Together AI Serverless',
    tier: 'free',
    tierLabel: 'Free / Trial',
    subtitle: 'Open-weight models synced live from Together AI',
    requirements: 'API key from api.together.xyz.',
    placeholder: 'tgp_v1_...',
    signupUrl: 'https://api.together.xyz/settings/api-keys'
  },
  {
    id: 'arena',
    label: 'Arena AI',
    fullName: 'Arena AI (Paid BYOK)',
    tier: 'paid',
    tierLabel: 'Paid BYOK',
    subtitle: 'Direct models unlocked by your paid Arena key (avoid arena-auto for writing — it is tuned for coding)',
    requirements: 'Paid or promotional balance required for direct models. Calls use Authorization: Bearer with no silent fallback.',
    placeholder: 'arena_...',
    signupUrl: 'https://arena.ai',
    supportsBaseUrl: true,
    defaultBaseUrl: 'https://api.arena.ai/v1',
    endpointNote: 'Anthropic-compatible root URL: https://api.arena.ai (without /v1).'
  }
];

const SYNCABLE_HOSTS: Set<ModelApiHost> = new Set([
  'arena',
  'openrouter',
  'groq',
  'cerebras',
  'mistral',
  'cohere',
  'together',
  'huggingface',
  'ollama'
]);

const HOST_TO_CATEGORY: Record<ModelApiHost, ModelCategory> = {
  openrouter: 'openrouter',
  groq: 'groq',
  cerebras: 'cerebras',
  mistral: 'mistral',
  cohere: 'cohere',
  huggingface: 'huggingface',
  together: 'together',
  pollinations: 'instant-free',
  ollama: 'local',
  arena: 'arena'
};

const LIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const BACKOFF_STEPS_SEC = [60, 300, 900]; // 60s -> 5m -> 15m

@Injectable({
  providedIn: 'root'
})
export class ModelService {
  private readonly CUSTOM_MODELS_BASE = 'eloqui_custom_models';
  private readonly TASK_ROLES_BASE = 'eloqui_task_model_roles';
  private readonly GROUPING_MODE_BASE = 'eloqui_model_grouping_mode';
  private readonly LIVE_CACHE_BASE = 'eloqui_live_models_cache_v1';
  private readonly SYNC_STATE_BASE = 'eloqui_provider_sync_state_v1';
  private readonly PINNED_MODELS_BASE = 'eloqui_pinned_models_v1';
  private readonly PICKER_PREFS_BASE = 'eloqui_picker_prefs_v1';

  private crypto = inject(CryptoService, { optional: true });
  private vaultContext = inject(VaultContextService);
  private usageTracker = inject(UsageTrackerService);
  private inFlightSyncs = new Map<ModelApiHost, Promise<void>>();

  readonly liveProviderTabs = LIVE_PROVIDER_TABS;

  // --- ZERO-KEY FREE ROSTER (POLLINATIONS + LOCAL OLLAMA, NO GEMINI) ---
  readonly freeNoKeyModels: CuratedModel[] = [
    {
      id: 'pollinations-openai-fast',
      name: 'Pollinations Fast',
      provider: 'Pollinations AI',
      creator: 'Pollinations',
      apiHost: 'pollinations',
      apiHostLabel: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Public Proxy',
      version: 'openai-fast',
      description: 'Default instant zero-key model for writing, proofreading, and quick experiments.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP · polite cooldown',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['Shared 45s per-IP cooldown with no silent fallback'],
      recommendedFor: 'all'
    },
    {
      id: 'pollinations-deepseek',
      name: 'Pollinations DeepSeek',
      provider: 'Pollinations AI',
      creator: 'DeepSeek',
      apiHost: 'pollinations',
      apiHostLabel: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'DeepSeek',
      version: 'deepseek',
      description: 'Public zero-key DeepSeek route for brainstorming and structure checks.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Medium',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP · polite cooldown',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies with no silent fallback'],
      recommendedFor: 'chat'
    },
    {
      id: 'pollinations-mistral',
      name: 'Pollinations Mistral',
      provider: 'Pollinations AI',
      creator: 'Mistral',
      apiHost: 'pollinations',
      apiHostLabel: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral',
      version: 'mistral',
      description: 'Zero-key Mistral proxy for quick stylistic rewrites and dialogue.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP · polite cooldown',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies with no silent fallback'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'pollinations-llama',
      name: 'Pollinations Llama',
      provider: 'Pollinations AI',
      creator: 'Meta',
      apiHost: 'pollinations',
      apiHostLabel: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama',
      version: 'llama',
      description: 'Zero-key Llama route for rapid casual drafting and ideation.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP · polite cooldown',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies with no silent fallback'],
      recommendedFor: 'drafting'
    },
    {
      id: 'ollama-local',
      name: 'Local Ollama Node',
      provider: 'Local Machine',
      creator: 'Local',
      apiHost: 'ollama',
      apiHostLabel: 'Local Ollama',
      category: 'local',
      tier: 'free',
      modality: 'text',
      architecture: 'Self-Hosted',
      version: 'local',
      description: 'Run private local weights via Ollama or LM Studio with zero cloud retention.',
      contextWindow: 'Local',
      contextNum: 32768,
      speedTokPerSec: 'Hardware',
      latencyTier: 'Local',
      isFree: true,
      keyRequirement: 'local',
      authSummary: 'Configure URL in Local & Custom',
      rateLimitSummary: 'Unlimited (local GPU/CPU)',
      freeTierDetails: '100% offline capable',
      privacyTier: 'zero-leak-local',
      capabilities: [{ name: 'Zero Leak', badgeColor: 'success' }],
      limitations: ['Cloud previews require an HTTPS tunnel to reach localhost'],
      recommendedFor: 'all'
    }
  ];

  // Kept for clean backwards-compatible getters (zero hardcoded Gemini or paid seeds)
  readonly freeModels: CuratedModel[] = this.freeNoKeyModels;
  readonly paidModels: CuratedModel[] = [];

  readonly customModels = signal<CustomModel[]>([]);
  readonly groupingMode = signal<ModelGroupingMode>('creator');
  readonly liveModelsCache = signal<Record<string, { models: LiveSyncedModelEntry[]; syncedAt: number }>>({});
  readonly providerSyncStates = signal<Record<string, ProviderSyncState>>({});
  readonly pinnedModelIds = signal<string[]>([]);
  readonly syncAllTasks = signal<boolean>(true);
  readonly autoFallbackEnabled = signal<boolean>(true);

  readonly taskRoles = signal<TaskModelConfig>({
    grammarModelId: DEFAULT_FREE_MODEL_ID,
    draftingModelId: DEFAULT_FREE_MODEL_ID,
    paraphraseModelId: DEFAULT_FREE_MODEL_ID,
    chatModelId: DEFAULT_FREE_MODEL_ID
  });

  readonly suiteResults = signal<Record<string, ModelDiagnosticSuiteResult>>({});
  readonly pollinationsCooldownUntil = signal<number>(0);
  readonly nowTick = signal<number>(Date.now());
  readonly isBatchTesting = signal<boolean>(false);
  readonly batchCurrentModelId = signal<string | null>(null);
  readonly batchCompletedCount = signal<number>(0);
  readonly batchTotalCount = signal<number>(0);
  private batchAbortRequested = false;

  readonly backendHealth = signal<BackendHealthStatus>({
    state: 'untested',
    httpStatus: 0,
    latencyMs: 0,
    hasGeminiKey: false,
    pollinationsCooldownRemainingSec: 0,
    summary: 'Backend health not yet checked',
    detail: 'Checking /api/health endpoint...',
    checkedAt: 0
  });

  readonly pollinationsCooldownRemainingSec = computed(() => {
    const diff = this.pollinationsCooldownUntil() - this.nowTick();
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  });

  private materializeLiveEntry(entry: LiveSyncedModelEntry): CuratedModel {
    const isArena = entry.apiHost === 'arena';
    const hostLabel = API_HOST_LABELS[entry.apiHost] || entry.apiHost;
    return {
      id: entry.id,
      name: entry.name,
      provider: hostLabel,
      creator: entry.creator || 'Other',
      apiHost: entry.apiHost,
      apiHostLabel: hostLabel,
      category: HOST_TO_CATEGORY[entry.apiHost] || 'openrouter',
      tier: entry.tier,
      modality: 'text',
      architecture: entry.isRouter ? 'Router' : 'Live Synced',
      version: entry.rawId,
      description: isArena
        ? (entry.isRouter ? 'Dynamic Arena router (coding-tuned).' : 'Direct model synced live from your Arena AI key.')
        : `Discovered live from ${hostLabel}.`,
      contextWindow: entry.contextWindow || 'Auto',
      contextNum: entry.contextNum || 128000,
      speedTokPerSec: 'Live',
      latencyTier: 'Varies',
      isFree: entry.tier === 'free',
      isLiveSynced: true,
      isRouter: entry.isRouter,
      pricingPromptPer1M: entry.pricingPromptPer1M,
      pricingCompletionPer1M: entry.pricingCompletionPer1M,
      routingNote: isArena && entry.isRouter
        ? 'Tuned for coding tasks — prefer direct models for creative prose.'
        : undefined,
      keyRequirement: entry.tier === 'paid' ? 'paid-key' : 'free-key',
      vaultProvider: entry.apiHost === 'ollama' || entry.apiHost === 'pollinations'
        ? undefined
        : entry.apiHost as ByokProviderId,
      authSummary: entry.tier === 'paid' ? `Paid ${hostLabel} key` : `Free ${hostLabel} key`,
      rateLimitSummary: isArena ? 'Arena balance & key limits · no fallback' : 'Provider live tier rate limits',
      freeTierDetails: entry.tier === 'paid' ? 'Paid BYOK' : 'Live synced',
      privacyTier: entry.tier === 'paid' ? 'paid-cloud' : 'free-cloud',
      capabilities: [{ name: 'Live Synced', badgeColor: 'info' }],
      limitations: [isArena ? 'Requires paid or promotional Arena balance; no silent fallback.' : 'Synced politely from provider catalog cache (6h TTL).'],
      recommendedFor: 'all'
    };
  }

  readonly pollinationsModels = computed<CuratedModel[]>(() =>
    this.freeNoKeyModels.filter(m => m.apiHost === 'pollinations')
  );

  readonly localNodeModels = computed<CuratedModel[]>(() =>
    this.freeNoKeyModels.filter(m => m.apiHost === 'ollama')
  );

  readonly liveSyncedFreeModels = computed<CuratedModel[]>(() => {
    const out: CuratedModel[] = [];
    const seen = new Set<string>();
    const cache = this.liveModelsCache();
    for (const host of Object.keys(cache)) {
      const entries = cache[host]?.models || [];
      for (const e of entries) {
        if (e.tier !== 'free') continue;
        if (seen.has(e.id.toLowerCase())) continue;
        seen.add(e.id.toLowerCase());
        out.push(this.materializeLiveEntry(e));
      }
    }
    return out;
  });

  readonly liveSyncedPaidModels = computed<CuratedModel[]>(() => {
    const out: CuratedModel[] = [];
    const seen = new Set<string>();
    const cache = this.liveModelsCache();
    for (const host of Object.keys(cache)) {
      const entries = cache[host]?.models || [];
      for (const e of entries) {
        if (e.tier !== 'paid') continue;
        if (seen.has(e.id.toLowerCase())) continue;
        seen.add(e.id.toLowerCase());
        out.push(this.materializeLiveEntry(e));
      }
    }
    return out;
  });

  readonly liveModelsCount = computed(() =>
    this.liveSyncedFreeModels().length + this.liveSyncedPaidModels().length
  );

  readonly freeCatalog = computed<CuratedModel[]>(() => [
    ...this.freeNoKeyModels,
    ...this.liveSyncedFreeModels()
  ]);

  readonly paidCatalog = computed<CuratedModel[]>(() => [
    ...this.liveSyncedPaidModels()
  ]);

  readonly assignableTextModels = computed(() =>
    [...this.freeCatalog(), ...this.paidCatalog()].filter(m => m.modality === 'text')
  );

  liveModelsForHost(host: LiveProviderHost | ModelApiHost): CuratedModel[] {
    const entries = this.liveModelsCache()[host]?.models || [];
    const seen = new Set<string>();
    const out: CuratedModel[] = [];
    for (const e of entries) {
      if (seen.has(e.id.toLowerCase())) continue;
      seen.add(e.id.toLowerCase());
      out.push(this.materializeLiveEntry(e));
    }
    return out;
  }

  hasSavedKeyForHost(host: LiveProviderHost): boolean {
    if (!this.crypto) return false;
    return !!this.crypto.getActiveKeyForProvider(host);
  }

  getLiveProviderMeta(host: LiveProviderHost): LiveProviderTabMeta | undefined {
    return this.liveProviderTabs.find(t => t.id === host);
  }

  constructor() {
    this.reloadForNamespace(this.vaultContext.activeNamespace());
    if (typeof window !== 'undefined') {
      void this.checkBackendHealth();
      window.setInterval(() => {
        const now = Date.now();
        const hasPollinations = this.pollinationsCooldownUntil() > now;
        const states = this.providerSyncStates();
        const hasSyncCooldown = Object.values(states).some(s => (s.cooldownUntil || 0) > now);
        if (hasPollinations || hasSyncCooldown) {
          this.nowTick.set(now);
        }
      }, 1000);
    }
  }

  get allModels(): CuratedModel[] {
    return [...this.freeCatalog(), ...this.paidCatalog()];
  }

  get curatedModels(): CuratedModel[] {
    return [...this.freeNoKeyModels];
  }

  private keyName(base: string, namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, base);
  }

  setGroupingMode(mode: ModelGroupingMode) {
    this.groupingMode.set(mode);
    try {
      localStorage.setItem(this.keyName(this.GROUPING_MODE_BASE), mode);
    } catch {}
  }

  groupModelsBy(models: CuratedModel[], mode: ModelGroupingMode): ModelGroupSection[] {
    const buckets = new Map<string, ModelGroupSection>();
    for (const m of models) {
      const key = mode === 'creator' ? (m.creator || 'Other') : m.apiHost;
      const label = mode === 'creator' ? (m.creator || 'Other') : (m.apiHostLabel || API_HOST_LABELS[m.apiHost] || m.provider);
      const existing = buckets.get(key);
      if (existing) {
        existing.items.push(m);
      } else {
        buckets.set(key, {
          key,
          label,
          apiHost: mode === 'host' ? m.apiHost : undefined,
          items: [m]
        });
      }
    }
    return Array.from(buckets.values());
  }

  reloadForNamespace(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    for (const m of this.freeNoKeyModels) {
      m.testedLatencyMs = undefined;
      m.testStatus = 'untested';
      m.lastTestedSnippet = undefined;
      m.lastTestedError = undefined;
    }
    this.suiteResults.set({});
    this.customModels.set(this.loadCustomModels(ns));
    this.taskRoles.set(this.loadTaskRoles(ns));
    this.groupingMode.set(this.loadGroupingMode(ns));
    this.liveModelsCache.set(this.loadLiveCache(ns));
    this.providerSyncStates.set(this.loadSyncStates(ns));
    this.pinnedModelIds.set(this.loadPinnedModels(ns));
    const prefs = this.loadPickerPrefs(ns);
    this.syncAllTasks.set(prefs.syncAllTasks);
    this.autoFallbackEnabled.set(prefs.autoFallbackEnabled);
  }

  private loadPinnedModels(ns: string): string[] {
    try {
      const raw = localStorage.getItem(this.keyName(this.PINNED_MODELS_BASE, ns));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string' && x.trim()) : [];
    } catch {
      return [];
    }
  }

  private loadPickerPrefs(ns: string): { syncAllTasks: boolean; autoFallbackEnabled: boolean } {
    try {
      const raw = localStorage.getItem(this.keyName(this.PICKER_PREFS_BASE, ns));
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        syncAllTasks: parsed?.syncAllTasks !== false,
        autoFallbackEnabled: parsed?.autoFallbackEnabled !== false
      };
    } catch {
      return { syncAllTasks: true, autoFallbackEnabled: true };
    }
  }

  private persistPickerPrefs() {
    try {
      localStorage.setItem(this.keyName(this.PICKER_PREFS_BASE), JSON.stringify({
        syncAllTasks: this.syncAllTasks(),
        autoFallbackEnabled: this.autoFallbackEnabled()
      }));
    } catch {}
  }

  setSyncAllTasks(enabled: boolean) {
    this.syncAllTasks.set(Boolean(enabled));
    this.persistPickerPrefs();
  }

  setAutoFallbackEnabled(enabled: boolean) {
    this.autoFallbackEnabled.set(Boolean(enabled));
    this.persistPickerPrefs();
  }

  isPinned(id: string): boolean {
    const clean = (id || '').trim().toLowerCase();
    return this.pinnedModelIds().some(p => p.toLowerCase() === clean);
  }

  togglePinModel(id: string) {
    const clean = (id || '').trim();
    if (!clean || isSmartPresetId(clean)) return;
    const exists = this.isPinned(clean);
    const next = exists
      ? this.pinnedModelIds().filter(p => p.toLowerCase() !== clean.toLowerCase())
      : [clean, ...this.pinnedModelIds()].slice(0, 16);
    this.pinnedModelIds.set(next);
    try {
      localStorage.setItem(this.keyName(this.PINNED_MODELS_BASE), JSON.stringify(next));
    } catch {}
  }

  clearNamespaceModels(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.keyName(this.CUSTOM_MODELS_BASE, ns));
      localStorage.removeItem(this.keyName(this.TASK_ROLES_BASE, ns));
      localStorage.removeItem(this.keyName(this.LIVE_CACHE_BASE, ns));
      localStorage.removeItem(this.keyName(this.SYNC_STATE_BASE, ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.reloadForNamespace(ns);
    }
  }

  private loadGroupingMode(namespace: string): ModelGroupingMode {
    try {
      const raw = localStorage.getItem(this.keyName(this.GROUPING_MODE_BASE, namespace));
      if (raw === 'host' || raw === 'creator') return raw;
    } catch {}
    return 'creator';
  }

  private loadLiveCache(namespace: string): Record<string, { models: LiveSyncedModelEntry[]; syncedAt: number }> {
    try {
      const raw = localStorage.getItem(this.keyName(this.LIVE_CACHE_BASE, namespace));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  }

  private persistLiveCache(cache: Record<string, { models: LiveSyncedModelEntry[]; syncedAt: number }>) {
    try {
      localStorage.setItem(this.keyName(this.LIVE_CACHE_BASE), JSON.stringify(cache));
    } catch {}
  }

  private loadSyncStates(namespace: string): Record<string, ProviderSyncState> {
    try {
      const raw = localStorage.getItem(this.keyName(this.SYNC_STATE_BASE, namespace));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  }

  private persistSyncStates(states: Record<string, ProviderSyncState>) {
    try {
      localStorage.setItem(this.keyName(this.SYNC_STATE_BASE), JSON.stringify(states));
    } catch {}
  }

  private updateSyncState(host: ModelApiHost, patch: Partial<ProviderSyncState>) {
    this.providerSyncStates.update(curr => {
      const prev = curr[host] || { status: 'idle', backoffLevel: 0 };
      const next = { ...curr, [host]: { ...prev, ...patch } };
      this.persistSyncStates(next);
      return next;
    });
  }

  isSyncableHost(host?: ModelApiHost): boolean {
    return !!host && SYNCABLE_HOSTS.has(host);
  }

  getProviderSyncState(host: ModelApiHost): ProviderSyncState {
    return this.providerSyncStates()[host] || { status: 'idle', backoffLevel: 0 };
  }

  getProviderCooldownRemainingSec(host: ModelApiHost): number {
    const until = this.providerSyncStates()[host]?.cooldownUntil || 0;
    const diff = until - this.nowTick();
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  formatLastSynced(ts?: number): string {
    if (!ts) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    return `${diffHr}h ago`;
  }

  // Polite lazy per-provider sync:
  // 1) Deduplicates in-flight calls
  // 2) Honors 6h TTL cache
  // 3) Honors active 429 exponential backoff cooldown
  // 4) Auto-syncs ONLY providers with a saved key (never hammers unconfigured endpoints)
  async ensureProviderSynced(apiHost: ModelApiHost): Promise<void> {
    if (!this.isSyncableHost(apiHost)) return;
    if (this.inFlightSyncs.has(apiHost)) {
      return this.inFlightSyncs.get(apiHost)!;
    }

    const cached = this.liveModelsCache()[apiHost];
    if (cached && cached.syncedAt && Date.now() - cached.syncedAt < LIVE_CACHE_TTL_MS) {
      return;
    }

    if (this.getProviderCooldownRemainingSec(apiHost) > 0) {
      return;
    }

    if (apiHost !== 'ollama') {
      const key = this.crypto?.getActiveKeyForProvider(apiHost);
      if (!key) return;
    } else {
      const hasOllama = this.customModels().some(
        cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434')
      );
      if (!hasOllama) return;
    }

    return this.executeProviderSync(apiHost);
  }

  // Manual single-provider Refresh button (bypasses 6h TTL, still respects cooldown & dedupe)
  async forceSyncProvider(apiHost: ModelApiHost): Promise<void> {
    if (!this.isSyncableHost(apiHost)) return;
    if (this.inFlightSyncs.has(apiHost)) {
      return this.inFlightSyncs.get(apiHost)!;
    }
    if (this.getProviderCooldownRemainingSec(apiHost) > 0) {
      return;
    }
    return this.executeProviderSync(apiHost);
  }

  private executeProviderSync(apiHost: ModelApiHost): Promise<void> {
    const task = (async () => {
      this.updateSyncState(apiHost, { status: 'syncing', error: undefined });
      try {
        if (apiHost === 'ollama') {
          const localNode = this.customModels().find(
            cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434')
          );
          if (!localNode?.endpointUrl) {
            this.updateSyncState(apiHost, { status: 'idle', error: 'Add a local Ollama endpoint under Local & Custom to sync tags.' });
            return;
          }
          const tagsUrl = localNode.endpointUrl.replace(/\/v1\/chat\/completions\/?$/i, '').replace(/\/+$/, '') + '/api/tags';
          const resp = await fetch(tagsUrl, { signal: AbortSignal.timeout(6000) });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const data = await resp.json().catch(() => null);
          const rawModels = Array.isArray(data?.models) ? data.models : [];
          const synced: LiveSyncedModelEntry[] = rawModels.slice(0, 60).map((m: any) => {
            const name = String(m?.name || m?.model || '').trim();
            return {
              id: name,
              rawId: name,
              name,
              creator: 'Local',
              apiHost: 'ollama',
              contextWindow: 'Local',
              contextNum: 32768,
              tier: 'free',
              pricingPromptPer1M: 0,
              pricingCompletionPer1M: 0
            };
          }).filter((m: LiveSyncedModelEntry) => !!m.id);
          const syncedAt = Date.now();
          this.liveModelsCache.update(curr => {
            const next = { ...curr, [apiHost]: { models: synced, syncedAt } };
            this.persistLiveCache(next);
            return next;
          });
          this.updateSyncState(apiHost, { status: 'synced', lastSyncedAt: syncedAt, cooldownUntil: undefined, backoffLevel: 0, count: synced.length, error: undefined });
          return;
        }

        const apiKey = this.crypto?.getActiveKeyForProvider(apiHost) || '';
        const baseUrl = apiHost === 'arena' ? this.crypto?.getActiveEndpointForProvider('arena') : undefined;

        const applyDirectDiscovery = async () => {
          const direct = await discoverProviderModelsDirectly(apiHost, apiKey, baseUrl);
          if (direct.status === 429) {
            const prevLevel = this.getProviderSyncState(apiHost).backoffLevel || 0;
            const retrySec = Number(direct.retryAfterSec || 0)
              || BACKOFF_STEPS_SEC[Math.min(prevLevel, BACKOFF_STEPS_SEC.length - 1)];
            const until = Date.now() + retrySec * 1000;
            this.nowTick.set(Date.now());
            this.updateSyncState(apiHost, {
              status: 'cooldown',
              cooldownUntil: until,
              backoffLevel: Math.min(prevLevel + 1, BACKOFF_STEPS_SEC.length - 1),
              error: direct.error || `Rate limited · retry in ${retrySec}s`
            });
            return;
          }
          if (!direct.ok || !Array.isArray(direct.models)) {
            this.updateSyncState(apiHost, {
              status: 'error',
              error: direct.error || 'Direct browser sync failed.'
            });
            return;
          }
          const syncedAt = direct.syncedAt || Date.now();
          const models = direct.models as LiveSyncedModelEntry[];
          this.liveModelsCache.update(curr => {
            const next = { ...curr, [apiHost]: { models, syncedAt } };
            this.persistLiveCache(next);
            return next;
          });
          this.updateSyncState(apiHost, {
            status: 'synced',
            lastSyncedAt: syncedAt,
            cooldownUntil: undefined,
            backoffLevel: 0,
            count: models.length,
            error: undefined
          });
        };

        // Route directly from the browser on static hosts or when Arena uses a custom Worker URL
        // (so the Worker receives the browser's Origin header and injects ARENA_API_KEY server-side).
        if (this.backendHealth().state === 'static_spa' || (apiHost === 'arena' && isCustomArenaBaseUrl(baseUrl))) {
          await applyDirectDiscovery();
          return;
        }

        const t0 = performance.now();
        const resp = await fetch('/api/providers/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            provider: apiHost,
            apiKey: apiKey || undefined,
            baseUrl: baseUrl || undefined
          })
        });
        const latencyMs = Math.max(1, Math.round(performance.now() - t0));

        const parsed = await parseApiResponseText<{
          ok?: boolean;
          models?: LiveSyncedModelEntry[];
          syncedAt?: number;
          error?: string;
          retryAfterSec?: number;
        }>(resp);

        if (parsed.isHtml && parsed.htmlKind === 'spa_index') {
          this.markStaticSpaDetected(resp.status, latencyMs);
          await applyDirectDiscovery();
          return;
        }

        if (resp.status === 429) {
          const prevLevel = this.getProviderSyncState(apiHost).backoffLevel || 0;
          const retrySec = Number(parsed.data?.retryAfterSec || resp.headers.get('retry-after') || 0)
            || BACKOFF_STEPS_SEC[Math.min(prevLevel, BACKOFF_STEPS_SEC.length - 1)];
          const until = Date.now() + retrySec * 1000;
          this.nowTick.set(Date.now());
          this.updateSyncState(apiHost, {
            status: 'cooldown',
            cooldownUntil: until,
            backoffLevel: Math.min(prevLevel + 1, BACKOFF_STEPS_SEC.length - 1),
            error: parsed.data?.error || `Rate limited · retry in ${retrySec}s`
          });
          return;
        }

        if (!resp.ok || !parsed.data?.ok || !Array.isArray(parsed.data.models)) {
          this.updateSyncState(apiHost, {
            status: 'error',
            error: parsed.data?.error || `Sync failed (HTTP ${resp.status})`
          });
          return;
        }

        const syncedAt = parsed.data.syncedAt || Date.now();
        const models = parsed.data.models;
        this.liveModelsCache.update(curr => {
          const next = { ...curr, [apiHost]: { models, syncedAt } };
          this.persistLiveCache(next);
          return next;
        });
        this.updateSyncState(apiHost, {
          status: 'synced',
          lastSyncedAt: syncedAt,
          cooldownUntil: undefined,
          backoffLevel: 0,
          count: models.length,
          error: undefined
        });
      } catch (err: any) {
        this.updateSyncState(apiHost, {
          status: 'error',
          error: err?.message || 'Network error during model sync'
        });
      } finally {
        this.inFlightSyncs.delete(apiHost);
      }
    })();

    this.inFlightSyncs.set(apiHost, task);
    return task;
  }

  private loadCustomModels(namespace: string): CustomModel[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.CUSTOM_MODELS_BASE, namespace));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((m: CustomModel) => {
            const id = String(m?.id || '').toLowerCase();
            return !id.startsWith('github:') && !id.startsWith('gemini');
          });
        }
      }
    } catch {}
    return [];
  }

  private isLegacyOrDeprecatedId(id?: string): boolean {
    if (!id) return true;
    const lower = id.trim().toLowerCase();
    return (
      lower.startsWith('gemini') ||
      lower.startsWith('pollinations-gemini') ||
      lower.startsWith('google/gemini') ||
      lower.startsWith('github:') ||
      lower.startsWith('lyria') ||
      lower.startsWith('veo') ||
      lower.startsWith('imagen') ||
      lower.startsWith('genie')
    );
  }

  private loadTaskRoles(namespace: string): TaskModelConfig {
    try {
      const stored = localStorage.getItem(this.keyName(this.TASK_ROLES_BASE, namespace));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (this.isLegacyOrDeprecatedId(parsed.grammarModelId)) parsed.grammarModelId = DEFAULT_FREE_MODEL_ID;
        if (this.isLegacyOrDeprecatedId(parsed.draftingModelId)) parsed.draftingModelId = DEFAULT_FREE_MODEL_ID;
        if (this.isLegacyOrDeprecatedId(parsed.chatModelId)) parsed.chatModelId = DEFAULT_FREE_MODEL_ID;
        if (this.isLegacyOrDeprecatedId(parsed.paraphraseModelId)) parsed.paraphraseModelId = DEFAULT_FREE_MODEL_ID;
        return parsed;
      }
    } catch {}
    return {
      grammarModelId: DEFAULT_FREE_MODEL_ID,
      draftingModelId: DEFAULT_FREE_MODEL_ID,
      paraphraseModelId: DEFAULT_FREE_MODEL_ID,
      chatModelId: DEFAULT_FREE_MODEL_ID
    };
  }

  normalizeModelIdWithProvider(provider: string, rawId: string): string {
    const clean = (rawId || '').trim();
    if (!clean) return '';
    const lower = clean.toLowerCase();
    if (provider === 'auto' || !provider) return clean;
    if (provider === 'arena') return lower.startsWith('arena:') ? clean : `arena:${clean}`;
    if (provider === 'openrouter') {
      if (lower.startsWith('openrouter:') || lower.startsWith('openrouter/')) return clean;
      return `openrouter:${clean}`;
    }
    if (provider === 'groq') return lower.startsWith('groq:') ? clean : `groq:${clean}`;
    if (provider === 'huggingface') return lower.startsWith('hf:') ? clean : `hf:${clean}`;
    if (provider === 'mistral') return lower.startsWith('mistral-api:') ? clean : `mistral-api:${clean}`;
    if (provider === 'cohere') return lower.startsWith('cohere:') ? clean : `cohere:${clean}`;
    if (provider === 'cerebras') return lower.startsWith('cerebras:') ? clean : `cerebras:${clean}`;
    if (provider === 'together') return lower.startsWith('together:') ? clean : `together:${clean}`;
    if (provider === 'pollinations') return lower.startsWith('pollinations-') ? clean : `pollinations-${clean}`;
    return clean;
  }

  addQuickModelById(provider: string, rawModelId: string, displayName?: string, apiKey?: string): CustomModel | null {
    const normalizedId = this.normalizeModelIdWithProvider(provider, rawModelId);
    if (!normalizedId) return null;

    const existingCurated = this.allModels.find(m => m.id.toLowerCase() === normalizedId.toLowerCase());
    if (existingCurated) return null;

    const existingCustom = this.customModels().find(
      m => m.id.toLowerCase() === normalizedId.toLowerCase() || m.name.toLowerCase() === normalizedId.toLowerCase()
    );
    if (existingCustom) {
      if (apiKey && apiKey.trim()) {
        const updated: CustomModel = { ...existingCustom, apiKey: apiKey.trim() };
        this.saveCustomModel(updated);
        return updated;
      }
      return existingCustom;
    }

    const cleanLabel = (displayName || '').trim() || normalizedId;
    const customEntry: CustomModel = {
      id: normalizedId,
      name: cleanLabel === normalizedId ? normalizedId : `${cleanLabel} (${normalizedId})`,
      version: 'custom-id',
      description: `User-added ${provider === 'auto' ? 'cloud' : provider} model (${normalizedId})`,
      architecture: provider === 'auto' ? 'Direct Model ID' : provider.toUpperCase(),
      providerType: 'openai-compatible',
      endpointUrl: '',
      apiKey: apiKey?.trim() || undefined,
      contextWindow: 128000,
      temperature: 0.7,
      assignedTasks: { grammar: true, drafting: true, paraphrase: true, chat: true },
      createdAt: Date.now()
    };
    this.saveCustomModel(customEntry);
    return customEntry;
  }

  saveCustomModel(model: CustomModel) {
    const existing = this.customModels().filter(m => m.id !== model.id);
    const updated = [model, ...existing];
    this.customModels.set(updated);
    localStorage.setItem(this.keyName(this.CUSTOM_MODELS_BASE), JSON.stringify(updated));
  }

  deleteCustomModel(id: string) {
    const updated = this.customModels().filter(m => m.id !== id);
    this.customModels.set(updated);
    localStorage.setItem(this.keyName(this.CUSTOM_MODELS_BASE), JSON.stringify(updated));
  }

  setTaskRole(task: keyof TaskModelConfig, modelId: string) {
    const current = { ...this.taskRoles(), [task]: modelId };
    this.taskRoles.set(current);
    localStorage.setItem(this.keyName(this.TASK_ROLES_BASE), JSON.stringify(current));
  }

  applyModelSelection(task: keyof TaskModelConfig, modelId: string, forceAll?: boolean) {
    const syncAll = forceAll ?? this.syncAllTasks();
    if (syncAll) {
      const next: TaskModelConfig = {
        grammarModelId: modelId,
        draftingModelId: modelId,
        paraphraseModelId: modelId,
        chatModelId: modelId
      };
      this.taskRoles.set(next);
      localStorage.setItem(this.keyName(this.TASK_ROLES_BASE), JSON.stringify(next));
    } else {
      this.setTaskRole(task, modelId);
    }
  }

  private pickReadyFromCandidates(candidates: CuratedModel[]): CuratedModel | undefined {
    const pollCooldown = this.pollinationsCooldownRemainingSec() > 0;
    return candidates.find(m => {
      if (!this.hasKeyForModel(m)) return false;
      if (m.apiHost === 'pollinations' && pollCooldown) return false;
      if (m.isRouter) return false;
      return true;
    }) || candidates.find(m => this.hasKeyForModel(m));
  }

  resolveEffectiveModelId(
    rawId: string,
    _taskRole?: keyof TaskModelConfig,
    options?: { forceFree?: boolean }
  ): string {
    const clean = (rawId || '').trim() || DEFAULT_FREE_MODEL_ID;
    const pinnedSet = new Set(this.pinnedModelIds().map(p => p.toLowerCase()));
    const freePool = this.freeCatalog().filter(m => m.modality === 'text' && m.apiHost !== 'ollama');
    const paidPool = this.paidCatalog().filter(m => m.modality === 'text');
    const readyFree = freePool.filter(m => m.apiHost !== 'pollinations' && this.hasKeyForModel(m));
    const readyPaid = paidPool.filter(m => this.hasKeyForModel(m));
    const localCustom = this.customModels().find(cm =>
      cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234')
    );

    if (options?.forceFree || clean === 'auto:free') {
      const pinnedFree = readyFree.find(m => pinnedSet.has(m.id.toLowerCase()));
      if (pinnedFree) return pinnedFree.id;
      const pickedLiveFree = this.pickReadyFromCandidates(readyFree);
      if (pickedLiveFree) return pickedLiveFree.id;
      const pollReady = this.pickReadyFromCandidates(freePool.filter(m => m.apiHost === 'pollinations'));
      return pollReady?.id || DEFAULT_FREE_MODEL_ID;
    }

    if (clean === 'auto:local') {
      return localCustom?.id || 'ollama-local';
    }

    if (clean === 'auto:quality') {
      const pinnedQuality = [...readyPaid, ...readyFree].find(m => pinnedSet.has(m.id.toLowerCase()) && !m.isRouter);
      if (pinnedQuality) return pinnedQuality.id;
      const pickedPaid = this.pickReadyFromCandidates(readyPaid);
      if (pickedPaid) return pickedPaid.id;
      const pickedLiveFree = this.pickReadyFromCandidates(readyFree);
      if (pickedLiveFree) return pickedLiveFree.id;
      return DEFAULT_FREE_MODEL_ID;
    }

    if (clean === 'auto:best') {
      const pinnedReady = [...readyFree, ...readyPaid].find(m => pinnedSet.has(m.id.toLowerCase()) && !m.isRouter);
      if (pinnedReady) return pinnedReady.id;
      const pickedLiveFree = this.pickReadyFromCandidates(readyFree);
      if (pickedLiveFree) return pickedLiveFree.id;
      const pickedPaid = this.pickReadyFromCandidates(readyPaid);
      if (pickedPaid) return pickedPaid.id;
      const pollReady = this.pickReadyFromCandidates(freePool.filter(m => m.apiHost === 'pollinations'));
      return pollReady?.id || DEFAULT_FREE_MODEL_ID;
    }

    return clean;
  }

  getFallbackModelChain(primaryResolvedId: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>([primaryResolvedId.toLowerCase()]);
    const freePool = this.freeCatalog().filter(m => m.modality === 'text' && m.apiHost !== 'ollama');
    const readyLiveFree = freePool.filter(m => m.apiHost !== 'pollinations' && this.hasKeyForModel(m));
    const pollPool = freePool.filter(m => m.apiHost === 'pollinations');

    for (const candidate of [...readyLiveFree, ...pollPool]) {
      const key = candidate.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(candidate.id);
      if (out.length >= 3) break;
    }
    return out;
  }

  resolveVaultKeyForModel(modelId: string): string | undefined {
    if (!this.crypto) return undefined;
    const curated = this.allModels.find(m => m.id === modelId);
    if (curated?.vaultProvider) {
      return this.crypto.getActiveKeyForProvider(curated.vaultProvider);
    }
    const lower = (modelId || '').toLowerCase().trim();
    if (lower.startsWith('arena:')) return this.crypto.getActiveKeyForProvider('arena');
    if (lower.startsWith('groq:') || lower.includes('groq')) return this.crypto.getActiveKeyForProvider('groq');
    if (lower.startsWith('cerebras')) return this.crypto.getActiveKeyForProvider('cerebras');
    if (lower.startsWith('mistral-api:')) return this.crypto.getActiveKeyForProvider('mistral');
    if (lower.startsWith('cohere:')) return this.crypto.getActiveKeyForProvider('cohere');
    if (lower.startsWith('hf:')) return this.crypto.getActiveKeyForProvider('huggingface');
    if (lower.startsWith('together:')) return this.crypto.getActiveKeyForProvider('together');
    if (
      lower.startsWith('openrouter') ||
      lower.includes(':free') ||
      lower.includes('/')
    ) {
      return this.crypto.getActiveKeyForProvider('openrouter');
    }
    return undefined;
  }

  resolveVaultEndpointForModel(modelId: string): string | undefined {
    if (!this.crypto) return undefined;
    if ((modelId || '').toLowerCase().startsWith('arena:')) {
      return this.crypto.getActiveEndpointForProvider('arena');
    }
    return undefined;
  }

  hasKeyForModel(m: CuratedModel): boolean {
    if (m.keyRequirement === 'none') return true;
    if (m.vaultProvider && this.crypto) {
      if (this.crypto.getActiveKeyForProvider(m.vaultProvider)) return true;
      if (m.vaultProvider === 'arena' && isCustomArenaBaseUrl(this.crypto.getActiveEndpointForProvider('arena'))) {
        return true;
      }
      return false;
    }
    if (m.keyRequirement === 'local') {
      return this.customModels().some(cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234'));
    }
    return false;
  }

  private setSuiteResult(modelId: string, res: ModelDiagnosticSuiteResult) {
    this.suiteResults.update(curr => ({ ...curr, [modelId]: res }));
    if (res.cooldownRemainingSec && res.cooldownRemainingSec > 0) {
      this.pollinationsCooldownUntil.set(Date.now() + res.cooldownRemainingSec * 1000);
      this.nowTick.set(Date.now());
    }
  }

  markStaticSpaDetected(httpStatus = 200, latencyMs?: number) {
    this.backendHealth.set({
      state: 'static_spa',
      httpStatus,
      latencyMs: typeof latencyMs === 'number' ? latencyMs : (this.backendHealth().latencyMs || 0),
      hasGeminiKey: false,
      pollinationsCooldownRemainingSec: this.pollinationsCooldownRemainingSec(),
      summary: 'Direct Mode · Browser API',
      detail: 'Static host · calling CORS-enabled providers directly.',
      checkedAt: Date.now()
    });
  }

  async checkBackendHealth(): Promise<BackendHealthStatus> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offline: BackendHealthStatus = {
        state: 'unreachable',
        httpStatus: 0,
        latencyMs: 0,
        hasGeminiKey: false,
        pollinationsCooldownRemainingSec: 0,
        summary: 'Browser Offline',
        detail: 'Reconnect to check live proxy availability.',
        checkedAt: Date.now()
      };
      this.backendHealth.set(offline);
      return offline;
    }

    this.backendHealth.update(curr => ({ ...curr, state: 'checking' }));
    const t0 = performance.now();
    try {
      const resp = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const parsed = await parseApiResponseText<{
        status?: string;
        hasGeminiKey?: boolean;
        pollinationsCooldownRemainingSec?: number;
        error?: string;
      }>(resp);

      if (resp.ok && parsed.data && parsed.data.status === 'ok') {
        const cooldown = Number(parsed.data.pollinationsCooldownRemainingSec || 0);
        if (cooldown > 0) {
          this.pollinationsCooldownUntil.set(Date.now() + cooldown * 1000);
          this.nowTick.set(Date.now());
        }
        const okStatus: BackendHealthStatus = {
          state: 'online',
          httpStatus: resp.status,
          latencyMs,
          hasGeminiKey: false,
          pollinationsCooldownRemainingSec: cooldown,
          summary: 'Node API Online',
          detail: 'Server proxy ready for all live providers and Arena AI.',
          checkedAt: Date.now()
        };
        this.backendHealth.set(okStatus);
        return okStatus;
      }

      if (parsed.isHtml && parsed.htmlKind === 'spa_index') {
        this.markStaticSpaDetected(resp.status, latencyMs);
        return this.backendHealth();
      }

      const unknownStatus: BackendHealthStatus = {
        state: 'unreachable',
        httpStatus: resp.status,
        latencyMs,
        hasGeminiKey: false,
        pollinationsCooldownRemainingSec: 0,
        summary: `Unexpected Backend Response (HTTP ${resp.status})`,
        detail: parsed.data?.error || parsed.htmlTitle || 'Backend returned non-JSON payload for /api/health.',
        checkedAt: Date.now()
      };
      this.backendHealth.set(unknownStatus);
      return unknownStatus;
    } catch (err: any) {
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const netErr: BackendHealthStatus = {
        state: 'unreachable',
        httpStatus: 0,
        latencyMs,
        hasGeminiKey: false,
        pollinationsCooldownRemainingSec: 0,
        summary: 'Backend Probe Failed',
        detail: err?.message || 'Unable to reach /api/health.',
        checkedAt: Date.now()
      };
      this.backendHealth.set(netErr);
      return netErr;
    }
  }

  private async runBrowserCorsDiagnosticSuite(
    modelId: string,
    modality: ModelModality,
    customKey?: string,
    customModel?: CustomModel,
    customBaseUrl?: string
  ): Promise<ModelDiagnosticSuiteResult | null> {
    if (modality !== 'text') return null;
    const target = resolveBrowserCorsTarget(modelId, customKey, customModel, customBaseUrl);
    if (!target) return null;

    const suiteStart = Date.now();
    const checks: DiagnosticTaskCheck[] = [];
    let firstError: string | undefined;
    let snippet = '';

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(target.extraHeaders || {})
    };
    if (target.apiKey) headers['Authorization'] = `Bearer ${target.apiKey}`;

    const curated = this.allModels.find(m => m.id === modelId);
    let lastSuiteUsage: ModelUsageSnapshot | undefined;

    const callCorsPrompt = async (system: string, prompt: string): Promise<string> => {
      const doCall = async (includeTemp: boolean) => {
        const bodyObj: Record<string, any> = {
          model: target.modelName,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt }
          ],
          max_tokens: 1024
        };
        if (includeTemp) bodyObj['temperature'] = 0.2;
        return await fetch(target.endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(bodyObj)
        });
      };

      let resp = await doCall(true);
      if (resp.status === 400) {
        const errCheck = await resp.clone().json().catch(() => null);
        const msg = String(errCheck?.error?.message || errCheck?.message || '');
        if (/temperature/i.test(msg)) {
          resp = await doCall(false);
        }
      }
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => null);
        throw new Error(errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`);
      }
      const json = await resp.json().catch(() => null);
      const rawContent = json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text ?? '';
      const text = Array.isArray(rawContent)
        ? rawContent.map((p: any) => (typeof p === 'string' ? p : (p?.text || p?.content || ''))).join('').trim()
        : String(rawContent || '').trim();
      if (!text) throw new Error(`${target.providerLabel} (${target.modelName}) returned empty output`);
      lastSuiteUsage = this.usageTracker.recordUsageFromPayload({
        modelId,
        modelName: customModel?.name || curated?.name || target.modelName,
        providerLabel: curated?.apiHostLabel || target.providerLabel,
        task: 'suite',
        rawUsage: json?.usage,
        promptTextForEstimate: `${system}\n${prompt}`,
        outputTextForEstimate: text,
        tier: curated?.tier,
        endpointUrl: customModel?.endpointUrl || target.endpointUrl,
        providerType: customModel?.providerType,
        pricingPromptPer1M: curated?.pricingPromptPer1M,
        pricingCompletionPer1M: curated?.pricingCompletionPer1M
      });
      return text;
    };

    const t1 = Date.now();
    try {
      const reply = await callCorsPrompt('Reply in one concise sentence.', 'Confirm you are ready to edit a novel manuscript.');
      snippet = reply.slice(0, 120);
      checks.push({
        taskId: 'cors-prose',
        label: 'Direct CORS Prose',
        status: 'passed',
        latencyMs: Math.max(1, Date.now() - t1),
        detail: `${target.providerLabel} (${target.modelName}) via browser`
      });
    } catch (err: any) {
      firstError = err?.message || 'CORS request failed';
      checks.push({
        taskId: 'cors-prose',
        label: 'Direct CORS Prose',
        status: 'failed',
        latencyMs: Math.max(1, Date.now() - t1),
        detail: firstError
      });
    }

    const passedCount = checks.filter(c => c.status === 'passed').length;
    const failedCount = checks.filter(c => c.status === 'failed').length;
    return {
      ok: failedCount === 0 && passedCount > 0,
      status: failedCount === 0 && passedCount > 0 ? 'passed' : 'failed',
      totalLatencyMs: Math.max(1, Date.now() - suiteStart),
      passedCount,
      degradedCount: 0,
      failedCount,
      usage: lastSuiteUsage,
      snippet,
      error: firstError,
      checks,
      lastRunAt: Date.now()
    };
  }

  async runModelSuite(
    modelId: string,
    options?: { customModel?: CustomModel }
  ): Promise<ModelDiagnosticSuiteResult> {
    const curated = this.allModels.find(m => m.id === modelId);
    const modality: ModelModality = curated?.modality || 'text';
    const customModel = options?.customModel;
    const customKey = customModel?.apiKey || this.resolveVaultKeyForModel(modelId);
    const customBaseUrl = this.resolveVaultEndpointForModel(modelId);

    if (curated && !customModel) {
      if (curated.keyRequirement === 'local') {
        const localNode = this.customModels().find(cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234'));
        if (!localNode) {
          const missingLocal: ModelDiagnosticSuiteResult = {
            ok: false,
            status: 'failed',
            error: 'No local Ollama/LM Studio endpoint configured. Add your node under Free (No Key) → Local & Custom.',
            checks: [{
              taskId: 'local-config',
              label: 'Endpoint Config',
              status: 'failed',
              latencyMs: 1,
              detail: 'Missing local endpoint configuration'
            }],
            lastRunAt: Date.now()
          };
          this.setSuiteResult(modelId, missingLocal);
          return missingLocal;
        }
      }

      const hasCustomArenaWorker = (curated.vaultProvider === 'arena' || curated.id.toLowerCase().startsWith('arena:')) && isCustomArenaBaseUrl(customBaseUrl);
      if ((curated.keyRequirement === 'free-key' || curated.keyRequirement === 'trial-credits' || curated.keyRequirement === 'paid-key') && !customKey && !hasCustomArenaWorker) {
        const missingKey: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          error: `Missing ${curated.provider} key. Add your key in the BYOK tab.`,
          checks: [{
            taskId: 'auth-check',
            label: 'Key Check',
            status: 'failed',
            latencyMs: 1,
            detail: `No ${curated.vaultProvider || curated.provider} API key saved in BYOK`
          }],
          lastRunAt: Date.now()
        };
        this.setSuiteResult(modelId, missingKey);
        return missingKey;
      }
    }

    this.setSuiteResult(modelId, { ok: false, status: 'running', checks: [], lastRunAt: Date.now() });

    const t0 = performance.now();
    try {
      const usingArenaWorkerDirect = modelId.toLowerCase().startsWith('arena:') && isCustomArenaBaseUrl(customBaseUrl);
      if (this.backendHealth().state === 'static_spa' || usingArenaWorkerDirect) {
        const corsResult = await this.runBrowserCorsDiagnosticSuite(modelId, modality, customKey, customModel, customBaseUrl);
        if (corsResult) {
          this.setSuiteResult(modelId, corsResult);
          return corsResult;
        }
        const staticRes: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          totalLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
          failedCount: 1,
          error: 'This provider requires the Node backend (node server.ts) because its API blocks direct browser CORS requests.',
          checks: [],
          lastRunAt: Date.now()
        };
        this.setSuiteResult(modelId, staticRes);
        return staticRes;
      }

      const resp = await fetch('/api/ai/suite-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          modelId,
          modality,
          customKey: customKey || undefined,
          customBaseUrl: customBaseUrl || undefined,
          customModel: customModel || undefined,
          allowPollinationsFallback: false
        })
      });

      const clientLatency = Math.max(1, Math.round(performance.now() - t0));
      const parsed = await parseApiResponseText<any>(resp);

      if (parsed.isHtml && parsed.htmlKind === 'spa_index') {
        this.markStaticSpaDetected(resp.status);
        const corsResult = await this.runBrowserCorsDiagnosticSuite(modelId, modality, customKey, customModel, customBaseUrl);
        if (corsResult) {
          this.setSuiteResult(modelId, corsResult);
          return corsResult;
        }
        const staticRes: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          totalLatencyMs: clientLatency,
          failedCount: 1,
          error: 'Node API unavailable for server-proxied models on this static host.',
          checks: [],
          lastRunAt: Date.now()
        };
        this.setSuiteResult(modelId, staticRes);
        return staticRes;
      }

      const data = parsed.data || {};
      const checks: DiagnosticTaskCheck[] = Array.isArray(data.checks) ? data.checks : [];
      const derivedError = data.error || (!resp.ok ? `HTTP ${resp.status} diagnostic failure` : undefined);

      if (checks.length === 0 && derivedError) {
        checks.push({
          taskId: 'suite-error',
          label: 'Diagnostic Request',
          status: 'failed',
          latencyMs: clientLatency,
          detail: derivedError
        });
      }

      let suiteUsage: ModelUsageSnapshot | undefined;
      if (data.usage || data.ok) {
        suiteUsage = this.usageTracker.recordUsageFromPayload({
          modelId,
          modelName: customModel?.name || curated?.name || data.rawModelReported || modelId,
          providerLabel: curated?.apiHostLabel || curated?.provider,
          task: 'suite',
          rawUsage: data.usage,
          outputTextForEstimate: data.snippet || '',
          tier: curated?.tier,
          endpointUrl: customModel?.endpointUrl,
          providerType: customModel?.providerType,
          pricingPromptPer1M: curated?.pricingPromptPer1M,
          pricingCompletionPer1M: curated?.pricingCompletionPer1M
        });
      }

      const result: ModelDiagnosticSuiteResult = {
        ok: !!data.ok,
        status: data.status || (resp.ok && data.ok ? 'passed' : 'failed'),
        totalLatencyMs: data.totalLatencyMs || clientLatency,
        passedCount: data.passedCount ?? 0,
        degradedCount: data.degradedCount ?? 0,
        failedCount: data.failedCount ?? (derivedError ? 1 : 0),
        fallbackUsed: false,
        routingMode: data.routingMode,
        rawModelReported: data.rawModelReported,
        usage: suiteUsage,
        retryAfterSec: data.retryAfterSec,
        cooldownRemainingSec: data.cooldownRemainingSec,
        snippet: data.snippet || '',
        audioBase64: data.audioBase64,
        audioMimeType: data.audioMimeType,
        imageDataUrl: data.imageDataUrl,
        error: derivedError,
        checks,
        lastRunAt: Date.now()
      };

      this.setSuiteResult(modelId, result);
      return result;
    } catch (err: any) {
      const clientLatency = Math.max(1, Math.round(performance.now() - t0));
      const errRes: ModelDiagnosticSuiteResult = {
        ok: false,
        status: 'failed',
        totalLatencyMs: clientLatency,
        failedCount: 1,
        error: err?.message || 'Network connection error during diagnostic suite',
        checks: [{
          taskId: 'network',
          label: 'Connection',
          status: 'failed',
          latencyMs: clientLatency,
          detail: err?.message || 'Network failure'
        }],
        lastRunAt: Date.now()
      };
      this.setSuiteResult(modelId, errRes);
      return errRes;
    }
  }

  async runAllModelsSuite(models: CuratedModel[]): Promise<void> {
    if (this.isBatchTesting() || models.length === 0) return;
    this.batchAbortRequested = false;
    this.isBatchTesting.set(true);
    this.batchTotalCount.set(models.length);
    this.batchCompletedCount.set(0);

    try {
      await this.checkBackendHealth();
      for (let i = 0; i < models.length; i++) {
        if (this.batchAbortRequested) break;
        const m = models[i];
        this.batchCurrentModelId.set(m.id);
        await this.runModelSuite(m.id);
        this.batchCompletedCount.set(i + 1);
        if (!this.batchAbortRequested && i < models.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }
    } finally {
      this.isBatchTesting.set(false);
      this.batchCurrentModelId.set(null);
    }
  }

  stopBatchSuite() {
    this.batchAbortRequested = true;
  }

  async testModelProbe(
    modelId: string,
    customModel?: CustomModel,
    _samplePrompt?: string
  ): Promise<{ success: boolean; latencyMs: number; snippet: string; message: string }> {
    const suite = await this.runModelSuite(modelId, { customModel });
    return {
      success: suite.ok,
      latencyMs: suite.totalLatencyMs || 0,
      snippet: suite.snippet || '',
      message: suite.ok
        ? `Suite ${suite.status} (${suite.passedCount}/${suite.checks.length} passed) in ${suite.totalLatencyMs}ms`
        : `Suite failed: ${suite.error || 'Unknown error'}`
    };
  }

  async testModelConnection(model: CustomModel): Promise<{ success: boolean; latencyMs: number; message: string }> {
    const res = await this.testModelProbe(model.id, model);
    return {
      success: res.success,
      latencyMs: res.latencyMs,
      message: res.message
    };
  }

  getModelNameById(id: string): string {
    const clean = (id || '').trim();
    if (!clean) return 'Pollinations Fast';
    const preset = SMART_PRESET_OPTIONS.find(p => p.id === clean);
    if (preset) return preset.name;
    const curated = this.allModels.find(m => m.id === clean);
    if (curated) return curated.name;
    const custom = this.customModels().find(m => m.id === clean);
    if (custom) return custom.name;
    return clean;
  }
}
