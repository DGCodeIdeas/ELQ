import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { handleFirestoreError, OperationType, resolveFirebaseContext } from '../firebase';
import { AuthService } from './auth.service';
import { StorageProviderService } from './storage-provider.service';

export interface TypingShortcut {
  id: string;
  trigger: string;
  expansion: string;
  description?: string;
  category: string;
  enabled: boolean;
  useCount: number;
  clientLastModified: number;
}

export interface CustomPrompt {
  id: string;
  title: string;
  instruction: string;
  category: string;
  outputMode: 'multi' | 'single';
  clientLastModified: number;
}

export interface ExpandedTemplateResult {
  text: string;
  cursorOffset: number;
}

export type ShortcutsSyncState = 'local' | 'syncing' | 'synced' | 'error';

const SHORTCUTS_STORAGE_KEY = 'eloqui_typing_shortcuts_v1';
const SHORTCUTS_INIT_KEY = 'eloqui_typing_shortcuts_init_v1';
const PROMPTS_STORAGE_KEY = 'eloqui_custom_prompts_v1';
const PROMPTS_INIT_KEY = 'eloqui_custom_prompts_init_v1';
const TRIGGER_RE = /^[^\s]{1,64}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const STARTER_SHORTCUTS: Omit<TypingShortcut, 'clientLastModified'>[] = [
  {
    id: 'starter-sig',
    trigger: ';sig',
    expansion: 'Warm regards,\n{{cursor}}',
    description: 'Quick closing sign-off with cursor positioned on the name line.',
    category: 'Correspondence',
    enabled: true,
    useCount: 0
  },
  {
    id: 'starter-date',
    trigger: ';date',
    expansion: '{{date}}',
    description: 'Inserts today’s formatted date.',
    category: 'Time & Meta',
    enabled: true,
    useCount: 0
  },
  {
    id: 'starter-scene',
    trigger: ';scene',
    expansion: '\n\n* * *\n\n**{{chapter}}** — {{date}}\n\n{{cursor}}',
    description: 'Drops a clean scene break with chapter header.',
    category: 'Fiction',
    enabled: true,
    useCount: 0
  }
];

const STARTER_PROMPTS: Omit<CustomPrompt, 'clientLastModified'>[] = [
  {
    id: 'starter-tighten-dialogue',
    title: 'Sharpen Dialogue',
    instruction: 'Tighten the dialogue and beats so every line sounds natural, distinct, and driven by subtext. Preserve character voice and intent.',
    category: 'Fiction',
    outputMode: 'multi'
  },
  {
    id: 'starter-sensory-depth',
    title: 'Add Sensory Detail',
    instruction: 'Weave subtle, grounded sensory imagery (sound, texture, light) into the passage without overwriting or slowing the pacing.',
    category: 'Style',
    outputMode: 'multi'
  }
];

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return SAFE_ID_RE.test(cleaned) ? cleaned : crypto.randomUUID();
}

function clampTrigger(raw: string): string | null {
  const trimmed = String(raw || '').trim().slice(0, 64);
  return TRIGGER_RE.test(trimmed) ? trimmed : null;
}

@Injectable({
  providedIn: 'root'
})
export class ShortcutsService {
  private authService = inject(AuthService);
  private storageProvider = inject(StorageProviderService);

  readonly shortcuts = signal<TypingShortcut[]>([]);
  readonly customPrompts = signal<CustomPrompt[]>([]);
  readonly syncState = signal<ShortcutsSyncState>('local');
  readonly syncMessage = signal<string>('');
  readonly lastSyncedAt = signal<Date | null>(null);

  readonly shortcutCategories = computed(() => {
    const cats = new Set<string>(['General']);
    for (const s of this.shortcuts()) {
      if (s.category?.trim()) cats.add(s.category.trim());
    }
    return Array.from(cats).sort((a, b) => a.localeCompare(b));
  });

  readonly promptCategories = computed(() => {
    const cats = new Set<string>(['General']);
    for (const p of this.customPrompts()) {
      if (p.category?.trim()) cats.add(p.category.trim());
    }
    return Array.from(cats).sort((a, b) => a.localeCompare(b));
  });

  readonly canSyncCloud = computed(() => {
    const user = this.authService.firebaseUser();
    return Boolean(
      this.authService.authReady() &&
      this.authService.isCloudAuthenticated() &&
      this.storageProvider.isFirebaseProvider() &&
      user?.emailVerified
    );
  });

  readonly syncStatusLabel = computed(() => {
    if (!this.authService.isCloudAuthenticated() || !this.storageProvider.isFirebaseProvider()) {
      return 'Local device only · Sign in to sync';
    }
    const user = this.authService.firebaseUser();
    if (user && !user.emailVerified) {
      return 'Local device only · Verify email to sync';
    }
    const state = this.syncState();
    if (state === 'syncing') return 'Syncing to Firestore…';
    if (state === 'error') return this.syncMessage() || 'Cloud sync paused · Saved locally';
    return 'Synced to Firestore';
  });

  private activeSyncedUid: string | null = null;
  private knownRemoteShortcutIds = new Set<string>();
  private knownRemotePromptIds = new Set<string>();
  private shortcutSignatures = new Map<string, string>();
  private promptSignatures = new Map<string, string>();
  private pendingShortcutTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pendingPromptTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor() {
    this.loadLocal();

    effect(() => {
      const ready = this.authService.authReady();
      const user = this.authService.firebaseUser();
      const useFirebase = this.storageProvider.isFirebaseProvider();

      if (!ready) return;

      if (!user || !useFirebase || !user.emailVerified) {
        this.activeSyncedUid = null;
        this.knownRemoteShortcutIds.clear();
        this.knownRemotePromptIds.clear();
        this.shortcutSignatures.clear();
        this.promptSignatures.clear();
        this.syncState.set('local');
        this.syncMessage.set('');
        return;
      }

      if (this.activeSyncedUid !== user.uid) {
        this.activeSyncedUid = user.uid;
        void this.pullAndMergeFromCloud(user.uid);
      }
    });
  }

  private loadLocal() {
    if (typeof localStorage === 'undefined') {
      this.shortcuts.set(STARTER_SHORTCUTS.map(s => ({ ...s, clientLastModified: Date.now() })));
      this.customPrompts.set(STARTER_PROMPTS.map(p => ({ ...p, clientLastModified: Date.now() })));
      return;
    }

    try {
      const rawShortcuts = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      const isInitShortcuts = localStorage.getItem(SHORTCUTS_INIT_KEY) === '1';
      if (rawShortcuts) {
        const parsed = JSON.parse(rawShortcuts);
        if (Array.isArray(parsed)) {
          this.shortcuts.set(parsed.map(item => this.normalizeShortcut(item)).filter((x): x is TypingShortcut => !!x));
        }
      } else if (!isInitShortcuts) {
        const seeded = STARTER_SHORTCUTS.map(s => ({ ...s, clientLastModified: Date.now() }));
        this.shortcuts.set(seeded);
        localStorage.setItem(SHORTCUTS_INIT_KEY, '1');
        this.persistShortcutsLocal(seeded);
      }
    } catch {
      this.shortcuts.set([]);
    }

    try {
      const rawPrompts = localStorage.getItem(PROMPTS_STORAGE_KEY);
      const isInitPrompts = localStorage.getItem(PROMPTS_INIT_KEY) === '1';
      if (rawPrompts) {
        const parsed = JSON.parse(rawPrompts);
        if (Array.isArray(parsed)) {
          this.customPrompts.set(parsed.map(item => this.normalizePrompt(item)).filter((x): x is CustomPrompt => !!x));
        }
      } else if (!isInitPrompts) {
        const seeded = STARTER_PROMPTS.map(p => ({ ...p, clientLastModified: Date.now() }));
        this.customPrompts.set(seeded);
        localStorage.setItem(PROMPTS_INIT_KEY, '1');
        this.persistPromptsLocal(seeded);
      }
    } catch {
      this.customPrompts.set([]);
    }
  }

  private persistShortcutsLocal(items: TypingShortcut[]) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(SHORTCUTS_INIT_KEY, '1');
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(items));
    } catch {}
  }

  private persistPromptsLocal(items: CustomPrompt[]) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PROMPTS_INIT_KEY, '1');
      localStorage.setItem(PROMPTS_STORAGE_KEY, JSON.stringify(items));
    } catch {}
  }

  private normalizeShortcut(raw: any): TypingShortcut | null {
    if (!raw || typeof raw !== 'object') return null;
    const trigger = clampTrigger(raw.trigger);
    const expansion = String(raw.expansion ?? '').slice(0, 20000);
    if (!trigger || !expansion) return null;
    const description = raw.description !== undefined ? String(raw.description).trim().slice(0, 240) : undefined;
    const category = String(raw.category || 'General').trim().slice(0, 64) || 'General';
    return {
      id: sanitizeId(raw.id || crypto.randomUUID()),
      trigger,
      expansion,
      ...(description ? { description } : {}),
      category,
      enabled: raw.enabled !== false,
      useCount: Math.max(0, Math.min(10000000, Math.floor(Number(raw.useCount) || 0))),
      clientLastModified: Math.max(0, Number(raw.clientLastModified) || Date.now())
    };
  }

  private normalizePrompt(raw: any): CustomPrompt | null {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title || '').trim().slice(0, 80);
    const instruction = String(raw.instruction || '').trim().slice(0, 4000);
    if (!title || !instruction) return null;
    const category = String(raw.category || 'General').trim().slice(0, 64) || 'General';
    const outputMode: 'multi' | 'single' = raw.outputMode === 'single' ? 'single' : 'multi';
    return {
      id: sanitizeId(raw.id || crypto.randomUUID()),
      title,
      instruction,
      category,
      outputMode,
      clientLastModified: Math.max(0, Number(raw.clientLastModified) || Date.now())
    };
  }

  private shortcutSig(item: TypingShortcut): string {
    return `${item.trigger}|${item.expansion}|${item.description || ''}|${item.category}|${item.enabled}|${item.useCount}`;
  }

  private promptSig(item: CustomPrompt): string {
    return `${item.title}|${item.instruction}|${item.category}|${item.outputMode}`;
  }

  private async getFirebase() {
    const cfg = this.storageProvider.config();
    return resolveFirebaseContext(cfg.provider === 'custom_firebase', cfg.customFirebaseConfig);
  }

  async pullAndMergeFromCloud(uid?: string): Promise<void> {
    const rawUid = uid || this.authService.firebaseUser()?.uid;
    if (!rawUid || !SAFE_ID_RE.test(rawUid) || !this.canSyncCloud()) return;
    const targetUid = rawUid;

    this.syncState.set('syncing');
    this.syncMessage.set('');

    try {
      const { db, auth } = await this.getFirebase();
      const shortcutsPath = `users/${targetUid}/shortcuts`;
      const promptsPath = `users/${targetUid}/prompts`;

      let shortcutSnap;
      try {
        shortcutSnap = await getDocs(
          query(
            collection(db, 'users', targetUid, 'shortcuts'),
            where('ownerId', '==', targetUid),
            limit(500)
          )
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, shortcutsPath, auth);
      }

      let promptSnap;
      try {
        promptSnap = await getDocs(
          query(
            collection(db, 'users', targetUid, 'prompts'),
            where('ownerId', '==', targetUid),
            limit(500)
          )
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, promptsPath, auth);
      }

      const mergedShortcuts = new Map<string, TypingShortcut>();
      for (const local of this.shortcuts()) mergedShortcuts.set(local.id, local);

      this.knownRemoteShortcutIds.clear();
      this.shortcutSignatures.clear();
      const toPushShortcuts: TypingShortcut[] = [];

      for (const docSnap of shortcutSnap.docs) {
        const remote = this.normalizeShortcut({ ...docSnap.data(), id: docSnap.id });
        if (!remote) continue;
        this.knownRemoteShortcutIds.add(remote.id);
        this.shortcutSignatures.set(remote.id, this.shortcutSig(remote));
        const local = mergedShortcuts.get(remote.id);
        if (!local || remote.clientLastModified >= local.clientLastModified) {
          mergedShortcuts.set(remote.id, remote);
        } else {
          toPushShortcuts.push(local);
        }
      }

      for (const local of this.shortcuts()) {
        if (!this.knownRemoteShortcutIds.has(local.id)) {
          toPushShortcuts.push(local);
        }
      }

      const nextShortcuts = Array.from(mergedShortcuts.values()).sort((a, b) => a.trigger.localeCompare(b.trigger));
      this.shortcuts.set(nextShortcuts);
      this.persistShortcutsLocal(nextShortcuts);

      const mergedPrompts = new Map<string, CustomPrompt>();
      for (const local of this.customPrompts()) mergedPrompts.set(local.id, local);

      this.knownRemotePromptIds.clear();
      this.promptSignatures.clear();
      const toPushPrompts: CustomPrompt[] = [];

      for (const docSnap of promptSnap.docs) {
        const remote = this.normalizePrompt({ ...docSnap.data(), id: docSnap.id });
        if (!remote) continue;
        this.knownRemotePromptIds.add(remote.id);
        this.promptSignatures.set(remote.id, this.promptSig(remote));
        const local = mergedPrompts.get(remote.id);
        if (!local || remote.clientLastModified >= local.clientLastModified) {
          mergedPrompts.set(remote.id, remote);
        } else {
          toPushPrompts.push(local);
        }
      }

      for (const local of this.customPrompts()) {
        if (!this.knownRemotePromptIds.has(local.id)) {
          toPushPrompts.push(local);
        }
      }

      const nextPrompts = Array.from(mergedPrompts.values()).sort((a, b) => a.title.localeCompare(b.title));
      this.customPrompts.set(nextPrompts);
      this.persistPromptsLocal(nextPrompts);

      // Push any newer local items cleanly in small batches
      for (const s of toPushShortcuts.slice(0, 25)) {
        this.schedulePushShortcut(s, 300);
      }
      for (const p of toPushPrompts.slice(0, 25)) {
        this.schedulePushPrompt(p, 300);
      }

      this.syncState.set('synced');
      this.lastSyncedAt.set(new Date());
    } catch (err: any) {
      this.syncState.set('error');
      this.syncMessage.set(err?.message || 'Unable to sync shortcuts right now.');
    }
  }

  private schedulePushShortcut(item: TypingShortcut, delayMs = 900) {
    if (!this.canSyncCloud()) return;
    const prev = this.pendingShortcutTimers.get(item.id);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.pendingShortcutTimers.delete(item.id);
      void this.pushShortcut(item);
    }, delayMs);
    this.pendingShortcutTimers.set(item.id, timer);
  }

  private schedulePushPrompt(item: CustomPrompt, delayMs = 900) {
    if (!this.canSyncCloud()) return;
    const prev = this.pendingPromptTimers.get(item.id);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.pendingPromptTimers.delete(item.id);
      void this.pushPrompt(item);
    }, delayMs);
    this.pendingPromptTimers.set(item.id, timer);
  }

  private async pushShortcut(item: TypingShortcut): Promise<void> {
    const user = this.authService.firebaseUser();
    if (!user || !this.canSyncCloud()) return;

    const sig = this.shortcutSig(item);
    if (this.shortcutSignatures.get(item.id) === sig) return;

    const path = `users/${user.uid}/shortcuts/${item.id}`;
    this.syncState.set('syncing');

    let authRef;
    try {
      const { db, auth } = await this.getFirebase();
      authRef = auth;
      const ref = doc(db, path);
      const baseFields: Record<string, any> = {
        id: item.id,
        ownerId: user.uid,
        trigger: item.trigger,
        expansion: item.expansion,
        category: item.category,
        enabled: item.enabled,
        useCount: item.useCount,
        clientLastModified: item.clientLastModified,
        updatedAt: serverTimestamp()
      };
      if (item.description) baseFields['description'] = item.description;

      if (this.knownRemoteShortcutIds.has(item.id)) {
        try {
          const updateFields: Record<string, any> = {
            ...baseFields,
            description: item.description ? item.description : deleteField()
          };
          await updateDoc(ref, updateFields);
        } catch (err: any) {
          if (err?.code === 'not-found') {
            await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
          } else {
            throw err;
          }
        }
      } else {
        await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
      }

      this.knownRemoteShortcutIds.add(item.id);
      this.shortcutSignatures.set(item.id, sig);
      this.syncState.set('synced');
      this.lastSyncedAt.set(new Date());
    } catch (err: any) {
      this.syncState.set('error');
      this.syncMessage.set('Saved locally; cloud sync failed.');
      try {
        handleFirestoreError(err, this.knownRemoteShortcutIds.has(item.id) ? OperationType.UPDATE : OperationType.CREATE, path, authRef);
      } catch {}
    }
  }

  private async pushPrompt(item: CustomPrompt): Promise<void> {
    const user = this.authService.firebaseUser();
    if (!user || !this.canSyncCloud()) return;

    const sig = this.promptSig(item);
    if (this.promptSignatures.get(item.id) === sig) return;

    const path = `users/${user.uid}/prompts/${item.id}`;
    this.syncState.set('syncing');

    let authRef;
    try {
      const { db, auth } = await this.getFirebase();
      authRef = auth;
      const ref = doc(db, path);
      const baseFields = {
        id: item.id,
        ownerId: user.uid,
        title: item.title,
        instruction: item.instruction,
        category: item.category,
        outputMode: item.outputMode,
        clientLastModified: item.clientLastModified,
        updatedAt: serverTimestamp()
      };

      if (this.knownRemotePromptIds.has(item.id)) {
        try {
          await updateDoc(ref, baseFields);
        } catch (err: any) {
          if (err?.code === 'not-found') {
            await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
          } else {
            throw err;
          }
        }
      } else {
        await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
      }

      this.knownRemotePromptIds.add(item.id);
      this.promptSignatures.set(item.id, sig);
      this.syncState.set('synced');
      this.lastSyncedAt.set(new Date());
    } catch (err: any) {
      this.syncState.set('error');
      this.syncMessage.set('Saved locally; cloud sync failed.');
      try {
        handleFirestoreError(err, this.knownRemotePromptIds.has(item.id) ? OperationType.UPDATE : OperationType.CREATE, path, authRef);
      } catch {}
    }
  }

  // --- CRUD: Typing Shortcuts ---

  saveShortcut(input: Partial<TypingShortcut> & { trigger: string; expansion: string }): { ok: boolean; error?: string; item?: TypingShortcut } {
    const trigger = clampTrigger(input.trigger);
    if (!trigger) {
      return { ok: false, error: 'Trigger must be 1–64 characters with no spaces (e.g. ;sig or /addr).' };
    }
    const expansion = String(input.expansion || '').slice(0, 20000);
    if (!expansion.trim()) {
      return { ok: false, error: 'Expansion text cannot be empty.' };
    }

    const id = input.id ? sanitizeId(input.id) : sanitizeId(`sc-${crypto.randomUUID()}`);
    const existingDup = this.shortcuts().find(s => s.trigger === trigger && s.id !== id);
    if (existingDup) {
      return { ok: false, error: `A shortcut with trigger "${trigger}" already exists.` };
    }

    const prev = this.shortcuts().find(s => s.id === id);
    const description = input.description !== undefined ? input.description.trim().slice(0, 240) : prev?.description;
    const item: TypingShortcut = {
      id,
      trigger,
      expansion,
      ...(description ? { description } : {}),
      category: String(input.category || prev?.category || 'General').trim().slice(0, 64) || 'General',
      enabled: input.enabled ?? prev?.enabled ?? true,
      useCount: Math.max(0, Math.min(10000000, Math.floor(Number(input.useCount ?? prev?.useCount ?? 0) || 0))),
      clientLastModified: Date.now()
    };

    const next = [...this.shortcuts().filter(s => s.id !== id), item].sort((a, b) => a.trigger.localeCompare(b.trigger));
    this.shortcuts.set(next);
    this.persistShortcutsLocal(next);
    this.schedulePushShortcut(item, 500);
    return { ok: true, item };
  }

  toggleShortcutEnabled(id: string) {
    const target = this.shortcuts().find(s => s.id === id);
    if (!target) return;
    const updated: TypingShortcut = {
      ...target,
      enabled: !target.enabled,
      clientLastModified: Date.now()
    };
    const next = this.shortcuts().map(s => (s.id === id ? updated : s));
    this.shortcuts.set(next);
    this.persistShortcutsLocal(next);
    this.schedulePushShortcut(updated, 600);
  }

  duplicateShortcut(id: string): TypingShortcut | null {
    const target = this.shortcuts().find(s => s.id === id);
    if (!target) return null;
    let suffix = 2;
    let nextTrigger = `${target.trigger}${suffix}`.slice(0, 64);
    while (this.shortcuts().some(s => s.trigger === nextTrigger)) {
      suffix++;
      nextTrigger = `${target.trigger.slice(0, 60)}${suffix}`;
    }
    const res = this.saveShortcut({
      trigger: nextTrigger,
      expansion: target.expansion,
      description: target.description,
      category: target.category,
      enabled: target.enabled,
      useCount: 0
    });
    return res.item || null;
  }

  async deleteShortcut(id: string): Promise<void> {
    const pending = this.pendingShortcutTimers.get(id);
    if (pending) {
      clearTimeout(pending);
      this.pendingShortcutTimers.delete(id);
    }

    const next = this.shortcuts().filter(s => s.id !== id);
    this.shortcuts.set(next);
    this.persistShortcutsLocal(next);

    const user = this.authService.firebaseUser();
    if (!user || !this.canSyncCloud() || !this.knownRemoteShortcutIds.has(id)) return;

    const path = `users/${user.uid}/shortcuts/${id}`;
    let authRef;
    try {
      const { db, auth } = await this.getFirebase();
      authRef = auth;
      await deleteDoc(doc(db, path));
      this.knownRemoteShortcutIds.delete(id);
      this.shortcutSignatures.delete(id);
      this.syncState.set('synced');
      this.lastSyncedAt.set(new Date());
    } catch (err) {
      this.syncState.set('error');
      this.syncMessage.set('Removed locally; could not delete from cloud.');
      try {
        handleFirestoreError(err, OperationType.DELETE, path, authRef);
      } catch {}
    }
  }

  recordShortcutUsage(id: string) {
    const target = this.shortcuts().find(s => s.id === id);
    if (!target) return;
    const updated: TypingShortcut = {
      ...target,
      useCount: Math.min(10000000, target.useCount + 1),
      clientLastModified: Date.now()
    };
    const next = this.shortcuts().map(s => (s.id === id ? updated : s));
    this.shortcuts.set(next);
    this.persistShortcutsLocal(next);
    // Debounce usage count cloud updates generously to protect Firestore write quota
    this.schedulePushShortcut(updated, 4500);
  }

  // --- CRUD: Custom AI Prompts ---

  savePrompt(input: Partial<CustomPrompt> & { title: string; instruction: string }): { ok: boolean; error?: string; item?: CustomPrompt } {
    const title = String(input.title || '').trim().slice(0, 80);
    if (!title) return { ok: false, error: 'Prompt title is required.' };
    const instruction = String(input.instruction || '').trim().slice(0, 4000);
    if (!instruction) return { ok: false, error: 'Prompt instruction cannot be empty.' };

    const id = input.id ? sanitizeId(input.id) : sanitizeId(`pr-${crypto.randomUUID()}`);
    const prev = this.customPrompts().find(p => p.id === id);
    const item: CustomPrompt = {
      id,
      title,
      instruction,
      category: String(input.category || prev?.category || 'General').trim().slice(0, 64) || 'General',
      outputMode: input.outputMode === 'single' ? 'single' : 'multi',
      clientLastModified: Date.now()
    };

    const next = [...this.customPrompts().filter(p => p.id !== id), item].sort((a, b) => a.title.localeCompare(b.title));
    this.customPrompts.set(next);
    this.persistPromptsLocal(next);
    this.schedulePushPrompt(item, 500);
    return { ok: true, item };
  }

  async deletePrompt(id: string): Promise<void> {
    const pending = this.pendingPromptTimers.get(id);
    if (pending) {
      clearTimeout(pending);
      this.pendingPromptTimers.delete(id);
    }

    const next = this.customPrompts().filter(p => p.id !== id);
    this.customPrompts.set(next);
    this.persistPromptsLocal(next);

    const user = this.authService.firebaseUser();
    if (!user || !this.canSyncCloud() || !this.knownRemotePromptIds.has(id)) return;

    const path = `users/${user.uid}/prompts/${id}`;
    let authRef;
    try {
      const { db, auth } = await this.getFirebase();
      authRef = auth;
      await deleteDoc(doc(db, path));
      this.knownRemotePromptIds.delete(id);
      this.promptSignatures.delete(id);
      this.syncState.set('synced');
      this.lastSyncedAt.set(new Date());
    } catch (err) {
      this.syncState.set('error');
      this.syncMessage.set('Removed locally; could not delete from cloud.');
      try {
        handleFirestoreError(err, OperationType.DELETE, path, authRef);
      } catch {}
    }
  }

  // --- Inline Text Expander Matcher & Template Engine ---

  matchTriggerBeforeCursor(textBeforeCursor: string): TypingShortcut | null {
    if (!textBeforeCursor) return null;
    const enabled = this.shortcuts().filter(s => s.enabled);
    if (enabled.length === 0) return null;

    // Extract the final contiguous non-whitespace token before cursor
    const match = textBeforeCursor.match(/([^\s]+)$/);
    if (!match) return null;
    const token = match[1];

    // Guard against matching inside URLs or email addresses
    if (token.includes('://') || /^https?:\/\//i.test(token)) return null;
    const beforeToken = textBeforeCursor.slice(0, textBeforeCursor.length - token.length);
    const charBefore = beforeToken.slice(-1);
    if (charBefore && !/[\s([{"'“‘>—–-]/.test(charBefore)) return null;

    return enabled.find(s => s.trigger === token) || null;
  }

  expandTemplate(expansion: string, chapterTitle?: string): ExpandedTemplateResult {
    const now = new Date();
    const dateStr = now.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const safeChapter = (chapterTitle || 'Untitled Chapter').trim();

    const replaced = expansion
      .replace(/\{\{date\}\}/gi, dateStr)
      .replace(/\{\{time\}\}/gi, timeStr)
      .replace(/\{\{chapter\}\}/gi, safeChapter);

    const cursorMarker = '{{cursor}}';
    const markerIdx = replaced.toLowerCase().indexOf(cursorMarker);
    if (markerIdx >= 0) {
      const text = replaced.slice(0, markerIdx) + replaced.slice(markerIdx + cursorMarker.length);
      return { text, cursorOffset: markerIdx };
    }
    return { text: replaced, cursorOffset: replaced.length };
  }

  // --- Import / Export ---

  exportBundleJson(): string {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        shortcuts: this.shortcuts(),
        prompts: this.customPrompts()
      },
      null,
      2
    );
  }

  importBundleJson(rawJson: string): { ok: boolean; importedShortcuts: number; importedPrompts: number; error?: string } {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, importedShortcuts: 0, importedPrompts: 0, error: 'Invalid JSON format.' };
      }

      let importedShortcuts = 0;
      if (Array.isArray(parsed.shortcuts)) {
        const existingMap = new Map(this.shortcuts().map(s => [s.trigger, s]));
        for (const item of parsed.shortcuts) {
          const normalized = this.normalizeShortcut({ ...item, clientLastModified: Date.now() });
          if (!normalized) continue;
          const prev = existingMap.get(normalized.trigger);
          const merged: TypingShortcut = {
            ...normalized,
            id: prev ? prev.id : normalized.id
          };
          existingMap.set(merged.trigger, merged);
          this.schedulePushShortcut(merged, 600);
          importedShortcuts++;
        }
        const nextShortcuts = Array.from(existingMap.values()).sort((a, b) => a.trigger.localeCompare(b.trigger));
        this.shortcuts.set(nextShortcuts);
        this.persistShortcutsLocal(nextShortcuts);
      }

      let importedPrompts = 0;
      if (Array.isArray(parsed.prompts)) {
        const existingMap = new Map(this.customPrompts().map(p => [p.id, p]));
        for (const item of parsed.prompts) {
          const normalized = this.normalizePrompt({ ...item, clientLastModified: Date.now() });
          if (!normalized) continue;
          existingMap.set(normalized.id, normalized);
          this.schedulePushPrompt(normalized, 600);
          importedPrompts++;
        }
        const nextPrompts = Array.from(existingMap.values()).sort((a, b) => a.title.localeCompare(b.title));
        this.customPrompts.set(nextPrompts);
        this.persistPromptsLocal(nextPrompts);
      }

      return { ok: true, importedShortcuts, importedPrompts };
    } catch {
      return { ok: false, importedShortcuts: 0, importedPrompts: 0, error: 'Could not parse JSON file.' };
    }
  }
}
