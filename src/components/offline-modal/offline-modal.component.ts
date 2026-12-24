import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { OfflineService } from '../../services/offline.service';
import { FontService } from '../../services/font.service';
import { BlockService } from '../../services/block.service';
import { OrientationService } from '../../services/orientation.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent
} from '../ui';

@Component({
  selector: 'app-offline-modal',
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
    AlertCalloutComponent
  ],
  styles: [`
    .off-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .off-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .off-row-main {
      min-width: 0;
      flex: 1 1 200px;
    }
    .off-title {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .off-sub {
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
      margin-top: 2px;
      line-height: 1.45;
    }
    .off-tri-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      border: none;
      flex-shrink: 0;
    }
    .off-tri-btn {
      min-height: 32px;
      padding: 0 10px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background-color: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .off-tri-btn:hover {
      color: var(--ds-text-primary);
    }
    .off-tri-btn--active {
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      box-shadow: var(--ds-shadow-xs);
    }
    .off-divider-row {
      padding-top: 8px;
      margin-top: 8px;
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
    }
    .off-tag {
      padding: 2px 7px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .off-tag--success { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .off-tag--neutral { background-color: var(--ds-bg-subtle); color: var(--ds-text-muted); }

    .off-stats-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      text-align: center;
    }
    .off-stat-val {
      font-size: 1rem;
      font-weight: 700;
      color: var(--ds-accent-text);
    }
    .off-stat-label {
      font-size: 0.625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      margin-top: 2px;
    }
    .off-checklist {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 8px;
    }
    .off-check-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.75rem;
      color: var(--ds-text-secondary);
    }
    .off-check-item mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      line-height: 16px;
      color: var(--ds-success-text);
      flex-shrink: 0;
    }
    .off-cache-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 8px;
      border: none;
    }
    .off-cache-row {
      padding: 8px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
    }
    .off-cache-name {
      color: var(--ds-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .off-cache-size {
      color: var(--ds-text-muted);
      flex-shrink: 0;
    }
    .off-exp-panel {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .off-exp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .off-exp-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .off-exp-item-text {
      min-width: 0;
      flex: 1 1 auto;
    }
    @media (max-width: 720px) {
      .off-stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 640px) {
      .off-stats-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .off-tri-group {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .off-tri-btn {
        min-height: 44px;
        padding: 0 8px;
        font-size: 0.78125rem;
      }
      .off-cache-head {
        flex-wrap: wrap;
        align-items: flex-start;
      }
      .off-exp-item {
        align-items: flex-start;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="lg" bodyPadding="md" ariaLabel="Offline Mode and PWA Studio" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Progressive Web App"
        title="Offline Mode & PWA Studio"
        subtitle="App shell cache, install status, and offline AES-256 vault"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">offline_bolt</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="off-stack">
        <!-- Network Status Banner -->
        <app-ui-alert-callout
          [tone]="offlineService.isOffline() ? 'warning' : 'success'"
          [hasCustomIcon]="true"
          [title]="offlineService.statusLabel()"
          [description]="offlineService.isOffline() ? 'Local writing saved to IndexedDB with AES-256 encryption' : 'Network connected. Cloud sync & app updates ready'"
        >
          <mat-icon callout-icon fontSet="material-symbols-rounded">
            {{ offlineService.isOffline() ? 'wifi_off' : 'wifi' }}
          </mat-icon>
          <div callout-actions>
            <app-ui-button
              variant="secondary"
              size="xs"
              (click)="offlineService.toggleSimulatedOffline()"
            >
              {{ offlineService.isSimulatingOffline() ? 'Disable Airplane Mode' : 'Simulate Offline' }}
            </app-ui-button>
          </div>
        </app-ui-alert-callout>

        <!-- Private Browsing Fallback Warning -->
        @if (offlineService.isPrivateStorageFallback()) {
          <app-ui-alert-callout
            tone="warning"
            [compact]="true"
            title="Session Memory Mode (Restricted Storage)"
            description="Your browser restricted persistent IndexedDB storage (such as Private Browsing or Opera Mini Extreme proxy). Manuscripts stay editable in session memory—export or download before closing this window."
          ></app-ui-alert-callout>
        }

        <!-- Opera & Low-Data Mode Controls -->
        <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
          <div class="off-row">
            <div class="off-row-main">
              <div class="off-title">Opera Data Saving &amp; Low-Data Mode</div>
              <div class="off-sub">
                @if (offlineService.isOperaMini()) {
                  Opera Mini detected · Tier: {{ offlineService.operaDataSavingTier() | titlecase }}
                } @else if (offlineService.isOperaMobile()) {
                  Opera Mobile detected · {{ offlineService.isLowDataModeActive() ? 'Low-Data active' : 'Standard mode' }}
                } @else if (offlineService.isOperaDesktop()) {
                  {{ offlineService.isOperaGX() ? 'Opera GX' : 'Opera Desktop' }} detected · {{ offlineService.isLowDataModeActive() ? 'Low-Data active' : 'Full fidelity' }}
                } @else {
                  {{ offlineService.isNetworkSaveData() ? 'Browser Save-Data signal active' : 'Network normal' }} · {{ offlineService.isLowDataModeActive() ? 'Low-Data active' : 'Full fonts & auto-sync' }}
                }
              </div>
            </div>

            <div class="off-tri-group" role="group" aria-label="Low-Data Mode preference">
              <button
                type="button"
                (click)="offlineService.setLowDataPreference('auto')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="offlineService.lowDataPreference() === 'auto'"
              >
                Auto
              </button>
              <button
                type="button"
                (click)="offlineService.setLowDataPreference('on')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="offlineService.lowDataPreference() === 'on'"
              >
                Low Data
              </button>
              <button
                type="button"
                (click)="offlineService.setLowDataPreference('off')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="offlineService.lowDataPreference() === 'off'"
              >
                Full
              </button>
            </div>
          </div>

          <div class="off-divider-row">
            <span>Low-Data skips remote webfont downloads, blurs, and background cloud sync.</span>
            <app-ui-button
              variant="secondary"
              size="xs"
              (click)="offlineService.setExtremeFallbackPreview(!offlineService.extremeFallbackPreview())"
            >
              {{ offlineService.extremeFallbackPreview() ? 'Exit Extreme Composer' : 'Use Extreme Composer' }}
            </app-ui-button>
          </div>

          <div class="off-divider-row" style="padding-top: 10px; margin-top: 10px;">
            <div>
              <strong style="color: var(--ds-text-primary);">Opera Mini OBML Server Engine</strong>
              <div style="font-size: 0.6875rem; color: var(--ds-text-muted);">
                Server-rendered HTML with standard form fallbacks for Opera Mini Extreme transcoding.
              </div>
            </div>
            <app-ui-button
              variant="outline"
              size="xs"
              (click)="offlineService.openObmlServerView()"
            >
              <mat-icon fontSet="material-symbols-rounded">open_in_new</mat-icon>
              <span>Launch OBML View</span>
            </app-ui-button>
          </div>
        </app-ui-container>

        <!-- Screen Orientation & Viewport Card -->
        <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
          <div class="off-row">
            <div class="off-row-main">
              <div class="off-title">
                <mat-icon fontSet="material-symbols-rounded" style="font-size: 18px; width: 18px; height: 18px; line-height: 18px; vertical-align: text-bottom;">
                  {{ orientationService.isPortrait() ? 'stay_current_portrait' : 'stay_current_landscape' }}
                </mat-icon>
                <span>Orientation: {{ orientationService.isPortrait() ? 'Portrait Mode' : 'Landscape Mode' }}</span>
              </div>
              <div class="off-sub">
                Viewport: {{ orientationService.viewportWidth() }} × {{ orientationService.viewportHeight() }} px ·
                Physical: {{ orientationService.deviceOrientation() | titlecase }} ·
                PWA Manifest: <span class="eloqui-mono">{{ orientationService.manifestOrientation() }}</span>
              </div>
            </div>

            <div class="off-tri-group" role="group" aria-label="Screen orientation lock preference">
              <button
                type="button"
                (click)="orientationService.setOrientationLock('auto')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="orientationService.userLockPreference() === 'auto'"
                title="Follow device tilt automatically"
              >
                Auto
              </button>
              <button
                type="button"
                (click)="orientationService.setOrientationLock('portrait')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="orientationService.userLockPreference() === 'portrait'"
                title="Lock layout strictly to Portrait"
              >
                Portrait
              </button>
              <button
                type="button"
                (click)="orientationService.setOrientationLock('landscape')"
                class="ds-focus-ring off-tri-btn"
                [class.off-tri-btn--active]="orientationService.userLockPreference() === 'landscape'"
                title="Lock layout strictly to Landscape"
              >
                Landscape
              </button>
            </div>
          </div>

          <div class="off-divider-row">
            <span>{{ orientationService.nativeLockMessage() }}</span>
          </div>

          <div class="off-exp-panel">
            <div class="off-exp-head">
              <div>
                <div class="off-title" style="font-size: 0.75rem;">
                  Experimental Browser Orientation Fallbacks
                </div>
                <div class="off-sub" style="margin-top: 1px;">
                  Off by default · Use only if your browser ignores PWA manifest &amp; native orientation lock
                </div>
              </div>
              @if (
                orientationService.experimentalFlags().fullscreenBeforeLock ||
                orientationService.experimentalFlags().counterRotateViewport ||
                orientationService.experimentalFlags().uprightAspectFrame
              ) {
                <app-ui-button variant="ghost" size="xs" (click)="orientationService.resetExperimentalFlags()">
                  Reset Off
                </app-ui-button>
              }
            </div>

            <div class="off-exp-item">
              <div class="off-exp-item-text">
                <div style="font-size: 0.75rem; font-weight: 600; color: var(--ds-text-primary);">
                  Attempt Fullscreen for OS Lock
                </div>
                <div style="font-size: 0.6875rem; color: var(--ds-text-muted);">
                  Requests fullscreen before invoking ScreenOrientation.lock() on Portrait/Landscape selection.
                </div>
              </div>
              <mat-slide-toggle
                [checked]="orientationService.experimentalFlags().fullscreenBeforeLock"
                (change)="orientationService.setExperimentalFlag('fullscreenBeforeLock', $event.checked)"
                aria-label="Attempt fullscreen before OS orientation lock"
              ></mat-slide-toggle>
            </div>

            <div class="off-exp-item">
              <div class="off-exp-item-text">
                <div style="font-size: 0.75rem; font-weight: 600; color: var(--ds-text-primary);">
                  90° Viewport Counter-Rotation
                </div>
                <div style="font-size: 0.6875rem; color: var(--ds-text-muted);">
                  Rotates the workspace 90° and swaps width/height when physical screen orientation opposes the lock.
                </div>
              </div>
              <mat-slide-toggle
                [checked]="orientationService.experimentalFlags().counterRotateViewport"
                (change)="orientationService.setExperimentalFlag('counterRotateViewport', $event.checked)"
                aria-label="Enable 90 degree viewport counter-rotation"
              ></mat-slide-toggle>
            </div>

            <div class="off-exp-item">
              <div class="off-exp-item-text">
                <div style="font-size: 0.75rem; font-weight: 600; color: var(--ds-text-primary);">
                  Upright Aspect Framing
                </div>
                <div style="font-size: 0.6875rem; color: var(--ds-text-muted);">
                  Keeps text upright while framing the workspace to locked Portrait or Landscape proportions.
                </div>
              </div>
              <mat-slide-toggle
                [checked]="orientationService.experimentalFlags().uprightAspectFrame"
                (change)="orientationService.setExperimentalFlag('uprightAspectFrame', $event.checked)"
                aria-label="Enable upright aspect framing"
              ></mat-slide-toggle>
            </div>
          </div>
        </app-ui-container>

        <!-- PWA App Install & Runtime Mode Card -->
        <app-ui-container surface="accent" padding="sm" radius="lg" border="accent">
          <div class="off-row">
            <div class="off-row-main">
              <div class="off-title" style="color: var(--ds-accent-text);">
                {{ offlineService.isAppInstalled() ? 'Running Standalone PWA' : 'Install Eloqui App' }}
              </div>
              <div class="off-sub">
                @if (offlineService.isAppInstalled()) {
                  Installed on device with app shortcuts, file handling, and standalone frame.
                } @else if (offlineService.canInstallPwa() && !offlineService.isFirefox() && !offlineService.isOperaMini()) {
                  Install for offline desktop/mobile window, shortcuts, and direct file opening.
                } @else if (offlineService.isOperaMini()) {
                  Open Opera O menu &gt; Add to Home screen / Speed Dial for lightweight data-saving access.
                } @else if (offlineService.isOperaMobile()) {
                  Open Opera menu &gt; Home screen / Install app (switch Data Savings Off during install if needed).
                } @else if (offlineService.isOperaDesktop()) {
                  Click the address bar Install icon, or Opera Menu &gt; Page &gt; Install Eloqui (or pin in Sidebar).
                } @else if (offlineService.isFirefoxAndroid()) {
                  Open Firefox menu &gt; Install / Add to Home screen for offline Android launch.
                } @else if (offlineService.isFirefoxDesktop()) {
                  Use Firefox 138+ Add tab to taskbar, or Pin Tab for dedicated offline access.
                } @else if (offlineService.isIOS()) {
                  Use Share &gt; Add to Home Screen for full-screen standalone mode.
                } @else {
                  Install via browser address bar or view step-by-step installation guide.
                }
              </div>
            </div>

            @if (!offlineService.isAppInstalled()) {
              <app-ui-button variant="primary" size="sm" (click)="offlineService.installOrGuide()">
                {{ offlineService.canInstallPwa() && !offlineService.isFirefox() && !offlineService.isOperaMini() ? 'Install App' : 'Install Guide' }}
              </app-ui-button>
            } @else {
              <span class="off-tag off-tag--success">Standalone</span>
            }
          </div>
        </app-ui-container>

        <!-- Persistent Storage Protection Row -->
        @if (offlineService.storagePersistenceSupported() && !offlineService.isPrivateStorageFallback()) {
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="off-row">
              <div class="off-row-main">
                <div class="off-title">
                  <span>IndexedDB Storage Protection</span>
                  @if (offlineService.isStoragePersistent() === true) {
                    <span class="off-tag off-tag--success">Protected</span>
                  } @else {
                    <span class="off-tag off-tag--neutral">Standard</span>
                  }
                </div>
                <div class="off-sub">
                  {{ offlineService.isStoragePersistent() === true
                    ? 'Browser granted persistent storage so local manuscripts are shielded from automatic cleanup.'
                    : 'Request persistent browser storage so drafts stay protected during low device space.' }}
                </div>
              </div>

              @if (offlineService.isStoragePersistent() !== true) {
                <app-ui-button variant="secondary" size="xs" (click)="offlineService.requestStoragePersistence()">
                  Protect Storage
                </app-ui-button>
              }
            </div>
          </app-ui-container>
        }

        <!-- Service Worker Update Row -->
        @if (offlineService.updateAvailable()) {
          <app-ui-alert-callout
            tone="info"
            [compact]="true"
            title="New App Version Ready"
            description="Reload to activate the updated offline service worker"
          >
            <div callout-actions>
              <app-ui-button variant="primary" size="xs" (click)="offlineService.applyAppUpdate()">
                Reload Update
              </app-ui-button>
            </div>
          </app-ui-alert-callout>
        }

        <!-- Storage Diagnostics Grid -->
        <div class="off-stats-grid">
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="off-stat-val eloqui-tabular">{{ blockService.documents().length }}</div>
            <div class="off-stat-label">Documents</div>
          </app-ui-container>
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="off-stat-val eloqui-tabular">{{ fontService.offlineFontsList().length }}</div>
            <div class="off-stat-label">Offline Fonts</div>
          </app-ui-container>
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <div class="off-stat-val eloqui-mono">{{ (fontService.totalOfflineStorageBytes() / 1024) | number:'1.0-0' }} KB</div>
            <div class="off-stat-label">Font DB</div>
          </app-ui-container>
        </div>

        <!-- Capabilities Checklist -->
        <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
          <div class="m3-section-label" style="margin-bottom: 4px;">PWA &amp; Offline Capabilities</div>
          <div class="off-checklist">
            <div class="off-check-item">
              <mat-icon fontSet="material-symbols-rounded">check_circle</mat-icon>
              <span>Complete offline manuscript drafting, reordering, and AES-256 autosave</span>
            </div>
            <div class="off-check-item">
              <mat-icon fontSet="material-symbols-rounded">check_circle</mat-icon>
              <span>Drag-and-drop &amp; file opening for .md, .markdown, .txt, and .epub files</span>
            </div>
            <div class="off-check-item">
              <mat-icon fontSet="material-symbols-rounded">check_circle</mat-icon>
              <span>App shortcuts (New Draft, Import, Vault) &amp; mobile Share Target</span>
            </div>
            <div class="off-check-item">
              <mat-icon fontSet="material-symbols-rounded">check_circle</mat-icon>
              <span>Local export to PDF, Markdown, JSON Vault, and HTML</span>
            </div>
          </div>
        </app-ui-container>

        <!-- Service Worker Cache Details -->
        <div>
          <div class="off-cache-head">
            <span class="m3-section-label" style="margin: 0;">Service Worker Cache Storage</span>
            <div style="display: flex; align-items: center; gap: 6px;">
              <app-ui-button variant="ghost" size="xs" (click)="offlineService.checkForUpdates()">
                {{ offlineService.isCheckingForUpdate() ? 'Checking...' : 'Check Updates' }}
              </app-ui-button>
              <app-ui-button variant="danger" size="xs" (click)="offlineService.purgeAllCaches()">
                Purge Caches
              </app-ui-button>
            </div>
          </div>

          <div class="off-stack" style="gap: 6px; margin-top: 8px;">
            @for (entry of offlineService.cachedEntries(); track entry.name) {
              <div class="off-cache-row">
                <span class="off-cache-name eloqui-mono">{{ entry.name }}</span>
                <span class="off-cache-size eloqui-tabular">{{ entry.itemCount }} items (~{{ entry.estimatedSizeKb }} KB)</span>
              </div>
            }
            @if (offlineService.cachedEntries().length === 0) {
              <p class="m3-body-text" style="text-align: center; font-size: 0.75rem; padding: 8px 0;">
                {{ offlineService.isServiceWorkerActive() ? 'Service worker active — caches populate on navigation' : 'Registering service worker...' }}
              </p>
            }
          </div>
        </div>
      </div>

      <app-ui-modal-footer align="end" tone="elevated">
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class OfflineModalComponent {
  offlineService = inject(OfflineService);
  fontService = inject(FontService);
  blockService = inject(BlockService);
  orientationService = inject(OrientationService);

  @Output() close = new EventEmitter<void>();
}
