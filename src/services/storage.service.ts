import { Injectable, inject } from '@angular/core';
import { CryptoService } from './crypto.service';
import { PrivacyService } from './privacy.service';
import { OfflineService } from './offline.service';

export interface Block {
  id: string;
  type: 'paragraph' | 'h1' | 'h2' | 'bullet' | 'code' | 'quote' | 'divider';
  content: string;
}

export interface Chapter {
  id: string;
  title: string;
  content: string; // HTML or Markdown content for this specific chapter
  lastModified: number;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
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
}

@Injectable({
  providedIn: 'root'
})
export class StorageService {
  private crypto = inject(CryptoService);
  private privacy = inject(PrivacyService);
  private offlineService = inject(OfflineService);

  private dbName = 'EloquiDB';
  private storeName = 'documents';
  private version = 4;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private useMemoryFallback = false;
  private memoryFallbackDocs = new Map<string, Document>();

  constructor() {
    void this.initDB();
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
          const db = event.target.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: 'id' });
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

  async saveDocument(doc: Document): Promise<void> {
    await this.initDB();

    // Prepare encrypted chapters if encryption enabled
    const encryptedChapters: Chapter[] = await Promise.all(
      doc.chapters.map(async (ch) => ({
        ...ch,
        content: await this.crypto.encryptText(ch.content)
      }))
    );

    const docToSave: Document = {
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
      documentType: doc.documentType
    };

    if (this.useMemoryFallback || !this.db) {
      this.memoryFallbackDocs.set(docToSave.id, docToSave);
      return;
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readwrite');
        const store = transaction.objectStore(this.storeName);

        const request = store.put(docToSave);
        request.onerror = () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB write failed');
          this.memoryFallbackDocs.set(docToSave.id, docToSave);
          resolve();
        };
        request.onsuccess = () => {
          this.privacy.logEvent({
            category: 'document',
            action: 'Document Saved',
            details: `Document "${doc.title}" saved. Encryption: ${this.crypto.isAtRestEncryptionEnabled() ? 'AES-GCM-256' : 'Plaintext'}`,
            userEmail: 'current_user',
            status: this.crypto.isAtRestEncryptionEnabled() ? 'encrypted' : 'processed'
          });
          resolve();
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB write error');
        this.memoryFallbackDocs.set(docToSave.id, docToSave);
        resolve();
      }
    });
  }

  private async hydrateDocument(doc: Document | undefined): Promise<Document | undefined> {
    if (!doc) return undefined;

    const cloned: Document = {
      ...doc,
      chapters: doc.chapters ? doc.chapters.map(ch => ({ ...ch })) : []
    };

    if (cloned.chapters.length > 0) {
      cloned.chapters = await Promise.all(
        cloned.chapters.map(async (ch: Chapter) => ({
          ...ch,
          content: await this.crypto.decryptText(ch.content)
        }))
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

  async getDocument(id: string): Promise<Document | undefined> {
    await this.initDB();

    if (this.useMemoryFallback || !this.db) {
      return this.hydrateDocument(this.memoryFallbackDocs.get(id));
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readonly');
        const store = transaction.objectStore(this.storeName);
        const request = store.get(id);
        request.onerror = async () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB read failed');
          resolve(await this.hydrateDocument(this.memoryFallbackDocs.get(id)));
        };
        request.onsuccess = async () => {
          resolve(await this.hydrateDocument(request.result));
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB read error');
        void this.hydrateDocument(this.memoryFallbackDocs.get(id)).then(resolve);
      }
    });
  }

  async getAllDocuments(): Promise<Document[]> {
    await this.initDB();

    if (this.useMemoryFallback || !this.db) {
      return Array.from(this.memoryFallbackDocs.values()).map(d => ({ ...d }));
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readonly');
        const store = transaction.objectStore(this.storeName);
        const request = store.getAll();
        request.onerror = () => {
          this.activateMemoryFallback(request.error?.message || 'IndexedDB list failed');
          resolve(Array.from(this.memoryFallbackDocs.values()).map(d => ({ ...d })));
        };
        request.onsuccess = () => {
          const docs = request.result || [];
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
          resolve(docs);
        };
      } catch (err: any) {
        this.activateMemoryFallback(err?.message || 'IndexedDB list error');
        resolve(Array.from(this.memoryFallbackDocs.values()).map(d => ({ ...d })));
      }
    });
  }

  async deleteDocument(id: string): Promise<void> {
    await this.initDB();

    if (this.useMemoryFallback || !this.db) {
      this.memoryFallbackDocs.delete(id);
      return;
    }

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.storeName], 'readwrite');
        const store = transaction.objectStore(this.storeName);
        const request = store.delete(id);
        request.onerror = () => {
          this.memoryFallbackDocs.delete(id);
          resolve();
        };
        request.onsuccess = () => {
          this.privacy.logEvent({
            category: 'document',
            action: 'Document Purged',
            details: `Document ID: ${id} deleted from local IndexedDB`,
            userEmail: 'current_user',
            status: 'processed'
          });
          resolve();
        };
      } catch {
        this.memoryFallbackDocs.delete(id);
        resolve();
      }
    });
  }
}
