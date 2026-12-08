import { Injectable, signal } from '@angular/core';

export type AccountTransitionAction = 'keep_separate' | 'migrate_to_account' | 'discard_guest';

export interface AccountTransitionDraftSummary {
  id: string;
  title: string;
  chapterCount: number;
  lastModified: number;
}

export interface AccountTransitionPrompt {
  fromNamespace: string;
  toNamespace: string;
  targetEmail: string;
  targetName: string;
  drafts: AccountTransitionDraftSummary[];
}

export interface WipeConsentPrompt {
  mode: 'enable_setting' | 'sign_out_wipe' | 'manual_vault_wipe';
  title: string;
  description: string;
  targetLabel: string;
  confirmPhrase: string;
}

const WIPE_SETTING_KEY = 'eloqui_wipe_local_on_signout_v1';
const WIPE_CONSENT_META_KEY = 'eloqui_wipe_consent_meta_v1';
const MIGRATION_FLAG_KEY = 'eloqui_namespace_migrated_v1';

@Injectable({
  providedIn: 'root'
})
export class VaultContextService {
  readonly activeNamespace = signal<string>('guest');
  readonly activeAccountLabel = signal<string>('Guest Vault (Local)');
  readonly sessionEpoch = signal<number>(1);

  // Off by default for safety; requires explicit consent phrase dialog to enable or execute
  readonly wipeLocalOnSignOut = signal<boolean>(this.loadWipeSetting());
  readonly lastWipeConsentAt = signal<number | null>(this.loadLastConsentAt());

  // Interactive polite consent dialogs rendered at root shell
  readonly transitionPrompt = signal<AccountTransitionPrompt | null>(null);
  readonly wipeConsentPrompt = signal<WipeConsentPrompt | null>(null);

  private transitionResolver: ((choice: AccountTransitionAction) => void) | null = null;
  private wipeResolver: ((confirmed: boolean) => void) | null = null;

  constructor() {
    this.migrateLegacySharedKeysToGuestOnce();
  }

  normalizeNamespace(raw?: string | null): string {
    const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    return cleaned.length > 0 ? cleaned : 'guest';
  }

  scopedKey(namespace: string, baseKey: string): string {
    const ns = this.normalizeNamespace(namespace);
    return `eloqui_ns_${ns}_${baseKey}`;
  }

  activeScopedKey(baseKey: string): string {
    return this.scopedKey(this.activeNamespace(), baseKey);
  }

  beginNamespaceSwitch(nextNamespace: string, accountLabel: string): { namespace: string; epoch: number } {
    const ns = this.normalizeNamespace(nextNamespace);
    const nextEpoch = this.sessionEpoch() + 1;
    this.sessionEpoch.set(nextEpoch);
    this.activeNamespace.set(ns);
    this.activeAccountLabel.set(accountLabel || (ns === 'guest' ? 'Guest Vault (Local)' : 'Cloud Vault'));
    return { namespace: ns, epoch: nextEpoch };
  }

  bumpEpoch(): number {
    const nextEpoch = this.sessionEpoch() + 1;
    this.sessionEpoch.set(nextEpoch);
    return nextEpoch;
  }

  requestAccountTransitionChoice(prompt: AccountTransitionPrompt): Promise<AccountTransitionAction> {
    if (this.transitionResolver) {
      this.transitionResolver('keep_separate');
      this.transitionResolver = null;
    }
    return new Promise((resolve) => {
      this.transitionResolver = resolve;
      this.transitionPrompt.set(prompt);
    });
  }

  resolveAccountTransitionChoice(choice: AccountTransitionAction) {
    this.transitionPrompt.set(null);
    const resolver = this.transitionResolver;
    this.transitionResolver = null;
    if (resolver) {
      resolver(choice);
    }
  }

  requestWipeConsent(prompt: WipeConsentPrompt): Promise<boolean> {
    if (this.wipeResolver) {
      this.wipeResolver(false);
      this.wipeResolver = null;
    }
    return new Promise((resolve) => {
      this.wipeResolver = resolve;
      this.wipeConsentPrompt.set(prompt);
    });
  }

  resolveWipeConsent(confirmed: boolean) {
    const activePrompt = this.wipeConsentPrompt();
    this.wipeConsentPrompt.set(null);
    if (confirmed && activePrompt) {
      const now = Date.now();
      this.lastWipeConsentAt.set(now);
      try {
        localStorage.setItem(WIPE_CONSENT_META_KEY, JSON.stringify({ timestamp: now, mode: activePrompt.mode }));
      } catch {}
    }
    const resolver = this.wipeResolver;
    this.wipeResolver = null;
    if (resolver) {
      resolver(confirmed);
    }
  }

  async enableWipeOnSignOutWithConsent(): Promise<boolean> {
    if (this.wipeLocalOnSignOut()) return true;
    const confirmed = await this.requestWipeConsent({
      mode: 'enable_setting',
      title: 'Enable Local Wipe on Sign-Out?',
      description:
        'For your protection, local vault clearing on sign-out is disabled by default. Turning this on means future sign-outs will prompt to erase cached local drafts, encryption keys, and BYOK API keys for the outgoing account on this browser (your cloud-synced manuscripts in Firebase remain untouched).',
      targetLabel: 'Sign-out auto-wipe policy',
      confirmPhrase: 'CLEAR VAULT'
    });
    if (confirmed) {
      this.wipeLocalOnSignOut.set(true);
      try {
        localStorage.setItem(WIPE_SETTING_KEY, 'true');
      } catch {}
    }
    return confirmed;
  }

  disableWipeOnSignOut() {
    this.wipeLocalOnSignOut.set(false);
    try {
      localStorage.setItem(WIPE_SETTING_KEY, 'false');
    } catch {}
  }

  clearNamespaceStoragePrefix(namespace: string) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const ns = this.normalizeNamespace(namespace);
    const prefix = `eloqui_ns_${ns}_`;
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          keysToDelete.push(key);
        }
      }
      for (const k of keysToDelete) {
        localStorage.removeItem(k);
      }
    } catch {}
  }

  private migrateLegacySharedKeysToGuestOnce() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      if (localStorage.getItem(MIGRATION_FLAG_KEY) === '1') return;

      const legacyKeys = [
        'eloqui_master_key_raw',
        'eloqui_byok_api_keys',
        'eloqui_encryption_enabled',
        'eloqui_custom_models',
        'eloqui_task_model_roles',
        'eloqui_privacy_audit_log',
        'eloqui_telemetry_disabled',
        'eloqui_backup_remotes',
        'eloqui_backup_logs',
        'eloqui_backup_auto_settings',
        'eloqui_last_backup_timestamp',
        'eloqui_firebase_daily_writes_v1'
      ];

      for (const key of legacyKeys) {
        const val = localStorage.getItem(key);
        const targetKey = this.scopedKey('guest', key);
        if (val !== null && localStorage.getItem(targetKey) === null) {
          localStorage.setItem(targetKey, val);
        }
        if (val !== null) {
          localStorage.removeItem(key);
        }
      }

      // Clean obsolete pseudo-user auth storage keys so no stale identity bleeds across sessions
      localStorage.removeItem('eloqui_auth_user');
      localStorage.removeItem('eloqui_registered_users');

      localStorage.setItem(MIGRATION_FLAG_KEY, '1');
    } catch {}
  }

  private loadWipeSetting(): boolean {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    try {
      return localStorage.getItem(WIPE_SETTING_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private loadLastConsentAt(): number | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = localStorage.getItem(WIPE_CONSENT_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.timestamp === 'number') return parsed.timestamp;
      }
    } catch {}
    return null;
  }
}
