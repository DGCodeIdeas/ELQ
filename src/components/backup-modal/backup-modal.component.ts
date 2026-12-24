import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  BackupService,
  BackupMethod,
  RemoteType,
  RemoteConfig,
  RemoteBackupFile,
  BackupInspectionResult
} from '../../services/backup.service';
import { BlockService } from '../../services/block.service';
import { AuthService } from '../../services/auth.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  UiSegmentedTab
} from '../ui';

interface QuickTemplate {
  type: RemoteType;
  label: string;
  subtitle: string;
  badge: string;
  presetKey?: string;
}

interface DriveConfirmPrompt {
  action: 'overwrite' | 'delete';
  remoteId: string;
  remoteName: string;
  filename: string;
  folderName?: string;
  fileId?: string;
}

@Component({
  selector: 'app-backup-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatProgressSpinnerModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    SegmentedTabsComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .bk-nav {
      padding: 12px 22px;
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .bk-stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .bk-method-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 820px) {
      .bk-method-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 540px) {
      .bk-method-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .bk-select-card {
      padding: 14px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .bk-select-card:hover {
      background-color: var(--ds-bg-subtle);
    }
    .bk-select-card--active {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .bk-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .bk-badge-box {
      height: 30px;
      min-width: 34px;
      padding: 0 8px;
      border-radius: var(--ds-radius-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.6875rem;
      font-weight: 700;
    }
    .bk-badge-box--success { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .bk-badge-box--info { background-color: var(--ds-info-soft); color: var(--ds-info-text); }
    .bk-badge-box--warning { background-color: var(--ds-warning-soft); color: var(--ds-warning-text); }
    .bk-badge-box--accent { background-color: var(--ds-accent-soft); color: var(--ds-accent-text); }
    .bk-badge-box--danger { background-color: var(--ds-danger-soft); color: var(--ds-danger-text); }
    .bk-badge-box--neutral { background-color: var(--ds-bg-subtle); color: var(--ds-text-secondary); }

    .bk-tag {
      padding: 2px 7px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }
    .bk-card-title {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .bk-card-desc {
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
      line-height: 1.45;
      margin-top: 2px;
    }
    .bk-remote-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 680px) {
      .bk-remote-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .bk-remote-row-card {
      padding: 12px 14px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .bk-remote-row-card:hover {
      background-color: var(--ds-bg-subtle);
    }
    .bk-remote-row-card--active {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .bk-row-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .bk-row-icon {
      width: 34px;
      height: 34px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .bk-row-icon mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .bk-execute-banner {
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-accent-soft);
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .bk-google-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      border: none;
      font-size: 0.78125rem;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      box-shadow: var(--ds-shadow-xs);
    }
    .bk-google-btn:hover:not(:disabled) {
      background-color: var(--ds-bg-subtle);
    }
    .bk-google-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .bk-tpl-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 880px) {
      .bk-tpl-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 540px) {
      .bk-tpl-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .bk-dest-card {
      padding: 14px 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .bk-dest-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .bk-actions-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .bk-drop-box {
      padding: 24px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-subtle);
      border: none;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .bk-stats-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      text-align: center;
    }
    .bk-preset-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .bk-btn-icon {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      line-height: 15px !important;
    }
    @media (max-width: 640px) {
      .bk-nav {
        padding: 10px 14px;
      }
      .bk-stats-3 {
        grid-template-columns: minmax(0, 1fr);
      }
      .bk-drop-box {
        padding: 18px 14px;
      }
      .bk-google-btn {
        min-height: 44px;
        justify-content: center;
        width: 100%;
      }
      .bk-actions-row {
        width: 100%;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="none" ariaLabel="Sovereign Backup and Cloud Hub" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Google Drive · Dropbox · MEGA · S3 · WebDAV"
        title="Sovereign Backup & Cloud Hub"
        subtitle="Encrypted vault snapshots, cloud drives, S3/R2/B2 buckets, WebDAV NAS, GitHub, and custom HTTP storage"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">backup</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="bk-nav">
        <app-ui-segmented-tabs
          [tabs]="tabItems()"
          [activeId]="activeTab()"
          size="sm"
          ariaLabel="Backup Hub Sections"
          (activeIdChange)="onTabChange($event)"
        ></app-ui-segmented-tabs>
      </div>

      <div class="m3-dialog-body custom-scrollbar">
        <!-- ================= TAB 1: RUN BACKUP ================= -->
        @if (activeTab() === 'backup') {
          <div class="bk-stack">
            <div>
              <p class="m3-section-label">1. Select Backup Method</p>
              <div class="bk-method-grid">
                <button
                  type="button"
                  (click)="selectedMethod.set('encrypted_vault')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'encrypted_vault'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--success">
                      <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">lock</mat-icon>
                    </span>
                    <span class="bk-tag bk-badge-box--success">AES-256</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Full Encrypted Vault</div>
                    <div class="bk-card-desc">Zero-knowledge PBKDF2 container encrypting manuscripts, goals, chats, and settings.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="selectedMethod.set('json_vault')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'json_vault'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--info">JSON</span>
                    <span class="bk-tag bk-badge-box--info">Standard</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Structured JSON Vault</div>
                    <div class="bk-card-desc">Portable JSON archive with full database schema, manifests, and timestamps.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="selectedMethod.set('zip_bundle')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'zip_bundle'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--warning">ZIP</span>
                    <span class="bk-tag bk-badge-box--warning">Markdown</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Manuscript Tree ZIP</div>
                    <div class="bk-card-desc">Hierarchical zip with chapter Markdown files, analytics CSV, and chat logs.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="selectedMethod.set('incremental')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'incremental'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--accent">&Delta;</span>
                    <span class="bk-tag bk-badge-box--accent">Fast Delta</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Incremental Delta</div>
                    <div class="bk-card-desc">Backs up only documents and chapters modified since the last successful backup.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="selectedMethod.set('active_doc')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'active_doc'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--neutral">DOC</span>
                    <span class="bk-tag bk-badge-box--neutral">Isolated</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Current Document Only</div>
                    <div class="bk-card-desc">Quick standalone snapshot of "{{ blockService.docTitle() || 'Active Document' }}".</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="selectedMethod.set('disaster_html')"
                  class="ds-focus-ring bk-select-card"
                  [class.bk-select-card--active]="selectedMethod() === 'disaster_html'"
                >
                  <div class="bk-card-top">
                    <span class="bk-badge-box bk-badge-box--danger">HTML</span>
                    <span class="bk-tag bk-badge-box--danger">Offline</span>
                  </div>
                  <div>
                    <div class="bk-card-title">Disaster Recovery Reader</div>
                    <div class="bk-card-desc">Self-contained offline HTML reader viewable in any browser without extra software.</div>
                  </div>
                </button>
              </div>
            </div>

            <!-- 2. Choose Remote Target -->
            <div>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px;">
                <p class="m3-section-label" style="margin: 0;">2. Select Remote Target</p>
                <app-ui-button variant="ghost" size="xs" (click)="activeTab.set('remotes')">
                  <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">add</mat-icon>
                  <span>Add Cloud / Custom Provider</span>
                </app-ui-button>
              </div>

              <div class="bk-remote-grid">
                @for (remote of backupService.remotes(); track remote.id) {
                  <button
                    type="button"
                    (click)="selectedRemoteId.set(remote.id)"
                    class="ds-focus-ring bk-remote-row-card"
                    [class.bk-remote-row-card--active]="selectedRemoteId() === remote.id"
                  >
                    <div class="bk-row-left">
                      <div class="bk-row-icon">
                        <mat-icon fontSet="material-symbols-rounded">{{ getRemoteIcon(remote.type) }}</mat-icon>
                      </div>
                      <div style="min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 6px; font-size: 0.78125rem; font-weight: 600; color: var(--ds-text-primary);">
                          <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">{{ remote.name }}</span>
                          @if (remote.isDefault) {
                            <span class="bk-tag bk-badge-box--accent">Default</span>
                          }
                        </div>
                        <div style="font-size: 0.6875rem; color: var(--ds-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                          {{ backupService.getRemoteLabel(remote.type) }}
                        </div>
                      </div>
                    </div>

                    <div>
                      @if (!backupService.hasActiveAuth(remote)) {
                        <span class="bk-tag bk-badge-box--warning">Auth needed</span>
                      } @else if (remote.lastStatus === 'failed') {
                        <mat-icon fontSet="material-symbols-rounded" style="font-size: 16px; width: 16px; height: 16px; color: var(--ds-danger-text);" title="Last sync failed">error</mat-icon>
                      } @else {
                        <mat-icon fontSet="material-symbols-rounded" style="font-size: 16px; width: 16px; height: 16px; color: var(--ds-success-text);" title="Session ready">check_circle</mat-icon>
                      }
                    </div>
                  </button>
                }
              </div>
            </div>

            <!-- Session Connect Callout if Remote Unauthenticated -->
            @if (getSelectedRemote(); as selRemote) {
              @if (!backupService.hasActiveAuth(selRemote)) {
                <app-ui-alert-callout
                  tone="warning"
                  [title]="'Session connection required for ' + selRemote.name"
                  description="Credentials for Google Drive, OneDrive, Dropbox, MEGA, pCloud, and Box stay strictly in active browser memory."
                >
                  <div callout-actions class="bk-actions-row">
                    @if (selRemote.type === 'google_drive') {
                      <button
                        type="button"
                        (click)="connectGoogleDriveSession()"
                        [disabled]="authService.isSigningIn()"
                        class="ds-focus-ring bk-google-btn"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="15" height="15" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                        </svg>
                        <span>{{ authService.isSigningIn() ? 'Connecting...' : 'Sign in with Google' }}</span>
                      </button>
                    } @else if (selRemote.type === 'onedrive' || selRemote.type === 'dropbox') {
                      <app-ui-button
                        variant="primary"
                        size="xs"
                        [disabled]="oauthConnectingId() === selRemote.id"
                        (click)="connectOAuthForRemote(selRemote)"
                      >
                        {{ oauthConnectingId() === selRemote.id ? 'Connecting...' : 'Connect via OAuth' }}
                      </app-ui-button>
                      <app-ui-button variant="secondary" size="xs" (click)="openEditRemoteModal(selRemote)">
                        Configure Token
                      </app-ui-button>
                    } @else {
                      <app-ui-button variant="primary" size="xs" (click)="openEditRemoteModal(selRemote)">
                        Configure Credentials
                      </app-ui-button>
                    }
                  </div>
                </app-ui-alert-callout>
              }
            }

            <!-- Google Drive Custom Snapshot Filename Option -->
            @if (getSelectedRemote()?.type === 'google_drive') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <app-ui-form-field
                  label="Google Drive Target Filename (Optional)"
                  hint="Leave blank for a unique timestamped snapshot; existing filenames prompt before overwriting."
                >
                  <input
                    type="text"
                    [value]="customRemoteFilename()"
                    (input)="customRemoteFilename.set($any($event.target).value)"
                    placeholder="e.g. eloqui-latest.eloqui-vault.json"
                    class="m3-text-input m3-mono-input"
                  />
                </app-ui-form-field>
              </app-ui-container>
            }

            <!-- Optional Encryption Passphrase -->
            @if (selectedMethod() === 'encrypted_vault') {
              <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
                <app-ui-form-field
                  label="Vault Encryption Passphrase (Optional)"
                  hint="Uses PBKDF2 with 100,000 iterations + SHA-256 + AES-GCM 256. Leave blank to use default master vault key."
                >
                  <input
                    type="password"
                    [value]="customPassword()"
                    (input)="customPassword.set($any($event.target).value)"
                    placeholder="Enter custom passphrase for this snapshot..."
                    class="m3-text-input m3-mono-input"
                  />
                </app-ui-form-field>
              </app-ui-container>
            }

            <!-- Execute Banner -->
            <div class="bk-execute-banner">
              <div class="bk-row-left">
                <div class="m3-dialog-icon m3-dialog-icon--primary" style="background-color: var(--ds-accent); color: var(--ds-accent-fg);">
                  <mat-icon fontSet="material-symbols-rounded">download</mat-icon>
                </div>
                <div>
                  <div class="bk-card-title">Ready to execute backup</div>
                  <div class="bk-card-desc">
                    {{ backupService.getMethodLabel(selectedMethod()) }} &rarr; {{ getSelectedRemote()?.name || 'Selected Remote' }}
                  </div>
                </div>
              </div>

              <app-ui-button
                variant="primary"
                size="md"
                [loading]="backupService.isBackingUp()"
                [disabled]="backupService.isBackingUp()"
                (click)="runBackupNow()"
              >
                @if (backupService.isBackingUp()) {
                  <span>{{ backupService.backupProgressMessage() || 'Backing up...' }}</span>
                } @else {
                  <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">upload</mat-icon>
                  <span>Execute Backup Now</span>
                }
              </app-ui-button>
            </div>

            @if (statusMessage()) {
              <app-ui-alert-callout
                [tone]="statusIsError() ? 'danger' : 'success'"
                [compact]="true"
                [description]="statusMessage() || ''"
              ></app-ui-alert-callout>
            }
          </div>
        }

        <!-- ================= TAB 2: REMOTES MANAGER ================= -->
        @if (activeTab() === 'remotes') {
          <div class="bk-stack">
            <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;">
              <div>
                <h3 class="m3-dialog-title">Quick-Add Cloud &amp; Custom Storage Providers</h3>
                <p class="m3-dialog-subtitle">Connect personal cloud drives, encrypted vaults, S3 object buckets, WebDAV servers, or any REST endpoint</p>
              </div>
              <app-ui-button variant="primary" size="sm" (click)="openAddRemoteModal()">
                <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">add</mat-icon>
                <span>Custom Remote</span>
              </app-ui-button>
            </div>

            <div class="bk-tpl-grid">
              @for (tpl of quickTemplates; track tpl.label) {
                <button
                  type="button"
                  (click)="openAddRemoteWithTemplate(tpl)"
                  class="ds-focus-ring bk-select-card"
                  style="padding: 12px;"
                >
                  <div class="bk-card-top">
                    <span class="bk-card-title" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">{{ tpl.label }}</span>
                    <span class="bk-tag bk-badge-box--accent">{{ tpl.badge }}</span>
                  </div>
                  <span class="bk-card-desc">{{ tpl.subtitle }}</span>
                </button>
              }
            </div>

            @if (remotesNotice()) {
              <app-ui-alert-callout
                [tone]="remotesNoticeIsError() ? 'danger' : 'success'"
                [compact]="true"
                [description]="remotesNotice() || ''"
              ></app-ui-alert-callout>
            }

            <div class="bk-stack" style="gap: 10px;">
              <p class="m3-section-label" style="margin: 0;">Configured Destinations</p>

              @for (remote of backupService.remotes(); track remote.id) {
                <div class="bk-dest-card">
                  <div class="bk-dest-top">
                    <div class="bk-row-left">
                      <div class="bk-row-icon" style="background-color: var(--ds-accent-soft); color: var(--ds-accent-text);">
                        <mat-icon fontSet="material-symbols-rounded">{{ getRemoteIcon(remote.type) }}</mat-icon>
                      </div>
                      <div style="min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                          <span class="bk-card-title">{{ remote.name }}</span>
                          <span class="bk-tag bk-badge-box--neutral">{{ remote.type }}</span>
                          @if (remote.isDefault) {
                            <span class="bk-tag bk-badge-box--accent">Default Target</span>
                          }
                          @if (remote.type === 'google_drive' || remote.type === 'onedrive' || remote.type === 'dropbox' || remote.type === 'mega' || remote.type === 'pcloud' || remote.type === 'box') {
                            @if (backupService.hasActiveAuth(remote)) {
                              <span class="bk-tag bk-badge-box--success">Session Connected</span>
                            } @else {
                              <span class="bk-tag bk-badge-box--warning">Needs Session Auth</span>
                            }
                          }
                        </div>
                        <div class="bk-card-desc">
                          @if (remote.type === 'google_drive') {
                            Folder: /{{ remote.googleDrive?.folderName || 'Eloqui Backups' }}
                          } @else if (remote.type === 'onedrive') {
                            Folder: /{{ remote.onedrive?.folderPath || 'Eloqui Backups' }}
                          } @else if (remote.type === 'dropbox') {
                            Path: {{ remote.dropbox?.folderPath || '/Eloqui Backups' }}
                          } @else if (remote.type === 'mega') {
                            Account: {{ remote.mega?.email || 'Not configured' }} · Folder: /{{ remote.mega?.folderName || 'Eloqui Backups' }}
                          } @else if (remote.type === 'pcloud') {
                            Region: {{ (remote.pcloud?.region || 'us').toUpperCase() }} · Path: {{ remote.pcloud?.folderPath || '/Eloqui Backups' }}
                          } @else if (remote.type === 'box') {
                            Box Folder ID: {{ remote.box?.folderId || '0' }}
                          } @else if (remote.type === 'github') {
                            Repository: {{ remote.github?.owner }}/{{ remote.github?.repo }} (Branch: {{ remote.github?.branch || 'main' }})
                          } @else if (remote.type === 's3') {
                            Bucket: {{ remote.s3?.bucket }} (Region: {{ remote.s3?.region || 'us-east-1' }})
                          } @else if (remote.type === 'webdav') {
                            URL: {{ remote.webdav?.serverUrl || 'Not configured' }}
                          } @else if (remote.type === 'custom_http') {
                            {{ remote.customHttp?.method || 'PUT' }} {{ remote.customHttp?.endpointUrl || 'Not configured' }}
                          } @else if (remote.type === 'webhook') {
                            URL: {{ remote.webhook?.endpointUrl || 'Not configured' }}
                          } @else {
                            Standard local storage target
                          }
                        </div>
                      </div>
                    </div>

                    <div class="bk-actions-row">
                      @if (remote.type === 'google_drive') {
                        <button
                          type="button"
                          (click)="connectGoogleDriveSession()"
                          [disabled]="authService.isSigningIn()"
                          class="ds-focus-ring bk-google-btn"
                          style="padding: 6px 10px; font-size: 0.71875rem;"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="13" height="13" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                          </svg>
                          <span>{{ backupService.hasActiveAuth(remote) ? 'Reconnect' : 'Sign in with Google' }}</span>
                        </button>
                      } @else if (remote.type === 'onedrive' || remote.type === 'dropbox') {
                        <app-ui-button
                          variant="primary"
                          size="xs"
                          [disabled]="oauthConnectingId() === remote.id"
                          (click)="connectOAuthForRemote(remote)"
                        >
                          {{ oauthConnectingId() === remote.id ? 'Connecting...' : (backupService.hasActiveAuth(remote) ? 'Reconnect OAuth' : 'Connect OAuth') }}
                        </app-ui-button>
                      }

                      <app-ui-button
                        variant="secondary"
                        size="xs"
                        [loading]="isTestingRemote() === remote.id"
                        [disabled]="isTestingRemote() === remote.id"
                        title="Test remote connectivity"
                        (click)="testRemoteConnection(remote)"
                      >
                        @if (isTestingRemote() === remote.id) {
                          <span>Testing...</span>
                        } @else {
                          <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">check_circle</mat-icon>
                          <span>Test</span>
                        }
                      </app-ui-button>

                      <app-ui-button
                        variant="ghost"
                        size="xs"
                        [iconOnly]="true"
                        ariaLabel="Edit remote settings"
                        title="Edit settings"
                        (click)="openEditRemoteModal(remote)"
                      >
                        <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">edit</mat-icon>
                      </app-ui-button>

                      @if (!remote.isDefault) {
                        <app-ui-button variant="ghost" size="xs" title="Make default target" (click)="backupService.setDefaultRemote(remote.id)">
                          Set Default
                        </app-ui-button>
                      }

                      @if (remote.type !== 'download') {
                        <app-ui-button
                          variant="danger"
                          size="xs"
                          [iconOnly]="true"
                          ariaLabel="Delete remote"
                          title="Delete remote"
                          (click)="backupService.deleteRemote(remote.id)"
                        >
                          <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">close</mat-icon>
                        </app-ui-button>
                      }
                    </div>
                  </div>

                  @if (remoteTestResults()[remote.id]) {
                    <app-ui-alert-callout
                      [tone]="remoteTestResults()[remote.id].ok ? 'success' : 'danger'"
                      [compact]="true"
                      [description]="remoteTestResults()[remote.id].message"
                    ></app-ui-alert-callout>
                  }
                </div>
              }
            </div>
          </div>
        }

        <!-- ================= TAB 3: AUTO SCHEDULE ================= -->
        @if (activeTab() === 'schedule') {
          <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
            <div class="bk-stack">
              <div class="bk-dest-top">
                <div>
                  <h3 class="m3-dialog-title">Automated Background Backups</h3>
                  <p class="m3-dialog-subtitle">Silently back up manuscripts at specified intervals or on document saves</p>
                </div>
                <mat-slide-toggle
                  [checked]="autoScheduleEnabled()"
                  (change)="autoScheduleEnabled.set($event.checked)"
                  aria-label="Enable automated background backups"
                ></mat-slide-toggle>
              </div>

              <div class="m3-grid-2">
                <app-ui-form-field label="Backup Frequency">
                  <select
                    [value]="autoInterval()"
                    (change)="autoInterval.set(+$any($event.target).value)"
                    class="m3-select-input"
                  >
                    <option [value]="10">Every 10 Minutes</option>
                    <option [value]="30">Every 30 Minutes (Recommended)</option>
                    <option [value]="60">Every 1 Hour</option>
                    <option [value]="120">Every 2 Hours</option>
                    <option [value]="-1">On Every Document Save</option>
                  </select>
                </app-ui-form-field>

                <app-ui-form-field label="Preferred Backup Method">
                  <select
                    [value]="autoMethod()"
                    (change)="autoMethod.set($any($event.target).value)"
                    class="m3-select-input"
                  >
                    <option value="encrypted_vault">Full Encrypted Vault (AES-256)</option>
                    <option value="json_vault">Structured JSON Vault</option>
                    <option value="zip_bundle">Markdown Tree ZIP</option>
                    <option value="incremental">Incremental Delta</option>
                  </select>
                </app-ui-form-field>

                <app-ui-form-field label="Target Remote">
                  <select
                    [value]="autoRemoteId()"
                    (change)="autoRemoteId.set($any($event.target).value)"
                    class="m3-select-input"
                  >
                    @for (remote of backupService.remotes(); track remote.id) {
                      <option [value]="remote.id">{{ remote.name }} ({{ remote.type }})</option>
                    }
                  </select>
                </app-ui-form-field>

                <app-ui-form-field label="Retention Limit">
                  <select
                    [value]="autoRetention()"
                    (change)="autoRetention.set(+$any($event.target).value)"
                    class="m3-select-input"
                  >
                    <option [value]="10">Keep last 10 snapshots</option>
                    <option [value]="25">Keep last 25 snapshots</option>
                    <option [value]="50">Keep last 50 snapshots</option>
                    <option [value]="100">Keep last 100 snapshots</option>
                  </select>
                </app-ui-form-field>
              </div>

              @if (scheduleNotice()) {
                <app-ui-alert-callout tone="success" [compact]="true" [description]="scheduleNotice() || ''"></app-ui-alert-callout>
              }

              <div style="display: flex; justify-content: flex-end;">
                <app-ui-button variant="primary" size="md" (click)="saveAutoBackupSchedule()">
                  Save Auto Schedule Settings
                </app-ui-button>
              </div>
            </div>
          </app-ui-container>
        }

        <!-- ================= TAB 4: RESTORE & CLOUD BROWSE ================= -->
        @if (activeTab() === 'restore') {
          <div class="bk-stack">
            <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
              <div class="bk-stack" style="gap: 12px;">
                <div class="bk-dest-top">
                  <div>
                    <h3 class="m3-dialog-title">Browse Cloud Backups</h3>
                    <p class="m3-dialog-subtitle">List and restore saved snapshots from Google Drive, Dropbox, or MEGA</p>
                  </div>
                  <div class="bk-actions-row">
                    <select
                      [value]="browseRemoteId()"
                      (change)="browseRemoteId.set($any($event.target).value)"
                      class="m3-select-input"
                      style="width: auto;"
                    >
                      @if (browsableRemotes().length === 0) {
                        <option value="">No browsable cloud remotes added</option>
                      }
                      @for (r of browsableRemotes(); track r.id) {
                        <option [value]="r.id">{{ r.name }} ({{ r.type }})</option>
                      }
                    </select>
                    <app-ui-button
                      variant="primary"
                      size="sm"
                      [loading]="isLoadingRemoteFiles()"
                      [disabled]="isLoadingRemoteFiles() || browsableRemotes().length === 0"
                      (click)="loadCloudFiles()"
                    >
                      {{ isLoadingRemoteFiles() ? 'Loading...' : 'Fetch Backups' }}
                    </app-ui-button>
                  </div>
                </div>

                @if (cloudFilesError()) {
                  <app-ui-alert-callout tone="danger" [compact]="true" [description]="cloudFilesError() || ''"></app-ui-alert-callout>
                }

                @if (remoteFiles().length > 0) {
                  <div class="m3-surface-list custom-scrollbar" style="max-height: 15rem;">
                    @for (file of remoteFiles(); track file.id) {
                      <div class="m3-surface-list-row">
                        <div style="min-width: 0; flex: 1 1 auto;">
                          <div class="m3-surface-list-title">{{ file.name }}</div>
                          <div class="m3-surface-list-meta">
                            {{ (file.size / 1024).toFixed(1) }} KB
                            @if (file.modifiedTime) {
                              · {{ file.modifiedTime | date:'short' }}
                            }
                          </div>
                        </div>
                        <div class="bk-actions-row">
                          <app-ui-button
                            variant="success"
                            size="xs"
                            [disabled]="downloadingFileId() === file.id"
                            (click)="downloadAndInspectRemoteFile(file)"
                          >
                            {{ downloadingFileId() === file.id ? 'Loading...' : 'Inspect' }}
                          </app-ui-button>
                          @if (selectedBrowseRemote()?.type === 'google_drive') {
                            <app-ui-button variant="danger" size="xs" (click)="promptGoogleDriveDelete(file)">
                              Delete
                            </app-ui-button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </app-ui-container>

            <div class="bk-drop-box">
              <div class="m3-dialog-icon m3-dialog-icon--primary">
                <mat-icon fontSet="material-symbols-rounded">upload</mat-icon>
              </div>
              <div>
                <h3 class="m3-dialog-title">Or Select Local Backup Archive</h3>
                <p class="m3-dialog-subtitle">Supports .eloqui-backup.enc, .eloqui-vault.json, and .zip manuscripts</p>
              </div>
              <app-ui-button variant="primary" size="md" (click)="fileInput.click()">
                Browse Backup File
              </app-ui-button>
              <input #fileInput type="file" accept=".enc,.json,.zip" style="display: none;" (change)="handleFileSelect($event)" />
            </div>

            @if (restoreNotice()) {
              <app-ui-alert-callout
                [tone]="restoreNoticeIsError() ? 'danger' : 'success'"
                [compact]="true"
                [description]="restoreNotice() || ''"
              ></app-ui-alert-callout>
            }

            @if (inspectionResult()) {
              <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
                <div class="bk-stack" style="gap: 14px;">
                  <div class="bk-dest-top" style="padding-bottom: 8px;">
                    <div class="bk-row-left">
                      <mat-icon fontSet="material-symbols-rounded" [style.color]="inspectionResult()?.valid ? 'var(--ds-success-text)' : 'var(--ds-danger-text)'">
                        {{ inspectionResult()?.valid ? 'check_circle' : 'error' }}
                      </mat-icon>
                      <strong class="m3-dialog-title">Archive Inspection: {{ inspectionResult()?.format | uppercase }}</strong>
                    </div>
                    <span class="eloqui-mono" style="font-size: 0.75rem; color: var(--ds-text-muted);">{{ inspectionResult()?.dateStr }}</span>
                  </div>

                  @if (inspectionResult()?.requiresPassword) {
                    <app-ui-alert-callout tone="warning" title="Encrypted Archive — Password Required">
                      <div style="display: flex; gap: 8px; margin-top: 6px;">
                        <input
                          type="password"
                          [value]="restorePassword()"
                          (input)="restorePassword.set($any($event.target).value)"
                          placeholder="Enter vault decryption password..."
                          class="m3-text-input m3-mono-input"
                        />
                        <app-ui-button variant="primary" size="sm" (click)="retryInspectionWithPassword()">Unlock</app-ui-button>
                      </div>
                    </app-ui-alert-callout>
                  }

                  @if (inspectionResult()?.valid && !inspectionResult()?.requiresPassword) {
                    <div class="bk-stats-3">
                      <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                        <div style="font-size: 1rem; font-weight: 700; color: var(--ds-accent-text);">{{ inspectionResult()?.docCount }}</div>
                        <div style="font-size: 0.65625rem; font-weight: 600; color: var(--ds-text-muted); text-transform: uppercase;">Documents</div>
                      </app-ui-container>
                      <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                        <div style="font-size: 1rem; font-weight: 700; color: var(--ds-accent-text);">{{ inspectionResult()?.chapterCount }}</div>
                        <div style="font-size: 0.65625rem; font-weight: 600; color: var(--ds-text-muted); text-transform: uppercase;">Chapters</div>
                      </app-ui-container>
                      <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                        <div style="font-size: 1rem; font-weight: 700; color: var(--ds-accent-text);">{{ inspectionResult()?.totalWords | number }}</div>
                        <div style="font-size: 0.65625rem; font-weight: 600; color: var(--ds-text-muted); text-transform: uppercase;">Words</div>
                      </app-ui-container>
                    </div>

                    <div>
                      <p class="m3-section-label">Included Manuscripts</p>
                      <div class="bk-preset-bar">
                        @for (title of inspectionResult()?.docTitles; track title) {
                          <span class="bk-tag bk-badge-box--accent" style="text-transform: none; font-size: 0.71875rem;">{{ title }}</span>
                        }
                      </div>
                    </div>

                    <div class="bk-dest-top" style="padding-top: 8px;">
                      <div class="bk-actions-row">
                        <span class="m3-field-label">Restore Mode</span>
                        <select
                          [value]="restoreMode()"
                          (change)="restoreMode.set($any($event.target).value)"
                          class="m3-select-input"
                          style="width: auto;"
                        >
                          <option value="merge">Merge &amp; Update (Safe - Keeps local work)</option>
                          <option value="replace">Clean Replace (Overwrites entire vault)</option>
                        </select>
                      </div>

                      <app-ui-button
                        variant="success"
                        size="md"
                        [loading]="isRestoring()"
                        [disabled]="isRestoring()"
                        (click)="executeRestoreAction()"
                      >
                        @if (isRestoring()) {
                          <span>Restoring Vault...</span>
                        } @else {
                          <mat-icon fontSet="material-symbols-rounded" class="bk-btn-icon">check</mat-icon>
                          <span>Confirm &amp; Restore Manuscripts</span>
                        }
                      </app-ui-button>
                    </div>
                  }

                  @if (inspectionResult()?.error) {
                    <app-ui-alert-callout tone="danger" [compact]="true" [description]="inspectionResult()?.error || ''"></app-ui-alert-callout>
                  }
                </div>
              </app-ui-container>
            }
          </div>
        }

        <!-- ================= TAB 5: AUDIT LOGS ================= -->
        @if (activeTab() === 'logs') {
          <div class="bk-stack">
            <div class="bk-dest-top">
              <div>
                <h3 class="m3-dialog-title">Remote Backup History</h3>
                <p class="m3-dialog-subtitle">Audit log of snapshots, dispatches, and verification checksums</p>
              </div>
              @if (backupService.backupLogs().length > 0) {
                <app-ui-button variant="danger" size="xs" (click)="backupService.clearLogs()">
                  Clear History
                </app-ui-button>
              }
            </div>

            @if (backupService.backupLogs().length === 0) {
              <app-ui-container surface="elevated" padding="lg" radius="lg" border="subtle">
                <p class="m3-body-text" style="text-align: center;">
                  No backup operations recorded yet. Execute your first backup above.
                </p>
              </app-ui-container>
            } @else {
              <div class="bk-stack" style="gap: 8px;">
                @for (log of backupService.backupLogs(); track log.id) {
                  <div class="bk-dest-card" style="padding: 12px 14px;">
                    <div class="bk-dest-top">
                      <div class="bk-row-left">
                        <mat-icon fontSet="material-symbols-rounded" [style.color]="log.status === 'success' ? 'var(--ds-success-text)' : 'var(--ds-danger-text)'">
                          {{ log.status === 'success' ? 'check_circle' : 'error' }}
                        </mat-icon>
                        <div style="min-width: 0;">
                          <div style="display: flex; align-items: center; gap: 6px; font-size: 0.78125rem; font-weight: 600; color: var(--ds-text-primary);">
                            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">{{ log.filename }}</span>
                            <span class="bk-tag bk-badge-box--accent">{{ log.method }}</span>
                          </div>
                          <div style="font-size: 0.6875rem; color: var(--ds-text-muted);">
                            Target: {{ log.remoteName }} ({{ log.remoteType }}) · {{ log.docCount }} docs, {{ log.chapterCount }} ch · {{ (log.sizeBytes / 1024).toFixed(1) }} KB
                          </div>
                        </div>
                      </div>
                      <div class="eloqui-mono" style="font-size: 0.71875rem; color: var(--ds-text-muted);">
                        {{ log.timestamp | date:'short' }}
                        @if (log.remoteUrl) {
                          <a [href]="log.remoteUrl" target="_blank" rel="noopener noreferrer" style="margin-left: 8px; color: var(--ds-accent-text);">View &rarr;</a>
                        }
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <span footer-start>Backups are packaged client-side before upload</span>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>

    <!-- Sub-Modal: Google Drive Overwrite / Delete Confirmation -->
    @if (driveConfirmPrompt(); as prompt) {
      <div class="m3-scrim" (click)="cancelDriveConfirm()">
        <div
          role="dialog"
          aria-modal="true"
          class="m3-dialog m3-dialog--sm"
          (click)="$event.stopPropagation()"
        >
          <div class="m3-dialog-header">
            <div class="m3-dialog-header-main">
              <div [class]="'m3-dialog-icon ' + (prompt.action === 'delete' ? 'm3-dialog-icon--danger' : 'm3-dialog-icon--warn')">
                <mat-icon fontSet="material-symbols-rounded">warning</mat-icon>
              </div>
              <div>
                <h3 class="m3-dialog-title">
                  {{ prompt.action === 'delete' ? 'Delete file from Google Drive?' : 'Overwrite existing file in Google Drive?' }}
                </h3>
              </div>
            </div>
          </div>
          <div class="m3-dialog-body">
            <p class="m3-body-text">
              @if (prompt.action === 'delete') {
                This will remove <strong class="eloqui-mono">{{ prompt.filename }}</strong> from your Google Drive folder (<strong>{{ prompt.folderName || 'Eloqui Backups' }}</strong>).
              } @else {
                A file named <strong class="eloqui-mono">{{ prompt.filename }}</strong> already exists inside <strong>{{ prompt.folderName || 'Eloqui Backups' }}</strong> on Google Drive. Confirming will replace its contents.
              }
            </p>
          </div>
          <div class="m3-dialog-actions">
            <app-ui-button variant="ghost" size="md" (click)="cancelDriveConfirm()">Cancel</app-ui-button>
            <app-ui-button [variant]="prompt.action === 'delete' ? 'danger' : 'primary'" size="md" (click)="confirmDriveAction()">
              {{ prompt.action === 'delete' ? 'Delete File' : 'Overwrite File' }}
            </app-ui-button>
          </div>
        </div>
      </div>
    }

    <!-- Sub-Modal: Add / Edit Remote Target -->
    @if (editingRemote()) {
      <div class="m3-scrim" style="z-index: 130;" (click)="closeEditRemoteModal()">
        <div
          role="dialog"
          aria-modal="true"
          class="m3-dialog m3-dialog--lg"
          (click)="$event.stopPropagation()"
        >
          <div class="m3-dialog-header">
            <div class="m3-dialog-header-main">
              <div class="m3-dialog-icon m3-dialog-icon--primary">
                <mat-icon fontSet="material-symbols-rounded">cloud</mat-icon>
              </div>
              <div>
                <h3 class="m3-dialog-title">
                  {{ editingRemote()?.id ? 'Configure Remote Target' : 'Add Cloud or Custom Remote' }}
                </h3>
              </div>
            </div>
            <button type="button" (click)="closeEditRemoteModal()" class="m3-icon-btn" aria-label="Close remote editor">
              <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
            </button>
          </div>

          <div class="m3-dialog-body custom-scrollbar">
            <app-ui-form-field label="Remote Display Name">
              <input
                type="text"
                [value]="editingName()"
                (input)="editingName.set($any($event.target).value)"
                placeholder="e.g. My Google Drive Vault"
                class="m3-text-input"
              />
            </app-ui-form-field>

            <app-ui-form-field label="Storage Provider Type">
              <select
                [value]="editingType()"
                (change)="editingType.set($any($event.target).value)"
                class="m3-select-input"
              >
                <option value="google_drive">Google Drive</option>
                <option value="onedrive" disabled>Microsoft OneDrive (Ignored for now)</option>
                <option value="dropbox">Dropbox</option>
                <option value="mega">MEGA Cloud (Encrypted Storage)</option>
                <option value="pcloud">pCloud (US / EU)</option>
                <option value="box">Box Cloud Storage</option>
                <option value="s3">S3-Compatible (AWS S3 / Cloudflare R2 / Backblaze B2 / MinIO / Wasabi)</option>
                <option value="webdav">WebDAV (Nextcloud / ownCloud / Koofr / Yandex / NAS)</option>
                <option value="github">GitHub Repository / Gist</option>
                <option value="custom_http">Custom HTTP / REST Storage API</option>
                <option value="webhook">Custom Webhook / Automation</option>
                <option value="local_dir">Local Directory (Native Folder Sync)</option>
              </select>
            </app-ui-form-field>

            <!-- Google Drive -->
            @if (editingType() === 'google_drive') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <app-ui-form-field label="Google Drive Folder Name">
                  <input
                    type="text"
                    [value]="editingGdFolder()"
                    (input)="editingGdFolder.set($any($event.target).value)"
                    placeholder="Eloqui Backups"
                    class="m3-text-input"
                  />
                </app-ui-form-field>

                <app-ui-container surface="elevated" padding="sm" radius="md" border="subtle">
                  <div class="bk-dest-top">
                    <div>
                      <div class="bk-card-title">{{ authService.hasDriveToken() ? 'Google Drive Session Connected' : 'Connect Google Account' }}</div>
                      <div class="bk-card-desc">Uses Drive app-created file scope in active memory only.</div>
                    </div>
                    <button
                      type="button"
                      (click)="connectGoogleDriveSession()"
                      [disabled]="authService.isSigningIn()"
                      class="ds-focus-ring bk-google-btn"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="15" height="15" aria-hidden="true">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                      </svg>
                      <span>{{ authService.hasDriveToken() ? 'Reconnect Google Drive' : 'Sign in with Google' }}</span>
                    </button>
                  </div>
                </app-ui-container>
              </div>
            }

            <!-- OneDrive & Dropbox -->
            @if (editingType() === 'onedrive' || editingType() === 'dropbox') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="m3-grid-2">
                  <app-ui-form-field label="Remote Folder Path">
                    <input
                      type="text"
                      [value]="editingCloudFolder()"
                      (input)="editingCloudFolder.set($any($event.target).value)"
                      [placeholder]="editingType() === 'dropbox' ? '/Eloqui Backups' : 'Eloqui Backups'"
                      class="m3-text-input"
                    />
                  </app-ui-form-field>
                  <app-ui-form-field [label]="editingType() === 'dropbox' ? 'Dropbox App Key (Optional)' : 'Azure App Client ID (Optional)'">
                    <input
                      type="text"
                      [value]="editingOAuthClientId()"
                      (input)="editingOAuthClientId.set($any($event.target).value)"
                      placeholder="Uses server env if blank"
                      class="m3-text-input m3-mono-input"
                    />
                  </app-ui-form-field>
                </div>

                <app-ui-form-field label="Session Access Token (Optional Direct Token)">
                  <input
                    type="password"
                    [value]="editingSessionToken()"
                    (input)="editingSessionToken.set($any($event.target).value)"
                    placeholder="Paste token directly or use OAuth popup below (memory-only)"
                    class="m3-text-input m3-mono-input"
                  />
                </app-ui-form-field>

                <app-ui-container surface="elevated" padding="sm" radius="md" border="subtle">
                  <div class="bk-dest-top">
                    <strong class="bk-card-title">OAuth Redirect Callback URLs</strong>
                    @if (editingRemote()?.id) {
                      <app-ui-button variant="primary" size="xs" (click)="connectOAuthFromModal()">
                        Connect via Popup
                      </app-ui-button>
                    }
                  </div>
                  <div class="eloqui-mono" style="font-size: 0.6875rem; color: var(--ds-text-muted); margin-top: 6px; word-break: break-all;">
                    <div>Dev: {{ devCallbackUrl }}</div>
                    <div>Prod: {{ prodCallbackUrl }}</div>
                  </div>
                </app-ui-container>
              </div>
            }

            <!-- MEGA -->
            @if (editingType() === 'mega') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="m3-grid-2">
                  <app-ui-form-field label="MEGA Account Email">
                    <input type="email" [value]="editingMegaEmail()" (input)="editingMegaEmail.set($any($event.target).value)" placeholder="you@example.com" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Target Folder">
                    <input type="text" [value]="editingCloudFolder()" (input)="editingCloudFolder.set($any($event.target).value)" placeholder="Eloqui Backups" class="m3-text-input" />
                  </app-ui-form-field>
                </div>
                <app-ui-form-field label="MEGA Password (Session Memory Only)">
                  <input type="password" [value]="editingMegaPassword()" (input)="editingMegaPassword.set($any($event.target).value)" placeholder="Never saved to browser storage" class="m3-text-input" />
                </app-ui-form-field>
              </div>
            }

            <!-- pCloud -->
            @if (editingType() === 'pcloud') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="m3-grid-2">
                  <app-ui-form-field label="Data Region">
                    <select [value]="editingPCloudRegion()" (change)="editingPCloudRegion.set($any($event.target).value)" class="m3-select-input">
                      <option value="us">United States (api.pcloud.com)</option>
                      <option value="eu">Europe (eapi.pcloud.com)</option>
                    </select>
                  </app-ui-form-field>
                  <app-ui-form-field label="Folder Path">
                    <input type="text" [value]="editingCloudFolder()" (input)="editingCloudFolder.set($any($event.target).value)" placeholder="/Eloqui Backups" class="m3-text-input" />
                  </app-ui-form-field>
                </div>
                <app-ui-form-field label="pCloud Access Token (Session Only)">
                  <input type="password" [value]="editingSessionToken()" (input)="editingSessionToken.set($any($event.target).value)" placeholder="Bearer token..." class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
              </div>
            }

            <!-- Box -->
            @if (editingType() === 'box') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <app-ui-form-field label="Box Folder ID (0 = Root)">
                  <input type="text" [value]="editingBoxFolderId()" (input)="editingBoxFolderId.set($any($event.target).value)" placeholder="0" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
                <app-ui-form-field label="Box Developer / Access Token (Session Only)">
                  <input type="password" [value]="editingSessionToken()" (input)="editingSessionToken.set($any($event.target).value)" placeholder="Access token..." class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
              </div>
            }

            <!-- GitHub -->
            @if (editingType() === 'github') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <app-ui-form-field label="GitHub Personal Access Token (PAT)">
                  <input type="password" [value]="editingGhToken()" (input)="editingGhToken.set($any($event.target).value)" placeholder="ghp_xxxxxxxxxxxx" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
                <div class="m3-grid-2">
                  <app-ui-form-field label="Repo Owner / User">
                    <input type="text" [value]="editingGhOwner()" (input)="editingGhOwner.set($any($event.target).value)" placeholder="e.g. octocat" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Repository Name">
                    <input type="text" [value]="editingGhRepo()" (input)="editingGhRepo.set($any($event.target).value)" placeholder="e.g. writing-backups" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Branch">
                    <input type="text" [value]="editingGhBranch()" (input)="editingGhBranch.set($any($event.target).value)" placeholder="main" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Directory Path">
                    <input type="text" [value]="editingGhPath()" (input)="editingGhPath.set($any($event.target).value)" placeholder="backups" class="m3-text-input" />
                  </app-ui-form-field>
                </div>
              </div>
            }

            <!-- S3 -->
            @if (editingType() === 's3') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="bk-preset-bar">
                  @for (preset of s3Presets; track preset.id) {
                    <app-ui-button variant="secondary" size="xs" (click)="applyS3Preset(preset.id)">{{ preset.label }}</app-ui-button>
                  }
                </div>
                <app-ui-form-field label="S3 Endpoint (Optional for AWS S3)">
                  <input type="text" [value]="editingS3Endpoint()" (input)="editingS3Endpoint.set($any($event.target).value)" placeholder="https://<account_id>.r2.cloudflarestorage.com" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
                <div class="m3-grid-2">
                  <app-ui-form-field label="Bucket Name">
                    <input type="text" [value]="editingS3Bucket()" (input)="editingS3Bucket.set($any($event.target).value)" placeholder="my-manuscripts-bucket" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Region">
                    <input type="text" [value]="editingS3Region()" (input)="editingS3Region.set($any($event.target).value)" placeholder="us-east-1 or auto" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Access Key ID">
                    <input type="text" [value]="editingS3KeyId()" (input)="editingS3KeyId.set($any($event.target).value)" placeholder="AKIA..." class="m3-text-input m3-mono-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Secret Access Key">
                    <input type="password" [value]="editingS3Secret()" (input)="editingS3Secret.set($any($event.target).value)" placeholder="••••••••••••" class="m3-text-input m3-mono-input" />
                  </app-ui-form-field>
                </div>
              </div>
            }

            <!-- WebDAV -->
            @if (editingType() === 'webdav') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="bk-preset-bar">
                  @for (preset of webdavPresets; track preset.id) {
                    <app-ui-button variant="secondary" size="xs" (click)="applyWebDavPreset(preset.id)">{{ preset.label }}</app-ui-button>
                  }
                </div>
                <app-ui-form-field label="WebDAV Server URL">
                  <input type="text" [value]="editingDavUrl()" (input)="editingDavUrl.set($any($event.target).value)" placeholder="https://cloud.example.com/remote.php/dav/files/user/" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
                <div class="m3-grid-2">
                  <app-ui-form-field label="Username">
                    <input type="text" [value]="editingDavUser()" (input)="editingDavUser.set($any($event.target).value)" placeholder="user" class="m3-text-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="Password / App Token">
                    <input type="password" [value]="editingDavPass()" (input)="editingDavPass.set($any($event.target).value)" placeholder="••••••••••••" class="m3-text-input" />
                  </app-ui-form-field>
                </div>
              </div>
            }

            <!-- Custom HTTP / REST -->
            @if (editingType() === 'custom_http') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <div class="m3-grid-2">
                  <app-ui-form-field label="REST Endpoint URL (supports {filename})">
                    <input type="text" [value]="editingHttpUrl()" (input)="editingHttpUrl.set($any($event.target).value)" placeholder="https://storage.example.com/vault/{filename}" class="m3-text-input m3-mono-input" />
                  </app-ui-form-field>
                  <app-ui-form-field label="HTTP Method">
                    <select [value]="editingHttpMethod()" (change)="editingHttpMethod.set($any($event.target).value)" class="m3-select-input">
                      <option value="PUT">PUT</option>
                      <option value="POST">POST</option>
                    </select>
                  </app-ui-form-field>
                </div>

                <div class="m3-grid-2">
                  <app-ui-form-field label="Authentication Mode">
                    <select [value]="editingHttpAuthType()" (change)="editingHttpAuthType.set($any($event.target).value)" class="m3-select-input">
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">HTTP Basic Auth</option>
                      <option value="header">Custom Header (e.g. X-API-Key)</option>
                      <option value="none">None</option>
                    </select>
                  </app-ui-form-field>

                  @if (editingHttpAuthType() === 'header') {
                    <app-ui-form-field label="Header Name">
                      <input type="text" [value]="editingHttpHeaderName()" (input)="editingHttpHeaderName.set($any($event.target).value)" placeholder="X-API-Key" class="m3-text-input m3-mono-input" />
                    </app-ui-form-field>
                  }
                </div>

                @if (editingHttpAuthType() === 'bearer' || editingHttpAuthType() === 'header') {
                  <app-ui-form-field label="Token / API Key">
                    <input type="password" [value]="editingHttpToken()" (input)="editingHttpToken.set($any($event.target).value)" placeholder="Secret token..." class="m3-text-input m3-mono-input" />
                  </app-ui-form-field>
                } @else if (editingHttpAuthType() === 'basic') {
                  <div class="m3-grid-2">
                    <app-ui-form-field label="Username">
                      <input type="text" [value]="editingHttpUsername()" (input)="editingHttpUsername.set($any($event.target).value)" class="m3-text-input" />
                    </app-ui-form-field>
                    <app-ui-form-field label="Password">
                      <input type="password" [value]="editingHttpPassword()" (input)="editingHttpPassword.set($any($event.target).value)" class="m3-text-input" />
                    </app-ui-form-field>
                  </div>
                }

                <app-ui-form-field label="Extra Headers JSON (Optional)">
                  <input type="text" [value]="editingHttpExtraHeaders()" (input)="editingHttpExtraHeaders.set($any($event.target).value)" placeholder='{"X-Vault-Region": "eu-west"}' class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
              </div>
            }

            <!-- Webhook -->
            @if (editingType() === 'webhook') {
              <div class="bk-stack" style="gap: 12px; padding-top: 8px;">
                <app-ui-form-field label="Webhook Endpoint URL">
                  <input type="text" [value]="editingWhUrl()" (input)="editingWhUrl.set($any($event.target).value)" placeholder="https://webhook.site/xxx" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
                <app-ui-form-field label="HMAC Secret (Optional)">
                  <input type="password" [value]="editingWhSecret()" (input)="editingWhSecret.set($any($event.target).value)" placeholder="Secret for X-Eloqui-Signature header" class="m3-text-input m3-mono-input" />
                </app-ui-form-field>
              </div>
            }

            <!-- Local Directory -->
            @if (editingType() === 'local_dir') {
              <app-ui-alert-callout
                tone="accent"
                title="Local Folder Sync"
                description="Uses the native File System Access API to write snapshots directly into a chosen folder on your drive."
              >
                @if (supportsDirectoryPicker) {
                  <app-ui-button variant="primary" size="xs" (click)="pickLocalFolder()" style="margin-top: 8px;">
                    Select Folder On Disk...
                  </app-ui-button>
                } @else {
                  <p style="margin: 6px 0 0; font-size: 0.71875rem; color: var(--ds-warning-text);">
                    Direct folder handles are not supported in Firefox or mobile browsers. Please use Browser Direct Download, Google Drive, Dropbox, MEGA, or WebDAV instead.
                  </p>
                }
              </app-ui-alert-callout>
            }

            @if (editFormError()) {
              <app-ui-alert-callout tone="danger" [compact]="true" [description]="editFormError() || ''"></app-ui-alert-callout>
            }
          </div>

          <div class="m3-dialog-actions">
            <app-ui-button variant="ghost" size="md" (click)="closeEditRemoteModal()">Cancel</app-ui-button>
            <app-ui-button variant="primary" size="md" (click)="saveEditingRemote()">Save Remote</app-ui-button>
          </div>
        </div>
      </div>
    }
  `
})
export class BackupModalComponent implements OnInit {
  backupService = inject(BackupService);
  blockService = inject(BlockService);
  authService = inject(AuthService);

  @Output() close = new EventEmitter<void>();

  readonly devCallbackUrl = 'https://ais-dev-jszcsw2x4wyozelsz73fjg-383998559762.europe-west2.run.app/auth/callback';
  readonly prodCallbackUrl = 'https://ais-pre-jszcsw2x4wyozelsz73fjg-383998559762.europe-west2.run.app/auth/callback';
  readonly supportsDirectoryPicker = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  activeTab = signal<'backup' | 'remotes' | 'schedule' | 'restore' | 'logs'>('backup');

  readonly tabItems = computed<UiSegmentedTab[]>(() => [
    { id: 'backup', label: 'Run Backup' },
    { id: 'remotes', label: 'Remotes', badge: this.backupService.remotes().length },
    { id: 'schedule', label: this.backupService.autoSettings().enabled ? 'Auto Schedule (On)' : 'Auto Schedule' },
    { id: 'restore', label: 'Restore & Cloud Browse' },
    { id: 'logs', label: 'Audit Logs', badge: this.backupService.backupLogs().length }
  ]);

  // Tab 1 state
  selectedMethod = signal<BackupMethod>('encrypted_vault');
  selectedRemoteId = signal<string>('remote-browser-download');
  customPassword = signal<string>('');
  customRemoteFilename = signal<string>('');
  statusMessage = signal<string | null>(null);
  statusIsError = signal<boolean>(false);

  // Explicit confirmation prompt for Google Drive overwrite/delete
  driveConfirmPrompt = signal<DriveConfirmPrompt | null>(null);

  // Tab 2 Remotes state
  remotesNotice = signal<string | null>(null);
  remotesNoticeIsError = signal<boolean>(false);
  oauthConnectingId = signal<string | null>(null);

  editingRemote = signal<RemoteConfig | null>(null);
  editingName = signal<string>('');
  editingType = signal<RemoteType>('google_drive');
  editFormError = signal<string | null>(null);

  editingGdFolder = signal<string>('Eloqui Backups');
  editingCloudFolder = signal<string>('Eloqui Backups');
  editingOAuthClientId = signal<string>('');
  editingSessionToken = signal<string>('');
  editingMegaEmail = signal<string>('');
  editingMegaPassword = signal<string>('');
  editingPCloudRegion = signal<'us' | 'eu'>('us');
  editingBoxFolderId = signal<string>('0');

  editingHttpUrl = signal<string>('');
  editingHttpMethod = signal<'PUT' | 'POST'>('PUT');
  editingHttpAuthType = signal<'none' | 'bearer' | 'basic' | 'header'>('bearer');
  editingHttpHeaderName = signal<string>('X-API-Key');
  editingHttpToken = signal<string>('');
  editingHttpUsername = signal<string>('');
  editingHttpPassword = signal<string>('');
  editingHttpExtraHeaders = signal<string>('');

  editingGhToken = signal<string>('');
  editingGhOwner = signal<string>('');
  editingGhRepo = signal<string>('eloqui-backups');
  editingGhBranch = signal<string>('main');
  editingGhPath = signal<string>('backups');

  editingS3Endpoint = signal<string>('');
  editingS3Region = signal<string>('us-east-1');
  editingS3Bucket = signal<string>('');
  editingS3KeyId = signal<string>('');
  editingS3Secret = signal<string>('');

  editingDavUrl = signal<string>('');
  editingDavUser = signal<string>('');
  editingDavPass = signal<string>('');

  editingWhUrl = signal<string>('');
  editingWhSecret = signal<string>('');

  isTestingRemote = signal<string | null>(null);
  remoteTestResults = signal<Record<string, { ok: boolean; message: string }>>({});

  // Tab 3 Schedule state
  autoScheduleEnabled = signal<boolean>(false);
  autoInterval = signal<number>(30);
  autoMethod = signal<BackupMethod>('encrypted_vault');
  autoRemoteId = signal<string>('remote-browser-download');
  autoRetention = signal<number>(50);
  scheduleNotice = signal<string | null>(null);

  // Tab 4 Restore & Cloud Browser state
  browseRemoteId = signal<string>('');
  remoteFiles = signal<RemoteBackupFile[]>([]);
  isLoadingRemoteFiles = signal<boolean>(false);
  downloadingFileId = signal<string | null>(null);
  cloudFilesError = signal<string | null>(null);

  selectedRestoreFile = signal<File | null>(null);
  selectedCloudRestoreFile = signal<RemoteBackupFile | null>(null);
  inspectionResult = signal<BackupInspectionResult | null>(null);
  restorePassword = signal<string>('');
  restoreMode = signal<'merge' | 'replace'>('merge');
  isRestoring = signal<boolean>(false);
  restoreNotice = signal<string | null>(null);
  restoreNoticeIsError = signal<boolean>(false);

  readonly browsableRemotes = computed(() =>
    this.backupService.remotes().filter((r) => r.type === 'google_drive' || r.type === 'dropbox' || r.type === 'mega')
  );

  readonly selectedBrowseRemote = computed(() =>
    this.backupService.remotes().find((r) => r.id === this.browseRemoteId()) || null
  );

  readonly quickTemplates: QuickTemplate[] = [
    { type: 'google_drive', label: 'Google Drive', subtitle: 'Official Google OAuth + Drive folder sync', badge: 'Drive v3' },
    { type: 'dropbox', label: 'Dropbox', subtitle: 'OAuth 2.0 PKCE or session folder sync', badge: 'Dropbox' },
    { type: 'mega', label: 'MEGA Cloud', subtitle: 'End-to-end encrypted MEGA storage', badge: 'E2EE' },
    { type: 'pcloud', label: 'pCloud', subtitle: 'US & EU encrypted cloud vault API', badge: 'US / EU' },
    { type: 'box', label: 'Box Cloud', subtitle: 'Box folder sync via REST upload', badge: 'Box' },
    { type: 's3', label: 'Cloudflare R2', subtitle: 'Zero-egress S3-compatible object bucket', badge: 'S3 Preset', presetKey: 'r2' },
    { type: 's3', label: 'Backblaze B2 / AWS', subtitle: 'S3 v4 signed vault storage', badge: 'S3 Preset', presetKey: 'b2' },
    { type: 'webdav', label: 'Nextcloud / Koofr / NAS', subtitle: 'Self-hosted or hosted WebDAV', badge: 'WebDAV', presetKey: 'nextcloud' },
    { type: 'github', label: 'GitHub Repo', subtitle: 'Versioned commits in private repo', badge: 'Git' },
    { type: 'custom_http', label: 'Custom HTTP / REST', subtitle: 'Any PUT/POST endpoint with custom auth', badge: 'REST API' },
    { type: 'local_dir', label: 'Local Disk Folder', subtitle: 'Native File System folder sync', badge: 'Local' }
  ];

  readonly s3Presets = [
    { id: 'aws', label: 'AWS S3' },
    { id: 'r2', label: 'Cloudflare R2' },
    { id: 'b2', label: 'Backblaze B2' },
    { id: 'do', label: 'DO Spaces' },
    { id: 'wasabi', label: 'Wasabi' },
    { id: 'gcs', label: 'GCS Interop' },
    { id: 'minio', label: 'MinIO' }
  ];

  readonly webdavPresets = [
    { id: 'nextcloud', label: 'Nextcloud' },
    { id: 'owncloud', label: 'ownCloud' },
    { id: 'koofr', label: 'Koofr' },
    { id: 'yandex', label: 'Yandex Disk' },
    { id: 'synology', label: 'Synology NAS' }
  ];

  ngOnInit() {
    const def = this.backupService.remotes().find((r) => r.isDefault);
    if (def) this.selectedRemoteId.set(def.id);

    const browsable = this.browsableRemotes();
    if (browsable.length > 0) {
      this.browseRemoteId.set(browsable[0].id);
    }

    const autoCfg = this.backupService.autoSettings();
    this.autoScheduleEnabled.set(autoCfg.enabled);
    this.autoInterval.set(autoCfg.intervalMinutes);
    this.autoMethod.set(autoCfg.preferredMethod);
    this.autoRemoteId.set(autoCfg.targetRemoteId);
    this.autoRetention.set(autoCfg.retentionMaxLogs);
  }

  onTabChange(tabId: string) {
    if (tabId === 'backup' || tabId === 'remotes' || tabId === 'schedule' || tabId === 'restore' || tabId === 'logs') {
      this.activeTab.set(tabId);
    }
  }

  getRemoteIcon(type: RemoteType): string {
    switch (type) {
      case 'download':
        return 'download';
      case 'google_drive':
      case 'onedrive':
      case 'dropbox':
      case 'pcloud':
      case 'box':
        return 'cloud';
      case 'mega':
        return 'lock';
      case 'github':
        return 'code';
      case 's3':
        return 'inventory_2';
      case 'webdav':
        return 'dns';
      case 'webhook':
      case 'custom_http':
        return 'hub';
      default:
        return 'folder';
    }
  }

  getSelectedRemote(): RemoteConfig | undefined {
    return this.backupService.remotes().find((r) => r.id === this.selectedRemoteId());
  }

  async connectGoogleDriveSession() {
    this.statusMessage.set(null);
    this.remotesNotice.set(null);
    const token = await this.authService.connectGoogleDrive();
    if (token) {
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set('Google Drive connected for this active browser session.');
    } else if (this.authService.authError()) {
      this.remotesNoticeIsError.set(true);
      this.remotesNotice.set(this.authService.authError()!);
    }
  }

  async connectOAuthForRemote(remote: RemoteConfig) {
    if (remote.type !== 'dropbox' && remote.type !== 'onedrive') return;
    this.oauthConnectingId.set(remote.id);
    this.remotesNotice.set(null);
    try {
      const clientId = remote.type === 'dropbox' ? remote.dropbox?.clientId : remote.onedrive?.clientId;
      await this.backupService.connectOAuthRemote(remote.id, remote.type, clientId);
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set(`${remote.name} connected for this active browser session.`);
    } catch (e: unknown) {
      this.remotesNoticeIsError.set(true);
      this.remotesNotice.set((e as Error)?.message || 'OAuth connection failed.');
    } finally {
      this.oauthConnectingId.set(null);
    }
  }

  async connectOAuthFromModal() {
    const cur = this.editingRemote();
    const type = this.editingType();
    if (!cur?.id || (type !== 'dropbox' && type !== 'onedrive')) return;
    this.editFormError.set(null);
    try {
      const token = await this.backupService.connectOAuthRemote(cur.id, type, this.editingOAuthClientId());
      this.editingSessionToken.set(token);
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set(`Connected ${this.editingName()} via OAuth.`);
    } catch (e: unknown) {
      this.editFormError.set((e as Error)?.message || 'OAuth connection failed.');
    }
  }

  async runBackupNow() {
    this.statusMessage.set(null);
    const remote = this.getSelectedRemote();
    if (!remote) return;

    const customName = this.customRemoteFilename().trim();

    if (remote.type === 'google_drive' && customName) {
      try {
        const existingFiles = await this.backupService.listRemoteFiles(remote.id);
        const match = existingFiles.find((f) => f.name.toLowerCase() === customName.toLowerCase());
        if (match) {
          this.driveConfirmPrompt.set({
            action: 'overwrite',
            remoteId: remote.id,
            remoteName: remote.name,
            filename: customName,
            folderName: remote.googleDrive?.folderName || 'Eloqui Backups',
            fileId: match.id
          });
          return;
        }
      } catch {
        // Proceed cleanly to backup attempt which surfaces exact connection errors if unauthenticated
      }
    }

    await this.performExecuteBackup(remote.id, customName || undefined, false);
  }

  private async performExecuteBackup(remoteId: string, customFilename?: string, overwriteExisting = false) {
    try {
      const res = await this.backupService.executeBackup(
        this.selectedMethod(),
        remoteId,
        this.customPassword(),
        { customFilename, overwriteExisting }
      );
      this.statusIsError.set(false);
      this.statusMessage.set(`Successfully created and dispatched backup "${res.filename}" to ${res.remoteName}!`);
      setTimeout(() => this.statusMessage.set(null), 6000);
    } catch (e: unknown) {
      this.statusIsError.set(true);
      this.statusMessage.set(`Backup failed: ${(e as Error)?.message || 'Unknown error'}`);
    }
  }

  promptGoogleDriveDelete(file: RemoteBackupFile) {
    const remote = this.selectedBrowseRemote();
    if (!remote || remote.type !== 'google_drive') return;
    this.driveConfirmPrompt.set({
      action: 'delete',
      remoteId: remote.id,
      remoteName: remote.name,
      filename: file.name,
      folderName: remote.googleDrive?.folderName || 'Eloqui Backups',
      fileId: file.id
    });
  }

  cancelDriveConfirm() {
    this.driveConfirmPrompt.set(null);
  }

  async confirmDriveAction() {
    const prompt = this.driveConfirmPrompt();
    if (!prompt) return;
    this.driveConfirmPrompt.set(null);

    if (prompt.action === 'overwrite') {
      await this.performExecuteBackup(prompt.remoteId, prompt.filename, true);
    } else if (prompt.action === 'delete' && prompt.fileId) {
      this.cloudFilesError.set(null);
      try {
        await this.backupService.deleteGoogleDriveFile(prompt.remoteId, prompt.fileId);
        this.remoteFiles.update((list) => list.filter((f) => f.id !== prompt.fileId));
        this.restoreNoticeIsError.set(false);
        this.restoreNotice.set(`Deleted "${prompt.filename}" from Google Drive.`);
      } catch (e: unknown) {
        this.cloudFilesError.set((e as Error)?.message || 'Failed to delete file from Google Drive.');
      }
    }
  }

  async testRemoteConnection(remote: RemoteConfig) {
    this.isTestingRemote.set(remote.id);
    try {
      const res = await this.backupService.testConnection(remote);
      this.remoteTestResults.update((all) => ({
        ...all,
        [remote.id]: { ok: res.ok, message: res.message }
      }));
    } finally {
      this.isTestingRemote.set(null);
    }
  }

  private resetEditorFields() {
    this.editFormError.set(null);
    this.editingGdFolder.set('Eloqui Backups');
    this.editingCloudFolder.set('Eloqui Backups');
    this.editingOAuthClientId.set('');
    this.editingSessionToken.set('');
    this.editingMegaEmail.set('');
    this.editingMegaPassword.set('');
    this.editingPCloudRegion.set('us');
    this.editingBoxFolderId.set('0');
    this.editingHttpUrl.set('');
    this.editingHttpMethod.set('PUT');
    this.editingHttpAuthType.set('bearer');
    this.editingHttpHeaderName.set('X-API-Key');
    this.editingHttpToken.set('');
    this.editingHttpUsername.set('');
    this.editingHttpPassword.set('');
    this.editingHttpExtraHeaders.set('');
    this.editingGhToken.set('');
    this.editingGhOwner.set('');
    this.editingGhRepo.set('eloqui-backups');
    this.editingGhBranch.set('main');
    this.editingGhPath.set('backups');
    this.editingS3Endpoint.set('');
    this.editingS3Region.set('us-east-1');
    this.editingS3Bucket.set('');
    this.editingS3KeyId.set('');
    this.editingS3Secret.set('');
    this.editingDavUrl.set('');
    this.editingDavUser.set('');
    this.editingDavPass.set('');
    this.editingWhUrl.set('');
    this.editingWhSecret.set('');
  }

  openAddRemoteModal() {
    this.resetEditorFields();
    this.editingRemote.set({
      id: '',
      name: 'Google Drive Vault',
      type: 'google_drive',
      isDefault: false,
      createdAt: Date.now()
    });
    this.editingName.set('Google Drive Vault');
    this.editingType.set('google_drive');
  }

  openAddRemoteWithTemplate(tpl: QuickTemplate) {
    this.resetEditorFields();
    this.editingRemote.set({
      id: '',
      name: tpl.label,
      type: tpl.type,
      isDefault: false,
      createdAt: Date.now()
    });
    this.editingName.set(tpl.label);
    this.editingType.set(tpl.type);

    if (tpl.type === 'dropbox' || tpl.type === 'pcloud') {
      this.editingCloudFolder.set('/Eloqui Backups');
    }
    if (tpl.type === 's3' && tpl.presetKey) {
      this.applyS3Preset(tpl.presetKey);
    }
    if (tpl.type === 'webdav' && tpl.presetKey) {
      this.applyWebDavPreset(tpl.presetKey);
    }
  }

  applyS3Preset(presetId: string) {
    if (presetId === 'aws') {
      this.editingS3Endpoint.set('');
      this.editingS3Region.set('us-east-1');
    } else if (presetId === 'r2') {
      this.editingS3Endpoint.set('https://<account_id>.r2.cloudflarestorage.com');
      this.editingS3Region.set('auto');
    } else if (presetId === 'b2') {
      this.editingS3Endpoint.set('https://s3.us-west-004.backblazeb2.com');
      this.editingS3Region.set('us-west-004');
    } else if (presetId === 'do') {
      this.editingS3Endpoint.set('https://nyc3.digitaloceanspaces.com');
      this.editingS3Region.set('nyc3');
    } else if (presetId === 'wasabi') {
      this.editingS3Endpoint.set('https://s3.wasabisys.com');
      this.editingS3Region.set('us-east-1');
    } else if (presetId === 'gcs') {
      this.editingS3Endpoint.set('https://storage.googleapis.com');
      this.editingS3Region.set('auto');
    } else if (presetId === 'minio') {
      this.editingS3Endpoint.set('https://minio.example.com');
      this.editingS3Region.set('us-east-1');
    }
  }

  applyWebDavPreset(presetId: string) {
    if (presetId === 'nextcloud') {
      this.editingDavUrl.set('https://cloud.example.com/remote.php/dav/files/USERNAME');
    } else if (presetId === 'owncloud') {
      this.editingDavUrl.set('https://owncloud.example.com/remote.php/webdav');
    } else if (presetId === 'koofr') {
      this.editingDavUrl.set('https://app.koofr.net/dav/Koofr');
    } else if (presetId === 'yandex') {
      this.editingDavUrl.set('https://webdav.yandex.com');
    } else if (presetId === 'synology') {
      this.editingDavUrl.set('https://nas.example.com:5006');
    }
  }

  openEditRemoteModal(remote: RemoteConfig) {
    this.resetEditorFields();
    this.editingRemote.set(remote);
    this.editingName.set(remote.name);
    this.editingType.set(remote.type);

    if (remote.googleDrive) {
      this.editingGdFolder.set(remote.googleDrive.folderName || 'Eloqui Backups');
    }
    if (remote.onedrive) {
      this.editingCloudFolder.set(remote.onedrive.folderPath || 'Eloqui Backups');
      this.editingOAuthClientId.set(remote.onedrive.clientId || '');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.dropbox) {
      this.editingCloudFolder.set(remote.dropbox.folderPath || '/Eloqui Backups');
      this.editingOAuthClientId.set(remote.dropbox.clientId || '');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.mega) {
      this.editingMegaEmail.set(remote.mega.email || '');
      this.editingCloudFolder.set(remote.mega.folderName || 'Eloqui Backups');
      this.editingMegaPassword.set(this.backupService.getEffectiveMegaPassword(remote) || '');
    }
    if (remote.pcloud) {
      this.editingPCloudRegion.set(remote.pcloud.region || 'us');
      this.editingCloudFolder.set(remote.pcloud.folderPath || '/Eloqui Backups');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.box) {
      this.editingBoxFolderId.set(remote.box.folderId || '0');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.customHttp) {
      this.editingHttpUrl.set(remote.customHttp.endpointUrl || '');
      this.editingHttpMethod.set(remote.customHttp.method || 'PUT');
      this.editingHttpAuthType.set(remote.customHttp.authType || 'bearer');
      this.editingHttpHeaderName.set(remote.customHttp.customHeaderName || 'X-API-Key');
      this.editingHttpToken.set(remote.customHttp.authToken || '');
      this.editingHttpUsername.set(remote.customHttp.username || '');
      this.editingHttpPassword.set(remote.customHttp.password || '');
      if (remote.customHttp.customHeaders && Object.keys(remote.customHttp.customHeaders).length > 0) {
        this.editingHttpExtraHeaders.set(JSON.stringify(remote.customHttp.customHeaders));
      }
    }
    if (remote.github) {
      this.editingGhToken.set(remote.github.token || '');
      this.editingGhOwner.set(remote.github.owner || '');
      this.editingGhRepo.set(remote.github.repo || '');
      this.editingGhBranch.set(remote.github.branch || 'main');
      this.editingGhPath.set(remote.github.path || 'backups');
    }
    if (remote.s3) {
      this.editingS3Endpoint.set(remote.s3.endpoint || '');
      this.editingS3Region.set(remote.s3.region || 'us-east-1');
      this.editingS3Bucket.set(remote.s3.bucket || '');
      this.editingS3KeyId.set(remote.s3.accessKeyId || '');
      this.editingS3Secret.set(remote.s3.secretAccessKey || '');
    }
    if (remote.webdav) {
      this.editingDavUrl.set(remote.webdav.serverUrl || '');
      this.editingDavUser.set(remote.webdav.username || '');
      this.editingDavPass.set(remote.webdav.password || '');
    }
    if (remote.webhook) {
      this.editingWhUrl.set(remote.webhook.endpointUrl || '');
      this.editingWhSecret.set(remote.webhook.secret || '');
    }
  }

  closeEditRemoteModal() {
    this.editingRemote.set(null);
    this.editFormError.set(null);
  }

  async pickLocalFolder() {
    try {
      const id = await this.backupService.selectLocalDirectory();
      if (id) {
        this.closeEditRemoteModal();
      }
    } catch (e: unknown) {
      this.editFormError.set((e as Error)?.message || 'Unable to select local directory.');
    }
  }

  saveEditingRemote() {
    const cur = this.editingRemote();
    if (!cur) return;
    this.editFormError.set(null);

    const id = cur.id || `remote-${Date.now()}`;
    const name = this.editingName().trim() || 'Custom Remote';
    const type = this.editingType();

    const newRemote: RemoteConfig = {
      id,
      name,
      type,
      isDefault: cur.isDefault || false,
      createdAt: cur.createdAt || Date.now()
    };

    if (type === 'google_drive') {
      newRemote.googleDrive = {
        folderName: this.editingGdFolder().trim() || 'Eloqui Backups'
      };
    } else if (type === 'onedrive') {
      newRemote.onedrive = {
        folderPath: this.editingCloudFolder().trim() || 'Eloqui Backups',
        ...(this.editingOAuthClientId().trim() ? { clientId: this.editingOAuthClientId().trim() } : {})
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'dropbox') {
      newRemote.dropbox = {
        folderPath: this.editingCloudFolder().trim() || '/Eloqui Backups',
        ...(this.editingOAuthClientId().trim() ? { clientId: this.editingOAuthClientId().trim() } : {})
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'mega') {
      newRemote.mega = {
        email: this.editingMegaEmail().trim(),
        folderName: this.editingCloudFolder().trim() || 'Eloqui Backups'
      };
      if (this.editingMegaPassword().trim()) {
        this.backupService.setSessionCredential(id, { password: this.editingMegaPassword() });
      }
    } else if (type === 'pcloud') {
      newRemote.pcloud = {
        region: this.editingPCloudRegion(),
        folderPath: this.editingCloudFolder().trim() || '/Eloqui Backups'
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'box') {
      newRemote.box = {
        folderId: this.editingBoxFolderId().trim() || '0'
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'custom_http') {
      let extraHeaders: Record<string, string> | undefined;
      const rawExtra = this.editingHttpExtraHeaders().trim();
      if (rawExtra) {
        try {
          const parsed = JSON.parse(rawExtra);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            extraHeaders = parsed;
          } else {
            this.editFormError.set('Extra headers must be a JSON object, e.g. {"X-Region": "eu"}');
            return;
          }
        } catch {
          this.editFormError.set('Extra headers must be valid JSON.');
          return;
        }
      }
      newRemote.customHttp = {
        endpointUrl: this.editingHttpUrl().trim(),
        method: this.editingHttpMethod(),
        authType: this.editingHttpAuthType(),
        authToken: this.editingHttpToken().trim(),
        username: this.editingHttpUsername().trim(),
        password: this.editingHttpPassword(),
        customHeaderName: this.editingHttpHeaderName().trim(),
        customHeaders: extraHeaders
      };
    } else if (type === 'github') {
      newRemote.github = {
        token: this.editingGhToken().trim(),
        owner: this.editingGhOwner().trim(),
        repo: this.editingGhRepo().trim(),
        branch: this.editingGhBranch().trim() || 'main',
        path: this.editingGhPath().trim() || 'backups',
        isGist: false
      };
    } else if (type === 's3') {
      newRemote.s3 = {
        endpoint: this.editingS3Endpoint().trim(),
        region: this.editingS3Region().trim() || 'us-east-1',
        bucket: this.editingS3Bucket().trim(),
        accessKeyId: this.editingS3KeyId().trim(),
        secretAccessKey: this.editingS3Secret().trim(),
        prefix: 'backups'
      };
    } else if (type === 'webdav') {
      newRemote.webdav = {
        serverUrl: this.editingDavUrl().trim(),
        username: this.editingDavUser().trim(),
        password: this.editingDavPass().trim(),
        path: 'Backups'
      };
    } else if (type === 'webhook') {
      newRemote.webhook = {
        endpointUrl: this.editingWhUrl().trim(),
        method: 'POST',
        secret: this.editingWhSecret().trim()
      };
    }

    this.backupService.addOrUpdateRemote(newRemote);
    if (!this.browseRemoteId() && (type === 'google_drive' || type === 'onedrive' || type === 'dropbox' || type === 'mega')) {
      this.browseRemoteId.set(id);
    }
    this.closeEditRemoteModal();
  }

  saveAutoBackupSchedule() {
    this.backupService.saveAutoSettings({
      enabled: this.autoScheduleEnabled(),
      intervalMinutes: this.autoInterval(),
      preferredMethod: this.autoMethod(),
      targetRemoteId: this.autoRemoteId(),
      retentionMaxLogs: this.autoRetention(),
      includeChatHistory: true,
      includeAnalytics: true
    });
    this.scheduleNotice.set('Auto backup schedule updated.');
    setTimeout(() => this.scheduleNotice.set(null), 4000);
  }

  async loadCloudFiles() {
    const id = this.browseRemoteId();
    if (!id) return;
    this.isLoadingRemoteFiles.set(true);
    this.cloudFilesError.set(null);
    try {
      const files = await this.backupService.listRemoteFiles(id);
      this.remoteFiles.set(files);
      if (files.length === 0) {
        this.cloudFilesError.set('No backup files found in this folder yet.');
      }
    } catch (e: unknown) {
      this.cloudFilesError.set((e as Error)?.message || 'Unable to list remote backups.');
    } finally {
      this.isLoadingRemoteFiles.set(false);
    }
  }

  async downloadAndInspectRemoteFile(file: RemoteBackupFile) {
    const id = this.browseRemoteId();
    if (!id) return;
    this.downloadingFileId.set(file.id);
    this.cloudFilesError.set(null);
    this.restoreNotice.set(null);
    this.selectedRestoreFile.set(null);
    this.selectedCloudRestoreFile.set(file);
    try {
      const result = await this.backupService.inspectRemoteBackupFile(id, file, this.restorePassword());
      this.inspectionResult.set(result);
    } catch (e: unknown) {
      this.cloudFilesError.set((e as Error)?.message || 'Failed to download backup file.');
    } finally {
      this.downloadingFileId.set(null);
    }
  }

  async handleFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.selectedCloudRestoreFile.set(null);
      this.selectedRestoreFile.set(file);
      this.restoreNotice.set(null);
      const res = await this.backupService.inspectBackupFile(file);
      this.inspectionResult.set(res);
    }
  }

  async retryInspectionWithPassword() {
    const file = this.selectedRestoreFile();
    if (file) {
      const res = await this.backupService.inspectBackupFile(file, this.restorePassword());
      this.inspectionResult.set(res);
      return;
    }
    const cloudFile = this.selectedCloudRestoreFile();
    const id = this.browseRemoteId();
    if (cloudFile && id) {
      this.cloudFilesError.set(null);
      try {
        const res = await this.backupService.inspectRemoteBackupFile(id, cloudFile, this.restorePassword());
        this.inspectionResult.set(res);
      } catch (e: unknown) {
        this.cloudFilesError.set((e as Error)?.message || 'Unable to decrypt cloud backup file.');
      }
    }
  }

  async executeRestoreAction() {
    const res = this.inspectionResult();
    if (!res || !res.valid) return;

    this.isRestoring.set(true);
    this.restoreNotice.set(null);
    try {
      const restoredCount = await this.backupService.restoreVault(res, this.restoreMode());
      this.restoreNoticeIsError.set(false);
      this.restoreNotice.set(`Successfully restored ${restoredCount} document${restoredCount === 1 ? '' : 's'} into your vault.`);
    } catch (e: unknown) {
      this.restoreNoticeIsError.set(true);
      this.restoreNotice.set(`Restore failed: ${(e as Error)?.message || 'Unknown error'}`);
    } finally {
      this.isRestoring.set(false);
    }
  }
}
