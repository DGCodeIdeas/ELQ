import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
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
    MatIconModule,
    MatSlideToggleModule,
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
  styles: [`
    .byok-stack { display: flex; flex-direction: column; gap: 18px; }
    .byok-stack-sm { display: flex; flex-direction: column; gap: 12px; }
    .byok-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .byok-eyebrow {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.75rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-primary);
    }
    .byok-desc {
      margin: 4px 0 0;
      font-size: 0.78125rem;
      line-height: 1.5;
      color: var(--ds-text-secondary);
    }
    .byok-mono-note {
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      margin-top: 6px;
    }
    .byok-key-badge {
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
      background-color: var(--ds-bg-subtle);
      padding: 3px 8px;
      border-radius: var(--ds-radius-sm);
    }
    .byok-dot {
      width: 9px;
      height: 9px;
      border-radius: 9999px;
      background-color: var(--ds-success);
      flex-shrink: 0;
    }
    .byok-span-2 {
      grid-column: span 2 / span 2;
    }
    @media (max-width: 768px) {
      .byok-span-2 { grid-column: span 1 / span 1; }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="BYOK & Zero-Knowledge Cryptography" (close)="close.emit()">
      <app-ui-modal-header
        title="BYOK & Zero-Knowledge Cryptography"
        subtitle="Bring Your Own Key encryption at rest and direct provider transit"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--success">
          <mat-icon fontSet="material-symbols-rounded">vpn_key</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="byok-stack">
        <div class="m3-grid-2">
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="byok-eyebrow">
              <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-success-text);font-size:16px;width:16px;height:16px;">lock</mat-icon>
              <span>Encryption At Rest</span>
            </div>
            <p class="byok-desc">
              All document blocks, chapters, and chats are encrypted using <strong>AES-GCM-256</strong> on your device before writing to IndexedDB.
            </p>
            <div class="byok-mono-note" style="color:var(--ds-success-text);">Algorithm: AES-GCM 256-bit + IV</div>
          </app-ui-container>

          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="byok-eyebrow">
              <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-info-text);font-size:16px;width:16px;height:16px;">verified_user</mat-icon>
              <span>Encryption In Transit</span>
            </div>
            <p class="byok-desc">
              All model inference requests travel directly over <strong>TLS 1.3</strong> straight to the inference node with zero telemetry retention.
            </p>
            <div class="byok-mono-note" style="color:var(--ds-info-text);">Transport: TLS 1.3 Direct Outbound</div>
          </app-ui-container>
        </div>

        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
          <div class="byok-stack-sm">
            <div class="byok-row">
              <div>
                <h3 class="byok-eyebrow" style="margin:0;">Your Master Document Encryption Key</h3>
                <p class="byok-desc" style="color:var(--ds-text-muted);">Only you hold this key. If lost, encrypted documents cannot be recovered.</p>
              </div>

              <mat-slide-toggle
                [checked]="cryptoService.isAtRestEncryptionEnabled()"
                (change)="toggleAtRest($event)"
              >
                Enable AES-256
              </mat-slide-toggle>
            </div>

            <app-ui-container surface="elevated" padding="xs" radius="md" border="subtle">
              <div class="byok-row">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <span style="font-size:0.75rem;font-weight:600;color:var(--ds-text-muted);">SHA-256 Fingerprint:</span>
                  <span class="eloqui-mono" style="font-size:0.75rem;font-weight:700;color:var(--ds-text-primary);overflow:hidden;text-overflow:ellipsis;">{{ cryptoService.activeKeyFingerprint() }}</span>
                </div>
                <span style="font-size:0.71875rem;font-weight:600;color:var(--ds-success-text);">Active & Valid</span>
              </div>
            </app-ui-container>

            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <app-ui-button variant="secondary" size="sm" (click)="revealKey.set(!revealKey())">
                <mat-icon fontSet="material-symbols-rounded">{{ revealKey() ? 'visibility_off' : 'visibility' }}</mat-icon>
                <span>{{ revealKey() ? 'Hide Raw Key' : 'Reveal Raw Key' }}</span>
              </app-ui-button>

              <app-ui-button variant="secondary" size="sm" (click)="exportKeyFile()">
                <mat-icon fontSet="material-symbols-rounded">download</mat-icon>
                <span>Download .key File</span>
              </app-ui-button>

              @if (!confirmingRotate()) {
                <app-ui-button variant="success" size="sm" (click)="confirmingRotate.set(true)">
                  <mat-icon fontSet="material-symbols-rounded">autorenew</mat-icon>
                  <span>Rotate / Generate Key</span>
                </app-ui-button>
              } @else {
                <app-ui-button variant="danger" size="sm" (click)="generateNewKey()">Confirm Key Rotation</app-ui-button>
                <app-ui-button variant="ghost" size="sm" (click)="confirmingRotate.set(false)">Cancel</app-ui-button>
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
                <div style="margin-top:8px;">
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
          </div>
        </app-ui-container>

        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
          <div class="byok-stack-sm">
            <div class="byok-row">
              <div>
                <h3 class="byok-eyebrow" style="margin:0;">Bring Your Own API Keys (BYOK)</h3>
                <p class="byok-desc" style="color:var(--ds-text-muted);">Configure personal API tokens for external providers (Arena AI, OpenRouter, Groq, Mistral, Cohere, Hugging Face, Cerebras, Together AI, OpenAI, Anthropic)</p>
              </div>
              <app-ui-button variant="primary" size="sm" (click)="toggleAddKeyForm()">
                {{ isAddingKey() ? 'Close Form' : '+ Add Key' }}
              </app-ui-button>
            </div>

            @if (isAddingKey()) {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="byok-stack-sm">
                  @if (keyFormError()) {
                    <app-ui-alert-callout tone="danger" [compact]="true" [description]="keyFormError()"></app-ui-alert-callout>
                  }

                  <div class="m3-grid-2">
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

                    <div class="byok-span-2">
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

                    @if (newKey.provider === 'arena') {
                      <div class="byok-span-2">
                        <app-ui-form-field label="Arena OpenAI-Compatible Base URL" forId="byok-arena-url">
                          <app-ui-input
                            inputId="byok-arena-url"
                            size="sm"
                            [monospace]="true"
                            [(ngModel)]="newKey.endpointUrl"
                            placeholder="https://api.arena.ai/v1"
                          ></app-ui-input>
                        </app-ui-form-field>
                        <p class="byok-desc" style="margin:4px 0 0;color:var(--ds-text-muted);">
                          Anthropic-compatible clients use root <span class="eloqui-mono">https://api.arena.ai</span> (without <span class="eloqui-mono">/v1</span>).
                        </p>
                      </div>
                    }
                  </div>

                  <div style="display:flex;justify-content:flex-end;gap:8px;">
                    <app-ui-button variant="ghost" size="sm" (click)="cancelAddKey()">Cancel</app-ui-button>
                    <app-ui-button variant="success" size="sm" (click)="saveNewApiKey()">Save Key</app-ui-button>
                  </div>
                </div>
              </app-ui-container>
            }

            <div style="display:flex;flex-direction:column;gap:8px;">
              @for (k of cryptoService.apiKeys(); track k.name) {
                <app-ui-container surface="elevated" padding="xs" radius="md" border="subtle" [interactive]="true">
                  <div class="byok-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      <span class="byok-dot"></span>
                      <div style="min-width:0;">
                        <span style="display:block;font-size:0.78125rem;font-weight:600;color:var(--ds-text-primary);">{{ k.name }}</span>
                        <span style="display:block;font-size:0.6875rem;color:var(--ds-text-muted);text-transform:uppercase;">
                          {{ k.provider }} · Added {{ k.addedAt | date:'shortDate' }}
                        </span>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                      <span class="byok-key-badge">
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
                        <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-danger-text);font-size:16px;width:16px;height:16px;">delete</mat-icon>
                      </app-ui-button>
                    </div>
                  </div>
                </app-ui-container>
              }
            </div>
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
    { value: 'arena', label: 'Arena AI (Paid BYOK · api.arena.ai)' },
    { value: 'openrouter', label: 'OpenRouter (:free & Paid)' },
    { value: 'groq', label: 'Groq (Ultra-Fast LPU)' },
    { value: 'mistral', label: 'Mistral La Plateforme' },
    { value: 'cohere', label: 'Cohere Trial' },
    { value: 'cerebras', label: 'Cerebras Wafer Cloud' },
    { value: 'huggingface', label: 'Hugging Face Router' },
    { value: 'together', label: 'Together AI' },
    { value: 'openai', label: 'OpenAI' },
    { value: 'anthropic', label: 'Anthropic Claude' },
    { value: 'custom', label: 'Custom Endpoint' }
  ];

  newKey: ApiKeyConfig = {
    provider: 'arena',
    name: '',
    key: '',
    endpointUrl: 'https://api.arena.ai/v1',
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

  toggleAtRest(event: MatSlideToggleChange) {
    const checked = event.checked;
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
    this.cryptoService.saveApiKey({
      ...this.newKey,
      name: this.newKey.name.trim(),
      endpointUrl: this.newKey.provider === 'arena'
        ? (this.newKey.endpointUrl?.trim() || 'https://api.arena.ai/v1')
        : this.newKey.endpointUrl?.trim() || undefined,
      addedAt: Date.now()
    });
    this.privacyService.logEvent({
      category: 'byok',
      action: 'Custom Provider Key Added',
      details: `Key registered for ${this.newKey.provider} (${this.newKey.name.trim()})`,
      userEmail: 'current_user',
      status: 'encrypted'
    });
    this.isAddingKey.set(false);
    this.newKey = {
      provider: 'arena',
      name: '',
      key: '',
      endpointUrl: 'https://api.arena.ai/v1',
      isActive: true,
      addedAt: Date.now()
    };
  }
}
