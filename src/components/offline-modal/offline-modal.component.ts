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

      <div class="relative w-full max-w-lg bg-white dark:bg-zinc-900 text-gray-800 dark:text-zinc-200 rounded-2xl shadow-2xl border border-gray-200 dark:border-zinc-800 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
        
        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shrink-0">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-sm">
              ⚡
            </div>
            <div>
              <h2 class="text-sm font-bold text-white tracking-tight">Offline Mode & PWA Studio</h2>
              <p class="text-[11px] text-indigo-200/80">Local storage, offline font cache, and progressive web app capabilities</p>
            </div>
          </div>
          
          <button (click)="close.emit()" class="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="p-5 space-y-4 text-xs overflow-y-auto max-h-[80vh]">
          
          <!-- Status Banner -->
          <div [class]="'p-3.5 rounded-xl border flex items-center justify-between ' + 
            (offlineService.isOffline() 
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200' 
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200')">
            <div class="flex items-center gap-2.5">
              <span [class]="'w-3 h-3 rounded-full animate-pulse shrink-0 ' + (offlineService.isOffline() ? 'bg-amber-500' : 'bg-emerald-500')"></span>
              <div>
                <div class="font-bold text-xs">{{ offlineService.statusLabel() }}</div>
                <div class="text-[10px] opacity-80">
                  {{ offlineService.isOffline() ? 'Local writing saved to IndexedDB with AES-256 encryption' : 'Network connected. Cloud sync available' }}
                </div>
              </div>
            </div>

            <!-- Manual Toggle -->
            <button 
              (click)="offlineService.toggleSimulatedOffline()"
              class="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 font-bold text-gray-800 dark:text-zinc-200 shadow-2xs hover:bg-gray-50 dark:hover:bg-zinc-750 cursor-pointer text-[11px] shrink-0"
            >
              {{ offlineService.isSimulatingOffline() ? 'Disable Airplane Mode' : 'Simulate Offline' }}
            </button>
          </div>

          <!-- PWA Install Banner if applicable -->
          @if (offlineService.canInstallPwa()) {
            <div class="p-3.5 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-800 flex items-center justify-between">
              <div>
                <div class="font-bold text-purple-900 dark:text-purple-200">Install Eloqui App</div>
                <div class="text-[10px] text-purple-700 dark:text-purple-300">Run as a standalone desktop app on your system</div>
              </div>
              <button 
                (click)="offlineService.triggerPwaInstall()"
                class="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-[11px] shadow-xs cursor-pointer"
              >
                Install PWA
              </button>
            </div>
          }

          <!-- Storage Diagnostics Grid -->
          <div class="grid grid-cols-3 gap-2.5 text-center">
            <div class="p-3 bg-gray-50 dark:bg-zinc-800 rounded-xl border border-gray-100 dark:border-zinc-700/60">
              <div class="text-base font-bold text-purple-600 dark:text-purple-400">
                {{ blockService.documents().length }}
              </div>
              <div class="text-[10px] text-gray-500 font-bold uppercase mt-0.5">Documents</div>
            </div>
            <div class="p-3 bg-gray-50 dark:bg-zinc-800 rounded-xl border border-gray-100 dark:border-zinc-700/60">
              <div class="text-base font-bold text-purple-600 dark:text-purple-400">
                {{ fontService.offlineFontsList().length }}
              </div>
              <div class="text-[10px] text-gray-500 font-bold uppercase mt-0.5">Offline Fonts</div>
            </div>
            <div class="p-3 bg-gray-50 dark:bg-zinc-800 rounded-xl border border-gray-100 dark:border-zinc-700/60">
              <div class="text-base font-bold text-purple-600 dark:text-purple-400">
                {{ (fontService.totalOfflineStorageBytes() / 1024) | number:'1.0-0' }} KB
              </div>
              <div class="text-[10px] text-gray-500 font-bold uppercase mt-0.5">Font DB</div>
            </div>
          </div>

          <!-- Offline Capabilities Checklist -->
          <div class="p-3.5 bg-gray-50/80 dark:bg-zinc-800/60 rounded-xl border border-gray-200/80 dark:border-zinc-700/80 space-y-2">
            <div class="font-bold text-[11px] text-gray-900 dark:text-zinc-100 uppercase tracking-wider">
              Offline Capabilities Verified
            </div>
            <div class="space-y-1.5 text-[11px] text-gray-600 dark:text-zinc-300">
              <div class="flex items-center gap-2">
                <span class="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                <span>Complete manuscript drafting, block reordering, and autosave</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                <span>Zero-knowledge AES-256 client-side encryption</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                <span>Offline typography rendering with downloaded font binaries</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                <span>Local export to Markdown, JSON Vault, and HTML</span>
              </div>
            </div>
          </div>

          <!-- Cache details -->
          <div class="space-y-1.5 pt-2 border-t border-gray-100 dark:border-zinc-800">
            <div class="flex items-center justify-between text-[11px] font-bold text-gray-700 dark:text-zinc-300">
              <span>Service Worker Cache Storage</span>
              <button (click)="offlineService.purgeAllCaches()" class="text-red-500 hover:underline font-normal cursor-pointer">
                Purge Caches
              </button>
            </div>
            <div class="space-y-1">
              @for (entry of offlineService.cachedEntries(); track entry.name) {
                <div class="p-2 bg-gray-50 dark:bg-zinc-800/60 rounded-lg flex items-center justify-between text-[11px]">
                  <span class="font-mono text-gray-700 dark:text-zinc-300">{{ entry.name }}</span>
                  <span class="text-gray-400">{{ entry.itemCount }} items (~{{ entry.estimatedSizeKb }} KB)</span>
                </div>
              }
              @if (offlineService.cachedEntries().length === 0) {
                <div class="text-[11px] text-gray-400 p-2 text-center">Service worker precache active</div>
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
