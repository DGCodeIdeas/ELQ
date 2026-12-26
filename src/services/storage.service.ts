import { Injectable, inject } from '@angular/core';
import { CryptoService } from './crypto.service';
import { PrivacyService } from './privacy.service';
import { OfflineService } from './offline.service';
import { VaultContextService } from './vault-context.service';
import { stripLeadingDuplicateChapterTitle } from '../utils/chapter-title.util';
import type { ModelUsageSnapshot } from './usage-tracker.service';

export interface Block {
  id: string;
  type: 'paragraph' | 'h1' | 'h2' | 'bullet' | 'code' | 'quote' | 'divider';
  content: string;
}

export type ChapterStatus = 'outline' | 'draft' | 'revised' | 'final';

export interface MarginComment {
  id: string;
  anchorText: string;
  note: string;
  resolved?: boolean;
  createdAt: number;
}

export interface BookFrontMatter {
  subtitle?: string;
  authorName?: string;
  dedication?: string;
  epigraph?: string;
  authorBio?: string;
}

export interface Chapter {
  id: string;
  title: string;
  content: string; // HTML or Markdown content for this specific chapter
  lastModified: number;
  status?: ChapterStatus;
  synopsis?: string;
  beats?: string[];
  wordTarget?: number;
  comments?: MarginComment[];
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  usage?: ModelUsageSnapshot;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  timestamp: number;
}

export interface WordCountHistoryPoint {
  timestamp: number;
  wordCount: number;
  chapterTitle?: string;
}

export interface WritingGoals {
  documentTarget: number; // e.g. 5000 words
  dailyTarget: number;    // e.g. 500 words
  wordsWrittenToday: number;
  lastActiveDate: string; // YYYY-MM-DD
  currentStreak: number;
}

export interface CensorshipConfig {
  redactionStyle: 'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill';
  customBlacklist: string[];
}

export interface MemoryCharacter {
  id: string;
  name: string;
  role: string;
  traits: string;
}

export interface MemoryLoreEntry {
  id: string;
  term: string;
  details: string;
}

export interface ManuscriptMemory {
  enabled: boolean;
  toneAndVoice: string;
  styleRules: string;
  continuityNotes: string;
  characters: MemoryCharacter[];
  worldAndLore: MemoryLoreEntry[];
  updatedAt?: number;
}

export interface Document {
  id: string;
  title: string;
  lastModified: number;
  chapters: Chapter[];
  chatSessions?: ChatSession[];
  wordCountHistory?: WordCountHistoryPoint[];
  goals?: WritingGoals;
  isUncensored?: boolean;
  censorshipConfig?: CensorshipConfig;
  documentType?: string;
  manuscriptMemory?: ManuscriptMemory;
  frontMatter?: BookFrontMatter;
}

interface StoredVaultRecord extends Document {
  storageKey: string;
  ownerNamespace: string;
}

@Injectable({
  providedIn: 'root'
})
export class StorageService {
  private crypto = inject(CryptoService);
  private privacy = inject(PrivacyService);
  private offlineService = inject(OfflineService);
  private vaultContext = inject(VaultContextService);

  private dbName = 'EloquiDB';
  private legacyStoreName = 'documents';
  private storeName = 'vault_documents';
  private version = 5;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private useMemoryFallback = false;
  private memoryFallbackDocs = new Map<string, StoredVaultRecord>();

  constructor() {
    void this.initDB();
  }

  private resolveNamespace(namespace?: string): string {
    return namespace
      ? this.vaultContext.normalizeNamespace(namespace)
      : this.vaultContext.activeNamespace();
  }

  private makeStorageKey(id: string, namespace?: string): string {
    return `${this.resolveNamespace(namespace)}::${id}`;
  }

  private stripStorageMeta(record: StoredVaultRecord | Document): Document {
    const copy: any = { ...record };
    delete copy.storageKey;
    delete copy.ownerNamespace;
    return copy as Document;
  }

  private initDB(): Promise<void> {
    if (this.db || this.useMemoryFallback) {
      return Promise.resolve();
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        this.activateMemoryFallback('IndexedDB unavailable');
        resolve();
        return;
      }

      try {
        const request = indexedDB.open(this.dbName, this.version);

        request.onerror = () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB open blocked');
          resolve();
        };

        request.onsuccess = () => {
          this.db = request.result;
          resolve();
        };

        request.onupgradeneeded = (event: any) => {
          const db: IDBDatabase = event.target.result;
          const tx: IDBTransaction | null = event.target.transaction;

          let vaultStore: IDBObjectStore;
          if (!db.objectStoreNames.contains(this.storeName)) {
            vaultStore = db.createObjectStore(this.storeName, { keyPath: 'storageKey' });
            vaultStore.createIndex('by_namespace', 'ownerNamespace', { unique: false });
          } else if (tx) {
            vaultStore = tx.objectStore(this.storeName);
            if (!vaultStore.indexNames.contains('by_namespace')) {
              vaultStore.createIndex('by_namespace', 'ownerNamespace', { unique: false });
            }
          } else {
            return;
          }

          // Migrate legacy single-store documents cleanly into the 'guest' namespace
          if (tx && db.objectStoreNames.contains(this.legacyStoreName)) {
            try {
              const legacyStore = tx.objectStore(this.legacyStoreName);
              const legacyReq = legacyStore.getAll();
              legacyReq.onsuccess = () => {
                const legacyDocs: Document[] = legacyReq.result || [];
                for (const doc of legacyDocs) {
                  if (!doc?.id) continue;
                  const record: StoredVaultRecord = {
                    ...doc,
                    ownerNamespace: 'guest',
                    storageKey: `guest::${doc.id}`
                  };
                  vaultStore.put(record);
                }
              };
            } catch (e) {
              console.warn('Legacy IndexedDB migration warning:', e);
            }
          }
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB restricted in browser context');
        resolve();
      }
    });

    return this.initPromise;
  }

  private activateMemoryFallback(reason: string) {
    if (!this.useMemoryFallback) {
      console.warn('StorageService falling back to in-memory vault:', reason);
    }
    this.useMemoryFallback = true;
    this.offlineService.reportStorageFallback(true);
  }

  isUntouchedStarterDoc(doc: Document): boolean {
    const firstCh = doc.chapters?.[0];
    return (
      doc.title === 'Untitled Book' &&
      (doc.chapters?.length || 0) <= 1 &&
      (!firstCh || firstCh.title === 'Chapter 1' || !firstCh.title) &&
      (!firstCh || (firstCh.content || '').includes('Start writing here...') || firstCh.content.trim() === '' || firstCh.content.trim() === '<p></p>')
    );
  }

  async saveDocument(doc: Document, targetNamespace?: string): Promise<void> {
    await this.initDB();
    const ns = this.resolveNamespace(targetNamespace);
    const storageKey = this.makeStorageKey(doc.id, ns);

    const encryptedChapters: Chapter[] = await Promise.all(
      (doc.chapters || []).map(async (ch) => ({
        ...ch,
        content: await this.crypto.encryptText(ch.content, ns)
      }))
    );

    const recordToSave: StoredVaultRecord = {
      id: doc.id,
      title: doc.title,
      lastModified: doc.lastModified,
      chapters: encryptedChapters,
      chatSessions: doc.chatSessions,
      wordCountHistory: doc.wordCountHistory || [],
      isUncensored: doc.isUncensored ?? false,
      censorshipConfig: doc.censorshipConfig || {
        redactionStyle: 'spoiler',
        customBlacklist: []
      },
      goals: doc.goals || {
        documentTarget: 3000,
        dailyTarget: 500,
        wordsWrittenToday: 0,
        lastActiveDate: new Date().toISOString().split('T')[0],
        currentStreak: 1
      },
      documentType: doc.documentType,
      storageKey,
      ownerNamespace: ns
    };

    if (this.useMemoryFallback || !this.db) {
      this.memoryFallbackDocs.set(storageKey, recordToSave);
      return;
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readwrite');
        const store = transaction.objectStore(this.storeName);

        const request = store.put(recordToSave);
        request.onerror = () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB write failed');
          this.memoryFallbackDocs.set(storageKey, recordToSave);
          resolve();
        };
        request.onsuccess = () => {
          if (ns === this.vaultContext.activeNamespace()) {
            this.privacy.logEvent({
              category: 'document',
              action: 'Document Saved',
              details: `Document "${doc.title}" saved in isolated vault. Encryption: ${this.crypto.isAtRestEncryptionEnabled() ? 'AES-GCM-256' : 'Plaintext'}`,
              userEmail: this.vaultContext.activeAccountLabel(),
              status: this.crypto.isAtRestEncryptionEnabled() ? 'encrypted' : 'processed'
            });
          }
          resolve();
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB write error');
        this.memoryFallbackDocs.set(storageKey, recordToSave);
        resolve();
      }
    });
  }

  private async hydrateDocument(rawRecord: StoredVaultRecord | Document | undefined, sourceNamespace?: string): Promise<Document | undefined> {
    if (!rawRecord) return undefined;
    const ns = this.resolveNamespace(sourceNamespace);

    const cloned = this.stripStorageMeta(rawRecord);
    cloned.chapters = cloned.chapters ? cloned.chapters.map(ch => ({ ...ch })) : [];

    if (cloned.chapters.length > 0) {
      cloned.chapters = await Promise.all(
        cloned.chapters.map(async (ch: Chapter) => {
          const decrypted = await this.crypto.decryptText(ch.content, ns);
          return {
            ...ch,
            content: stripLeadingDuplicateChapterTitle(decrypted, ch.title || '')
          };
        })
      );
    }

    if (cloned.chapters.length === 0) {
      cloned.chapters = [{
        id: crypto.randomUUID(),
        title: 'Chapter 1',
        content: '<p>Start writing here...</p>',
        lastModified: Date.now()
      }];
    }

    if (!cloned.wordCountHistory) {
      cloned.wordCountHistory = [];
    }

    if (!cloned.goals) {
      cloned.goals = {
        documentTarget: 3000,
        dailyTarget: 500,
        wordsWrittenToday: 0,
        lastActiveDate: new Date().toISOString().split('T')[0],
        currentStreak: 1
      };
    }

    return cloned;
  }

  async getDocument(id: string, targetNamespace?: string): Promise<Document | undefined> {
    await this.initDB();
    const ns = this.resolveNamespace(targetNamespace);
    const storageKey = this.makeStorageKey(id, ns);

    if (this.useMemoryFallback || !this.db) {
      return this.hydrateDocument(this.memoryFallbackDocs.get(storageKey), ns);
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readonly');
        const store = transaction.objectStore(this.storeName);
        const request = store.get(storageKey);
        request.onerror = async () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB read failed');
          resolve(await this.hydrateDocument(this.memoryFallbackDocs.get(storageKey), ns));
        };
        request.onsuccess = async () => {
          resolve(await this.hydrateDocument(request.result, ns));
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB read error');
        void this.hydrateDocument(this.memoryFallbackDocs.get(storageKey), ns).then(resolve);
      }
    });
  }

  async getAllDocuments(targetNamespace?: string): Promise<Document[]> {
    await this.initDB();
    const ns = this.resolveNamespace(targetNamespace);

    if (this.useMemoryFallback || !this.db) {
      return Array.from(this.memoryFallbackDocs.values())
        .filter(r => r.ownerNamespace === ns)
        .map(d => this.stripStorageMeta(d))
        .sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readonly');
        const store = transaction.objectStore(this.storeName);
        const index = store.index('by_namespace');
        const request = index.getAll(IDBKeyRange.only(ns));
        request.onerror = () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB list failed');
          resolve(
            Array.from(this.memoryFallbackDocs.values())
              .filter(r => r.ownerNamespace === ns)
              .map(d => this.stripStorageMeta(d))
          );
        };
        request.onsuccess = () => {
          const docs = (request.result || []).map((r: StoredVaultRecord) => this.stripStorageMeta(r));
          for (const doc of docs) {
            if (!doc.chapters || doc.chapters.length === 0) {
              doc.chapters = [{
                id: crypto.randomUUID(),
                title: 'Chapter 1',
                content: '<p>Start writing here...</p>',
                lastModified: Date.now()
              }];
            }
          }
          docs.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
          resolve(docs);
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB list error');
        resolve(
          Array.from(this.memoryFallbackDocs.values())
            .filter(r => r.ownerNamespace === ns)
            .map(d => this.stripStorageMeta(d))
        );
      }
    });
  }

  async getNonStarterDraftsForNamespace(namespace: string): Promise<Document[]> {
    const ns = this.resolveNamespace(namespace);
    const list = await this.getAllDocuments(ns);
    const nonStarter: Document[] = [];
    for (const item of list) {
      const full = await this.getDocument(item.id, ns);
      if (full && !this.isUntouchedStarterDoc(full)) {
        nonStarter.push(full);
      }
    }
    return nonStarter;
  }

  async migrateNamespaceDocuments(
    fromNamespace: string,
    toNamespace: string,
    mode: 'copy' | 'move'
  ): Promise<Document[]> {
    const fromNs = this.resolveNamespace(fromNamespace);
    const toNs = this.resolveNamespace(toNamespace);
    if (fromNs === toNs) return [];

    const drafts = await this.getNonStarterDraftsForNamespace(fromNs);
    const migrated: Document[] = [];

    for (const draft of drafts) {
      await this.saveDocument(draft, toNs);
      migrated.push(draft);
    }

    if (mode === 'move') {
      await this.clearNamespaceDocuments(fromNs);
    }

    return migrated;
  }

  async clearNamespaceDocuments(namespace: string): Promise<void> {
    const ns = this.resolveNamespace(namespace);
    const docs = await this.getAllDocuments(ns);
    for (const doc of docs) {
      await this.deleteDocument(doc.id, ns);
    }
  }

  async deleteDocument(id: string, targetNamespace?: string): Promise<void> {
    await this.initDB();
    const ns = this.resolveNamespace(targetNamespace);
    const storageKey = this.makeStorageKey(id, ns);

    if (this.useMemoryFallback || !this.db) {
      this.memoryFallbackDocs.delete(storageKey);
      return;
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readwrite');
        const store = transaction.objectStore(this.storeName);
        const request = store.delete(storageKey);
        request.onerror = () => {
          this.memoryFallbackDocs.delete(storageKey);
          resolve();
        };
        request.onsuccess = () => {
          if (ns === this.vaultContext.activeNamespace()) {
            this.privacy.logEvent({
              category: 'document',
              action: 'Document Purged',
              details: `Document ID: ${id} deleted from isolated vault`,
              userEmail: this.vaultContext.activeAccountLabel(),
              status: 'processed'
            });
          }
          resolve();
        };
      } catch {
        this.memoryFallbackDocs.delete(storageKey);
        resolve();
      }
    });
  }
}
