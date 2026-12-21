import { Injectable, inject, signal } from '@angular/core';
import { VaultContextService } from './vault-context.service';

export type ByokProviderId =
  | 'arena'
  | 'openai'
  | 'groq'
  | 'anthropic'
  | 'openrouter'
  | 'cerebras'
  | 'mistral'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'custom'
  | 'gemini';

export interface ApiKeyConfig {
  provider: ByokProviderId;
  name: string;
  key: string;
  endpointUrl?: string;
  isActive: boolean;
  addedAt: number;
}

export interface SecurityStatus {
  atRestEncryption: boolean;
  activeKeyFingerprint: string;
  zeroKnowledgeMode: boolean;
  tlsInTransit: boolean;
  vaultUnlocked: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class CryptoService {
  private vaultContext = inject(VaultContextService);

  private readonly MASTER_KEY_BASE = 'eloqui_master_key_raw';
  private readonly BYOK_API_KEYS_BASE = 'eloqui_byok_api_keys';
  private readonly ENCRYPTION_ENABLED_BASE = 'eloqui_encryption_enabled';

  // Signals for reactive UI
  readonly isAtRestEncryptionEnabled = signal<boolean>(true);
  readonly activeKeyFingerprint = signal<string>('');
  readonly isVaultUnlocked = signal<boolean>(true);
  readonly apiKeys = signal<ApiKeyConfig[]>([]);

  private cryptoKey: CryptoKey | null = null;
  private rawKeyString: string = '';
  private initReadyPromise: Promise<void> = Promise.resolve();

  constructor() {
    this.initReadyPromise = this.reloadForNamespace(this.vaultContext.activeNamespace());
  }

  private keyName(base: string, namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, base);
  }

  async reloadForNamespace(namespace: string): Promise<void> {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    this.cryptoKey = null;
    this.rawKeyString = '';
    this.activeKeyFingerprint.set('');
    this.isAtRestEncryptionEnabled.set(this.loadEncryptionPreference(ns));
    this.apiKeys.set(this.loadApiKeys(ns));
    const ready = this.initMasterKey(ns);
    this.initReadyPromise = ready;
    await ready;
  }

  async ensureReady(): Promise<void> {
    await this.initReadyPromise;
  }

  clearNamespaceSecrets(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.keyName(this.MASTER_KEY_BASE, ns));
      localStorage.removeItem(this.keyName(this.BYOK_API_KEYS_BASE, ns));
      localStorage.removeItem(this.keyName(this.ENCRYPTION_ENABLED_BASE, ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      void this.reloadForNamespace(ns);
    }
  }

  private loadEncryptionPreference(namespace: string): boolean {
    try {
      const stored = localStorage.getItem(this.keyName(this.ENCRYPTION_ENABLED_BASE, namespace));
      return stored ? JSON.parse(stored) : true;
    } catch {
      return true;
    }
  }

  private loadApiKeys(namespace: string): ApiKeyConfig[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.BYOK_API_KEYS_BASE, namespace));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((k: ApiKeyConfig) => k.provider !== 'gemini');
        }
      }
    } catch {}
    return [];
  }

  private async deriveAesKey(hexString: string): Promise<{ cryptoKey: CryptoKey; fingerprint: string; raw: string }> {
    const raw = hexString.trim();
    const encoder = new TextEncoder();
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoder.encode(raw));
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const fingerprint = `SHA256:${hashArray.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

    const keyData = new Uint8Array(
      (raw.match(/.{1,2}/g) || []).map(byte => parseInt(byte, 16))
    );
    const cryptoKey = await window.crypto.subtle.importKey(
      'raw',
      keyData.length === 32 ? keyData : encoder.encode(raw.padEnd(32, '0').slice(0, 32)),
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
    return { cryptoKey, fingerprint, raw };
  }

  private async getOrCreateKeyForNamespace(namespace: string): Promise<CryptoKey | null> {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
    try {
      const storageKey = this.keyName(this.MASTER_KEY_BASE, namespace);
      let saved = localStorage.getItem(storageKey);
      if (!saved) {
        const array = new Uint8Array(32);
        window.crypto.getRandomValues(array);
        saved = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(storageKey, saved);
      }
      const derived = await this.deriveAesKey(saved);
      return derived.cryptoKey;
    } catch {
      return null;
    }
  }

  private async initMasterKey(namespace: string) {
    try {
      const storageKey = this.keyName(this.MASTER_KEY_BASE, namespace);
      let saved = localStorage.getItem(storageKey);
      if (!saved) {
        const array = new Uint8Array(32);
        window.crypto.getRandomValues(array);
        saved = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(storageKey, saved);
      }
      await this.setRawKeyForNamespace(saved, namespace);
    } catch (e) {
      console.warn('Crypto init error', e);
      this.activeKeyFingerprint.set('LOCAL_DEV_SALT');
    }
  }

  async setRawKey(hexString: string): Promise<void> {
    await this.setRawKeyForNamespace(hexString, this.vaultContext.activeNamespace());
  }

  private async setRawKeyForNamespace(hexString: string, namespace: string): Promise<void> {
    try {
      const derived = await this.deriveAesKey(hexString);
      localStorage.setItem(this.keyName(this.MASTER_KEY_BASE, namespace), derived.raw);
      if (namespace === this.vaultContext.activeNamespace()) {
        this.rawKeyString = derived.raw;
        this.activeKeyFingerprint.set(derived.fingerprint);
        this.cryptoKey = derived.cryptoKey;
        this.isVaultUnlocked.set(true);
      }
    } catch (e) {
      console.error('Failed to import AES key', e);
    }
  }

  async generateNewMasterKey(): Promise<string> {
    const array = new Uint8Array(32);
    window.crypto.getRandomValues(array);
    const hex = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
    await this.setRawKey(hex);
    return hex;
  }

  getRawKey(): string {
    return this.rawKeyString;
  }

  toggleAtRestEncryption(enabled: boolean) {
    this.isAtRestEncryptionEnabled.set(enabled);
    localStorage.setItem(this.keyName(this.ENCRYPTION_ENABLED_BASE), JSON.stringify(enabled));
  }

  async encryptText(plaintext: string, targetNamespace?: string): Promise<string> {
    await this.ensureReady();
    const ns = targetNamespace ? this.vaultContext.normalizeNamespace(targetNamespace) : this.vaultContext.activeNamespace();
    const encryptionEnabled = targetNamespace ? this.loadEncryptionPreference(ns) : this.isAtRestEncryptionEnabled();
    const activeKey = ns === this.vaultContext.activeNamespace() && this.cryptoKey
      ? this.cryptoKey
      : await this.getOrCreateKeyForNamespace(ns);

    if (!encryptionEnabled || !activeKey) {
      return plaintext;
    }
    try {
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const encoder = new TextEncoder();
      const ciphertext = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        activeKey,
        encoder.encode(plaintext)
      );
      const combined = new Uint8Array(iv.length + ciphertext.byteLength);
      combined.set(iv, 0);
      combined.set(new Uint8Array(ciphertext), iv.length);

      const base64 = btoa(String.fromCharCode(...combined));
      return `__ELOQUI_ENC_V1__:${base64}`;
    } catch (e) {
      console.error('Encryption failed, storing as plaintext', e);
      return plaintext;
    }
  }

  async decryptText(payload: string, sourceNamespace?: string): Promise<string> {
    await this.ensureReady();
    if (!payload || !payload.startsWith('__ELOQUI_ENC_V1__:')) {
      return payload;
    }
    const ns = sourceNamespace ? this.vaultContext.normalizeNamespace(sourceNamespace) : this.vaultContext.activeNamespace();
    const activeKey = ns === this.vaultContext.activeNamespace() && this.cryptoKey
      ? this.cryptoKey
      : await this.getOrCreateKeyForNamespace(ns);

    if (!activeKey) {
      return payload;
    }
    try {
      const base64 = payload.replace('__ELOQUI_ENC_V1__:', '');
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const iv = bytes.slice(0, 12);
      const ciphertext = bytes.slice(12);

      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        activeKey,
        ciphertext
      );
      return new TextDecoder().decode(decrypted);
    } catch (e) {
      console.warn('Decryption failed, might be using different key', e);
      return payload;
    }
  }

  saveApiKey(config: ApiKeyConfig) {
    const existing = this.apiKeys().filter(k => k.provider !== config.provider || k.name !== config.name);
    const updated = [...existing, config];
    this.apiKeys.set(updated);
    localStorage.setItem(this.keyName(this.BYOK_API_KEYS_BASE), JSON.stringify(updated));
  }

  removeApiKey(name: string) {
    const updated = this.apiKeys().filter(k => k.name !== name);
    this.apiKeys.set(updated);
    localStorage.setItem(this.keyName(this.BYOK_API_KEYS_BASE), JSON.stringify(updated));
  }

  getActiveKeyForProvider(provider: string): string | undefined {
    if (provider === 'gemini') return undefined;
    const found = this.apiKeys().find(k => k.provider === provider && k.isActive && k.key?.trim());
    return found?.key;
  }

  getActiveEndpointForProvider(provider: string): string | undefined {
    const found = this.apiKeys().find(k => k.provider === provider && k.isActive && k.endpointUrl?.trim());
    if (found?.endpointUrl?.trim()) return found.endpointUrl.trim();
    if (provider === 'arena') return 'https://api.arena.ai/v1';
    return undefined;
  }
}
