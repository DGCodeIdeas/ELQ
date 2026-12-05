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
        class="md:hidden fixed bottom-[68px] inset-x-3 pwa-safe-bottom z-40 animate-fade-in-up"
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
              <div class="text-[11px] text-ink-secondary truncate">Offline drafting & file handling</div>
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

    <!-- iOS Safari & Manual Browser Install Guide Modal -->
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
                <h2 id="pwaInstallGuideTitle" class="text-sm font-bold text-ink truncate">Install Eloqui App</h2>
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

          <div class="p-5 space-y-4 text-xs">
            @if (offlineService.isIOS()) {
              <div class="space-y-3">
                <p class="text-ink-secondary leading-relaxed">
                  Add Eloqui to your iPhone or iPad Home Screen for full-screen standalone launch, offline vault access, and share sheet support:
                </p>
                <ol class="space-y-2.5 text-ink">
                  <li class="flex items-start gap-2.5 p-2.5 rounded-ds-lg bg-elevated border border-hairline">
                    <span class="w-5 h-5 rounded-full bg-accent-soft text-accent-text font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <div>
                      <span class="font-semibold">Tap the Share button</span> in Safari's toolbar
                      <span class="inline-flex items-center justify-center ml-1 px-1.5 py-0.5 rounded bg-subtle text-ink-secondary align-middle">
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
