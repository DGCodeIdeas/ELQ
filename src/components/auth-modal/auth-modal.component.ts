import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AuthService } from '../../services/auth.service';
import { BlockService } from '../../services/block.service';
import { BackupService } from '../../services/backup.service';
import { VaultContextService } from '../../services/vault-context.service';
import {
  CustomFirebaseConfig,
  FirebaseSyncMode,
  StorageProviderService,
  StorageProviderType
} from '../../services/storage-provider.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  SelectComponent,
  TextareaComponent,
  UiSegmentedTab,
  UiSelectOption
} from '../ui';

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    MatSlideToggleModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    AlertCalloutComponent,
    SegmentedTabsComponent,
    SelectComponent,
    InputComponent,
    TextareaComponent,
    FormFieldComponent
  ],
  styles: [`
    .auth-stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .auth-stack-sm {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .auth-row-between {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .auth-row-wrap {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .auth-min-w0 {
      min-width: 0;
      flex: 1 1 auto;
    }
    .auth-eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ds-text-muted);
    }
    .auth-title {
      display: block;
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      margin-top: 2px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .auth-subtitle {
      display: block;
      font-size: 0.75rem;
      color: var(--ds-text-secondary);
      margin-top: 2px;
      line-height: 1.45;
    }
    .auth-meta {
      display: block;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      margin-top: 2px;
      line-height: 1.4;
    }
    .auth-avatar-row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .auth-avatar-img {
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      object-fit: cover;
      border: none;
      flex-shrink: 0;
    }
    .auth-avatar-fallback {
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      color: #ffffff;
      font-weight: 700;
      font-size: 0.9375rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .auth-role-label {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ds-text-muted);
      flex-shrink: 0;
    }
    .auth-role-label--active {
      color: var(--ds-success-text);
    }
    .auth-signin-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .auth-link-btn {
      background: transparent;
      border: none;
      padding: 4px 6px;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
      text-decoration: underline;
      cursor: pointer;
      transition: color 140ms ease;
    }
    .auth-link-btn:hover:not(:disabled) {
      color: var(--ds-accent-text);
    }
    .auth-link-btn--accent {
      color: var(--ds-accent-text);
      font-weight: 600;
      text-decoration: none;
    }
    .auth-link-btn--accent:hover {
      text-decoration: underline;
    }
    .auth-status-line {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.8125rem;
      font-weight: 500;
      margin-top: 3px;
    }
    .auth-status-dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      flex-shrink: 0;
    }
    .auth-status-dot--syncing,
    .auth-status-dot--warn { background-color: var(--ds-warning); }
    .auth-status-dot--paused { background-color: var(--ds-text-muted); }
    .auth-status-dot--error { background-color: var(--ds-danger); }
    .auth-status-dot--ok { background-color: var(--ds-success); }
    .auth-text--warn { color: var(--ds-warning-text); }
    .auth-text--error { color: var(--ds-danger-text); }
    .auth-text--ok { color: var(--ds-success-text); }
    .auth-text--muted { color: var(--ds-text-secondary); }
    .auth-divider-row {
      padding-top: 8px;
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
    }
    .auth-progress-track {
      width: 100%;
      height: 8px;
      border-radius: 9999px;
      background-color: var(--ds-bg-subtle);
      border: none;
      overflow: hidden;
    }
    .auth-progress-fill {
      height: 100%;
      transition: width 260ms ease;
      background-color: var(--ds-success);
    }
    .auth-progress-fill--warn { background-color: var(--ds-warning); }
    .auth-progress-fill--full { background-color: var(--ds-danger); }
    .auth-provider-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .auth-form-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .auth-form-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .auth-span-2 {
      grid-column: span 2 / span 2;
    }
    @media (max-width: 640px) {
      .auth-provider-grid,
      .auth-form-grid-2,
      .auth-form-grid-3 {
        grid-template-columns: minmax(0, 1fr);
      }
      .auth-span-2 {
        grid-column: span 1 / span 1;
      }
    }
    .auth-provider-card {
      text-align: left;
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 4px;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .auth-provider-card:hover {
      background-color: var(--ds-bg-subtle);
    }
    .auth-provider-card--selected {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .auth-provider-active {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-accent-text);
    }
    .auth-vault-policy {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .auth-namespace-badge {
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      color: var(--ds-accent-text);
      background-color: var(--ds-accent-soft);
      border: none;
      border-radius: var(--ds-radius-sm);
      padding: 2px 8px;
      white-space: nowrap;
      max-width: 12rem;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .auth-toggle-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: none;
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="xl" bodyPadding="md" ariaLabel="Account, Storage Provider & Sync" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Storage Freedom & Cloud Vault"
        title="Account & Storage Provider"
        subtitle="Manage isolated local vaults, sign-out hygiene, Firebase write limits, or custom cloud remotes"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">cloud_sync</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="auth-stack">
        <app-ui-segmented-tabs
          [tabs]="modalTabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="md"
          ariaLabel="Storage and account sections"
          (activeIdChange)="setActiveTab($event)"
        ></app-ui-segmented-tabs>

        @if (activeTab() === 'account') {
          <div class="auth-stack">
            @if (authService.authError() && storageProvider.isFirebaseProvider()) {
              <app-ui-alert-callout
                tone="danger"
                title="Authentication Notice"
                [description]="authService.authError()!"
              ></app-ui-alert-callout>
            }

            <!-- Active Provider & Isolated Namespace Summary -->
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
              <div class="auth-row-between">
                <div class="auth-min-w0">
                  <span class="auth-eyebrow">Active Storage Provider</span>
                  <span class="auth-title">{{ storageProvider.providerLabel() }}</span>
                  <span class="auth-meta">
                    Isolated Vault: <strong>{{ vaultContext.activeAccountLabel() }}</strong>
                  </span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                  <span class="auth-namespace-badge" [title]="'Namespace: ' + vaultContext.activeNamespace()">
                    ns:{{ vaultContext.activeNamespace() }}
                  </span>
                  <app-ui-button variant="outline" size="xs" (click)="activeTab.set('provider')">
                    Switch Provider
                  </app-ui-button>
                </div>
              </div>
            </app-ui-container>

            @if (storageProvider.isLocalOnly()) {
              <app-ui-alert-callout
                tone="neutral"
                title="Local Device Vault Active (Zero Remote Writes)"
                description="All manuscripts and chapters stay strictly in this browser's isolated IndexedDB vault. No Firebase or external cloud requests are made."
              >
                <div callout-actions>
                  <app-ui-button variant="secondary" size="xs" (click)="activeTab.set('provider')">
                    Choose Remote
                  </app-ui-button>
                </div>
              </app-ui-alert-callout>
            } @else if (storageProvider.isBackupRemoteProvider()) {
              <app-ui-container surface="surface" padding="sm" radius="lg" border="subtle">
                <div class="auth-stack-sm">
                  <div class="auth-row-between">
                    <div class="auth-min-w0">
                      <span class="auth-eyebrow">Custom Remote Target</span>
                      <span class="auth-title">{{ selectedBackupRemote()?.name || 'No remote configured' }}</span>
                      @if (selectedBackupRemote(); as remote) {
                        <span class="auth-meta">
                          {{ backupService.getRemoteLabel(remote.type) }}
                          @if (remote.type === 'download') {
                            · Manual trigger only
                          } @else if (!backupService.hasActiveAuth(remote)) {
                            · Session connection needed
                          } @else {
                            · Auto-syncs after {{ storageProvider.config().idleDebounceSeconds }}s idle (0 Firebase writes)
                          }
                        </span>
                      }
                    </div>
                    <app-ui-button
                      variant="secondary"
                      size="sm"
                      [loading]="backupService.isBackingUp()"
                      [disabled]="!selectedBackupRemote() || !backupService.hasActiveAuth(selectedBackupRemote()!)"
                      (click)="syncToCustomRemoteNow()"
                    >
                      <span>Sync Now</span>
                    </app-ui-button>
                  </div>

                  @if (selectedBackupRemote(); as remote) {
                    @if (!backupService.hasActiveAuth(remote)) {
                      <app-ui-alert-callout
                        tone="warning"
                        [compact]="true"
                        title="Session Authorization Needed"
                        description="Connect this remote for the active browser session before syncing. Credentials stay in memory only."
                      >
                        <div callout-actions>
                          @if (remote.type === 'google_drive') {
                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                              <app-ui-button
                                variant="primary"
                                size="xs"
                                [loading]="authService.isSigningIn()"
                                (click)="connectGoogleDriveFromAuth()"
                              >
                                Sign in with Google
                              </app-ui-button>
                              @if (authService.popupBlockedFallbackPrompt() === 'drive') {
                                <app-ui-button
                                  variant="outline"
                                  size="xs"
                                  [disabled]="authService.isSigningIn()"
                                  (click)="connectGoogleDriveRedirectFromAuth()"
                                >
                                  Use Redirect
                                </app-ui-button>
                              }
                            </div>
                          } @else if (remote.type === 'onedrive' || remote.type === 'dropbox') {
                            <app-ui-button
                              variant="primary"
                              size="xs"
                              [loading]="connectingOAuthRemote()"
                              (click)="connectOAuthFromAuth(remote.id, remote.type)"
                            >
                              Connect OAuth
                            </app-ui-button>
                          } @else {
                            <app-ui-button variant="secondary" size="xs" (click)="openBackupHub.emit()">
                              Configure
                            </app-ui-button>
                          }
                        </div>
                      </app-ui-alert-callout>
                    }
                  }

                  @if (syncSuccessNotice()) {
                    <app-ui-alert-callout tone="success" [compact]="true" [description]="syncSuccessNotice()!"></app-ui-alert-callout>
                  }
                  @if (remoteSyncError()) {
                    <app-ui-alert-callout tone="danger" [compact]="true" [description]="remoteSyncError()!"></app-ui-alert-callout>
                  }

                  <div class="auth-divider-row">
                    <span>Configure Google Drive, Dropbox, MEGA, pCloud, Box, S3, or Custom HTTP:</span>
                    <app-ui-button variant="outline" size="xs" (click)="openBackupHub.emit()">
                      Open Backup Hub
                    </app-ui-button>
                  </div>
                </div>
              </app-ui-container>
            } @else {
              <!-- Firebase Cloud or BYO Firebase Mode -->
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="auth-row-between">
                  <div class="auth-avatar-row">
                    @if (authService.currentUser().photoURL) {
                      <img
                        [src]="authService.currentUser().photoURL"
                        [alt]="authService.currentUser().name"
                        referrerPolicy="no-referrer"
                        class="auth-avatar-img"
                      />
                    } @else {
                      <div
                        class="auth-avatar-fallback"
                        [style.backgroundColor]="authService.currentUser().avatarBg"
                      >
                        {{ authService.currentUser().name.charAt(0) }}
                      </div>
                    }
                    <div class="auth-min-w0">
                      <span class="auth-title">{{ authService.currentUser().name }}</span>
                      <span class="auth-meta">{{ authService.currentUser().email }}</span>
                    </div>
                  </div>
                  <span
                    class="auth-role-label"
                    [class.auth-role-label--active]="authService.isCloudAuthenticated()"
                  >
                    {{ authService.roleLabel() }}
                  </span>
                </div>
              </app-ui-container>

              @if (storageProvider.isCustomFirebase() && !storageProvider.hasValidCustomFirebaseConfig()) {
                <app-ui-alert-callout
                  tone="warning"
                  title="Your Own Firebase Config Is Incomplete"
                  description="Enter your Firebase Web App API Key, Auth Domain, and Project ID in the Storage Provider & Limits tab before signing in."
                >
                  <div callout-actions>
                    <app-ui-button variant="secondary" size="xs" (click)="activeTab.set('provider')">
                      Configure
                    </app-ui-button>
                  </div>
                </app-ui-alert-callout>
              } @else if (!authService.isCloudAuthenticated()) {
                <app-ui-alert-callout
                  tone="info"
                  title="Sign in to sync across devices"
                  description="Your Guest Vault drafts stay isolated locally. Sign in with Google to switch into your account's isolated Firebase vault."
                ></app-ui-alert-callout>

                <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
                  <div class="auth-signin-card">
                    <span class="auth-subtitle">
                      Project: <strong class="eloqui-mono">{{ authService.activeFirebaseProjectId() }}</strong>
                    </span>
                    <app-ui-button
                      variant="primary"
                      size="md"
                      [fullWidth]="true"
                      [loading]="authService.isSigningIn()"
                      (click)="handleGoogleSignIn()"
                    >
                      <mat-icon fontSet="material-symbols-rounded">login</mat-icon>
                      <span>{{ authService.isSigningIn() ? 'Signing in with Google...' : 'Continue with Google' }}</span>
                    </app-ui-button>

                    @if (authService.popupBlockedFallbackPrompt() === 'google') {
                      <app-ui-button
                        variant="outline"
                        size="sm"
                        [fullWidth]="true"
                        [disabled]="authService.isSigningIn()"
                        (click)="handleGoogleRedirectSignIn()"
                      >
                        Continue via Full-Page Redirect (Browser / Mobile Fallback)
                      </app-ui-button>
                    } @else {
                      <button
                        type="button"
                        [disabled]="authService.isSigningIn()"
                        (click)="handleGoogleRedirectSignIn()"
                        class="auth-link-btn"
                      >
                        Popup blocked by Firefox, Opera Ad Blocker, or strict privacy? Use redirect sign-in
                      </button>
                    }
                  </div>
                </app-ui-container>
              } @else {
                <app-ui-container surface="surface" padding="sm" radius="lg" border="subtle">
                  <div class="auth-stack-sm">
                    <div class="auth-row-between">
                      <div class="auth-min-w0">
                        <span class="auth-eyebrow">Firebase Vault Sync</span>
                        <div class="auth-status-line">
                          @if (blockService.isCloudSyncing() || blockService.remoteStorage.syncStatus() === 'syncing') {
                            <span class="auth-status-dot auth-status-dot--syncing"></span>
                            <span class="auth-text--warn">Syncing changed chapters...</span>
                          } @else if (blockService.remoteStorage.syncStatus() === 'capped') {
                            <span class="auth-status-dot auth-status-dot--warn"></span>
                            <span class="auth-text--warn">Auto-sync paused (Daily write cap reached)</span>
                          } @else if (blockService.remoteStorage.syncStatus() === 'paused') {
                            <span class="auth-status-dot auth-status-dot--paused"></span>
                            <span class="auth-text--muted">Manual sync mode (0 auto-writes)</span>
                          } @else if (blockService.remoteStorage.syncStatus() === 'error') {
                            <span class="auth-status-dot auth-status-dot--error"></span>
                            <span class="auth-text--error">Sync issue detected</span>
                          } @else {
                            <span class="auth-status-dot auth-status-dot--ok"></span>
                            <span class="auth-text--ok">
                              {{ blockService.remoteStorage.remoteDocIds().size }} manuscript{{ blockService.remoteStorage.remoteDocIds().size === 1 ? '' : 's' }} synced
                            </span>
                          }
                        </div>
                      </div>

                      <app-ui-button
                        variant="secondary"
                        size="sm"
                        [loading]="blockService.isCloudSyncing()"
                        (click)="syncNow()"
                      >
                        <mat-icon fontSet="material-symbols-rounded">sync</mat-icon>
                        <span>Sync Now</span>
                      </app-ui-button>
                    </div>

                    @if (blockService.remoteStorage.lastSyncAt()) {
                      <div class="auth-divider-row">
                        <span>Last synced</span>
                        <span class="eloqui-mono">{{ blockService.remoteStorage.lastSyncAt() | date:'shortTime' }}</span>
                      </div>
                    }

                    @if (blockService.remoteStorage.writeLimitNotice()) {
                      <app-ui-alert-callout
                        tone="warning"
                        [compact]="true"
                        title="Write Quota Guard"
                        [description]="blockService.remoteStorage.writeLimitNotice()!"
                      ></app-ui-alert-callout>
                    }

                    @if (blockService.remoteStorage.lastSyncError()) {
                      <app-ui-alert-callout
                        tone="danger"
                        [compact]="true"
                        title="Cloud Sync Error"
                        [description]="blockService.remoteStorage.lastSyncError()!"
                      ></app-ui-alert-callout>
                    }

                    @if (syncSuccessNotice()) {
                      <app-ui-alert-callout
                        tone="success"
                        [compact]="true"
                        [description]="syncSuccessNotice()!"
                      ></app-ui-alert-callout>
                    }
                  </div>
                </app-ui-container>
              }

              <!-- Firebase Write Budget Card -->
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="auth-stack-sm">
                  <div class="auth-row-between">
                    <div class="auth-min-w0">
                      <span class="auth-title" style="font-size:0.8125rem;">Daily Firebase Write Budget</span>
                      <span class="auth-meta">
                        {{ storageProvider.config().firebaseSyncMode === 'manual_only' ? 'Manual-Only (0 auto-writes)' : 'Quota-Saver Auto (' + storageProvider.config().idleDebounceSeconds + 's idle · ' + storageProvider.config().minCooldownSeconds + 's cooldown)' }}
                      </span>
                    </div>
                    <div class="eloqui-mono" style="font-size:0.75rem;flex-shrink:0;">
                      <strong>{{ storageProvider.dailyWriteCount() }}</strong>
                      <span style="color:var(--ds-text-muted);"> / {{ storageProvider.config().maxDailyWriteOps }} ops</span>
                    </div>
                  </div>

                  <div class="auth-progress-track">
                    <div
                      class="auth-progress-fill"
                      [class.auth-progress-fill--full]="storageProvider.dailyUsagePercent() >= 100"
                      [class.auth-progress-fill--warn]="storageProvider.dailyUsagePercent() >= 75 && storageProvider.dailyUsagePercent() < 100"
                      [style.width.%]="storageProvider.dailyUsagePercent()"
                    ></div>
                  </div>

                  <div class="auth-row-between" style="font-size:0.71875rem;color:var(--ds-text-muted);">
                    <span>{{ storageProvider.remainingDailyWrites() }} writes remaining today · {{ storageProvider.sessionWriteCount() }} this session</span>
                    <button
                      type="button"
                      (click)="activeTab.set('provider')"
                      class="auth-link-btn auth-link-btn--accent"
                    >
                      Adjust Limits
                    </button>
                  </div>
                </div>
              </app-ui-container>
            }

            <!-- Local Vault Privacy & Sign-Out Policy (OFF by default, phrase consent guarded) -->
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
              <div class="auth-vault-policy">
                <div>
                  <span class="auth-eyebrow">Local Vault Hygiene & Account Isolation</span>
                  <span class="auth-meta">
                    Each signed-in account and Guest session has its own encrypted IndexedDB vault, snapshots, encryption keys, and AI chat history.
                  </span>
                </div>

                <div class="auth-toggle-row">
                  <div class="auth-min-w0">
                    <span class="auth-title" style="font-size:0.8125rem;">Clear local vault on sign-out (Optional)</span>
                    <span class="auth-meta">
                      Off by default so drafts stay safe on this device. Enabling requires typing the confirmation phrase <code class="eloqui-mono">CLEAR VAULT</code> (never your account password).
                    </span>
                  </div>
                  <mat-slide-toggle
                    [checked]="vaultContext.wipeLocalOnSignOut()"
                    (change)="onToggleWipeOnSignOut($event)"
                    aria-label="Clear local vault on sign-out"
                  ></mat-slide-toggle>
                </div>

                <div class="auth-divider-row">
                  <span>Need to sanitize this browser immediately?</span>
                  <app-ui-button variant="outline" size="xs" (click)="clearActiveVaultNow()">
                    <mat-icon fontSet="material-symbols-rounded">delete_sweep</mat-icon>
                    <span>Clear Local Vault...</span>
                  </app-ui-button>
                </div>

                @if (vaultFeedbackNotice()) {
                  <app-ui-alert-callout
                    tone="info"
                    [compact]="true"
                    [description]="vaultFeedbackNotice()!"
                  ></app-ui-alert-callout>
                }
              </div>
            </app-ui-container>
          </div>
        } @else {
          <!-- Tab 2: Storage Provider & Firebase Write Limits -->
          <div class="auth-stack">
            <div class="auth-stack-sm">
              <div class="auth-row-between">
                <span class="auth-eyebrow">Choose Primary Storage Provider</span>
                <span class="auth-meta">Local IndexedDB always stays active</span>
              </div>

              <div class="auth-provider-grid">
                @for (opt of providerOptions; track opt.id) {
                  <button
                    type="button"
                    (click)="selectProvider(opt.id)"
                    class="auth-provider-card ds-focus-ring"
                    [class.auth-provider-card--selected]="storageProvider.activeProvider() === opt.id"
                  >
                    <div class="auth-row-between">
                      <span class="auth-title" style="font-size:0.8125rem;">{{ opt.title }}</span>
                      @if (storageProvider.activeProvider() === opt.id) {
                        <span class="auth-provider-active">Active</span>
                      }
                    </div>
                    <span class="auth-meta" style="color:var(--ds-text-secondary);">{{ opt.description }}</span>
                    <span class="eloqui-mono" style="font-size:0.6875rem;color:var(--ds-text-muted);margin-top:2px;">{{ opt.badge }}</span>
                  </button>
                }
              </div>
            </div>

            @if (storageProvider.activeProvider() === 'custom_firebase') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="auth-stack-sm">
                  <div class="auth-row-between">
                    <div>
                      <span class="auth-title" style="font-size:0.8125rem;">Your Own Firebase Project</span>
                      <span class="auth-meta">Paste your Firebase Web App config JSON or fill fields below</span>
                    </div>
                    @if (storageProvider.hasValidCustomFirebaseConfig()) {
                      <span class="auth-role-label auth-role-label--active">Configured</span>
                    }
                  </div>

                  <app-ui-form-field
                    label="Quick Paste Firebase Config JSON"
                    [optional]="true"
                    hint="Accepts JSON or a firebaseConfig = { ... } snippet from Firebase Console"
                  >
                    <app-ui-textarea
                      [rows]="3"
                      [monospace]="true"
                      placeholder='{"apiKey": "...", "authDomain": "...", "projectId": "...", "appId": "..."}'
                      [value]="customFirebaseSnippet()"
                      (valueChange)="customFirebaseSnippet.set($event)"
                    ></app-ui-textarea>
                  </app-ui-form-field>

                  <div style="display:flex;justify-content:flex-end;">
                    <app-ui-button variant="outline" size="xs" (click)="parseFirebaseSnippet()">
                      Parse Snippet Into Fields
                    </app-ui-button>
                  </div>

                  <div class="auth-form-grid-2">
                    <app-ui-form-field label="API Key" [required]="true">
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        placeholder="AIza..."
                        [value]="cfApiKey()"
                        (valueChange)="cfApiKey.set($event)"
                      ></app-ui-input>
                    </app-ui-form-field>

                    <app-ui-form-field label="Auth Domain" [required]="true">
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        placeholder="your-project.firebaseapp.com"
                        [value]="cfAuthDomain()"
                        (valueChange)="cfAuthDomain.set($event)"
                      ></app-ui-input>
                    </app-ui-form-field>

                    <app-ui-form-field label="Project ID" [required]="true">
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        placeholder="your-project-id"
                        [value]="cfProjectId()"
                        (valueChange)="cfProjectId.set($event)"
                      ></app-ui-input>
                    </app-ui-form-field>

                    <app-ui-form-field label="Firestore Database ID" [optional]="true" hint="Leave blank for (default)">
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        placeholder="(default)"
                        [value]="cfDatabaseId()"
                        (valueChange)="cfDatabaseId.set($event)"
                      ></app-ui-input>
                    </app-ui-form-field>

                    <app-ui-form-field label="App ID" [optional]="true" class="auth-span-2">
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        placeholder="1:123456:web:abcdef"
                        [value]="cfAppId()"
                        (valueChange)="cfAppId.set($event)"
                      ></app-ui-input>
                    </app-ui-form-field>
                  </div>

                  @if (customConfigFeedback()) {
                    <app-ui-alert-callout
                      [tone]="customConfigError() ? 'danger' : 'success'"
                      [compact]="true"
                      [description]="customConfigFeedback()!"
                    ></app-ui-alert-callout>
                  }

                  <div class="auth-row-between">
                    <app-ui-button variant="ghost" size="xs" (click)="clearCustomFirebase()">
                      Clear Custom Config
                    </app-ui-button>
                    <app-ui-button variant="primary" size="sm" (click)="saveCustomFirebase()">
                      Save & Activate Project
                    </app-ui-button>
                  </div>

                  <app-ui-alert-callout
                    tone="info"
                    [compact]="true"
                    description="Make sure Google Sign-In is enabled in your Firebase project, this app's origin is added under Authentication -> Authorized Domains, and matching user-scoped Firestore rules are deployed."
                  ></app-ui-alert-callout>
                </div>
              </app-ui-container>
            } @else if (storageProvider.activeProvider() === 'backup_remote') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="auth-stack-sm">
                  <div class="auth-row-between">
                    <div>
                      <span class="auth-title" style="font-size:0.8125rem;">Choose External Remote</span>
                      <span class="auth-meta">Google Drive, OneDrive, Dropbox, MEGA, pCloud, Box, S3/R2/B2, WebDAV, GitHub, or Custom HTTP</span>
                    </div>
                    <app-ui-button variant="outline" size="xs" (click)="openBackupHub.emit()">
                      Manage Remotes
                    </app-ui-button>
                  </div>

                  <app-ui-form-field
                    label="Destination Remote"
                    hint="Background auto-sync runs after idle pauses for all remotes except Direct Browser Download."
                  >
                    <app-ui-select
                      size="sm"
                      [options]="backupRemoteSelectOptions()"
                      [value]="selectedBackupRemoteId()"
                      (valueChange)="onSelectBackupRemote($event)"
                      ariaLabel="Select custom remote destination"
                    ></app-ui-select>
                  </app-ui-form-field>
                </div>
              </app-ui-container>
            }

            @if (storageProvider.isFirebaseProvider()) {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="auth-stack-sm">
                  <div>
                    <span class="auth-title" style="font-size:0.8125rem;">Firebase Write Safety & Rate Limits</span>
                    <span class="auth-meta">
                      Only changed chapters write to Firestore; untouched chapters and identical saves cost 0 writes.
                    </span>
                  </div>

                  <app-ui-form-field label="Sync Cadence">
                    <app-ui-segmented-tabs
                      [tabs]="syncModeTabs"
                      [activeId]="storageProvider.config().firebaseSyncMode"
                      [fullWidth]="true"
                      size="sm"
                      ariaLabel="Firebase sync cadence"
                      (activeIdChange)="onSyncModeChange($event)"
                    ></app-ui-segmented-tabs>
                  </app-ui-form-field>

                  <div class="auth-form-grid-3">
                    <app-ui-form-field label="Idle Debounce">
                      <app-ui-select
                        size="sm"
                        [options]="debounceOptions"
                        [value]="storageProvider.config().idleDebounceSeconds + ''"
                        (valueChange)="onIdleDebounceChange($event)"
                        ariaLabel="Idle debounce seconds"
                      ></app-ui-select>
                    </app-ui-form-field>

                    <app-ui-form-field label="Doc Cooldown">
                      <app-ui-select
                        size="sm"
                        [options]="cooldownOptions"
                        [value]="storageProvider.config().minCooldownSeconds + ''"
                        (valueChange)="onCooldownChange($event)"
                        ariaLabel="Document write cooldown seconds"
                      ></app-ui-select>
                    </app-ui-form-field>

                    <app-ui-form-field label="Daily Write Cap">
                      <app-ui-select
                        size="sm"
                        [options]="dailyCapOptions"
                        [value]="storageProvider.config().maxDailyWriteOps + ''"
                        (valueChange)="onDailyCapChange($event)"
                        ariaLabel="Daily Firebase write limit"
                      ></app-ui-select>
                    </app-ui-form-field>
                  </div>

                  <div class="auth-divider-row">
                    <span>
                      Today's usage: <strong class="eloqui-mono">{{ storageProvider.dailyWriteCount() }}</strong> / {{ storageProvider.config().maxDailyWriteOps }} ops
                    </span>
                    <app-ui-button variant="ghost" size="xs" (click)="storageProvider.resetDailyWriteCount()">
                      Reset Today's Counter
                    </app-ui-button>
                  </div>
                </div>
              </app-ui-container>
            }
          </div>
        }
      </div>

      <app-ui-modal-footer
        [align]="storageProvider.isFirebaseProvider() && authService.isCloudAuthenticated() ? 'between' : 'end'"
        tone="elevated"
      >
        @if (storageProvider.isFirebaseProvider() && authService.isCloudAuthenticated()) {
          <app-ui-button footer-start variant="outline" size="sm" (click)="handleSignOut()">
            Sign Out
          </app-ui-button>
        }
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class AuthModalComponent {
  authService = inject(AuthService);
  blockService = inject(BlockService);
  storageProvider = inject(StorageProviderService);
  backupService = inject(BackupService);
  vaultContext = inject(VaultContextService);

  @Output() close = new EventEmitter<void>();
  @Output() openBackupHub = new EventEmitter<void>();

  activeTab = signal<'account' | 'provider'>('account');
  syncSuccessNotice = signal<string | null>(null);
  remoteSyncError = signal<string | null>(null);
  vaultFeedbackNotice = signal<string | null>(null);
  connectingOAuthRemote = signal<boolean>(false);

  customFirebaseSnippet = signal<string>('');
  cfApiKey = signal<string>(this.storageProvider.config().customFirebaseConfig?.apiKey || '');
  cfAuthDomain = signal<string>(this.storageProvider.config().customFirebaseConfig?.authDomain || '');
  cfProjectId = signal<string>(this.storageProvider.config().customFirebaseConfig?.projectId || '');
  cfDatabaseId = signal<string>(this.storageProvider.config().customFirebaseConfig?.firestoreDatabaseId || '');
  cfAppId = signal<string>(this.storageProvider.config().customFirebaseConfig?.appId || '');
  customConfigFeedback = signal<string | null>(null);
  customConfigError = signal<boolean>(false);

  readonly modalTabs: UiSegmentedTab[] = [
    { id: 'account', label: 'Account & Sync' },
    { id: 'provider', label: 'Storage Provider & Limits' }
  ];

  readonly syncModeTabs: UiSegmentedTab[] = [
    { id: 'quota_saver', label: 'Quota-Saver Auto' },
    { id: 'manual_only', label: 'Manual Only (0 Auto)' }
  ];

  readonly providerOptions: Array<{
    id: StorageProviderType;
    title: string;
    description: string;
    badge: string;
  }> = [
    {
      id: 'firebase_cloud',
      title: 'Eloqui Firebase Cloud',
      description: 'Built-in Google Sign-In & diffed chapter sync with write protection.',
      badge: 'Managed Firestore'
    },
    {
      id: 'custom_firebase',
      title: 'Your Own Firebase',
      description: 'Connect your personal Firebase project & quota instead of Eloqui’s.',
      badge: 'BYO Firebase'
    },
    {
      id: 'backup_remote',
      title: 'Your Own Cloud / Remote',
      description: 'Google Drive, OneDrive, Dropbox, MEGA, pCloud, Box, S3/R2, WebDAV, GitHub, or Custom HTTP.',
      badge: '0 Firebase Writes'
    },
    {
      id: 'local_only',
      title: 'Local Device Only',
      description: 'Store manuscripts strictly in browser IndexedDB with zero remote sync.',
      badge: 'Offline Vault'
    }
  ];

  readonly debounceOptions: UiSelectOption[] = [
    { value: '10', label: '10s after edit' },
    { value: '20', label: '20s (Recommended)' },
    { value: '30', label: '30s idle' },
    { value: '60', label: '60s idle' },
    { value: '120', label: '2 min idle' }
  ];

  readonly cooldownOptions: UiSelectOption[] = [
    { value: '10', label: '10s cooldown' },
    { value: '15', label: '15s (Recommended)' },
    { value: '30', label: '30s cooldown' },
    { value: '60', label: '60s cooldown' }
  ];

  readonly dailyCapOptions: UiSelectOption[] = [
    { value: '50', label: '50 ops / day' },
    { value: '100', label: '100 ops / day' },
    { value: '200', label: '200 ops (Default)' },
    { value: '500', label: '500 ops / day' },
    { value: '1000', label: '1,000 ops / day' },
    { value: '2500', label: '2,500 ops / day' }
  ];

  readonly backupRemoteSelectOptions = computed<UiSelectOption[]>(() =>
    this.backupService.remotes().map(r => ({
      value: r.id,
      label: `${r.name} (${r.type === 'download' ? 'Manual Download' : r.type.toUpperCase()})`
    }))
  );

  readonly selectedBackupRemoteId = computed(() => {
    const configured = this.storageProvider.config().customBackupRemoteId;
    const remotes = this.backupService.remotes();
    if (configured && remotes.some(r => r.id === configured)) {
      return configured;
    }
    return remotes.find(r => r.isDefault)?.id || remotes[0]?.id || '';
  });

  readonly selectedBackupRemote = computed(() => {
    const id = this.selectedBackupRemoteId();
    return this.backupService.remotes().find(r => r.id === id) || null;
  });

  setActiveTab(tabId: string) {
    if (tabId === 'account' || tabId === 'provider') {
      this.activeTab.set(tabId);
    }
  }

  async onToggleWipeOnSignOut(event: MatSlideToggleChange) {
    this.vaultFeedbackNotice.set(null);
    if (event.checked) {
      const confirmed = await this.vaultContext.enableWipeOnSignOutWithConsent();
      if (!confirmed) {
        event.source.checked = false;
        this.vaultFeedbackNotice.set('Sign-out local wipe remained OFF. Your local drafts stay preserved on sign-out.');
      } else {
        this.vaultFeedbackNotice.set('Optional sign-out wipe enabled. Future sign-outs will prompt for confirmation before clearing cached data.');
      }
    } else {
      this.vaultContext.disableWipeOnSignOut();
      this.vaultFeedbackNotice.set('Sign-out local wipe turned OFF.');
    }
  }

  async clearActiveVaultNow() {
    this.vaultFeedbackNotice.set(null);
    const wiped = await this.blockService.manualWipeActiveVaultWithConsent();
    if (wiped) {
      this.vaultFeedbackNotice.set('Active browser vault cleared and re-initialized cleanly.');
    }
  }

  selectProvider(provider: StorageProviderType) {
    this.syncSuccessNotice.set(null);
    this.remoteSyncError.set(null);
    this.storageProvider.setProvider(provider);
    if (provider === 'backup_remote' && !this.storageProvider.config().customBackupRemoteId) {
      const preferred =
        this.backupService.remotes().find(r => r.type !== 'download') ||
        this.backupService.remotes()[0];
      if (preferred) {
        this.storageProvider.setCustomBackupRemoteId(preferred.id);
      }
    }
  }

  onSelectBackupRemote(remoteId: string) {
    this.storageProvider.setCustomBackupRemoteId(remoteId);
  }

  onSyncModeChange(mode: string) {
    if (mode === 'quota_saver' || mode === 'manual_only') {
      this.storageProvider.setFirebaseSyncMode(mode as FirebaseSyncMode);
    }
  }

  onIdleDebounceChange(val: string) {
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) {
      this.storageProvider.updateConfig({ idleDebounceSeconds: parsed });
    }
  }

  onCooldownChange(val: string) {
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) {
      this.storageProvider.updateConfig({ minCooldownSeconds: parsed });
    }
  }

  onDailyCapChange(val: string) {
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) {
      this.storageProvider.updateConfig({ maxDailyWriteOps: parsed });
    }
  }

  parseFirebaseSnippet() {
    this.customConfigFeedback.set(null);
    this.customConfigError.set(false);
    const raw = this.customFirebaseSnippet().trim();
    if (!raw) {
      this.customConfigError.set(true);
      this.customConfigFeedback.set('Paste a Firebase config snippet first.');
      return;
    }

    try {
      let jsonCandidate = raw;
      const braceStart = raw.indexOf('{');
      const braceEnd = raw.lastIndexOf('}');
      if (braceStart >= 0 && braceEnd > braceStart) {
        jsonCandidate = raw.slice(braceStart, braceEnd + 1);
      }
      jsonCandidate = jsonCandidate
        .replace(/(['"])?([a-zA-Z0-9_]+)\1\s*:/g, '"$2":')
        .replace(/'([^']*)'/g, '"$1"')
        .replace(/,\s*}/g, '}');

      const parsed = JSON.parse(jsonCandidate);
      if (parsed.apiKey) this.cfApiKey.set(String(parsed.apiKey));
      if (parsed.authDomain) this.cfAuthDomain.set(String(parsed.authDomain));
      if (parsed.projectId) this.cfProjectId.set(String(parsed.projectId));
      if (parsed.firestoreDatabaseId || parsed.databaseId) {
        this.cfDatabaseId.set(String(parsed.firestoreDatabaseId || parsed.databaseId));
      }
      if (parsed.appId) this.cfAppId.set(String(parsed.appId));

      this.customConfigFeedback.set('Config fields populated. Click "Save & Activate Project" to apply.');
    } catch {
      this.customConfigError.set(true);
      this.customConfigFeedback.set('Could not parse snippet. Please paste valid JSON or fill the fields manually.');
    }
  }

  saveCustomFirebase() {
    this.customConfigFeedback.set(null);
    this.customConfigError.set(false);

    const apiKey = this.cfApiKey().trim();
    const authDomain = this.cfAuthDomain().trim();
    const projectId = this.cfProjectId().trim();
    const firestoreDatabaseId = this.cfDatabaseId().trim();
    const appId = this.cfAppId().trim();

    if (!apiKey || !authDomain || !projectId) {
      this.customConfigError.set(true);
      this.customConfigFeedback.set('API Key, Auth Domain, and Project ID are all required.');
      return;
    }

    const cfg: CustomFirebaseConfig = {
      apiKey,
      authDomain,
      projectId,
      ...(firestoreDatabaseId ? { firestoreDatabaseId } : {}),
      ...(appId ? { appId } : {})
    };

    this.blockService.remoteStorage.clearSessionCache();
    this.storageProvider.setCustomFirebaseConfig(cfg);
    this.customConfigFeedback.set(`Activated custom Firebase project "${projectId}".`);
  }

  clearCustomFirebase() {
    this.cfApiKey.set('');
    this.cfAuthDomain.set('');
    this.cfProjectId.set('');
    this.cfDatabaseId.set('');
    this.cfAppId.set('');
    this.customFirebaseSnippet.set('');
    this.blockService.remoteStorage.clearSessionCache();
    this.storageProvider.setCustomFirebaseConfig(null);
    this.storageProvider.setProvider('firebase_cloud');
    this.customConfigError.set(false);
    this.customConfigFeedback.set('Cleared custom Firebase config and switched back to Eloqui Firebase Cloud.');
  }

  async handleGoogleSignIn() {
    this.syncSuccessNotice.set(null);
    await this.authService.signInWithGoogle();
  }

  async handleGoogleRedirectSignIn() {
    this.syncSuccessNotice.set(null);
    await this.authService.signInWithGoogleRedirect();
  }

  async syncNow() {
    this.syncSuccessNotice.set(null);
    await this.blockService.syncWithCloud(undefined, { isManual: true });
    if (!this.blockService.remoteStorage.lastSyncError()) {
      this.syncSuccessNotice.set('All manuscripts are up to date with your Firebase vault.');
    }
  }

  async connectGoogleDriveFromAuth() {
    this.syncSuccessNotice.set(null);
    this.remoteSyncError.set(null);
    const token = await this.authService.connectGoogleDrive();
    if (token) {
      this.syncSuccessNotice.set('Google Drive connected for this browser session.');
    } else if (this.authService.authError()) {
      this.remoteSyncError.set(this.authService.authError()!);
    }
  }

  async connectGoogleDriveRedirectFromAuth() {
    this.syncSuccessNotice.set(null);
    this.remoteSyncError.set(null);
    await this.authService.connectGoogleDriveRedirect();
  }

  async connectOAuthFromAuth(remoteId: string, provider: 'dropbox' | 'onedrive') {
    this.syncSuccessNotice.set(null);
    this.remoteSyncError.set(null);
    this.connectingOAuthRemote.set(true);
    try {
      const remote = this.backupService.remotes().find(r => r.id === remoteId);
      const clientId = provider === 'dropbox' ? remote?.dropbox?.clientId : remote?.onedrive?.clientId;
      await this.backupService.connectOAuthRemote(remoteId, provider, clientId);
      this.syncSuccessNotice.set(`${provider === 'dropbox' ? 'Dropbox' : 'OneDrive'} connected for this session.`);
    } catch (err: any) {
      this.remoteSyncError.set(err?.message || 'OAuth connection failed.');
    } finally {
      this.connectingOAuthRemote.set(false);
    }
  }

  async syncToCustomRemoteNow() {
    this.syncSuccessNotice.set(null);
    this.remoteSyncError.set(null);
    const remote = this.selectedBackupRemote();
    if (!remote) return;
    try {
      await this.backupService.executeBackup('json_vault', remote.id);
      this.syncSuccessNotice.set(`Vault synced to "${remote.name}".`);
    } catch (err: any) {
      this.remoteSyncError.set(err?.message || 'Remote sync failed.');
    }
  }

  async handleSignOut() {
    this.syncSuccessNotice.set(null);
    await this.authService.signOut();
  }
}
