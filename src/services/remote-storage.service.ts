import { Injectable, inject, signal } from '@angular/core';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { handleFirestoreError, OperationType, resolveFirebaseContext } from '../firebase';
import { CensorshipConfig, Chapter, Document, WritingGoals } from './storage.service';
import { StorageProviderService } from './storage-provider.service';
import { VaultContextService } from './vault-context.service';

export type RemoteSyncStatus = 'idle' | 'syncing' | 'synced' | 'paused' | 'capped' | 'error' | 'offline';

const MAX_TITLE_LEN = 300;
const MAX_CHAPTER_CONTENT_LEN = 700000;
const MAX_DOC_TYPE_LEN = 64;
const MAX_BLACKLIST_ITEMS = 200;
const MAX_BLACKLIST_TERM_LEN = 100;
const MAX_CHAPTERS = 500;
const VALID_REDACTION_STYLES: ReadonlySet<CensorshipConfig['redactionStyle']> = new Set([
  'blackout',
  'blackbar',
  'blur',
  'spoiler',
  'asterisks',
  'redact_pill'
]);

@Injectable({
  providedIn: 'root'
})
export class RemoteStorageService {
  private storageProvider = inject(StorageProviderService);
  private vaultContext = inject(VaultContextService);

  readonly syncStatus = signal<RemoteSyncStatus>('idle');
  readonly lastSyncAt = signal<Date | null>(null);
  readonly lastSyncError = signal<string | null>(null);
  readonly writeLimitNotice = signal<string | null>(null);
  readonly remoteDocIds = signal<Set<string>>(new Set());

  // Cache of last synced state per user/doc to eliminate redundant writes
  private syncedDocSignatures = new Map<string, string>();
  private syncedChapterSignatures = new Map<string, Map<string, string>>();
  private knownRemoteDocs = new Set<string>();
  private lastWriteTimestamps = new Map<string, number>();

  clearSessionCache() {
    this.syncedDocSignatures.clear();
    this.syncedChapterSignatures.clear();
    this.knownRemoteDocs.clear();
    this.lastWriteTimestamps.clear();
    this.remoteDocIds.set(new Set());
    this.syncStatus.set('idle');
    this.lastSyncAt.set(null);
    this.lastSyncError.set(null);
    this.writeLimitNotice.set(null);
  }

  private async getFirebase() {
    const cfg = this.storageProvider.config();
    return resolveFirebaseContext(cfg.provider === 'custom_firebase', cfg.customFirebaseConfig);
  }

  private sanitizeId(raw: string): string {
    const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    return cleaned.length > 0 ? cleaned : crypto.randomUUID();
  }

  private clampTitle(title: string | undefined, fallback: string): string {
    const trimmed = (title || '').trim();
    const value = trimmed.length > 0 ? trimmed : fallback;
    return value.slice(0, MAX_TITLE_LEN);
  }

  private clampContent(content: string | undefined): string {
    const text = typeof content === 'string' ? content : '';
    return text.length > MAX_CHAPTER_CONTENT_LEN ? text.slice(0, MAX_CHAPTER_CONTENT_LEN) : text;
  }

  private sanitizeGoals(goals?: WritingGoals): WritingGoals {
    const today = new Date().toISOString().split('T')[0];
    return {
      documentTarget: Math.min(10000000, Math.max(0, Number(goals?.documentTarget ?? 3000) || 0)),
      dailyTarget: Math.min(1000000, Math.max(0, Number(goals?.dailyTarget ?? 500) || 0)),
      wordsWrittenToday: Math.min(1000000, Math.max(0, Number(goals?.wordsWrittenToday ?? 0) || 0)),
      lastActiveDate: (goals?.lastActiveDate || today).slice(0, 32),
      currentStreak: Math.min(100000, Math.max(0, Number(goals?.currentStreak ?? 1) || 0))
    };
  }

  private sanitizeBlacklist(list?: string[]): string[] {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_BLACKLIST_ITEMS)
      .map(item => item.trim().slice(0, MAX_BLACKLIST_TERM_LEN));
  }

  private sanitizeRedactionStyle(style?: string): CensorshipConfig['redactionStyle'] {
    if (style && VALID_REDACTION_STYLES.has(style as CensorshipConfig['redactionStyle'])) {
      return style as CensorshipConfig['redactionStyle'];
    }
    return 'spoiler';
  }

  private hashString(str: string): string {
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  private computeDocMetaSignature(docData: Document, chapterOrder: string[]): string {
    const blacklist = this.sanitizeBlacklist(docData.censorshipConfig?.customBlacklist).join(',');
    const goals = this.sanitizeGoals(docData.goals);
    return [
      this.clampTitle(docData.title, 'Untitled Book'),
      docData.documentType || '',
      String(!!docData.isUncensored),
      this.sanitizeRedactionStyle(docData.censorshipConfig?.redactionStyle),
      blacklist,
      `${goals.documentTarget}:${goals.dailyTarget}:${goals.wordsWrittenToday}:${goals.lastActiveDate}:${goals.currentStreak}`,
      chapterOrder.join(',')
    ].join('|');
  }

  private computeChapterSignature(ch: Chapter, orderIndex: number): string {
    const title = this.clampTitle(ch.title, `Chapter ${orderIndex + 1}`);
    const content = this.clampContent(ch.content);
    return `${orderIndex}:${title}:${content.length}:${this.hashString(content)}`;
  }

  async ensureUserPrivateProfile(user: User): Promise<void> {
    if (!this.storageProvider.isFirebaseProvider()) return;
    if (this.storageProvider.isCustomFirebase() && !this.storageProvider.hasValidCustomFirebaseConfig()) return;

    const { db, auth } = await this.getFirebase();
    const uid = this.sanitizeId(user.uid);
    const profilePath = `users/${uid}/private/profile`;
    const profileRef = doc(db, 'users', uid, 'private', 'profile');

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Eloqui Writer')
      .trim()
      .slice(0, 120);
    const email = (user.email || 'unknown@eloqui.app').trim().slice(0, 254);
    const photoURL =
      user.photoURL && user.photoURL.trim().length > 0
        ? user.photoURL.trim().slice(0, 500)
        : undefined;

    let existingSnap;
    try {
      existingSnap = await getDoc(profileRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath, auth);
    }

    if (!existingSnap.exists()) {
      const check = this.storageProvider.canPerformManualFirebaseWrite();
      if (!check.allowed) return;

      const payload: Record<string, unknown> = {
        uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (photoURL) {
        payload['photoURL'] = photoURL;
      }
      try {
        await setDoc(profileRef, payload);
        this.storageProvider.recordFirebaseWriteOps(1);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, profilePath, auth);
      }
    } else {
      const data = existingSnap.data();
      const changed =
        data?.['displayName'] !== displayName ||
        data?.['email'] !== email ||
        (photoURL || undefined) !== (data?.['photoURL'] || undefined);

      if (changed) {
        const updatePayload: Record<string, unknown> = {
          displayName,
          email,
          updatedAt: serverTimestamp()
        };
        if (photoURL) {
          updatePayload['photoURL'] = photoURL;
        }
        try {
          await updateDoc(profileRef, updatePayload);
          this.storageProvider.recordFirebaseWriteOps(1);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, profilePath, auth);
        }
      }
    }
  }

  async fetchUserDocuments(uid: string): Promise<Document[]> {
    if (!this.storageProvider.isFirebaseProvider()) return [];
    const startEpoch = this.vaultContext.sessionEpoch();
    const { db, auth } = await this.getFirebase();
    const cleanUid = this.sanitizeId(uid);
    const docsPath = `users/${cleanUid}/documents`;
    if (startEpoch !== this.vaultContext.sessionEpoch()) return [];

    this.syncStatus.set('syncing');
    this.lastSyncError.set(null);

    try {
      const docsQuery = query(
        collection(db, 'users', cleanUid, 'documents'),
        where('ownerId', '==', cleanUid),
        limit(50)
      );

      let docSnapshots;
      try {
        docSnapshots = await getDocs(docsQuery);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, docsPath, auth);
      }
      if (startEpoch !== this.vaultContext.sessionEpoch()) return [];

      const loadedDocs: Document[] = [];
      const fetchedIds = new Set<string>();
      const stagedDocSigs = new Map<string, string>();
      const stagedChapterSigs = new Map<string, Map<string, string>>();

      for (const dSnap of docSnapshots.docs) {
        if (startEpoch !== this.vaultContext.sessionEpoch()) return [];
        const raw = dSnap.data();
        const docId = this.sanitizeId(dSnap.id);
        fetchedIds.add(docId);

        const chaptersPath = `users/${cleanUid}/documents/${docId}/chapters`;
        const chaptersQuery = query(
          collection(db, 'users', cleanUid, 'documents', docId, 'chapters'),
          where('ownerId', '==', cleanUid),
          where('docId', '==', docId),
          limit(250)
        );

        let chapterSnapshots;
        try {
          chapterSnapshots = await getDocs(chaptersQuery);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, chaptersPath, auth);
        }
        if (startEpoch !== this.vaultContext.sessionEpoch()) return [];

        const chapterMap = new Map<string, Chapter>();
        const chSigMap = new Map<string, string>();

        const sortedChapterDocs = [...chapterSnapshots.docs].sort((a, b) => {
          const aIdx = typeof a.data()['orderIndex'] === 'number' ? a.data()['orderIndex'] : 0;
          const bIdx = typeof b.data()['orderIndex'] === 'number' ? b.data()['orderIndex'] : 0;
          return aIdx - bIdx;
        });

        sortedChapterDocs.forEach((cSnap, idx) => {
          const chRaw = cSnap.data();
          const chId = this.sanitizeId(cSnap.id);
          const ch: Chapter = {
            id: chId,
            title: typeof chRaw['title'] === 'string' ? chRaw['title'] : `Chapter ${idx + 1}`,
            content: typeof chRaw['content'] === 'string' ? chRaw['content'] : '<p></p>',
            lastModified:
              typeof chRaw['clientLastModified'] === 'number'
                ? chRaw['clientLastModified']
                : Date.now()
          };
          chapterMap.set(chId, ch);
          const orderIdx = typeof chRaw['orderIndex'] === 'number' ? chRaw['orderIndex'] : idx;
          chSigMap.set(chId, this.computeChapterSignature(ch, orderIdx));
        });

        const chapterOrder: string[] = Array.isArray(raw['chapterOrder'])
          ? raw['chapterOrder'].filter((id): id is string => typeof id === 'string')
          : [];

        const orderedChapters: Chapter[] = [];
        for (const chId of chapterOrder) {
          const found = chapterMap.get(chId);
          if (found) {
            orderedChapters.push(found);
            chapterMap.delete(chId);
          }
        }
        for (const leftover of chapterMap.values()) {
          orderedChapters.push(leftover);
        }

        if (orderedChapters.length === 0) {
          orderedChapters.push({
            id: crypto.randomUUID(),
            title: 'Chapter 1',
            content: '<p>Start writing here...</p>',
            lastModified: Date.now()
          });
        }

        const docObj: Document = {
          id: docId,
          title: typeof raw['title'] === 'string' ? raw['title'] : 'Untitled Book',
          lastModified:
            typeof raw['clientLastModified'] === 'number'
              ? raw['clientLastModified']
              : Date.now(),
          chapters: orderedChapters,
          isUncensored: Boolean(raw['isUncensored']),
          documentType: typeof raw['documentType'] === 'string' ? raw['documentType'] : undefined,
          censorshipConfig: {
            redactionStyle: this.sanitizeRedactionStyle(raw['redactionStyle']),
            customBlacklist: this.sanitizeBlacklist(raw['customBlacklist'])
          },
          goals: this.sanitizeGoals(raw['goals'])
        };

        stagedDocSigs.set(
          docId,
          this.computeDocMetaSignature(
            docObj,
            orderedChapters.map(c => c.id)
          )
        );
        stagedChapterSigs.set(docId, chSigMap);

        loadedDocs.push(docObj);
      }

      if (startEpoch !== this.vaultContext.sessionEpoch()) return [];

      loadedDocs.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));

      for (const docId of fetchedIds) {
        this.knownRemoteDocs.add(docId);
      }
      for (const [k, v] of stagedDocSigs.entries()) {
        this.syncedDocSignatures.set(k, v);
      }
      for (const [k, v] of stagedChapterSigs.entries()) {
        this.syncedChapterSignatures.set(k, v);
      }

      this.remoteDocIds.set(fetchedIds);
      this.syncStatus.set(
        this.storageProvider.config().firebaseSyncMode === 'manual_only' ? 'paused' : 'synced'
      );
      this.lastSyncAt.set(new Date());
      return loadedDocs;
    } catch (error) {
      if (startEpoch === this.vaultContext.sessionEpoch()) {
        this.syncStatus.set('error');
        this.lastSyncError.set(error instanceof Error ? error.message : 'Cloud fetch failed');
      }
      throw error;
    }
  }

  async saveRemoteDocument(
    uid: string,
    docData: Document,
    options?: { isManual?: boolean }
  ): Promise<{ written: boolean; opsCount: number; skippedReason?: string }> {
    const startEpoch = this.vaultContext.sessionEpoch();
    const isManual = !!options?.isManual;
    const permission = isManual
      ? this.storageProvider.canPerformManualFirebaseWrite()
      : this.storageProvider.canPerformAutoFirebaseWrite();

    if (!permission.allowed) {
      if (this.storageProvider.isDailyLimitReached() && !isManual) {
        this.syncStatus.set('capped');
        this.writeLimitNotice.set(permission.reason || 'Daily write limit reached');
      } else if (this.storageProvider.config().firebaseSyncMode === 'manual_only' && !isManual) {
        this.syncStatus.set('paused');
        this.writeLimitNotice.set(null);
      }
      return { written: false, opsCount: 0, skippedReason: permission.reason };
    }

    const cleanUid = this.sanitizeId(uid);
    const docId = this.sanitizeId(docData.id);

    // Enforce per-document cooldown for automatic writes to avoid bursty writes
    if (!isManual) {
      const minCooldownMs = this.storageProvider.config().minCooldownSeconds * 1000;
      const lastWrite = this.lastWriteTimestamps.get(docId) || 0;
      if (Date.now() - lastWrite < minCooldownMs) {
        return { written: false, opsCount: 0, skippedReason: 'Cooldown window active' };
      }
    }

    const { db, auth } = await this.getFirebase();
    if (startEpoch !== this.vaultContext.sessionEpoch()) {
      return { written: false, opsCount: 0, skippedReason: 'Session switched' };
    }
    const docPath = `users/${cleanUid}/documents/${docId}`;
    const docRef = doc(db, 'users', cleanUid, 'documents', docId);

    const chaptersInput = (docData.chapters || []).slice(0, MAX_CHAPTERS);
    const sanitizedChapters: Chapter[] =
      chaptersInput.length > 0
        ? chaptersInput.map((c, idx) => ({
            id: this.sanitizeId(c.id),
            title: this.clampTitle(c.title, `Chapter ${idx + 1}`),
            content: this.clampContent(c.content),
            lastModified: Number(c.lastModified) || Date.now()
          }))
        : [
            {
              id: crypto.randomUUID(),
              title: 'Chapter 1',
              content: '<p>Start writing here...</p>',
              lastModified: Date.now()
            }
          ];

    const chapterOrder = sanitizedChapters.map(c => c.id);
    const nextMetaSig = this.computeDocMetaSignature(docData, chapterOrder);
    const prevMetaSig = this.syncedDocSignatures.get(docId);
    const prevChSigs = this.syncedChapterSignatures.get(docId) || new Map<string, string>();

    const currentChIds = new Set(chapterOrder);
    const chaptersToDelete = Array.from(prevChSigs.keys()).filter(id => !currentChIds.has(id));
    const chaptersToWrite: { chapter: Chapter; orderIndex: number; isCreate: boolean; sig: string }[] = [];

    sanitizedChapters.forEach((ch, idx) => {
      const sig = this.computeChapterSignature(ch, idx);
      const prevSig = prevChSigs.get(ch.id);
      if (sig !== prevSig) {
        chaptersToWrite.push({
          chapter: ch,
          orderIndex: idx,
          isCreate: !prevSig,
          sig
        });
      }
    });

    const isKnownRemote = this.knownRemoteDocs.has(docId);
    if (
      isKnownRemote &&
      nextMetaSig === prevMetaSig &&
      chaptersToWrite.length === 0 &&
      chaptersToDelete.length === 0
    ) {
      return { written: false, opsCount: 0, skippedReason: 'No changes detected' };
    }

    this.syncStatus.set('syncing');
    this.lastSyncError.set(null);
    this.writeLimitNotice.set(null);

    try {
      let existsRemotely = isKnownRemote;
      if (!existsRemotely) {
        try {
          const snap = await getDoc(docRef);
          if (startEpoch !== this.vaultContext.sessionEpoch()) {
            return { written: false, opsCount: 0, skippedReason: 'Session switched' };
          }
          existsRemotely = snap.exists();
          if (existsRemotely) {
            this.knownRemoteDocs.add(docId);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, docPath, auth);
        }
      }

      if (existsRemotely && !this.syncedChapterSignatures.has(docId)) {
        const chaptersPath = `${docPath}/chapters`;
        try {
          const existingChaptersSnap = await getDocs(
            query(
              collection(db, 'users', cleanUid, 'documents', docId, 'chapters'),
              where('ownerId', '==', cleanUid),
              where('docId', '==', docId),
              limit(500)
            )
          );
          if (startEpoch !== this.vaultContext.sessionEpoch()) {
            return { written: false, opsCount: 0, skippedReason: 'Session switched' };
          }
          const existingIds = new Set(existingChaptersSnap.docs.map(d => d.id));
          for (const item of chaptersToWrite) {
            item.isCreate = !existingIds.has(item.chapter.id);
          }
          for (const remoteId of existingIds) {
            if (!currentChIds.has(remoteId) && !chaptersToDelete.includes(remoteId)) {
              chaptersToDelete.push(remoteId);
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, chaptersPath, auth);
        }
      }

      if (startEpoch !== this.vaultContext.sessionEpoch()) {
        return { written: false, opsCount: 0, skippedReason: 'Session switched' };
      }

      const clientLastModified = Math.max(0, Number(docData.lastModified) || Date.now());
      const title = this.clampTitle(docData.title, 'Untitled Book');
      const redactionStyle = this.sanitizeRedactionStyle(docData.censorshipConfig?.redactionStyle);
      const customBlacklist = this.sanitizeBlacklist(docData.censorshipConfig?.customBlacklist);
      const goals = this.sanitizeGoals(docData.goals);
      const documentType =
        typeof docData.documentType === 'string' && docData.documentType.trim().length > 0
          ? docData.documentType.trim().slice(0, MAX_DOC_TYPE_LEN)
          : undefined;

      type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
      const ops: BatchOp[] = [];

      if (!existsRemotely) {
        ops.push(batch => {
          const createData: Record<string, unknown> = {
            id: docId,
            ownerId: cleanUid,
            title,
            isUncensored: Boolean(docData.isUncensored),
            redactionStyle,
            customBlacklist,
            goals,
            chapterOrder,
            clientLastModified,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          };
          if (documentType) {
            createData['documentType'] = documentType;
          }
          batch.set(docRef, createData);
        });
      } else if (nextMetaSig !== prevMetaSig || chaptersToWrite.length > 0 || chaptersToDelete.length > 0) {
        ops.push(batch => {
          const updateData: Record<string, unknown> = {
            title,
            isUncensored: Boolean(docData.isUncensored),
            redactionStyle,
            customBlacklist,
            goals,
            chapterOrder,
            clientLastModified,
            updatedAt: serverTimestamp()
          };
          if (documentType) {
            updateData['documentType'] = documentType;
          }
          batch.update(docRef, updateData);
        });
      }

      for (const chIdToDelete of chaptersToDelete) {
        const chRef = doc(db, 'users', cleanUid, 'documents', docId, 'chapters', chIdToDelete);
        ops.push(batch => batch.delete(chRef));
      }

      for (const item of chaptersToWrite) {
        const chRef = doc(db, 'users', cleanUid, 'documents', docId, 'chapters', item.chapter.id);
        ops.push(batch => {
          if (!existsRemotely || item.isCreate) {
            batch.set(chRef, {
              id: item.chapter.id,
              docId,
              ownerId: cleanUid,
              title: item.chapter.title,
              content: item.chapter.content,
              orderIndex: item.orderIndex,
              clientLastModified: item.chapter.lastModified,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          } else {
            batch.update(chRef, {
              title: item.chapter.title,
              content: item.chapter.content,
              orderIndex: item.orderIndex,
              clientLastModified: item.chapter.lastModified,
              updatedAt: serverTimestamp()
            });
          }
        });
      }

      // Guard against blowing past daily cap mid-auto-batch
      if (!isManual) {
        const remaining = this.storageProvider.remainingDailyWrites();
        if (ops.length > remaining) {
          const reason = `Auto-sync skipped (${ops.length} writes needed, ${remaining} daily writes left). Use Sync Now to override.`;
          this.syncStatus.set('capped');
          this.writeLimitNotice.set(reason);
          return { written: false, opsCount: 0, skippedReason: reason };
        }
      }

      const CHUNK_SIZE = 400;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        if (startEpoch !== this.vaultContext.sessionEpoch()) {
          return { written: false, opsCount: 0, skippedReason: 'Session switched' };
        }
        const batch = writeBatch(db);
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        for (const applyOp of chunk) {
          applyOp(batch);
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            existsRemotely ? OperationType.UPDATE : OperationType.CREATE,
            docPath,
            auth
          );
        }
      }

      if (startEpoch !== this.vaultContext.sessionEpoch()) {
        return { written: false, opsCount: 0, skippedReason: 'Session switched' };
      }

      this.storageProvider.recordFirebaseWriteOps(ops.length);
      this.lastWriteTimestamps.set(docId, Date.now());

      this.knownRemoteDocs.add(docId);
      this.syncedDocSignatures.set(docId, nextMetaSig);
      const nextChSigMap = new Map<string, string>();
      sanitizedChapters.forEach((ch, idx) => {
        nextChSigMap.set(ch.id, this.computeChapterSignature(ch, idx));
      });
      this.syncedChapterSignatures.set(docId, nextChSigMap);

      this.remoteDocIds.update(set => {
        const next = new Set(set);
        next.add(docId);
        return next;
      });
      this.syncStatus.set(
        this.storageProvider.config().firebaseSyncMode === 'manual_only' ? 'paused' : 'synced'
      );
      this.lastSyncAt.set(new Date());

      return { written: true, opsCount: ops.length };
    } catch (error) {
      if (startEpoch === this.vaultContext.sessionEpoch()) {
        this.syncStatus.set('error');
        this.lastSyncError.set(error instanceof Error ? error.message : 'Cloud sync failed');
      }
      throw error;
    }
  }

  async deleteRemoteDocument(uid: string, docId: string, options?: { isManual?: boolean }): Promise<void> {
    if (!this.storageProvider.isFirebaseProvider()) return;
    if (!options?.isManual && this.storageProvider.config().firebaseSyncMode === 'manual_only') {
      // Respect manual-only mode when deleting locally; user can delete remotely via Sync Now if desired
      return;
    }

    const { db, auth } = await this.getFirebase();
    const cleanUid = this.sanitizeId(uid);
    const cleanDocId = this.sanitizeId(docId);
    const docPath = `users/${cleanUid}/documents/${cleanDocId}`;
    const docRef = doc(db, 'users', cleanUid, 'documents', cleanDocId);

    this.syncStatus.set('syncing');
    this.lastSyncError.set(null);

    try {
      let snap;
      try {
        snap = await getDoc(docRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, docPath, auth);
      }

      if (!snap.exists()) {
        this.knownRemoteDocs.delete(cleanDocId);
        this.syncedDocSignatures.delete(cleanDocId);
        this.syncedChapterSignatures.delete(cleanDocId);
        this.remoteDocIds.update(set => {
          const next = new Set(set);
          next.delete(cleanDocId);
          return next;
        });
        this.syncStatus.set('synced');
        return;
      }

      const chaptersPath = `${docPath}/chapters`;
      let chapterSnaps;
      try {
        chapterSnaps = await getDocs(
          query(
            collection(db, 'users', cleanUid, 'documents', cleanDocId, 'chapters'),
            where('ownerId', '==', cleanUid),
            where('docId', '==', cleanDocId),
            limit(500)
          )
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, chaptersPath, auth);
      }

      let deletedOps = 0;
      const chapterDocs = chapterSnaps.docs;
      for (let i = 0; i < chapterDocs.length; i += 400) {
        const chunk = chapterDocs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const cDoc of chunk) {
          batch.delete(cDoc.ref);
        }
        try {
          await batch.commit();
          deletedOps += chunk.length;
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, chaptersPath, auth);
        }
      }

      try {
        await deleteDoc(docRef);
        deletedOps += 1;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, docPath, auth);
      }

      this.storageProvider.recordFirebaseWriteOps(deletedOps);
      this.knownRemoteDocs.delete(cleanDocId);
      this.syncedDocSignatures.delete(cleanDocId);
      this.syncedChapterSignatures.delete(cleanDocId);
      this.remoteDocIds.update(set => {
        const next = new Set(set);
        next.delete(cleanDocId);
        return next;
      });
      this.syncStatus.set('synced');
      this.lastSyncAt.set(new Date());
    } catch (error) {
      this.syncStatus.set('error');
      this.lastSyncError.set(error instanceof Error ? error.message : 'Remote delete failed');
      throw error;
    }
  }
}
