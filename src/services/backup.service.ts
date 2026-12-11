import { Injectable, inject, signal, effect } from '@angular/core';
import { StorageService, Document, Chapter } from './storage.service';
import { BlockService } from './block.service';
import { CryptoService } from './crypto.service';
import { PrivacyService } from './privacy.service';
import { StorageProviderService } from './storage-provider.service';
import { AuthService } from './auth.service';
import { VaultContextService } from './vault-context.service';
import { stripLeadingDuplicateChapterTitle } from '../utils/chapter-title.util';
import JSZip from 'jszip';

export type BackupMethod =
  | 'encrypted_vault'
  | 'json_vault'
  | 'zip_bundle'
  | 'incremental'
  | 'active_doc'
  | 'disaster_html';

export type RemoteType =
  | 'download'
  | 'local_dir'
  | 'google_drive'
  | 'onedrive'
  | 'dropbox'
  | 'mega'
  | 'pcloud'
  | 'box'
  | 'github'
  | 's3'
  | 'webdav'
  | 'custom_http'
  | 'webhook';

export interface GoogleDriveConfig {
  folderName: string;
}

export interface OneDriveConfig {
  folderPath: string;
  clientId?: string;
}

export interface DropboxConfig {
  folderPath: string;
  clientId?: string;
}

export interface MegaConfig {
  email: string;
  folderName: string;
}

export interface PCloudConfig {
  region: 'us' | 'eu';
  folderPath: string;
}

export interface BoxConfig {
  folderId: string;
}

export interface CustomHttpConfig {
  endpointUrl: string;
  method: 'PUT' | 'POST';
  authType: 'none' | 'bearer' | 'basic' | 'header';
  authToken?: string;
  username?: string;
  password?: string;
  customHeaderName?: string;
  customHeaders?: Record<string, string>;
}

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  isGist: boolean;
  gistId?: string;
  description?: string;
}

export interface S3Config {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  prefix: string;
}

export interface WebDAVConfig {
  serverUrl: string;
  path: string;
  username?: string;
  password?: string;
  token?: string;
}

export interface WebhookConfig {
  endpointUrl: string;
  method: 'POST' | 'PUT';
  secret?: string;
  customHeaders?: Record<string, string>;
}

export interface LocalDirConfig {
  directoryName: string;
}

export interface RemoteBackupFile {
  id: string;
  name: string;
  size: number;
  modifiedTime?: string;
  webUrl?: string;
}

export interface RemoteSessionCredential {
  accessToken?: string;
  password?: string;
  connectedAt?: number;
}

export interface RemoteConfig {
  id: string;
  name: string;
  type: RemoteType;
  isDefault: boolean;
  createdAt: number;
  lastSynced?: number;
  lastStatus?: 'success' | 'failed';
  lastError?: string;
  // Specific settings
  googleDrive?: GoogleDriveConfig;
  onedrive?: OneDriveConfig;
  dropbox?: DropboxConfig;
  mega?: MegaConfig;
  pcloud?: PCloudConfig;
  box?: BoxConfig;
  customHttp?: CustomHttpConfig;
  github?: GitHubConfig;
  s3?: S3Config;
  webdav?: WebDAVConfig;
  webhook?: WebhookConfig;
  localDir?: LocalDirConfig;
}

export interface BackupLogItem {
  id: string;
  timestamp: number;
  method: BackupMethod;
  remoteId: string;
  remoteName: string;
  remoteType: RemoteType;
  status: 'success' | 'failed' | 'in_progress';
  filename: string;
  sizeBytes: number;
  docCount: number;
  chapterCount: number;
  remoteUrl?: string;
  error?: string;
  checksumSha256?: string;
}

export interface AutoBackupSettings {
  enabled: boolean;
  intervalMinutes: number; // 10, 30, 60, or -1 (on every document save)
  preferredMethod: BackupMethod;
  targetRemoteId: string;
  retentionMaxLogs: number;
  includeChatHistory: boolean;
  includeAnalytics: boolean;
}

export interface BackupInspectionResult {
  valid: boolean;
  format: 'encrypted' | 'json' | 'zip' | 'unknown';
  timestamp?: number;
  dateStr?: string;
  docCount: number;
  chapterCount: number;
  totalWords: number;
  docTitles: string[];
  requiresPassword?: boolean;
  rawPayload?: any;
  error?: string;
}

@Injectable({
  providedIn: 'root'
})
export class BackupService {
  private storage = inject(StorageService);
  private blockService = inject(BlockService);
  private crypto = inject(CryptoService);
  private privacy = inject(PrivacyService);
  private storageProvider = inject(StorageProviderService);
  private authService = inject(AuthService);
  private vaultContext = inject(VaultContextService);

  private readonly REMOTES_STORAGE_BASE = 'eloqui_backup_remotes';
  private readonly LOGS_STORAGE_BASE = 'eloqui_backup_logs';
  private readonly SETTINGS_STORAGE_BASE = 'eloqui_backup_auto_settings';
  private readonly LAST_BACKUP_TIME_BASE = 'eloqui_last_backup_timestamp';

  // Signals
  readonly remotes = signal<RemoteConfig[]>([]);
  readonly backupLogs = signal<BackupLogItem[]>([]);
  readonly autoSettings = signal<AutoBackupSettings>(this.defaultAutoSettings());
  readonly lastBackupTimestamp = signal<number>(0);

  // Ephemeral in-memory only credentials for OAuth & MEGA sessions (never written to localStorage/sessionStorage)
  readonly sessionCredentials = signal<Record<string, RemoteSessionCredential>>({});

  // Status signals
  readonly isBackingUp = signal<boolean>(false);
  readonly backupProgressMessage = signal<string>('');
  readonly activeLocalDirectoryHandle = signal<FileSystemDirectoryHandle | null>(null);

  private autoBackupTimer: any = null;
  private customRemoteSyncTimer: any = null;
  private lastCustomRemoteSignature = '';
  private loadedNamespace = '';
  private loadedEpoch = 0;

  constructor() {
    const initialNs = this.vaultContext.activeNamespace();
    const initialEpoch = this.vaultContext.sessionEpoch();
    this.loadedNamespace = initialNs;
    this.loadedEpoch = initialEpoch;
    this.reloadForNamespace(initialNs);

    effect(() => {
      const ns = this.vaultContext.activeNamespace();
      const epoch = this.vaultContext.sessionEpoch();
      if (ns !== this.loadedNamespace || epoch !== this.loadedEpoch) {
        this.loadedNamespace = ns;
        this.loadedEpoch = epoch;
        this.reloadForNamespace(ns);
      }
    });

    // Auto-sync to user-selected custom remote when chosen as primary provider
    effect(() => {
      const cfg = this.storageProvider.config();
      const doc = this.blockService.currentDoc();
      const epoch = this.vaultContext.sessionEpoch();
      const ns = this.vaultContext.activeNamespace();

      if (this.customRemoteSyncTimer) {
        clearTimeout(this.customRemoteSyncTimer);
        this.customRemoteSyncTimer = null;
      }

      if (cfg.provider !== 'backup_remote' || !doc) return;

      const remote =
        this.remotes().find(r => r.id === cfg.customBackupRemoteId) ||
        this.remotes().find(r => r.isDefault);
      if (!remote || remote.type === 'download' || !this.hasActiveAuth(remote)) return;

      const signature = `${ns}:${remote.id}:${doc.id}:${doc.title}:${doc.lastModified}:${doc.chapters.map(c => `${c.id}:${c.content.length}`).join(',')}`;
      if (signature === this.lastCustomRemoteSignature) return;

      const debounceMs = Math.max(5000, cfg.idleDebounceSeconds * 1000);
      this.customRemoteSyncTimer = setTimeout(async () => {
        if (
          this.isBackingUp() ||
          epoch !== this.vaultContext.sessionEpoch() ||
          ns !== this.vaultContext.activeNamespace()
        ) {
          return;
        }
        try {
          await this.executeBackup('json_vault', remote.id);
          this.lastCustomRemoteSignature = signature;
        } catch (err) {
          console.warn('Custom remote auto-sync failed:', err);
        }
      }, debounceMs);
    });
  }

  private keyName(base: string, namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, base);
  }

  private defaultAutoSettings(): AutoBackupSettings {
    return {
      enabled: false,
      intervalMinutes: 30,
      preferredMethod: 'encrypted_vault',
      targetRemoteId: 'remote-browser-download',
      retentionMaxLogs: 50,
      includeChatHistory: true,
      includeAnalytics: true
    };
  }

  resetSessionCredentials() {
    if (this.customRemoteSyncTimer) {
      clearTimeout(this.customRemoteSyncTimer);
      this.customRemoteSyncTimer = null;
    }
    if (this.autoBackupTimer) {
      clearInterval(this.autoBackupTimer);
      this.autoBackupTimer = null;
    }
    this.sessionCredentials.set({});
    this.activeLocalDirectoryHandle.set(null);
    this.lastCustomRemoteSignature = '';
    this.backupProgressMessage.set('');
  }

  reloadForNamespace(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    this.resetSessionCredentials();
    this.remotes.set(this.loadRemotes(ns));
    this.initDefaultRemotesIfEmpty(ns);
    this.backupLogs.set(this.loadLogs(ns));
    this.autoSettings.set(this.loadAutoSettings(ns));
    this.lastBackupTimestamp.set(this.loadLastBackupTime(ns));
    this.initAutoBackupScheduler();
  }

  clearNamespaceBackups(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.keyName(this.REMOTES_STORAGE_BASE, ns));
      localStorage.removeItem(this.keyName(this.LOGS_STORAGE_BASE, ns));
      localStorage.removeItem(this.keyName(this.SETTINGS_STORAGE_BASE, ns));
      localStorage.removeItem(this.keyName(this.LAST_BACKUP_TIME_BASE, ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.reloadForNamespace(ns);
    }
  }

  // --- In-Memory Session Credential Management (Never persisted to browser storage) ---

  setSessionCredential(remoteId: string, creds: RemoteSessionCredential) {
    this.sessionCredentials.update(prev => ({
      ...prev,
      [remoteId]: {
        ...(prev[remoteId] || {}),
        ...creds,
        connectedAt: Date.now()
      }
    }));
  }

  clearSessionCredential(remoteId: string) {
    this.sessionCredentials.update(prev => {
      const next = { ...prev };
      delete next[remoteId];
      return next;
    });
  }

  getEffectiveToken(remote: RemoteConfig): string | null {
    if (remote.type === 'google_drive') {
      return this.authService.driveAccessToken();
    }
    if (remote.type === 'onedrive' || remote.type === 'dropbox' || remote.type === 'pcloud' || remote.type === 'box') {
      return this.sessionCredentials()[remote.id]?.accessToken || null;
    }
    return null;
  }

  getEffectiveMegaPassword(remote: RemoteConfig): string | null {
    if (remote.type !== 'mega') return null;
    return this.sessionCredentials()[remote.id]?.password || null;
  }

  hasActiveAuth(remote: RemoteConfig): boolean {
    switch (remote.type) {
      case 'download':
        return true;
      case 'local_dir':
        return !!this.activeLocalDirectoryHandle();
      case 'google_drive':
        return !!this.authService.driveAccessToken();
      case 'onedrive':
      case 'dropbox':
      case 'pcloud':
      case 'box':
        return !!this.sessionCredentials()[remote.id]?.accessToken;
      case 'mega':
        return Boolean(remote.mega?.email && this.sessionCredentials()[remote.id]?.password);
      case 'github':
        return Boolean(remote.github?.token);
      case 's3':
        return Boolean(remote.s3?.bucket && remote.s3?.accessKeyId && remote.s3?.secretAccessKey);
      case 'webdav':
        return Boolean(remote.webdav?.serverUrl);
      case 'custom_http':
        return Boolean(remote.customHttp?.endpointUrl);
      case 'webhook':
        return Boolean(remote.webhook?.endpointUrl);
      default:
        return false;
    }
  }

  // --- Remote Configuration Management ---

  private sanitizeRemoteForStorage(remote: RemoteConfig): RemoteConfig {
    const copy: any = { ...remote };
    if (copy.onedrive) {
      const { accessToken: _t, ...rest } = copy.onedrive;
      copy.onedrive = rest;
    }
    if (copy.dropbox) {
      const { accessToken: _t, ...rest } = copy.dropbox;
      copy.dropbox = rest;
    }
    if (copy.mega) {
      const { password: _p, ...rest } = copy.mega;
      copy.mega = rest;
    }
    if (copy.pcloud) {
      const { accessToken: _t, ...rest } = copy.pcloud;
      copy.pcloud = rest;
    }
    if (copy.box) {
      const { accessToken: _t, ...rest } = copy.box;
      copy.box = rest;
    }
    if (copy.googleDrive) {
      const { accessToken: _t, ...rest } = copy.googleDrive;
      copy.googleDrive = rest;
    }
    return copy;
  }

  private loadRemotes(namespace?: string): RemoteConfig[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.REMOTES_STORAGE_BASE, namespace));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const seen = new Set<string>();
          return parsed
            .filter(r => {
              if (seen.has(r.id)) return false;
              seen.add(r.id);
              return true;
            })
            .map(r => this.sanitizeRemoteForStorage(r));
        }
      }
    } catch {}
    return [];
  }

  private initDefaultRemotesIfEmpty(namespace?: string) {
    if (this.remotes().length === 0) {
      const defaultRemotes: RemoteConfig[] = [
        {
          id: 'remote-browser-download',
          name: 'Direct Browser Download',
          type: 'download',
          isDefault: true,
          createdAt: Date.now()
        },
        {
          id: 'remote-github-sample',
          name: 'GitHub Repository Backup',
          type: 'github',
          isDefault: false,
          createdAt: Date.now(),
          github: {
            token: '',
            owner: '',
            repo: 'eloqui-backups',
            branch: 'main',
            path: 'backups',
            isGist: false
          }
        },
        {
          id: 'remote-s3-sample',
          name: 'AWS S3 / Cloudflare R2 / MinIO',
          type: 's3',
          isDefault: false,
          createdAt: Date.now(),
          s3: {
            endpoint: '',
            region: 'us-east-1',
            bucket: 'my-writing-vault',
            accessKeyId: '',
            secretAccessKey: '',
            prefix: 'eloqui/archives'
          }
        },
        {
          id: 'remote-webdav-sample',
          name: 'Nextcloud / ownCloud WebDAV',
          type: 'webdav',
          isDefault: false,
          createdAt: Date.now(),
          webdav: {
            serverUrl: '',
            path: 'Backups/Eloqui',
            username: '',
            password: ''
          }
        },
        {
          id: 'remote-webhook-sample',
          name: 'Custom Webhook / Automation Endpoint',
          type: 'webhook',
          isDefault: false,
          createdAt: Date.now(),
          webhook: {
            endpointUrl: '',
            method: 'POST'
          }
        }
      ];
      this.saveRemotes(defaultRemotes, namespace);
    }
  }

  saveRemotes(remotes: RemoteConfig[], namespace?: string) {
    const cleaned = remotes.map(r => this.sanitizeRemoteForStorage(r));
    if (!namespace || this.vaultContext.normalizeNamespace(namespace) === this.vaultContext.activeNamespace()) {
      this.remotes.set(cleaned);
    }
    try {
      localStorage.setItem(this.keyName(this.REMOTES_STORAGE_BASE, namespace), JSON.stringify(cleaned));
    } catch (e) {
      console.error('Failed to save remotes to localStorage', e);
    }
  }

  addOrUpdateRemote(remote: RemoteConfig) {
    const list = [...this.remotes()];
    const index = list.findIndex(r => r.id === remote.id);
    if (index >= 0) {
      list[index] = remote;
    } else {
      list.push(remote);
    }

    // Ensure only one default
    if (remote.isDefault) {
      for (const r of list) {
        if (r.id !== remote.id) r.isDefault = false;
      }
    }
    this.saveRemotes(list);
  }

  deleteRemote(id: string) {
    const filtered = this.remotes().filter(r => r.id !== id);
    if (filtered.length > 0 && !filtered.some(r => r.isDefault)) {
      filtered[0].isDefault = true;
    }
    this.saveRemotes(filtered);
  }

  setDefaultRemote(id: string) {
    const updated = this.remotes().map(r => ({
      ...r,
      isDefault: r.id === id
    }));
    this.saveRemotes(updated);
  }

  // --- Logs & Audit ---

  private loadLogs(namespace?: string): BackupLogItem[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.LOGS_STORAGE_BASE, namespace));
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  private saveLogs(logs: BackupLogItem[]) {
    this.backupLogs.set(logs);
    try {
      localStorage.setItem(this.keyName(this.LOGS_STORAGE_BASE), JSON.stringify(logs));
    } catch {}
  }

  addLog(item: BackupLogItem) {
    const max = this.autoSettings().retentionMaxLogs || 50;
    const current = [item, ...this.backupLogs()].slice(0, max);
    this.saveLogs(current);
  }

  clearLogs() {
    this.saveLogs([]);
  }

  // --- Auto Backup Settings ---

  private loadAutoSettings(namespace?: string): AutoBackupSettings {
    try {
      const stored = localStorage.getItem(this.keyName(this.SETTINGS_STORAGE_BASE, namespace));
      if (stored) return JSON.parse(stored);
    } catch {}
    return this.defaultAutoSettings();
  }

  saveAutoSettings(settings: AutoBackupSettings) {
    this.autoSettings.set(settings);
    try {
      localStorage.setItem(this.keyName(this.SETTINGS_STORAGE_BASE), JSON.stringify(settings));
    } catch {}
    this.initAutoBackupScheduler();
  }

  private loadLastBackupTime(namespace?: string): number {
    try {
      const val = localStorage.getItem(this.keyName(this.LAST_BACKUP_TIME_BASE, namespace));
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  }

  private updateLastBackupTime(ts: number) {
    this.lastBackupTimestamp.set(ts);
    try {
      localStorage.setItem(this.keyName(this.LAST_BACKUP_TIME_BASE), ts.toString());
    } catch {}
  }

  // --- Auto-Backup Scheduler ---

  private initAutoBackupScheduler() {
    if (this.autoBackupTimer) {
      clearInterval(this.autoBackupTimer);
      this.autoBackupTimer = null;
    }

    const cfg = this.autoSettings();
    if (!cfg.enabled || cfg.intervalMinutes <= 0) return;

    const ms = cfg.intervalMinutes * 60 * 1000;
    this.autoBackupTimer = setInterval(() => {
      this.triggerAutoBackup();
    }, ms);
  }

  async triggerAutoBackup() {
    const cfg = this.autoSettings();
    if (!cfg.enabled || this.isBackingUp()) return;

    const targetRemote = this.remotes().find(r => r.id === cfg.targetRemoteId) || this.remotes().find(r => r.isDefault);
    if (!targetRemote) return;

    try {
      await this.executeBackup(cfg.preferredMethod, targetRemote.id);
    } catch (e) {
      console.warn('Auto backup cycle failed:', e);
    }
  }

  // --- Local Directory Picker (FileSystem API) ---

  async selectLocalDirectory(): Promise<string | null> {
    if (!('showDirectoryPicker' in window)) {
      throw new Error('Your browser does not support the File System Access API. Please use direct download or cloud remotes.');
    }
    try {
      const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      this.activeLocalDirectoryHandle.set(dirHandle);

      // Create or update remote entry
      const existing = this.remotes().find(r => r.type === 'local_dir');
      if (existing) {
        existing.name = `Local Directory: ${dirHandle.name}`;
        if (!existing.localDir) existing.localDir = { directoryName: dirHandle.name };
        else existing.localDir.directoryName = dirHandle.name;
        this.addOrUpdateRemote(existing);
        return existing.id;
      } else {
        const newRemote: RemoteConfig = {
          id: `remote-local-dir-${Date.now()}`,
          name: `Local Folder: ${dirHandle.name}`,
          type: 'local_dir',
          isDefault: false,
          createdAt: Date.now(),
          localDir: { directoryName: dirHandle.name }
        };
        this.addOrUpdateRemote(newRemote);
        return newRemote.id;
      }
    } catch (e: any) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
  }

  // --- 3P OAuth Popup Flow (Dropbox / OneDrive) ---

  async connectOAuthRemote(remoteId: string, provider: 'dropbox' | 'onedrive', customClientId?: string): Promise<string> {
    const query = customClientId?.trim() ? `?clientId=${encodeURIComponent(customClientId.trim())}` : '';
    const urlRes = await fetch(`/api/oauth/${provider}/url${query}`);
    const urlData = await urlRes.json();

    if (!urlRes.ok || !urlData.ok || !urlData.url) {
      throw new Error(urlData.error || `Unable to initialize ${provider} OAuth flow.`);
    }

    let popup: Window | null = null;
    try {
      popup = window.open(
        urlData.url,
        `eloqui_${provider}_oauth`,
        'width=560,height=700,resizable=yes,scrollbars=yes'
      );
    } catch {
      popup = null;
    }
    if (!popup) {
      throw new Error('OAuth popup was blocked by your browser or Firefox tracking protection. Please allow popups in the address bar and try again.');
    }

    const handoffCode = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        reject(new Error('OAuth sign-in timed out. Please try again.'));
      }, 120_000);

      const onMessage = (event: MessageEvent) => {
        const trustedOrigin =
          event.origin === window.location.origin ||
          event.origin.endsWith('.run.app') ||
          event.origin.startsWith('http://localhost') ||
          event.origin.startsWith('http://127.0.0.1');
        if (!trustedOrigin) return;

        const payload = event.data;
        if (!payload || typeof payload !== 'object') return;
        if (payload.type !== 'OAUTH_AUTH_SUCCESS' && payload.type !== 'OAUTH_AUTH_ERROR') return;

        clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        try {
          if (!popup.closed) popup.close();
        } catch {}

        if (payload.ok && payload.handoffCode) {
          resolve(String(payload.handoffCode));
        } else {
          reject(new Error(payload.error || 'OAuth authorization failed.'));
        }
      };

      window.addEventListener('message', onMessage);
    });

    const exRes = await fetch('/api/oauth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoffCode })
    });
    const exData = await exRes.json();
    if (!exRes.ok || !exData.ok || !exData.accessToken) {
      throw new Error(exData.error || 'Failed to exchange OAuth session token.');
    }

    this.setSessionCredential(remoteId, { accessToken: exData.accessToken });
    return exData.accessToken;
  }

  // --- Connection Verification ---

  async testConnection(remote: RemoteConfig): Promise<{ ok: boolean; message: string; details?: any }> {
    if (remote.type === 'download') {
      return { ok: true, message: 'Browser Direct Download is always available locally.' };
    }

    if (remote.type === 'local_dir') {
      if (this.activeLocalDirectoryHandle()) {
        return { ok: true, message: `Connected to directory "${this.activeLocalDirectoryHandle()!.name}". Permissions granted.` };
      }
      return { ok: false, message: 'No folder handle active in this session. Click "Select Folder" to grant access.' };
    }

    let configPayload: any = {};
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const bearerToken = this.getEffectiveToken(remote);
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    if (remote.type === 'github') configPayload = remote.github || {};
    if (remote.type === 's3') configPayload = remote.s3 || {};
    if (remote.type === 'webdav') configPayload = remote.webdav || {};
    if (remote.type === 'webhook') configPayload = remote.webhook || {};
    if (remote.type === 'google_drive') configPayload = remote.googleDrive || {};
    if (remote.type === 'onedrive') configPayload = remote.onedrive || {};
    if (remote.type === 'dropbox') configPayload = remote.dropbox || {};
    if (remote.type === 'pcloud') configPayload = remote.pcloud || {};
    if (remote.type === 'box') configPayload = remote.box || {};
    if (remote.type === 'custom_http') configPayload = remote.customHttp || {};
    if (remote.type === 'mega') {
      configPayload = {
        ...(remote.mega || {}),
        password: this.getEffectiveMegaPassword(remote) || ''
      };
    }

    try {
      const res = await fetch('/api/backup/remote/test-connection', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          remoteType: remote.type,
          config: configPayload
        })
      });

      const data = await res.json();
      if (data.ok) {
        const updated = this.remotes().map(r => r.id === remote.id ? { ...r, lastStatus: 'success' as const, lastError: undefined } : r);
        this.saveRemotes(updated);
        return { ok: true, message: data.message || 'Connection test successful!', details: data.details };
      } else {
        const updated = this.remotes().map(r => r.id === remote.id ? { ...r, lastStatus: 'failed' as const, lastError: data.error } : r);
        this.saveRemotes(updated);
        return { ok: false, message: data.error || 'Connection failed' };
      }
    } catch (e: any) {
      return { ok: false, message: e.message || 'Network error reaching backend test runner' };
    }
  }

  // --- Remote Cloud File Listing / Download / Delete ---

  async listRemoteFiles(remoteId: string): Promise<RemoteBackupFile[]> {
    const remote = this.remotes().find(r => r.id === remoteId);
    if (!remote) throw new Error('Remote destination not found');

    if (remote.type === 'google_drive') {
      const token = this.getEffectiveToken(remote);
      if (!token) throw new Error('Connect Google Drive in this session before browsing files.');
      const folderName = remote.googleDrive?.folderName || 'Eloqui Backups';
      const res = await fetch(`/api/backup/remote/google-drive/list?folderName=${encodeURIComponent(folderName)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to list Google Drive backups.');
      return data.files || [];
    }

    if (remote.type === 'onedrive') {
      const token = this.getEffectiveToken(remote);
      if (!token) throw new Error('Connect OneDrive in this session before browsing files.');
      const folderPath = remote.onedrive?.folderPath || 'Eloqui Backups';
      const res = await fetch(`/api/backup/remote/onedrive/list?folderPath=${encodeURIComponent(folderPath)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to list OneDrive backups.');
      return data.files || [];
    }

    if (remote.type === 'dropbox') {
      const token = this.getEffectiveToken(remote);
      if (!token) throw new Error('Connect Dropbox in this session before browsing files.');
      const folderPath = remote.dropbox?.folderPath || '/Eloqui Backups';
      const res = await fetch(`/api/backup/remote/dropbox/list?folderPath=${encodeURIComponent(folderPath)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to list Dropbox backups.');
      return data.files || [];
    }

    if (remote.type === 'mega') {
      const email = remote.mega?.email?.trim();
      const password = this.getEffectiveMegaPassword(remote);
      if (!email || !password) throw new Error('Enter your MEGA session password to browse cloud backups.');
      const res = await fetch('/api/backup/remote/mega/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          folderName: remote.mega?.folderName || 'Eloqui Backups'
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to list MEGA backups.');
      return data.files || [];
    }

    throw new Error(`Cloud browsing is not available for ${this.getRemoteLabel(remote.type)}.`);
  }

  async inspectRemoteBackupFile(remoteId: string, file: RemoteBackupFile, password?: string): Promise<BackupInspectionResult> {
    const remote = this.remotes().find(r => r.id === remoteId);
    if (!remote) throw new Error('Remote destination not found');

    let res: Response;
    if (remote.type === 'google_drive' || remote.type === 'onedrive' || remote.type === 'dropbox') {
      const token = this.getEffectiveToken(remote);
      if (!token) throw new Error(`Connect ${this.getRemoteLabel(remote.type)} first.`);
      const route =
        remote.type === 'google_drive'
          ? '/api/backup/remote/google-drive/download'
          : remote.type === 'onedrive'
            ? '/api/backup/remote/onedrive/download'
            : '/api/backup/remote/dropbox/download';
      res = await fetch(route, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ fileId: file.id })
      });
    } else if (remote.type === 'mega') {
      const email = remote.mega?.email?.trim();
      const megaPassword = this.getEffectiveMegaPassword(remote);
      if (!email || !megaPassword) throw new Error('MEGA session password is required.');
      res = await fetch('/api/backup/remote/mega/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: megaPassword, fileId: file.id })
      });
    } else {
      throw new Error(`Download from ${this.getRemoteLabel(remote.type)} is not supported.`);
    }

    const data = await res.json();
    if (!res.ok || !data.ok || !data.contentBase64) {
      throw new Error(data.error || 'Failed to download backup file from remote.');
    }

    const binary = atob(data.contentBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const downloadedFile = new File([bytes], file.name, { type: 'application/octet-stream' });
    return await this.inspectBackupFile(downloadedFile, password);
  }

  async deleteGoogleDriveFile(remoteId: string, fileId: string): Promise<void> {
    const remote = this.remotes().find(r => r.id === remoteId && r.type === 'google_drive');
    if (!remote) throw new Error('Google Drive remote not found');
    const token = this.getEffectiveToken(remote);
    if (!token) throw new Error('Connect Google Drive in this session before deleting files.');

    const res = await fetch(`/api/backup/remote/google-drive/file/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to delete file from Google Drive.');
    }
  }

  // --- Main Backup Orchestrator ---

  previewBackupFilename(method: BackupMethod, customFilename?: string): string {
    if (customFilename?.trim()) return customFilename.trim();
    const dateStamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (method === 'encrypted_vault') return `eloqui-vault-encrypted-${dateStamp}.eloqui-backup.enc`;
    if (method === 'zip_bundle') return `eloqui-manuscript-archive-${dateStamp}.zip`;
    if (method === 'disaster_html') return `eloqui-disaster-recovery-reader-${dateStamp}.html`;
    const prefix = method === 'incremental' ? 'incremental' : (method === 'active_doc' ? 'doc' : 'vault');
    return `eloqui-${prefix}-${dateStamp}.eloqui-vault.json`;
  }

  async executeBackup(
    method: BackupMethod,
    remoteId: string,
    customPassword?: string,
    options?: { overwriteExisting?: boolean; customFilename?: string }
  ): Promise<BackupLogItem> {
    const remote = this.remotes().find(r => r.id === remoteId);
    if (!remote) {
      throw new Error(`Remote destination "${remoteId}" not found`);
    }

    this.isBackingUp.set(true);
    this.backupProgressMessage.set(`Preparing ${this.getMethodLabel(method)}...`);

    const logId = `backup-${Date.now()}`;
    const timestamp = Date.now();
    const dateStamp = new Date().toISOString().replace(/[:.]/g, '-');

    try {
      // 1. Gather all documents
      const allDocs = await this.storage.getAllDocuments();
      let docsToInclude: Document[] = allDocs;

      if (method === 'active_doc') {
        const cur = this.blockService.currentDoc();
        docsToInclude = cur ? [cur] : (allDocs.length > 0 ? [allDocs[0]] : []);
      } else if (method === 'incremental') {
        const lastTime = this.lastBackupTimestamp();
        docsToInclude = allDocs.filter(d => (d.lastModified || 0) > lastTime);
        if (docsToInclude.length === 0) {
          // If none changed, include at least the active or latest doc
          docsToInclude = allDocs.slice(0, 1);
        }
      }

      // Count stats
      let totalChapters = 0;
      let totalWords = 0;
      for (const d of docsToInclude) {
        totalChapters += (d.chapters?.length || 0);
        for (const c of (d.chapters || [])) {
          totalWords += (c.content || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        }
      }

      // 2. Build Artifact according to method
      let filename = '';
      let payloadContent: string | ArrayBuffer = '';
      let isBinary = false;
      let contentType = 'application/json';

      this.backupProgressMessage.set(`Building payload (${docsToInclude.length} docs, ${totalChapters} chapters)...`);

      if (method === 'encrypted_vault') {
        filename = `eloqui-vault-encrypted-${dateStamp}.eloqui-backup.enc`;
        contentType = 'application/octet-stream';
        
        const vaultContainer = {
          format: 'eloqui-vault-archive',
          schemaVersion: 1,
          createdAt: timestamp,
          source: 'Eloqui Private Sovereign Assistant',
          documents: docsToInclude,
          metadata: {
            totalDocs: docsToInclude.length,
            totalChapters,
            totalWords
          }
        };

        const jsonString = JSON.stringify(vaultContainer);
        const pass = (customPassword && customPassword.trim()) || this.crypto.getRawKey() || 'eloqui-secure-vault-pass';
        
        const encryptedEnvelope = await this.encryptContainerWithPassword(jsonString, pass);
        payloadContent = JSON.stringify(encryptedEnvelope, null, 2);
      } 
      else if (method === 'json_vault' || method === 'incremental' || method === 'active_doc') {
        const prefix = method === 'incremental' ? 'incremental' : (method === 'active_doc' ? 'doc' : 'vault');
        filename = `eloqui-${prefix}-${dateStamp}.eloqui-vault.json`;
        contentType = 'application/json';

        const vaultContainer = {
          format: 'eloqui-vault-archive',
          method,
          schemaVersion: 1,
          createdAt: timestamp,
          documents: docsToInclude,
          metadata: {
            totalDocs: docsToInclude.length,
            totalChapters,
            totalWords
          }
        };
        payloadContent = JSON.stringify(vaultContainer, null, 2);
      } 
      else if (method === 'zip_bundle') {
        filename = `eloqui-manuscript-archive-${dateStamp}.zip`;
        contentType = 'application/zip';
        isBinary = true;

        const zip = new JSZip();

        // 1. Manifest
        const manifest = {
          exportedAt: new Date().toISOString(),
          timestamp,
          totalDocuments: docsToInclude.length,
          totalChapters,
          totalWords,
          documents: docsToInclude.map(d => ({
            id: d.id,
            title: d.title,
            chapters: (d.chapters || []).map(c => ({ id: c.id, title: c.title, wordCount: (c.content || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length }))
          }))
        };
        zip.file('Manifest.json', JSON.stringify(manifest, null, 2));

        // 2. Manuscripts folders
        for (const doc of docsToInclude) {
          const docFolderSafe = (doc.title || 'Untitled').replace(/[/\\?%*:|"<>]/g, '_').trim();
          const docFolder = zip.folder(`Manuscripts/${docFolderSafe}`);

          (doc.chapters || []).forEach((ch, idx) => {
            const chTitleSafe = (ch.title || `Chapter_${idx + 1}`).replace(/[/\\?%*:|"<>]/g, '_').trim();
            const md = this.htmlToCleanMarkdown(ch.content || '', ch.title);
            docFolder?.file(`${String(idx + 1).padStart(2, '0')}_${chTitleSafe}.md`, md);
          });

          // Metadata per doc
          docFolder?.file('document-settings.json', JSON.stringify({
            id: doc.id,
            title: doc.title,
            isUncensored: doc.isUncensored,
            censorshipConfig: doc.censorshipConfig,
            goals: doc.goals
          }, null, 2));

          // Chat Sessions
          if (doc.chatSessions && doc.chatSessions.length > 0) {
            const chatFolder = zip.folder(`ChatHistory/${docFolderSafe}`);
            doc.chatSessions.forEach(session => {
              const sessionSafe = (session.title || 'chat').replace(/[/\\?%*:|"<>]/g, '_').trim();
              chatFolder?.file(`${sessionSafe}.json`, JSON.stringify(session, null, 2));
            });
          }
        }

        // 3. Analytics
        const analyticsRows = ['Timestamp,Date,DocumentTitle,ChapterTitle,WordCount'];
        for (const doc of docsToInclude) {
          for (const point of (doc.wordCountHistory || [])) {
            analyticsRows.push(`${point.timestamp},${new Date(point.timestamp).toISOString()},"${doc.title}","${point.chapterTitle || ''}",${point.wordCount}`);
          }
        }
        zip.file('Analytics/wordcount-history.csv', analyticsRows.join('\n'));

        // Generate base64 or arraybuffer
        payloadContent = await zip.generateAsync({ type: 'base64' });
      } 
      else if (method === 'disaster_html') {
        filename = `eloqui-disaster-recovery-reader-${dateStamp}.html`;
        contentType = 'text/html';
        payloadContent = this.generateDisasterHtmlReader(docsToInclude, timestamp);
      }

      if (options?.customFilename?.trim()) {
        filename = options.customFilename.trim();
      }

      // Compute payload size and SHA-256 checksum
      let sizeBytes = 0;
      let checksumSha256 = '';
      if (typeof payloadContent === 'string') {
        sizeBytes = new Blob([payloadContent]).size;
        checksumSha256 = await this.computeSha256(payloadContent);
      }

      this.backupProgressMessage.set(`Dispatching to remote "${remote.name}"...`);

      // 3. Dispatch to remote
      let remoteUrl: string | undefined = undefined;

      if (remote.type === 'download') {
        this.downloadFileLocally(filename, payloadContent, contentType, isBinary);
      } 
      else if (remote.type === 'local_dir') {
        await this.writeToLocalDirectory(filename, payloadContent, isBinary);
      } 
      else if (remote.type === 'github') {
        const ghCfg = remote.github || { token: '', owner: '', repo: '', branch: 'main', path: 'backups', isGist: false };
        const res = await fetch('/api/backup/remote/github', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: ghCfg.token,
            owner: ghCfg.owner,
            repo: ghCfg.repo,
            branch: ghCfg.branch || 'main',
            path: ghCfg.path || 'backups',
            filename,
            content: payloadContent,
            isBase64: isBinary,
            isGist: ghCfg.isGist,
            gistId: ghCfg.gistId
          })
        });
        const ghData = await res.json();
        if (!ghData.ok) throw new Error(ghData.error || 'GitHub backup dispatch failed');
        remoteUrl = ghData.htmlUrl;
      } 
      else if (remote.type === 's3') {
        const s3Cfg = remote.s3 || { region: 'us-east-1', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' };
        const res = await fetch('/api/backup/remote/s3', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: s3Cfg.endpoint,
            region: s3Cfg.region,
            bucket: s3Cfg.bucket,
            accessKeyId: s3Cfg.accessKeyId,
            secretAccessKey: s3Cfg.secretAccessKey,
            prefix: s3Cfg.prefix,
            filename,
            content: payloadContent,
            isBase64: isBinary,
            contentType
          })
        });
        const s3Data = await res.json();
        if (!s3Data.ok) throw new Error(s3Data.error || 'S3 backup upload failed');
        remoteUrl = s3Data.location;
      } 
      else if (remote.type === 'webdav') {
        const davCfg = remote.webdav || { serverUrl: '', path: 'Backups' };
        const res = await fetch('/api/backup/remote/webdav', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serverUrl: davCfg.serverUrl,
            username: davCfg.username,
            password: davCfg.password,
            token: davCfg.token,
            path: davCfg.path,
            filename,
            content: payloadContent,
            isBase64: isBinary,
            contentType
          })
        });
        const davData = await res.json();
        if (!davData.ok) throw new Error(davData.error || 'WebDAV upload failed');
        remoteUrl = davData.url;
      } 
      else if (remote.type === 'webhook') {
        const whCfg = remote.webhook || { endpointUrl: '', method: 'POST' };
        const res = await fetch('/api/backup/remote/webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpointUrl: whCfg.endpointUrl,
            method: whCfg.method || 'POST',
            secret: whCfg.secret,
            headers: whCfg.customHeaders || {},
            filename,
            payload: payloadContent
          })
        });
        const whData = await res.json();
        if (!whData.ok) throw new Error(whData.error || 'Webhook dispatch failed');
      }
      else if (remote.type === 'google_drive') {
        const token = this.getEffectiveToken(remote);
        if (!token) {
          throw new Error('Google Drive is not connected in this session. Sign in with Google Drive permission first.');
        }
        const res = await fetch('/api/backup/remote/google-drive', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            folderName: remote.googleDrive?.folderName || 'Eloqui Backups',
            filename,
            content: payloadContent,
            isBase64: isBinary,
            contentType,
            overwriteExisting: Boolean(options?.overwriteExisting)
          })
        });
        const gdData = await res.json();
        if (!res.ok || !gdData.ok) throw new Error(gdData.error || 'Google Drive upload failed');
        remoteUrl = gdData.htmlUrl;
      }
      else if (remote.type === 'onedrive') {
        const token = this.getEffectiveToken(remote);
        if (!token) {
          throw new Error('OneDrive is not connected in this session. Connect via OAuth or enter a session access token.');
        }
        const res = await fetch('/api/backup/remote/onedrive', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            folderPath: remote.onedrive?.folderPath || 'Eloqui Backups',
            filename,
            content: payloadContent,
            isBase64: isBinary,
            contentType
          })
        });
        const odData = await res.json();
        if (!res.ok || !odData.ok) throw new Error(odData.error || 'OneDrive upload failed');
        remoteUrl = odData.htmlUrl;
      }
      else if (remote.type === 'dropbox') {
        const token = this.getEffectiveToken(remote);
        if (!token) {
          throw new Error('Dropbox is not connected in this session. Connect via OAuth or enter a session access token.');
        }
        const res = await fetch('/api/backup/remote/dropbox', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            folderPath: remote.dropbox?.folderPath || '/Eloqui Backups',
            filename,
            content: payloadContent,
            isBase64: isBinary
          })
        });
        const dbxData = await res.json();
        if (!res.ok || !dbxData.ok) throw new Error(dbxData.error || 'Dropbox upload failed');
        remoteUrl = dbxData.htmlUrl;
      }
      else if (remote.type === 'mega') {
        const email = remote.mega?.email?.trim();
        const password = this.getEffectiveMegaPassword(remote);
        if (!email || !password) {
          throw new Error('MEGA email and session password are required. Enter your MEGA credentials in Remotes.');
        }
        const res = await fetch('/api/backup/remote/mega', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            password,
            folderName: remote.mega?.folderName || 'Eloqui Backups',
            filename,
            content: payloadContent,
            isBase64: isBinary
          })
        });
        const megaData = await res.json();
        if (!res.ok || !megaData.ok) throw new Error(megaData.error || 'MEGA upload failed');
      }
      else if (remote.type === 'pcloud') {
        const token = this.getEffectiveToken(remote);
        if (!token) {
          throw new Error('pCloud access token is required for this session.');
        }
        const res = await fetch('/api/backup/remote/pcloud', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            region: remote.pcloud?.region || 'us',
            folderPath: remote.pcloud?.folderPath || '/Eloqui Backups',
            filename,
            content: payloadContent,
            isBase64: isBinary
          })
        });
        const pcData = await res.json();
        if (!res.ok || !pcData.ok) throw new Error(pcData.error || 'pCloud upload failed');
      }
      else if (remote.type === 'box') {
        const token = this.getEffectiveToken(remote);
        if (!token) {
          throw new Error('Box access token is required for this session.');
        }
        const res = await fetch('/api/backup/remote/box', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            folderId: remote.box?.folderId || '0',
            filename,
            content: payloadContent,
            isBase64: isBinary
          })
        });
        const boxData = await res.json();
        if (!res.ok || !boxData.ok) throw new Error(boxData.error || 'Box upload failed');
        remoteUrl = boxData.htmlUrl;
      }
      else if (remote.type === 'custom_http') {
        const cfg = remote.customHttp || { endpointUrl: '', method: 'PUT', authType: 'none' };
        const res = await fetch('/api/backup/remote/custom-http', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpointUrl: cfg.endpointUrl,
            method: cfg.method || 'PUT',
            authType: cfg.authType || 'none',
            authToken: cfg.authToken,
            username: cfg.username,
            password: cfg.password,
            customHeaderName: cfg.customHeaderName,
            customHeaders: cfg.customHeaders || {},
            filename,
            content: payloadContent,
            isBase64: isBinary,
            contentType
          })
        });
        const customData = await res.json();
        if (!res.ok || !customData.ok) throw new Error(customData.error || 'Custom HTTP upload failed');
        remoteUrl = customData.url;
      }

      // Record success
      this.updateLastBackupTime(timestamp);
      const logItem: BackupLogItem = {
        id: logId,
        timestamp,
        method,
        remoteId: remote.id,
        remoteName: remote.name,
        remoteType: remote.type,
        status: 'success',
        filename,
        sizeBytes,
        docCount: docsToInclude.length,
        chapterCount: totalChapters,
        remoteUrl,
        checksumSha256
      };

      this.addLog(logItem);

      // Update remote metadata
      const updatedRemotes = this.remotes().map(r => r.id === remote.id ? { ...r, lastSynced: timestamp, lastStatus: 'success' as const, lastError: undefined } : r);
      this.saveRemotes(updatedRemotes);

      this.privacy.logEvent({
        category: 'document',
        action: 'Remote Backup Executed',
        details: `Backup ${filename} dispatched to ${remote.name} (${remote.type}). Method: ${method}, Size: ${(sizeBytes / 1024).toFixed(1)} KB`,
        userEmail: 'current_user',
        status: 'processed'
      });

      this.backupProgressMessage.set('Backup completed successfully!');
      setTimeout(() => this.isBackingUp.set(false), 800);

      return logItem;

    } catch (err: any) {
      console.error('Backup execution failed:', err);
      const failedItem: BackupLogItem = {
        id: logId,
        timestamp,
        method,
        remoteId: remote.id,
        remoteName: remote.name,
        remoteType: remote.type,
        status: 'failed',
        filename: 'backup-failed',
        sizeBytes: 0,
        docCount: 0,
        chapterCount: 0,
        error: err.message || 'Backup failed'
      };
      this.addLog(failedItem);

      const updatedRemotes = this.remotes().map(r => r.id === remote.id ? { ...r, lastStatus: 'failed' as const, lastError: err.message } : r);
      this.saveRemotes(updatedRemotes);

      this.isBackingUp.set(false);
      throw err;
    }
  }

  // --- Browser & Directory Helpers ---

  private downloadFileLocally(filename: string, content: string | ArrayBuffer, contentType: string, isBase64: boolean) {
    let blob: Blob;
    if (isBase64 && typeof content === 'string') {
      const binary = atob(content);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      blob = new Blob([bytes], { type: contentType });
    } else {
      blob = new Blob([content], { type: contentType });
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private async writeToLocalDirectory(filename: string, content: string | ArrayBuffer, isBase64: boolean) {
    let dirHandle = this.activeLocalDirectoryHandle();
    if (!dirHandle) {
      if (!('showDirectoryPicker' in window)) {
        throw new Error('Local directory access not supported in this browser. Please download directly.');
      }
      dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      this.activeLocalDirectoryHandle.set(dirHandle);
    }

    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();

    if (isBase64 && typeof content === 'string') {
      const binary = atob(content);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      await writable.write(bytes);
    } else {
      await writable.write(content);
    }

    await writable.close();
  }

  // --- Encryption Envelope Helper ---

  private async encryptContainerWithPassword(plaintext: string, password: string): Promise<any> {
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();

    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const ciphertext = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      enc.encode(plaintext)
    );

    const checksum = await this.computeSha256(plaintext);

    return {
      format: 'eloqui-vault-encrypted',
      version: 1,
      kdf: 'PBKDF2-SHA256',
      iterations: 100000,
      cipher: 'AES-GCM-256',
      salt: btoa(String.fromCharCode(...salt)),
      iv: btoa(String.fromCharCode(...iv)),
      ciphertext: btoa(String.fromCharCode(...new Uint8Array(ciphertext))),
      timestamp: Date.now(),
      checksumSha256: checksum
    };
  }

  async decryptEncryptedContainer(envelope: any, password: string): Promise<string> {
    if (!envelope || envelope.format !== 'eloqui-vault-encrypted') {
      throw new Error('Invalid encrypted backup envelope');
    }

    const salt = Uint8Array.from(atob(envelope.salt), c => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(envelope.iv), c => c.charCodeAt(0));
    const cipherBytes = Uint8Array.from(atob(envelope.ciphertext), c => c.charCodeAt(0));

    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: envelope.iterations || 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      cipherBytes
    );

    return new TextDecoder().decode(decrypted);
  }

  // --- Disaster HTML Template Generator ---

  private generateDisasterHtmlReader(docs: Document[], timestamp: number): string {
    const dateStr = new Date(timestamp).toLocaleString();
    const docsHtml = docs.map((doc, dIdx) => {
      const chaptersHtml = (doc.chapters || []).map((ch, cIdx) => {
        const cleanBody = stripLeadingDuplicateChapterTitle(ch.content || '', ch.title || '');
        return `
        <article class="chapter" id="doc-${dIdx}-ch-${cIdx}">
          <header class="chapter-header">
            <span class="chapter-num">Chapter ${cIdx + 1}</span>
            <h2 class="chapter-title">${ch.title || 'Untitled Chapter'}</h2>
          </header>
          <div class="chapter-body">
            ${cleanBody || '<p><em>Empty chapter content.</em></p>'}
          </div>
        </article>
      `;
      }).join('');

      return `
        <section class="document-section" id="doc-${dIdx}">
          <h1 class="document-title">${doc.title || 'Untitled Document'}</h1>
          <div class="document-meta">Last modified: ${new Date(doc.lastModified || timestamp).toLocaleDateString()} | ${(doc.chapters || []).length} chapters</div>
          ${chaptersHtml}
        </section>
      `;
    }).join('<hr class="doc-divider" />');

    const tocHtml = docs.map((doc, dIdx) => `
      <div class="toc-doc">
        <a href="#doc-${dIdx}" class="toc-doc-title">${doc.title || 'Untitled Document'}</a>
        <ul class="toc-chapters">
          ${(doc.chapters || []).map((ch, cIdx) => `
            <li><a href="#doc-${dIdx}-ch-${cIdx}">Ch ${cIdx + 1}: ${ch.title}</a></li>
          `).join('')}
        </ul>
      </div>
    `).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Eloqui Disaster Recovery Vault Archive</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    :root {
      --bg: #fcfcfb;
      --text: #1a1a1a;
      --sidebar-bg: #f4f4f2;
      --border: #e2e2de;
      --accent: #581c87;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f0f11;
        --text: #e6e6e8;
        --sidebar-bg: #18181b;
        --border: #27272a;
        --accent: #a855f7;
      }
    }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      min-height: 100vh;
    }
    aside {
      width: 280px;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
      padding: 24px 16px;
      box-sizing: border-box;
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
    }
    main {
      flex: 1;
      max-width: 800px;
      margin: 0 auto;
      padding: 48px 32px;
      box-sizing: border-box;
    }
    h1.vault-heading {
      font-size: 16px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin: 0 0 4px 0;
      color: var(--accent);
    }
    .badge {
      display: inline-block;
      font-size: 10px;
      padding: 2px 6px;
      background: var(--accent);
      color: #fff;
      border-radius: 4px;
      font-weight: bold;
      text-transform: uppercase;
    }
    .meta-date {
      font-size: 11px;
      color: #71717a;
      margin-bottom: 20px;
    }
    .toc-doc {
      margin-bottom: 16px;
    }
    .toc-doc-title {
      font-weight: bold;
      font-size: 13px;
      text-decoration: none;
      color: inherit;
    }
    .toc-chapters {
      list-style: none;
      padding-left: 12px;
      margin: 6px 0 0 0;
      font-size: 12px;
    }
    .toc-chapters li {
      margin-bottom: 4px;
    }
    .toc-chapters a {
      color: #71717a;
      text-decoration: none;
    }
    .toc-chapters a:hover {
      color: var(--accent);
    }
    .document-title {
      font-size: 28px;
      font-family: Georgia, serif;
      margin: 40px 0 8px 0;
    }
    .document-meta {
      font-size: 12px;
      color: #71717a;
      margin-bottom: 32px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }
    .chapter {
      margin-bottom: 48px;
    }
    .chapter-num {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--accent);
      font-weight: bold;
    }
    .chapter-title {
      font-size: 22px;
      font-family: Georgia, serif;
      margin: 4px 0 20px 0;
    }
    .chapter-body {
      font-family: Georgia, serif;
      font-size: 17px;
      line-height: 1.7;
    }
    .doc-divider {
      border: 0;
      border-top: 2px dashed var(--border);
      margin: 64px 0;
    }
    @media print {
      aside { display: none; }
      main { max-width: 100%; padding: 0; }
      .chapter { page-break-before: always; }
    }
  </style>
</head>
<body>
  <aside>
    <h1 class="vault-heading">ELOQUI EMERGENCY RECOVERY</h1>
    <span class="badge">Standalone Dump</span>
    <div class="meta-date">Snapshot: ${dateStr}</div>
    <div class="toc-container">
      ${tocHtml}
    </div>
  </aside>
  <main>
    ${docsHtml}
  </main>
</body>
</html>`;
  }

  // --- HTML to Clean Markdown ---

  private htmlToCleanMarkdown(html: string, title: string): string {
    const cleanHtml = stripLeadingDuplicateChapterTitle(html || '', title || '');
    let text = cleanHtml
      .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n')
      .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
      .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
      .replace(/<p[^>]*>(.*?)<\/p>/gi, '$1\n\n')
      .replace(/<li[^>]*>(.*?)<\/li>/gi, '* $1\n')
      .replace(/<ul[^>]*>/gi, '')
      .replace(/<\/ul>/gi, '\n')
      .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
      .replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**')
      .replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*')
      .replace(/<i[^>]*>(.*?)<\/i>/gi, '*$1*')
      .replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gi, '> $1\n\n')
      .replace(/<br\s*[\/]?>/gi, '\n')
      .replace(/<hr\s*[\/]?>/gi, '\n---\n\n')
      .replace(/<[^>]*>/g, '');

    // Decode HTML entities
    text = text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ');

    return `# ${title}\n\n${text.trim()}\n`;
  }

  // --- Inspection & Restore Engine ---

  async inspectBackupFile(file: File, password?: string): Promise<BackupInspectionResult> {
    try {
      const filename = file.name.toLowerCase();

      // Check ZIP
      if (filename.endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const manifestFile = zip.file('Manifest.json');
        if (manifestFile) {
          const manifestText = await manifestFile.async('text');
          const manifest = JSON.parse(manifestText);
          return {
            valid: true,
            format: 'zip',
            timestamp: manifest.timestamp,
            dateStr: manifest.exportedAt,
            docCount: manifest.totalDocuments || 0,
            chapterCount: manifest.totalChapters || 0,
            totalWords: manifest.totalWords || 0,
            docTitles: (manifest.documents || []).map((d: any) => d.title),
            requiresPassword: false,
            rawPayload: { zip, manifest }
          };
        }
      }

      // Check Text / JSON
      const text = await file.text();
      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        return {
          valid: false,
          format: 'unknown',
          docCount: 0,
          chapterCount: 0,
          totalWords: 0,
          docTitles: [],
          error: 'File is not a valid JSON or ZIP archive'
        };
      }

      // Check if encrypted container
      if (parsed.format === 'eloqui-vault-encrypted') {
        if (!password) {
          return {
            valid: true,
            format: 'encrypted',
            timestamp: parsed.timestamp,
            dateStr: new Date(parsed.timestamp).toLocaleString(),
            docCount: 0,
            chapterCount: 0,
            totalWords: 0,
            docTitles: [],
            requiresPassword: true,
            rawPayload: parsed
          };
        }

        // Try decrypting with provided password
        try {
          const decryptedJson = await this.decryptEncryptedContainer(parsed, password);
          const decryptedPayload = JSON.parse(decryptedJson);
          const docs = decryptedPayload.documents || [];
          return {
            valid: true,
            format: 'encrypted',
            timestamp: parsed.timestamp,
            dateStr: new Date(parsed.timestamp).toLocaleString(),
            docCount: docs.length,
            chapterCount: docs.reduce((acc: number, d: any) => acc + (d.chapters?.length || 0), 0),
            totalWords: docs.reduce((acc: number, d: any) => {
              return acc + (d.chapters || []).reduce((cAcc: number, c: any) => {
                return cAcc + (c.content || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
              }, 0);
            }, 0),
            docTitles: docs.map((d: any) => d.title || 'Untitled'),
            requiresPassword: false,
            rawPayload: decryptedPayload
          };
        } catch (e: any) {
          return {
            valid: false,
            format: 'encrypted',
            docCount: 0,
            chapterCount: 0,
            totalWords: 0,
            docTitles: [],
            requiresPassword: true,
            error: 'Incorrect decryption passphrase or damaged ciphertext'
          };
        }
      }

      // Unencrypted JSON vault
      if (parsed.documents && Array.isArray(parsed.documents)) {
        const docs = parsed.documents;
        return {
          valid: true,
          format: 'json',
          timestamp: parsed.createdAt || parsed.timestamp,
          dateStr: new Date(parsed.createdAt || parsed.timestamp || Date.now()).toLocaleString(),
          docCount: docs.length,
          chapterCount: docs.reduce((acc: number, d: any) => acc + (d.chapters?.length || 0), 0),
          totalWords: docs.reduce((acc: number, d: any) => {
            return acc + (d.chapters || []).reduce((cAcc: number, c: any) => {
              return cAcc + (c.content || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
            }, 0);
          }, 0),
          docTitles: docs.map((d: any) => d.title || 'Untitled'),
          requiresPassword: false,
          rawPayload: parsed
        };
      }

      return {
        valid: false,
        format: 'unknown',
        docCount: 0,
        chapterCount: 0,
        totalWords: 0,
        docTitles: [],
        error: 'Unrecognized backup structure. Expected vault manifest or documents array.'
      };

    } catch (e: any) {
      return {
        valid: false,
        format: 'unknown',
        docCount: 0,
        chapterCount: 0,
        totalWords: 0,
        docTitles: [],
        error: e.message || 'Inspection failed'
      };
    }
  }

  async restoreVault(
    inspection: BackupInspectionResult,
    mode: 'merge' | 'replace'
  ): Promise<number> {
    if (!inspection.valid || !inspection.rawPayload) {
      throw new Error('Cannot restore invalid inspection payload');
    }

    let documentsToRestore: Document[] = [];

    if (inspection.format === 'zip') {
      // Unpack from ZIP
      const { zip, manifest } = inspection.rawPayload;
      for (const mDoc of (manifest.documents || [])) {
        const docFolderSafe = (mDoc.title || 'Untitled').replace(/[/\\?%*:|"<>]/g, '_').trim();
        const chapters: Chapter[] = [];

        for (let i = 0; i < (mDoc.chapters || []).length; i++) {
          const chInfo = mDoc.chapters[i];
          const chTitleSafe = (chInfo.title || `Chapter_${i + 1}`).replace(/[/\\?%*:|"<>]/g, '_').trim();
          const mdFile = zip.file(`Manuscripts/${docFolderSafe}/${String(i + 1).padStart(2, '0')}_${chTitleSafe}.md`);
          let htmlContent = '<p></p>';
          if (mdFile) {
            const mdText = await mdFile.async('text');
            htmlContent = mdText.split('\n\n').map((p: string) => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('');
          }
          chapters.push({
            id: chInfo.id || crypto.randomUUID(),
            title: chInfo.title,
            content: htmlContent,
            lastModified: Date.now()
          });
        }

        documentsToRestore.push({
          id: mDoc.id || crypto.randomUUID(),
          title: mDoc.title,
          lastModified: Date.now(),
          chapters
        });
      }
    } else {
      // JSON or decrypted payload
      documentsToRestore = inspection.rawPayload.documents || [];
    }

    if (documentsToRestore.length === 0) {
      throw new Error('No documents found in backup to restore');
    }

    await this.blockService.restoreVault(documentsToRestore, mode);

    this.privacy.logEvent({
      category: 'document',
      action: 'Vault Restored',
      details: `Restored ${documentsToRestore.length} documents from backup (${mode} mode)`,
      userEmail: 'current_user',
      status: 'processed'
    });

    return documentsToRestore.length;
  }

  // --- Utility Computations ---

  private async computeSha256(text: string): Promise<string> {
    const enc = new TextEncoder();
    const hash = await window.crypto.subtle.digest('SHA-256', enc.encode(text));
    const array = Array.from(new Uint8Array(hash));
    return array.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  getMethodLabel(method: BackupMethod): string {
    switch (method) {
      case 'encrypted_vault': return 'Full Encrypted Vault (AES-256)';
      case 'json_vault': return 'Plain JSON Vault Archive';
      case 'zip_bundle': return 'Multi-Folder Markdown ZIP';
      case 'incremental': return 'Incremental Delta Snapshot';
      case 'active_doc': return 'Active Document Only';
      case 'disaster_html': return 'Disaster Recovery HTML Reader';
      default: return method;
    }
  }

  getRemoteLabel(type: RemoteType): string {
    switch (type) {
      case 'download': return 'Direct Local Download';
      case 'local_dir': return 'Native Folder Sync (Directory API)';
      case 'google_drive': return 'Google Drive';
      case 'onedrive': return 'Microsoft OneDrive';
      case 'dropbox': return 'Dropbox';
      case 'mega': return 'MEGA Cloud (E2EE)';
      case 'pcloud': return 'pCloud (US / EU)';
      case 'box': return 'Box Cloud';
      case 'github': return 'GitHub Repo / Gist';
      case 's3': return 'S3-Compatible (AWS / R2 / B2 / MinIO / Spaces)';
      case 'webdav': return 'WebDAV (Nextcloud / ownCloud / Koofr / NAS)';
      case 'custom_http': return 'Custom HTTP / REST Storage API';
      case 'webhook': return 'Custom Webhook / Automation Endpoint';
      default: return type;
    }
  }
}
