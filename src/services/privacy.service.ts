import { Injectable, inject, signal } from '@angular/core';
import { VaultContextService } from './vault-context.service';

export interface AuditEvent {
  id: string;
  timestamp: number;
  category: 'document' | 'encryption' | 'ai_inference' | 'byok' | 'auth';
  action: string;
  details: string;
  userEmail: string;
  status: 'allowed' | 'encrypted' | 'revoked' | 'processed';
}

export interface PrivacyPolicyItem {
  id: string;
  title: string;
  status: 'guaranteed' | 'enforced' | 'user_controlled';
  description: string;
  icon: string;
}

@Injectable({
  providedIn: 'root'
})
export class PrivacyService {
  private vaultContext = inject(VaultContextService);

  private readonly AUDIT_BASE = 'eloqui_privacy_audit_log';
  private readonly TELEMETRY_BASE = 'eloqui_telemetry_disabled';

  readonly auditLogs = signal<AuditEvent[]>([]);
  readonly isZeroTelemetry = signal<boolean>(true);

  readonly policies: PrivacyPolicyItem[] = [
    {
      id: 'zero_retention',
      title: 'Zero Data Retention on Inference',
      status: 'guaranteed',
      description: 'Prompts, grammar checks, and block text are never saved or retained by LLM inference providers after completion.',
      icon: 'shield'
    },
    {
      id: 'local_encryption',
      title: 'AES-GCM-256 Client Encryption',
      status: 'enforced',
      description: 'Your documents, keys, and chapters are encrypted at rest on your machine before saving to IndexedDB using your private cryptographic key.',
      icon: 'lock'
    },
    {
      id: 'no_training',
      title: 'No Model Training On User Data',
      status: 'guaranteed',
      description: 'Neither Eloqui nor the model endpoints use your writing or documents for AI foundation model training.',
      icon: 'block'
    },
    {
      id: 'byok_isolation',
      title: 'Direct Provider BYOK Routing',
      status: 'user_controlled',
      description: 'When using Bring Your Own Key, API calls route directly to your chosen endpoints without proxy storage or telemetry.',
      icon: 'vpn_key'
    },
    {
      id: 'unbiased_neutrality',
      title: 'Impartial & Unbiased Processing',
      status: 'guaranteed',
      description: 'Equal, objective support across Filtered and Unfiltered modes with zero ideological, moral, or editorial lecturing. Preserves complete authorial autonomy.',
      icon: 'balance'
    }
  ];

  constructor() {
    this.reloadForNamespace(this.vaultContext.activeNamespace());
  }

  private keyName(base: string, namespace?: string): string {
    const ns = namespace ? this.vaultContext.normalizeNamespace(namespace) : this.vaultContext.activeNamespace();
    return this.vaultContext.scopedKey(ns, base);
  }

  reloadForNamespace(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    this.auditLogs.set(this.loadAuditLogs(ns));
    this.isZeroTelemetry.set(this.loadTelemetryPreference(ns));

    if (this.auditLogs().length === 0) {
      this.logEventForNamespace(ns, {
        category: 'auth',
        action: 'Isolated Vault Session Initialized',
        details: `Cryptographic workspace ready for ${ns === 'guest' ? 'Local Guest Vault' : 'Authenticated Account Vault'}`,
        userEmail: this.vaultContext.activeAccountLabel(),
        status: 'encrypted'
      });
    }
  }

  clearNamespaceAudit(namespace: string) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    try {
      localStorage.removeItem(this.keyName(this.AUDIT_BASE, ns));
      localStorage.removeItem(this.keyName(this.TELEMETRY_BASE, ns));
    } catch {}
    if (ns === this.vaultContext.activeNamespace()) {
      this.auditLogs.set([]);
      this.isZeroTelemetry.set(true);
    }
  }

  private loadAuditLogs(namespace: string): AuditEvent[] {
    try {
      const stored = localStorage.getItem(this.keyName(this.AUDIT_BASE, namespace));
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  private loadTelemetryPreference(namespace: string): boolean {
    try {
      const stored = localStorage.getItem(this.keyName(this.TELEMETRY_BASE, namespace));
      return stored ? JSON.parse(stored) : true;
    } catch {
      return true;
    }
  }

  logEvent(event: Omit<AuditEvent, 'id' | 'timestamp'>) {
    this.logEventForNamespace(this.vaultContext.activeNamespace(), event);
  }

  private logEventForNamespace(namespace: string, event: Omit<AuditEvent, 'id' | 'timestamp'>) {
    const ns = this.vaultContext.normalizeNamespace(namespace);
    const resolvedActor =
      event.userEmail && event.userEmail !== 'current_user'
        ? event.userEmail
        : this.vaultContext.activeAccountLabel();
    const newEvent: AuditEvent = {
      ...event,
      userEmail: resolvedActor,
      id: 'aud_' + Math.random().toString(36).substring(2, 9),
      timestamp: Date.now()
    };
    const baseLogs = ns === this.vaultContext.activeNamespace() ? this.auditLogs() : this.loadAuditLogs(ns);
    const updated = [newEvent, ...baseLogs.slice(0, 99)];
    if (ns === this.vaultContext.activeNamespace()) {
      this.auditLogs.set(updated);
    }
    try {
      localStorage.setItem(this.keyName(this.AUDIT_BASE, ns), JSON.stringify(updated));
    } catch {}
  }

  setZeroTelemetry(enabled: boolean) {
    this.isZeroTelemetry.set(enabled);
    localStorage.setItem(this.keyName(this.TELEMETRY_BASE), JSON.stringify(enabled));
    this.logEvent({
      category: 'byok',
      action: enabled ? 'Zero-Telemetry Enforced' : 'Standard Mode Enabled',
      details: 'User modified data transmission policy in Privacy Dashboard',
      userEmail: this.vaultContext.activeAccountLabel(),
      status: 'allowed'
    });
  }

  clearAuditLogs() {
    this.auditLogs.set([]);
    try {
      localStorage.removeItem(this.keyName(this.AUDIT_BASE));
    } catch {}
  }

  exportAuditLogsJson(): string {
    return JSON.stringify(this.auditLogs(), null, 2);
  }
}
