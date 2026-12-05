import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { BlockService } from '../../services/block.service';
import { BackupService } from '../../services/backup.service';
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
  template: `
    <app-ui-modal-shell maxWidth="xl" bodyPadding="md" ariaLabel="Account, Storage Provider & Sync" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Storage Freedom & Cloud Vault"
        title="Account & Storage Provider"
        subtitle="Control remote sync limits or connect Google Drive, Dropbox, MEGA, Cloudflare R2, S3, WebDAV, or custom REST storage"
        tone="elevated"
        (close)="close.emit()"
      >
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-accent-soft text-accent-text border border-accent-border flex items-center justify-center font-bold"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
          </svg>
        </div>
      </app-ui-modal-header>

      <div class="space-y-4">
        <app-ui-segmented-tabs
          [tabs]="modalTabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="md"
          ariaLabel="Storage and account sections"
          (activeIdChange)="setActiveTab($event)"
        ></app-ui-segmented-tabs>

        @if (activeTab() === 'account') {
          <div class="space-y-4">
            @if (authService.authError() && storageProvider.isFirebaseProvider()) {
              <app-ui-alert-callout
                tone="danger"
                title="Authentication Notice"
                [description]="authService.authError()!"
              ></app-ui-alert-callout>
            }

            <!-- Active Provider Summary Bar -->
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">Active Storage Provider</span>
                  <span class="text-xs font-bold text-ink block truncate mt-0.5">{{ storageProvider.providerLabel() }}</span>
                </div>
                <app-ui-button variant="outline" size="xs" (click)="activeTab.set('provider')">
                  Switch Provider
                </app-ui-button>
              </div>
            </app-ui-container>

            @if (storageProvider.isLocalOnly()) {
              <app-ui-alert-callout
                tone="neutral"
                title="Local Device Vault Active (Zero Remote Writes)"
                description="All manuscripts and chapters stay strictly in this browser's encrypted IndexedDB vault. No Firebase or external cloud requests are made."
              >
                <div callout-actions>
                  <app-ui-button variant="secondary" size="xs" (click)="activeTab.set('provider')">
                    Choose Remote
                  </app-ui-button>
                </div>
              </app-ui-alert-callout>
            } @else if (storageProvider.isBackupRemoteProvider()) {
              <!-- Custom Backup Remote Provider Status & Sync -->
              <app-ui-container surface="surface" padding="sm" radius="lg" border="subtle" class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <span class="text-xs font-bold uppercase tracking-wider text-ink-secondary block">Custom Remote Target</span>
                    <span class="text-xs text-ink font-semibold block truncate mt-0.5">
                      {{ selectedBackupRemote()?.name || 'No remote configured' }}
                    </span>
                    @if (selectedBackupRemote(); as remote) {
                      <span class="text-[11px] text-ink-muted block">
                        {{ backupService.getRemoteLabel(remote.type) }}
                        @if (remote.type === 'download') {
                          • Manual trigger only
                        } @else if (!backupService.hasActiveAuth(remote)) {
                          • Session connection needed
                        } @else {
                          • Auto-syncs after {{ storageProvider.config().idleDebounceSeconds }}s idle (0 Firebase writes)
                        }
                      </span>
                    }
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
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
                          <div class="flex items-center gap-1.5 flex-wrap">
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

                <div class="pt-2 border-t border-hairline flex items-center justify-between gap-2">
                  <span class="text-[11px] text-ink-muted">Configure Google Drive, Dropbox, MEGA, pCloud, Box, S3, or Custom HTTP:</span>
                  <app-ui-button variant="outline" size="xs" (click)="openBackupHub.emit()">
                    Open Backup Hub
                  </app-ui-button>
                </div>
              </app-ui-container>
            } @else {
              <!-- Firebase Cloud or BYO Firebase Mode -->
              <!-- Current Active Account Card -->
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    @if (authService.currentUser().photoURL) {
                      <img
                        [src]="authService.currentUser().photoURL"
                        [alt]="authService.currentUser().name"
                        referrerPolicy="no-referrer"
                        class="w-11 h-11 rounded-full object-cover border border-hairline shadow-ds-xs shrink-0"
                      />
                    } @else {
                      <div
                        class="w-11 h-11 rounded-full text-white font-bold flex items-center justify-center text-sm shadow-ds-xs shrink-0"
                        [style.backgroundColor]="authService.currentUser().avatarBg"
                      >
                        {{ authService.currentUser().name.charAt(0) }}
                      </div>
                    }
                    <div class="min-w-0">
                      <span class="text-sm font-bold text-ink block truncate">{{ authService.currentUser().name }}</span>
                      <span class="text-xs text-ink-muted block truncate">{{ authService.currentUser().email }}</span>
                    </div>
                  </div>

                  <div class="text-right shrink-0">
                    <span
                      class="text-[11px] font-semibold uppercase tracking-wider"
                      [class.text-status-success-text]="authService.isCloudAuthenticated()"
                      [class.text-ink-muted]="!authService.isCloudAuthenticated()"
                    >
                      {{ authService.roleLabel() }}
                    </span>
                  </div>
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
                  description="Your drafts are safely stored locally. Sign in with Google to sync only changed chapters to your selected Firebase project under strict write limits."
                ></app-ui-alert-callout>

                <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3 text-center">
                  <p class="text-xs text-ink-secondary leading-relaxed">
                    Project: <span class="font-mono font-semibold text-ink">{{ authService.activeFirebaseProjectId() }}</span>
                  </p>
                  <app-ui-button
                    variant="primary"
                    size="md"
                    [fullWidth]="true"
                    [loading]="authService.isSigningIn()"
                    (click)="handleGoogleSignIn()"
                  >
                    @if (!authService.isSigningIn()) {
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                      </svg>
                      <span>Continue with Google</span>
                    } @else {
                      <span>Signing in with Google...</span>
                    }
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
                      class="text-[11px] text-ink-muted hover:text-accent-text underline cursor-pointer transition-colors"
                    >
                      Popup blocked by Firefox, Opera Ad Blocker, or strict privacy? Use redirect sign-in
                    </button>
                  }
                </app-ui-container>
              } @else {
                <!-- Cloud Sync Control Card -->
                <app-ui-container surface="surface" padding="sm" radius="lg" border="subtle" class="space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <div class="space-y-0.5 min-w-0">
                      <span class="text-xs font-bold uppercase tracking-wider text-ink-secondary block">Firebase Vault Sync</span>
                      <div class="flex items-center gap-2 text-xs">
                        @if (blockService.isCloudSyncing() || blockService.remoteStorage.syncStatus() === 'syncing') {
                          <span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
                          <span class="text-status-warning-text font-medium truncate">Syncing changed chapters...</span>
                        } @else if (blockService.remoteStorage.syncStatus() === 'capped') {
                          <span class="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
                          <span class="text-status-warning-text font-medium truncate">Auto-sync paused (Daily write cap reached)</span>
                        } @else if (blockService.remoteStorage.syncStatus() === 'paused') {
                          <span class="w-2 h-2 rounded-full bg-zinc-400 shrink-0"></span>
                          <span class="text-ink-secondary font-medium truncate">Manual sync mode (0 auto-writes)</span>
                        } @else if (blockService.remoteStorage.syncStatus() === 'error') {
                          <span class="w-2 h-2 rounded-full bg-red-500 shrink-0"></span>
                          <span class="text-status-danger-text font-medium truncate">Sync issue detected</span>
                        } @else {
                          <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                          <span class="text-status-success-text font-medium truncate">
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
                      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                        <path d="M3 3v5h5" />
                        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                        <path d="M16 16h5v5" />
                      </svg>
                      <span>Sync Now</span>
                    </app-ui-button>
                  </div>

                  @if (blockService.remoteStorage.lastSyncAt()) {
                    <div class="text-[11px] text-ink-muted border-t border-hairline pt-2 flex items-center justify-between">
                      <span>Last synced</span>
                      <span class="font-mono">{{ blockService.remoteStorage.lastSyncAt() | date:'shortTime' }}</span>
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
                </app-ui-container>
              }

              <!-- Firebase Write Budget Card -->
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <span class="text-xs font-bold text-ink block">Daily Firebase Write Budget</span>
                    <span class="text-[11px] text-ink-muted">
                      {{ storageProvider.config().firebaseSyncMode === 'manual_only' ? 'Manual-Only (0 auto-writes)' : 'Quota-Saver Auto (' + storageProvider.config().idleDebounceSeconds + 's idle • ' + storageProvider.config().minCooldownSeconds + 's cooldown)' }}
                    </span>
                  </div>
                  <div class="text-right font-mono text-xs tabular-nums">
                    <span class="font-bold text-ink">{{ storageProvider.dailyWriteCount() }}</span>
                    <span class="text-ink-muted"> / {{ storageProvider.config().maxDailyWriteOps }} ops</span>
                  </div>
                </div>

                <div class="w-full h-2 rounded-full bg-subtle overflow-hidden border border-hairline">
                  <div
                    class="h-full transition-all duration-300"
                    [class.bg-red-500]="storageProvider.dailyUsagePercent() >= 100"
                    [class.bg-amber-500]="storageProvider.dailyUsagePercent() >= 75 && storageProvider.dailyUsagePercent() < 100"
                    [class.bg-emerald-500]="storageProvider.dailyUsagePercent() < 75"
                    [style.width.%]="storageProvider.dailyUsagePercent()"
                  ></div>
                </div>

                <div class="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>{{ storageProvider.remainingDailyWrites() }} writes remaining today • {{ storageProvider.sessionWriteCount() }} this session</span>
                  <button
                    type="button"
                    (click)="activeTab.set('provider')"
                    class="text-accent-text font-semibold hover:underline cursor-pointer"
                  >
                    Adjust Limits
                  </button>
                </div>
              </app-ui-container>
            }
          </div>
        } @else {
          <!-- Tab 2: Storage Provider & Firebase Write Limits -->
          <div class="space-y-4">
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wider text-ink-secondary">Choose Primary Storage Provider</span>
                <span class="text-[11px] text-ink-muted">Local IndexedDB always stays active</span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                @for (opt of providerOptions; track opt.id) {
                  <button
                    type="button"
                    (click)="selectProvider(opt.id)"
                    [class]="'ds-focus-ring text-left p-3 rounded-ds-lg border transition-all cursor-pointer flex flex-col gap-1 ' +
                      (storageProvider.activeProvider() === opt.id
                        ? 'bg-accent-soft border-accent-border shadow-ds-xs'
                        : 'bg-surface border-hairline hover:border-hairline-strong hover:bg-subtle')"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold text-ink">{{ opt.title }}</span>
                      @if (storageProvider.activeProvider() === opt.id) {
                        <span class="text-[10px] font-bold uppercase tracking-wider text-accent-text">Active</span>
                      }
                    </div>
                    <p class="text-[11px] text-ink-secondary leading-snug">{{ opt.description }}</p>
                    <span class="text-[10px] font-mono text-ink-muted mt-0.5">{{ opt.badge }}</span>
                  </button>
                }
              </div>
            </div>

            <!-- Provider-Specific Configuration -->
            @if (storageProvider.activeProvider() === 'custom_firebase') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <span class="text-xs font-bold text-ink block">Your Own Firebase Project</span>
                    <span class="text-[11px] text-ink-muted">Paste your Firebase Web App config JSON or fill fields below</span>
                  </div>
                  @if (storageProvider.hasValidCustomFirebaseConfig()) {
                    <span class="text-[10px] font-bold uppercase tracking-wider text-status-success-text">Configured</span>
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

                <div class="flex items-center justify-end gap-2">
                  <app-ui-button variant="outline" size="xs" (click)="parseFirebaseSnippet()">
                    Parse Snippet Into Fields
                  </app-ui-button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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

                  <app-ui-form-field label="App ID" [optional]="true" class="sm:col-span-2">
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

                <div class="flex items-center justify-between gap-2 pt-1">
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
                  description="Make sure Google Sign-In is enabled in your Firebase project, this app's origin is added under Authentication → Authorized Domains, and matching user-scoped Firestore rules are deployed."
                ></app-ui-alert-callout>
              </app-ui-container>
            } @else if (storageProvider.activeProvider() === 'backup_remote') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <span class="text-xs font-bold text-ink block">Choose External Remote</span>
                    <span class="text-[11px] text-ink-muted">Google Drive, OneDrive, Dropbox, MEGA, pCloud, Box, S3/R2/B2, WebDAV, GitHub, or Custom HTTP</span>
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
              </app-ui-container>
            }

            <!-- Firebase Write Safety & Throttling Controls -->
            @if (storageProvider.isFirebaseProvider()) {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle" class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <span class="text-xs font-bold text-ink block">Firebase Write Safety & Rate Limits</span>
                    <span class="text-[11px] text-ink-muted">
                      Only changed chapters write to Firestore; untouched chapters and identical saves cost 0 writes.
                    </span>
                  </div>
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

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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

                <div class="pt-2 border-t border-hairline flex items-center justify-between gap-2 text-[11px]">
                  <span class="text-ink-muted">
                    Today's usage: <strong class="font-mono text-ink">{{ storageProvider.dailyWriteCount() }}</strong> / {{ storageProvider.config().maxDailyWriteOps }} ops
                  </span>
                  <app-ui-button variant="ghost" size="xs" (click)="storageProvider.resetDailyWriteCount()">
                    Reset Today's Counter
                  </app-ui-button>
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

  @Output() close = new EventEmitter<void>();
  @Output() openBackupHub = new EventEmitter<void>();

  activeTab = signal<'account' | 'provider'>('account');
  syncSuccessNotice = signal<string | null>(null);
  remoteSyncError = signal<string | null>(null);
  connectingOAuthRemote = signal<boolean>(false);

  // BYO Firebase form signals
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
      // Support JS object literal keys and single quotes from Firebase Console snippets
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
