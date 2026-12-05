import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { OfflineService } from '../../services/offline.service';
import { FontService } from '../../services/font.service';
import { BlockService } from '../../services/block.service';

@Component({
  selector: 'app-offline-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <div class="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" (click)="close.emit()"></div>

      <div class="relative w-full max-w-lg bg-surface text-ink rounded-ds-xl shadow-ds-modal border border-hairline overflow-hidden flex flex-col animate-fade-in-up">
        
        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-hairline flex items-center justify-between bg-gradient-to-r from-[#1a1917] via-indigo-950 to-[#1a1917] text-white shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-ds-md bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            </div>
            <div class="min-w-0">
              <h2 class="text-sm font-bold text-[#faf8f5] tracking-tight truncate">Offline Mode & PWA Studio</h2>
              <p class="text-[11px] text-indigo-200/90 truncate">App shell cache, install status, and offline AES-256 vault</p>
            </div>
          </div>
          
          <button
            type="button"
            (click)="close.emit()"
            aria-label="Close Offline Studio"
            class="text-white/75 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer -mr-2 shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="p-5 space-y-4 text-xs overflow-y-auto max-h-[80vh] bg-surface">
          
          <!-- Network Status Banner -->
          <div [class]="'p-3.5 rounded-ds-lg border flex items-center justify-between gap-2 ' + 
            (offlineService.isOffline() 
              ? 'bg-status-warning-soft border-status-warning-border text-status-warning-text' 
              : 'bg-status-success-soft border-status-success-border text-status-success-text')">
            <div class="flex items-center gap-2.5 min-w-0">
              <span [class]="'w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ' + (offlineService.isOffline() ? 'bg-amber-500' : 'bg-emerald-500')"></span>
              <div class="min-w-0">
                <div class="font-bold text-xs truncate">{{ offlineService.statusLabel() }}</div>
                <div class="text-[10px] opacity-90">
                  {{ offlineService.isOffline() ? 'Local writing saved to IndexedDB with AES-256 encryption' : 'Network connected. Cloud sync & app updates ready' }}
                </div>
              </div>
            </div>

            <!-- Manual Toggle -->
            <button 
              type="button"
              (click)="offlineService.toggleSimulatedOffline()"
              class="ds-focus-ring min-h-[36px] px-2.5 py-1.5 rounded-ds-md bg-surface border border-hairline-strong font-bold text-ink shadow-ds-xs hover:bg-subtle cursor-pointer text-[11px] shrink-0 whitespace-nowrap"
            >
              {{ offlineService.isSimulatingOffline() ? 'Disable Airplane Mode' : 'Simulate Offline' }}
            </button>
          </div>

          <!-- PWA App Install & Runtime Mode Card -->
          <div class="p-3.5 bg-accent-soft rounded-ds-lg border border-accent-border flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="font-bold text-accent-text flex items-center gap-2">
                <span>{{ offlineService.isAppInstalled() ? 'Running Standalone PWA' : 'Install Eloqui App' }}</span>
              </div>
              <div class="text-[11px] text-ink-secondary mt-0.5">
                @if (offlineService.isAppInstalled()) {
                  Installed on device with app shortcuts, file handling, and standalone frame.
                } @else if (offlineService.canInstallPwa()) {
                  Install for offline desktop/mobile window, shortcuts, and direct file opening.
                } @else if (offlineService.isIOS()) {
                  Use Safari Share &gt; Add to Home Screen for full-screen standalone mode.
                } @else {
                  Install via browser address bar or view step-by-step installation guide.
                }
              </div>
            </div>

            @if (!offlineService.isAppInstalled()) {
              <button
                type="button"
                (click)="offlineService.installOrGuide()"
                class="ds-focus-ring min-h-[38px] px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg rounded-ds-md font-bold text-[11px] shadow-ds-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {{ offlineService.canInstallPwa() ? 'Install App' : 'Install Guide' }}
              </button>
            } @else {
              <span class="px-2.5 py-1 rounded-ds-sm bg-surface border border-hairline text-[10px] font-bold text-status-success-text whitespace-nowrap shrink-0">
                Standalone
              </span>
            }
          </div>

          <!-- Service Worker Update Row -->
          @if (offlineService.updateAvailable()) {
            <div class="p-3 rounded-ds-lg bg-status-info-soft border border-status-info-border flex items-center justify-between gap-3">
              <div>
                <div class="font-bold text-status-info-text">New App Version Ready</div>
                <div class="text-[10px] text-ink-secondary">Reload to activate the updated offline service worker</div>
              </div>
              <button
                type="button"
                (click)="offlineService.applyAppUpdate()"
                class="ds-focus-ring min-h-[36px] px-3 rounded-ds-md bg-accent hover:bg-accent-hover text-accent-fg font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
              >
                Reload Update
              </button>
            </div>
          }

          <!-- Storage Diagnostics Grid -->
          <div class="grid grid-cols-3 gap-2.5 text-center">
            <div class="p-3 bg-elevated rounded-ds-lg border border-hairline">
              <div class="text-base font-bold text-accent-text">
                {{ blockService.documents().length }}
              </div>
              <div class="text-[10px] text-ink-muted font-bold uppercase mt-0.5">Documents</div>
            </div>
            <div class="p-3 bg-elevated rounded-ds-lg border border-hairline">
              <div class="text-base font-bold text-accent-text">
                {{ fontService.offlineFontsList().length }}
              </div>
              <div class="text-[10px] text-ink-muted font-bold uppercase mt-0.5">Offline Fonts</div>
            </div>
            <div class="p-3 bg-elevated rounded-ds-lg border border-hairline">
              <div class="text-base font-bold text-accent-text">
                {{ (fontService.totalOfflineStorageBytes() / 1024) | number:'1.0-0' }} KB
              </div>
              <div class="text-[10px] text-ink-muted font-bold uppercase mt-0.5">Font DB</div>
            </div>
          </div>

          <!-- Offline & Native PWA Capabilities Checklist -->
          <div class="p-3.5 bg-elevated rounded-ds-lg border border-hairline space-y-2">
            <div class="font-bold text-[11px] text-ink uppercase tracking-wider">
              PWA & Offline Capabilities
            </div>
            <div class="space-y-1.5 text-[11px] text-ink-secondary">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="text-status-success-text shrink-0"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Complete offline manuscript drafting, reordering, and AES-256 autosave</span>
              </div>
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="text-status-success-text shrink-0"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Direct OS file opening for .md, .markdown, .txt, and .epub files</span>
              </div>
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="text-status-success-text shrink-0"><polyline points="20 6 9 17 4 12" /></svg>
                <span>App shortcuts (New Draft, Import, Vault) & mobile Share Target</span>
              </div>
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="text-status-success-text shrink-0"><polyline points="20 6 9 17 4 12" /></svg>
                <span>Local export to PDF, Markdown, JSON Vault, and HTML</span>
              </div>
            </div>
          </div>

          <!-- Cache details -->
          <div class="space-y-1.5 pt-2 border-t border-hairline">
            <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-ink">
              <span>Service Worker Cache Storage</span>
              <div class="flex items-center gap-3">
                <button
                  type="button"
                  (click)="offlineService.checkForUpdates()"
                  class="text-accent-text hover:underline font-medium cursor-pointer"
                >
                  {{ offlineService.isCheckingForUpdate() ? 'Checking...' : 'Check Updates' }}
                </button>
                <button
                  type="button"
                  (click)="offlineService.purgeAllCaches()"
                  class="text-status-danger-text hover:underline font-normal cursor-pointer"
                >
                  Purge Caches
                </button>
              </div>
            </div>
            <div class="space-y-1">
              @for (entry of offlineService.cachedEntries(); track entry.name) {
                <div class="p-2 bg-elevated border border-hairline rounded-ds-md flex items-center justify-between text-[11px]">
                  <span class="font-mono text-ink truncate">{{ entry.name }}</span>
                  <span class="text-ink-muted shrink-0">{{ entry.itemCount }} items (~{{ entry.estimatedSizeKb }} KB)</span>
                </div>
              }
              @if (offlineService.cachedEntries().length === 0) {
                <div class="text-[11px] text-ink-muted p-2 text-center">
                  {{ offlineService.isServiceWorkerActive() ? 'Service worker active — caches populate on navigation' : 'Registering service worker...' }}
                </div>
              }
            </div>
          </div>

        </div>

      </div>
    </div>
  `
})
export class OfflineModalComponent {
  offlineService = inject(OfflineService);
  fontService = inject(FontService);
  blockService = inject(BlockService);

  @Output() close = new EventEmitter<void>();
}
