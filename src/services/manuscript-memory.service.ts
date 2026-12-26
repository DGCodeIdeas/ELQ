import { Injectable, computed, signal } from '@angular/core';
import type { ManuscriptMemory, MemoryCharacter, MemoryLoreEntry } from './storage.service';

export function createEmptyManuscriptMemory(): ManuscriptMemory {
  return {
    enabled: true,
    toneAndVoice: '',
    styleRules: '',
    continuityNotes: '',
    characters: [],
    worldAndLore: [],
    updatedAt: Date.now()
  };
}

export function normalizeManuscriptMemory(raw?: Partial<ManuscriptMemory> | null): ManuscriptMemory {
  const base = createEmptyManuscriptMemory();
  if (!raw || typeof raw !== 'object') return base;

  const characters: MemoryCharacter[] = Array.isArray(raw.characters)
    ? raw.characters
        .filter(c => c && typeof c === 'object' && String(c.name || '').trim())
        .map((c, idx) => ({
          id: String(c.id || `char_${Date.now()}_${idx}`),
          name: String(c.name || '').trim().slice(0, 80),
          role: String(c.role || '').trim().slice(0, 80),
          traits: String(c.traits || '').trim().slice(0, 320)
        }))
    : [];

  const worldAndLore: MemoryLoreEntry[] = Array.isArray(raw.worldAndLore)
    ? raw.worldAndLore
        .filter(w => w && typeof w === 'object' && String(w.term || '').trim())
        .map((w, idx) => ({
          id: String(w.id || `lore_${Date.now()}_${idx}`),
          term: String(w.term || '').trim().slice(0, 80),
          details: String(w.details || '').trim().slice(0, 320)
        }))
    : [];

  return {
    enabled: raw.enabled !== false,
    toneAndVoice: String(raw.toneAndVoice || '').trim().slice(0, 600),
    styleRules: String(raw.styleRules || '').trim().slice(0, 800),
    continuityNotes: String(raw.continuityNotes || '').trim().slice(0, 1000),
    characters,
    worldAndLore,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  };
}

@Injectable({
  providedIn: 'root'
})
export class ManuscriptMemoryService {
  readonly activeDocId = signal<string | null>(null);
  readonly memory = signal<ManuscriptMemory>(createEmptyManuscriptMemory());

  private persistCallback: ((docId: string, next: ManuscriptMemory) => void) | null = null;

  readonly hasContent = computed(() => {
    const m = this.memory();
    return Boolean(
      m.toneAndVoice.trim() ||
      m.styleRules.trim() ||
      m.continuityNotes.trim() ||
      m.characters.length > 0 ||
      m.worldAndLore.length > 0
    );
  });

  readonly isActiveForPrompt = computed(() => this.memory().enabled && this.hasContent());

  readonly entryCount = computed(() => {
    const m = this.memory();
    let count = m.characters.length + m.worldAndLore.length;
    if (m.toneAndVoice.trim()) count++;
    if (m.styleRules.trim()) count++;
    if (m.continuityNotes.trim()) count++;
    return count;
  });

  readonly promptCharacterCount = computed(() => this.formatForPrompt().length);

  registerPersistHandler(fn: (docId: string, next: ManuscriptMemory) => void) {
    this.persistCallback = fn;
  }

  setSnapshot(docId: string | null, raw?: Partial<ManuscriptMemory> | null) {
    this.activeDocId.set(docId);
    this.memory.set(normalizeManuscriptMemory(raw));
  }

  updateMemory(patch: Partial<ManuscriptMemory>) {
    const next = normalizeManuscriptMemory({
      ...this.memory(),
      ...patch,
      updatedAt: Date.now()
    });
    this.memory.set(next);
    const docId = this.activeDocId();
    if (docId && this.persistCallback) {
      this.persistCallback(docId, next);
    }
  }

  toggleEnabled(enabled?: boolean) {
    const nextEnabled = typeof enabled === 'boolean' ? enabled : !this.memory().enabled;
    this.updateMemory({ enabled: nextEnabled });
  }

  upsertCharacter(input: { id?: string; name: string; role: string; traits: string }) {
    const name = input.name.trim();
    if (!name) return;
    const current = this.memory().characters;
    const id = input.id || `char_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existingIdx = current.findIndex(c => c.id === id);
    const entry: MemoryCharacter = {
      id,
      name: name.slice(0, 80),
      role: input.role.trim().slice(0, 80),
      traits: input.traits.trim().slice(0, 320)
    };
    const nextChars = existingIdx >= 0
      ? current.map((c, idx) => (idx === existingIdx ? entry : c))
      : [...current, entry];
    this.updateMemory({ characters: nextChars });
  }

  removeCharacter(id: string) {
    this.updateMemory({
      characters: this.memory().characters.filter(c => c.id !== id)
    });
  }

  upsertLore(input: { id?: string; term: string; details: string }) {
    const term = input.term.trim();
    if (!term) return;
    const current = this.memory().worldAndLore;
    const id = input.id || `lore_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existingIdx = current.findIndex(w => w.id === id);
    const entry: MemoryLoreEntry = {
      id,
      term: term.slice(0, 80),
      details: input.details.trim().slice(0, 320)
    };
    const nextLore = existingIdx >= 0
      ? current.map((w, idx) => (idx === existingIdx ? entry : w))
      : [...current, entry];
    this.updateMemory({ worldAndLore: nextLore });
  }

  removeLore(id: string) {
    this.updateMemory({
      worldAndLore: this.memory().worldAndLore.filter(w => w.id !== id)
    });
  }

  mergeExtracted(extracted: {
    toneAndVoice?: string;
    styleRules?: string;
    continuityNotes?: string;
    characters?: Array<{ name: string; role?: string; traits?: string }>;
    worldAndLore?: Array<{ term: string; details?: string }>;
  }): { addedCharacters: number; addedLore: number } {
    const curr = this.memory();
    const existingCharNames = new Set(curr.characters.map(c => c.name.trim().toLowerCase()));
    const existingLoreTerms = new Set(curr.worldAndLore.map(w => w.term.trim().toLowerCase()));

    const newChars: MemoryCharacter[] = [];
    for (const c of extracted.characters || []) {
      const name = String(c?.name || '').trim();
      if (!name || existingCharNames.has(name.toLowerCase())) continue;
      existingCharNames.add(name.toLowerCase());
      newChars.push({
        id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.slice(0, 80),
        role: String(c?.role || '').trim().slice(0, 80),
        traits: String(c?.traits || '').trim().slice(0, 320)
      });
    }

    const newLore: MemoryLoreEntry[] = [];
    for (const w of extracted.worldAndLore || []) {
      const term = String(w?.term || '').trim();
      if (!term || existingLoreTerms.has(term.toLowerCase())) continue;
      existingLoreTerms.add(term.toLowerCase());
      newLore.push({
        id: `lore_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        term: term.slice(0, 80),
        details: String(w?.details || '').trim().slice(0, 320)
      });
    }

    this.updateMemory({
      enabled: true,
      toneAndVoice: curr.toneAndVoice || String(extracted.toneAndVoice || '').trim(),
      styleRules: curr.styleRules || String(extracted.styleRules || '').trim(),
      continuityNotes: curr.continuityNotes
        ? (extracted.continuityNotes && !curr.continuityNotes.includes(extracted.continuityNotes.trim())
            ? `${curr.continuityNotes}\n${extracted.continuityNotes.trim()}`.slice(0, 1000)
            : curr.continuityNotes)
        : String(extracted.continuityNotes || '').trim(),
      characters: [...curr.characters, ...newChars],
      worldAndLore: [...curr.worldAndLore, ...newLore]
    });

    return { addedCharacters: newChars.length, addedLore: newLore.length };
  }

  clearAll() {
    this.updateMemory(createEmptyManuscriptMemory());
  }

  formatForPrompt(maxChars = 1600): string {
    const m = this.memory();
    if (!m.enabled) return '';

    const sections: string[] = [];
    if (m.toneAndVoice.trim()) {
      sections.push(`Tone & Voice: ${m.toneAndVoice.trim()}`);
    }
    if (m.styleRules.trim()) {
      sections.push(`Style Rules: ${m.styleRules.trim()}`);
    }
    if (m.characters.length > 0) {
      const charLines = m.characters
        .slice(0, 12)
        .map(c => `- ${c.name}${c.role ? ` (${c.role})` : ''}${c.traits ? `: ${c.traits}` : ''}`)
        .join('\n');
      sections.push(`Characters:\n${charLines}`);
    }
    if (m.worldAndLore.length > 0) {
      const loreLines = m.worldAndLore
        .slice(0, 12)
        .map(w => `- ${w.term}${w.details ? `: ${w.details}` : ''}`)
        .join('\n');
      sections.push(`World & Lore:\n${loreLines}`);
    }
    if (m.continuityNotes.trim()) {
      sections.push(`Continuity Notes: ${m.continuityNotes.trim()}`);
    }

    if (sections.length === 0) return '';
    const joined = `[MANUSCRIPT MEMORY — Follow for continuity, character voice, and style]\n${sections.join('\n')}`;
    return joined.length > maxChars ? `${joined.slice(0, maxChars - 1)}…` : joined;
  }
}
