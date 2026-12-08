import { Injectable, signal, inject } from '@angular/core';
import { OfflineService } from './offline.service';
import { VaultContextService } from './vault-context.service';

export interface DocumentSnapshot {
  id: string;
  documentId: string;
  chapterId: string;
  ownerNamespace?: string;
  title: string;
  chapterTitle: string;
  timestamp: number;
  wordCount: number;
  characterCount: number;
  content: string;
  summary: string;
  type: 'auto_milestone' | 'manual_named';
  name?: string;
}

export interface DiffSegment {
  type: 'added' | 'removed' | 'unchanged';
  text: string;
}

@Injectable({
  providedIn: 'root'
})
export class HistoryService {
  private offlineService = inject(OfflineService);
  private vaultContext = inject(VaultContextService);

  private dbName = 'EloquiSnapshotsDB';
  private storeName = 'snapshots';
  private version = 2;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<IDBDatabase | null> | null = null;
  private useMemoryFallback = false;
  private memorySnapshots = new Map<string, DocumentSnapshot>();

  // Reactive state of snapshots for the active document
  readonly currentSnapshots = signal<DocumentSnapshot[]>([]);
  readonly activeSnapshot = signal<DocumentSnapshot | null>(null);
  readonly isComparing = signal<boolean>(false);

  // Auto-milestone tracking
  private lastAutoWordCount: number = 0;
  private lastAutoTimestamp: number = 0;
  private autoMilestoneTimer: any = null;

  constructor() {
    void this.initDB();
  }

  private resolveNamespace(namespace?: string): string {
    return namespace
      ? this.vaultContext.normalizeNamespace(namespace)
      : this.vaultContext.activeNamespace();
  }

  cancelAutoTimer() {
    if (this.autoMilestoneTimer) {
      clearTimeout(this.autoMilestoneTimer);
      this.autoMilestoneTimer = null;
    }
  }

  resetSessionState() {
    this.cancelAutoTimer();
    this.currentSnapshots.set([]);
    this.activeSnapshot.set(null);
    this.isComparing.set(false);
    this.lastAutoWordCount = 0;
    this.lastAutoTimestamp = 0;
  }

  private activateMemoryFallback() {
    this.useMemoryFallback = true;
    this.offlineService.reportStorageFallback(true);
  }

  private initDB(): Promise<IDBDatabase | null> {
    if (this.db) return Promise.resolve(this.db);
    if (this.useMemoryFallback) return Promise.resolve(null);
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        this.activateMemoryFallback();
        resolve(null);
        return;
      }
      try {
        const request = indexedDB.open(this.dbName, this.version);

        request.onerror = () => {
          this.activateMemoryFallback();
          resolve(null);
        };
        request.onsuccess = () => {
          this.db = request.result;
          resolve(this.db);
        };
        request.onupgradeneeded = (event: any) => {
          const db: IDBDatabase = event.target.result;
          const tx: IDBTransaction | null = event.target.transaction;

          let store: IDBObjectStore;
          if (!db.objectStoreNames.contains(this.storeName)) {
            store = db.createObjectStore(this.storeName, { keyPath: 'id' });
            store.createIndex('by_documentId', 'documentId', { unique: false });
            store.createIndex('by_timestamp', 'timestamp', { unique: false });
            store.createIndex('by_namespace', 'ownerNamespace', { unique: false });
          } else if (tx) {
            store = tx.objectStore(this.storeName);
            if (!store.indexNames.contains('by_namespace')) {
              store.createIndex('by_namespace', 'ownerNamespace', { unique: false });
            }
            // Backfill legacy snapshots into 'guest' namespace
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
              const cursor = cursorReq.result;
              if (cursor) {
                const val = cursor.value as DocumentSnapshot;
                if (!val.ownerNamespace) {
                  cursor.update({ ...val, ownerNamespace: 'guest' });
                }
                cursor.continue();
              }
            };
          }
        };
      } catch {
        this.activateMemoryFallback();
        resolve(null);
      }
    });

    return this.initPromise;
  }

  async loadSnapshots(documentId: string, namespace?: string): Promise<DocumentSnapshot[]> {
    if (!documentId) {
      this.currentSnapshots.set([]);
      return [];
    }
    const ns = this.resolveNamespace(namespace);
    const db = await this.initDB();
    if (!db || this.useMemoryFallback) {
      const list = Array.from(this.memorySnapshots.values())
        .filter(s => s.documentId === documentId && (s.ownerNamespace || 'guest') === ns)
        .sort((a, b) => b.timestamp - a.timestamp);
      if (ns === this.vaultContext.activeNamespace()) {
        this.currentSnapshots.set(list);
        this.activeSnapshot.set(list.length > 0 ? list[0] : null);
      }
      return list;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const index = store.index('by_documentId');
        const req = index.getAll(documentId);

        req.onsuccess = () => {
          const list: DocumentSnapshot[] = ((req.result || []) as DocumentSnapshot[])
            .filter(s => (s.ownerNamespace || 'guest') === ns)
            .sort((a, b) => b.timestamp - a.timestamp);
          if (ns === this.vaultContext.activeNamespace()) {
            this.currentSnapshots.set(list);
            const curActive = this.activeSnapshot();
            if (curActive && list.some(s => s.id === curActive.id)) {
              this.activeSnapshot.set(curActive);
            } else {
              this.activeSnapshot.set(list.length > 0 ? list[0] : null);
            }
          }
          resolve(list);
        };
        req.onerror = () => {
          console.warn('Failed to load snapshots:', req.error);
          resolve([]);
        };
      } catch {
        this.activateMemoryFallback();
        resolve([]);
      }
    });
  }

  async createSnapshot(params: {
    documentId: string;
    chapterId: string;
    title: string;
    chapterTitle: string;
    content: string;
    type: 'auto_milestone' | 'manual_named';
    name?: string;
    namespace?: string;
  }): Promise<DocumentSnapshot> {
    const db = await this.initDB();
    const ns = this.resolveNamespace(params.namespace);
    const plainText = params.content.replace(/<[^>]*>/g, ' ').trim();
    const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
    const characterCount = plainText.length;

    const snapshotName = params.name || (params.type === 'manual_named' ? `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : `Milestone (${wordCount} words)`);
    const summary = `${wordCount} words, ${characterCount} chars — ${params.chapterTitle || 'Chapter'}`;

    const snapshot: DocumentSnapshot = {
      id: crypto.randomUUID(),
      documentId: params.documentId,
      chapterId: params.chapterId,
      ownerNamespace: ns,
      title: params.title || 'Untitled Document',
      chapterTitle: params.chapterTitle || 'Chapter',
      timestamp: Date.now(),
      wordCount,
      characterCount,
      content: params.content,
      summary,
      type: params.type,
      name: snapshotName
    };

    const recordSuccess = () => {
      if (ns === this.vaultContext.activeNamespace()) {
        this.currentSnapshots.update(prev => [snapshot, ...prev]);
        this.activeSnapshot.set(snapshot);
        this.lastAutoWordCount = wordCount;
        this.lastAutoTimestamp = Date.now();
      }
    };

    if (!db || this.useMemoryFallback) {
      this.memorySnapshots.set(snapshot.id, snapshot);
      recordSuccess();
      return snapshot;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.put(snapshot);

        req.onsuccess = () => {
          recordSuccess();
          void this.pruneOldSnapshots(params.documentId, ns);
          resolve(snapshot);
        };
        req.onerror = () => {
          this.activateMemoryFallback();
          this.memorySnapshots.set(snapshot.id, snapshot);
          recordSuccess();
          resolve(snapshot);
        };
      } catch {
        this.activateMemoryFallback();
        this.memorySnapshots.set(snapshot.id, snapshot);
        recordSuccess();
        resolve(snapshot);
      }
    });
  }

  async deleteSnapshot(id: string): Promise<void> {
    const db = await this.initDB();
    const updateSignals = () => {
      this.currentSnapshots.update(list => list.filter(s => s.id !== id));
      if (this.activeSnapshot()?.id === id) {
        const rem = this.currentSnapshots();
        this.activeSnapshot.set(rem.length > 0 ? rem[0] : null);
      }
    };

    if (!db || this.useMemoryFallback) {
      this.memorySnapshots.delete(id);
      updateSignals();
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.delete(id);

        req.onsuccess = () => {
          updateSignals();
          resolve();
        };
        req.onerror = () => {
          this.memorySnapshots.delete(id);
          updateSignals();
          resolve();
        };
      } catch {
        this.memorySnapshots.delete(id);
        updateSignals();
        resolve();
      }
    });
  }

  async clearSnapshots(documentId: string, namespace?: string): Promise<void> {
    const ns = this.resolveNamespace(namespace);
    const list = await this.loadSnapshots(documentId, ns);
    const db = await this.initDB();
    if (!db || this.useMemoryFallback) {
      for (const s of list) {
        this.memorySnapshots.delete(s.id);
      }
      if (ns === this.vaultContext.activeNamespace()) {
        this.currentSnapshots.set([]);
        this.activeSnapshot.set(null);
      }
      return;
    }

    try {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      for (const s of list) {
        store.delete(s.id);
      }
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.currentSnapshots.set([]);
      this.activeSnapshot.set(null);
    }
  }

  async clearNamespaceSnapshots(namespace: string): Promise<void> {
    const ns = this.resolveNamespace(namespace);
    const db = await this.initDB();

    for (const [id, snap] of this.memorySnapshots.entries()) {
      if ((snap.ownerNamespace || 'guest') === ns) {
        this.memorySnapshots.delete(id);
      }
    }

    if (ns === this.vaultContext.activeNamespace()) {
      this.currentSnapshots.set([]);
      this.activeSnapshot.set(null);
    }

    if (!db || this.useMemoryFallback) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const index = store.index('by_namespace');
        const req = index.getAll(IDBKeyRange.only(ns));
        req.onsuccess = () => {
          const items: DocumentSnapshot[] = req.result || [];
          for (const item of items) {
            store.delete(item.id);
          }
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async migrateSnapshots(fromNamespace: string, toNamespace: string, docIds?: Set<string>): Promise<void> {
    const fromNs = this.resolveNamespace(fromNamespace);
    const toNs = this.resolveNamespace(toNamespace);
    if (fromNs === toNs) return;

    const db = await this.initDB();
    if (!db || this.useMemoryFallback) {
      for (const snap of Array.from(this.memorySnapshots.values())) {
        if ((snap.ownerNamespace || 'guest') === fromNs && (!docIds || docIds.has(snap.documentId))) {
          const copy: DocumentSnapshot = { ...snap, id: crypto.randomUUID(), ownerNamespace: toNs };
          this.memorySnapshots.set(copy.id, copy);
        }
      }
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const index = store.index('by_namespace');
        const req = index.getAll(IDBKeyRange.only(fromNs));
        req.onsuccess = () => {
          const items: DocumentSnapshot[] = req.result || [];
          for (const snap of items) {
            if (!docIds || docIds.has(snap.documentId)) {
              store.put({ ...snap, id: crypto.randomUUID(), ownerNamespace: toNs });
            }
          }
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  /**
   * Automatically triggers a milestone snapshot if >= 50 words changed and 5s idle.
   */
  queueAutoMilestone(params: {
    documentId: string;
    chapterId: string;
    title: string;
    chapterTitle: string;
    content: string;
  }) {
    if (!params.documentId || !params.content) return;

    this.cancelAutoTimer();

    const capturedEpoch = this.vaultContext.sessionEpoch();
    const capturedNs = this.vaultContext.activeNamespace();

    this.autoMilestoneTimer = setTimeout(() => {
      if (
        capturedEpoch !== this.vaultContext.sessionEpoch() ||
        capturedNs !== this.vaultContext.activeNamespace()
      ) {
        return;
      }

      const plainText = params.content.replace(/<[^>]*>/g, ' ').trim();
      const currentWords = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
      const wordDelta = Math.abs(currentWords - this.lastAutoWordCount);
      const timeDelta = Date.now() - this.lastAutoTimestamp;

      // Condition: at least 50 words difference OR at least 5 minutes since last auto snapshot
      if (wordDelta >= 50 || (timeDelta >= 300000 && wordDelta >= 10)) {
        void this.createSnapshot({
          documentId: params.documentId,
          chapterId: params.chapterId,
          title: params.title,
          chapterTitle: params.chapterTitle,
          content: params.content,
          type: 'auto_milestone',
          namespace: capturedNs
        });
      }
    }, 5000);
  }

  private async pruneOldSnapshots(documentId: string, namespace?: string) {
    try {
      const list = await this.loadSnapshots(documentId, namespace);
      const autos = list.filter(s => s.type === 'auto_milestone');
      if (autos.length > 50) {
        const toRemove = autos.slice(50);
        const db = await this.initDB();
        if (!db) return;
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        for (const item of toRemove) {
          store.delete(item.id);
        }
      }
    } catch {
      // Ignore prune errors
    }
  }

  /**
   * Word-level diff calculator for visual snapshot inspection
   */
  computeDiff(oldHtml: string, newHtml: string): DiffSegment[] {
    const oldText = oldHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const newText = newHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

    const oldWords = oldText ? oldText.split(' ') : [];
    const newWords = newText ? newText.split(' ') : [];

    const segments: DiffSegment[] = [];

    // Simple LCS / greedy diff algorithm suitable for readable manuscript deltas
    let i = 0;
    let j = 0;

    while (i < oldWords.length && j < newWords.length) {
      if (oldWords[i] === newWords[j]) {
        // Collect unchanged run
        let run = oldWords[i];
        i++;
        j++;
        while (i < oldWords.length && j < newWords.length && oldWords[i] === newWords[j]) {
          run += ' ' + oldWords[i];
          i++;
          j++;
        }
        segments.push({ type: 'unchanged', text: run });
      } else {
        // Find next alignment match within window of 10 words
        let matchOld = -1;
        let matchNew = -1;
        const windowSize = 8;

        for (let lookJ = j; lookJ < Math.min(newWords.length, j + windowSize); lookJ++) {
          for (let lookI = i; lookI < Math.min(oldWords.length, i + windowSize); lookI++) {
            if (oldWords[lookI] === newWords[lookJ]) {
              matchOld = lookI;
              matchNew = lookJ;
              break;
            }
          }
          if (matchOld !== -1) break;
        }

        if (matchOld !== -1 && matchNew !== -1) {
          if (matchOld > i) {
            segments.push({ type: 'removed', text: oldWords.slice(i, matchOld).join(' ') });
            i = matchOld;
          }
          if (matchNew > j) {
            segments.push({ type: 'added', text: newWords.slice(j, matchNew).join(' ') });
            j = matchNew;
          }
        } else {
          // If no near match, emit current words as replaced
          segments.push({ type: 'removed', text: oldWords[i] });
          segments.push({ type: 'added', text: newWords[j] });
          i++;
          j++;
        }
      }
    }

    if (i < oldWords.length) {
      segments.push({ type: 'removed', text: oldWords.slice(i).join(' ') });
    }
    if (j < newWords.length) {
      segments.push({ type: 'added', text: newWords.slice(j).join(' ') });
    }

    return segments;
  }
}
