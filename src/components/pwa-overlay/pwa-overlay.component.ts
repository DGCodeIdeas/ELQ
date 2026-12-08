import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { OfflineService } from '../../services/offline.service';
import { ButtonComponent } from '../ui';

@Component({
  selector: 'app-pwa-overlay',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, ButtonComponent],
  styles: [`
    .pwa-update-banner {
      position: fixed;
      top: 64px;
      right: 12px;
      left: 12px;
      z-index: 95;
      background-color: var(--ds-bg-surface);
      border-radius: var(--ds-radius-xl);
      box-shadow: var(--ds-shadow-modal);
      padding: 12px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    @media (min-width: 640px) {
      .pwa-update-banner {
        left: auto;
        width: 22rem;
      }
    }
    .pwa-banner-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .pwa-banner-icon {
      width: 34px;
      height: 34px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .pwa-banner-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .pwa-mobile-install {
      position: fixed;
      bottom: 72px;
      left: 12px;
      right: 12px;
      z-index: 90;
    }
    @media (min-width: 768px) {
      .pwa-mobile-install {
        display: none;
      }
    }
    .pwa-mobile-card {
      background-color: var(--ds-bg-surface);
      border-radius: var(--ds-radius-xl);
      box-shadow: var(--ds-shadow-modal);
      padding: 10px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .pwa-app-icon {
      width: 36px;
      height: 36px;
      border-radius: var(--ds-radius-md);
      flex-shrink: 0;
    }
    .pwa-title {
      font-size: 0.78125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pwa-sub {
      font-size: 0.6875rem;
      color: var(--ds-text-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pwa-steps-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pwa-step-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      font-size: 0.78125rem;
      line-height: 1.5;
      color: var(--ds-text-primary);
    }
    .pwa-step-num {
      width: 22px;
      height: 22px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-size: 0.71875rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .pwa-inline-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 1px 5px;
      margin: 0 3px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      vertical-align: middle;
    }
    .pwa-inline-chip mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
      line-height: 14px;
    }
    .pwa-code {
      padding: 1px 5px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
    }
  `],
  template: `
    <!-- Service Worker Update Ready Banner -->
    @if (offlineService.showUpdateBanner()) {
      <div class="pwa-update-banner" role="status" aria-live="polite">
        <div class="pwa-banner-left">
          <div class="pwa-banner-icon">
            <mat-icon fontSet="material-symbols-rounded">sync</mat-icon>
          </div>
          <div style="min-width: 0;">
            <div class="pwa-title">Update ready</div>
            <div class="pwa-sub">Reload to launch latest Eloqui build</div>
          </div>
        </div>
        <div class="pwa-banner-actions">
          <app-ui-button variant="primary" size="xs" (click)="offlineService.applyAppUpdate()">
            Reload
          </app-ui-button>
          <button
            type="button"
            (click)="offlineService.dismissUpdateBanner()"
            aria-label="Dismiss update notification"
            class="m3-icon-btn"
            style="width: 34px; height: 34px;"
          >
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
          </button>
        </div>
      </div>
    }

    <!-- Dismissible Mobile Install Prompt -->
    @if (offlineService.showMobileInstallBanner()) {
      <div class="pwa-mobile-install pwa-safe-bottom" role="region" aria-label="Install Eloqui app">
        <div class="pwa-mobile-card">
          <div class="pwa-banner-left">
            <img src="/pwa-192x192.png" alt="Eloqui app icon" width="36" height="36" class="pwa-app-icon" />
            <div style="min-width: 0;">
              <div class="pwa-title">Install Eloqui</div>
              <div class="pwa-sub">
                @if (offlineService.isOperaMini()) {
                  Opera Mini data-smart workspace
                } @else if (offlineService.isOperaMobile()) {
                  Opera Mobile standalone app
                } @else if (offlineService.isFirefoxAndroid()) {
                  Firefox Android standalone app
                } @else {
                  Offline drafting &amp; file handling
                }
              </div>
            </div>
          </div>

          <div class="pwa-banner-actions">
            <app-ui-button variant="ghost" size="sm" (click)="offlineService.dismissMobileInstallBanner()">
              Later
            </app-ui-button>
            <app-ui-button variant="primary" size="sm" (click)="offlineService.installOrGuide()">
              Install
            </app-ui-button>
          </div>
        </div>
      </div>
    }

    <!-- Opera / Firefox / iOS Safari Install Guide Modal -->
    @if (offlineService.showInstallGuide()) {
      <div class="m3-scrim" (click)="offlineService.closeInstallGuide()">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwaInstallGuideTitle"
          class="m3-dialog m3-dialog--sm"
          (click)="$event.stopPropagation()"
        >
          <div class="m3-dialog-header">
            <div class="m3-dialog-header-main">
              <img src="/pwa-192x192.png" alt="Eloqui icon" width="36" height="36" class="pwa-app-icon" />
              <div style="min-width: 0;">
                <h2 id="pwaInstallGuideTitle" class="m3-dialog-title">
                  @if (offlineService.isOperaMini()) {
                    Install Eloqui on Opera Mini
                  } @else if (offlineService.isOperaMobile()) {
                    Install Eloqui on Opera Mobile
                  } @else if (offlineService.isOperaGX()) {
                    Install Eloqui on Opera GX
                  } @else if (offlineService.isOperaDesktop()) {
                    Install Eloqui on Opera Desktop
                  } @else if (offlineService.isFirefoxAndroid()) {
                    Install Eloqui on Firefox Android
                  } @else if (offlineService.isFirefoxDesktop()) {
                    Install Eloqui on Firefox Desktop
                  } @else if (offlineService.isIOS()) {
                    Install Eloqui on iPhone / iPad
                  } @else {
                    Install Eloqui App
                  }
                </h2>
                <p class="m3-dialog-subtitle">Standalone workspace for offline writing</p>
              </div>
            </div>
            <button
              type="button"
              (click)="offlineService.closeInstallGuide()"
              aria-label="Close install guide"
              class="m3-icon-btn"
            >
              <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
            </button>
          </div>

          <div class="m3-dialog-body custom-scrollbar">
            @if (offlineService.isOperaMini()) {
              <p class="m3-body-text">
                Opera Mini supports Home Screen pinning and automatic Low-Data Mode across Extreme, High, and Automatic Data Savings tiers:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>Tap the <strong>Opera O menu</strong> in the navigation bar and select <strong>Add to Home screen</strong> (or <strong>Add to Speed Dial</strong>).</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div><strong>Data Saving High / Off:</strong> Installs as a standalone app with offline Service Worker caching, IndexedDB vault, and live formatting.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div><strong>Extreme Mode:</strong> Switches automatically to Eloqui's lightweight textarea composer with direct <code class="pwa-code">.md</code> / <code class="pwa-code">.txt</code> local download.</div>
                </li>
              </ol>
            } @else if (offlineService.isOperaMobile()) {
              <p class="m3-body-text">
                Install Eloqui on Opera for Android or Opera Touch for standalone offline drafting and Low-Data support:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>Tap the <strong>Opera menu</strong> (<strong>O</strong> or three dots) and choose <strong>Home screen</strong> or <strong>Install app</strong>.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div>Tap <strong>Add</strong> to create a standalone app shortcut.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div>If Opera's Data Savings blocked the native install popup, toggle <strong>Data Savings Off</strong> briefly while adding to Home screen, then turn it back on anytime.</div>
                </li>
              </ol>
            } @else if (offlineService.isOperaDesktop()) {
              <p class="m3-body-text">
                Opera Desktop and Opera GX support standalone app windows, sidebar pinning, and full offline file handling:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>Click the <strong>Install Eloqui</strong> icon in the right end of the address bar, or open <strong>Opera Menu (O) &gt; Page &gt; Install Eloqui</strong>.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div><strong>Sidebar Web Panel:</strong> Pin Eloqui in the Opera Sidebar for side-by-side research and drafting across tabs.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div>If Opera's built-in Ad Blocker or VPN interferes with cloud OAuth popups, whitelist this origin or use the Redirect Sign-In fallback.</div>
                </li>
              </ol>
            } @else if (offlineService.isFirefoxAndroid()) {
              <p class="m3-body-text">
                Firefox for Android supports standalone Home Screen installation directly from the browser menu with full offline service worker caching:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>
                    Tap the <strong>three-dot menu</strong>
                    <span class="pwa-inline-chip" aria-hidden="true">
                      <mat-icon fontSet="material-symbols-rounded">more_vert</mat-icon>
                    </span>
                    in Firefox's address bar.
                  </div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div>Select <strong>Install</strong> (or <strong>Add to Home screen</strong>).</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div>Tap <strong>Add</strong> to launch Eloqui as an offline standalone Android app.</div>
                </li>
              </ol>
            } @else if (offlineService.isFirefoxDesktop()) {
              <p class="m3-body-text">
                Firefox Desktop handles offline caching automatically and lets you launch Eloqui as a dedicated app window or pinned workspace:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div><strong>Firefox 138+ Web Apps (Windows):</strong> Click the <strong>Add tab to taskbar</strong> icon in the address bar or right-click this tab to launch Eloqui in its own minimal app window.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div><strong>macOS / Linux / All Desktop Versions:</strong> Right-click the browser tab and choose <strong>Pin Tab</strong>, or drag the site padlock icon onto your Bookmarks Toolbar for one-click offline launch.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div>Drag &amp; drop <code class="pwa-code">.md</code>, <code class="pwa-code">.txt</code>, or <code class="pwa-code">.epub</code> files directly onto the editor canvas anytime.</div>
                </li>
              </ol>
            } @else if (offlineService.isIOS()) {
              <p class="m3-body-text">
                Add Eloqui to your iPhone or iPad Home Screen for full-screen standalone launch, offline vault access, and share sheet support:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>
                    <strong>Tap the Share button</strong> in your browser toolbar
                    <span class="pwa-inline-chip" aria-hidden="true">
                      <mat-icon fontSet="material-symbols-rounded">ios_share</mat-icon>
                    </span>
                  </div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div>Scroll down and select <strong>Add to Home Screen</strong>.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">3</span>
                  <div>Tap <strong>Add</strong> in the top right to launch Eloqui standalone.</div>
                </li>
              </ol>
            } @else {
              <p class="m3-body-text">
                Install Eloqui as a desktop or Android application for direct <code class="pwa-code">.md</code> / <code class="pwa-code">.txt</code> / <code class="pwa-code">.epub</code> file handling and quick shortcuts:
              </p>
              <ol class="pwa-steps-list">
                <li class="pwa-step-item">
                  <span class="pwa-step-num">1</span>
                  <div>Open your browser menu or look for the <strong>Install Eloqui</strong> icon in the address bar.</div>
                </li>
                <li class="pwa-step-item">
                  <span class="pwa-step-num">2</span>
                  <div>Choose <strong>Install app</strong> (Chrome/Edge) or <strong>Add to Home Screen</strong> (Android).</div>
                </li>
              </ol>
            }
          </div>

          <div class="m3-dialog-actions">
            <app-ui-button variant="primary" size="md" (click)="offlineService.closeInstallGuide()">
              Got it
            </app-ui-button>
          </div>
        </div>
      </div>
    }
  `
})
export class PwaOverlayComponent {
  offlineService = inject(OfflineService);
}
