import { Injectable, signal, computed, inject } from '@angular/core';
import { CryptoService, ByokProviderId } from './crypto.service';
import { VaultContextService } from './vault-context.service';
import { parseApiResponseText, resolveBrowserCorsTarget } from '../utils/ai-http.util';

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
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'instant-free'
  | 'local'
  | 'gemini-paid'
  | 'arena';

export type ModelApiHost =
  | 'google-ai'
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

export type ModelGroupingMode = 'creator' | 'host';
export type ModelTier = 'free' | 'paid';
export type ModelModality = 'text' | 'embedding' | 'tts' | 'transcribe' | 'image' | 'video' | 'music' | 'world';
export type KeyRequirement = 'built-in' | 'none' | 'free-key' | 'trial-credits' | 'paid-key' | 'local';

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
  providerType: 'openai-compatible' | 'ollama' | 'gemini-finetuned' | 'custom-endpoint';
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

export const API_HOST_LABELS: Record<ModelApiHost, string> = {
  'google-ai': 'Google AI Studio',
  'openrouter': 'OpenRouter',
  'groq': 'Groq Cloud',
  'cerebras': 'Cerebras Cloud',
  'mistral': 'Mistral La Plateforme',
  'cohere': 'Cohere Trial',
  'huggingface': 'Hugging Face Router',
  'together': 'Together AI',
  'pollinations': 'Pollinations AI',
  'ollama': 'Local Ollama',
  'arena': 'Arena AI'
};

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
  'google-ai': 'gemini',
  'openrouter': 'openrouter',
  'groq': 'groq',
  'cerebras': 'cerebras',
  'mistral': 'mistral',
  'cohere': 'cohere',
  'huggingface': 'huggingface',
  'together': 'together',
  'pollinations': 'instant-free',
  'ollama': 'local',
  'arena': 'arena'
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

  private crypto = inject(CryptoService, { optional: true });
  private vaultContext = inject(VaultContextService);
  private inFlightSyncs = new Map<ModelApiHost, Promise<void>>();

  // --- CURATED FREE & BUILT-IN TIER ROSTER ---
  readonly freeModels: CuratedModel[] = [
    // 1. GOOGLE AI STUDIO — FREE / BUILT-IN
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 4 Fast',
      version: 'gemini-4-hydrogen',
      description: 'Default everyday writing, grammar review, paraphrasing, and manuscript chat model.',
      contextWindow: '1M',
      contextNum: 1000000,
      speedTokPerSec: 'Ultra Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Shared AI Studio free quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Default Engine', badgeColor: 'accent' },
        { name: 'Structured JSON', badgeColor: 'success' }
      ],
      limitations: ['Subject to shared free-tier rate limits during peak traffic'],
      recommendedFor: 'all'
    },
    {
      id: 'gemini-helium',
      name: 'Gemini Helium',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini Ultra-Light',
      version: 'gemini-helium',
      description: 'Ultra-low-latency text generation built for rapid inline completions and quick edits.',
      contextWindow: '1M',
      contextNum: 1000000,
      speedTokPerSec: 'Instant',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'High RPM free allowance',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Instant Drafts', badgeColor: 'info' }],
      limitations: ['Best for concise rewrites; use Hydrogen for nuanced long-form edits'],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-3.5-flash-lite',
      name: 'Gemini 3.5 Flash-Lite',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Flash-Lite',
      version: 'gemini-3.5-flash-lite',
      description: 'Lightweight high-throughput model ideal for bulk proofreading and fast lookups.',
      contextWindow: '1M',
      contextNum: 1000000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'High free-tier RPM',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'High Throughput', badgeColor: 'success' }],
      limitations: ['Lighter reasoning depth than Gemini 4 Hydrogen'],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-3.8-flash-lite-tts',
      name: 'Gemini 3.8 Flash-Lite TTS',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Neural TTS',
      version: 'gemini-3.8-flash-lite-tts',
      description: 'Fast natural speech synthesis for chapter read-aloud and voice previews.',
      contextWindow: 'Audio',
      contextNum: 32000,
      speedTokPerSec: 'Real-time',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Free TTS preview quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Read Aloud', badgeColor: 'info' }],
      limitations: ['Audio synthesis only; not assignable to text roles'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-3.8-flash-tts',
      name: 'Gemini 3.8 Flash TTS',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Studio Neural TTS',
      version: 'gemini-3.8-flash-tts',
      description: 'Expressive studio-grade narration with richer pacing and vocal nuance.',
      contextWindow: 'Audio',
      contextNum: 32000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Free TTS preview quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Expressive Voice', badgeColor: 'accent' }],
      limitations: ['Slightly higher latency than Flash-Lite TTS'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-3.5-transcribe',
      name: 'Gemini 3.5 Transcribe',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'transcribe',
      architecture: 'ASR Audio-to-Text',
      version: 'gemini-3.5-transcribe',
      description: 'High-accuracy dictation and voice memo transcription for drafting manuscripts.',
      contextWindow: 'Audio',
      contextNum: 64000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Shared AI Studio quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Dictation', badgeColor: 'info' }],
      limitations: ['Audio input only'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-3.5-transcribe-live',
      name: 'Gemini 3.5 Transcribe Live',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'transcribe',
      architecture: 'Streaming ASR',
      version: 'gemini-3.5-transcribe-live',
      description: 'Real-time streaming voice-to-text transcription for live drafting sessions.',
      contextWindow: 'Stream',
      contextNum: 64000,
      speedTokPerSec: 'Real-time',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Live session quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Live Stream', badgeColor: 'success' }],
      limitations: ['Requires active microphone stream'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-4-live',
      name: 'Gemini 4 Live',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Realtime Multimodal',
      version: 'gemini-4-live',
      description: 'Low-latency bidirectional voice brainstorming via the Live API.',
      contextWindow: 'Live',
      contextNum: 128000,
      speedTokPerSec: 'Real-time',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Live session concurrency limits',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Bidirectional Audio', badgeColor: 'accent' }],
      limitations: ['Requires Live API session transport'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-4-live-translate',
      name: 'Gemini 4 Live Translate',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Live Translation',
      version: 'gemini-4-live-translate',
      description: 'Real-time spoken translation across multilingual research and interviews.',
      contextWindow: 'Live',
      contextNum: 128000,
      speedTokPerSec: 'Real-time',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Live session concurrency limits',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Translation', badgeColor: 'info' }],
      limitations: ['Specialized for real-time audio translation'],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-embedding-2',
      name: 'Gemini Embedding 2',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'embedding',
      architecture: 'Dense Vector',
      version: 'gemini-embedding-2',
      description: 'Semantic vector embeddings powering manuscript search and RAG memory recall.',
      contextWindow: '8K',
      contextNum: 8192,
      speedTokPerSec: 'Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Free embedding quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'RAG Vectors', badgeColor: 'success' }],
      limitations: ['Embedding vectors only'],
      recommendedFor: 'embedding'
    },
    {
      id: 'gemini-decision-2',
      name: 'Gemini Decision 2',
      provider: 'Google AI Studio',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Calibrated Classifier',
      version: 'gemini-decision-2',
      description: 'Calibrated yes/no, choice, and rubric scoring via the Decisions API.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in server key',
      rateLimitSummary: 'Shared AI Studio quota',
      freeTierDetails: 'Zero setup required',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Rubric Scoring', badgeColor: 'info' }],
      limitations: ['Tuned for classification/scoring rather than prose drafting'],
      recommendedFor: 'grammar'
    },

    // 2. OPENROUTER :FREE (LAZY LIVE SYNC ENABLED)
    {
      id: 'openrouter/free',
      name: 'OpenRouter Free Auto',
      provider: 'OpenRouter',
      creator: 'OpenRouter Router',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Free Auto-Router',
      version: 'openrouter/free',
      description: 'Routes automatically to an available zero-cost OpenRouter model.',
      contextWindow: 'Auto',
      contextNum: 128000,
      speedTokPerSec: 'Varies',
      latencyTier: 'Medium',
      isFree: true,
      isRouter: true,
      routingNote: 'Selects an available :free model dynamically.',
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD (1K with $10 history)',
      freeTierDetails: 'No credit card required',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Auto-Router', badgeColor: 'accent' }],
      limitations: ['Target model may change between calls'],
      recommendedFor: 'all'
    },
    {
      id: 'google/gemma-4-31b-it:free',
      name: 'Gemma 4 31B IT',
      provider: 'OpenRouter',
      creator: 'Google',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemma 4 31B',
      version: 'google/gemma-4-31b-it:free',
      description: 'Balanced open-weight Google model suited for drafting and dialogue.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD free cap',
      freeTierDetails: 'Zero-cost :free endpoint',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Open Weights', badgeColor: 'info' }],
      limitations: ['Shared free upstream capacity may throttle'],
      recommendedFor: 'drafting'
    },
    {
      id: 'nvidia/nemotron-3.5-super-vl:free',
      name: 'Nemotron 3.5 Super VL',
      provider: 'OpenRouter',
      creator: 'NVIDIA',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Nemotron 3.5 VL',
      version: 'nvidia/nemotron-3.5-super-vl:free',
      description: 'Large multimodal NVIDIA model strong on nuanced instructions and structure.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Medium',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD free cap',
      freeTierDetails: 'Zero-cost :free endpoint',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Reasoning', badgeColor: 'info' }],
      limitations: ['Higher latency on long chapter prompts'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      name: 'Nemotron 3 Ultra 550B',
      provider: 'OpenRouter',
      creator: 'NVIDIA',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'MoE 550B / 55B',
      version: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      description: 'Flagship open-weight MoE model for deep plot analysis and manuscript critique.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Medium',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD free cap',
      freeTierDetails: 'Zero-cost :free endpoint',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Flagship MoE', badgeColor: 'accent' }],
      limitations: ['Queue times vary on peak free slots'],
      recommendedFor: 'chat'
    },
    {
      id: 'nvidia/nemotron-3.5-lightning:free',
      name: 'Nemotron 3.5 Lightning',
      provider: 'OpenRouter',
      creator: 'NVIDIA',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Nemotron Fast',
      version: 'nvidia/nemotron-3.5-lightning:free',
      description: 'Snappy lightweight model for fast paraphrasing and iterative rewrites.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD free cap',
      freeTierDetails: 'Zero-cost :free endpoint',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Low Latency', badgeColor: 'success' }],
      limitations: ['Free upstream rate limits apply'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      name: 'Nemotron 3 Nano Omni 30B',
      provider: 'OpenRouter',
      creator: 'NVIDIA',
      apiHost: 'openrouter',
      apiHostLabel: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'MoE 30B / 3B',
      version: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      description: 'Compact reasoning model for quick structural edits and outline checks.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter key',
      rateLimitSummary: '20 RPM · 50 RPD free cap',
      freeTierDetails: 'Zero-cost :free endpoint',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Reasoning', badgeColor: 'info' }],
      limitations: ['May emit brief reasoning traces before JSON'],
      recommendedFor: 'grammar'
    },

    // 3. GROQ CLOUD (LAZY LIVE SYNC ENABLED)
    {
      id: 'openai/gpt-oss-120b',
      name: 'GPT-OSS 120B',
      provider: 'Groq Cloud',
      creator: 'OpenAI',
      apiHost: 'groq',
      apiHostLabel: 'Groq Cloud',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-OSS 120B',
      version: 'openai/gpt-oss-120b',
      description: 'Large open-weight model accelerated on Groq LPUs for high-speed drafting.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '500+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq key',
      rateLimitSummary: '30 RPM · 1K–14.4K RPD',
      freeTierDetails: 'No card required',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'LPU Speed', badgeColor: 'success' }],
      limitations: ['Strict tokens-per-minute cap on free tier'],
      recommendedFor: 'drafting'
    },
    {
      id: 'openai/gpt-oss-20b',
      name: 'GPT-OSS 20B',
      provider: 'Groq Cloud',
      creator: 'OpenAI',
      apiHost: 'groq',
      apiHostLabel: 'Groq Cloud',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-OSS 20B',
      version: 'openai/gpt-oss-20b',
      description: 'Compact open-weight model running near-instantaneously on Groq LPUs.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '900+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq key',
      rateLimitSummary: '30 RPM · Generous RPD',
      freeTierDetails: 'No card required',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Ultra Fast', badgeColor: 'success' }],
      limitations: ['Smaller capacity than 120B for complex chapters'],
      recommendedFor: 'grammar'
    },
    {
      id: 'qwen/qwen3.8-27b',
      name: 'Qwen 3.8 27B',
      provider: 'Groq Cloud',
      creator: 'Alibaba / Qwen',
      apiHost: 'groq',
      apiHostLabel: 'Groq Cloud',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'Qwen 3.8 27B',
      version: 'qwen/qwen3.8-27b',
      description: 'Crisp multilingual model on Groq ideal for paraphrasing and tone shifts.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '600+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq key',
      rateLimitSummary: '30 RPM · 8K–12K TPM',
      freeTierDetails: 'No card required',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Multilingual', badgeColor: 'info' }],
      limitations: ['Free-tier TPM caps long single-shot chapters'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'whisper-large-v3-turbo',
      name: 'Whisper Large v3 Turbo',
      provider: 'Groq Cloud',
      creator: 'OpenAI',
      apiHost: 'groq',
      apiHostLabel: 'Groq Cloud',
      category: 'groq',
      tier: 'free',
      modality: 'transcribe',
      architecture: 'Whisper Turbo ASR',
      version: 'whisper-large-v3-turbo',
      description: 'Ultra-fast voice dictation and audio transcription hosted on Groq LPUs.',
      contextWindow: 'Audio',
      contextNum: 64000,
      speedTokPerSec: '200x RT',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq key',
      rateLimitSummary: '20 RPM free audio quota',
      freeTierDetails: 'No card required',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Fast ASR', badgeColor: 'info' }],
      limitations: ['Transcription endpoint only'],
      recommendedFor: 'audio'
    },

    // 4. CEREBRAS WAFER-SCALE CLOUD
    {
      id: 'cerebras:gpt-oss-120b',
      name: 'GPT-OSS 120B',
      provider: 'Cerebras Cloud',
      creator: 'OpenAI',
      apiHost: 'cerebras',
      apiHostLabel: 'Cerebras Cloud',
      category: 'cerebras',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-OSS 120B',
      version: 'gpt-oss-120b',
      description: 'Wafer-scale inference delivering extreme throughput for full-scene rewrites.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '1,800+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'cerebras',
      authSummary: 'Free Cerebras key',
      rateLimitSummary: '30 RPM free developer tier',
      freeTierDetails: 'Developer key from cloud.cerebras.ai',
      keySetupUrl: 'https://cloud.cerebras.ai/',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Wafer Speed', badgeColor: 'success' }],
      limitations: ['Free tier enforces strict daily token quotas'],
      recommendedFor: 'drafting'
    },
    {
      id: 'cerebras:qwen-3.8-27b',
      name: 'Qwen 3.8 27B',
      provider: 'Cerebras Cloud',
      creator: 'Alibaba / Qwen',
      apiHost: 'cerebras',
      apiHostLabel: 'Cerebras Cloud',
      category: 'cerebras',
      tier: 'free',
      modality: 'text',
      architecture: 'Qwen 3.8 27B',
      version: 'qwen-3.8-27b',
      description: 'Fast Qwen 3.8 model accelerated on Cerebras hardware.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '2,000+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'cerebras',
      authSummary: 'Free Cerebras key',
      rateLimitSummary: '30 RPM free developer tier',
      freeTierDetails: 'Developer key from cloud.cerebras.ai',
      keySetupUrl: 'https://cloud.cerebras.ai/',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Extreme Speed', badgeColor: 'success' }],
      limitations: ['Daily token quota applies'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'cerebras:inkling-2-small',
      name: 'Inkling 2 Small',
      provider: 'Cerebras Cloud',
      creator: 'Cerebras',
      apiHost: 'cerebras',
      apiHostLabel: 'Cerebras Cloud',
      category: 'cerebras',
      tier: 'free',
      modality: 'text',
      architecture: 'Inkling 2',
      version: 'inkling-2-small',
      description: 'Compact high-speed model tuned for lightweight prose assistance and brainstorming.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: '2,200+ tok/s',
      latencyTier: 'Minimal',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'cerebras',
      authSummary: 'Free Cerebras key',
      rateLimitSummary: 'Developer tier rate limits',
      freeTierDetails: 'Developer key from cloud.cerebras.ai',
      keySetupUrl: 'https://cloud.cerebras.ai/',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Ultra Light', badgeColor: 'info' }],
      limitations: ['Best for concise tasks and rapid iteration'],
      recommendedFor: 'grammar'
    },

    // 5. MISTRAL LA PLATEFORME
    {
      id: 'mistral-api:mistral-small-latest',
      name: 'Mistral Small Latest',
      provider: 'Mistral La Plateforme',
      creator: 'Mistral',
      apiHost: 'mistral',
      apiHostLabel: 'Mistral La Plateforme',
      category: 'mistral',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral Small',
      version: 'mistral-small-latest',
      description: 'Polished literary prose and strong instruction adherence on Mistral Experiment tier.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'mistral',
      authSummary: 'Free Mistral Experiment key',
      rateLimitSummary: '1 RPS free Experiment limit',
      freeTierDetails: 'Phone verification may apply',
      keySetupUrl: 'https://console.mistral.ai/api-keys/',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Literary Tone', badgeColor: 'accent' }],
      limitations: ['Experiment tier throttles concurrent requests to 1 RPS'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'mistral-api:open-mistral-nemo',
      name: 'Mistral Nemo 12B',
      provider: 'Mistral La Plateforme',
      creator: 'Mistral',
      apiHost: 'mistral',
      apiHostLabel: 'Mistral La Plateforme',
      category: 'mistral',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral Nemo 12B',
      version: 'open-mistral-nemo',
      description: 'Creative, multilingual 12B open-weight model suited for fiction dialogue.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'mistral',
      authSummary: 'Free Mistral Experiment key',
      rateLimitSummary: '1 RPS free Experiment limit',
      freeTierDetails: 'Phone verification may apply',
      keySetupUrl: 'https://console.mistral.ai/api-keys/',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Dialogue', badgeColor: 'info' }],
      limitations: ['Smaller model than Mistral Small Latest'],
      recommendedFor: 'drafting'
    },

    // 6. COHERE TRIAL
    {
      id: 'cohere:command-a-03-2025',
      name: 'Command A',
      provider: 'Cohere Trial',
      creator: 'Cohere',
      apiHost: 'cohere',
      apiHostLabel: 'Cohere Trial',
      category: 'cohere',
      tier: 'free',
      modality: 'text',
      architecture: 'Command A',
      version: 'command-a-03-2025',
      description: 'Enterprise-grade grounded writing and RAG synthesis on Cohere free trial.',
      contextWindow: '256K',
      contextNum: 256000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'cohere',
      authSummary: 'Free Cohere Trial key',
      rateLimitSummary: '20 RPM · 1,000 calls/month',
      freeTierDetails: 'No credit card required',
      keySetupUrl: 'https://dashboard.cohere.com/api-keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: '256K Context', badgeColor: 'accent' }],
      limitations: ['Trial keys capped at 1,000 API calls per month'],
      recommendedFor: 'chat'
    },
    {
      id: 'cohere:command-r7b-12-2024',
      name: 'Command R7B',
      provider: 'Cohere Trial',
      creator: 'Cohere',
      apiHost: 'cohere',
      apiHostLabel: 'Cohere Trial',
      category: 'cohere',
      tier: 'free',
      modality: 'text',
      architecture: 'Command R7B',
      version: 'command-r7b-12-2024',
      description: 'Lightweight grounded model for quick summaries and editorial checks.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'cohere',
      authSummary: 'Free Cohere Trial key',
      rateLimitSummary: '20 RPM · 1,000 calls/month',
      freeTierDetails: 'No credit card required',
      keySetupUrl: 'https://dashboard.cohere.com/api-keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Concise Edits', badgeColor: 'info' }],
      limitations: ['Non-commercial trial usage cap'],
      recommendedFor: 'grammar'
    },

    // 7. HUGGING FACE ROUTER & TOGETHER
    {
      id: 'hf:mistralai/Mistral-Small-24B-Instruct-2501',
      name: 'Mistral Small 24B Instruct',
      provider: 'Hugging Face Router',
      creator: 'Mistral',
      apiHost: 'huggingface',
      apiHostLabel: 'Hugging Face Router',
      category: 'huggingface',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral 24B',
      version: 'mistralai/Mistral-Small-24B-Instruct-2501',
      description: 'Open-weight 24B model served through the unified Hugging Face Inference Router.',
      contextWindow: '32K',
      contextNum: 32768,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'huggingface',
      authSummary: 'HF token w/ monthly credit',
      rateLimitSummary: 'Monthly free Inference Providers credit',
      freeTierDetails: 'Uses router.huggingface.co/v1',
      keySetupUrl: 'https://huggingface.co/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'HF Router', badgeColor: 'info' }],
      limitations: ['Requires active monthly Inference Providers credits'],
      recommendedFor: 'drafting'
    },
    {
      id: 'hf:CohereLabs/c4ai-command-a-03-2025',
      name: 'Command A (HF Router)',
      provider: 'Hugging Face Router',
      creator: 'Cohere',
      apiHost: 'huggingface',
      apiHostLabel: 'Hugging Face Router',
      category: 'huggingface',
      tier: 'free',
      modality: 'text',
      architecture: 'Command A',
      version: 'CohereLabs/c4ai-command-a-03-2025',
      description: 'Long-form open-weight Cohere release routed through Hugging Face partners.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'huggingface',
      authSummary: 'HF token w/ monthly credit',
      rateLimitSummary: 'Monthly free Inference Providers credit',
      freeTierDetails: 'Uses router.huggingface.co/v1',
      keySetupUrl: 'https://huggingface.co/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'HF Router', badgeColor: 'info' }],
      limitations: ['Availability depends on partner route quota'],
      recommendedFor: 'chat'
    },
    {
      id: 'together:meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
      name: 'Llama 3.3 70B Turbo Free',
      provider: 'Together AI',
      creator: 'Meta',
      apiHost: 'together',
      apiHostLabel: 'Together AI',
      category: 'together',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B',
      version: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
      description: 'Reliable 70B open-weight model on Together serverless free endpoint.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Low',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'together',
      authSummary: 'Together AI key',
      rateLimitSummary: 'Free serverless rate cap',
      freeTierDetails: 'Account setup at api.together.xyz',
      keySetupUrl: 'https://api.together.xyz/settings/api-keys',
      privacyTier: 'free-cloud',
      capabilities: [{ name: '70B Open', badgeColor: 'success' }],
      limitations: ['Some new accounts require initial credit balance'],
      recommendedFor: 'drafting'
    },

    // 8. POLLINATIONS ZERO-KEY (45s COOLDOWN)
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
      description: 'Instant zero-key fallback model for quick experiments without signing up.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['Shared 45s per-IP cooldown; avoid for sensitive drafts'],
      recommendedFor: 'drafting'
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
      rateLimitSummary: '1 req / 45s per IP',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies'],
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
      description: 'Zero-key Mistral proxy for quick stylistic rewrites.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies'],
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
      description: 'Zero-key Llama route for rapid casual drafting.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['45s per-IP cooldown applies'],
      recommendedFor: 'drafting'
    },
    {
      id: 'pollinations-gemini',
      name: 'Pollinations Gemini Fast',
      provider: 'Pollinations AI',
      creator: 'Google',
      apiHost: 'pollinations',
      apiHostLabel: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini Fast Proxy',
      version: 'gemini-fast',
      description: 'Zero-key Gemini Fast proxy on Pollinations public gateway.',
      contextWindow: '16K',
      contextNum: 16384,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: true,
      cooldownSeconds: 45,
      keyRequirement: 'none',
      authSummary: 'No API key required',
      rateLimitSummary: '1 req / 45s per IP',
      freeTierDetails: 'Public community endpoint',
      privacyTier: 'free-cloud',
      capabilities: [{ name: 'Zero Key', badgeColor: 'warning' }],
      limitations: ['Use built-in Gemini 4 Hydrogen instead when online'],
      recommendedFor: 'drafting'
    },

    // 9. LOCAL OLLAMA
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
      authSummary: 'Configure URL in Custom & Local',
      rateLimitSummary: 'Unlimited (local GPU/CPU)',
      freeTierDetails: '100% offline capable',
      privacyTier: 'zero-leak-local',
      capabilities: [{ name: 'Zero Leak', badgeColor: 'success' }],
      limitations: ['Cloud previews require an HTTPS tunnel to reach localhost'],
      recommendedFor: 'all'
    }
  ];

  // --- PAID BYOK TIER ROSTER (SEPARATE TAB: ARENA AI + PAID GEMINI 4 / MEDIA) ---
  readonly paidModels: CuratedModel[] = [
    // A. ARENA AI (OFFICIAL BYOK ENDPOINT: https://api.arena.ai/v1)
    {
      id: 'arena:arena-auto',
      name: 'Arena Auto',
      provider: 'Arena AI',
      creator: 'Arena Router',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Coding Router',
      version: 'arena-auto',
      description: 'Dynamic router reporting model "arena-router" with X-Arena-Routing-Mode: router.',
      contextWindow: 'Auto',
      contextNum: 200000,
      speedTokPerSec: 'Router',
      latencyTier: 'Medium',
      isFree: false,
      isRouter: true,
      routingNote: 'Tuned for coding tasks — for creative prose, prefer a direct Arena model below.',
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Arena balance & per-key limits · no fallback',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Router', badgeColor: 'warning' },
        { name: 'Paid BYOK', badgeColor: 'accent' }
      ],
      limitations: ['Tuned for coding; serving model is hidden. No silent fallback on error.'],
      recommendedFor: 'chat'
    },
    {
      id: 'arena:gemini-4-carbon',
      name: 'Gemini 4 Carbon',
      provider: 'Arena AI',
      creator: 'Google',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'gemini-4-carbon',
      description: 'Direct Arena access to Google flagship multimodal reasoning and deep prose.',
      contextWindow: '1M',
      contextNum: 1000000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Direct Model', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional (all models) Arena funds'],
      recommendedFor: 'drafting'
    },
    {
      id: 'arena:gemini-4-argon',
      name: 'Gemini 4 Argon',
      provider: 'Arena AI',
      creator: 'Google',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'gemini-4-argon',
      description: 'Direct Arena access to Gemini 4 Argon for precision editing and structured tasks.',
      contextWindow: '1M',
      contextNum: 1000000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Direct Model', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'grammar'
    },
    {
      id: 'arena:claude-opus-5.5',
      name: 'Claude Opus 5.5',
      provider: 'Arena AI',
      creator: 'Anthropic',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'claude-opus-5.5',
      description: 'Flagship Anthropic model for rich literary voice, subtext, and deep revision.',
      contextWindow: '200K',
      contextNum: 200000,
      speedTokPerSec: 'Medium',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Direct Model', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'drafting'
    },
    {
      id: 'arena:claude-fable-5',
      name: 'Claude Fable 5',
      provider: 'Arena AI',
      creator: 'Anthropic',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'claude-fable-5',
      description: 'Anthropic storytelling-focused model tailored for narrative craft and dialogue.',
      contextWindow: '200K',
      contextNum: 200000,
      speedTokPerSec: 'Medium',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Storytelling', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'arena:claude-opus-4.6-thinking',
      name: 'Claude Opus 4.6 Thinking',
      provider: 'Arena AI',
      creator: 'Anthropic',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'claude-opus-4.6-thinking',
      description: 'Extended-thinking Claude variant for structural plotting and continuity review.',
      contextWindow: '200K',
      contextNum: 200000,
      speedTokPerSec: 'Thoughtful',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Extended Thinking', badgeColor: 'info' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'chat'
    },
    {
      id: 'arena:gpt-5',
      name: 'GPT-5',
      provider: 'Arena AI',
      creator: 'OpenAI',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'gpt-5',
      description: 'Direct Arena access to OpenAI GPT-5 for versatile drafting, polish, and Q&A.',
      contextWindow: '256K',
      contextNum: 256000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Direct Model', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'all'
    },
    {
      id: 'arena:muse-wonder-max',
      name: 'Muse Wonder Max',
      provider: 'Arena AI',
      creator: 'Meta',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'muse-wonder-max',
      description: 'Meta creative flagship model routed directly via Arena AI.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Direct Model', badgeColor: 'accent' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'drafting'
    },
    {
      id: 'arena:muse-spark',
      name: 'Muse Spark',
      provider: 'Arena AI',
      creator: 'Meta',
      apiHost: 'arena',
      apiHostLabel: 'Arena AI',
      category: 'arena',
      tier: 'paid',
      modality: 'text',
      architecture: 'Arena Direct',
      version: 'muse-spark',
      description: 'Fast Meta Muse release ideal for rapid rewrites and ideation on Arena AI.',
      contextWindow: '128K',
      contextNum: 128000,
      speedTokPerSec: 'Very Fast',
      latencyTier: 'Low',
      isFree: false,
      keyRequirement: 'paid-key',
      vaultProvider: 'arena',
      authSummary: 'Paid Arena API key',
      rateLimitSummary: 'Direct model · requires paid/promo balance',
      freeTierDetails: 'Uses https://api.arena.ai/v1',
      keySetupUrl: 'https://arena.ai',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Fast Direct', badgeColor: 'info' }],
      limitations: ['Requires paid or promotional Arena funds'],
      recommendedFor: 'paraphrase'
    },

    // B. GOOGLE AI STUDIO — PAID BYOK / MEDIA
    {
      id: 'gemini-4-neon',
      name: 'Gemini 4 Neon',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Reasoning',
      version: 'gemini-4-neon',
      description: 'Deep reasoning flagship built for complex chapter arcs and scholarly synthesis.',
      contextWindow: '2M',
      contextNum: 2000000,
      speedTokPerSec: 'Thoughtful',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid tier AI Studio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Paid Key', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled Gemini API key'],
      recommendedFor: 'chat'
    },
    {
      id: 'gemini-4-carbon',
      name: 'Gemini 4 Carbon',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Flagship',
      version: 'gemini-4-carbon',
      description: 'Multimodal flagship model combining editorial finesse with long-context recall.',
      contextWindow: '2M',
      contextNum: 2000000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid tier AI Studio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Paid Key', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled Gemini API key'],
      recommendedFor: 'drafting'
    },
    {
      id: 'gemini-4-argon',
      name: 'Gemini 4 Argon',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Agentic',
      version: 'gemini-4-argon',
      description: 'High-precision model tuned for structured output, research, and agentic edits.',
      contextWindow: '2M',
      contextNum: 2000000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid tier AI Studio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Paid Key', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled Gemini API key'],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-3.1-flash-lite-image',
      name: 'Gemini 3.1 Flash-Lite Image',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'Fast Image Gen',
      version: 'gemini-3.1-flash-lite-image',
      description: 'Fast storyboards, chapter cover sketches, and scene mood imagery.',
      contextWindow: 'Image',
      contextNum: 32000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid image generation quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Image Gen', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled key; media only'],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-nano-banana-3',
      name: 'Nano Banana 3',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'High-Fidelity Image',
      version: 'gemini-nano-banana-3',
      description: 'Balanced high-fidelity image generation and editing for book art and covers.',
      contextWindow: 'Image',
      contextNum: 32000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid image generation quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Image Gen', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled key; media only'],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-3-pro-image',
      name: 'Gemini 3 Pro Image',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'Studio Image',
      version: 'gemini-3-pro-image',
      description: 'Maximum-detail studio artwork with crisp typography rendering for cover design.',
      contextWindow: 'Image',
      contextNum: 32000,
      speedTokPerSec: 'Standard',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid image generation quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Studio Image', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled key; media only'],
      recommendedFor: 'media'
    },
    {
      id: 'lyria-4',
      name: 'Lyria 4',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'music',
      architecture: 'Music Generation',
      version: 'lyria-4',
      description: 'Flagship ambient soundtrack and writing-session music composition engine.',
      contextWindow: 'Audio',
      contextNum: 32000,
      speedTokPerSec: 'Standard',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid audio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Music Gen', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled key; audio only'],
      recommendedFor: 'media'
    },
    {
      id: 'lyria-3.5',
      name: 'Lyria 3.5',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'music',
      architecture: 'Music Generation',
      version: 'lyria-3.5',
      description: 'Versatile instrumental beds and scene motifs for audio fiction.',
      contextWindow: 'Audio',
      contextNum: 32000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Medium',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid audio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Music Gen', badgeColor: 'warning' }],
      limitations: ['Requires billing-enabled key; audio only'],
      recommendedFor: 'media'
    },
    {
      id: 'lyria-3-clip-preview',
      name: 'Lyria 3 Clip Preview',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'music',
      architecture: 'Short Music Clips',
      version: 'lyria-3-clip-preview',
      description: 'Rapid short musical cues and chapter transition stings.',
      contextWindow: 'Clip',
      contextNum: 16000,
      speedTokPerSec: 'Fast',
      latencyTier: 'Low',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid audio quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Music Clip', badgeColor: 'warning' }],
      limitations: ['Short clip duration; paid key required'],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-omni-1.2-flash',
      name: 'Gemini Omni 1.2 Flash',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'video',
      architecture: 'Omni Video',
      version: 'gemini-omni-1.2-flash',
      description: 'Book-trailer and scene teaser video synthesis via the Interactions API.',
      contextWindow: 'Video',
      contextNum: 32000,
      speedTokPerSec: 'Async',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid Interactions API quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: 'Video Gen', badgeColor: 'warning' }],
      limitations: ['Requires paid Interactions API access'],
      recommendedFor: 'media'
    },
    {
      id: 'genie-4',
      name: 'Genie 4',
      provider: 'Google AI Studio (Paid)',
      creator: 'Google',
      apiHost: 'google-ai',
      apiHostLabel: 'Google AI Studio',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'world',
      architecture: 'Interactive World',
      version: 'genie-4',
      description: 'Real-time interactive 3D story worlds powered by Live Interactions.',
      contextWindow: 'World',
      contextNum: 32000,
      speedTokPerSec: 'Real-time',
      latencyTier: 'High',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-enabled Gemini key',
      rateLimitSummary: 'Paid Live Interactions session quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [{ name: '720p World', badgeColor: 'warning' }],
      limitations: ['Requires WebRTC Live Interactions session and paid key'],
      recommendedFor: 'media'
    }
  ];

  // --- SIGNALS & REACTIVE STATE ---
  readonly customModels = signal<CustomModel[]>([]);
  readonly groupingMode = signal<ModelGroupingMode>('creator');
  readonly liveModelsCache = signal<Record<string, { models: LiveSyncedModelEntry[]; syncedAt: number }>>({});
  readonly providerSyncStates = signal<Record<string, ProviderSyncState>>({});

  readonly taskRoles = signal<TaskModelConfig>({
    grammarModelId: 'gemini-4-hydrogen',
    draftingModelId: 'gemini-4-hydrogen',
    paraphraseModelId: 'gemini-4-hydrogen',
    chatModelId: 'gemini-4-hydrogen'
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
      routingNote: isArena && entry.isRouter
        ? 'Tuned for coding tasks — prefer direct models for creative prose.'
        : undefined,
      keyRequirement: entry.tier === 'paid' ? 'paid-key' : 'free-key',
      vaultProvider: entry.apiHost === 'ollama' || entry.apiHost === 'google-ai' || entry.apiHost === 'pollinations'
        ? undefined
        : entry.apiHost as ByokProviderId,
      authSummary: entry.tier === 'paid' ? `Paid ${hostLabel} key` : `Free ${hostLabel} key`,
      rateLimitSummary: isArena ? 'Arena balance & key limits · no fallback' : 'Provider live tier rate limits',
      freeTierDetails: entry.tier === 'paid' ? 'Paid BYOK' : 'Live synced',
      privacyTier: entry.tier === 'paid' ? 'paid-cloud' : 'free-cloud',
      capabilities: [{ name: 'Live Synced', badgeColor: 'info' }],
      limitations: [isArena ? 'Requires paid or promotional Arena balance; no silent fallback.' : 'Synced from provider catalog cache (6h TTL).'],
      recommendedFor: 'all'
    };
  }

  readonly freeCatalog = computed<CuratedModel[]>(() => {
    const base = [...this.freeModels];
    const seen = new Set(base.map(m => m.id.toLowerCase()));
    const cache = this.liveModelsCache();
    for (const host of Object.keys(cache)) {
      const entries = cache[host]?.models || [];
      for (const e of entries) {
        if (e.tier !== 'free') continue;
        if (seen.has(e.id.toLowerCase())) continue;
        seen.add(e.id.toLowerCase());
        base.push(this.materializeLiveEntry(e));
      }
    }
    return base;
  });

  readonly paidCatalog = computed<CuratedModel[]>(() => {
    const base = [...this.paidModels];
    const seen = new Set(base.map(m => m.id.toLowerCase()));
    const cache = this.liveModelsCache();
    for (const host of Object.keys(cache)) {
      const entries = cache[host]?.models || [];
      for (const e of entries) {
        if (e.tier !== 'paid') continue;
        if (seen.has(e.id.toLowerCase())) continue;
        seen.add(e.id.toLowerCase());
        base.push(this.materializeLiveEntry(e));
      }
    }
    return base;
  });

  readonly assignableTextModels = computed(() =>
    [...this.freeCatalog(), ...this.paidCatalog()].filter(m => m.modality === 'text')
  );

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
    return [...this.freeModels, ...this.paidModels];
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
    for (const m of [...this.freeModels, ...this.paidModels]) {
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

  // Lazy per-provider sync: checks TTL (6h), active cooldown, key presence, and in-flight Promise dedupe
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

    // Require a key for keyed providers before hitting discovery endpoint (OpenRouter :free works with or without key)
    if (apiHost !== 'openrouter' && apiHost !== 'ollama') {
      const key = this.crypto?.getActiveKeyForProvider(apiHost);
      if (!key) return;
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
            this.updateSyncState(apiHost, { status: 'idle', error: 'Add a local Ollama endpoint under Custom & Local to sync tags.' });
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
              tier: 'free'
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

        const resp = await fetch('/api/providers/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            provider: apiHost,
            apiKey: apiKey || undefined,
            baseUrl: baseUrl || undefined
          })
        });

        const parsed = await parseApiResponseText<{
          ok?: boolean;
          models?: LiveSyncedModelEntry[];
          syncedAt?: number;
          error?: string;
          retryAfterSec?: number;
        }>(resp);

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
          return parsed.filter((m: CustomModel) => !String(m?.id || '').toLowerCase().startsWith('github:'));
        }
      }
    } catch {}
    return [];
  }

  private isLegacyOrDeprecatedId(id?: string): boolean {
    if (!id) return true;
    const lower = id.trim().toLowerCase();
    return (
      lower === 'gemini-2.0-flash-free' ||
      lower === 'google/gemini-2.0-flash-exp:free' ||
      lower === 'gemini-3.1-flash-lite' ||
      lower === 'gemini-3.8-flash' ||
      lower === 'gemini-3.7-flash' ||
      lower === 'gemini-3.6-flash' ||
      lower === 'gemini-3.5-flash' ||
      lower === 'gemini-2.5-flash' ||
      lower === 'gemini-2.5-pro' ||
      lower === 'gemini-nano-banana-2.1' ||
      lower === 'lyria-3-pro-preview' ||
      lower.startsWith('github:') ||
      /^gemini-(1\.0|1\.5|2\.0|pro$|pro-vision)/.test(lower)
    );
  }

  private loadTaskRoles(namespace: string): TaskModelConfig {
    try {
      const stored = localStorage.getItem(this.keyName(this.TASK_ROLES_BASE, namespace));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (this.isLegacyOrDeprecatedId(parsed.grammarModelId)) parsed.grammarModelId = 'gemini-4-hydrogen';
        if (this.isLegacyOrDeprecatedId(parsed.draftingModelId)) parsed.draftingModelId = 'gemini-4-hydrogen';
        if (this.isLegacyOrDeprecatedId(parsed.chatModelId)) parsed.chatModelId = 'gemini-4-hydrogen';
        if (this.isLegacyOrDeprecatedId(parsed.paraphraseModelId)) parsed.paraphraseModelId = 'gemini-4-hydrogen';
        return parsed;
      }
    } catch {}
    return {
      grammarModelId: 'gemini-4-hydrogen',
      draftingModelId: 'gemini-4-hydrogen',
      paraphraseModelId: 'gemini-4-hydrogen',
      chatModelId: 'gemini-4-hydrogen'
    };
  }

  normalizeModelIdWithProvider(provider: string, rawId: string): string {
    const clean = (rawId || '').trim();
    if (!clean) return '';
    const lower = clean.toLowerCase();
    if (provider === 'auto' || !provider) return clean;
    if (provider === 'gemini') return lower.startsWith('gemini:') ? clean.slice(7).trim() : clean;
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
    const isGemini = normalizedId.toLowerCase().startsWith('gemini');
    const customEntry: CustomModel = {
      id: normalizedId,
      name: cleanLabel === normalizedId ? normalizedId : `${cleanLabel} (${normalizedId})`,
      version: 'custom-id',
      description: `User-selected ${provider === 'auto' ? 'cloud' : provider} model (${normalizedId})`,
      architecture: provider === 'auto' ? 'Direct Model ID' : provider.toUpperCase(),
      providerType: isGemini ? 'gemini-finetuned' : 'openai-compatible',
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
      (lower.includes('/') && !['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'whisper-large-v3-turbo'].includes(lower))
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
    if (m.keyRequirement === 'built-in' || m.keyRequirement === 'none') return true;
    if (m.vaultProvider && this.crypto) {
      return !!this.crypto.getActiveKeyForProvider(m.vaultProvider);
    }
    if (m.keyRequirement === 'paid-key') return true;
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

  markStaticSpaDetected(httpStatus = 200) {
    this.backendHealth.set({
      state: 'static_spa',
      httpStatus,
      latencyMs: this.backendHealth().latencyMs || 0,
      hasGeminiKey: false,
      pollinationsCooldownRemainingSec: this.pollinationsCooldownRemainingSec(),
      summary: 'Static Web Host Detected · Node API Offline',
      detail: 'Server-side Gemini and Arena AI proxy routes require an active Node backend.',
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
        detail: 'Reconnect to check live backend AI availability.',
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
        const hasKey = !!parsed.data.hasGeminiKey;
        const cooldown = Number(parsed.data.pollinationsCooldownRemainingSec || 0);
        if (cooldown > 0) {
          this.pollinationsCooldownUntil.set(Date.now() + cooldown * 1000);
          this.nowTick.set(Date.now());
        }
        const okStatus: BackendHealthStatus = {
          state: hasKey ? 'online' : 'missing_key',
          httpStatus: resp.status,
          latencyMs,
          hasGeminiKey: hasKey,
          pollinationsCooldownRemainingSec: cooldown,
          summary: hasKey
            ? `Node API Online · Gemini Key Active (${latencyMs}ms)`
            : `Node API Online · Server Gemini Key Missing (${latencyMs}ms)`,
          detail: hasKey
            ? 'Built-in Gemini models, Arena AI proxy, and lazy live sync routes are operational.'
            : 'Node backend responded, but GEMINI_API_KEY is not set in this runtime.',
          checkedAt: Date.now()
        };
        this.backendHealth.set(okStatus);
        return okStatus;
      }

      if (parsed.isHtml && parsed.htmlKind === 'spa_index') {
        this.markStaticSpaDetected(resp.status);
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
    customModel?: CustomModel
  ): Promise<ModelDiagnosticSuiteResult | null> {
    if (modality !== 'text') return null;
    const target = resolveBrowserCorsTarget(modelId, customKey, customModel);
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

    const callCorsPrompt = async (system: string, prompt: string): Promise<string> => {
      const resp = await fetch(target.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: target.modelName,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt }
          ],
          temperature: 0.2,
          max_tokens: 180
        })
      });
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => null);
        throw new Error(errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`);
      }
      const json = await resp.json().catch(() => null);
      const text = String(json?.choices?.[0]?.message?.content || '').trim();
      if (!text) throw new Error(`${target.providerLabel} returned empty output`);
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
      snippet,
      error: firstError,
      checks,
      lastRunAt: Date.now()
    };
  }

  async runModelSuite(
    modelId: string,
    options?: { customModel?: CustomModel; allowPollinationsFallback?: boolean }
  ): Promise<ModelDiagnosticSuiteResult> {
    const curated = this.allModels.find(m => m.id === modelId);
    const modality: ModelModality = curated?.modality || 'text';
    const customModel = options?.customModel;
    const customKey = customModel?.apiKey || this.resolveVaultKeyForModel(modelId);
    const customBaseUrl = this.resolveVaultEndpointForModel(modelId);
    const isArena = modelId.toLowerCase().startsWith('arena:');

    if (curated && !customModel) {
      if (curated.keyRequirement === 'local') {
        const localNode = this.customModels().find(cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234'));
        if (!localNode) {
          const missingLocal: ModelDiagnosticSuiteResult = {
            ok: false,
            status: 'failed',
            error: 'No local Ollama/LM Studio endpoint configured. Add your node under Custom & Local.',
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

      if ((curated.keyRequirement === 'free-key' || curated.keyRequirement === 'trial-credits' || curated.vaultProvider === 'arena') && !customKey) {
        const missingKey: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          error: `Missing ${curated.provider} key (${curated.authSummary}). Add your key in the Key Vault tab.`,
          checks: [{
            taskId: 'auth-check',
            label: 'Key Check',
            status: 'failed',
            latencyMs: 1,
            detail: `No ${curated.vaultProvider || curated.provider} API key saved in vault`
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
      const resp = await fetch('/api/ai/suite-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          modelId,
          modality,
          customKey: customKey || undefined,
          customBaseUrl: customBaseUrl || undefined,
          customModel: customModel || undefined,
          allowPollinationsFallback: isArena ? false : (options?.allowPollinationsFallback ?? true)
        })
      });

      const clientLatency = Math.max(1, Math.round(performance.now() - t0));
      const parsed = await parseApiResponseText<any>(resp);

      if (parsed.isHtml && parsed.htmlKind === 'spa_index') {
        this.markStaticSpaDetected(resp.status);
        const corsResult = await this.runBrowserCorsDiagnosticSuite(modelId, modality, customKey, customModel);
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

      const result: ModelDiagnosticSuiteResult = {
        ok: !!data.ok,
        status: data.status || (resp.ok && data.ok ? 'passed' : 'failed'),
        totalLatencyMs: data.totalLatencyMs || clientLatency,
        passedCount: data.passedCount ?? 0,
        degradedCount: data.degradedCount ?? 0,
        failedCount: data.failedCount ?? (derivedError ? 1 : 0),
        fallbackUsed: !!data.fallbackUsed,
        fallbackModelId: data.fallbackModelId,
        fallbackReason: data.fallbackReason,
        routingMode: data.routingMode,
        rawModelReported: data.rawModelReported,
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

  async runAllModelsSuite(
    models: CuratedModel[],
    options?: { allowPollinationsFallback?: boolean }
  ): Promise<void> {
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
        await this.runModelSuite(m.id, options);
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
    if (!clean) return 'Gemini 4 Hydrogen';
    const curated = this.allModels.find(m => m.id === clean);
    if (curated) return curated.name;
    const custom = this.customModels().find(m => m.id === clean);
    if (custom) return custom.name;
    return clean;
  }
}
