import { Injectable, computed, inject, signal } from '@angular/core';
import { VaultContextService } from './vault-context.service';

export type StorageProviderType =
  | 'firebase_cloud'
  | 'custom_firebase'
  | 'backup_remote'
  | 'local_only';

export type FirebaseSyncMode = 'quota_saver' | 'manual_only';

export interface CustomFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

export interface StorageProviderConfig {
  provider: StorageProviderType;
  firebaseSyncMode: FirebaseSyncMode;
  idleDebounceSeconds: number;
  minCooldownSeconds: number;
  maxDailyWriteOps: number;
  customBackupRemoteId: string;
  customFirebaseConfig: CustomFirebaseConfig | null;
}

interface DailyWriteLedger {
  date: string; // YYYY-MM-DD
  count: number;
}

const PROVIDER_CONFIG_KEY = 'eloqui_storage_provider_config_v1';
const DAILY_WRITES_KEY = 'eloqui_firebase_daily_writes_v1';

const DEFAULT_CONFIG: StorageProviderConfig = {
  provider: 'firebase_cloud',
  firebaseSyncMode: 'quota_saver',
  idleDebounceSeconds: 20,
  minCooldownSeconds: 15,
  maxDailyWriteOps: 200,
  customBackupRemoteId: '',
  customFirebaseConfig: null
};

@Injectable({
  providedIn: 'root'
})
export class StorageProviderService {
  private vaultContext = inject(VaultContextService);

  readonly config = signal<StorageProviderConfig>(this.loadConfig());
  readonly dailyWriteCount = signal<number>(this.loadTodayWriteCount(this.vaultContext.activeNamespace()));
  readonly sessionWriteCount = signal<number>(0);

  readonly activeProvider = computed(() => this.config().provider);
  readonly isFirebaseProvider = computed(() => {
    const p = this.config().provider;
    return p === 'firebase_cloud' || p === 'custom_firebase';
  });
  readonly isCustomFirebase = computed(() => this.config().provider === 'custom_firebase');
  readonly isBackupRemoteProvider = computed(() => this.config().provider === 'backup_remote');
  readonly isLocalOnly = computed(() => this.config().provider === 'local_only');

  readonly remainingDailyWrites = computed(() =>
    Math.max(0, this.config().maxDailyWriteOps - this.dailyWriteCount())
  );

  readonly isDailyLimitReached = computed(() =>
    this.dailyWriteCount() >= this.config().maxDailyWriteOps
  );

  readonly dailyUsagePercent = computed(() => {
    const max = Math.max(1, this.config().maxDailyWriteOps);
    return Math.min(100, Math.round((this.dailyWriteCount() / max) * 100));
  });

  readonly providerLabel = computed(() => {
    switch (this.config().provider) {
      case 'firebase_cloud':
        return 'Eloqui Firebase Cloud';
      case 'custom_firebase':
        return this.config().customFirebaseConfig?.projectId
          ? `BYO Firebase (${this.config().customFirebaseConfig!.projectId})`
          : 'Your Own Firebase Project';
      case 'backup_remote':
        return 'Custom Remote (S3 / GitHub / WebDAV / Webhook)';
      case 'local_only':
        return 'Local Device Only (IndexedDB)';
    }
  });

  private todayDateString(): string {
    return new Date().toISOString().split('T')[0];
  }

  private loadConfig(): StorageProviderConfig {
    try {
      const raw = localStorage.getItem(PROVIDER_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_CONFIG,
          ...parsed,
          idleDebounceSeconds: Math.min(300, Math.max(5, Number(parsed?.idleDebounceSeconds ?? 20))),
          minCooldownSeconds: Math.min(300, Math.max(5, Number(parsed?.minCooldownSeconds ?? 15))),
          maxDailyWriteOps: Math.min(10000, Math.max(10, Number(parsed?.maxDailyWriteOps ?? 200)))
        };
      }
    } catch {}
    return { ...DEFAULT_CONFIG };
  }

  private saveConfig(next: StorageProviderConfig) {
    this.config.set(next);
    try {
      localStorage.setItem(PROVIDER_CONFIG_KEY, JSON.stringify(next));
    } catch {}
  }

  private dailyWritesKey(namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, DAILY_WRITES_KEY);
  }

  reloadForNamespace(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    this.dailyWriteCount.set(this.loadTodayWriteCount(ns));
    this.sessionWriteCount.set(0);
  }

  clearNamespaceQuota(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.dailyWritesKey(ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.dailyWriteCount.set(0);
      this.sessionWriteCount.set(0);
    }
  }

  private loadTodayWriteCount(namespace?: string): number {
    try {
      const raw = localStorage.getItem(this.dailyWritesKey(namespace));
      if (raw) {
        const parsed = JSON.parse(raw) as DailyWriteLedger;
        if (parsed?.date === this.todayDateString() && typeof parsed.count === 'number') {
          return Math.max(0, parsed.count);
        }
      }
    } catch {}
    return 0;
  }

  private persistTodayWriteCount(count: number) {
    try {
      const ledger: DailyWriteLedger = {
        date: this.todayDateString(),
        count
      };
      localStorage.setItem(this.dailyWritesKey(), JSON.stringify(ledger));
    } catch {}
  }

  updateConfig(patch: Partial<StorageProviderConfig>) {
    const current = this.config();
    const next: StorageProviderConfig = {
      ...current,
      ...patch,
      idleDebounceSeconds: Math.min(
        300,
        Math.max(5, Number(patch.idleDebounceSeconds ?? current.idleDebounceSeconds))
      ),
      minCooldownSeconds: Math.min(
        300,
        Math.max(5, Number(patch.minCooldownSeconds ?? current.minCooldownSeconds))
      ),
      maxDailyWriteOps: Math.min(
        10000,
        Math.max(10, Number(patch.maxDailyWriteOps ?? current.maxDailyWriteOps))
      )
    };
    this.saveConfig(next);
  }

  setProvider(provider: StorageProviderType) {
    this.updateConfig({ provider });
  }

  setFirebaseSyncMode(firebaseSyncMode: FirebaseSyncMode) {
    this.updateConfig({ firebaseSyncMode });
  }

  setCustomFirebaseConfig(cfg: CustomFirebaseConfig | null) {
    this.updateConfig({
      customFirebaseConfig: cfg,
      provider: cfg ? 'custom_firebase' : this.config().provider
    });
  }

  setCustomBackupRemoteId(remoteId: string) {
    this.updateConfig({ customBackupRemoteId: remoteId });
  }

  hasValidCustomFirebaseConfig(): boolean {
    const cfg = this.config().customFirebaseConfig;
    return Boolean(
      cfg &&
      cfg.apiKey?.trim() &&
      cfg.authDomain?.trim() &&
      cfg.projectId?.trim()
    );
  }

  recordFirebaseWriteOps(opsCount: number) {
    if (opsCount <= 0) return;
    const base = this.loadTodayWriteCount();
    const next = base + opsCount;
    this.dailyWriteCount.set(next);
    this.sessionWriteCount.update(c => c + opsCount);
    this.persistTodayWriteCount(next);
  }

  resetDailyWriteCount() {
    this.dailyWriteCount.set(0);
    this.persistTodayWriteCount(0);
  }

  canPerformAutoFirebaseWrite(): { allowed: boolean; reason?: string } {
    const cfg = this.config();
    if (cfg.provider === 'local_only') {
      return { allowed: false, reason: 'Local-only storage is selected.' };
    }
    if (cfg.provider === 'backup_remote') {
      return { allowed: false, reason: 'Custom remote storage is selected instead of Firebase.' };
    }
    if (cfg.provider === 'custom_firebase' && !this.hasValidCustomFirebaseConfig()) {
      return { allowed: false, reason: 'Custom Firebase project configuration is incomplete.' };
    }
    if (cfg.firebaseSyncMode === 'manual_only') {
      return { allowed: false, reason: 'Manual-only Firebase sync mode is enabled.' };
    }
    // Refresh count from storage in case date rolled over
    const todayCount = this.loadTodayWriteCount();
    if (todayCount !== this.dailyWriteCount()) {
      this.dailyWriteCount.set(todayCount);
    }
    if (todayCount >= cfg.maxDailyWriteOps) {
      return {
        allowed: false,
        reason: `Daily Firebase write limit reached (${todayCount}/${cfg.maxDailyWriteOps}). Edits are saved locally.`
      };
    }
    return { allowed: true };
  }

  canPerformManualFirebaseWrite(): { allowed: boolean; reason?: string } {
    const cfg = this.config();
    if (cfg.provider === 'local_only') {
      return { allowed: false, reason: 'Local-only storage is selected. Switch provider to sync.' };
    }
    if (cfg.provider === 'backup_remote') {
      return { allowed: false, reason: 'Custom remote storage is selected.' };
    }
    if (cfg.provider === 'custom_firebase' && !this.hasValidCustomFirebaseConfig()) {
      return { allowed: false, reason: 'Please complete your custom Firebase config first.' };
    }
    return { allowed: true };
  }
}
