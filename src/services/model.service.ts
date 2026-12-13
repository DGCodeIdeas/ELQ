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
  | 'instant-free'
  | 'openrouter'
  | 'groq'
  | 'github'
  | 'mistral'
  | 'cohere'
  | 'cerebras'
  | 'huggingface'
  | 'together'
  | 'local'
  | 'gemini-paid';

export type ModelTier = 'free' | 'paid';
export type ModelModality = 'text' | 'embedding' | 'tts' | 'transcribe' | 'image' | 'video' | 'music' | 'world';
export type KeyRequirement = 'built-in' | 'none' | 'free-key' | 'trial-credits' | 'paid-key' | 'local';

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

@Injectable({
  providedIn: 'root'
})
export class ModelService {
  private readonly CUSTOM_MODELS_BASE = 'eloqui_custom_models';
  private readonly TASK_ROLES_BASE = 'eloqui_task_model_roles';
  private crypto = inject(CryptoService, { optional: true });
  private vaultContext = inject(VaultContextService);

  // --- CURATED FREE TIER ROSTER ---
  readonly freeModels: CuratedModel[] = [
    // 1. GOOGLE GEMINI FREE & SPEECH / EMBEDDINGS (PRE-CONFIGURED SERVER KEY)
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 4 Hydrogen',
      version: 'v4-hydrogen',
      description: 'Eloqui default engine: fast reasoning, creative drafting, structured JSON grammar auditing, web search grounding, and dialogue nuance.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '280 tok/s',
      latencyTier: 'Instant (<140ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui • Ready immediately with no extra keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Default Core', badgeColor: 'success' },
        { name: '1M Context', badgeColor: 'info' },
        { name: 'JSON Schema + Web Search', badgeColor: 'accent' }
      ],
      limitations: [
        'Subject to standard free tier RPM/RPD quotas'
      ],
      recommendedFor: 'all'
    },
    {
      id: 'gemini-3.1-flash-lite',
      name: 'Gemini 3.1 Flash-Lite',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.1 Flash-Lite',
      version: 'v3.1-flash-lite',
      description: 'High-throughput lightweight model optimized for rapid grammar checks, spelling correction, and concise paraphrasing.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '320 tok/s',
      latencyTier: 'Instant (<110ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'High-throughput AI Studio free quota',
      freeTierDetails: 'Pre-configured Free Tier Model',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'High Throughput', badgeColor: 'success' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Optimized for speed over deep narrative reasoning'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-3.8-flash',
      name: 'Gemini 3.8 Flash',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.8 Flash',
      version: 'v3.8-flash',
      description: 'Versatile Gemini 3.8 flagship Flash model with crisp structured JSON accuracy and strong literary style nuance.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '260 tok/s',
      latencyTier: 'Fast (~160ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui • Ready immediately',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Gemini 3.8', badgeColor: 'accent' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Subject to standard free tier RPM/RPD quotas'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'gemini-3.7-flash',
      name: 'Gemini 3.7 Flash',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.7 Flash',
      version: 'v3.7-flash',
      description: 'Balanced Gemini 3.7 generation model tuned for reliable chapter drafting and multi-turn chat.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '250 tok/s',
      latencyTier: 'Fast (~170ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Gemini 3.7', badgeColor: 'info' },
        { name: 'Balanced Prose', badgeColor: 'success' }
      ],
      limitations: [
        'Subject to standard free tier quotas'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'gemini-3.6-flash',
      name: 'Gemini 3.6 Flash',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.6 Flash',
      version: 'v3.6-flash',
      description: 'Dependable fast-response Flash model ideal for grammar auditing and rapid failover.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '270 tok/s',
      latencyTier: 'Instant (<150ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Low Latency', badgeColor: 'success' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Subject to standard free tier quotas'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-3.5-flash',
      name: 'Gemini 3.5 Flash',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.5 Flash',
      version: 'v3.5-flash',
      description: 'Established Gemini 3.5 workhorse delivering steady literary rewriting and dialogue synthesis.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '240 tok/s',
      latencyTier: 'Fast (~170ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Gemini 3.5', badgeColor: 'info' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Subject to standard free tier quotas'
      ],
      recommendedFor: 'chat'
    },
    {
      id: 'gemini-3.5-flash-lite',
      name: 'Gemini 3.5 Flash-Lite',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 3.5 Flash-Lite',
      version: 'v3.5-flash-lite',
      description: 'Ultra-light Gemini 3.5 tier built for high-frequency proofing and crisp inline phrasing.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '310 tok/s',
      latencyTier: 'Instant (<120ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'High-throughput AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Ultra Fast', badgeColor: 'success' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Lightweight capacity tuned for quick edits'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'gemini-2.5-flash',
      name: 'Gemini 2.5 Flash',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemini 2.5 Flash',
      version: 'v2.5-flash',
      description: 'Stable Gemini 2.5 Flash model favored for consistent structured output and calm prose voice.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '230 tok/s',
      latencyTier: 'Fast (~180ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured in Eloqui',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Stable Release', badgeColor: 'success' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Subject to standard free tier quotas'
      ],
      recommendedFor: 'all'
    },
    {
      id: 'gemini-3.8-flash-lite-tts',
      name: 'Gemini 3.8 Flash-Lite TTS',
      provider: 'Google AI Studio (v1beta Speech)',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Gemini 3.8 Audio',
      version: '3.8-flash-lite-tts',
      description: 'Low-latency Gemini 3.8 text-to-speech synthesis returning 24kHz WAV audio with natural style direction for chapter read-aloud.',
      contextWindow: 'Audio Synthesis',
      contextNum: 32768,
      speedTokPerSec: 'Real-time WAV',
      latencyTier: 'Fast (~400ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (v1beta Speech)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured Gemini 3.8 Speech • 24kHz RIFF WAV output',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Gemini 3.8 TTS', badgeColor: 'accent' },
        { name: '24kHz WAV Audio', badgeColor: 'success' },
        { name: 'Style Prompting', badgeColor: 'info' }
      ],
      limitations: [
        'Audio generation model (not for text/chat role assignment)'
      ],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-3.8-flash-tts',
      name: 'Gemini 3.8 Flash TTS (Voice Design)',
      provider: 'Google AI Studio (v1beta Speech)',
      category: 'gemini',
      tier: 'free',
      modality: 'tts',
      architecture: 'Gemini 3.8 Flagship Audio',
      version: '3.8-flash-tts',
      description: 'Flagship Gemini 3.8 speech engine supporting custom voice design, dual-speaker screenplay reading, and natural backchanneling.',
      contextWindow: 'Dual-Speaker WAV',
      contextNum: 32768,
      speedTokPerSec: 'Real-time WAV',
      latencyTier: 'Moderate (~600ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (v1beta Speech)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured Gemini 3.8 Flagship Speech • Multi-speaker Dialogue',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Dual-Speaker Dialogue', badgeColor: 'accent' },
        { name: 'Backchanneling & Bursts', badgeColor: 'info' },
        { name: 'Gemini 3.8', badgeColor: 'success' }
      ],
      limitations: [
        'Audio generation model (single or 2-speaker WAV playback)'
      ],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-3.5-transcribe',
      name: 'Gemini 3.5 Transcribe (Speech-to-Text)',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'transcribe',
      architecture: 'Gemini 3.5 Audio STT',
      version: '3.5-transcribe',
      description: 'Dedicated pre-recorded audio transcription engine verified via live WAV-to-text round-trip speech diagnostics.',
      contextWindow: 'Audio Input',
      contextNum: 65536,
      speedTokPerSec: 'Fast Transcription',
      latencyTier: 'Fast (~450ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio free quota',
      freeTierDetails: 'Pre-configured Audio Transcription Engine',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Audio -> Text STT', badgeColor: 'info' },
        { name: 'Zero Setup', badgeColor: 'success' }
      ],
      limitations: [
        'Audio input model (verified with spoken WAV round-trip check)'
      ],
      recommendedFor: 'audio'
    },
    {
      id: 'gemini-embedding-2',
      name: 'Gemini Embedding 2 (RAG Vectors)',
      provider: 'Google AI Studio',
      category: 'gemini',
      tier: 'free',
      modality: 'embedding',
      architecture: 'Multimodal Embedding 2',
      version: 'embedding-2',
      description: 'Powers Eloqui semantic manuscript indexing and RAG chapter recall via dense vector embeddings.',
      contextWindow: '8,192 tokens',
      contextNum: 8192,
      speedTokPerSec: 'Batch Vectors',
      latencyTier: 'Instant (<120ms)',
      isFree: true,
      keyRequirement: 'built-in',
      authSummary: 'Built-in Server Key (Zero Setup)',
      rateLimitSummary: 'Standard AI Studio embedding quota',
      freeTierDetails: 'Pre-configured Vector Engine for Manuscript RAG Search',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'RAG Semantic Vectors', badgeColor: 'success' },
        { name: 'Cosine Similarity', badgeColor: 'info' }
      ],
      limitations: [
        'Vector embedding model (not for chat or drafting generation)'
      ],
      recommendedFor: 'embedding'
    },

    // 2. OPENROUTER FREE TIER (:free + openrouter/free)
    {
      id: 'openrouter/free',
      name: 'OpenRouter Free Auto-Router',
      provider: 'OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Dynamic Free Meta-Router',
      version: 'openrouter/free',
      description: 'Automatically routes requests to an active healthy $0/token model on OpenRouter matching JSON and instruction needs.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '90–140 tok/s',
      latencyTier: 'Fast (~450ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50 RPD (<$10 credit) or 1,000 RPD ($10+ lifetime)',
      freeTierDetails: 'Free Key from openrouter.ai/keys • Auto-selects working :free models',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Auto-Router', badgeColor: 'success' },
        { name: '$0 / Token', badgeColor: 'info' }
      ],
      limitations: [
        'Requires free OpenRouter API key; model varies per call'
      ],
      recommendedFor: 'all'
    },
    {
      id: 'google/gemma-4-31b-it:free',
      name: 'Google Gemma 4 31B IT (:free)',
      provider: 'Google / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Gemma 4 31B',
      version: 'gemma-4-31b-it:free',
      description: 'Open-weights Gemma 4 instruction model hosted at zero token cost via OpenRouter free community providers.',
      contextWindow: '131,072 tokens',
      contextNum: 131072,
      speedTokPerSec: '110 tok/s',
      latencyTier: 'Fast (~380ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Zero-Cost Community Endpoint via OpenRouter Key',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Gemma 4 31B', badgeColor: 'accent' },
        { name: '131K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires OpenRouter key; subject to :free community queue limits'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      name: 'NVIDIA Nemotron 3 Ultra 550B (:free)',
      provider: 'NVIDIA / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Nemotron 3 MoE 550B',
      version: 'nemotron-3-ultra:free',
      description: 'Frontier-scale sparse MoE open model from NVIDIA hosted free on OpenRouter for complex chapter outlines and synthesis.',
      contextWindow: '131,072 tokens',
      contextNum: 131072,
      speedTokPerSec: '85 tok/s',
      latencyTier: 'Moderate (~600ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Zero-Cost Endpoint via OpenRouter Key',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '550B Frontier MoE', badgeColor: 'accent' },
        { name: '131K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires OpenRouter key; subject to provider rotation on OpenRouter'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'deepseek/deepseek-r1:free',
      name: 'DeepSeek R1 (:free)',
      provider: 'DeepSeek / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'DeepSeek R1 671B',
      version: 'r1:free',
      description: 'Deep chain-of-thought reasoning model for plot troubleshooting and intricate structural outlining.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '75 tok/s',
      latencyTier: 'Reasoning (~1.4s)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Free Community Tier on OpenRouter',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Chain-of-Thought', badgeColor: 'info' },
        { name: '128K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Reasoning tokens add initial latency; may rotate on OpenRouter'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'deepseek/deepseek-chat:free',
      name: 'DeepSeek V3 Chat (:free)',
      provider: 'DeepSeek / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'DeepSeek V3 671B',
      version: 'v3:free',
      description: 'Atmospheric fiction and crisp conversational prose specialist hosted via OpenRouter.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '110 tok/s',
      latencyTier: 'Fast (~400ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Free Endpoint on OpenRouter',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Creative Prose', badgeColor: 'accent' },
        { name: '128K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires OpenRouter key; peak-hour rate limits'
      ],
      recommendedFor: 'chat'
    },
    {
      id: 'meta-llama/llama-3.3-70b-instruct:free',
      name: 'Llama 3.3 70B Instruct (:free)',
      provider: 'Meta / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B',
      version: '3.3-70b:free',
      description: 'Reliable open instruction model for balanced prose rewriting, chapter outlines, and character voice.',
      contextWindow: '131,072 tokens',
      contextNum: 131072,
      speedTokPerSec: '90 tok/s',
      latencyTier: 'Fast (~450ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Zero-Cost Community Model on OpenRouter',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '131K Context', badgeColor: 'info' },
        { name: 'Balanced Prose', badgeColor: 'success' }
      ],
      limitations: [
        'Requires OpenRouter key; subject to rotating :free capacity'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'qwen/qwen-2.5-72b-instruct:free',
      name: 'Qwen 2.5 72B Instruct (:free)',
      provider: 'Alibaba / OpenRouter',
      category: 'openrouter',
      tier: 'free',
      modality: 'text',
      architecture: 'Qwen 2.5 72B',
      version: '2.5-72b:free',
      description: 'Strong multilingual fluency, analytical precision, and structured JSON instruction adherence.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '95 tok/s',
      latencyTier: 'Fast (~400ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'openrouter',
      authSummary: 'Free OpenRouter Key (No Card)',
      rateLimitSummary: '20 RPM • 50–1,000 RPD shared :free quota',
      freeTierDetails: 'Zero-Cost Endpoint on OpenRouter',
      keySetupUrl: 'https://openrouter.ai/keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '29+ Languages', badgeColor: 'warning' },
        { name: 'Structured JSON', badgeColor: 'success' }
      ],
      limitations: [
        'Requires OpenRouter key'
      ],
      recommendedFor: 'grammar'
    },

    // 3. GROQ FREE CLOUD (ULTRA-FAST LPUs, NO CREDIT CARD)
    {
      id: 'llama-3.3-70b-versatile',
      name: 'Llama 3.3 70B Versatile',
      provider: 'Groq Cloud LPU',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B',
      version: '3.3-70b-versatile',
      description: 'Ultra-fast 330+ tok/s inference on Groq LPUs with zero credit card required. Ideal for fluent chapter drafting.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '330+ tok/s',
      latencyTier: 'Blazing (~180ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq Key (No Credit Card)',
      rateLimitSummary: '30 RPM • 1,000 RPD • 12K TPM (Zero Card)',
      freeTierDetails: 'Free Key from console.groq.com/keys • Zero-retention default',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: '330 tok/s LPU', badgeColor: 'warning' },
        { name: 'Zero Retention', badgeColor: 'success' }
      ],
      limitations: [
        'Requires free Groq API key; TPM limits apply on massive prompts'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'llama-3.1-8b-instant',
      name: 'Llama 3.1 8B Instant',
      provider: 'Groq Cloud LPU',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.1 8B',
      version: '3.1-8b-instant',
      description: '800+ tokens/sec instant throughput for sub-second grammar inspection and snappy sentence rewrites.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '800+ tok/s',
      latencyTier: 'Instant (<90ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq Key (No Credit Card)',
      rateLimitSummary: '30 RPM • 14,400 RPD • No Card Needed',
      freeTierDetails: 'Highest daily quota on Groq Free Plan',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: '800 tok/s', badgeColor: 'warning' },
        { name: '14,400 Req/Day', badgeColor: 'success' }
      ],
      limitations: [
        '8B parameter model has lighter nuance on complex fiction than 70B+'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'openai/gpt-oss-120b',
      name: 'GPT-OSS 120B (Groq)',
      provider: 'OpenAI Open / Groq',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-OSS 120B MoE',
      version: 'gpt-oss-120b',
      description: 'Open-weight 120B reasoning and writing powerhouse hosted on Groq LPUs for high-complexity drafting.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '350+ tok/s',
      latencyTier: 'Blazing (~200ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq Key (No Credit Card)',
      rateLimitSummary: '30 RPM • 1,000 RPD • 8K TPM / 200K TPD',
      freeTierDetails: 'Free Tier on console.groq.com/keys',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: '120B Open Weights', badgeColor: 'accent' },
        { name: '350 tok/s Speed', badgeColor: 'warning' }
      ],
      limitations: [
        'Requires free Groq API key; 200K daily token cap on free tier'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'qwen/qwen3-32b',
      name: 'Qwen 3 32B (Groq)',
      provider: 'Alibaba / Groq',
      category: 'groq',
      tier: 'free',
      modality: 'text',
      architecture: 'Qwen 3 32B',
      version: 'qwen3-32b',
      description: 'Modern Qwen 3 architecture on Groq LPUs balancing crisp grammar checking and multilingual literary flair.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '400+ tok/s',
      latencyTier: 'Instant (<150ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'groq',
      authSummary: 'Free Groq Key (No Credit Card)',
      rateLimitSummary: '30 RPM • 1,000 RPD on Groq Free Plan',
      freeTierDetails: 'Free Key from console.groq.com/keys',
      keySetupUrl: 'https://console.groq.com/keys',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: 'Qwen 3', badgeColor: 'info' },
        { name: 'Multilingual', badgeColor: 'success' }
      ],
      limitations: [
        'Requires free Groq API key'
      ],
      recommendedFor: 'paraphrase'
    },

    // 4. GITHUB MODELS FREE TIER (GITHUB PAT WITH models:read, NO CARD)
    {
      id: 'github:gpt-4o-mini',
      name: 'GPT-4o Mini (GitHub Models)',
      provider: 'GitHub / Azure AI',
      category: 'github',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-4o Mini',
      version: 'gpt-4o-mini',
      description: 'Free developer prototyping access via your GitHub Personal Access Token—zero credit card needed.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '160 tok/s',
      latencyTier: 'Fast (~260ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'github',
      authSummary: 'Free GitHub PAT (models:read)',
      rateLimitSummary: '15 RPM • 150 RPD (Free GitHub Account)',
      freeTierDetails: 'Use any GitHub PAT with models:read scope • No credit card',
      keySetupUrl: 'https://github.com/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'GitHub Free Tier', badgeColor: 'success' },
        { name: 'Strict JSON', badgeColor: 'info' }
      ],
      limitations: [
        'Requires GitHub PAT (models:read); prototyping daily cap (~150 RPD)'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'github:gpt-4o',
      name: 'GPT-4o (GitHub Models)',
      provider: 'GitHub / Azure AI',
      category: 'github',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-4o',
      version: 'gpt-4o',
      description: 'Flagship OpenAI-grade editorial reasoning and stylistic nuance accessible free with a GitHub PAT.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '110 tok/s',
      latencyTier: 'Fast (~380ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'github',
      authSummary: 'Free GitHub PAT (models:read)',
      rateLimitSummary: '10 RPM • 50 RPD (Free GitHub High-Tier Cap)',
      freeTierDetails: 'Free Developer Tier on models.github.ai • No card required',
      keySetupUrl: 'https://github.com/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Flagship Literary Quality', badgeColor: 'accent' },
        { name: 'No Card Needed', badgeColor: 'success' }
      ],
      limitations: [
        'Strict 50 requests/day high-tier limit on free GitHub accounts'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'github:Phi-4',
      name: 'Microsoft Phi-4 (GitHub Models)',
      provider: 'Microsoft / GitHub',
      category: 'github',
      tier: 'free',
      modality: 'text',
      architecture: 'Phi-4 14B',
      version: 'Phi-4',
      description: 'Dense logical consistency model running on Azure inference via your free GitHub token.',
      contextWindow: '16,384 tokens',
      contextNum: 16384,
      speedTokPerSec: '140 tok/s',
      latencyTier: 'Fast (~280ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'github',
      authSummary: 'Free GitHub PAT (models:read)',
      rateLimitSummary: '15 RPM • 150 RPD (Free GitHub Account)',
      freeTierDetails: 'Free via GitHub Personal Access Token',
      keySetupUrl: 'https://github.com/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Logical Clarity', badgeColor: 'info' },
        { name: 'Free GitHub PAT', badgeColor: 'success' }
      ],
      limitations: [
        '16K context limit; requires GitHub PAT'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'github:Meta-Llama-3.1-405B-Instruct',
      name: 'Llama 3.1 405B (GitHub Models)',
      provider: 'Meta / GitHub',
      category: 'github',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.1 405B',
      version: '405B-Instruct',
      description: 'Full 405B frontier open-weights model hosted on Azure infrastructure for free GitHub prototyping.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '65 tok/s',
      latencyTier: 'Moderate (~700ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'github',
      authSummary: 'Free GitHub PAT (models:read)',
      rateLimitSummary: '10 RPM • 50 RPD (High-tier model cap)',
      freeTierDetails: 'Free via GitHub PAT • Zero credit card',
      keySetupUrl: 'https://github.com/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '405B Frontier Open', badgeColor: 'accent' },
        { name: 'Deep Character Craft', badgeColor: 'info' }
      ],
      limitations: [
        '50 RPD limit on high-tier GitHub Models; requires PAT'
      ],
      recommendedFor: 'drafting'
    },

    // 5. MISTRAL LA PLATEFORME (FREE EXPERIMENT TIER)
    {
      id: 'mistral-api:mistral-small-latest',
      name: 'Mistral Small Latest (Free Tier)',
      provider: 'Mistral AI La Plateforme',
      category: 'mistral',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral Small 3',
      version: 'mistral-small-latest',
      description: 'Official Mistral API Experiment tier offering crisp literary prose, clean French/English rhythm, and strict JSON formatting.',
      contextWindow: '32,768 tokens',
      contextNum: 32768,
      speedTokPerSec: '150 tok/s',
      latencyTier: 'Fast (~240ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'mistral',
      authSummary: 'Free Mistral Experiment Key (Phone Verify)',
      rateLimitSummary: '1 RPS • 500K TPM • Free Experiment Plan',
      freeTierDetails: 'Free Experiment Key at console.mistral.ai • Prompts may train models on free plan',
      keySetupUrl: 'https://console.mistral.ai/api-keys/',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'European Craft', badgeColor: 'accent' },
        { name: 'Strict JSON', badgeColor: 'success' }
      ],
      limitations: [
        'Requires Mistral account (phone verification may apply); 1 req/sec cap on Experiment tier'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'mistral-api:open-mistral-nemo',
      name: 'Mistral Nemo 12B (Free Tier)',
      provider: 'Mistral / NVIDIA',
      category: 'mistral',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral Nemo 12B',
      version: 'open-mistral-nemo',
      description: 'Fast multilingual workhorse with 128K context window on Mistral Experiment free tier.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '180 tok/s',
      latencyTier: 'Fast (~210ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'mistral',
      authSummary: 'Free Mistral Experiment Key',
      rateLimitSummary: '1 RPS • Free Experiment Plan',
      freeTierDetails: 'console.mistral.ai/api-keys/',
      keySetupUrl: 'https://console.mistral.ai/api-keys/',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '128K Context', badgeColor: 'info' },
        { name: 'Fast Editing', badgeColor: 'success' }
      ],
      limitations: [
        'Requires Mistral free API key; 1 RPS ceiling'
      ],
      recommendedFor: 'grammar'
    },

    // 6. COHERE FREE TRIAL API (20 RPM / 1,000 CALLS/MO, NO CARD)
    {
      id: 'cohere:command-a-03-2025',
      name: 'Cohere Command A (Trial Free)',
      provider: 'Cohere',
      category: 'cohere',
      tier: 'free',
      modality: 'text',
      architecture: 'Command A',
      version: 'command-a-03-2025',
      description: 'Cohere flagship enterprise writing and structured instruction model accessible free via Trial API keys.',
      contextWindow: '256,000 tokens',
      contextNum: 256000,
      speedTokPerSec: '115 tok/s',
      latencyTier: 'Fast (~360ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'cohere',
      authSummary: 'Free Trial Key (No Credit Card)',
      rateLimitSummary: '20 RPM • 1,000 Calls/Month Trial Cap',
      freeTierDetails: 'Free Trial key at dashboard.cohere.com/api-keys • Prototyping use',
      keySetupUrl: 'https://dashboard.cohere.com/api-keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '256K Context', badgeColor: 'info' },
        { name: 'No Card Trial', badgeColor: 'success' }
      ],
      limitations: [
        'Monthly cap of 1,000 trial calls across all Cohere models'
      ],
      recommendedFor: 'chat'
    },
    {
      id: 'cohere:command-r7b-12-2024',
      name: 'Cohere Command R7B (Trial Free)',
      provider: 'Cohere',
      category: 'cohere',
      tier: 'free',
      modality: 'text',
      architecture: 'Command R7B',
      version: 'command-r7b-12-2024',
      description: 'Compact, rapid Cohere model for fast editing and RAG synthesis inside free trial limits.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '190 tok/s',
      latencyTier: 'Instant (<190ms)',
      isFree: true,
      keyRequirement: 'free-key',
      vaultProvider: 'cohere',
      authSummary: 'Free Trial Key (No Credit Card)',
      rateLimitSummary: '20 RPM • 1,000 Calls/Month Shared Cap',
      freeTierDetails: 'dashboard.cohere.com/api-keys',
      keySetupUrl: 'https://dashboard.cohere.com/api-keys',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Fast RAG & Edits', badgeColor: 'success' },
        { name: '128K Context', badgeColor: 'info' }
      ],
      limitations: [
        '1,000 total calls/month trial quota'
      ],
      recommendedFor: 'grammar'
    },

    // 7. CEREBRAS WAFER-SCALE (ULTRA-FAST INFERENCE)
    {
      id: 'cerebras-llama3.3-70b',
      name: 'Llama 3.3 70B (Cerebras)',
      provider: 'Cerebras Cloud',
      category: 'cerebras',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B',
      version: 'llama-3.3-70b',
      description: 'Wafer-scale engine inference exceeding 1,800 tok/s for nearly instantaneous chapter continuations.',
      contextWindow: '8,192 tokens',
      contextNum: 8192,
      speedTokPerSec: '1,800+ tok/s',
      latencyTier: 'Superhuman (<60ms)',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'cerebras',
      authSummary: 'Cerebras Key (Free / Trial Tier)',
      rateLimitSummary: '30 RPM • Daily trial quota (payment verification may apply for bonus)',
      freeTierDetails: 'cloud.cerebras.ai • Ultra-low latency wafer-scale cluster',
      keySetupUrl: 'https://cloud.cerebras.ai/',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: '1,800 tok/s Speed', badgeColor: 'warning' },
        { name: 'Zero Retention', badgeColor: 'success' }
      ],
      limitations: [
        '8K free context limit; Cerebras promotional trial may verify payment method'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'cerebras-llama3.1-8b',
      name: 'Llama 3.1 8B (Cerebras)',
      provider: 'Cerebras Cloud',
      category: 'cerebras',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.1 8B',
      version: 'llama3.1-8b',
      description: 'Over 2,100 tokens/sec throughput for instantaneous grammar and sentence transformations.',
      contextWindow: '8,192 tokens',
      contextNum: 8192,
      speedTokPerSec: '2,100+ tok/s',
      latencyTier: 'Instant (<40ms)',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'cerebras',
      authSummary: 'Cerebras Key (Free / Trial Tier)',
      rateLimitSummary: '30 RPM • Trial / Free Tier limits',
      freeTierDetails: 'cloud.cerebras.ai',
      keySetupUrl: 'https://cloud.cerebras.ai/',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: '2,100 tok/s', badgeColor: 'warning' },
        { name: 'Sub-50ms Latency', badgeColor: 'success' }
      ],
      limitations: [
        '8K context ceiling; requires Cerebras API key'
      ],
      recommendedFor: 'grammar'
    },

    // 8. HUGGING FACE INFERENCE PROVIDERS (router.huggingface.co/v1)
    {
      id: 'hf:meta-llama/Llama-3.3-70B-Instruct:fastest',
      name: 'Llama 3.3 70B (:fastest HF Router)',
      provider: 'Hugging Face Inference',
      category: 'huggingface',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B',
      version: 'HF-Router',
      description: 'Unified OpenAI-compatible Hugging Face Inference Router dispatching dynamically to the fastest open hardware partner.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '140 tok/s',
      latencyTier: 'Fast (~320ms)',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'huggingface',
      authSummary: 'HF_TOKEN + Monthly Free/PRO Credits',
      rateLimitSummary: 'Includes small monthly free credits on HF; further usage uses PRO/credits',
      freeTierDetails: 'huggingface.co/settings/tokens • Needs Inference Providers balance',
      keySetupUrl: 'https://huggingface.co/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Auto-Fastest Partner', badgeColor: 'info' },
        { name: '128K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires HF_TOKEN and active monthly free credits or PRO/prepaid credits'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'hf:Qwen/Qwen2.5-72B-Instruct:fastest',
      name: 'Qwen 2.5 72B (:fastest HF Router)',
      provider: 'Hugging Face Inference',
      category: 'huggingface',
      tier: 'free',
      modality: 'text',
      architecture: 'Qwen 2.5 72B',
      version: 'HF-Router',
      description: 'High-accuracy multilingual prose and structured editing routed through Hugging Face partner providers.',
      contextWindow: '128,000 tokens',
      contextNum: 128000,
      speedTokPerSec: '120 tok/s',
      latencyTier: 'Fast (~360ms)',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'huggingface',
      authSummary: 'HF_TOKEN + Monthly Free/PRO Credits',
      rateLimitSummary: 'Subject to HF monthly free credit allowance',
      freeTierDetails: 'huggingface.co/settings/tokens',
      keySetupUrl: 'https://huggingface.co/settings/tokens',
      privacyTier: 'free-cloud',
      capabilities: [
        { name: 'Multilingual', badgeColor: 'success' },
        { name: 'Router :fastest', badgeColor: 'info' }
      ],
      limitations: [
        'Requires HF_TOKEN with active inference credits'
      ],
      recommendedFor: 'paraphrase'
    },

    // 9. TOGETHER AI (TRIAL / FREE SERVERLESS ENDPOINTS)
    {
      id: 'together:meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
      name: 'Llama 3.3 70B Turbo Free (Together)',
      provider: 'Together AI',
      category: 'together',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama 3.3 70B Turbo',
      version: 'Turbo-Free',
      description: 'Dedicated Together AI free serverless endpoint for open-weights novel drafting and dialogue flow.',
      contextWindow: '131,072 tokens',
      contextNum: 131072,
      speedTokPerSec: '130 tok/s',
      latencyTier: 'Fast (~340ms)',
      isFree: true,
      keyRequirement: 'trial-credits',
      vaultProvider: 'together',
      authSummary: 'Together Key (Trial / Account Required)',
      rateLimitSummary: 'Free serverless endpoint when account credits/access are active',
      freeTierDetails: 'api.together.xyz • Signup key required; new accounts may require balance',
      keySetupUrl: 'https://api.together.xyz/settings/api-keys',
      privacyTier: 'zero-retention',
      capabilities: [
        { name: 'Turbo Inference', badgeColor: 'accent' },
        { name: '131K Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires Together API key; some accounts need initial credit validation'
      ],
      recommendedFor: 'drafting'
    },

    // 10. POLLINATIONS PUBLIC ROUTER (ZERO-KEY WITH 45s IP COOLDOWN + GEMINI FALLBACK)
    {
      id: 'pollinations-openai-fast',
      name: 'OpenAI Fast (Pollinations Zero-Key)',
      provider: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'GPT-4o-Mini Router',
      version: 'pollinations-fast',
      description: 'Zero-config public endpoint requiring no key. Enforces a 45s per-IP rate limit and auto-fails over to Gemini 4 Hydrogen on 402.',
      contextWindow: '32,768 tokens',
      contextNum: 32768,
      speedTokPerSec: '180 tok/s',
      latencyTier: '1 req / 45s IP limit',
      isFree: true,
      keyRequirement: 'none',
      authSummary: 'Zero Key (45s Per-IP Cooldown)',
      rateLimitSummary: '1 reply every 45s per IP (HTTP 402 FREE_LIMIT -> Gemini fallback)',
      freeTierDetails: 'No key needed • Auto-falls back to Gemini 4 Hydrogen during 45s IP cooldown',
      cooldownSeconds: 45,
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '45s IP Cooldown', badgeColor: 'warning' },
        { name: 'Auto Gemini Fallback', badgeColor: 'info' }
      ],
      limitations: [
        'Pollinations enforces 1 request per 45 seconds per IP (HTTP 402); rapid bursts route via Gemini 4 Hydrogen fallback'
      ],
      recommendedFor: 'grammar'
    },
    {
      id: 'pollinations-deepseek',
      name: 'DeepSeek (Pollinations Zero-Key)',
      provider: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'DeepSeek Public Router',
      version: 'pollinations-deepseek',
      description: 'Zero-key public DeepSeek route for reasoning checks, protected by automatic Gemini 4 Hydrogen failover during 45s cooldowns.',
      contextWindow: '64,000 tokens',
      contextNum: 64000,
      speedTokPerSec: '110 tok/s',
      latencyTier: '1 req / 45s IP limit',
      isFree: true,
      keyRequirement: 'none',
      authSummary: 'Zero Key (45s Per-IP Cooldown)',
      rateLimitSummary: '1 reply every 45s per IP (HTTP 402 -> Gemini fallback)',
      freeTierDetails: 'No key needed • Shared public IP limit applies',
      cooldownSeconds: 45,
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '45s IP Cooldown', badgeColor: 'warning' },
        { name: 'Auto Gemini Fallback', badgeColor: 'info' }
      ],
      limitations: [
        '45-second per-IP rate limit on public Pollinations endpoint'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'pollinations-mistral',
      name: 'Mistral (Pollinations Zero-Key)',
      provider: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Mistral Public Router',
      version: 'pollinations-mistral',
      description: 'Zero-key public Mistral route with automatic Gemini 4 Hydrogen failover when the 45-second IP limit triggers.',
      contextWindow: '64,000 tokens',
      contextNum: 64000,
      speedTokPerSec: '130 tok/s',
      latencyTier: '1 req / 45s IP limit',
      isFree: true,
      keyRequirement: 'none',
      authSummary: 'Zero Key (45s Per-IP Cooldown)',
      rateLimitSummary: '1 reply every 45s per IP (HTTP 402 -> Gemini fallback)',
      freeTierDetails: 'No key needed • Shared public IP limit applies',
      cooldownSeconds: 45,
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '45s IP Cooldown', badgeColor: 'warning' },
        { name: 'Auto Gemini Fallback', badgeColor: 'info' }
      ],
      limitations: [
        '45-second per-IP rate limit on public Pollinations endpoint'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'pollinations-llama',
      name: 'Llama (Pollinations Zero-Key)',
      provider: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Llama Public Router',
      version: 'pollinations-llama',
      description: 'Zero-key Meta Llama public route with 45s IP cooldown tracking and Gemini 4 Hydrogen failover.',
      contextWindow: '64,000 tokens',
      contextNum: 64000,
      speedTokPerSec: '125 tok/s',
      latencyTier: '1 req / 45s IP limit',
      isFree: true,
      keyRequirement: 'none',
      authSummary: 'Zero Key (45s Per-IP Cooldown)',
      rateLimitSummary: '1 reply every 45s per IP (HTTP 402 -> Gemini fallback)',
      freeTierDetails: 'No key needed • Shared public IP limit applies',
      cooldownSeconds: 45,
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '45s IP Cooldown', badgeColor: 'warning' },
        { name: 'Auto Gemini Fallback', badgeColor: 'info' }
      ],
      limitations: [
        '45-second per-IP rate limit on public Pollinations endpoint'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'pollinations-gemini',
      name: 'Gemini Fast (Pollinations Zero-Key)',
      provider: 'Pollinations AI',
      category: 'instant-free',
      tier: 'free',
      modality: 'text',
      architecture: 'Pollinations Gemini Router',
      version: 'gemini-fast-public',
      description: 'Community-routed Gemini Fast access on Pollinations with automatic failover to native Gemini 4 Hydrogen during 45s IP limits.',
      contextWindow: '64,000 tokens',
      contextNum: 64000,
      speedTokPerSec: '170 tok/s',
      latencyTier: '1 req / 45s IP limit',
      isFree: true,
      keyRequirement: 'none',
      authSummary: 'Zero Key (45s Per-IP Cooldown)',
      rateLimitSummary: '1 reply every 45s per IP (HTTP 402 -> Gemini fallback)',
      freeTierDetails: 'Prefer built-in Gemini 4 Hydrogen above for unlimited zero-cooldown access',
      cooldownSeconds: 45,
      privacyTier: 'free-cloud',
      capabilities: [
        { name: '45s IP Cooldown', badgeColor: 'warning' },
        { name: 'Auto Gemini Fallback', badgeColor: 'info' }
      ],
      limitations: [
        'Shares Pollinations 45s IP cooldown; native Gemini 4 Hydrogen has no 45s IP cooldown'
      ],
      recommendedFor: 'all'
    },

    // 11. LOCAL & SELF-HOSTED (SOVEREIGN OFFLINE)
    {
      id: 'ollama-local',
      name: 'Ollama Local Daemon (Offline)',
      provider: 'Self-Hosted / Local',
      category: 'local',
      tier: 'free',
      modality: 'text',
      architecture: 'Local GGUF Weights',
      version: 'localhost:11434',
      description: 'Connect to your local Ollama server (or ngrok/Cloudflare tunnel if using cloud preview) for 100% air-gapped privacy.',
      contextWindow: 'Up to 128K',
      contextNum: 131072,
      speedTokPerSec: 'GPU Dependent',
      latencyTier: 'Local Node',
      isFree: true,
      keyRequirement: 'local',
      authSummary: 'Local Daemon / Tunnel URL',
      rateLimitSummary: 'Unlimited local hardware inference',
      freeTierDetails: 'Add under Custom & Local tab with your local or tunneled Ollama endpoint',
      privacyTier: 'zero-leak-local',
      capabilities: [
        { name: 'Air-Gapped Privacy', badgeColor: 'success' },
        { name: 'Zero Cloud Calls', badgeColor: 'accent' }
      ],
      limitations: [
        'Cloud-hosted previews cannot reach 127.0.0.1 unless exposed via a secure tunnel'
      ],
      recommendedFor: 'all'
    }
  ];

  // --- PAID TIER GEMINI 4 & MULTIMODAL ROSTER ---
  readonly paidModels: CuratedModel[] = [
    {
      id: 'gemini-4-neon',
      name: 'Gemini 4 Neon (Frontier Pro)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Neon',
      version: 'v4-neon',
      description: 'Complex reasoning flagship with XHIGH thinking depth for structural manuscript analysis, layered plotting, and technical research.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '190 tok/s',
      latencyTier: 'Frontier Reasoning',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio tier • Select billing key before testing/running',
      freeTierDetails: 'Requires Paid Gemini API Key (prompted via AI Studio paid key selector)',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'XHIGH Thinking', badgeColor: 'accent' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires a billing-enabled Gemini API key; fails with 403/429 on free-only keys'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'gemini-4-carbon',
      name: 'Gemini 4 Carbon (Deep Reasoning)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Carbon',
      version: 'v4-carbon',
      description: 'Deep reasoning model built for complex logical auditing, multi-thread mystery plotting, and scholarly argumentation.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '150 tok/s',
      latencyTier: 'Deep Reasoning',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio tier • Select billing key before testing/running',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Deep Reasoning', badgeColor: 'accent' }
      ],
      limitations: [
        'Requires a billing-enabled Gemini API key'
      ],
      recommendedFor: 'chat'
    },
    {
      id: 'gemini-4-argon',
      name: 'Gemini 4 Argon',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 4 Argon',
      version: 'v4-argon',
      description: 'Balanced paid Gemini 4 reasoning tier tuned for high-precision stylistic editing and complex narrative continuity.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '210 tok/s',
      latencyTier: 'Fast Reasoning',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio tier • Select billing key before testing/running',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Gemini 4 Family', badgeColor: 'info' }
      ],
      limitations: [
        'Requires a billing-enabled Gemini API key'
      ],
      recommendedFor: 'paraphrase'
    },
    {
      id: 'gemini-2.5-pro',
      name: 'Gemini 2.5 Pro',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'text',
      architecture: 'Gemini 2.5 Pro',
      version: 'v2.5-pro',
      description: 'Deep reasoning Gemini 2.5 Pro flagship suited for intricate manuscript structure, thematic depth, and long-context continuity.',
      contextWindow: '1,048,576 tokens',
      contextNum: 1048576,
      speedTokPerSec: '140 tok/s',
      latencyTier: 'Deep Reasoning',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio tier • Select billing key before probing',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Gemini 2.5 Pro', badgeColor: 'accent' },
        { name: '1M Context', badgeColor: 'info' }
      ],
      limitations: [
        'Requires a billing-enabled Gemini API key'
      ],
      recommendedFor: 'drafting'
    },
    {
      id: 'gemini-3.1-flash-lite-image',
      name: 'Gemini 3.1 Flash-Lite Image',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'Nano Banana 2 Lite',
      version: '3.1-flash-lite-image',
      description: 'Fast chapter cover art, character portrait concepting, and scene mood-board generation.',
      contextWindow: 'Image Output',
      contextNum: 32768,
      speedTokPerSec: 'Image Gen',
      latencyTier: 'Fast (~2–4s)',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio image tier',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Cover & Scene Art', badgeColor: 'accent' }
      ],
      limitations: [
        'Image synthesis model; requires billing-enabled API key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-nano-banana-2.1',
      name: 'Gemini Nano Banana 2.1 (1K–4K Art)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'Nano Banana 2.1',
      version: 'nano-banana-2.1',
      description: 'High-resolution 1K/2K/4K illustration engine with web/image grounding for print-grade book covers.',
      contextWindow: 'Up to 4K Image',
      contextNum: 32768,
      speedTokPerSec: '1K–4K Image',
      latencyTier: 'Studio (~4–7s)',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio image tier',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: '1K–4K Resolution', badgeColor: 'accent' }
      ],
      limitations: [
        'Requires billing-enabled Gemini API key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-3-pro-image',
      name: 'Gemini 3 Pro Image (4K Typography)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'image',
      architecture: 'Gemini 3 Pro Image',
      version: '3-pro-image',
      description: 'High-fidelity book cover and graphic design model tuned for crisp title typography and 4K compositional control.',
      contextWindow: 'Up to 4K Image',
      contextNum: 32768,
      speedTokPerSec: '1K–4K Image',
      latencyTier: 'Studio (~5–8s)',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio image tier',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Cover Typography', badgeColor: 'accent' }
      ],
      limitations: [
        'Requires billing-enabled Gemini API key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'lyria-3-clip-preview',
      name: 'Lyria 3 Clip (30s Soundtrack)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'music',
      architecture: 'Lyria 3 Clip Audio',
      version: 'lyria-3-clip-preview',
      description: 'Generates 30-second MP3 atmospheric chapter scores and lyrical themes from mood prompts.',
      contextWindow: '30s MP3 Track',
      contextNum: 16384,
      speedTokPerSec: 'MP3 Stream',
      latencyTier: 'Streaming Audio',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio music generation tier',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: '30s MP3 Audio', badgeColor: 'accent' }
      ],
      limitations: [
        'Music generation model; requires billing-enabled API key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'lyria-3-pro-preview',
      name: 'Lyria 3 Pro (Full Chapter Score)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'music',
      architecture: 'Lyria 3 Pro Audio',
      version: 'lyria-3-pro-preview',
      description: 'Extended multi-section soundtrack synthesis (up to 3 minutes) with structural intro/verse/bridge direction.',
      contextWindow: 'Up to 3m Audio',
      contextNum: 32768,
      speedTokPerSec: 'WAV/MP3 Stream',
      latencyTier: 'Streaming Audio',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid AI Studio music generation tier',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Full-Length Score', badgeColor: 'accent' }
      ],
      limitations: [
        'Requires billing-enabled Gemini API key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'gemini-omni-1.2-flash',
      name: 'Gemini Omni 1.2 Flash (Video)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'video',
      architecture: 'Omni 1.2 Interactions',
      version: 'omni-1.2-flash',
      description: 'Video generation and extension model via the Gemini Interactions API for book trailers and mood loops.',
      contextWindow: 'Video Interactions',
      contextNum: 32768,
      speedTokPerSec: 'Async Video',
      latencyTier: 'Async Job',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid Interactions API quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: 'Interactions Video', badgeColor: 'info' }
      ],
      limitations: [
        'Async Interactions API video model; requires billing-enabled key'
      ],
      recommendedFor: 'media'
    },
    {
      id: 'genie-4',
      name: 'Genie 4 (Interactive 720p Worlds)',
      provider: 'Google AI Studio (Paid Key)',
      category: 'gemini-paid',
      tier: 'paid',
      modality: 'world',
      architecture: 'Genie 4 Live World',
      version: 'genie-4',
      description: 'Real-time 720p @ 24fps + 48kHz stereo interactive world model via WebRTC Live Interactions.',
      contextWindow: 'Real-time WebRTC',
      contextNum: 32768,
      speedTokPerSec: '24 fps Live',
      latencyTier: 'WebRTC Live',
      isFree: false,
      keyRequirement: 'paid-key',
      authSummary: 'Billing-Enabled Paid Gemini Key',
      rateLimitSummary: 'Paid Live Interactions API session quota',
      freeTierDetails: 'Requires Paid Gemini API Key',
      privacyTier: 'paid-cloud',
      capabilities: [
        { name: 'Paid Key Required', badgeColor: 'warning' },
        { name: '720p Interactive World', badgeColor: 'accent' }
      ],
      limitations: [
        'Requires WebRTC Live Interactions session and billing-enabled API key'
      ],
      recommendedFor: 'media'
    }
  ];

  // Custom Models
  readonly customModels = signal<CustomModel[]>([]);

  // Active Task Model Mappings (all zero-config ready out of the box)
  readonly taskRoles = signal<TaskModelConfig>({
    grammarModelId: 'gemini-4-hydrogen',
    draftingModelId: 'gemini-4-hydrogen',
    paraphraseModelId: 'gemini-4-hydrogen',
    chatModelId: 'gemini-4-hydrogen'
  });

  // Reactive Diagnostic Suite Results & Cooldown State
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

  readonly assignableTextModels = computed(() =>
    [...this.freeModels, ...this.paidModels].filter(m => m.modality === 'text')
  );

  constructor() {
    this.reloadForNamespace(this.vaultContext.activeNamespace());
    if (typeof window !== 'undefined') {
      void this.checkBackendHealth();
      window.setInterval(() => {
        if (this.pollinationsCooldownUntil() > Date.now()) {
          this.nowTick.set(Date.now());
        }
      }, 1000);
    }
  }

  get allModels(): CuratedModel[] {
    return [...this.freeModels, ...this.paidModels];
  }

  private keyName(base: string, namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, base);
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
  }

  clearNamespaceModels(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.keyName(this.CUSTOM_MODELS_BASE, ns));
      localStorage.removeItem(this.keyName(this.TASK_ROLES_BASE, ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.reloadForNamespace(ns);
    }
  }

  private loadCustomModels(namespace: string): CustomModel[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.CUSTOM_MODELS_BASE, namespace));
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  private isLegacyOrDeprecatedId(id?: string): boolean {
    if (!id) return true;
    const lower = id.trim().toLowerCase();
    return (
      lower === 'gemini-2.0-flash-free' ||
      lower === 'google/gemini-2.0-flash-exp:free' ||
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
    if (provider === 'auto' || !provider) {
      return clean;
    }
    if (provider === 'gemini') {
      return lower.startsWith('gemini:') ? clean.slice(7).trim() : clean;
    }
    if (provider === 'openrouter') {
      if (lower.startsWith('openrouter:') || lower.startsWith('openrouter/')) return clean;
      return `openrouter:${clean}`;
    }
    if (provider === 'groq') {
      return lower.startsWith('groq:') ? clean : `groq:${clean}`;
    }
    if (provider === 'github') {
      return lower.startsWith('github:') ? clean : `github:${clean}`;
    }
    if (provider === 'huggingface') {
      return lower.startsWith('hf:') ? clean : `hf:${clean}`;
    }
    if (provider === 'mistral') {
      return lower.startsWith('mistral-api:') ? clean : `mistral-api:${clean}`;
    }
    if (provider === 'cohere') {
      return lower.startsWith('cohere:') ? clean : `cohere:${clean}`;
    }
    if (provider === 'cerebras') {
      return lower.startsWith('cerebras:') ? clean : `cerebras:${clean}`;
    }
    if (provider === 'together') {
      return lower.startsWith('together:') ? clean : `together:${clean}`;
    }
    if (provider === 'pollinations') {
      return lower.startsWith('pollinations-') ? clean : `pollinations-${clean}`;
    }
    return clean;
  }

  addQuickModelById(provider: string, rawModelId: string, displayName?: string, apiKey?: string): CustomModel | null {
    const normalizedId = this.normalizeModelIdWithProvider(provider, rawModelId);
    if (!normalizedId) return null;

    // If it matches an existing curated or custom model ID, return or reuse it cleanly
    const existingCurated = this.allModels.find(m => m.id.toLowerCase() === normalizedId.toLowerCase());
    if (existingCurated) {
      return null;
    }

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
    if (lower.startsWith('groq:') || lower.includes('groq')) return this.crypto.getActiveKeyForProvider('groq');
    if (lower.startsWith('cerebras')) return this.crypto.getActiveKeyForProvider('cerebras');
    if (lower.startsWith('github:')) return this.crypto.getActiveKeyForProvider('github');
    if (lower.startsWith('mistral-api:')) return this.crypto.getActiveKeyForProvider('mistral');
    if (lower.startsWith('cohere:')) return this.crypto.getActiveKeyForProvider('cohere');
    if (lower.startsWith('hf:')) return this.crypto.getActiveKeyForProvider('huggingface');
    if (lower.startsWith('together:')) return this.crypto.getActiveKeyForProvider('together');
    if (
      lower.startsWith('openrouter') ||
      lower.includes(':free') ||
      (lower.includes('/') && !['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3-32b', 'moonshotai/kimi-k2-instruct'].includes(lower))
    ) {
      return this.crypto.getActiveKeyForProvider('openrouter');
    }
    return undefined;
  }

  hasKeyForModel(m: CuratedModel): boolean {
    if (m.keyRequirement === 'built-in' || m.keyRequirement === 'none' || m.keyRequirement === 'paid-key') return true;
    if (m.keyRequirement === 'local') {
      return this.customModels().some(cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234'));
    }
    if (m.vaultProvider && this.crypto) {
      return !!this.crypto.getActiveKeyForProvider(m.vaultProvider);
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
      detail:
        'Published host returned the web app HTML for /api/* routes instead of JSON. Server-side Gemini models require an active Node backend, while browser-direct CORS BYOK and local endpoints can run directly.',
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
            ? 'All server-side Gemini models and third-party proxy routes are operational.'
            : 'Node backend responded, but GEMINI_API_KEY is not set in this runtime. External BYOK models remain available.',
          checkedAt: Date.now()
        };
        this.backendHealth.set(okStatus);
        return okStatus;
      }

      if (parsed.isHtml) {
        if (parsed.htmlKind === 'spa_index') {
          const spaStatus: BackendHealthStatus = {
            state: 'static_spa',
            httpStatus: resp.status,
            latencyMs,
            hasGeminiKey: false,
            pollinationsCooldownRemainingSec: 0,
            summary: `Static Web Host Detected · Node API Offline (HTTP ${resp.status})`,
            detail:
              'The /api/health probe returned the Eloqui HTML page instead of API JSON. Server-side Gemini models require the Node backend, whereas CORS-enabled BYOK models (OpenRouter, Groq, HF, Cerebras, Mistral, Together) or local nodes run directly in-browser.',
            checkedAt: Date.now()
          };
          this.backendHealth.set(spaStatus);
          return spaStatus;
        }
        if (parsed.htmlKind === 'warmup') {
          const warmStatus: BackendHealthStatus = {
            state: 'warmup',
            httpStatus: resp.status,
            latencyMs,
            hasGeminiKey: false,
            pollinationsCooldownRemainingSec: 0,
            summary: `Backend Server Starting Up (HTTP ${resp.status})`,
            detail: 'The upstream Cloud Run container is still warming up. Retry in a few seconds.',
            checkedAt: Date.now()
          };
          this.backendHealth.set(warmStatus);
          return warmStatus;
        }
        if (parsed.htmlKind === 'forbidden' || resp.status === 403 || resp.status === 401) {
          const forbStatus: BackendHealthStatus = {
            state: 'forbidden',
            httpStatus: resp.status,
            latencyMs,
            hasGeminiKey: false,
            pollinationsCooldownRemainingSec: 0,
            summary: `Proxy Blocked API Probe (HTTP ${resp.status})`,
            detail: 'Hosting auth proxy intercepted the /api/health request.',
            checkedAt: Date.now()
          };
          this.backendHealth.set(forbStatus);
          return forbStatus;
        }
      }

      const unknownStatus: BackendHealthStatus = {
        state: 'unreachable',
        httpStatus: resp.status,
        latencyMs,
        hasGeminiKey: false,
        pollinationsCooldownRemainingSec: 0,
        summary: `Unexpected Backend Response (HTTP ${resp.status})`,
        detail: parsed.data?.error || parsed.htmlTitle || 'Backend returned non-JSON or empty payload for /api/health.',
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
    if (target.apiKey) {
      headers['Authorization'] = `Bearer ${target.apiKey}`;
    }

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
        const msg = errJson?.error?.message || errJson?.message || `${target.providerLabel} returned HTTP ${resp.status}`;
        throw new Error(msg);
      }
      const json = await resp.json().catch(() => null);
      const text = String(json?.choices?.[0]?.message?.content || '').trim();
      if (!text) throw new Error(`${target.providerLabel} returned empty output`);
      return text;
    };

    // Check 1: Direct CORS Prose Reply
    const t1 = Date.now();
    try {
      const reply = await callCorsPrompt(
        'Reply in one concise sentence.',
        'Confirm you are ready to edit a novel manuscript.'
      );
      snippet = reply.slice(0, 120);
      checks.push({
        taskId: 'cors-prose',
        label: 'Direct CORS Prose',
        status: 'passed',
        latencyMs: Math.max(1, Date.now() - t1),
        detail: `${target.providerLabel} (${target.modelName}) via browser`
      });
    } catch (err: any) {
      const msg = err?.name === 'TypeError'
        ? `${target.providerLabel} blocked direct browser CORS or network failed (${err?.message || 'CORS'})`
        : (err?.message || 'CORS request failed');
      firstError = msg;
      checks.push({
        taskId: 'cors-prose',
        label: 'Direct CORS Prose',
        status: 'failed',
        latencyMs: Math.max(1, Date.now() - t1),
        detail: msg
      });
    }

    // Check 2: Direct CORS Structured JSON
    if (!firstError) {
      const t2 = Date.now();
      try {
        const jsonReply = await callCorsPrompt(
          'Return ONLY valid JSON: {"ok":true,"word":"luminous"}',
          'Return the JSON object now.'
        );
        const cleaned = jsonReply.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
        JSON.parse(cleaned);
        checks.push({
          taskId: 'cors-json',
          label: 'Direct CORS JSON',
          status: 'passed',
          latencyMs: Math.max(1, Date.now() - t2),
          detail: 'Valid JSON schema returned via browser CORS'
        });
      } catch (err: any) {
        const msg = err?.message || 'Invalid JSON response';
        firstError = msg;
        checks.push({
          taskId: 'cors-json',
          label: 'Direct CORS JSON',
          status: 'failed',
          latencyMs: Math.max(1, Date.now() - t2),
          detail: msg
        });
      }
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

    // Check missing local endpoint or missing 3P key immediately with clear actionable message
    if (curated && !customModel) {
      if (curated.keyRequirement === 'local') {
        const localNode = this.customModels().find(cm => cm.providerType === 'ollama' || cm.endpointUrl.includes('11434') || cm.endpointUrl.includes('1234'));
        if (!localNode) {
          const missingLocal: ModelDiagnosticSuiteResult = {
            ok: false,
            status: 'failed',
            error: 'No local Ollama/LM Studio endpoint configured. Click "Add Custom Endpoint" under Custom & Local to connect your node URL.',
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
          curated.testStatus = 'failed';
          curated.lastTestedError = missingLocal.error;
          return missingLocal;
        }
      }

      if ((curated.keyRequirement === 'free-key' || curated.keyRequirement === 'trial-credits') && !customKey) {
        const missingKey: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          error: `Missing ${curated.provider} key (${curated.authSummary}). Add your key in the Free Key Vault tab.`,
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
        curated.testStatus = 'failed';
        curated.lastTestedError = missingKey.error;
        return missingKey;
      }
    }

    if (curated) curated.testStatus = 'testing';
    this.setSuiteResult(modelId, {
      ok: false,
      status: 'running',
      checks: [],
      lastRunAt: Date.now()
    });

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/ai/suite-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          modelId,
          modality,
          customKey: customKey || undefined,
          customModel: customModel || undefined,
          allowPollinationsFallback: options?.allowPollinationsFallback ?? true
        })
      });

      const clientLatency = Math.max(1, Math.round(performance.now() - t0));
      const parsed = await parseApiResponseText<any>(resp);

      if (parsed.isHtml) {
        if (parsed.htmlKind === 'spa_index') {
          this.markStaticSpaDetected(resp.status);

          const corsResult = await this.runBrowserCorsDiagnosticSuite(modelId, modality, customKey, customModel);
          if (corsResult) {
            this.setSuiteResult(modelId, corsResult);
            if (curated) {
              curated.testedLatencyMs = corsResult.totalLatencyMs;
              curated.testStatus = corsResult.ok ? 'success' : 'failed';
              curated.lastTestedSnippet = corsResult.snippet;
              curated.lastTestedError = corsResult.error;
            }
            if (customModel) {
              const updated = this.customModels().map(cm => cm.id === customModel.id
                ? {
                    ...cm,
                    testedLatencyMs: corsResult.totalLatencyMs,
                    testStatus: (corsResult.ok ? 'success' : 'failed') as CustomModel['testStatus'],
                    lastTestedSnippet: corsResult.snippet,
                    lastTestedError: corsResult.error
                  }
                : cm
              );
              this.customModels.set(updated);
              localStorage.setItem(this.keyName(this.CUSTOM_MODELS_BASE), JSON.stringify(updated));
            }
            return corsResult;
          }

          const staticErrMsg =
            'Published host returned the web app HTML page instead of /api/ai/suite-test JSON (HTTP ' +
            resp.status +
            '). Server-side Gemini models and backend-proxied keys require the Node backend; switch to a CORS-enabled BYOK provider (OpenRouter, Groq, HF, Cerebras, Mistral, Together) or local endpoint.';
          const staticRes: ModelDiagnosticSuiteResult = {
            ok: false,
            status: 'failed',
            totalLatencyMs: clientLatency,
            failedCount: 1,
            error: staticErrMsg,
            checks: [{
              taskId: 'backend-route',
              label: 'Backend Route',
              status: 'failed',
              latencyMs: clientLatency,
              detail: staticErrMsg
            }],
            lastRunAt: Date.now()
          };
          this.setSuiteResult(modelId, staticRes);
          if (curated) {
            curated.testedLatencyMs = clientLatency;
            curated.testStatus = 'failed';
            curated.lastTestedError = staticErrMsg;
          }
          return staticRes;
        }

        const htmlErrMsg = `Diagnostic endpoint returned unexpected HTML${parsed.htmlTitle ? ` (${parsed.htmlTitle})` : ''} instead of JSON (HTTP ${resp.status}).`;
        const htmlRes: ModelDiagnosticSuiteResult = {
          ok: false,
          status: 'failed',
          totalLatencyMs: clientLatency,
          failedCount: 1,
          error: htmlErrMsg,
          checks: [{
            taskId: 'backend-html',
            label: 'Backend Gateway',
            status: 'failed',
            latencyMs: clientLatency,
            detail: htmlErrMsg
          }],
          lastRunAt: Date.now()
        };
        this.setSuiteResult(modelId, htmlRes);
        if (curated) {
          curated.testedLatencyMs = clientLatency;
          curated.testStatus = 'failed';
          curated.lastTestedError = htmlErrMsg;
        }
        return htmlRes;
      }

      const data = parsed.data || {};
      const checks: DiagnosticTaskCheck[] = Array.isArray(data.checks) ? data.checks : [];
      const derivedError =
        data.error ||
        (!resp.ok ? `HTTP ${resp.status} diagnostic failure` : (!parsed.data ? 'Backend returned empty or invalid JSON' : undefined));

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

      if (curated) {
        curated.testedLatencyMs = result.totalLatencyMs;
        curated.testStatus = result.status === 'passed' ? 'success' : result.status === 'degraded' ? 'degraded' : 'failed';
        curated.lastTestedSnippet = result.snippet;
        curated.lastTestedError = result.error || result.fallbackReason;
      }

      if (customModel) {
        const updated = this.customModels().map(cm => cm.id === customModel.id
          ? {
              ...cm,
              testedLatencyMs: result.totalLatencyMs,
              testStatus: (result.status === 'passed' ? 'success' : result.status === 'degraded' ? 'degraded' : 'failed') as CustomModel['testStatus'],
              lastTestedSnippet: result.snippet,
              lastTestedError: result.error
            }
          : cm
        );
        this.customModels.set(updated);
        localStorage.setItem(this.keyName(this.CUSTOM_MODELS_BASE), JSON.stringify(updated));
      }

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
      if (curated) {
        curated.testedLatencyMs = clientLatency;
        curated.testStatus = 'failed';
        curated.lastTestedError = errRes.error;
      }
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
        // Pace sequential requests lightly to avoid artificial burst throttling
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
