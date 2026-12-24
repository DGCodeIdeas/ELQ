import { Injectable, computed, inject, signal } from '@angular/core';
import { ReadabilityMetrics, ReadabilityService } from './readability.service';
import {
  DEFAULT_DISABLED_PACKS,
  OFFLINE_PROSE_RULES,
  PROSE_PACK_MAP,
  PROSE_PRESETS,
  PROSE_RULE_PACKS,
  ProseCategory,
  ProsePackDefinition,
  ProsePackId,
  ProseRuleExample,
  ProseSeverity
} from './prose-rules.data';

export type { ProseCategory, ProsePackDefinition, ProsePackId, ProseRuleExample, ProseSeverity };
export { PROSE_PRESETS, PROSE_RULE_PACKS };

export interface ProseIssue {
  id: string;
  ruleKey: string;
  source: 'local' | 'ai';
  category: ProseCategory;
  severity: ProseSeverity;
  packId: ProsePackId;
  packLabel: string;
  original: string;
  suggestion: string;
  explanation: string;
  canAutoApply: boolean;
  advisoryOnly?: boolean;
  refId?: string;
  example?: ProseRuleExample;
}

export interface IgnoredRuleItem {
  key: string;
  category: string;
  label: string;
}

export interface ProseAnalysisSummary {
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  readingGrade: number;
  readingLevelLabel: string;
  toneProfile: string;
  passiveCount: number;
  fillerCount: number;
  longSentenceCount: number;
  grammarScore: number;
  clarityScore: number;
  toneScore: number;
  overallScore: number;
  enabledPackCount: number;
  totalPackCount: number;
  readability: ReadabilityMetrics;
  issues: ProseIssue[];
}

const IGNORED_RULES_KEY = 'eloqui_prose_ignored_rules_v1';
const CUSTOM_DICT_KEY = 'eloqui_prose_custom_dict_v1';
const INLINE_UNDERLINES_KEY = 'eloqui_prose_underlines_v1';
const DISABLED_PACKS_KEY = 'eloqui_prose_disabled_packs_v1';

const FILLER_WORDS_RE = /\b(very|really|just|basically|literally|actually|somewhat|perhaps|maybe|seemingly|rather|quite)\b/gi;
const PASSIVE_RE = /\b(was|were|is|are|been|be|being)\s+([a-z]+ed|broken|chosen|driven|eaten|forgotten|given|hidden|known|made|seen|spoken|taken|written|found|held|kept|left|lost|sent|built|felt|caught|taught|thought)\b/gi;
const FORMAL_TERMS_RE = /\b(therefore|however|moreover|furthermore|consequently|subsequently|demonstrate|significant|nevertheless|utilize)\b/gi;
const CONVERSATIONAL_RE = /\b(don't|can't|won't|didn't|I'm|you're|it's|we're|they're|yeah|okay|hey|gonna|wanna)\b/gi;
const EXPRESSIVE_RE = /\b(whispered|glowed|trembled|shadow|radiance|silence|echoed|heartbeat|shattered|crimson|silver|velvet|breath)\b/gi;
const EPRIME_RE = /\b(is|are|was|were|am|be|been|being)\b/gi;
const CONTRACTION_FORMAL_RE = /\b(don't|can't|won't|didn't|doesn't|isn't|wasn't|weren't|hasn't|haven't|hadn't|couldn't|shouldn't|wouldn't|aren't|it's|we're|they're|you're|I'm)\b/gi;

// Carefully bounded comma splice heuristic: skips quoted speech & conjunctions
const COMMA_SPLICE_RE = /\b([A-Za-z]{2,}\s+[A-Za-z]{2,}),\s+(I|we|he|she|they|it|you)\s+(am|is|are|was|were|have|has|had|went|said|knew|thought|saw|came|got|made|felt|left|did|don't|can't|won't|will|would|could|should)\b/gi;

function matchCase(original: string, replacement: string, preserveCase = true): string {
  if (!replacement) return '';
  if (!preserveCase) return replacement;
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase() && replacement[0] === replacement[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function buildQuoteRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const quoteRe = /"[^"\n]{1,400}"|“[^”\n]{1,400}”/g;
  let m: RegExpExecArray | null;
  while ((m = quoteRe.exec(text)) !== null) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

function isInsideRanges(index: number, ranges: Array<[number, number]>): boolean {
  for (let i = 0; i < ranges.length; i++) {
    if (index >= ranges[i][0] && index <= ranges[i][1]) return true;
  }
  return false;
}

@Injectable({
  providedIn: 'root'
})
export class ProseAnalyzerService {
  private readonly readabilityService = inject(ReadabilityService);

  readonly ignoredRuleKeys = signal<Set<string>>(this.loadIgnoredRules());
  readonly customDictionary = signal<string[]>(this.loadCustomDictionary());
  readonly inlineUnderlinesEnabled = signal<boolean>(this.loadInlineUnderlinesEnabled());
  readonly disabledPackIds = signal<Set<ProsePackId>>(this.loadDisabledPacks());

  readonly rulePacks = PROSE_RULE_PACKS;
  readonly presets = PROSE_PRESETS;

  readonly packRuleCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    for (const p of PROSE_RULE_PACKS) counts[p.id] = 0;
    for (const r of OFFLINE_PROSE_RULES) {
      counts[r.packId] = (counts[r.packId] || 0) + 1;
    }
    // Dynamic procedural rules
    counts['agreement_modals'] = (counts['agreement_modals'] || 0) + 1; // repeated word
    counts['punctuation_apostrophes'] = (counts['punctuation_apostrophes'] || 0) + 1; // spacing before punct
    counts['casing_proper'] = (counts['casing_proper'] || 0) + 1; // standalone lowercase i
    counts['comma_splices'] = 1;
    counts['passive_long'] = 2;
    counts['formal_encyclopedia'] = (counts['formal_encyclopedia'] || 0) + 1; // contractions
    counts['creative_eprime'] = 1;
    return counts;
  });

  readonly enabledPackIds = computed<Set<ProsePackId>>(() => {
    const disabled = this.disabledPackIds();
    const enabled = new Set<ProsePackId>();
    for (const p of PROSE_RULE_PACKS) {
      if (!disabled.has(p.id)) enabled.add(p.id);
    }
    return enabled;
  });

  readonly enabledPackCount = computed<number>(() => this.enabledPackIds().size);

  readonly ignoredRulesList = computed<IgnoredRuleItem[]>(() => {
    const keys = Array.from(this.ignoredRuleKeys());
    return keys
      .map(key => ({
        key,
        category: this.extractRuleCategory(key),
        label: this.formatRuleLabel(key)
      }))
      .sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label));
  });

  private readonly customDictionarySet = computed(() => new Set(this.customDictionary()));

  private loadDisabledPacks(): Set<ProsePackId> {
    const validIds = new Set(PROSE_RULE_PACKS.map(p => p.id));
    if (typeof localStorage === 'undefined') return new Set(DEFAULT_DISABLED_PACKS);
    try {
      const raw = localStorage.getItem(DISABLED_PACKS_KEY);
      if (raw === null) return new Set(DEFAULT_DISABLED_PACKS);
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return new Set(DEFAULT_DISABLED_PACKS);
      return new Set(parsed.filter((x): x is ProsePackId => typeof x === 'string' && validIds.has(x as ProsePackId)));
    } catch {
      return new Set(DEFAULT_DISABLED_PACKS);
    }
  }

  private persistDisabledPacks(set: Set<ProsePackId>) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(DISABLED_PACKS_KEY, JSON.stringify(Array.from(set)));
    } catch {}
  }

  private loadIgnoredRules(): Set<string> {
    if (typeof localStorage === 'undefined') return new Set();
    try {
      const raw = localStorage.getItem(IGNORED_RULES_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private persistIgnoredRules(set: Set<string>) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(IGNORED_RULES_KEY, JSON.stringify(Array.from(set).slice(-500)));
    } catch {}
  }

  private loadCustomDictionary(): string[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CUSTOM_DICT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const cleaned = parsed
        .filter((x): x is string => typeof x === 'string')
        .map(x => this.normalizeWord(x))
        .filter(Boolean);
      return Array.from(new Set(cleaned)).sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
  }

  private persistCustomDictionary(words: string[]) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify(words.slice(0, 1000)));
    } catch {}
  }

  private loadInlineUnderlinesEnabled(): boolean {
    if (typeof localStorage === 'undefined') return true;
    try {
      const raw = localStorage.getItem(INLINE_UNDERLINES_KEY);
      return raw === null ? true : raw !== 'false';
    } catch {
      return true;
    }
  }

  private persistInlineUnderlinesEnabled(enabled: boolean) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(INLINE_UNDERLINES_KEY, String(enabled));
    } catch {}
  }

  isPackEnabled(packId: ProsePackId): boolean {
    return !this.disabledPackIds().has(packId);
  }

  togglePack(packId: ProsePackId) {
    this.disabledPackIds.update(prev => {
      const next = new Set(prev);
      if (next.has(packId)) next.delete(packId);
      else next.add(packId);
      this.persistDisabledPacks(next);
      return next;
    });
  }

  setPackEnabled(packId: ProsePackId, enabled: boolean) {
    this.disabledPackIds.update(prev => {
      const next = new Set(prev);
      if (enabled) next.delete(packId);
      else next.add(packId);
      this.persistDisabledPacks(next);
      return next;
    });
  }

  applyPreset(presetId: 'defaults' | 'balanced' | 'exam' | 'all') {
    const preset = PROSE_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    const next = new Set<ProsePackId>(preset.disabled);
    this.disabledPackIds.set(next);
    this.persistDisabledPacks(next);
  }

  private normalizeWord(raw: string): string {
    return String(raw || '')
      .trim()
      .replace(/^[^A-Za-z0-9'’-]+|[^A-Za-z0-9'’-]+$/g, '')
      .toLowerCase()
      .slice(0, 48);
  }

  private extractRuleCategory(ruleKey: string): string {
    const parts = ruleKey.split(':');
    if (parts[0] === 'ai' && parts[1]) return parts[1];
    return parts[0] || 'rule';
  }

  formatRuleLabel(ruleKey: string): string {
    const parts = ruleKey.split(':');
    if (parts[0] === 'ai') return parts.slice(2).join(':') || 'AI suggestion';
    if (parts[1] === 'repeat' && parts[2]) return `Repeated word "${parts[2]}"`;
    if (parts[1] === 'space-before' && parts[2]) return `Space before "${parts[2]}"`;
    if (parts[1] === 'lowercase-i') return 'Lowercase pronoun "i"';
    if (parts[1] === 'comma-splice') return `Comma splice "${parts.slice(2).join(':')}"`;
    if (parts[1] === 'passive' && parts[2]) return `Passive "${parts.slice(2).join(':')}"`;
    if (parts[1] === 'long-sentence' && parts[2]) return `Long sentence "${parts.slice(2).join(':')}…"`;
    if (parts[1] === 'eprime' && parts[2]) return `E-Prime "${parts[2]}"`;
    return parts.slice(1).join(':') || ruleKey;
  }

  getPackLabel(packId: ProsePackId | string): string {
    return PROSE_PACK_MAP.get(packId as ProsePackId)?.shortLabel || 'Prose';
  }

  isSingleWordIssue(original: string): boolean {
    const clean = this.normalizeWord(original);
    return Boolean(clean && !/\s/.test(clean) && /^[A-Za-z0-9'’-]{2,48}$/.test(clean));
  }

  ignoreRule(ruleKey: string) {
    if (!ruleKey) return;
    this.ignoredRuleKeys.update(prev => {
      const next = new Set(prev);
      next.add(ruleKey);
      this.persistIgnoredRules(next);
      return next;
    });
  }

  unignoreRule(ruleKey: string) {
    if (!ruleKey) return;
    this.ignoredRuleKeys.update(prev => {
      if (!prev.has(ruleKey)) return prev;
      const next = new Set(prev);
      next.delete(ruleKey);
      this.persistIgnoredRules(next);
      return next;
    });
  }

  clearIgnoredRules() {
    const empty = new Set<string>();
    this.ignoredRuleKeys.set(empty);
    this.persistIgnoredRules(empty);
  }

  addDictionaryWord(raw: string): boolean {
    const normalized = this.normalizeWord(raw);
    if (!normalized) return false;
    if (this.customDictionarySet().has(normalized)) return false;
    this.customDictionary.update(prev => {
      const next = [...prev, normalized].sort((a, b) => a.localeCompare(b));
      this.persistCustomDictionary(next);
      return next;
    });
    return true;
  }

  removeDictionaryWord(word: string) {
    const normalized = this.normalizeWord(word);
    if (!normalized) return;
    this.customDictionary.update(prev => {
      const next = prev.filter(w => w !== normalized);
      this.persistCustomDictionary(next);
      return next;
    });
  }

  clearDictionary() {
    this.customDictionary.set([]);
    this.persistCustomDictionary([]);
  }

  isWordInDictionary(word: string): boolean {
    const normalized = this.normalizeWord(word);
    return normalized ? this.customDictionarySet().has(normalized) : false;
  }

  toggleInlineUnderlines() {
    this.setInlineUnderlinesEnabled(!this.inlineUnderlinesEnabled());
  }

  setInlineUnderlinesEnabled(enabled: boolean) {
    this.inlineUnderlinesEnabled.set(enabled);
    this.persistInlineUnderlinesEnabled(enabled);
  }

  analyze(plainText: string): ProseAnalysisSummary {
    const text = String(plainText || '').replace(/\r\n/g, '\n').trim();
    const readability = this.readabilityService.analyzeText(text);
    const enabled = this.enabledPackIds();

    if (!text) {
      return {
        wordCount: 0,
        sentenceCount: 0,
        avgSentenceLength: 0,
        readingGrade: 0,
        readingLevelLabel: '—',
        toneProfile: 'Neutral',
        passiveCount: 0,
        fillerCount: 0,
        longSentenceCount: 0,
        grammarScore: 100,
        clarityScore: 100,
        toneScore: 100,
        overallScore: 100,
        enabledPackCount: enabled.size,
        totalPackCount: PROSE_RULE_PACKS.length,
        readability,
        issues: []
      };
    }

    const wordCount = readability.wordCount;
    const sentenceCount = Math.max(1, readability.sentenceCount);
    const avgSentenceLength = readability.avgWordsPerSentence;
    const readingGrade = readability.fleschKincaidGradeLevel;
    const readingLevelLabel =
      readingGrade <= 6 ? 'Easy' :
      readingGrade <= 9 ? 'Clear' :
      readingGrade <= 12 ? 'Standard' :
      readingGrade <= 15 ? 'Complex' : 'Academic';

    const sentences = text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 0);
    const formalHits = (text.match(FORMAL_TERMS_RE) || []).length;
    const convoHits = (text.match(CONVERSATIONAL_RE) || []).length;
    const expressiveHits = (text.match(EXPRESSIVE_RE) || []).length;
    const fillerCount = (text.match(FILLER_WORDS_RE) || []).length;

    let toneProfile = 'Balanced';
    if (expressiveHits >= 2 && expressiveHits >= formalHits) toneProfile = 'Expressive';
    else if (formalHits >= 2 && formalHits > convoHits) toneProfile = 'Formal';
    else if (convoHits >= 2 && convoHits >= formalHits) toneProfile = 'Conversational';
    else if (avgSentenceLength <= 12 && fillerCount <= 1) toneProfile = 'Direct';

    const ignored = this.ignoredRuleKeys();
    const dict = this.customDictionarySet();
    const quoteRanges = buildQuoteRanges(text);
    const seen = new Set<string>();
    const issues: ProseIssue[] = [];

    const pushIssue = (issue: Omit<ProseIssue, 'id' | 'packLabel'>) => {
      if (ignored.has(issue.ruleKey)) return;
      if (this.isSingleWordIssue(issue.original) && dict.has(this.normalizeWord(issue.original))) {
        return;
      }
      const dedupeKey = `${issue.original.toLowerCase()}→${issue.suggestion.toLowerCase()}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      issues.push({
        ...issue,
        packLabel: this.getPackLabel(issue.packId),
        id: `local-${issues.length}-${issue.ruleKey.slice(0, 18)}`
      });
    };

    // 1. Curated precision-verified Tier 1 offline rules
    for (const rule of OFFLINE_PROSE_RULES) {
      if (!enabled.has(rule.packId)) continue;
      rule.pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      let hits = 0;
      while ((match = rule.pattern.exec(text)) !== null && hits < 3) {
        if (rule.skipInQuotes && isInsideRanges(match.index, quoteRanges)) continue;
        hits++;
        const rawMatch = match[0];
        const cleanOrig = rawMatch.trimEnd();
        // Expand capture group replacements ($1, $2, ...)
        let resolved = rule.suggestion;
        if (resolved && /\$\d/.test(resolved)) {
          resolved = resolved.replace(/\$(\d)/g, (_, idx) => match![Number(idx)] ?? '');
        }
        const sugg = resolved ? matchCase(cleanOrig, resolved, rule.preserveCase !== false) : '';
        if (sugg === cleanOrig) continue;
        const ruleKey = `${rule.packId}:${rule.id}:${cleanOrig.toLowerCase()}`;
        pushIssue({
          ruleKey,
          source: 'local',
          category: rule.category,
          severity: rule.severity,
          packId: rule.packId,
          original: rule.suggestion ? cleanOrig : rawMatch,
          suggestion: sugg,
          explanation: rule.explanation,
          canAutoApply: !rule.advisoryOnly || Boolean(rule.suggestion !== cleanOrig),
          advisoryOnly: Boolean(rule.advisoryOnly),
          refId: rule.refId,
          example: rule.example
        });
        if (rule.pattern.lastIndex === match.index) rule.pattern.lastIndex++;
      }
    }

    // 2. Repeated adjacent words ("the the")
    if (enabled.has('agreement_modals')) {
      const repeatRe = /\b([A-Za-z]{2,})\s+\1\b/gi;
      let rm: RegExpExecArray | null;
      let repeatHits = 0;
      while ((rm = repeatRe.exec(text)) !== null && repeatHits < 5) {
        // Allow intentional literary repeats like "had had"
        if (rm[1].toLowerCase() === 'had' || rm[1].toLowerCase() === 'that') continue;
        repeatHits++;
        pushIssue({
          ruleKey: `grammar:repeat:${rm[1].toLowerCase()}`,
          source: 'local',
          category: 'grammar',
          severity: 'critical',
          packId: 'agreement_modals',
          original: rm[0],
          suggestion: rm[1],
          explanation: 'Repeated adjacent word.',
          canAutoApply: true
        });
      }
    }

    // 3. Punctuation spacing
    if (enabled.has('punctuation_apostrophes')) {
      const spaceBeforePunct = /\b([A-Za-z]+)\s+([,.;!?])/g;
      let pm: RegExpExecArray | null;
      let punctHits = 0;
      while ((pm = spaceBeforePunct.exec(text)) !== null && punctHits < 4) {
        punctHits++;
        pushIssue({
          ruleKey: `punctuation:space-before:${pm[2]}`,
          source: 'local',
          category: 'punctuation',
          severity: 'critical',
          packId: 'punctuation_apostrophes',
          original: pm[0],
          suggestion: `${pm[1]}${pm[2]}`,
          explanation: 'Remove extra space before punctuation.',
          canAutoApply: true
        });
      }
    }

    // 4. Standalone lowercase "i"
    if (enabled.has('casing_proper')) {
      const lowerIRe = /(^|[\s(["])i(?=['\s.,!?;:)\]]|$)/g;
      let im: RegExpExecArray | null;
      if ((im = lowerIRe.exec(text)) !== null) {
        const sample = text.slice(Math.max(0, im.index - 8), Math.min(text.length, im.index + 10)).trim();
        pushIssue({
          ruleKey: 'grammar:lowercase-i',
          source: 'local',
          category: 'casing',
          severity: 'critical',
          packId: 'casing_proper',
          original: `${im[1]}i`,
          suggestion: `${im[1]}I`,
          explanation: `Capitalize the pronoun "I" (near "${sample}").`,
          canAutoApply: true
        });
      }
    }

    // 5. Dialogue-safe Comma Splice heuristic (advisory only)
    if (enabled.has('comma_splices')) {
      COMMA_SPLICE_RE.lastIndex = 0;
      let cm: RegExpExecArray | null;
      let spliceHits = 0;
      while ((cm = COMMA_SPLICE_RE.exec(text)) !== null && spliceHits < 4) {
        if (isInsideRanges(cm.index, quoteRanges)) continue;
        spliceHits++;
        pushIssue({
          ruleKey: `punctuation:comma-splice:${cm[0].toLowerCase().slice(0, 24)}`,
          source: 'local',
          category: 'punctuation',
          severity: 'suggestion',
          packId: 'comma_splices',
          original: cm[0],
          suggestion: 'Use a period, semicolon, or conjunction',
          explanation: 'Possible comma splice joining two independent clauses.',
          canAutoApply: false,
          advisoryOnly: true,
          example: {
            wrong: 'I finished early, I went home.',
            right: 'I finished early, so I went home. (or: I finished early; I went home.)'
          }
        });
      }
    }

    // 6. Passive voice & Long sentences
    const passiveMatches = text.match(PASSIVE_RE) || [];
    const passiveCount = passiveMatches.length;
    let longSentenceCount = 0;
    if (enabled.has('passive_long')) {
      for (const p of passiveMatches.slice(0, 4)) {
        pushIssue({
          ruleKey: `clarity:passive:${p.toLowerCase()}`,
          source: 'local',
          category: 'clarity',
          severity: 'suggestion',
          packId: 'passive_long',
          original: p,
          suggestion: p,
          explanation: 'Passive voice — consider an active verb for stronger pacing.',
          canAutoApply: false,
          advisoryOnly: true
        });
      }
    }
    for (const s of sentences) {
      const wc = (s.match(/[A-Za-z0-9'’-]+/g) || []).length;
      if (wc > 32) {
        longSentenceCount++;
        if (enabled.has('passive_long') && longSentenceCount <= 3) {
          const preview = s.slice(0, 64).trim() + (s.length > 64 ? '…' : '');
          pushIssue({
            ruleKey: `clarity:long-sentence:${preview.slice(0, 24).toLowerCase()}`,
            source: 'local',
            category: 'clarity',
            severity: 'suggestion',
            packId: 'passive_long',
            original: preview,
            suggestion: 'Split into two tighter sentences',
            explanation: `Long sentence (${wc} words) may slow reading rhythm.`,
            canAutoApply: false,
            advisoryOnly: true
          });
        }
      }
    }

    // 7. Formal / Encyclopedia mode (default OFF): flag contractions
    if (enabled.has('formal_encyclopedia')) {
      CONTRACTION_FORMAL_RE.lastIndex = 0;
      let fm: RegExpExecArray | null;
      let fHits = 0;
      while ((fm = CONTRACTION_FORMAL_RE.exec(text)) !== null && fHits < 4) {
        fHits++;
        pushIssue({
          ruleKey: `formal:contraction:${fm[0].toLowerCase()}`,
          source: 'local',
          category: 'tone',
          severity: 'suggestion',
          packId: 'formal_encyclopedia',
          original: fm[0],
          suggestion: 'Expand contraction in formal prose',
          explanation: 'Formal / encyclopedia style avoids contractions.',
          canAutoApply: false,
          advisoryOnly: true
        });
      }
    }

    // 8. Creative Craft: E-Prime (default OFF)
    if (enabled.has('creative_eprime')) {
      EPRIME_RE.lastIndex = 0;
      let em: RegExpExecArray | null;
      let eHits = 0;
      while ((em = EPRIME_RE.exec(text)) !== null && eHits < 5) {
        if (isInsideRanges(em.index, quoteRanges)) continue;
        eHits++;
        pushIssue({
          ruleKey: `style:eprime:${em[0].toLowerCase()}`,
          source: 'local',
          category: 'style',
          severity: 'suggestion',
          packId: 'creative_eprime',
          original: em[0],
          suggestion: 'Try a vivid action or sensory verb',
          explanation: 'E-Prime craft prompt: swap "to be" for an active verb.',
          canAutoApply: false,
          advisoryOnly: true,
          refId: 'creative-writing-545',
          example: {
            wrong: 'The hallway was dark.',
            right: 'Shadows swallowed the hallway.'
          }
        });
      }
    }

    // Rank critical fixes before advisory suggestions so high-value edits never hide under the cap
    issues.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      if (a.canAutoApply !== b.canAutoApply) return a.canAutoApply ? -1 : 1;
      return 0;
    });

    const criticalCount = issues.filter(i => i.severity === 'critical').length;
    const clarityIssues = issues.filter(i => i.category === 'clarity' || i.category === 'redundancy').length;
    const toneIssues = issues.filter(i => i.category === 'tone' || i.category === 'style').length;

    const perHundred = 100 / Math.max(wordCount, 20);
    const grammarScore = Math.max(40, Math.min(100, Math.round(100 - criticalCount * Math.min(12, perHundred * 7))));
    const clarityScore = Math.max(45, Math.min(100, Math.round(100 - (clarityIssues * 5) - (longSentenceCount * 4) - (passiveCount * 2))));
    const toneScore = Math.max(55, Math.min(100, Math.round(100 - (toneIssues * 4) - Math.max(0, fillerCount - 2) * 2)));
    const overallScore = Math.round(grammarScore * 0.45 + clarityScore * 0.35 + toneScore * 0.2);

    return {
      wordCount,
      sentenceCount,
      avgSentenceLength,
      readingGrade,
      readingLevelLabel,
      toneProfile,
      passiveCount,
      fillerCount,
      longSentenceCount,
      grammarScore,
      clarityScore,
      toneScore,
      overallScore,
      enabledPackCount: enabled.size,
      totalPackCount: PROSE_RULE_PACKS.length,
      readability,
      issues: issues.slice(0, 80)
    };
  }
}
