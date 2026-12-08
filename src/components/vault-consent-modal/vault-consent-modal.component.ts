import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { VaultContextService } from '../../services/vault-context.service';

@Component({
  selector: 'app-vault-consent-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule],
  template: `
    <!-- Account Transition Draft Handling Dialog -->
    @if (vaultContext.transitionPrompt(); as prompt) {
      <div class="m3-scrim" role="dialog" aria-modal="true" aria-labelledby="transition-dialog-title">
        <div class="m3-dialog m3-dialog--md">
          <div class="m3-dialog-header">
            <div class="m3-dialog-icon m3-dialog-icon--primary">
              <mat-icon fontSet="material-symbols-rounded">swap_horiz</mat-icon>
            </div>
            <div>
              <h2 id="transition-dialog-title" class="m3-dialog-title">Local Guest Drafts Detected</h2>
              <p class="m3-dialog-subtitle">
                Signing into <strong>{{ prompt.targetEmail || prompt.targetName }}</strong> isolates your account workspace from the Guest Vault. Choose how to handle your {{ prompt.drafts.length }} local {{ prompt.drafts.length === 1 ? 'draft' : 'drafts' }}.
              </p>
            </div>
          </div>

          <div class="m3-dialog-body">
            <div class="m3-surface-list">
              @for (draft of prompt.drafts; track draft.id) {
                <div class="m3-surface-list-row">
                  <div class="m3-surface-list-title">{{ draft.title || 'Untitled Book' }}</div>
                  <div class="m3-surface-list-meta">
                    {{ draft.chapterCount }} {{ draft.chapterCount === 1 ? 'chapter' : 'chapters' }}
                  </div>
                </div>
              }
            </div>

            <div class="m3-callout m3-callout--info">
              <mat-icon fontSet="material-symbols-rounded">shield</mat-icon>
              <span>Keeping drafts separate ensures your local guest manuscripts never mix unintentionally into another writer's cloud account.</span>
            </div>
          </div>

          <div class="m3-dialog-actions m3-dialog-actions--stack-mobile">
            <button
              matButton="tonal"
              type="button"
              (click)="vaultContext.resolveAccountTransitionChoice('discard_guest')"
              class="m3-btn-danger-text"
            >
              Discard Guest Drafts
            </button>
            <div class="m3-dialog-actions-group">
              <button
                matButton="tonal"
                type="button"
                (click)="vaultContext.resolveAccountTransitionChoice('keep_separate')"
              >
                Keep Separate in Guest Vault
              </button>
              <button
                mat-flat-button
                color="primary"
                type="button"
                (click)="vaultContext.resolveAccountTransitionChoice('migrate_to_account')"
              >
                Migrate Drafts to Account
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- Polite Local Vault Wipe Consent Dialog (Typed Confirmation Phrase, NOT Account Password) -->
    @if (vaultContext.wipeConsentPrompt(); as wipe) {
      <div class="m3-scrim" role="dialog" aria-modal="true" aria-labelledby="wipe-dialog-title">
        <div class="m3-dialog m3-dialog--sm">
          <div class="m3-dialog-header">
            <div class="m3-dialog-icon m3-dialog-icon--warn">
              <mat-icon fontSet="material-symbols-rounded">verified_user</mat-icon>
            </div>
            <div>
              <h2 id="wipe-dialog-title" class="m3-dialog-title">{{ wipe.title }}</h2>
              <p class="m3-dialog-subtitle">{{ wipe.targetLabel }}</p>
            </div>
          </div>

          <div class="m3-dialog-body">
            <p class="m3-body-text">{{ wipe.description }}</p>

            <div class="m3-callout m3-callout--neutral">
              <mat-icon fontSet="material-symbols-rounded">cloud_done</mat-icon>
              <span>Cloud-synced manuscripts already saved in Firebase or external remotes will <strong>not</strong> be deleted.</span>
            </div>

            <div class="m3-field-group">
              <label for="vault-consent-phrase" class="m3-field-label">
                Confirmation phrase (not your account password) — type <code>{{ wipe.confirmPhrase }}</code> to confirm:
              </label>
              <input
                id="vault-consent-phrase"
                type="text"
                class="m3-text-input m3-mono-input"
                [ngModel]="phraseInput()"
                (ngModelChange)="phraseInput.set($event)"
                [placeholder]="wipe.confirmPhrase"
                autocomplete="off"
                spellcheck="false"
              />
            </div>
          </div>

          <div class="m3-dialog-actions">
            <button
              mat-button
              type="button"
              (click)="cancelWipe()"
            >
              Cancel
            </button>
            <button
              mat-flat-button
              type="button"
              class="m3-btn-warn"
              [disabled]="phraseInput().trim().toUpperCase() !== wipe.confirmPhrase.toUpperCase()"
              (click)="confirmWipe()"
            >
              Confirm & Continue
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class VaultConsentModalComponent {
  vaultContext = inject(VaultContextService);
  readonly phraseInput = signal('');

  constructor() {
    effect(() => {
      // Clear previous input whenever a new consent prompt opens or closes
      this.vaultContext.wipeConsentPrompt();
      this.phraseInput.set('');
    });
  }

  cancelWipe() {
    this.phraseInput.set('');
    this.vaultContext.resolveWipeConsent(false);
  }

  confirmWipe() {
    const prompt = this.vaultContext.wipeConsentPrompt();
    if (!prompt) return;
    if (this.phraseInput().trim().toUpperCase() !== prompt.confirmPhrase.toUpperCase()) return;
    this.phraseInput.set('');
    this.vaultContext.resolveWipeConsent(true);
  }
}
