import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiKeyConfig, CryptoService } from '../../services/crypto.service';
import { PrivacyService } from '../../services/privacy.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SelectComponent,
  UiSelectOption
} from '../ui';

@Component({
  selector: 'app-byok-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    SelectComponent,
    AlertCalloutComponent
  ],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="BYOK & Zero-Knowledge Cryptography" (close)="close.emit()">
      <app-ui-modal-header
        title="BYOK & Zero-Knowledge Cryptography"
        subtitle="Bring Your Own Key encryption at rest and direct provider transit"
        tone="elevated"
        (close)="close.emit()"
      >
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-status-success-soft text-status-success-text border border-status-success-border flex items-center justify-center"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 2l-2 2m-1-1l-3 3m2 2l-3 3m2 2l-3 3M3 13a7 7 0 1 0 14 0 7 7 0 1 0-14 0z" />
          </svg>
        </div>
      </app-ui-modal-header>

      <div class="space-y-6">
        <!-- Cryptographic Architecture Banner -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-1.5">
            <div class="flex items-center gap-2 text-xs font-bold text-ink uppercase tracking-wider">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-status-success-text">
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              Encryption At Rest
            </div>
            <p class="text-xs text-ink-secondary">
              All document blocks, chapters, and chats are encrypted using <strong>AES-GCM-256</strong> on your device before writing to IndexedDB.
            </p>
            <div class="text-[11px] font-mono text-status-success-text">
              Algorithm: AES-GCM 256-bit + IV
            </div>
          </app-ui-container>

          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-1.5">
            <div class="flex items-center gap-2 text-xs font-bold text-ink uppercase tracking-wider">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-status-info-text">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              Encryption In Transit
            </div>
            <p class="text-xs text-ink-secondary">
              All model inference requests travel directly over <strong>TLS 1.3</strong> straight to the inference node with zero telemetry retention.
            </p>
            <div class="text-[11px] font-mono text-status-info-text">
              Transport: TLS 1.3 Direct Outbound
            </div>
          </app-ui-container>
        </div>

        <!-- Master Encryption Key Management -->
        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-4">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-ink">Your Master Document Encryption Key</h3>
              <p class="text-xs text-ink-muted">Only you hold this key. If lost, encrypted documents cannot be recovered.</p>
            </div>

            <label class="flex items-center gap-2 cursor-pointer text-xs font-medium text-ink-secondary shrink-0">
              <span>Enable AES-256:</span>
              <input
                type="checkbox"
                [checked]="cryptoService.isAtRestEncryptionEnabled()"
                (change)="toggleAtRest($event)"
                class="sr-only peer"
              />
              <div class="w-9 h-5 bg-subtle border border-hairline-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-hairline-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-status-success relative"></div>
            </label>
          </div>

          <!-- Key Fingerprint Display -->
          <app-ui-container surface="elevated" padding="xs" radius="md" border="subtle">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-xs font-semibold text-ink-muted shrink-0">SHA-256 Fingerprint:</span>
                <span class="text-xs font-mono font-bold text-ink truncate">{{ cryptoService.activeKeyFingerprint() }}</span>
              </div>
              <span class="text-[11px] font-medium text-status-success-text shrink-0">Active & Valid</span>
            </div>
          </app-ui-container>

          <!-- Key Actions -->
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <app-ui-button variant="secondary" size="sm" (click)="revealKey.set(!revealKey())">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              {{ revealKey() ? 'Hide Raw Key' : 'Reveal Raw Key' }}
            </app-ui-button>

            <app-ui-button variant="secondary" size="sm" (click)="exportKeyFile()">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download .key File
            </app-ui-button>

            @if (!confirmingRotate()) {
              <app-ui-button variant="success" size="sm" (click)="confirmingRotate.set(true)">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 2v6h-6" />
                  <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
                  <path d="M3 22v-6h6" />
                  <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
                </svg>
                Rotate / Generate Key
              </app-ui-button>
            } @else {
              <app-ui-button variant="danger" size="sm" (click)="generateNewKey()">
                Confirm Key Rotation
              </app-ui-button>
              <app-ui-button variant="ghost" size="sm" (click)="confirmingRotate.set(false)">
                Cancel
              </app-ui-button>
            }
          </div>

          @if (confirmingRotate()) {
            <app-ui-alert-callout
              tone="warning"
              [compact]="true"
              title="Back up your current key first"
              description="Generating a new master AES key will re-key future encryption. Download your current .key file before confirming."
            ></app-ui-alert-callout>
          }

          @if (revealKey()) {
            <app-ui-alert-callout tone="warning" [compact]="true" title="Raw 256-bit Hex Key (Store Safely)">
              <div class="mt-2">
                <app-ui-input
                  [value]="cryptoService.getRawKey()"
                  [readonly]="true"
                  [monospace]="true"
                  [selectAllOnFocus]="true"
                  size="sm"
                  ariaLabel="Raw 256-bit Hex Key"
                ></app-ui-input>
              </div>
            </app-ui-alert-callout>
          }
        </app-ui-container>

        <!-- Bring Your Own API Keys (BYOK LLM Providers) -->
        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-ink">Bring Your Own API Keys (BYOK)</h3>
              <p class="text-xs text-ink-muted">Configure personal API tokens for OpenAI, Anthropic, Groq, or OpenRouter</p>
            </div>
            <app-ui-button variant="primary" size="sm" (click)="toggleAddKeyForm()">
              {{ isAddingKey() ? 'Close Form' : '+ Add Key' }}
            </app-ui-button>
          </div>

          <!-- Add Key Form -->
          @if (isAddingKey()) {
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-3">
              @if (keyFormError()) {
                <app-ui-alert-callout tone="danger" [compact]="true" [description]="keyFormError()"></app-ui-alert-callout>
              }

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <app-ui-form-field label="Provider" forId="byok-provider">
                  <app-ui-select
                    selectId="byok-provider"
                    size="sm"
                    [(ngModel)]="newKey.provider"
                    [options]="providerOptions"
                  ></app-ui-select>
                </app-ui-form-field>

                <app-ui-form-field label="Key Label" forId="byok-label" [required]="true">
                  <app-ui-input
                    inputId="byok-label"
                    size="sm"
                    [(ngModel)]="newKey.name"
                    [invalid]="!!keyFormError() && !newKey.name.trim()"
                    placeholder="e.g. My Personal Production Key"
                  ></app-ui-input>
                </app-ui-form-field>

                <div class="sm:col-span-2">
                  <app-ui-form-field label="API Secret Key" forId="byok-secret" [required]="true">
                    <app-ui-input
                      inputId="byok-secret"
                      type="password"
                      size="sm"
                      [monospace]="true"
                      [(ngModel)]="newKey.key"
                      [invalid]="!!keyFormError() && !newKey.key.trim()"
                      placeholder="sk-..."
                    ></app-ui-input>
                  </app-ui-form-field>
                </div>
              </div>

              <div class="flex justify-end gap-2">
                <app-ui-button variant="ghost" size="sm" (click)="cancelAddKey()">Cancel</app-ui-button>
                <app-ui-button variant="success" size="sm" (click)="saveNewApiKey()">Save Key</app-ui-button>
              </div>
            </app-ui-container>
          }

          <!-- Active BYOK Keys List -->
          <div class="space-y-2">
            @for (k of cryptoService.apiKeys(); track k.name) {
              <app-ui-container surface="elevated" padding="xs" radius="md" border="subtle" [interactive]="true">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-2.5 h-2.5 rounded-full bg-status-success shrink-0"></span>
                    <div class="min-w-0">
                      <span class="text-xs font-semibold text-ink block truncate">{{ k.name }}</span>
                      <span class="text-[10px] text-ink-muted uppercase tracking-wider">
                        {{ k.provider }} · Added {{ k.addedAt | date:'shortDate' }}
                      </span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="text-[11px] font-mono text-ink-secondary bg-surface px-2 py-0.5 rounded-ds-sm border border-hairline">
                      {{ k.key ? (k.key.substring(0, 4) + '••••' + k.key.slice(-4)) : 'System Default' }}
                    </span>
                    <app-ui-button
                      variant="ghost"
                      size="xs"
                      [iconOnly]="true"
                      title="Remove key"
                      ariaLabel="Remove key"
                      (click)="cryptoService.removeApiKey(k.name)"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-status-danger-text">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </app-ui-button>
                  </div>
                </div>
              </app-ui-container>
            }
          </div>
        </app-ui-container>
      </div>

      <app-ui-modal-footer align="end" tone="elevated">
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ByokModalComponent {
  cryptoService = inject(CryptoService);
  privacyService = inject(PrivacyService);
  @Output() close = new EventEmitter<void>();

  revealKey = signal<boolean>(false);
  isAddingKey = signal<boolean>(false);
  confirmingRotate = signal<boolean>(false);
  keyFormError = signal<string>('');

  readonly providerOptions: UiSelectOption[] = [
    { value: 'gemini', label: 'Google Gemini' },
    { value: 'openai', label: 'OpenAI (GPT-4o)' },
    { value: 'groq', label: 'Groq (Ultra-fast Llama-3)' },
    { value: 'anthropic', label: 'Anthropic Claude' },
    { value: 'openrouter', label: 'OpenRouter' },
    { value: 'custom', label: 'Custom Endpoint' }
  ];

  newKey: ApiKeyConfig = {
    provider: 'openai',
    name: '',
    key: '',
    isActive: true,
    addedAt: Date.now()
  };

  toggleAddKeyForm() {
    this.keyFormError.set('');
    this.isAddingKey.update((v) => !v);
  }

  cancelAddKey() {
    this.keyFormError.set('');
    this.isAddingKey.set(false);
  }

  toggleAtRest(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.cryptoService.toggleAtRestEncryption(checked);
    this.privacyService.logEvent({
      category: 'encryption',
      action: checked ? 'AES-GCM Encryption Enabled' : 'AES-GCM Encryption Disabled',
      details: 'Storage policy modified by user',
      userEmail: 'current_user',
      status: 'allowed'
    });
  }

  async generateNewKey() {
    await this.cryptoService.generateNewMasterKey();
    this.confirmingRotate.set(false);
    this.privacyService.logEvent({
      category: 'encryption',
      action: 'Master Encryption Key Rotated',
      details: 'New 256-bit AES-GCM master key derived',
      userEmail: 'current_user',
      status: 'encrypted'
    });
  }

  exportKeyFile() {
    const raw = this.cryptoService.getRawKey();
    const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eloqui-master-vault-${Date.now()}.key`;
    a.click();
    URL.revokeObjectURL(url);
  }

  saveNewApiKey() {
    if (!this.newKey.name.trim() || !this.newKey.key.trim()) {
      this.keyFormError.set('Please provide both a key label and secret key string.');
      return;
    }
    this.keyFormError.set('');
    this.cryptoService.saveApiKey({ ...this.newKey, name: this.newKey.name.trim(), addedAt: Date.now() });
    this.privacyService.logEvent({
      category: 'byok',
      action: 'Custom Provider Key Added',
      details: `Key registered for ${this.newKey.provider} (${this.newKey.name.trim()})`,
      userEmail: 'current_user',
      status: 'encrypted'
    });
    this.isAddingKey.set(false);
    this.newKey = {
      provider: 'openai',
      name: '',
      key: '',
      isActive: true,
      addedAt: Date.now()
    };
  }
}
