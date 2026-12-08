const express = require('express');
const { GoogleGenAI, HarmCategory, HarmBlockThreshold, Type } = require('@google/genai');

const apiRouter = express.Router();
apiRouter.use(express.json({ limit: '15mb' }));

function getGenAIClient(customKey) {
  const apiKey = (customKey && customKey.trim()) || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set and no user key provided');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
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
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  ];
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function resolveGeminiModel(modelId) {
  const raw = (modelId || '').trim();
  const normalized = raw.toLowerCase();
  if (normalized === 'gemini-4-hydrogen' || normalized === 'gemini-3.1-flash-lite' || normalized === 'gemini-2.5-flash' || normalized === 'gemini-2.5-pro') {
    return normalized;
  }
  if (normalized.includes('2.5-pro')) return 'gemini-2.5-pro';
  if (normalized.includes('flash-lite') || normalized.includes('3.1')) return 'gemini-3.1-flash-lite';
  if (normalized.includes('2.5-flash')) return 'gemini-2.5-flash';
  return DEFAULT_GEMINI_MODEL;
}

function isGeminiTarget(modelId, customModel) {
  if (customModel && customModel.endpointUrl && String(customModel.endpointUrl).trim()) {
    return false;
  }
  return !modelId || String(modelId).toLowerCase().startsWith('gemini');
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

const GEMINI_FAILOVER_ORDER = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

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
  const codeMatch = msg.match(/"code"\s*:\s*(\d{3})/);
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

function getGeminiCandidates(preferredModel = DEFAULT_GEMINI_MODEL) {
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

// Failover across verified active Gemini models when a specific candidate hits 404/429/503
async function generateContentWithFailover(client, options, preferredModel = DEFAULT_GEMINI_MODEL) {
  const models = getGeminiCandidates(preferredModel);
  let lastErr = null;
  for (const model of models) {
    try {
      return await client.models.generateContent({
        ...options,
        model
      });
    } catch (err) {
      lastErr = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
      console.warn(`Model ${model} failed (${getHttpStatusFromError(err) || formatAiError(err)}), trying next candidate...`);
    }
  }
  throw lastErr;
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
  customModel = null,
  tools = undefined
}) {
  const normalizedId = (modelId || '').toLowerCase();

  // 1. Custom / Local Endpoint (Ollama, LM Studio, vLLM, private HTTP)
  if (customModel && customModel.endpointUrl) {
    try {
      let endpoint = customModel.endpointUrl.trim();
      if (customModel.providerType === 'ollama') {
        if (!endpoint.includes('/v1') && !endpoint.includes('/api')) {
          endpoint = endpoint.replace(/\/+$/, '') + '/v1/chat/completions';
        }
      } else if (!endpoint.endsWith('/chat/completions') && !endpoint.includes('/api/')) {
        endpoint = endpoint.replace(/\/+$/, '') + '/chat/completions';
      }

      const headers = { 'Content-Type': 'application/json' };
      if (customModel.apiKey || customKey) {
        headers['Authorization'] = `Bearer ${customModel.apiKey || customKey}`;
      }

      const messages = [];
      if (systemInstruction || customModel.systemPrompt) {
        messages.push({ role: 'system', content: customModel.systemPrompt || systemInstruction });
      }
      messages.push({ role: 'user', content: prompt });

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: customModel.name || 'default',
          messages,
          temperature: customModel.temperature || temperature,
          max_tokens: maxTokens
        }),
        signal: AbortSignal.timeout(10000)
      });

      if (resp.ok) {
        const data = await resp.json();
        const text = data.choices?.[0]?.message?.content || data.response || data.text || '';
        if (text) return { text, providerUsed: 'Custom Node' };
      }
      throw new Error(`Custom endpoint returned HTTP ${resp.status}. Please check your URL and API key.`);
    } catch (e) {
      if (e.message.includes('fetch failed') && customModel.endpointUrl.includes('localhost')) {
        throw new Error(`Cannot reach localhost from the cloud server. For local models like Ollama, you must expose them via a tunneling service (like ngrok) or use a public IP.`);
      }
      throw new Error(`Custom endpoint error: ${e.message}`);
    }
  }

  // 2. Pollinations Instant Free Public Inference (Zero Key)
  if (normalizedId.startsWith('pollinations-')) {
    try {
      let pollinationsModel = 'openai-fast';
      if (normalizedId.includes('deepseek')) pollinationsModel = 'deepseek';
      else if (normalizedId.includes('gemini')) pollinationsModel = 'gemini';
      else if (normalizedId.includes('phi')) pollinationsModel = 'phi';
      else if (normalizedId.includes('searchgpt')) pollinationsModel = 'searchgpt';
      else if (normalizedId.includes('mistral')) pollinationsModel = 'mistral';
      else if (normalizedId.includes('qwen')) pollinationsModel = 'qwen';
      else if (normalizedId.includes('llama')) pollinationsModel = 'llama';

      const messages = [];
      if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
      messages.push({ role: 'user', content: prompt });

      const resp = await fetch('https://text.pollinations.ai/openai/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: pollinationsModel,
          messages,
          temperature
        }),
        signal: AbortSignal.timeout(9000)
      });

      if (resp.ok) {
        const data = await resp.json();
        const text = data.choices?.[0]?.message?.content || '';
        if (text) return { text, providerUsed: 'Pollinations AI' };
        throw new Error('Pollinations AI returned an empty response.');
      }
      const errBody = await resp.text().catch(() => '');
      throw new Error(`Pollinations AI returned HTTP ${resp.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`);
    } catch (e) {
      throw new Error(`Pollinations inference error: ${e.message}`);
    }
  }

  // 3. Groq Cloud Free Tier (Ultra-Fast 300-800 tok/s)
  const groqKnownModels = [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'deepseek-r1-distill-llama-70b',
    'qwen-2.5-32b',
    'mixtral-8x7b-32768',
    'gemma2-9b-it'
  ];
  if (normalizedId.includes('groq') || groqKnownModels.includes(normalizedId)) {
    const groqKey = (customKey && customKey.trim()) || process.env.GROQ_API_KEY;
    if (!groqKey) {
      throw new Error('Groq API key not configured. Add your key in BYOK & Vault or switch this task back to Google AI Studio.');
    }
    let groqModel = normalizedId;
    if (!groqKnownModels.includes(groqModel)) {
      groqModel = 'llama-3.3-70b-versatile';
    }

    const messages = [];
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: prompt });

    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${groqKey}`
      },
      body: JSON.stringify({
        model: groqModel,
        messages,
        temperature,
        max_tokens: maxTokens
      }),
      signal: AbortSignal.timeout(12000)
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content || '';
      if (text) return { text, providerUsed: 'Groq Cloud' };
      throw new Error('Groq Cloud returned an empty response.');
    }
    const errData = await resp.json().catch(() => ({}));
    throw new Error(`Groq Cloud error (HTTP ${resp.status}): ${errData.error?.message || 'Request failed'}`);
  }

  // 4. OpenRouter Free Tier (:free Community Models)
  if (normalizedId.includes('openrouter') || normalizedId.includes(':free')) {
    const orKey = (customKey && customKey.trim()) || process.env.OPENROUTER_API_KEY;
    if (!orKey) {
      throw new Error('OpenRouter API key not configured. Add your key in BYOK & Vault or switch this task back to Google AI Studio.');
    }
    let orModel = modelId;
    if (!orModel.includes('/')) {
      orModel = 'deepseek/deepseek-chat:free';
    }

    const messages = [];
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: prompt });

    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${orKey}`,
        'HTTP-Referer': 'https://eloqui.studio',
        'X-Title': 'Eloqui AI Studio'
      },
      body: JSON.stringify({
        model: orModel,
        messages,
        temperature,
        max_tokens: maxTokens
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content || '';
      if (text) return { text, providerUsed: 'OpenRouter Free' };
      throw new Error('OpenRouter returned an empty response.');
    }
    const errData = await resp.json().catch(() => ({}));
    throw new Error(`OpenRouter error (HTTP ${resp.status}): ${errData.error?.message || 'Request failed'}`);
  }

  // 5. Cerebras Wafer-Scale Engines (1,800+ tok/s)
  if (normalizedId.includes('cerebras')) {
    const cerebrasKey = (customKey && customKey.trim()) || process.env.CEREBRAS_API_KEY;
    if (!cerebrasKey) {
      throw new Error('Cerebras API key not configured. Add your key in BYOK & Vault or switch this task back to Google AI Studio.');
    }
    const cModel = normalizedId.includes('70b') ? 'llama3.3-70b' : 'llama3.1-8b';
    const messages = [];
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: prompt });

    const resp = await fetch('https://api.cerebras.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cerebrasKey}`
      },
      body: JSON.stringify({
        model: cModel,
        messages,
        temperature,
        max_tokens: maxTokens
      }),
      signal: AbortSignal.timeout(12000)
    });

    if (resp.ok) {
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content || '';
      if (text) return { text, providerUsed: 'Cerebras Cloud' };
      throw new Error('Cerebras returned an empty response.');
    }
    const errData = await resp.json().catch(() => ({}));
    throw new Error(`Cerebras error (HTTP ${resp.status}): ${errData.error?.message || 'Request failed'}`);
  }

  // 6. Google AI Studio (Active Gemini Models)
  const client = getGenAIClient(customKey);
  const geminiModel = resolveGeminiModel(modelId);
  const contents = prompt;
  const config = {
    temperature,
    safetySettings: getSafetySettings(isUncensored)
  };
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }
  if (Array.isArray(tools) && tools.length > 0) {
    config.tools = tools;
  }

  const response = await generateContentWithFailover(client, { contents, config }, geminiModel);
  const text = (response.text || '') + extractSearchSourcesMarkdown(response);
  return { text, providerUsed: 'Google AI Studio', rawResponse: response };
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
  res.json({ status: 'ok', hasGeminiKey: !!process.env.GEMINI_API_KEY });
});

// Model Testing & Latency Probe Endpoint
apiRouter.post('/ai/test-model', async (req, res) => {
  const { modelId = DEFAULT_GEMINI_MODEL, prompt = 'Rephrase for natural flow: The cold wind blew through the quiet empty street.', customModel, customKey } = req.body;
  const start = Date.now();

  try {
    const result = await executeUnifiedModelPrompt({
      modelId,
      prompt,
      systemInstruction: 'You are a master literary editor. Keep your response short, punchy, and natural.',
      temperature: 0.6,
      maxTokens: 120,
      customKey,
      customModel
    });

    const latencyMs = Math.max(1, Date.now() - start);
    return res.json({
      ok: true,
      modelId,
      latencyMs,
      snippet: (result.text || '').trim(),
      provider: result.providerUsed || 'Cloud AI Engine'
    });
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - start);
    const cleanMsg = formatAiError(err);
    console.warn(`Test probe for model ${modelId} failed:`, cleanMsg);
    return res.status(502).json({
      ok: false,
      error: cleanMsg || 'Model test probe failed',
      latencyMs
    });
  }
});

// Text Generation / Transformations
apiRouter.post('/ai/generate', async (req, res) => {
  const { prompt, context, mode = 'fast', isDocUncensored = false, customKey, modelId = DEFAULT_GEMINI_MODEL, customModel } = req.body;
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
      customModel,
      tools
    });

    return res.json({ text: result.text || '', provider: result.providerUsed });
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
          provider: `${fallbackResult.providerUsed || 'AI'} + Live Web Index`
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
  const { history = [], message, docContext, mode = 'chapter', isUncensored = false, customKey, modelId = DEFAULT_GEMINI_MODEL, customModel, stream = true } = req.body;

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
          const responseStream = await client.models.generateContentStream({
            model: candidate,
            contents,
            config: {
              systemInstruction,
              temperature: isUncensored ? 0.85 : 0.7,
              safetySettings: getSafetySettings(isUncensored)
            }
          });

          for await (const chunk of responseStream) {
            if (chunk.text) {
              emittedAny = true;
              res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
            }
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
        customModel
      });
      res.json({ text: result.text || '' });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      res.status(status >= 400 ? status : 502).json({
        error: formatAiError(err) || 'AI chat request failed'
      });
    }
  }
});

// Linguix Quality / Grammar Review
apiRouter.post('/ai/review', async (req, res) => {
  const { text, customKey, modelId = DEFAULT_GEMINI_MODEL, customModel } = req.body;
  if (!text || text.trim().length < 5) {
    return res.json({ suggestions: [], score: 100 });
  }

  const prompt = `System: You are Linguix, a world-class proofreader and grammar editor.
Analyze the text below. Identify spelling errors, grammatical mistakes, awkward phrasing, wordy sentences, or passive constructions.
Return an array of JSON objects with keys: "original", "suggestion", "type" (Spelling, Grammar, Clarity, Style, or Tone), and "explanation".
Return ONLY valid JSON array with no extra markdown formatting or conversational text.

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
            type: { type: Type.STRING, description: "Spelling, Grammar, Clarity, Style, or Tone." },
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
            safetySettings: getSafetySettings(true)
          }
        },
        geminiModel
      );

      const suggestions = response.text ? JSON.parse(response.text) : [];
      const score = Math.max(45, Math.min(100, Math.round(100 - suggestions.length * 7)));
      return res.json({ suggestions, score, modelUsed: geminiModel });
    } catch (err) {
      const cleanErr = formatAiError(err);
      console.error('AI review failed:', cleanErr);
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: cleanErr || 'Linguix review failed'
      });
    }
  } else {
    try {
      const result = await executeUnifiedModelPrompt({
        modelId,
        prompt,
        temperature: 0.2,
        customKey,
        customModel
      });

      let suggestions = [];
      if (result.text) {
        const jsonMatch = result.text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          suggestions = JSON.parse(jsonMatch[0]);
        }
      }
      if (!Array.isArray(suggestions)) {
        suggestions = [];
      }
      const score = Math.max(45, Math.min(100, Math.round(100 - suggestions.length * 7)));
      return res.json({ suggestions, score, modelUsed: modelId });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      return res.status(status >= 400 ? status : 502).json({
        error: formatAiError(err) || 'Linguix review failed'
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
  } = req.body;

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
            safetySettings: getSafetySettings(isMature)
          }
        },
        geminiModel
      );

      if (response.text) {
        const parsed = JSON.parse(response.text);
        if (Array.isArray(parsed.alternatives) && parsed.alternatives.length > 0) {
          return res.json({
            selectionType: detectedType,
            documentType,
            style,
            alternatives: parsed.alternatives,
            modelUsed: geminiModel
          });
        }
      }
      throw new Error('Empty paraphrase alternatives returned by model');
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
        isUncensored: isMature,
        customKey,
        customModel
      });

      if (result.text) {
        const jsonMatch = result.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed.alternatives) && parsed.alternatives.length > 0) {
            return res.json({
              selectionType: detectedType,
              documentType,
              style,
              alternatives: parsed.alternatives,
              modelUsed: modelId
            });
          }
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

// Embeddings for RAG
apiRouter.post('/ai/embed', async (req, res) => {
  try {
    const { text, customKey } = req.body;
    if (!text || !text.trim()) {
      return res.json({ embedding: [] });
    }
    const client = getGenAIClient(customKey);
    let response;
    
    // Use gemini-embedding-2 first with verified failover models
    const embedModels = ['gemini-embedding-2', 'gemini-embedding-001', 'gemini-embedding-2-preview'];
    let lastErr = null;
    
    for (const model of embedModels) {
      try {
        response = await client.models.embedContent({
          model,
          contents: text.substring(0, 2000)
        });
        break; // Success
      } catch (err) {
        lastErr = err;
        if (!isRetryableGeminiError(err)) {
          throw err;
        }
      }
    }
    
    if (!response) {
      throw lastErr || new Error('All embedding models failed');
    }

    const values = response.embeddings?.[0]?.values || response.embedding?.values || [];
    res.json({ embedding: values });
  } catch (err) {
    if (err.status !== 429) {
      console.error('Error in /api/ai/embed:', err.message);
    }
    res.json({ embedding: [] });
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
    const { token, owner, repo, branch = 'main', path = 'backups', filename, content, commitMessage, isGist, gistId, description } = req.body;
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
    const { endpoint, region = 'us-east-1', bucket, accessKeyId, secretAccessKey, prefix = 'eloqui-backups', filename, content, isBase64, contentType = 'application/json' } = req.body;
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
    const { serverUrl, username, password, token, path = 'Backups/Eloqui', filename, content, isBase64, contentType = 'application/octet-stream' } = req.body;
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
    const { endpointUrl, method = 'POST', headers = {}, secret, payload, filename } = req.body;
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
      modelId = DEFAULT_GEMINI_MODEL,
      customModel = null
    } = req.body;

    const useUnifiedNonGemini = !isGeminiTarget(modelId, customModel);

    const runAssistCompletion = async (userPrompt, systemInstruction, temperature, expectJson) => {
      if (useUnifiedNonGemini) {
        const result = await executeUnifiedModelPrompt({
          modelId,
          prompt: userPrompt,
          systemInstruction,
          temperature,
          isUncensored,
          customKey,
          customModel
        });
        return result.text || '';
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
      const aiResponse = await generateContentWithFailover(
        client,
        {
          contents: userPrompt,
          config
        },
        geminiModel
      );
      return aiResponse.text || '';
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

      const rawText = (await runAssistCompletion(userPrompt, systemInstruction, 0.2, true)).trim() || '{}';
      try {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
        return res.json({
          ok: true,
          correctedText: parsed.correctedText || targetText,
          suggestions: parsed.suggestions || [],
          summary: parsed.summary || 'Proofreading complete.'
        });
      } catch {
        return res.json({
          ok: true,
          correctedText: rawText.replace(/```json|```/g, '').trim(),
          suggestions: [],
          summary: 'Proofread text generated.'
        });
      }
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

      const rawText = (await runAssistCompletion(userPrompt, systemInstruction, 0.7, true)).trim() || '{}';
      try {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
        return res.json({
          ok: true,
          styledText: parsed.styledText || targetText,
          stylePreset,
          explanation: parsed.explanation || `Polished in ${stylePreset} style.`
        });
      } catch {
        return res.json({
          ok: true,
          styledText: rawText.replace(/```json|```/g, '').trim(),
          stylePreset,
          explanation: `Polished in ${stylePreset} style.`
        });
      }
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

      const generated = (await runAssistCompletion(userPrompt, systemInstruction, 0.8, false)).trim();
      return res.json({
        ok: true,
        generatedText: generated,
        prompt: userInstruction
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

module.exports = {
  apiRouter,
  oauthCallbackHandler,
  executeUnifiedModelPrompt,
  getGenAIClient,
  resolveGeminiModel,
  DEFAULT_GEMINI_MODEL,
  formatAiError,
  generateContentWithFailover,
  fetchLiveWebSnippets
};



