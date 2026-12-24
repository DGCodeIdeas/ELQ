import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { BlockService } from '../../services/block.service';
import { ThemeService } from '../../services/theme.service';
import { AuthService } from '../../services/auth.service';
import { OrientationService, OrientationLockPreference } from '../../services/orientation.service';
import { FontService } from '../../services/font.service';
import { OfflineService } from '../../services/offline.service';
import { StorageProviderService } from '../../services/storage-provider.service';
import {
  SegmentedTabsComponent,
  SelectComponent,
  UiSegmentedTab,
  UiSelectOption
} from '../ui';

export type ToolsSheetModalId =
  | 'metrics'
  | 'models'
  | 'byok'
  | 'privacy'
  | 'auth'
  | 'export'
  | 'backup'
  | 'font'
  | 'offline'
  | 'history'
  | 'design-system'
  | 'shortcuts';

@Component({
  selector: 'app-tools-bottom-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule,
    SegmentedTabsComponent,
    SelectComponent
  ],
  host: {
    '(document:keydown.escape)': 'onEscape($event)'
  },
  styles: [`
    :host {
      display: contents;
    }

    .m3-sheet-backdrop {
      position: fixed;
      inset: 0;
      z-index: 125;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 0 12px;
      background-color: rgba(20, 19, 17, 0.56);
      -webkit-backdrop-filter: blur(4px);
      backdrop-filter: blur(4px);
      animation: m3SheetBackdropIn 160ms ease-out;
    }

    @media (max-width: 640px) {
      .m3-sheet-backdrop {
        padding: 0;
      }
    }

    .m3-sheet {
      position: relative;
      width: min(760px, 100%);
      max-width: 100%;
      max-height: min(84dvh, 760px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      border: none;
      outline: none;
      border-radius: var(--ds-radius-xl) var(--ds-radius-xl) 0 0;
      box-shadow: var(--ds-shadow-modal);
      animation: m3SheetSlideUp 220ms cubic-bezier(0.16, 1, 0.3, 1);
      will-change: transform;
    }

    @media (max-width: 640px) {
      .m3-sheet {
        width: 100%;
        max-height: 88dvh;
      }
    }

    :host-context(html.orientation-compact-header) .m3-sheet {
      max-height: calc(100dvh - 12px);
    }

    :host-context(html.orientation-exp-counter-rotate) .m3-sheet {
      width: min(760px, calc(100dvh - 16px));
      max-height: calc(100dvw - 16px);
    }

    .m3-sheet-drag-zone {
      background-color: var(--ds-bg-elevated);
      border: none;
      flex-shrink: 0;
      user-select: none;
      touch-action: pan-x;
    }

    .m3-sheet-handle-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px 0 4px;
      cursor: pointer;
    }

    .m3-sheet-handle {
      width: 40px;
      height: 4px;
      border-radius: 999px;
      background-color: var(--ds-text-muted);
      opacity: 0.38;
      transition: opacity 140ms ease, width 140ms ease;
    }

    .m3-sheet-handle-wrap:hover .m3-sheet-handle {
      opacity: 0.6;
      width: 48px;
    }

    .m3-sheet-header {
      padding: 6px 20px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border: none;
    }

    .m3-sheet-header-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .m3-sheet-header-icon {
      width: 38px;
      height: 38px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      border: none;
    }

    .m3-sheet-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      line-height: 1.25;
      color: var(--ds-text-primary);
    }

    .m3-sheet-subtitle {
      margin: 2px 0 0;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 48vw;
    }

    .m3-sheet-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: 16px 20px calc(20px + env(safe-area-inset-bottom, 0px));
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    @media (max-width: 640px) {
      .m3-sheet-header {
        padding: 4px 16px 12px;
      }
      .m3-sheet-body {
        padding: 14px 16px calc(18px + env(safe-area-inset-bottom, 0px));
        gap: 14px;
      }
    }

    .m3-sheet-controls-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    @media (max-width: 600px) {
      .m3-sheet-controls-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .m3-sheet-card {
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-subtle);
      border: none;
      display: flex;
      flex-direction: column;
      gap: 9px;
      min-width: 0;
    }

    .m3-sheet-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }

    .m3-sheet-card-sub {
      font-size: 0.6875rem;
      font-weight: 500;
      color: var(--ds-text-muted);
      line-height: 1.4;
    }

    .m3-sheet-section-label {
      margin: 0 0 8px;
      padding: 0 4px;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
    }

    .m3-sheet-actions-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    @media (max-width: 560px) {
      .m3-sheet-actions-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .m3-sheet-action-btn {
      width: 100%;
      min-height: 48px;
      padding: 9px 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, transform 120ms ease;
    }

    .m3-sheet-action-btn:hover {
      background-color: var(--ds-bg-hover);
    }

    .m3-sheet-action-btn:active {
      transform: scale(0.99);
    }

    .m3-sheet-action-btn--featured {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }

    .m3-sheet-action-btn--featured:hover {
      background-color: var(--ds-accent-soft);
      filter: brightness(0.97);
    }

    .m3-sheet-action-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .m3-sheet-action-icon {
      width: 32px;
      height: 32px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      border: none;
    }

    .m3-sheet-action-btn--featured .m3-sheet-action-icon {
      background-color: var(--ds-bg-surface);
      color: var(--ds-accent-text);
    }

    .m3-sheet-action-icon mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      line-height: 18px;
    }

    .m3-sheet-action-label {
      font-size: 0.84375rem;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .m3-sheet-action-meta {
      font-size: 0.6875rem;
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--ds-text-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .m3-sheet-action-btn--featured .m3-sheet-action-meta {
      color: var(--ds-accent-text);
    }

    @keyframes m3SheetSlideUp {
      from {
        transform: translateY(48px);
        opacity: 0.85;
      }
      to {
        transform: translateY(0);
        opacity: 1;
      }
    }

    @keyframes m3SheetBackdropIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
  `],
  template: `
    <div
      class="m3-sheet-backdrop"
      (click)="onBackdropClick($event)"
    >
      <div
        class="m3-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Tools and Settings"
        [style.transform]="dragOffsetY() > 0 ? 'translateY(' + dragOffsetY() + 'px)' : null"
        (click)="$event.stopPropagation()"
      >
        <div
          class="m3-sheet-drag-zone"
          (touchstart)="onTouchStart($event)"
          (touchmove)="onTouchMove($event)"
          (touchend)="onTouchEnd()"
        >
          <div
            class="m3-sheet-handle-wrap"
            (click)="close.emit()"
            title="Dismiss Tools & Settings"
            aria-label="Dismiss Tools and Settings"
          >
            <div class="m3-sheet-handle"></div>
          </div>

          <div class="m3-sheet-header">
            <div class="m3-sheet-header-left">
              <div class="m3-sheet-header-icon">
                <mat-icon fontSet="material-symbols-rounded">tune</mat-icon>
              </div>
              <div style="min-width: 0;">
                <h2 class="m3-sheet-title">Tools & Settings</h2>
                <p class="m3-sheet-subtitle">
                  {{ blockService.docTitle() || 'Untitled Book' }} · {{ blockService.isUnfiltered() ? 'Unfiltered' : 'Filtered' }}
                </p>
              </div>
            </div>

            <button
              mat-icon-button
              type="button"
              (click)="close.emit()"
              title="Close (Esc)"
              aria-label="Close Tools and Settings"
            >
              <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
            </button>
          </div>
        </div>

        <div class="m3-sheet-body custom-scrollbar">
          <!-- Mode & Orientation Quick Controls -->
          <div class="m3-sheet-controls-grid">
            <div class="m3-sheet-card">
              <div class="m3-sheet-card-head">
                <span>Processing Mode</span>
                <span class="m3-sheet-card-sub">Unbiased Engine</span>
              </div>

              <app-ui-segmented-tabs
                [tabs]="processingModeTabs"
                [activeId]="blockService.isUnfiltered() ? 'unfiltered' : 'filtered'"
                [fullWidth]="true"
                size="sm"
                ariaLabel="Processing mode"
                (activeIdChange)="setProcessingMode($event)"
              ></app-ui-segmented-tabs>

              @if (!blockService.isUnfiltered()) {
                <app-ui-select
                  size="sm"
                  [value]="blockService.censorshipConfig().redactionStyle"
                  (valueChange)="blockService.setCensorshipRedactionStyle($any($event))"
                  [options]="redactionStyleOptions"
                  ariaLabel="Redaction style"
                ></app-ui-select>
              } @else {
                <div class="m3-sheet-card-sub">
                  Direct, unmoderated processing with zero redactions.
                </div>
              }
            </div>

            <div class="m3-sheet-card">
              <div class="m3-sheet-card-head">
                <span>Orientation Lock</span>
                <span class="m3-sheet-card-sub">
                  {{ orientationService.isPortrait() ? 'Portrait' : 'Landscape' }}
                  {{ orientationService.userLockPreference() === 'auto' ? '(Auto)' : '(Locked)' }}
                </span>
              </div>

              <app-ui-segmented-tabs
                [tabs]="orientationModeTabs"
                [activeId]="orientationService.userLockPreference()"
                [fullWidth]="true"
                size="sm"
                ariaLabel="Orientation lock mode"
                (activeIdChange)="setOrientationLock($event)"
              ></app-ui-segmented-tabs>

              <div class="m3-sheet-card-sub">
                Syncs PWA manifest & layout shell across toolbars and drawers.
              </div>
            </div>
          </div>

          <!-- Workspace & Tool Launchers -->
          <div>
            <div class="m3-sheet-section-label">Workspace & Preferences</div>

            <div class="m3-sheet-actions-grid">
              <button
                type="button"
                (click)="triggerModal('design-system')"
                class="ds-focus-ring m3-sheet-action-btn m3-sheet-action-btn--featured"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">palette</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Material 3 Theme & Tokens</span>
                </span>
                <span class="m3-sheet-action-meta">⇧⌘Y</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('shortcuts')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">bolt</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Shortcuts & AI Prompts</span>
                </span>
                <span class="m3-sheet-action-meta">Unlimited</span>
              </button>

              <button
                type="button"
                (click)="themeService.toggleTheme()"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">
                      {{ themeService.isDark() ? 'light_mode' : 'dark_mode' }}
                    </mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">
                    {{ themeService.isDark() ? 'Switch to Light Mode' : 'Switch to Dark Mode' }}
                  </span>
                </span>
                <span class="m3-sheet-action-meta">{{ themeService.isDark() ? 'Dark' : 'Light' }}</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('models')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">smart_toy</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Language Models</span>
                </span>
                <span class="m3-sheet-action-meta">Model Hub</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('byok')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">key</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">BYOK & AES-256 Vault</span>
                </span>
                <span class="m3-sheet-action-meta">Encrypted</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('privacy')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">shield</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Privacy & Audit Logs</span>
                </span>
                <span class="m3-sheet-action-meta">0-Log</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('metrics')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">analytics</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Writing Goals & Readability</span>
                </span>
                <span class="m3-sheet-action-meta">{{ blockService.wordCount() | number }}w</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('history')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">history</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Version History</span>
                </span>
                <span class="m3-sheet-action-meta">Snapshots</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('backup')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">cloud_upload</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Backup Hub & Remotes</span>
                </span>
                <span class="m3-sheet-action-meta">Sync</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('font')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">text_fields</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Typography & Font Studio</span>
                </span>
                <span class="m3-sheet-action-meta">{{ fontService.activeBodyFont().name }}</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('offline')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">offline_bolt</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Offline Mode & PWA</span>
                </span>
                <span class="m3-sheet-action-meta">{{ offlineService.isOffline() ? 'Offline' : 'Online' }}</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('export')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">download</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">Export Manuscript</span>
                </span>
                <span class="m3-sheet-action-meta">⌘E</span>
              </button>

              <button
                type="button"
                (click)="triggerModal('auth')"
                class="ds-focus-ring m3-sheet-action-btn"
              >
                <span class="m3-sheet-action-left">
                  <span class="m3-sheet-action-icon">
                    <mat-icon fontSet="material-symbols-rounded">manage_accounts</mat-icon>
                  </span>
                  <span class="m3-sheet-action-label">{{ authService.currentUser().name }} · Vault & Account</span>
                </span>
                <span class="m3-sheet-action-meta">
                  @if (storageProvider.isLocalOnly()) {
                    Local
                  } @else if (storageProvider.isBackupRemoteProvider()) {
                    Remote
                  } @else if (authService.isCloudAuthenticated()) {
                    Synced
                  } @else {
                    Sign in
                  }
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class ToolsBottomSheetComponent {
  blockService = inject(BlockService);
  themeService = inject(ThemeService);
  authService = inject(AuthService);
  orientationService = inject(OrientationService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  storageProvider = inject(StorageProviderService);

  @Output() close = new EventEmitter<void>();
  @Output() openModal = new EventEmitter<ToolsSheetModalId>();
  @Output() orientationChanged = new EventEmitter<OrientationLockPreference>();

  dragOffsetY = signal(0);
  private touchStartY: number | null = null;

  readonly processingModeTabs: UiSegmentedTab[] = [
    { id: 'filtered', label: 'Filtered' },
    { id: 'unfiltered', label: 'Unfiltered' }
  ];

  readonly redactionStyleOptions: UiSelectOption[] = [
    { value: 'spoiler', label: 'Spoiler (Hover/tap reveal)' },
    { value: 'blackbar', label: 'Black Bar (Masked)' },
    { value: 'blur', label: 'Gaussian Blur' },
    { value: 'asterisks', label: 'Asterisks (***)' },
    { value: 'redact_pill', label: '[REDACTED] Pill' }
  ];

  readonly orientationModeTabs: UiSegmentedTab[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'portrait', label: 'Portrait' },
    { id: 'landscape', label: 'Landscape' }
  ];

  setProcessingMode(mode: string) {
    if (mode === 'filtered' || mode === 'unfiltered') {
      this.blockService.setProcessingMode(mode);
    }
  }

  setOrientationLock(pref: string) {
    if (pref === 'auto' || pref === 'portrait' || pref === 'landscape') {
      this.orientationService.setOrientationLock(pref);
      this.orientationChanged.emit(pref);
    }
  }

  triggerModal(modalId: ToolsSheetModalId) {
    this.openModal.emit(modalId);
  }

  onBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      this.close.emit();
    }
  }

  onEscape(event: Event) {
    event.stopPropagation();
    this.close.emit();
  }

  onTouchStart(event: TouchEvent) {
    if (event.touches.length === 1) {
      this.touchStartY = event.touches[0].clientY;
    }
  }

  onTouchMove(event: TouchEvent) {
    if (this.touchStartY === null || event.touches.length !== 1) return;
    const delta = event.touches[0].clientY - this.touchStartY;
    if (delta > 0) {
      this.dragOffsetY.set(Math.min(delta, 240));
    }
  }

  onTouchEnd() {
    if (this.dragOffsetY() > 68) {
      this.dragOffsetY.set(0);
      this.touchStartY = null;
      this.close.emit();
      return;
    }
    this.dragOffsetY.set(0);
    this.touchStartY = null;
  }
}
