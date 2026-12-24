import { Injectable, computed, signal } from '@angular/core';
import { PREPOSITION_REFERENCE_CARDS, PrepositionRefEntry, ProsePackId } from './prose-rules.data';

export interface ProseReferenceEntry {
  id: string;
  cat: string;
  subGroup?: string;
  headword?: string;
  slug: string;
  packId: ProsePackId | string;
  title: string;
  quick: string;
  pattern?: string;
  wrong?: string;
  right?: string;
  altEx?: string;
  note?: string;
}

export interface ProsePatternRule {
  p: string; // pattern label
  h: string; // meaning heading
  d: string; // explanation
  ex: string[]; // example sentences
}

export interface ProseGuideDetail {
  m?: string; // memory trick (common mistakes)
  f?: Array<{ q: string; a: string }>; // concise FAQs (common mistakes)
  r?: ProsePatternRule[]; // pattern-by-meaning rules (preposition guides)
  e?: string[]; // quick-answer example sentences (preposition guides)
}

export interface ProseRuleHint {
  title: string;
  rule: string;
}

interface CompiledIndexPayload {
  version: number;
  count: number;
  entries: ProseReferenceEntry[];
}

export const REFERENCE_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Prepositions', label: 'Prepositions' },
  { id: 'Grammar', label: 'Grammar' },
  { id: 'Typos', label: 'Typos' },
  { id: 'Confused words', label: 'Confused' },
  { id: 'Redundancy', label: 'Redundancy' },
  { id: 'Plain english', label: 'Plain English' },
  { id: 'Style', label: 'Style' },
  { id: 'Punctuation', label: 'Punctuation' },
  { id: 'Compounding', label: 'Compounding' },
  { id: 'Casing', label: 'Casing' },
  { id: 'Collocations', label: 'Collocations' },
  { id: 'Typography', label: 'Typography' },
  { id: 'Nonstandard phrases', label: 'Nonstandard' },
  { id: 'Semantics', label: 'Semantics' },
  { id: 'Creative writing', label: 'E-Prime' }
];

export const PREP_SUBGROUPS: Array<{ id: 'all' | 'Verbs' | 'Adjectives' | 'Nouns & Phrases'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Verbs', label: 'Verbs' },
  { id: 'Adjectives', label: 'Adjectives' },
  { id: 'Nouns & Phrases', label: 'Nouns' }
];

@Injectable({
  providedIn: 'root'
})
export class ProseReferenceService {
  private readonly curatedPrepEntries: ProseReferenceEntry[] = PREPOSITION_REFERENCE_CARDS.map((p: PrepositionRefEntry) => ({
    id: p.id,
    cat: p.cat,
    subGroup: p.subGroup,
    slug: 'prepositions',
    packId: p.packId,
    title: p.title,
    quick: p.quick,
    wrong: p.wrong,
    right: p.right,
    note: p.note
  }));

  readonly entries = signal<ProseReferenceEntry[]>(this.curatedPrepEntries);
  readonly indexLoaded = signal<boolean>(false);
  readonly isLoadingIndex = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly shardLoadingSlug = signal<string | null>(null);
  readonly totalIndexedCount = signal<number>(this.curatedPrepEntries.length);

  readonly prepSubGroupCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = { all: 0, Verbs: 0, Adjectives: 0, 'Nouns & Phrases': 0 };
    for (const e of this.entries()) {
      if (e.cat !== 'Prepositions') continue;
      counts['all']++;
      if (e.subGroup && counts[e.subGroup] !== undefined) counts[e.subGroup]++;
    }
    return counts;
  });

  private indexPromise: Promise<ProseReferenceEntry[]> | null = null;
  private readonly shardCache = new Map<string, Record<string, ProseGuideDetail>>();
  private readonly shardPromises = new Map<string, Promise<Record<string, ProseGuideDetail>>>();
  private readonly entryById = new Map<string, ProseReferenceEntry>(
    this.curatedPrepEntries.map(e => [e.id, e])
  );
  // Pre-indexed lowercase preposition headword -> entries for O(words) AI hint lookup
  private prepByHeadword = new Map<string, ProseReferenceEntry[]>();

  async ensureIndexLoaded(): Promise<ProseReferenceEntry[]> {
    if (this.indexLoaded()) return this.entries();
    if (this.indexPromise) return this.indexPromise;

    this.isLoadingIndex.set(true);
    this.loadError.set(null);
    this.indexPromise = Promise.allSettled([
      fetch('/data/prose-reference/index.json').then(async res => {
        if (!res.ok) throw new Error(`Mistakes index HTTP ${res.status}`);
        return (await res.json()) as CompiledIndexPayload;
      }),
      fetch('/data/prose-reference/prepositions-index.json').then(async res => {
        if (!res.ok) throw new Error(`Prepositions index HTTP ${res.status}`);
        return (await res.json()) as CompiledIndexPayload;
      })
    ])
      .then(([mistakesRes, prepRes]) => {
        const mistakes = mistakesRes.status === 'fulfilled' && Array.isArray(mistakesRes.value?.entries)
          ? mistakesRes.value.entries
          : [];
        const preps = prepRes.status === 'fulfilled' && Array.isArray(prepRes.value?.entries)
          ? prepRes.value.entries
          : [];

        if (mistakesRes.status === 'rejected' && prepRes.status === 'rejected') {
          throw new Error('Unable to load the offline reference guides right now.');
        }

        // Unified ordering: curated contrast cards -> 2,161 EPUB prepositions -> 2,407 common mistakes
        const combined = [...this.curatedPrepEntries, ...preps, ...mistakes];
        this.entryById.clear();
        const hwMap = new Map<string, ProseReferenceEntry[]>();

        for (const e of combined) {
          this.entryById.set(e.id, e);
          if (e.cat === 'Prepositions' && e.headword && e.headword.length >= 3) {
            const key = e.headword.toLowerCase();
            const bucket = hwMap.get(key);
            if (bucket) bucket.push(e);
            else hwMap.set(key, [e]);
          }
        }

        this.prepByHeadword = hwMap;
        this.entries.set(combined);
        this.totalIndexedCount.set(combined.length);
        this.indexLoaded.set(true);
        return combined;
      })
      .catch(err => {
        this.loadError.set(err?.message || 'Unable to load the offline reference guide right now.');
        this.indexPromise = null;
        return this.entries();
      })
      .finally(() => {
        this.isLoadingIndex.set(false);
      });

    return this.indexPromise;
  }

  getEntryById(id: string | undefined): ProseReferenceEntry | undefined {
    if (!id) return undefined;
    return this.entryById.get(id);
  }

  async loadGuideDetail(entry: ProseReferenceEntry): Promise<ProseGuideDetail | null> {
    if (!entry || entry.slug === 'prepositions') {
      return entry?.note ? { m: entry.note, f: [] } : null;
    }
    const cached = this.shardCache.get(entry.slug);
    if (cached) return cached[entry.id] || null;

    let promise = this.shardPromises.get(entry.slug);
    if (!promise) {
      this.shardLoadingSlug.set(entry.slug);
      promise = fetch(`/data/prose-reference/shards/${encodeURIComponent(entry.slug)}.json`)
        .then(async res => {
          if (!res.ok) throw new Error(`Shard HTTP ${res.status}`);
          const map = (await res.json()) as Record<string, ProseGuideDetail>;
          this.shardCache.set(entry.slug, map);
          return map;
        })
        .catch(() => ({} as Record<string, ProseGuideDetail>))
        .finally(() => {
          if (this.shardLoadingSlug() === entry.slug) this.shardLoadingSlug.set(null);
          this.shardPromises.delete(entry.slug);
        });
      this.shardPromises.set(entry.slug, promise);
    }

    const map = await promise;
    return map[entry.id] || null;
  }

  search(query: string, category: string, limit = 60, subGroup = 'all'): ProseReferenceEntry[] {
    const list = this.entries();
    const catFilter = category && category !== 'all' ? category.toLowerCase() : '';
    const subFilter = catFilter === 'prepositions' && subGroup && subGroup !== 'all'
      ? subGroup.toLowerCase()
      : '';
    const q = String(query || '').trim().toLowerCase();

    const filtered: ProseReferenceEntry[] = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (catFilter && e.cat.toLowerCase() !== catFilter) continue;
      if (subFilter && (e.subGroup || '').toLowerCase() !== subFilter) continue;
      if (q) {
        const hay = `${e.headword || ''} ${e.title} ${e.pattern || ''} ${e.quick} ${e.wrong || ''} ${e.right || ''} ${e.subGroup || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(e);
      if (filtered.length >= limit) break;
    }
    return filtered;
  }

  /**
   * Returns up to `maxHints` compact rule hints matching draft tokens/phrases
   * across BOTH the 2,407 common-mistakes index and the 2,161 preposition guides,
   * strictly respecting the writer's currently enabled rule pack toggles.
   */
  findHintsForText(text: string, enabledPacks: Set<ProsePackId>, maxHints = 10): ProseRuleHint[] {
    if (!text || text.length < 10) return [];
    const lower = text.toLowerCase();
    const hints: ProseRuleHint[] = [];
    const seen = new Set<string>();

    // 1. O(tokens) preposition headword matching from the 2,161 EPUB guides
    if (this.prepByHeadword.size > 0) {
      const tokens = new Set(lower.match(/[a-z][a-z'-]{2,22}/g) || []);
      for (const tok of tokens) {
        if (hints.length >= Math.min(6, maxHints)) break;
        const matches = this.prepByHeadword.get(tok);
        if (!matches) continue;
        for (const e of matches) {
          if (hints.length >= Math.min(6, maxHints)) break;
          if (!enabledPacks.has(e.packId as ProsePackId)) continue;
          // Prioritize entries with nuanced multi-preposition or pattern notes
          const key = `${e.subGroup}:${e.headword}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const patNote = e.pattern ? `[${e.pattern}] ` : '';
          hints.push({
            title: `${e.headword} (${e.subGroup})`,
            rule: `${patNote}${e.quick}`.slice(0, 155)
          });
        }
      }
    }

    // 2. Phrase matching across common-mistakes index entries
    const list = this.entries();
    for (let i = 0; i < list.length && hints.length < maxHints; i++) {
      const e = list[i];
      if (e.cat === 'Prepositions') continue;
      if (!enabledPacks.has(e.packId as ProsePackId)) continue;
      const parenIdx = e.title.indexOf('(');
      const trigger = (parenIdx > 0 ? e.title.slice(0, parenIdx) : e.title).trim().toLowerCase();
      if (trigger.length < 4 || trigger.length > 36 || /[:/]|pronoun|noun|verb|adjective/.test(trigger)) continue;
      const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'i');
      if (!re.test(lower)) continue;
      if (seen.has(e.title)) continue;
      seen.add(e.title);
      hints.push({
        title: e.title,
        rule: e.quick.slice(0, 140)
      });
    }
    return hints;
  }
}
