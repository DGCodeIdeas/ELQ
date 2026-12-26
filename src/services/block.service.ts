import { Injectable, signal, computed, effect, inject } from '@angular/core';
import {
  StorageService,
  Document,
  Chapter,
  ChapterStatus,
  MarginComment,
  BookFrontMatter,
  ChatMessage,
  ChatSession,
  WordCountHistoryPoint,
  WritingGoals,
  Block,
  CensorshipConfig,
  ManuscriptMemory
} from './storage.service';
import { RagService } from './rag.service';
import { ReadabilityService, ReadabilityMetrics, AudienceMatchResult } from './readability.service';
import { HistoryService, DocumentSnapshot } from './history.service';
import { AuthService, AuthTransitionEvent } from './auth.service';
import { RemoteStorageService } from './remote-storage.service';
import { StorageProviderService } from './storage-provider.service';
import { OfflineService } from './offline.service';
import { VaultContextService } from './vault-context.service';
import { CryptoService } from './crypto.service';
import { PrivacyService } from './privacy.service';
import { ModelService } from './model.service';
import { AiService } from './ai.service';
import { ManuscriptMemoryService } from './manuscript-memory.service';
import { stripLeadingDuplicateChapterTitle } from '../utils/chapter-title.util';
import JSZip from 'jszip';

export const DEFAULT_SENSITIVE_TERMS = [
  'fuck', 'fucking', 'fucked', 'fucker',
  'shit', 'shitty', 'bullshit',
  'bitch', 'bitches',
  'asshole', 'ass', 'bastard',
  'dick', 'pussy', 'cock', 'cunt',
  'damn', 'dammit', 'hell',
  'whore', 'slut'
];

export function htmlToBlocks(html: string): Block[] {
  if (!html || !html.trim()) {
    return [{ id: crypto.randomUUID(), type: 'paragraph', content: '' }];
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const blocks: Block[] = [];
    const children = Array.from(doc.body.children);

    if (children.length === 0) {
      const text = doc.body.textContent || '';
      return [{ id: crypto.randomUUID(), type: 'paragraph', content: text }];
    }

    for (const child of children) {
      const tag = child.tagName.toLowerCase();
      const text = (child.textContent || '').trim();
      if (tag === 'h1') {
        blocks.push({ id: crypto.randomUUID(), type: 'h1', content: text });
      } else if (tag === 'h2') {
        blocks.push({ id: crypto.randomUUID(), type: 'h2', content: text });
      } else if (tag === 'ul') {
        const lis = Array.from(child.querySelectorAll('li'));
        if (lis.length > 0) {
          lis.forEach(li => {
            blocks.push({ id: crypto.randomUUID(), type: 'bullet', content: (li.textContent || '').trim() });
          });
        } else {
          blocks.push({ id: crypto.randomUUID(), type: 'bullet', content: text });
        }
      } else if (tag === 'pre' || tag === 'code') {
        blocks.push({ id: crypto.randomUUID(), type: 'code', content: text });
      } else if (tag === 'blockquote') {
        blocks.push({ id: crypto.randomUUID(), type: 'quote', content: text });
      } else if (tag === 'hr') {
        blocks.push({ id: crypto.randomUUID(), type: 'divider', content: '' });
      } else {
        blocks.push({ id: crypto.randomUUID(), type: 'paragraph', content: text });
      }
    }

    return blocks.length > 0 ? blocks : [{ id: crypto.randomUUID(), type: 'paragraph', content: '' }];
  } catch {
    return [{ id: crypto.randomUUID(), type: 'paragraph', content: html.replace(/<[^>]*>/g, '') }];
  }
}

export function blocksToHtml(blocks: Block[]): string {
  if (!blocks || blocks.length === 0) return '<p></p>';
  return blocks.map(b => {
    switch (b.type) {
      case 'h1': return `<h1>${b.content}</h1>`;
      case 'h2': return `<h2>${b.content}</h2>`;
      case 'bullet': return `<ul><li>${b.content}</li></ul>`;
      case 'code': return `<pre><code>${b.content}</code></pre>`;
      case 'quote': return `<blockquote>${b.content}</blockquote>`;
      case 'divider': return `<hr/>`;
      default: return `<p>${b.content}</p>`;
    }
  }).join('');
}

@Injectable({
  providedIn: 'root'
})
export class BlockService {
  private storage = inject(StorageService);
  private authService = inject(AuthService);
  private offlineService = inject(OfflineService);
  vaultContext = inject(VaultContextService);
  private crypto = inject(CryptoService);
  private privacy = inject(PrivacyService);
  private modelService = inject(ModelService);
  private aiService = inject(AiService);
  manuscriptMemoryService = inject(ManuscriptMemoryService);
  storageProvider = inject(StorageProviderService);
  remoteStorage = inject(RemoteStorageService);
  ragService = inject(RagService);
  readabilityService = inject(ReadabilityService);
  historyService = inject(HistoryService);

  // State
  readonly isLoading = signal(true);
  readonly localLoaded = signal(false);
  readonly isCloudSyncing = signal(false);
  readonly documents = signal<Document[]>([]);
  readonly currentDocId = signal<string | null>(null);
  readonly currentDoc = signal<Document | null>(null);

  // Chapter State
  readonly activeChapterId = signal<string | null>(null);

  // Chat State
  readonly activeSessionId = signal<string | null>(null);

  readonly saveStatus = signal<'saved' | 'saving' | 'error'>('saved');
  readonly lastSavedAt = signal<Date | null>(null);

  private saveTimer: any = null;
  private remoteSaveTimer: any = null;
  private ragTimer: any = null;
  private lastIndexedSignature = '';
  private lastSyncedUid: string | null = null;
  private syncInFlight = false;
  private docLoadSeq = 0;
  private pendingLocalSave: { doc: Document; namespace: string; epoch: number } | null = null;
  
  // Derived state for the editor
  readonly chapters = computed(() => this.currentDoc()?.chapters || []);
  
  readonly activeChapter = computed(() => {
      const chapters = this.chapters();
      const id = this.activeChapterId();
      return chapters.find(c => c.id === id) || null;
  });

  readonly activeChapterIndex = computed(() => {
    const chapters = this.chapters();
    const id = this.activeChapterId();
    const idx = chapters.findIndex(c => c.id === id);
    return idx >= 0 ? idx : 0;
  });

  readonly activeChapterContent = computed(() => this.activeChapter()?.content || '');
  readonly activeChapterTitle = computed(() => this.activeChapter()?.title || 'Untitled');
  
  readonly docTitle = computed(() => this.currentDoc()?.title || 'Untitled');
  readonly frontMatter = computed<BookFrontMatter>(() => this.currentDoc()?.frontMatter || {});
  
  // Stats (Aggregated across all chapters, memory-efficient)
  readonly wordCount = computed(() => {
     const chapters = this.chapters();
     let count = 0;
     for (const c of chapters) {
         if (!c.content) continue;
         // Fast word count without heavy regex allocations
         const clean = c.content.replace(/<[^>]*>/g, ' ');
         const words = clean.trim().split(/\s+/);
         if (words.length === 1 && words[0] === '') continue;
         count += words.length;
     }
     return count;
  });

  // Alias for templates/components calling totalWordCount
  readonly totalWordCount = computed(() => this.wordCount());
  
  // Entire Book Content (Fallback for small books)
  readonly entireBookContent = computed(() => {
      return this.chapters().map(c => `--- CHAPTER: ${c.title} ---\n${c.content}`).join('\n\n');
  });

  readonly readingTime = computed(() => {
      return Math.ceil(this.wordCount() / 200); 
  });

  readonly speakingTime = computed(() => {
      return Math.ceil(this.wordCount() / 130);
  });

  // Writing Productivity Goals
  readonly documentTarget = computed(() => this.currentDoc()?.goals?.documentTarget || 3000);
  readonly dailyTarget = computed(() => this.currentDoc()?.goals?.dailyTarget || 500);
  readonly wordsWrittenToday = computed(() => this.currentDoc()?.goals?.wordsWrittenToday || 0);
  readonly currentStreak = computed(() => this.currentDoc()?.goals?.currentStreak || 1);

  readonly documentProgress = computed(() => {
    const target = this.documentTarget() || 1;
    return Math.min(100, Math.round((this.wordCount() / target) * 100));
  });

  readonly dailyProgress = computed(() => {
    const target = this.dailyTarget() || 1;
    return Math.min(100, Math.round((this.wordsWrittenToday() / target) * 100));
  });

  // --- Real-time Readability & Audience Calibration Metrics ---
  readonly activeChapterReadability = computed<ReadabilityMetrics>(() => {
    return this.readabilityService.analyzeText(this.activeChapterContent());
  });

  readonly fullDocumentReadability = computed<ReadabilityMetrics>(() => {
    const chapters = this.chapters();
    if (chapters.length === 0) return this.readabilityService.analyzeText('');
    const fullText = chapters.map(c => c.content || '').join('\n\n');
    return this.readabilityService.analyzeText(fullText);
  });

  readonly activeAudienceMatch = computed<AudienceMatchResult>(() => {
    const metrics = this.activeChapterReadability();
    const profile = this.readabilityService.currentAudienceProfile();
    return this.readabilityService.evaluateAudienceMatch(metrics, profile);
  });

  readonly fullDocAudienceMatch = computed<AudienceMatchResult>(() => {
    const metrics = this.fullDocumentReadability();
    const profile = this.readabilityService.currentAudienceProfile();
    return this.readabilityService.evaluateAudienceMatch(metrics, profile);
  });

  // --- Document Type / Register Signal ---
  readonly documentType = computed<string>(() => this.currentDoc()?.documentType || 'novel_sfw');

  // --- Document Filtering / Unfiltered Processing Signals (Neutral Parity) ---
  readonly isUncensored = computed(() => this.currentDoc()?.isUncensored ?? false);
  readonly isUnfiltered = computed(() => this.isUncensored());
  readonly processingMode = computed<'filtered' | 'unfiltered'>(() => this.isUnfiltered() ? 'unfiltered' : 'filtered');
  readonly censorshipConfig = computed<CensorshipConfig>(() => this.currentDoc()?.censorshipConfig || {
    redactionStyle: 'spoiler',
    customBlacklist: []
  });
  readonly redactionStyle = computed(() => this.censorshipConfig().redactionStyle || 'spoiler');
  readonly customBlacklist = computed(() => this.censorshipConfig().customBlacklist || []);

  readonly allSensitiveTerms = computed(() => {
    const custom = this.customBlacklist() || [];
    const set = new Set([...DEFAULT_SENSITIVE_TERMS, ...custom.map(t => t.toLowerCase().trim())]);
    return Array.from(set).filter(Boolean);
  });

  readonly activeChapterCensorshipReport = computed(() => {
    const content = this.activeChapterContent();
    if (!content) return { count: 0, terms: [] as string[] };
    return this.detectSensitiveTerms(content);
  });

  readonly sensitiveTermsCount = computed(() => this.activeChapterCensorshipReport().count);

  readonly activeChapterRenderedHtml = computed(() => {
    return this.redactHtml(this.activeChapterContent());
  });

  readonly documentCensorshipReport = computed(() => {
    const chapters = this.chapters();
    let count = 0;
    const termSet = new Set<string>();
    for (const c of chapters) {
      if (!c.content) continue;
      const res = this.detectSensitiveTerms(c.content);
      count += res.count;
      res.terms.forEach(t => termSet.add(t));
    }
    return { count, terms: Array.from(termSet) };
  });

  readonly wordCountHistory = computed(() => {
    const history = this.currentDoc()?.wordCountHistory || [];
    if (history.length === 0) {
      // Generate initial baseline points if empty so line chart is immediately visible
      const now = Date.now();
      const current = this.wordCount();
      return [
        { timestamp: now - 3600000 * 24 * 3, wordCount: Math.max(0, Math.round(current * 0.35)) },
        { timestamp: now - 3600000 * 24 * 2, wordCount: Math.max(0, Math.round(current * 0.6)) },
        { timestamp: now - 3600000 * 24, wordCount: Math.max(0, Math.round(current * 0.85)) },
        { timestamp: now, wordCount: current }
      ];
    }
    return history;
  });
  
  // Derived state for chat
  readonly sessions = computed(() => this.currentDoc()?.chatSessions || []);
  readonly activeSession = computed(() => {
     const s = this.sessions();
     const id = this.activeSessionId();
     return s.find(session => session.id === id) || null;
  });

  constructor() {
    this.authService.registerTransitionHandler((event) => this.handleAccountTransition(event));
    this.manuscriptMemoryService.registerPersistHandler((docId, nextMemory) => {
      this.updateManuscriptMemory(docId, nextMemory);
    });

    effect(() => {
      const doc = this.currentDoc();
      const targetId = doc?.id || null;
      const incomingUpdatedAt = doc?.manuscriptMemory?.updatedAt;
      const currentMem = this.manuscriptMemoryService.memory();
      if (targetId !== this.manuscriptMemoryService.activeDocId() || incomingUpdatedAt !== currentMem.updatedAt) {
        this.manuscriptMemoryService.setSnapshot(targetId, doc?.manuscriptMemory || null);
      }
    });

    // Cloud Sync trigger when Firebase Auth completes sign-in or provider switches to Firebase
    effect(() => {
      const localReady = this.localLoaded();
      const authReady = this.authService.authReady();
      const uid = this.authService.cloudUid();
      const isFirebase = this.storageProvider.isFirebaseProvider();

      if (!localReady || !authReady) return;

      if (!isFirebase) {
        if (this.remoteSaveTimer) {
          clearTimeout(this.remoteSaveTimer);
          this.remoteSaveTimer = null;
        }
        return;
      }

      if (uid && uid !== this.lastSyncedUid) {
        if (this.offlineService.isLowDataModeActive()) {
          this.remoteStorage.syncStatus.set('paused');
          return;
        }
        this.lastSyncedUid = uid;
        void this.syncWithCloud(uid, { isManual: false });
      } else if (!uid) {
        this.lastSyncedUid = null;
      }
    });

    // Debounced Auto-save effect (persists locally fast every 1.2s; Firebase remote writes throttled by provider policy)
    effect(() => {
      const doc = this.currentDoc();
      const providerCfg = this.storageProvider.config();
      const isLowData = this.offlineService.isLowDataModeActive();
      const epoch = this.vaultContext.sessionEpoch();
      const ns = this.vaultContext.activeNamespace();

      if (doc) {
        this.saveStatus.set('saving');
        this.pendingLocalSave = { doc, namespace: ns, epoch };

        if (this.saveTimer) clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
          this.saveTimer = null;
          if (epoch !== this.vaultContext.sessionEpoch() || ns !== this.vaultContext.activeNamespace()) {
            return;
          }
          this.pendingLocalSave = null;
          this.storage.saveDocument(doc, ns).then(() => {
            if (epoch !== this.vaultContext.sessionEpoch() || ns !== this.vaultContext.activeNamespace()) {
              return;
            }
            this.saveStatus.set('saved');
            this.lastSavedAt.set(new Date());
            this.documents.update(list =>
              list.map(d => (d.id === doc.id ? { ...d, title: doc.title, lastModified: doc.lastModified } : d))
            );
          }).catch(err => {
            console.error('Save failed', err);
            if (epoch === this.vaultContext.sessionEpoch()) {
              this.saveStatus.set('error');
            }
          });
        }, 1200);

        // Separate, longer quota-safe remote Firebase debounce (paused automatically in Low-Data Mode)
        if (this.remoteSaveTimer) clearTimeout(this.remoteSaveTimer);
        const uid = this.authService.cloudUid();
        const autoPolicy = this.storageProvider.canPerformAutoFirebaseWrite();
        if (uid && autoPolicy.allowed && !isLowData && ns === uid) {
          const remoteDebounceMs = Math.max(5000, providerCfg.idleDebounceSeconds * 1000);
          this.remoteSaveTimer = setTimeout(() => {
            this.remoteSaveTimer = null;
            if (epoch !== this.vaultContext.sessionEpoch() || ns !== this.vaultContext.activeNamespace()) {
              return;
            }
            this.remoteStorage.saveRemoteDocument(uid, doc, { isManual: false }).catch(err => {
              console.warn('Cloud auto-sync error:', err);
            });
          }, remoteDebounceMs);
        } else if (uid && this.storageProvider.isFirebaseProvider()) {
          if (this.storageProvider.isDailyLimitReached()) {
            this.remoteStorage.syncStatus.set('capped');
            this.remoteStorage.writeLimitNotice.set(autoPolicy.reason || 'Daily write limit reached');
          } else if (providerCfg.firebaseSyncMode === 'manual_only' || isLowData) {
            this.remoteStorage.syncStatus.set('paused');
          }
        }
      }
    });

    // Throttled Idle RAG Indexing Trigger (waits 5s after user stops editing; skipped in Extreme fallback mode)
    effect(() => {
      const doc = this.currentDoc();
      const epoch = this.vaultContext.sessionEpoch();
      if (this.offlineService.isExtremeModeActive()) return;
      if (doc && doc.chapters && doc.chapters.length > 0) {
        const signature = `${doc.id}::` + doc.chapters.map(c => `${c.id}:${c.title}:${c.content.length}`).join('|');
        if (signature !== this.lastIndexedSignature) {
          if (this.ragTimer) clearTimeout(this.ragTimer);
          const capturedDocId = doc.id;
          this.ragTimer = setTimeout(() => {
            this.ragTimer = null;
            if (epoch !== this.vaultContext.sessionEpoch() || capturedDocId !== this.currentDocId()) {
              return;
            }
            this.lastIndexedSignature = signature;
            void this.ragService.indexChapters(doc.chapters, capturedDocId);
          }, 5000);
        }
      }
    });
  }

  cancelAllTimers() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.remoteSaveTimer) {
      clearTimeout(this.remoteSaveTimer);
      this.remoteSaveTimer = null;
    }
    if (this.ragTimer) {
      clearTimeout(this.ragTimer);
      this.ragTimer = null;
    }
    this.historyService.cancelAutoTimer();
  }

  async flushPendingLocalSave(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const pending = this.pendingLocalSave;
    this.pendingLocalSave = null;
    if (
      pending &&
      pending.epoch === this.vaultContext.sessionEpoch() &&
      pending.namespace === this.vaultContext.activeNamespace()
    ) {
      try {
        await this.storage.saveDocument(pending.doc, pending.namespace);
        this.saveStatus.set('saved');
        this.lastSavedAt.set(new Date());
      } catch (err) {
        console.warn('Flush pending local save error:', err);
      }
    }
  }

  private async wipeNamespaceLocalVault(namespace: string): Promise<void> {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    await this.storage.clearNamespaceDocuments(ns);
    await this.historyService.clearNamespaceSnapshots(ns);
    this.crypto.clearNamespaceSecrets(ns);
    this.privacy.clearNamespaceAudit(ns);
    this.modelService.clearNamespaceModels(ns);
    this.storageProvider.clearNamespaceQuota(ns);
    this.vaultContext.clearNamespaceStoragePrefix(ns);
  }

  async manualWipeActiveVaultWithConsent(): Promise<boolean> {
    const activeNs = this.vaultContext.activeNamespace();
    const label = this.vaultContext.activeAccountLabel();
    const confirmed = await this.vaultContext.requestWipeConsent({
      mode: 'manual_vault_wipe',
      title: 'Clear Local Vault Cache?',
      description: `This permanently deletes all local manuscripts, version snapshots, local AES encryption keys, audit logs, and BYOK API keys cached in "${label}" on this browser.`,
      targetLabel: `Active Namespace: ${label}`,
      confirmPhrase: 'CLEAR VAULT'
    });
    if (!confirmed) return false;

    this.cancelAllTimers();
    this.pendingLocalSave = null;
    this.historyService.resetSessionState();
    this.ragService.reset();
    this.aiService.resetSessionState();
    this.currentDoc.set(null);
    this.currentDocId.set(null);
    this.activeChapterId.set(null);
    this.activeSessionId.set(null);
    this.documents.set([]);
    this.lastIndexedSignature = '';
    this.docLoadSeq += 1;

    await this.wipeNamespaceLocalVault(activeNs);
    this.vaultContext.bumpEpoch();
    await this.crypto.reloadForNamespace(activeNs);
    this.privacy.reloadForNamespace(activeNs);
    this.modelService.reloadForNamespace(activeNs);
    this.storageProvider.reloadForNamespace(activeNs);
    await this.loadDocuments();
    return true;
  }

  private async handleAccountTransition(event: AuthTransitionEvent): Promise<void> {
    const { prevUid, nextUser, isInitialBoot } = event;
    const targetNs = nextUser ? nextUser.uid : 'guest';
    const accountLabel = nextUser
      ? (nextUser.email || nextUser.displayName || 'Cloud Vault')
      : 'Guest Vault (Local)';

    if (isInitialBoot) {
      this.vaultContext.beginNamespaceSwitch(targetNs, accountLabel);
      await this.crypto.reloadForNamespace(targetNs);
      this.privacy.reloadForNamespace(targetNs);
      this.modelService.reloadForNamespace(targetNs);
      this.storageProvider.reloadForNamespace(targetNs);
      await this.loadDocuments();

      if (nextUser && this.storageProvider.isFirebaseProvider() && !this.offlineService.isLowDataModeActive()) {
        this.lastSyncedUid = nextUser.uid;
        void this.syncWithCloud(nextUser.uid, { isManual: false });
      }
      return;
    }

    // Active transition between accounts or sign-in / sign-out
    this.isLoading.set(true);
    await this.flushPendingLocalSave();
    this.cancelAllTimers();
    this.pendingLocalSave = null;

    // 1. If moving from Guest -> Signed-in Account, ask user what to do with non-starter local guest drafts
    if (!prevUid && nextUser) {
      const guestDrafts = await this.storage.getNonStarterDraftsForNamespace('guest');
      if (guestDrafts.length > 0) {
        const choice = await this.vaultContext.requestAccountTransitionChoice({
          fromNamespace: 'guest',
          toNamespace: nextUser.uid,
          targetEmail: nextUser.email || '',
          targetName: nextUser.displayName || 'Writer',
          drafts: guestDrafts.map(d => ({
            id: d.id,
            title: d.title,
            chapterCount: d.chapters?.length || 1,
            lastModified: d.lastModified || Date.now()
          }))
        });

        if (choice === 'migrate_to_account') {
          await this.storage.migrateNamespaceDocuments('guest', nextUser.uid, 'move');
          await this.historyService.migrateSnapshots('guest', nextUser.uid, new Set(guestDrafts.map(d => d.id)));
          await this.historyService.clearNamespaceSnapshots('guest');
        } else if (choice === 'discard_guest') {
          await this.storage.clearNamespaceDocuments('guest');
          await this.historyService.clearNamespaceSnapshots('guest');
        }
      }
    }

    // 2. If signing out or switching away from an authenticated account, optionally wipe outgoing local cache only if enabled + consented
    if (prevUid) {
      this.remoteStorage.clearSessionCache();
      if (this.vaultContext.wipeLocalOnSignOut()) {
        const confirmed = await this.vaultContext.requestWipeConsent({
          mode: 'sign_out_wipe',
          title: 'Clear Outgoing Account Local Cache?',
          description:
            'Your optional sign-out wipe setting is enabled. Confirm to remove cached local drafts, encryption keys, and BYOK API keys for the outgoing account on this device.',
          targetLabel: `Outgoing Account (${this.vaultContext.activeAccountLabel()})`,
          confirmPhrase: 'CLEAR VAULT'
        });
        if (confirmed) {
          await this.wipeNamespaceLocalVault(prevUid);
        }
      }
    }

    // 3. Reset all reactive runtime state before switching namespace & bumping epoch
    this.currentDoc.set(null);
    this.currentDocId.set(null);
    this.activeChapterId.set(null);
    this.activeSessionId.set(null);
    this.documents.set([]);
    this.lastIndexedSignature = '';
    this.lastSyncedUid = null;
    this.docLoadSeq += 1;
    this.historyService.resetSessionState();
    this.ragService.reset();
    this.aiService.resetSessionState();

    this.vaultContext.beginNamespaceSwitch(targetNs, accountLabel);
    await this.crypto.reloadForNamespace(targetNs);
    this.privacy.reloadForNamespace(targetNs);
    this.modelService.reloadForNamespace(targetNs);
    this.storageProvider.reloadForNamespace(targetNs);

    await this.loadDocuments();

    if (nextUser && this.storageProvider.isFirebaseProvider() && !this.offlineService.isLowDataModeActive()) {
      this.lastSyncedUid = nextUser.uid;
      void this.syncWithCloud(nextUser.uid, { isManual: false });
    }
  }

  private isUntouchedStarterDoc(doc: Document): boolean {
    return this.storage.isUntouchedStarterDoc(doc);
  }

  async syncWithCloud(forcedUid?: string, options?: { isManual?: boolean }): Promise<void> {
    if (!this.storageProvider.isFirebaseProvider()) return;
    const uid = forcedUid || this.authService.cloudUid();
    if (!uid || this.syncInFlight) return;

    const startEpoch = this.vaultContext.sessionEpoch();
    const startNs = this.vaultContext.activeNamespace();
    if (startNs !== uid) return;

    const isStale = () =>
      startEpoch !== this.vaultContext.sessionEpoch() || startNs !== this.vaultContext.activeNamespace();

    const isManual = !!options?.isManual;
    this.syncInFlight = true;
    this.isCloudSyncing.set(true);

    try {
      const remoteDocs = await this.remoteStorage.fetchUserDocuments(uid);
      if (isStale()) return;

      const localList = await this.storage.getAllDocuments(startNs);
      if (isStale()) return;

      const localDecryptedDocs: Document[] = [];
      for (const item of localList) {
        const full = await this.storage.getDocument(item.id, startNs);
        if (isStale()) return;
        if (full) localDecryptedDocs.push(full);
      }

      const remoteMap = new Map(remoteDocs.map(d => [d.id, d]));
      const localMap = new Map(localDecryptedDocs.map(d => [d.id, d]));
      const mergedMap = new Map<string, Document>();

      // 1. Pull remote documents and resolve conflicts against local copies
      for (const rawRemoteDoc of remoteDocs) {
        if (isStale()) return;
        const remoteDoc: Document = {
          ...rawRemoteDoc,
          chapters: (rawRemoteDoc.chapters || []).map((ch) => ({
            ...ch,
            content: stripLeadingDuplicateChapterTitle(ch.content || '', ch.title || '')
          }))
        };
        const localDoc = localMap.get(remoteDoc.id);
        if (!localDoc) {
          await this.storage.saveDocument(remoteDoc, startNs);
          mergedMap.set(remoteDoc.id, remoteDoc);
        } else if (remoteDoc.lastModified > localDoc.lastModified) {
          const mergedDoc: Document = {
            ...remoteDoc,
            chatSessions: localDoc.chatSessions,
            wordCountHistory: localDoc.wordCountHistory
          };
          await this.storage.saveDocument(mergedDoc, startNs);
          mergedMap.set(mergedDoc.id, mergedDoc);

          if (!isStale() && this.currentDocId() === mergedDoc.id) {
            this.currentDoc.set(mergedDoc);
            const activeCh = this.activeChapterId();
            if (!activeCh || !mergedDoc.chapters.some(c => c.id === activeCh)) {
              this.activeChapterId.set(mergedDoc.chapters[0]?.id || null);
            }
          }
        } else {
          mergedMap.set(localDoc.id, localDoc);
          if (localDoc.lastModified > remoteDoc.lastModified) {
            await this.remoteStorage.saveRemoteDocument(uid, localDoc, { isManual });
          }
        }
      }

      // 2. Push local-only manuscripts up to the user's cloud vault (respecting write limits unless manual)
      for (const localDoc of localDecryptedDocs) {
        if (isStale()) return;
        if (remoteMap.has(localDoc.id)) continue;
        if (remoteDocs.length > 0 && this.isUntouchedStarterDoc(localDoc)) {
          await this.storage.deleteDocument(localDoc.id, startNs);
          continue;
        }
        await this.remoteStorage.saveRemoteDocument(uid, localDoc, { isManual });
        mergedMap.set(localDoc.id, localDoc);
      }

      if (isStale()) return;

      const mergedList = Array.from(mergedMap.values()).sort(
        (a, b) => (b.lastModified || 0) - (a.lastModified || 0)
      );

      this.documents.set(mergedList);

      const currentId = this.currentDocId();
      if (mergedList.length > 0 && (!currentId || !mergedMap.has(currentId))) {
        this.selectDocument(mergedList[0].id);
      } else if (mergedList.length === 0) {
        await this.createNewDocument();
      }
    } catch (err) {
      console.error('Cloud sync failed:', err);
    } finally {
      this.syncInFlight = false;
      this.isCloudSyncing.set(false);
    }
  }

  async loadDocuments() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startNs = this.vaultContext.activeNamespace();
    this.isLoading.set(true);
    try {
      const docs = await this.storage.getAllDocuments(startNs);
      if (startEpoch !== this.vaultContext.sessionEpoch() || startNs !== this.vaultContext.activeNamespace()) {
        return;
      }
      this.documents.set(docs);
      if (docs.length > 0 && !this.currentDocId()) {
        this.selectDocument(docs[0].id);
      } else if (docs.length === 0) {
        await this.createNewDocument();
      }
      this.localLoaded.set(true);
    } finally {
      setTimeout(() => {
        if (startEpoch === this.vaultContext.sessionEpoch()) {
          this.isLoading.set(false);
        }
      }, 250);
    }
  }

  async createNewDocument() {
    const targetNs = this.vaultContext.activeNamespace();
    const startEpoch = this.vaultContext.sessionEpoch();

    const defaultSession: ChatSession = {
      id: crypto.randomUUID(),
      title: 'New Chat',
      messages: [{ role: 'model', text: 'I\'m ready to help with your book.' }],
      timestamp: Date.now()
    };

    const firstChapter: Chapter = {
      id: crypto.randomUUID(),
      title: 'Chapter 1',
      content: '<p>Start writing here...</p>',
      lastModified: Date.now()
    };

    const newDoc: Document = {
      id: crypto.randomUUID(),
      title: 'Untitled Book',
      lastModified: Date.now(),
      chapters: [firstChapter],
      chatSessions: [defaultSession],
      isUncensored: false,
      censorshipConfig: {
        redactionStyle: 'spoiler',
        customBlacklist: []
      }
    };

    await this.storage.saveDocument(newDoc, targetNs);
    if (startEpoch !== this.vaultContext.sessionEpoch() || targetNs !== this.vaultContext.activeNamespace()) {
      return;
    }
    this.documents.update(docs => [newDoc, ...docs]);
    this.selectDocument(newDoc.id);
    const uid = this.authService.cloudUid();
    if (uid && uid === targetNs) {
      this.remoteStorage.saveRemoteDocument(uid, newDoc).catch(err => {
        console.warn('Cloud save for new document failed:', err);
      });
    }
  }

  async createDocumentFromImport(title: string, chapters: Chapter[]) {
    const targetNs = this.vaultContext.activeNamespace();
    const startEpoch = this.vaultContext.sessionEpoch();

    const defaultSession: ChatSession = {
      id: crypto.randomUUID(),
      title: 'New Chat',
      messages: [{ role: 'model', text: 'I\'m ready to help with your book.' }],
      timestamp: Date.now()
    };

    const sanitizedChapters: Chapter[] = (chapters || []).map((ch) => ({
      ...ch,
      content: stripLeadingDuplicateChapterTitle(ch.content || '', ch.title || '')
    }));

    const newDoc: Document = {
      id: crypto.randomUUID(),
      title: title,
      lastModified: Date.now(),
      chapters: sanitizedChapters,
      chatSessions: [defaultSession],
      isUncensored: false,
      censorshipConfig: {
        redactionStyle: 'spoiler',
        customBlacklist: []
      }
    };

    await this.storage.saveDocument(newDoc, targetNs);
    if (startEpoch !== this.vaultContext.sessionEpoch() || targetNs !== this.vaultContext.activeNamespace()) {
      return;
    }
    this.documents.update(docs => [newDoc, ...docs]);
    this.selectDocument(newDoc.id);
    const uid = this.authService.cloudUid();
    if (uid && uid === targetNs) {
      this.remoteStorage.saveRemoteDocument(uid, newDoc).catch(err => {
        console.warn('Cloud save for imported document failed:', err);
      });
    }
  }

  async deleteDocument(id: string) {
    const targetNs = this.vaultContext.activeNamespace();
    const startEpoch = this.vaultContext.sessionEpoch();

    await this.storage.deleteDocument(id, targetNs);
    if (startEpoch !== this.vaultContext.sessionEpoch() || targetNs !== this.vaultContext.activeNamespace()) {
      return;
    }

    this.documents.update(docs => docs.filter(d => d.id !== id));

    const uid = this.authService.cloudUid();
    if (uid && uid === targetNs) {
      this.remoteStorage.deleteRemoteDocument(uid, id).catch(err => {
        console.warn('Cloud delete failed:', err);
      });
    }

    if (this.currentDocId() === id) {
      this.cancelAllTimers();
      this.pendingLocalSave = null;
      this.currentDoc.set(null);
      this.currentDocId.set(null);
      this.activeSessionId.set(null);
      this.activeChapterId.set(null);
      this.ragService.reset();
      this.aiService.resetSessionState();
      this.historyService.resetSessionState();

      const remaining = this.documents();
      if (remaining.length > 0) {
        this.selectDocument(remaining[0].id);
      } else {
        await this.createNewDocument();
      }
    }
  }

  selectDocument(id: string) {
    void this.flushPendingLocalSave();
    if (this.ragTimer) {
      clearTimeout(this.ragTimer);
      this.ragTimer = null;
    }
    this.lastIndexedSignature = '';
    this.ragService.reset();
    this.aiService.resetSessionState();
    this.historyService.resetSessionState();

    const seq = ++this.docLoadSeq;
    const epoch = this.vaultContext.sessionEpoch();
    const ns = this.vaultContext.activeNamespace();

    this.currentDocId.set(id);
    this.storage.getDocument(id, ns).then(doc => {
      if (seq !== this.docLoadSeq || epoch !== this.vaultContext.sessionEpoch() || ns !== this.vaultContext.activeNamespace()) {
        return;
      }
      if (doc) {
        if (!doc.chatSessions) doc.chatSessions = [];

        this.currentDoc.set(doc);

        if (doc.chapters && doc.chapters.length > 0) {
          this.activeChapterId.set(doc.chapters[0].id);
        } else {
          this.addChapter();
        }

        if (doc.chatSessions && doc.chatSessions.length > 0) {
          this.activeSessionId.set(doc.chatSessions[0].id);
        } else {
          this.createChatSession();
        }
      }
    });
  }

  updateTitle(newTitle: string) {
    this.currentDoc.update(doc => doc ? { ...doc, title: newTitle, lastModified: Date.now() } : null);
  }

  updateManuscriptMemory(docId: string, memory: ManuscriptMemory) {
    this.currentDoc.update(doc => {
      if (!doc || doc.id !== docId) return doc;
      return {
        ...doc,
        manuscriptMemory: memory,
        lastModified: Date.now()
      };
    });
  }

  // --- Censorship & Redaction Methods ---

  detectSensitiveTerms(text: string): { count: number; terms: string[] } {
    if (!text) return { count: 0, terms: [] };
    const plainText = text.replace(/<[^>]*>/g, ' ');
    const terms = this.allSensitiveTerms();
    let count = 0;
    const detected = new Set<string>();

    for (const term of terms) {
      if (!term.trim()) continue;
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      const matches = plainText.match(regex);
      if (matches && matches.length > 0) {
        count += matches.length;
        detected.add(term.toLowerCase());
      }
    }
    return { count, terms: Array.from(detected) };
  }

  redactHtml(html: string): string {
    if (!html) return '';
    // Uncensored Mode: Return full raw creative text without any redactions
    if (this.isUncensored()) {
      return html;
    }

    const terms = this.allSensitiveTerms();
    if (terms.length === 0) return html;

    const style = this.redactionStyle();
    const escapedTerms = terms
      .map(t => t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .filter(Boolean)
      .join('|');
    
    if (!escapedTerms) return html;
    const regex = new RegExp(`\\b(${escapedTerms})\\b`, 'gi');

    return html.replace(/(>|^)([^<]+)(<|$)/g, (match, prefix, text, suffix) => {
      const replacedText = text.replace(regex, (word: string) => {
        if (style === 'blackbar' || style === 'blackout') {
          return `<span class="censored-blackbar" title="Censored term: Click to reveal" onclick="this.classList.toggle('unredacted')">${'█'.repeat(Math.max(4, word.length))}</span>`;
        } else if (style === 'blur') {
          return `<span class="censored-blur" title="Censored term: Click to reveal" onclick="this.classList.toggle('unredacted')">${word}</span>`;
        } else if (style === 'asterisks') {
          return `<span class="censored-spoiler" title="Censored term: Click to reveal" onclick="this.classList.toggle('unredacted')">${'*'.repeat(Math.max(3, word.length))}</span>`;
        } else if (style === 'redact_pill') {
          return `<span class="censored-pill" title="Censored term: Click to reveal" onclick="this.classList.toggle('unredacted')">[REDACTED]</span>`;
        } else {
          return `<span class="censored-spoiler" title="Censored term: Click to reveal" onclick="this.classList.toggle('unredacted')">${word}</span>`;
        }
      });
      return prefix + replacedText + suffix;
    });
  }

  toggleDocumentCensorship(forced?: boolean) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const next = forced !== undefined ? forced : !doc.isUncensored;
      return { ...doc, isUncensored: next, lastModified: Date.now() };
    });
  }

  toggleCensorshipMode(forced?: boolean) {
    this.toggleDocumentCensorship(forced);
  }

  toggleProcessingMode(forced?: boolean) {
    this.toggleDocumentCensorship(forced);
  }

  setProcessingMode(mode: 'filtered' | 'unfiltered') {
    this.toggleDocumentCensorship(mode === 'unfiltered');
  }

  setDocumentType(type: string): void {
    const isMature = type === 'novel_nsfw';
    this.currentDoc.update(doc => {
      if (!doc) return null;
      return {
        ...doc,
        documentType: type,
        isUncensored: isMature ? true : doc.isUncensored,
        lastModified: Date.now()
      };
    });
  }

  setRedactionStyle(style: 'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill') {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const config = doc.censorshipConfig || { redactionStyle: 'spoiler', customBlacklist: [] };
      return {
        ...doc,
        censorshipConfig: { ...config, redactionStyle: style },
        lastModified: Date.now()
      };
    });
  }

  setCensorshipRedactionStyle(style: 'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill') {
    this.setRedactionStyle(style);
  }

  addCustomBlacklistTerm(term: string) {
    const clean = term.trim().toLowerCase();
    if (!clean) return;
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const config = doc.censorshipConfig || { redactionStyle: 'spoiler', customBlacklist: [] };
      const currentList = config.customBlacklist || [];
      if (currentList.includes(clean)) return doc;
      return {
        ...doc,
        censorshipConfig: {
          ...config,
          customBlacklist: [...currentList, clean]
        },
        lastModified: Date.now()
      };
    });
  }

  removeCustomBlacklistTerm(term: string) {
    const clean = term.trim().toLowerCase();
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const config = doc.censorshipConfig || { redactionStyle: 'spoiler', customBlacklist: [] };
      return {
        ...doc,
        censorshipConfig: {
          ...config,
          customBlacklist: (config.customBlacklist || []).filter(t => t.toLowerCase() !== clean)
        },
        lastModified: Date.now()
      };
    });
  }

  cleanSanitizeActiveChapter() {
    const content = this.activeChapterContent();
    if (!content) return;
    const terms = this.allSensitiveTerms();
    if (terms.length === 0) return;

    const escapedTerms = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const regex = new RegExp(`\\b(${escapedTerms})\\b`, 'gi');
    const cleaned = content.replace(/(>|^)([^<]+)(<|$)/g, (match, prefix, text, suffix) => {
      const replacedText = text.replace(regex, (word: string) => `[${word[0]}***]`);
      return prefix + replacedText + suffix;
    });
    this.updateActiveChapterContent(cleaned);
  }

  cleanSanitizeWholeDocument() {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const terms = this.allSensitiveTerms();
      if (terms.length === 0) return doc;
      const escapedTerms = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      const regex = new RegExp(`\\b(${escapedTerms})\\b`, 'gi');

      const cleanedChapters = doc.chapters.map(c => {
        const cleaned = c.content.replace(/(>|^)([^<]+)(<|$)/g, (match, prefix, text, suffix) => {
          const replacedText = text.replace(regex, (word: string) => `[${word[0]}***]`);
          return prefix + replacedText + suffix;
        });
        return { ...c, content: cleaned, lastModified: Date.now() };
      });

      return { ...doc, chapters: cleanedChapters, lastModified: Date.now() };
    });
  }

  updateGoals(documentTarget: number, dailyTarget: number) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const goals: WritingGoals = {
        ...(doc.goals || {
          wordsWrittenToday: 0,
          lastActiveDate: new Date().toISOString().split('T')[0],
          currentStreak: 1
        }),
        documentTarget,
        dailyTarget
      };
      return { ...doc, goals, lastModified: Date.now() };
    });
  }

  recordWordCountSnapshot() {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const currentCount = this.wordCount();
      const history = [...(doc.wordCountHistory || [])];
      
      const newPoint: WordCountHistoryPoint = {
        timestamp: Date.now(),
        wordCount: currentCount,
        chapterTitle: this.activeChapterTitle()
      };
      
      const updatedHistory = [...history, newPoint].slice(-30);
      return { ...doc, wordCountHistory: updatedHistory, lastModified: Date.now() };
    });
  }

  // --- Chapter Management ---

  selectChapter(id: string) {
      this.activeChapterId.set(id);
  }
  
  selectNextChapter() {
      const chapters = this.chapters();
      const currentId = this.activeChapterId();
      const idx = chapters.findIndex(c => c.id === currentId);
      if (idx !== -1 && idx < chapters.length - 1) {
          this.selectChapter(chapters[idx + 1].id);
      }
  }

  selectPrevChapter() {
      const chapters = this.chapters();
      const currentId = this.activeChapterId();
      const idx = chapters.findIndex(c => c.id === currentId);
      if (idx > 0) {
          this.selectChapter(chapters[idx - 1].id);
      }
  }

  addChapter() {
      const newChapter: Chapter = {
          id: crypto.randomUUID(),
          title: `Chapter ${this.chapters().length + 1}`,
          content: `<p>Start writing chapter ${this.chapters().length + 1}...</p>`,
          lastModified: Date.now()
      };
      
      this.currentDoc.update(doc => {
          if (!doc) return null;
          return { ...doc, chapters: [...doc.chapters, newChapter], lastModified: Date.now() };
      });
      this.activeChapterId.set(newChapter.id);
  }

  deleteChapter(id: string): { deletedCount: number; resetToBlank: boolean } {
      return this.deleteChapters([id]);
  }

  deleteChapters(ids: string[]): { deletedCount: number; resetToBlank: boolean } {
      const doc = this.currentDoc();
      if (!doc || !ids || ids.length === 0) {
          return { deletedCount: 0, resetToBlank: false };
      }

      const idSet = new Set(ids);
      const originalChapters = doc.chapters || [];
      const deletedCount = originalChapters.filter(c => idSet.has(c.id)).length;
      if (deletedCount === 0) {
          return { deletedCount: 0, resetToBlank: false };
      }

      const activeId = this.activeChapterId();
      const activeIdx = originalChapters.findIndex(c => c.id === activeId);
      const remaining = originalChapters.filter(c => !idSet.has(c.id));

      let nextChapters = remaining;
      let nextActiveId: string | null = activeId;
      let resetToBlank = false;

      if (remaining.length === 0) {
          const blankChapter: Chapter = {
              id: crypto.randomUUID(),
              title: 'Chapter 1',
              content: '<p>Start writing here...</p>',
              lastModified: Date.now()
          };
          nextChapters = [blankChapter];
          nextActiveId = blankChapter.id;
          resetToBlank = true;
      } else if (!activeId || idSet.has(activeId)) {
          const fallbackIdx = activeIdx >= 0 ? Math.min(activeIdx, remaining.length - 1) : 0;
          nextActiveId = remaining[fallbackIdx].id;
      }

      this.currentDoc.update(d => {
          if (!d) return null;
          return { ...d, chapters: nextChapters, lastModified: Date.now() };
      });

      if (nextActiveId) {
          this.activeChapterId.set(nextActiveId);
      }

      return { deletedCount, resetToBlank };
  }

  updateActiveChapterContent(content: string) {
    const id = this.activeChapterId();
    const doc = this.currentDoc();
    if (!id || !doc) return;
    this.updateChapterContent(doc.id, id, content);
  }

  updateChapterContent(docId: string, chapterId: string, content: string) {
    const currentDoc = this.currentDoc();
    if (!currentDoc || currentDoc.id !== docId || !chapterId) return;

    this.currentDoc.update(doc => {
      if (!doc || doc.id !== docId) return doc;
      let chapterTitle = 'Chapter';
      const newChapters = doc.chapters.map(c => {
        if (c.id === chapterId) {
          chapterTitle = c.title;
          return { ...c, content, lastModified: Date.now() };
        }
        return c;
      });

      this.historyService.queueAutoMilestone({
        documentId: doc.id,
        chapterId,
        title: doc.title,
        chapterTitle,
        content
      });

      return { ...doc, chapters: newChapters, lastModified: Date.now() };
    });
  }

  applyBatchChapterContentUpdates(updates: { chapterId: string; content: string }[]) {
    const currentDoc = this.currentDoc();
    if (!currentDoc || !updates || updates.length === 0) return;

    const patchMap = new Map(updates.map(u => [u.chapterId, u.content]));
    const now = Date.now();

    this.currentDoc.update(doc => {
      if (!doc || doc.id !== currentDoc.id) return doc;
      let changed = false;
      const newChapters = doc.chapters.map(c => {
        const nextContent = patchMap.get(c.id);
        if (nextContent !== undefined && nextContent !== c.content) {
          changed = true;
          this.historyService.queueAutoMilestone({
            documentId: doc.id,
            chapterId: c.id,
            title: doc.title,
            chapterTitle: c.title,
            content: nextContent
          });
          return { ...c, content: nextContent, lastModified: now };
        }
        return c;
      });
      return changed ? { ...doc, chapters: newChapters, lastModified: now } : doc;
    });
  }

  async restoreChapterSnapshot(snapshot: DocumentSnapshot): Promise<boolean> {
    const doc = this.currentDoc();
    if (!doc) return false;

    const currentContent = this.activeChapterContent();
    const currentChapter = this.activeChapter();

    // Take safety snapshot of current state before rollback
    if (currentContent && currentChapter) {
      await this.historyService.createSnapshot({
        documentId: doc.id,
        chapterId: currentChapter.id,
        title: doc.title,
        chapterTitle: currentChapter.title,
        content: currentContent,
        type: 'manual_named',
        name: `Pre-restore checkpoint (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
      });
    }

    // Apply restored content to target chapter or active chapter
    const targetChapterId = snapshot.chapterId || this.activeChapterId();
    if (!targetChapterId) return false;

    this.currentDoc.update(d => {
      if (!d) return null;
      const updatedChapters = d.chapters.map(c => {
        if (c.id === targetChapterId) {
          return { ...c, content: snapshot.content, lastModified: Date.now() };
        }
        return c;
      });
      return { ...d, chapters: updatedChapters, lastModified: Date.now() };
    });

    return true;
  }

  forkSnapshotAsDocument(snapshot: DocumentSnapshot): Document {
    const newDocId = crypto.randomUUID();
    const newChapterId = crypto.randomUUID();
    const forkedChapter: Chapter = {
      id: newChapterId,
      title: snapshot.chapterTitle || 'Chapter 1',
      content: snapshot.content,
      lastModified: Date.now()
    };
    const forkedDoc: Document = {
      id: newDocId,
      title: `${snapshot.title || 'Manuscript'} (Fork from ${snapshot.name || 'Snapshot'})`,
      lastModified: Date.now(),
      chapters: [forkedChapter],
      chatSessions: [],
      wordCountHistory: [
        { timestamp: Date.now(), wordCount: snapshot.wordCount, chapterTitle: forkedChapter.title }
      ],
      isUncensored: this.isUncensored()
    };

    this.documents.update(docs => [forkedDoc, ...docs]);
    this.selectDocument(newDocId);
    return forkedDoc;
  }
  
  updateActiveChapterTitle(title: string) {
      const id = this.activeChapterId();
      if (!id) return;
      this.updateChapterTitle(id, title);
  }

  updateChapterTitle(chapterId: string, title: string) {
      if (!chapterId) return;
      this.currentDoc.update(doc => {
          if (!doc) return null;
          const newChapters = doc.chapters.map(c => c.id === chapterId ? { ...c, title, lastModified: Date.now() } : c);
          return { ...doc, chapters: newChapters, lastModified: Date.now() };
      });
  }

  getChapterWordCount(chapter: Chapter | null | undefined): number {
    if (!chapter?.content) return 0;
    const clean = chapter.content.replace(/<[^>]*>/g, ' ').trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
  }

  reorderChapters(fromIndex: number, toIndex: number) {
    this.currentDoc.update(doc => {
      if (!doc || !doc.chapters || doc.chapters.length < 2) return doc;
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= doc.chapters.length || toIndex >= doc.chapters.length || fromIndex === toIndex) {
        return doc;
      }
      const next = [...doc.chapters];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...doc, chapters: next, lastModified: Date.now() };
    });
  }

  splitChapter(chapterId: string, beforeHtml: string, afterHtml: string, newTitle?: string): Chapter | null {
    const doc = this.currentDoc();
    if (!doc) return null;
    const idx = doc.chapters.findIndex(c => c.id === chapterId);
    if (idx === -1) return null;

    const cleanBefore = beforeHtml?.trim() ? beforeHtml : '<p></p>';
    const cleanAfter = afterHtml?.trim() ? afterHtml : '<p></p>';
    const source = doc.chapters[idx];
    const nextChapter: Chapter = {
      id: crypto.randomUUID(),
      title: newTitle?.trim() || `${source.title || 'Chapter'} (Part 2)`,
      content: cleanAfter,
      lastModified: Date.now(),
      status: source.status || 'draft'
    };

    this.currentDoc.update(d => {
      if (!d) return null;
      const chapters = [...d.chapters];
      chapters[idx] = { ...chapters[idx], content: cleanBefore, lastModified: Date.now() };
      chapters.splice(idx + 1, 0, nextChapter);
      return { ...d, chapters, lastModified: Date.now() };
    });
    this.activeChapterId.set(nextChapter.id);
    return nextChapter;
  }

  mergeChapterWithNext(chapterId: string): boolean {
    const doc = this.currentDoc();
    if (!doc) return false;
    const idx = doc.chapters.findIndex(c => c.id === chapterId);
    if (idx === -1 || idx >= doc.chapters.length - 1) return false;

    const first = doc.chapters[idx];
    const second = doc.chapters[idx + 1];
    const mergedContent = [first.content || '', '<hr />', second.content || ''].filter(Boolean).join('');
    const mergedSynopsis = [first.synopsis || '', second.synopsis || ''].filter(Boolean).join(' ').trim();
    const mergedBeats = [...(first.beats || []), ...(second.beats || [])];
    const mergedComments = [...(first.comments || []), ...(second.comments || [])];

    const updatedFirst: Chapter = {
      ...first,
      content: mergedContent,
      synopsis: mergedSynopsis || undefined,
      beats: mergedBeats.length > 0 ? mergedBeats : undefined,
      comments: mergedComments.length > 0 ? mergedComments : undefined,
      lastModified: Date.now()
    };

    this.currentDoc.update(d => {
      if (!d) return null;
      const chapters = [...d.chapters];
      chapters.splice(idx, 2, updatedFirst);
      return { ...d, chapters, lastModified: Date.now() };
    });
    this.activeChapterId.set(updatedFirst.id);
    return true;
  }

  updateChapterMeta(
    chapterId: string,
    patch: Partial<Pick<Chapter, 'title' | 'status' | 'synopsis' | 'beats' | 'wordTarget'>>
  ) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const chapters = doc.chapters.map(c =>
        c.id === chapterId ? { ...c, ...patch, lastModified: Date.now() } : c
      );
      return { ...doc, chapters, lastModified: Date.now() };
    });
  }

  addChapterComment(chapterId: string, anchorText: string, note: string): MarginComment | null {
    const cleanNote = note.trim();
    if (!cleanNote) return null;
    const comment: MarginComment = {
      id: `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      anchorText: anchorText.trim().slice(0, 140),
      note: cleanNote,
      resolved: false,
      createdAt: Date.now()
    };
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const chapters = doc.chapters.map(c =>
        c.id === chapterId
          ? { ...c, comments: [comment, ...(c.comments || [])], lastModified: Date.now() }
          : c
      );
      return { ...doc, chapters, lastModified: Date.now() };
    });
    return comment;
  }

  toggleResolveComment(chapterId: string, commentId: string) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const chapters = doc.chapters.map(c => {
        if (c.id !== chapterId) return c;
        return {
          ...c,
          comments: (c.comments || []).map(cm =>
            cm.id === commentId ? { ...cm, resolved: !cm.resolved } : cm
          ),
          lastModified: Date.now()
        };
      });
      return { ...doc, chapters, lastModified: Date.now() };
    });
  }

  removeChapterComment(chapterId: string, commentId: string) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const chapters = doc.chapters.map(c => {
        if (c.id !== chapterId) return c;
        return {
          ...c,
          comments: (c.comments || []).filter(cm => cm.id !== commentId),
          lastModified: Date.now()
        };
      });
      return { ...doc, chapters, lastModified: Date.now() };
    });
  }

  updateFrontMatter(patch: Partial<BookFrontMatter>) {
    this.currentDoc.update(doc => {
      if (!doc) return null;
      const next: BookFrontMatter = { ...(doc.frontMatter || {}), ...patch };
      return { ...doc, frontMatter: next, lastModified: Date.now() };
    });
  }

  // --- Chat ---

  createChatSession(): ChatSession | null {
      const doc = this.currentDoc();
      if (!doc) return null;

      const newSession: ChatSession = {
          id: crypto.randomUUID(),
          title: 'New Chat',
          messages: [{role: 'model', text: 'How can I help you with this document today?'}],
          timestamp: Date.now()
      };

      this.currentDoc.update(d => {
          if (!d) return null;
          return { ...d, chatSessions: [newSession, ...(d.chatSessions || [])] };
      });
      this.activeSessionId.set(newSession.id);
      return newSession;
  }

  ensureActiveSession(): string | null {
      const current = this.activeSession();
      if (current) return current.id;
      const sessions = this.sessions();
      if (sessions.length > 0) {
          this.activeSessionId.set(sessions[0].id);
          return sessions[0].id;
      }
      const created = this.createChatSession();
      return created?.id || null;
  }

  selectChatSession(sessionId: string) {
      this.activeSessionId.set(sessionId);
  }

  deleteChatSession(sessionId: string) {
      const doc = this.currentDoc();
      if (!doc) return;
      
      this.currentDoc.update(d => {
          if (!d) return null;
          const newSessions = (d.chatSessions || []).filter(s => s.id !== sessionId);
          return { ...d, chatSessions: newSessions };
      });
      
      if (this.activeSessionId() === sessionId) {
          const sessions = this.sessions();
          if (sessions.length > 0) {
              this.activeSessionId.set(sessions[0].id);
          } else {
              this.createChatSession(); 
          }
      }
  }

  updateActiveSessionMessages(messages: ChatMessage[]) {
      const sessionId = this.activeSessionId() || this.ensureActiveSession();
      if (!sessionId) return;
      
      this.currentDoc.update(d => {
          if (!d) return null;
          const sessions = [...(d.chatSessions || [])];
          const index = sessions.findIndex(s => s.id === sessionId);
          if (index !== -1) {
              sessions[index] = { ...sessions[index], messages, timestamp: Date.now() };
          }
          return { ...d, chatSessions: sessions };
      });
  }

  // --- Export ---
  
  async downloadDocument(format: 'html' | 'txt' | 'markdown' | 'json' | 'epub' | 'pdf', options?: { respectRedactions?: boolean; orientation?: 'portrait' | 'landscape' }) {
     const doc = this.currentDoc();
     if (!doc) return;

     const shouldRedact = options?.respectRedactions !== undefined ? options.respectRedactions : !this.isUncensored();
     const style = this.redactionStyle();

     if (format === 'epub') {
         await this.exportEpub(doc, shouldRedact);
         return;
     }

     if (format === 'pdf') {
       const { jsPDF } = await import('jspdf');
       const pdf = new jsPDF({
         orientation: options?.orientation || 'portrait',
         unit: 'pt',
         format: 'letter'
       });
       const margin = 54;
       const pageWidth = pdf.internal.pageSize.getWidth();
       const printableWidth = pageWidth - (margin * 2);
       let currentY = margin;

       pdf.setFont('times', 'bold');
       pdf.setFontSize(22);
       const titleLines = pdf.splitTextToSize(doc.title || 'Untitled', printableWidth);
       pdf.text(titleLines, margin, currentY + 16);
       currentY += (titleLines.length * 26) + 20;

       for (let i = 0; i < doc.chapters.length; i++) {
         const ch = doc.chapters[i];
         if (i > 0) {
           pdf.addPage();
           currentY = margin + 20;
         }
         pdf.setFont('times', 'bold');
         pdf.setFontSize(15);
         pdf.text(ch.title || `Chapter ${i + 1}`, margin, currentY);
         currentY += 22;

         let raw = ch.content || '';
         if (shouldRedact) {
           raw = this.redactHtml(raw);
         }
         const div = document.createElement('div');
         div.innerHTML = raw.replace(/<\/p>/gi, '\n\n').replace(/<br\s*[\/]?>/gi, '\n');
         const text = (div.textContent || '').trim();
         
         pdf.setFont('times', 'normal');
         pdf.setFontSize(11);
         const paragraphs = text.split('\n\n').filter(p => p.trim().length > 0);
         for (const p of paragraphs) {
           const lines = pdf.splitTextToSize(p, printableWidth);
           for (const line of lines) {
             if (currentY > pdf.internal.pageSize.getHeight() - margin - 30) {
               pdf.addPage();
               currentY = margin + 20;
               pdf.setFont('times', 'normal');
               pdf.setFontSize(11);
             }
             pdf.text(line, margin, currentY);
             currentY += 15;
           }
           currentY += 6;
         }
       }

       pdf.save(`${(doc.title || 'Untitled').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.pdf`);
       return;
     }
     
     // Join all chapters for other formats
     let fullContent = doc.chapters.map(c => {
       const raw = c.content || '';
       return shouldRedact ? this.redactHtml(raw) : raw;
     }).join('\n\n<hr class="chapter-break" />\n\n');
     
     if (format === 'txt') {
         const div = document.createElement('div');
         div.innerHTML = fullContent;
         let text = div.textContent || '';
         if (shouldRedact) {
           const terms = this.allSensitiveTerms();
           if (terms.length > 0) {
             const escaped = terms.map(t => t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|');
             if (escaped) {
               const regex = new RegExp(`\\b(${escaped})\\b`, 'gi');
               text = text.replace(regex, (m: string) => {
                 if (style === 'blackbar' || style === 'blackout') return '█'.repeat(Math.max(4, m.length));
                 if (style === 'asterisks') return '*'.repeat(Math.max(3, m.length));
                 return '[REDACTED]';
               });
             }
           }
         }
         fullContent = text;
     } else if (format === 'markdown') {
        let md = fullContent
           .replace(/<h1>(.*?)<\/h1>/g, '# $1\n\n')
           .replace(/<h2>(.*?)<\/h2>/g, '## $1\n\n')
           .replace(/<p>(.*?)<\/p>/g, '$1\n\n')
           .replace(/<[^>]*>/g, '');
        if (shouldRedact) {
          const terms = this.allSensitiveTerms();
          if (terms.length > 0) {
            const escaped = terms.map(t => t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|');
            if (escaped) {
              const regex = new RegExp(`\\b(${escaped})\\b`, 'gi');
              md = md.replace(regex, (m: string) => {
                if (style === 'blackbar' || style === 'blackout') return '█'.repeat(Math.max(4, m.length));
                if (style === 'asterisks') return '*'.repeat(Math.max(3, m.length));
                return '[REDACTED]';
              });
            }
          }
        }
        fullContent = md;
     }

     const mime = format === 'json' ? 'application/json' : (format === 'txt' ? 'text/plain' : 'text/html');
     const ext = format === 'markdown' ? 'md' : format;
     
     const finalData = format === 'json' ? JSON.stringify(doc, null, 2) : fullContent;

     const blob = new Blob([finalData], { type: mime });
     const url = URL.createObjectURL(blob);
     const a = document.createElement('a');
     a.href = url;
     a.download = `${(doc.title || 'Untitled').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.${ext}`;
     a.click();
     URL.revokeObjectURL(url);
  }

  private async exportEpub(doc: Document, shouldRedact = false) {
      const zip = new JSZip();
      
      // 1. mimetype
      zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
      
      // 2. META-INF
      zip.file("META-INF/container.xml", `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
   <rootfiles>
      <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
   </rootfiles>
</container>`);

      // 3. Content
      let manifest = '';
      let spine = '';
      let tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${doc.id}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${doc.title || 'Untitled'}</text></docTitle>
  <navMap>`;

      doc.chapters.forEach((chapter, i) => {
          const filename = `chapter${i+1}.xhtml`;
          const xhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>${chapter.title}</title>
  <style>
    body { font-family: serif; line-height: 1.6; margin: 2em; }
    h1 { text-align: center; margin-bottom: 2em; }
  </style>
</head>
<body>
  ${shouldRedact ? this.redactHtml(chapter.content) : chapter.content}
</body>
</html>`;
          
          zip.file(`OEBPS/${filename}`, xhtml);
          
          manifest += `<item id="ch${i+1}" href="${filename}" media-type="application/xhtml+xml"/>\n`;
          spine += `<itemref idref="ch${i+1}"/>\n`;
          
          tocNcx += `
    <navPoint id="navPoint-${i+1}" playOrder="${i+1}">
      <navLabel><text>${chapter.title}</text></navLabel>
      <content src="${filename}"/>
    </navPoint>`;
      });

      tocNcx += `\n  </navMap>\n</ncx>`;
      zip.file("OEBPS/toc.ncx", tocNcx);

      const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${doc.title || 'Untitled'}</dc:title>
    <dc:language>en</dc:language>
    <dc:identifier id="BookId">${doc.id}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${manifest}
  </manifest>
  <spine toc="ncx">
    ${spine}
  </spine>
</package>`;

      zip.file("OEBPS/content.opf", opf);

      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(doc.title || 'Untitled').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.epub`;
      a.click();
      URL.revokeObjectURL(url);
  }

  /**
   * Restores vault documents from a backup payload
   */
  async restoreVault(restoredDocs: Document[], mode: 'merge' | 'replace'): Promise<void> {
    if (!restoredDocs || restoredDocs.length === 0) return;

    const normalizedDocs = restoredDocs.map((d) => ({
      ...d,
      chapters: (d.chapters || []).map((ch) => ({
        ...ch,
        content: stripLeadingDuplicateChapterTitle(ch.content || '', ch.title || '')
      }))
    }));

    if (mode === 'replace') {
      // Delete existing documents
      const current = this.documents();
      for (const d of current) {
        await this.storage.deleteDocument(d.id);
      }
      // Save all restored documents
      for (const d of normalizedDocs) {
        await this.storage.saveDocument(d);
      }
      this.documents.set(normalizedDocs);
      if (normalizedDocs.length > 0) {
        this.selectDocument(normalizedDocs[0].id);
      }
    } else {
      // Merge mode
      const existing = [...this.documents()];
      const existingMap = new Map(existing.map(d => [d.id, d]));

      for (const d of normalizedDocs) {
        if (existingMap.has(d.id)) {
          // If already exists, generate a new ID or replace if newer
          const existingDoc = existingMap.get(d.id)!;
          if (d.lastModified > existingDoc.lastModified) {
            existingMap.set(d.id, d);
            await this.storage.saveDocument(d);
          } else {
            // Keep local newer, or add as copy if titles differ
            const copyDoc: Document = {
              ...d,
              id: crypto.randomUUID(),
              title: `${d.title} (Restored Copy)`
            };
            existingMap.set(copyDoc.id, copyDoc);
            await this.storage.saveDocument(copyDoc);
          }
        } else {
          existingMap.set(d.id, d);
          await this.storage.saveDocument(d);
        }
      }

      const merged = Array.from(existingMap.values());
      this.documents.set(merged);
      if (normalizedDocs.length > 0) {
        this.selectDocument(normalizedDocs[0].id);
      }
    }
  }
}
