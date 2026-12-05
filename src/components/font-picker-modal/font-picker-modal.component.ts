import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FontService, FontItem, FontProvider, FontCategory } from '../../services/font.service';

@Component({
  selector: 'app-font-picker-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4">
      <!-- Backdrop -->
      <div class="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" (click)="close.emit()"></div>

      <!-- Modal Container -->
      <div class="relative w-full max-w-4xl bg-white dark:bg-[#1f1e1b] text-gray-800 dark:text-[#f3efe6] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200">
        
        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-gray-100 dark:border-[#363430] flex items-center justify-between bg-gradient-to-r from-[#22211e] via-[#2b2436] to-[#22211e] text-[#faf8f5] shrink-0">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center border border-purple-400/30 shadow-inner font-serif text-lg font-bold">
              Aa
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-base font-bold text-[#faf8f5] tracking-tight">Typography & Font Studio</h2>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-500/30 text-purple-200 border border-purple-400/30">
                  Multi-Source & Offline
                </span>
              </div>
              <p class="text-xs text-purple-200/90">Google Fonts, Bunny, Fontshare, Fontsource & 100% permanent offline downloads</p>
            </div>
          </div>
          
          <button 
            (click)="close.emit()" 
            class="p-2 text-white/75 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
            title="Close modal (Esc)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <!-- Navigation Tabs -->
        <div class="px-4 sm:px-6 pt-3 pb-1.5 border-b border-gray-200 dark:border-[#363430] bg-gray-50/80 dark:bg-[#22211e] flex items-center justify-between overflow-x-auto custom-scrollbar shrink-0 gap-2">
          <div class="flex items-center gap-2">
            <button 
              (click)="activeTab.set('catalog')"
              [class]="'px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border ' + 
                (activeTab() === 'catalog' 
                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs' 
                  : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#423f38] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
              <span>Font Catalog ({{ fontService.fonts().length }})</span>
            </button>

            <button 
              (click)="activeTab.set('tuner')"
              [class]="'px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border ' + 
                (activeTab() === 'tuner' 
                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs' 
                  : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#423f38] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/></svg>
              <span>Typography Tuner</span>
            </button>

            <button 
              (click)="activeTab.set('offline')"
              [class]="'px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border ' + 
                (activeTab() === 'offline' 
                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs' 
                  : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#423f38] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>Offline Fonts ({{ fontService.offlineFontsList().length }})</span>
            </button>

            <button 
              (click)="activeTab.set('custom')"
              [class]="'px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border ' + 
                (activeTab() === 'custom' 
                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs' 
                  : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#423f38] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>Add Custom Font</span>
            </button>
          </div>

          <!-- Active font badge -->
          <div class="hidden md:flex items-center gap-2 text-xs shrink-0">
            <span class="text-gray-500 dark:text-[#b5aea2] font-medium">Active:</span>
            <span class="px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800/70 truncate max-w-[140px]">
              {{ fontService.activeBodyFont().name }}
            </span>
          </div>
        </div>

        <!-- Tab Content Body -->
        <div class="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 bg-[#fcfcfb] dark:bg-[#1a1917] custom-scrollbar">

          <!-- ================= TAB 1: FONT CATALOG & REMOTE EXPLORER ================= -->
          @if (activeTab() === 'catalog') {
            <div class="space-y-3.5 animate-in fade-in duration-150">
              
              <!-- Search & Filters Toolbar -->
              <div class="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
                
                <!-- Search input with dynamic Google Font adder -->
                <div class="relative flex-1">
                  <input 
                    type="text" 
                    [value]="fontService.searchQuery()" 
                    (input)="fontService.searchQuery.set($any($event.target).value)" 
                    placeholder="Search by font name (e.g. Spectral, Caveat, Roboto, Oswald)..."
                    class="w-full pl-9 pr-24 py-2 text-xs bg-white dark:bg-[#272522] border border-gray-200 dark:border-[#423f38] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] shadow-2xs"
                  />
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="absolute left-3 top-2.5 text-gray-400 dark:text-[#a8a195]">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
                  </svg>
                  
                  @if (fontService.searchQuery().trim().length > 2) {
                    <button 
                      (click)="loadSearchedFontFromRemote()"
                      class="absolute right-1.5 top-1 px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[10px] font-bold shadow-2xs cursor-pointer flex items-center gap-1"
                      title="Fetch and inject this font directly from Google Fonts"
                    >
                      <span>Fetch Font</span>
                    </button>
                  }
                </div>

                <!-- Provider Filter -->
                <div class="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                  @for (prov of providers; track prov.id) {
                    <button 
                      (click)="fontService.selectedProviderFilter.set(prov.id)"
                      [class]="'px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ' + 
                        (fontService.selectedProviderFilter() === prov.id 
                          ? 'bg-purple-100 dark:bg-purple-950/70 border-purple-300 dark:border-purple-700 text-purple-800 dark:text-purple-200' 
                          : 'bg-white dark:bg-[#22211e] border-gray-200 dark:border-[#363430] text-gray-600 dark:text-[#d6d0c4] hover:bg-gray-50 dark:hover:bg-[#2e2c28]')"
                    >
                      {{ prov.label }}
                    </button>
                  }
                </div>
              </div>

              <!-- Remote Loader Action Bar -->
              <div class="p-3 bg-gradient-to-r from-purple-50/70 dark:from-purple-950/40 via-indigo-50/50 dark:via-indigo-950/30 to-purple-50/70 dark:to-purple-950/40 rounded-xl border border-purple-200/80 dark:border-purple-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  <span class="w-2 h-2 rounded-full bg-purple-500 animate-pulse"></span>
                  <span class="text-purple-900 dark:text-purple-200 font-semibold text-[11px]">
                    Remote Registry Integrations:
                  </span>
                  <span class="text-purple-700 dark:text-purple-300 text-[11px] hidden sm:inline">
                    Google Fonts, Bunny Fonts, Fontshare & Fontsource
                  </span>
                </div>

                <div class="flex items-center gap-1.5">
                  <button 
                    (click)="triggerRemoteFetch(fontService.selectedProviderFilter())"
                    class="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition-all"
                    title="Load more fonts from the active remote site into your local catalog"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    <span>Load Remote List</span>
                  </button>

                  <button 
                    (click)="fontService.queryLocalSystemFonts()"
                    class="px-2.5 py-1 bg-white dark:bg-[#272522] border border-purple-200 dark:border-purple-700 hover:bg-purple-50 dark:hover:bg-[#2e2c28] text-purple-900 dark:text-purple-200 rounded-lg text-[11px] font-semibold shadow-2xs flex items-center gap-1 cursor-pointer transition-all"
                    title="Scan fonts installed directly on your Mac, Windows, or Linux system"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>
                    <span>Scan OS Fonts</span>
                  </button>
                </div>
              </div>

              <!-- Remote Fetch or Download progress feedback -->
              @if (fontService.remoteFetchStatus()) {
                <div class="p-2.5 bg-emerald-50 dark:bg-emerald-950/60 rounded-xl border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
                  <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>{{ fontService.remoteFetchStatus() }}</span>
                </div>
              }

              @if (fontService.isDownloading()) {
                <div class="p-2.5 bg-purple-50 dark:bg-purple-950/60 rounded-xl border border-purple-200 dark:border-purple-800 text-xs font-medium text-purple-900 dark:text-purple-200 flex items-center gap-2.5 animate-in fade-in">
                  <span class="animate-spin text-purple-600">⚙</span>
                  <span>{{ fontService.downloadProgress() }}</span>
                </div>
              }

              <!-- Category Chips -->
              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <span class="text-[11px] font-bold text-gray-500 dark:text-[#b5aea2] uppercase tracking-wider mr-1">Style:</span>
                @for (cat of categories; track cat.id) {
                  <button 
                    (click)="fontService.selectedCategoryFilter.set(cat.id)"
                    [class]="'px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ' + 
                      (fontService.selectedCategoryFilter() === cat.id 
                        ? 'bg-slate-900 dark:bg-[#f3efe6] text-white dark:text-[#1a1917] font-bold' 
                        : 'bg-gray-100 dark:bg-[#272522] text-gray-600 dark:text-[#d6d0c4] hover:bg-gray-200 dark:hover:bg-[#2e2c28]')"
                  >
                    {{ cat.label }}
                  </button>
                }
              </div>

              <!-- Fonts Grid -->
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                @for (font of fontService.filteredFonts(); track font.id) {
                  <div 
                    class="p-3.5 rounded-2xl border transition-all bg-white dark:bg-[#22211e] border-gray-200 dark:border-[#363430] hover:border-purple-300 dark:hover:border-purple-700 shadow-2xs flex flex-col justify-between gap-2.5"
                    [class.ring-2]="font.id === fontService.settings().bodyFontId"
                    [class.ring-purple-600]="font.id === fontService.settings().bodyFontId"
                  >
                    <div>
                      <!-- Card Header -->
                      <div class="flex items-center justify-between gap-2 mb-1">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="text-sm font-bold text-gray-900 dark:text-[#faf8f5] truncate" [style.fontFamily]="font.family">
                            {{ font.name }}
                          </span>
                          <span [class]="'text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ' + getProviderBadgeClass(font.provider)">
                            {{ font.provider }}
                          </span>
                          <span class="text-[10px] text-gray-400 dark:text-[#a8a195] capitalize">
                            {{ font.category }}
                          </span>
                        </div>

                        <!-- Offline / Cache status badge -->
                        <div class="flex items-center gap-1.5 shrink-0">
                          @if (font.provider === 'system') {
                            <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-[#2e2c28] text-slate-700 dark:text-[#d6d0c4]">
                              System (0 KB)
                            </span>
                          } @else if (font.isOffline) {
                            <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center gap-1" title="Stored in IndexedDB for 100% offline writing">
                              <svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                              Offline ({{ (font.offlineSize || 0) / 1024 | number:'1.0-0' }} KB)
                            </span>
                          } @else if (font.isTempCached) {
                            <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300" title="Cached in browser memory session">
                              Temp Cached
                            </span>
                          } @else {
                            <span class="text-[9px] text-gray-400 dark:text-[#a8a195]">
                              Remote CDN
                            </span>
                          }
                        </div>
                      </div>

                      <p class="text-[11px] text-gray-500 dark:text-[#b5aea2] line-clamp-1 mb-1.5">
                        {{ font.description }}
                      </p>

                      <!-- Live Editable / Preview Canvas -->
                      <div 
                        class="p-2.5 bg-gray-50 dark:bg-[#1a1917] rounded-xl text-gray-900 dark:text-[#f3efe6] text-sm leading-relaxed border border-gray-100 dark:border-[#363430] transition-all select-text"
                        [style.fontFamily]="font.family"
                      >
                        {{ font.sampleText || 'The quiet lantern flickered against the damp stone of the harbor.' }}
                      </div>
                    </div>

                    <!-- Actions Bar -->
                    <div class="flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-[#363430] text-xs">
                      
                      <!-- Set as Body / Heading -->
                      <div class="flex items-center gap-1.5">
                        <button 
                          (click)="fontService.setBodyFont(font)"
                          [class]="'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ' + 
                            (font.id === fontService.settings().bodyFontId 
                              ? 'bg-purple-600 text-white shadow-xs' 
                              : 'bg-gray-100 dark:bg-[#272522] text-gray-700 dark:text-[#f3efe6] hover:bg-gray-200 dark:hover:bg-[#2e2c28]')"
                        >
                          {{ font.id === fontService.settings().bodyFontId ? '✓ Body Font' : 'Use as Body' }}
                        </button>

                        <button 
                          (click)="fontService.setHeadingFont(font)"
                          [class]="'px-2 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ' + 
                            (font.id === fontService.settings().headingFontId 
                              ? 'bg-indigo-600 text-white shadow-xs font-bold' 
                              : 'text-gray-600 dark:text-[#d6d0c4] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
                        >
                          {{ font.id === fontService.settings().headingFontId ? '✓ Headings' : 'Heading' }}
                        </button>
                      </div>

                      <!-- Cache & Offline download buttons -->
                      @if (font.provider !== 'system') {
                        <div class="flex items-center gap-1">
                          @if (!font.isOffline && !font.isTempCached) {
                            <button 
                              (click)="fontService.saveFontTemporaryCache(font)"
                              class="px-2 py-1 rounded-lg bg-gray-50 dark:bg-[#272522] hover:bg-gray-100 dark:hover:bg-[#2e2c28] text-gray-700 dark:text-[#d6d0c4] text-[11px] font-medium border border-gray-200 dark:border-[#423f38] cursor-pointer"
                              title="Temporarily cache stylesheet in browser session"
                            >
                              Temp Cache
                            </button>
                          }

                          @if (font.isOffline) {
                            <button 
                              (click)="fontService.removeFontOffline(font.id)"
                              class="p-1.5 text-gray-400 dark:text-[#a8a195] hover:text-red-500 dark:hover:text-red-300 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                              title="Delete from offline storage"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                            </button>
                          } @else {
                            <button 
                              (click)="fontService.saveFontOffline(font)"
                              class="px-2 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              title="Download WOFF2 binary to IndexedDB for 100% offline writing"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                              <span>Download Offline</span>
                            </button>
                          }
                        </div>
                      }

                    </div>
                  </div>
                }
              </div>

              @if (fontService.filteredFonts().length === 0) {
                <div class="p-8 text-center text-xs text-gray-500 dark:text-[#b5aea2] space-y-2">
                  <p>No fonts match "{{ fontService.searchQuery() }}" in the current catalog filter.</p>
                  <button 
                    (click)="loadSearchedFontFromRemote()" 
                    class="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                  >
                    Query & Add "{{ fontService.searchQuery() }}" from Google Fonts
                  </button>
                </div>
              }

            </div>
          }

          <!-- ================= TAB 2: TYPOGRAPHY TUNER ================= -->
          @if (activeTab() === 'tuner') {
            <div class="space-y-5 animate-in fade-in duration-150">
              
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                <!-- Font Size -->
                <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] space-y-2">
                  <div class="flex items-center justify-between">
                    <label class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Editor Font Size</label>
                    <span class="text-xs font-mono font-bold text-purple-600 dark:text-purple-300">
                      {{ fontService.settings().fontSize }}px
                    </span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs text-gray-500 dark:text-[#b5aea2]">14</span>
                    <input 
                      type="range" 
                      min="14" 
                      max="24" 
                      step="1"
                      [value]="fontService.settings().fontSize" 
                      (input)="fontService.setFontSize(+$any($event.target).value)" 
                      class="flex-1 accent-purple-500 cursor-pointer"
                    />
                    <span class="text-xs text-gray-500 dark:text-[#b5aea2]">24</span>
                  </div>
                  <div class="flex justify-between text-[11px] pt-1">
                    <button (click)="fontService.setFontSize(15)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 cursor-pointer">Compact (15px)</button>
                    <button (click)="fontService.setFontSize(17)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 font-bold cursor-pointer">Standard (17px)</button>
                    <button (click)="fontService.setFontSize(20)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 cursor-pointer">Spacious (20px)</button>
                  </div>
                </div>

                <!-- Line Height -->
                <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] space-y-2">
                  <div class="flex items-center justify-between">
                    <label class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Line Height (Leading)</label>
                    <span class="text-xs font-mono font-bold text-purple-600 dark:text-purple-300">
                      {{ fontService.settings().lineHeight }}
                    </span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs text-gray-500 dark:text-[#b5aea2]">1.4</span>
                    <input 
                      type="range" 
                      min="1.4" 
                      max="2.3" 
                      step="0.05"
                      [value]="fontService.settings().lineHeight" 
                      (input)="fontService.setLineHeight(+$any($event.target).value)" 
                      class="flex-1 accent-purple-500 cursor-pointer"
                    />
                    <span class="text-xs text-gray-500 dark:text-[#b5aea2]">2.3</span>
                  </div>
                  <div class="flex justify-between text-[11px] pt-1">
                    <button (click)="fontService.setLineHeight(1.5)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 cursor-pointer">Tight (1.5)</button>
                    <button (click)="fontService.setLineHeight(1.75)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 font-bold cursor-pointer">Literary (1.75)</button>
                    <button (click)="fontService.setLineHeight(2.0)" class="text-gray-500 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 cursor-pointer">Double-spaced (2.0)</button>
                  </div>
                </div>

              </div>

              <!-- Live Typography Preview Sandbox -->
              <div class="p-5 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] shadow-sm space-y-3">
                <div class="flex items-center justify-between">
                  <div class="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-[#b5aea2]">Live Reading Sandbox</div>
                  <div class="text-[11px] text-gray-500 dark:text-[#d6d0c4]">
                    Body: <span class="font-bold text-purple-600 dark:text-purple-300">{{ fontService.activeBodyFont().name }}</span> | 
                    Heading: <span class="font-bold text-indigo-600 dark:text-indigo-300">{{ fontService.activeHeadingFont().name }}</span>
                  </div>
                </div>

                <h3 
                  class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-[#faf8f5]"
                  [style.fontFamily]="fontService.activeHeadingFontFamily()"
                >
                  Chapter VII: The Obsidian Scriptorium
                </h3>
                <p 
                  class="text-gray-800 dark:text-[#f3efe6] leading-relaxed"
                  [style.fontFamily]="fontService.activeFontFamily()"
                  [style.fontSize]="fontService.activeFontSize()"
                  [style.lineHeight]="fontService.activeLineHeight()"
                >
                  The ancient parchment felt cool beneath her fingertips. Across the high vault of the reading hall, rain tapped gently against leaded glass, casting ripples of shadow over rows of vellum folios. Every word written in solitude became a sovereign sanctuary against the clamor of the outside world.
                </p>
              </div>

            </div>
          }

          <!-- ================= TAB 3: OFFLINE STORAGE ================= -->
          @if (activeTab() === 'offline') {
            <div class="space-y-4 animate-in fade-in duration-150">
              
              <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">Permanent Offline Font Storage</h3>
                  <p class="text-[11px] text-gray-500 dark:text-[#b5aea2]">
                    Fonts stored locally in IndexedDB are available 100% offline without network requests or external CDN dependencies.
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-xs font-mono font-bold px-2 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                    {{ (fontService.totalOfflineStorageBytes() / 1024) | number:'1.0-1' }} KB used
                  </span>
                </div>
              </div>

              <!-- Quick action to download top literary suite -->
              <div class="p-4 bg-purple-50/70 dark:bg-purple-950/40 rounded-2xl border border-purple-200 dark:border-purple-800/70 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div class="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold shrink-0">
                    ⚡
                  </div>
                  <div>
                    <div class="text-xs font-bold text-purple-950 dark:text-purple-100">Top Literary Fonts Offline Bundle</div>
                    <div class="text-[11px] text-purple-700 dark:text-purple-300">Save Merriweather, EB Garamond, Lora, and Alegreya for offline use in 1 click</div>
                  </div>
                </div>
                <button 
                  (click)="downloadTopLiterarySuite()"
                  [disabled]="fontService.isDownloading()"
                  class="px-4 py-2 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Download Offline Suite
                </button>
              </div>

              <!-- List of offline fonts -->
              <div class="space-y-2">
                <div class="flex items-center justify-between text-[11px] font-bold text-gray-500 dark:text-[#b5aea2] uppercase tracking-wider px-1">
                  <span>Saved Offline Fonts ({{ fontService.offlineFontsList().length }})</span>
                  @if (fontService.tempCachedFontsList().length > 0) {
                    <button (click)="fontService.clearAllTemporaryCaches()" class="text-purple-600 dark:text-purple-300 hover:underline cursor-pointer lowercase">
                      Clear {{ fontService.tempCachedFontsList().length }} temp caches
                    </button>
                  }
                </div>

                @for (font of fontService.offlineFontsList(); track font.id) {
                  <div class="p-3 bg-white dark:bg-[#22211e] rounded-xl border border-gray-200 dark:border-[#363430] flex items-center justify-between text-xs">
                    <div class="flex items-center gap-2.5">
                      <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                      <div>
                        <span class="font-bold text-gray-900 dark:text-[#faf8f5]" [style.fontFamily]="font.family">{{ font.name }}</span>
                        <span class="text-[10px] text-gray-500 dark:text-[#a8a195] ml-2">
                          {{ (font.offlineSize || 0) / 1024 | number:'1.0-1' }} KB stored
                        </span>
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <button 
                        (click)="fontService.setBodyFont(font)"
                        class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-[#272522] hover:bg-purple-100 dark:hover:bg-purple-950/60 text-gray-700 dark:text-[#f3efe6] dark:hover:text-purple-200 cursor-pointer"
                      >
                        Apply
                      </button>
                      <button 
                        (click)="fontService.removeFontOffline(font.id)"
                        class="p-1 text-gray-400 dark:text-[#a8a195] hover:text-red-500 dark:hover:text-red-300 rounded-lg cursor-pointer"
                        title="Remove offline copy"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                }

                @if (fontService.offlineFontsList().length === 0) {
                  <div class="p-8 text-center text-xs text-gray-500 dark:text-[#b5aea2]">
                    No fonts downloaded for offline use yet. Click "Download Offline" on any font card in the catalog!
                  </div>
                }
              </div>

            </div>
          }

          <!-- ================= TAB 4: ADD CUSTOM FONT ================= -->
          @if (activeTab() === 'custom') {
            <div class="space-y-4 max-w-lg mx-auto py-2 animate-in fade-in duration-150">
              <div class="p-5 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] space-y-3.5">
                <h3 class="text-sm font-bold text-gray-900 dark:text-[#faf8f5]">Add External Web Font</h3>
                <p class="text-xs text-gray-500 dark:text-[#b5aea2]">
                  Input any CSS link from Google Fonts, Bunny Fonts, Typekit, Adobe Fonts, or a direct font CSS link.
                </p>

                <div class="space-y-1">
                  <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Font Name</label>
                  <input 
                    type="text" 
                    [value]="customFontName()" 
                    (input)="customFontName.set($any($event.target).value)" 
                    placeholder="e.g. Spectral or Vollkorn" 
                    class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#423f38] text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] rounded-xl outline-none focus:border-purple-500"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">CSS or Google Fonts URL</label>
                  <input 
                    type="url" 
                    [value]="customFontUrl()" 
                    (input)="customFontUrl.set($any($event.target).value)" 
                    placeholder="https://fonts.googleapis.com/css2?family=Spectral..." 
                    class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#423f38] text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] rounded-xl outline-none focus:border-purple-500 font-mono"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Category</label>
                  <select 
                    [value]="customFontCategory()" 
                    (change)="customFontCategory.set($any($event.target).value)"
                    class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#423f38] text-gray-900 dark:text-[#f3efe6] rounded-xl outline-none focus:border-purple-500 font-medium"
                  >
                    <option value="serif">Serif (Literary, Book)</option>
                    <option value="sans-serif">Sans-Serif (Modern, Clean)</option>
                    <option value="monospace">Monospace (Code, Typewriter)</option>
                    <option value="display">Display (Headlines, Titles)</option>
                    <option value="handwriting">Handwriting (Journal, Script)</option>
                  </select>
                </div>

                <div class="pt-2 flex justify-end">
                  <button 
                    (click)="submitCustomFont()"
                    [disabled]="!customFontName().trim() || !customFontUrl().trim()"
                    class="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    Add and Apply Font
                  </button>
                </div>
              </div>
            </div>
          }

        </div>

      </div>
    </div>
  `
})
export class FontPickerModalComponent {
  fontService = inject(FontService);

  @Output() close = new EventEmitter<void>();

  activeTab = signal<'catalog' | 'tuner' | 'offline' | 'custom'>('catalog');

  customFontName = signal<string>('');
  customFontUrl = signal<string>('');
  customFontCategory = signal<FontCategory>('serif');

  readonly providers = [
    { id: 'all', label: 'All Providers' },
    { id: 'google', label: 'Google Fonts' },
    { id: 'bunny', label: 'Bunny (GDPR)' },
    { id: 'fontshare', label: 'Fontshare' },
    { id: 'fontsource', label: 'Fontsource' },
    { id: 'system', label: 'System Safe' }
  ];

  readonly categories = [
    { id: 'all', label: 'All Styles' },
    { id: 'serif', label: 'Serif (Novels)' },
    { id: 'sans-serif', label: 'Sans-Serif (Clean)' },
    { id: 'monospace', label: 'Monospace (Draft)' },
    { id: 'display', label: 'Display (Titles)' },
    { id: 'handwriting', label: 'Handwriting' }
  ];

  getProviderBadgeClass(provider: FontProvider): string {
    switch (provider) {
      case 'google': return 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300';
      case 'bunny': return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';
      case 'fontshare': return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
      case 'fontsource': return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300';
      case 'system': return 'bg-slate-100 dark:bg-[#2e2c28] text-slate-700 dark:text-[#d6d0c4]';
      default: return 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300';
    }
  }

  triggerRemoteFetch(providerId: string) {
    const prov = providerId === 'all' ? 'google' : (providerId as FontProvider);
    this.fontService.loadRemoteListFromProvider(prov);
  }

  loadSearchedFontFromRemote() {
    const query = this.fontService.searchQuery().trim();
    if (!query) return;
    const added = this.fontService.loadGoogleFontByName(query);
    this.fontService.setBodyFont(added);
  }

  async downloadTopLiterarySuite() {
    const topIds = ['merriweather', 'eb-garamond', 'lora', 'bunny-alegreya', 'fontshare-satoshi'];
    for (const id of topIds) {
      const font = this.fontService.fonts().find(f => f.id === id);
      if (font && !font.isOffline) {
        try {
          await this.fontService.saveFontOffline(font);
        } catch (e) {
          console.warn('Error downloading font suite item', id, e);
        }
      }
    }
  }

  submitCustomFont() {
    if (!this.customFontName().trim() || !this.customFontUrl().trim()) return;
    this.fontService.addCustomFont(
      this.customFontName().trim(),
      this.customFontUrl().trim(),
      this.customFontCategory()
    );
    this.customFontName.set('');
    this.customFontUrl.set('');
    this.activeTab.set('catalog');
  }
}
