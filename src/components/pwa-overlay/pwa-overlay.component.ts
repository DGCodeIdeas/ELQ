import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { OfflineService } from '../../services/offline.service';

@Component({
  selector: 'app-pwa-overlay',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <!-- Service Worker Update Ready Banner -->
    @if (offlineService.showUpdateBanner()) {
      <div
        role="status"
        aria-live="polite"
        class="fixed top-14 md:top-16 right-3 left-3 sm:left-auto sm:w-88 z-50 bg-surface border border-accent-border rounded-ds-xl shadow-ds-modal p-3 flex items-center justify-between gap-3 animate-fade-in-up"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-ds-md bg-accent-soft text-accent-text flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
          </div>
          <div class="min-w-0">
            <div class="text-xs font-bold text-ink truncate">Update ready</div>
            <div class="text-[11px] text-ink-secondary truncate">Reload to launch latest Eloqui build</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            (click)="offlineService.applyAppUpdate()"
            class="ds-focus-ring min-h-[36px] px-3 rounded-ds-md bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            Reload
          </button>
          <button
            type="button"
            (click)="offlineService.dismissUpdateBanner()"
            aria-label="Dismiss update notification"
            class="ds-focus-ring min-h-[36px] min-w-[36px] flex items-center justify-center rounded-ds-md text-ink-muted hover:text-ink hover:bg-subtle cursor-pointer transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
    }

    <!-- Dismissible Mobile Install Prompt (shown after dwell in browser mode only) -->
    @if (offlineService.showMobileInstallBanner()) {
      <div
        role="region"
        aria-label="Install Eloqui app"
        class="md:hidden fixed bottom-[72px] inset-x-3 pwa-safe-bottom z-40 animate-fade-in-up"
      >
        <div class="bg-surface/95 backdrop-blur-md border border-hairline-strong rounded-ds-xl shadow-ds-modal p-2.5 px-3 flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Eloqui app icon"
              width="36"
              height="36"
              class="w-9 h-9 rounded-ds-md shrink-0 border border-hairline"
            />
            <div class="min-w-0">
              <div class="text-xs font-bold text-ink truncate">Install Eloqui</div>
              <div class="text-[11px] text-ink-secondary truncate">
                @if (offlineService.isOperaMini()) {
                  Opera Mini data-smart workspace
                } @else if (offlineService.isOperaMobile()) {
                  Opera Mobile standalone app
                } @else if (offlineService.isFirefoxAndroid()) {
                  Firefox Android standalone app
                } @else {
                  Offline drafting & file handling
                }
              </div>
            </div>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              (click)="offlineService.dismissMobileInstallBanner()"
              class="ds-focus-ring min-h-[44px] px-2.5 rounded-ds-md text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle cursor-pointer whitespace-nowrap"
            >
              Later
            </button>
            <button
              type="button"
              (click)="offlineService.installOrGuide()"
              class="ds-focus-ring min-h-[44px] px-3 rounded-ds-md bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold cursor-pointer whitespace-nowrap shadow-ds-xs"
            >
              Install
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Opera / Firefox / iOS Safari Install Guide Modal -->
    @if (offlineService.showInstallGuide()) {
      <div class="fixed inset-0 z-[110] flex items-center justify-center p-4">
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs" (click)="offlineService.closeInstallGuide()"></div>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwaInstallGuideTitle"
          class="relative w-full max-w-md bg-surface text-ink rounded-ds-xl shadow-ds-modal border border-hairline overflow-hidden animate-fade-in-up"
        >
          <div class="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 bg-elevated">
            <div class="flex items-center gap-3 min-w-0">
              <img
                src="/pwa-192x192.png"
                alt="Eloqui icon"
                width="36"
                height="36"
                class="w-9 h-9 rounded-ds-md shrink-0 border border-hairline"
              />
              <div class="min-w-0">
                <h2 id="pwaInstallGuideTitle" class="text-sm font-bold text-ink truncate">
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
                <p class="text-[11px] text-ink-secondary truncate">Standalone workspace for offline writing</p>
              </div>
            </div>
            <button
              type="button"
              (click)="offlineService.closeInstallGuide()"
              aria-label="Close install guide"
              class="ds-focus-ring min-h-[44px] min-w-[44px] flex items-center justify-center rounded-ds-md text-ink-muted hover:text-ink hover:bg-subtle cursor-pointer -mr-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div class="p-5 space-y-4 text-xs max-h-[75dvh] overflow-y-auto custom-scrollbar">
            @if (offlineService.isOperaMini()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Opera Mini supports Home Screen pinning and automatic Low-Data Mode across Extreme, High, and Automatic Data Savings tiers:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>Tap the <span class="font-semibold">Opera O menu</span> in the navigation bar and select <span class="font-semibold">Add to Home screen</span> (or <span class="font-semibold">Add to Speed Dial</span>).</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>
                      <span class="font-semibold">Data Saving High / Off:</span> Installs as a standalone app with offline Service Worker caching, IndexedDB vault, and live formatting.
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>
                      <span class="font-semibold">Extreme Mode:</span> Switches automatically to Eloqui's lightweight textarea composer with direct <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.md</code> / <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.txt</code> local download.
                    </div>
                  </li>
                </ol>
              </div>
            } @else if (offlineService.isOperaMobile()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Install Eloqui on Opera for Android or Opera Touch for standalone offline drafting and Low-Data support:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>Tap the <span class="font-semibold">Opera menu</span> (<span class="font-semibold">O</span> or three dots) and choose <span class="font-semibold">Home screen</span> or <span class="font-semibold">Install app</span>.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>Tap <span class="font-semibold">Add</span> to create a standalone app shortcut.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>If Opera's Data Savings blocked the native install popup, toggle <span class="font-semibold">Data Savings Off</span> briefly while adding to Home screen, then turn it back on anytime.</div>
                  </li>
                </ol>
              </div>
            } @else if (offlineService.isOperaDesktop()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Opera Desktop and Opera GX support standalone app windows, sidebar pinning, and full offline file handling:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>Click the <span class="font-semibold">Install Eloqui</span> icon in the right end of the address bar, or open <span class="font-semibold">Opera Menu (O) &gt; Page &gt; Install Eloqui</span>.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div><span class="font-semibold">Sidebar Web Panel:</span> Pin Eloqui in the Opera Sidebar for side-by-side research and drafting across tabs.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>If Opera's built-in Ad Blocker or VPN interferes with cloud OAuth popups, whitelist this origin or use the Redirect Sign-In fallback.</div>
                  </li>
                </ol>
              </div>
            } @else if (offlineService.isFirefoxAndroid()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Firefox for Android supports standalone Home Screen installation directly from the browser menu with full offline service worker caching:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>
                      Tap the <span class="font-semibold">three-dot menu</span>
                      <span class="inline-flex items-center justify-center mx-1 px-1.5 py-0.5 rounded bg-subtle text-ink-secondary align-middle" aria-hidden="true">
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                          <circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" />
                        </svg>
                      </span>
                      in Firefox's address bar.
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>Select <span class="font-semibold">Install</span> (or <span class="font-semibold">Add to Home screen</span>).</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>Tap <span class="font-semibold">Add</span> to launch Eloqui as an offline standalone Android app.</div>
                  </li>
                </ol>
              </div>
            } @else if (offlineService.isFirefoxDesktop()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Firefox Desktop handles offline caching automatically and lets you launch Eloqui as a dedicated app window or pinned workspace:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>
                      <span class="font-semibold">Firefox 138+ Web Apps (Windows):</span> Click the <span class="font-semibold">Add tab to taskbar</span> icon in the address bar or right-click this tab to launch Eloqui in its own minimal app window.
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>
                      <span class="font-semibold">macOS / Linux / All Desktop Versions:</span> Right-click the browser tab and choose <span class="font-semibold">Pin Tab</span>, or drag the site padlock icon onto your Bookmarks Toolbar for one-click offline launch.
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>
                      Drag &amp; drop <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.md</code>, <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.txt</code>, or <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.epub</code> files directly onto the editor canvas anytime.
                    </div>
                  </li>
                </ol>
              </div>
            } @else if (offlineService.isIOS()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Add Eloqui to your iPhone or iPad Home Screen for full-screen standalone launch, offline vault access, and share sheet support:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>
                      <span class="font-semibold">Tap the Share button</span> in your browser toolbar
                      <span class="inline-flex items-center justify-center ml-1 px-1.5 py-0.5 rounded bg-subtle text-ink-secondary align-middle" aria-hidden="true">
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
                        </svg>
                      </span>
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>Scroll down and select <span class="font-semibold">Add to Home Screen</span>.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <div>Tap <span class="font-semibold">Add</span> in the top right to launch Eloqui standalone.</div>
                  </li>
                </ol>
              </div>
            } @else {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Install Eloqui as a desktop or Android application for direct <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.md</code> / <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.txt</code> / <code class="px-1 py-0.5 bg-subtle rounded text-[11px]">.epub</code> file handling and quick shortcuts:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>Open your browser menu or look for the <span class="font-semibold">Install Eloqui</span> icon in the address bar.</div>
                  </li>
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <div>Choose <span class="font-semibold">Install app</span> (Chrome/Edge) or <span class="font-semibold">Add to Home Screen</span> (Android).</div>
                  </li>
                </ol>
              </div>
            }

            <div class="flex justify-end pt-1">
              <button
                type="button"
                (click)="offlineService.closeInstallGuide()"
                class="ds-focus-ring min-h-[44px] px-4 rounded-ds-md bg-accent hover:bg-accent-hover text-accent-fg font-semibold text-xs cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class PwaOverlayComponent {
  offlineService = inject(OfflineService);
}
