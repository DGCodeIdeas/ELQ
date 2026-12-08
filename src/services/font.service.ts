import { Injectable, signal, computed, inject, effect } from '@angular/core';
import { OfflineService } from './offline.service';

export type FontProvider = 'google' | 'bunny' | 'fontshare' | 'fontsource' | 'system' | 'custom';
export type FontCategory = 'serif' | 'sans-serif' | 'monospace' | 'display' | 'handwriting';

export interface FontItem {
  id: string;
  name: string;
  provider: FontProvider;
  category: FontCategory;
  family: string;
  cssUrl?: string;
  weights: number[];
  description: string;
  sampleText?: string;
  isOffline?: boolean;
  offlineSize?: number; // size in bytes
  offlineBlobUrl?: string;
  offlineBlobUrls?: string[];
  isTempCached?: boolean;
  tempCachedAt?: number;
}

export interface OfflineFontAsset {
  placeholder: string;
  mimeType: string;
  data: ArrayBuffer;
}

export interface OfflineFontRecord {
  id: string;
  name: string;
  provider: FontProvider;
  category?: FontCategory;
  family?: string;
  cssUrl?: string;
  weights?: number[];
  description?: string;
  sampleText?: string;
  cssTemplate?: string;
  assets?: OfflineFontAsset[];
  // Legacy v1 fields
  data?: ArrayBuffer;
  mimeType?: string;
  size: number;
  savedAt: number;
}

export interface TypographySettings {
  bodyFontId: string;
  headingFontId: string;
  fontSize: number; // in pt/px (default 17)
  headingScale: number; // default 1.3
  lineHeight: number; // default 1.75
  letterSpacing: string; // default 'normal'
  paragraphSpacing: number; // in rem/px
  editorMaxWidth: 'normal' | 'wide' | 'full';
}

@Injectable({
  providedIn: 'root'
})
export class FontService {
  private offlineService = inject(OfflineService);
  private readonly TYPOGRAPHY_KEY = 'eloqui_typography_settings';
  private readonly TEMP_CACHED_KEY = 'eloqui_temp_cached_fonts';
  private readonly OFFLINE_FONTS_DB = 'EloquiFontsDB';
  private readonly OFFLINE_FONTS_DB_VERSION = 2;
  private readonly OFFLINE_FONTS_STORE = 'fonts';

  // Loaded fonts catalog
  readonly fonts = signal<FontItem[]>(this.getInitialFontCatalog());
  readonly selectedProviderFilter = signal<string>('all');
  readonly selectedCategoryFilter = signal<string>('all');
  readonly searchQuery = signal<string>('');
  readonly isDownloading = signal<boolean>(false);
  readonly downloadingFontId = signal<string | null>(null);
  readonly downloadProgress = signal<string>('');
  readonly downloadError = signal<string | null>(null);
  readonly remoteFetchStatus = signal<string | null>(null);

  // Active typography settings
  readonly settings = signal<TypographySettings>(this.loadTypographySettings());

  // Derived signals for editor styling
  readonly activeBodyFont = computed(() => {
    const id = this.settings().bodyFontId;
    return this.fonts().find(f => f.id === id) || this.fonts()[0];
  });

  readonly activeHeadingFont = computed(() => {
    const id = this.settings().headingFontId;
    return this.fonts().find(f => f.id === id) || this.activeBodyFont();
  });

  readonly activeFontFamily = computed(() => {
    const font = this.activeBodyFont();
    if (this.offlineService.isLowDataModeActive() && font && font.provider !== 'system' && !font.isOffline) {
      if (font.category === 'monospace') return "ui-monospace, 'Courier New', monospace";
      if (font.category === 'serif' || font.category === 'display') return "Georgia, 'Times New Roman', serif";
      return "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    }
    return font ? font.family : "'Merriweather', Georgia, serif";
  });

  readonly activeHeadingFontFamily = computed(() => {
    const font = this.activeHeadingFont();
    if (this.offlineService.isLowDataModeActive() && font && font.provider !== 'system' && !font.isOffline) {
      if (font.category === 'monospace') return "ui-monospace, 'Courier New', monospace";
      if (font.category === 'serif' || font.category === 'display') return "Georgia, 'Times New Roman', serif";
      return "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    }
    return font ? font.family : "'Merriweather', Georgia, serif";
  });

  readonly activeFontSize = computed(() => `${this.settings().fontSize}px`);
  readonly activeLineHeight = computed(() => `${this.settings().lineHeight}`);
  readonly activeLetterSpacing = computed(() => this.settings().letterSpacing);

  readonly filteredFonts = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const provider = this.selectedProviderFilter();
    const category = this.selectedCategoryFilter();

    return this.fonts().filter(font => {
      const matchesQuery = !query ||
        font.name.toLowerCase().includes(query) ||
        font.family.toLowerCase().includes(query) ||
        font.description.toLowerCase().includes(query);

      const matchesProvider = provider === 'all' || font.provider === provider;
      const matchesCategory = category === 'all' || font.category === category;

      return matchesQuery && matchesProvider && matchesCategory;
    });
  });

  readonly offlineFontsList = computed(() => {
    return this.fonts().filter(f => f.isOffline);
  });

  readonly tempCachedFontsList = computed(() => {
    return this.fonts().filter(f => f.isTempCached && !f.isOffline);
  });

  readonly totalOfflineStorageBytes = computed(() => {
    return this.fonts().reduce((acc, f) => acc + (f.offlineSize || 0), 0);
  });

  private db: IDBDatabase | null = null;
  private dbInitPromise: Promise<void> | null = null;

  constructor() {
    this.loadTempCachedFonts();
    this.initDatabase().then(() => {
      void this.loadSavedOfflineFonts();
    });

    // Ensure active body and heading fonts are loaded into the page (or deferred while Low-Data Mode is active)
    effect(() => {
      const lowData = this.offlineService.isLowDataModeActive();
      const bodyFont = this.activeBodyFont();
      const headingFont = this.activeHeadingFont();
      if (!lowData || bodyFont?.isOffline) {
        this.ensureFontLoaded(bodyFont);
      }
      if (headingFont && headingFont.id !== bodyFont?.id && (!lowData || headingFont.isOffline)) {
        this.ensureFontLoaded(headingFont);
      }
    });
  }

  // --- IndexedDB for Permanent Offline Fonts ---

  private initDatabase(): Promise<void> {
    if (this.db) return Promise.resolve();
    if (this.dbInitPromise) return this.dbInitPromise;

    this.dbInitPromise = new Promise((resolve) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        resolve();
        return;
      }
      try {
        const req = indexedDB.open(this.OFFLINE_FONTS_DB, this.OFFLINE_FONTS_DB_VERSION);
        req.onupgradeneeded = (e: any) => {
          const db: IDBDatabase = e.target.result;
          if (!db.objectStoreNames.contains(this.OFFLINE_FONTS_STORE)) {
            db.createObjectStore(this.OFFLINE_FONTS_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          this.db = req.result;
          this.db.onclose = () => {
            this.db = null;
            this.dbInitPromise = null;
          };
          resolve();
        };
        req.onerror = () => {
          console.warn('Failed to open IndexedDB for offline fonts');
          this.dbInitPromise = null;
          resolve();
        };
      } catch (err) {
        console.warn('IndexedDB unavailable for offline fonts:', err);
        this.dbInitPromise = null;
        resolve();
      }
    });

    return this.dbInitPromise;
  }

  private async loadSavedOfflineFonts(): Promise<void> {
    if (!this.db) return;
    try {
      const storedRecords: OfflineFontRecord[] = await new Promise((resolve, reject) => {
        const tx = this.db!.transaction([this.OFFLINE_FONTS_STORE], 'readonly');
        const store = tx.objectStore(this.OFFLINE_FONTS_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result || []) as OfflineFontRecord[]);
        req.onerror = () => reject(req.error);
      });

      if (storedRecords.length === 0) return;

      const offlineMap = new Map<string, OfflineFontRecord>(storedRecords.map(r => [r.id, r]));
      const existingIds = new Set<string>();
      const appliedState = new Map<string, { blobUrl: string; blobUrls: string[]; size: number }>();

      const applyRecord = (record: OfflineFontRecord, familyCss: string, weights: number[]) => {
        const materialized = this.materializeOfflineRecord(record, familyCss, weights);
        if (materialized) {
          appliedState.set(record.id, materialized);
          const remoteLink = document.getElementById(`font-link-${record.id}`);
          if (remoteLink) remoteLink.remove();
        }
      };

      this.fonts.update(currentFonts => {
        const updated = currentFonts.map(f => {
          existingIds.add(f.id);
          const saved = offlineMap.get(f.id);
          if (!saved) return f;
          applyRecord(saved, f.family, f.weights);
          const info = appliedState.get(f.id);
          if (!info) return f;
          return {
            ...f,
            isOffline: true,
            offlineSize: info.size,
            offlineBlobUrl: info.blobUrl,
            offlineBlobUrls: info.blobUrls
          };
        });

        // Also restore extended, searched, or custom fonts that were saved offline
        const extraRestored: FontItem[] = [];
        for (const saved of storedRecords) {
          if (existingIds.has(saved.id)) continue;
          const familyCss = saved.family || `'${this.extractPrimaryFamilyName('', saved.name)}', serif`;
          const weights = Array.isArray(saved.weights) && saved.weights.length > 0 ? saved.weights : [400, 700];
          applyRecord(saved, familyCss, weights);
          const info = appliedState.get(saved.id);
          if (!info) continue;
          extraRestored.push({
            id: saved.id,
            name: saved.name,
            provider: saved.provider || 'custom',
            category: saved.category || 'serif',
            family: familyCss,
            cssUrl: saved.cssUrl,
            weights,
            description: saved.description || 'Saved offline typeface from IndexedDB.',
            sampleText: saved.sampleText || 'The quiet lantern flickered against the damp stone of the harbor.',
            isOffline: true,
            offlineSize: info.size,
            offlineBlobUrl: info.blobUrl,
            offlineBlobUrls: info.blobUrls
          });
        }

        return extraRestored.length > 0 ? [...extraRestored, ...updated] : updated;
      });
    } catch (err) {
      console.warn('Error loading offline fonts from IndexedDB', err);
    }
  }

  // --- Temporary Cache Management ---

  private loadTempCachedFonts(): void {
    try {
      const stored = localStorage.getItem(this.TEMP_CACHED_KEY);
      if (stored) {
        const ids: string[] = JSON.parse(stored);
        if (Array.isArray(ids)) {
          this.fonts.update(current => current.map(f => {
            if (ids.includes(f.id)) {
              this.ensureFontLoaded(f);
              return { ...f, isTempCached: true };
            }
            return f;
          }));
        }
      }
    } catch {}
  }

  private persistTempCachedIds(): void {
    try {
      const ids = this.fonts().filter(f => f.isTempCached).map(f => f.id);
      localStorage.setItem(this.TEMP_CACHED_KEY, JSON.stringify(ids));
    } catch {}
  }

  saveFontTemporaryCache(font: FontItem): void {
    this.ensureFontLoaded(font);
    this.fonts.update(all => all.map(f => {
      if (f.id === font.id) {
        return { ...f, isTempCached: true, tempCachedAt: Date.now() };
      }
      return f;
    }));
    this.persistTempCachedIds();
  }

  removeFontTemporaryCache(fontId: string): void {
    const linkEl = document.getElementById(`font-link-${fontId}`);
    if (linkEl) {
      linkEl.remove();
    }
    this.fonts.update(all => all.map(f => {
      if (f.id === fontId) {
        return { ...f, isTempCached: false, tempCachedAt: undefined };
      }
      return f;
    }));
    this.persistTempCachedIds();
  }

  clearAllTemporaryCaches(): void {
    for (const font of this.tempCachedFontsList()) {
      const linkEl = document.getElementById(`font-link-${font.id}`);
      if (linkEl) linkEl.remove();
    }
    this.fonts.update(all => all.map(f => ({ ...f, isTempCached: false, tempCachedAt: undefined })));
    try {
      localStorage.removeItem(this.TEMP_CACHED_KEY);
    } catch {}
  }

  // --- Typography Settings Persistence ---

  private loadTypographySettings(): TypographySettings {
    try {
      const stored = localStorage.getItem(this.TYPOGRAPHY_KEY);
      if (stored) {
        return {
          bodyFontId: 'merriweather',
          headingFontId: 'merriweather',
          fontSize: 17,
          headingScale: 1.3,
          lineHeight: 1.75,
          letterSpacing: 'normal',
          paragraphSpacing: 1.2,
          editorMaxWidth: 'normal',
          ...JSON.parse(stored)
        };
      }
    } catch {}
    return {
      bodyFontId: 'merriweather',
      headingFontId: 'merriweather',
      fontSize: 17,
      headingScale: 1.3,
      lineHeight: 1.75,
      letterSpacing: 'normal',
      paragraphSpacing: 1.2,
      editorMaxWidth: 'normal'
    };
  }

  updateTypographySettings(changes: Partial<TypographySettings>) {
    const updated = { ...this.settings(), ...changes };
    this.settings.set(updated);
    try {
      localStorage.setItem(this.TYPOGRAPHY_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save typography settings', e);
    }
  }

  setBodyFont(font: FontItem) {
    this.ensureFontLoaded(font);
    if (!font.isOffline) {
      this.saveFontTemporaryCache(font);
    }
    this.updateTypographySettings({ bodyFontId: font.id });
  }

  setHeadingFont(font: FontItem) {
    this.ensureFontLoaded(font);
    if (!font.isOffline) {
      this.saveFontTemporaryCache(font);
    }
    this.updateTypographySettings({ headingFontId: font.id });
  }

  setFontSize(size: number) {
    this.updateTypographySettings({ fontSize: Math.max(12, Math.min(32, size)) });
  }

  setLineHeight(height: number) {
    this.updateTypographySettings({ lineHeight: Math.max(1.2, Math.min(2.6, height)) });
  }

  // --- Dynamic Font Loading (Temp Cache & Injections) ---

  ensureFontLoaded(font: FontItem): void {
    if (!font || font.provider === 'system') return;

    // If already offline-injected in IndexedDB, no remote <link> is needed
    if (font.isOffline && (font.offlineBlobUrl || (font.offlineBlobUrls && font.offlineBlobUrls.length > 0))) {
      return;
    }

    // Skip remote font CSS network fetch when Low-Data Mode / Opera Data Saving is active
    if (this.offlineService.isLowDataModeActive()) return;

    const linkId = `font-link-${font.id}`;
    if (document.getElementById(linkId)) return;

    if (font.cssUrl) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href = font.cssUrl;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  }

  private extractPrimaryFamilyName(familyCss: string, fallbackName: string): string {
    const first = (familyCss || '').split(',')[0]?.trim() || '';
    const stripped = first.replace(/^['"]|['"]$/g, '').trim();
    return stripped || fallbackName.replace(/\s*\([^)]*\)\s*$/, '').trim();
  }

  private removeOfflineStyleTags(fontId: string, familyName?: string) {
    if (typeof document === 'undefined') return;
    const styleEl = document.getElementById(`font-offline-${fontId}`);
    if (styleEl) styleEl.remove();
    if (familyName) {
      const legacyId = `font-face-${familyName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
      const legacyEl = document.getElementById(legacyId);
      if (legacyEl) legacyEl.remove();
    }
  }

  private injectOfflineCss(fontId: string, cssText: string) {
    if (typeof document === 'undefined') return;
    this.removeOfflineStyleTags(fontId);
    const style = document.createElement('style');
    style.id = `font-offline-${fontId}`;
    style.textContent = cssText;
    document.head.appendChild(style);
  }

  private injectLegacySingleFontFace(
    fontId: string,
    fontFamily: string,
    fontUrl: string,
    weights: number[] = [400, 700],
    mimeType = 'font/woff2'
  ) {
    const fmt = this.mimeTypeToCssFormat(mimeType);
    let css = '';
    for (const w of weights) {
      css += `
        @font-face {
          font-family: '${fontFamily}';
          font-style: normal;
          font-weight: ${w};
          font-display: swap;
          src: url('${fontUrl}') format('${fmt}');
        }
      `;
    }
    this.injectOfflineCss(fontId, css);
  }

  private materializeOfflineRecord(
    record: OfflineFontRecord,
    familyCss: string,
    weights: number[]
  ): { blobUrl: string; blobUrls: string[]; size: number } | null {
    if (record.cssTemplate && Array.isArray(record.assets) && record.assets.length > 0) {
      let resolvedCss = record.cssTemplate;
      const blobUrls: string[] = [];
      let totalSize = 0;

      for (const asset of record.assets) {
        if (!asset?.data) continue;
        totalSize += asset.data.byteLength;
        const blobUrl = URL.createObjectURL(new Blob([asset.data], { type: asset.mimeType || 'font/woff2' }));
        blobUrls.push(blobUrl);
        resolvedCss = resolvedCss.split(asset.placeholder).join(blobUrl);
      }

      if (blobUrls.length === 0) return null;
      this.injectOfflineCss(record.id, resolvedCss);
      return {
        blobUrl: blobUrls[0],
        blobUrls,
        size: record.size || totalSize
      };
    }

    if (record.data && record.data.byteLength > 0) {
      const mimeType = record.mimeType || 'font/woff2';
      const blobUrl = URL.createObjectURL(new Blob([record.data], { type: mimeType }));
      if (mimeType === 'text/css') {
        const cssText = new TextDecoder().decode(record.data);
        this.injectOfflineCss(record.id, cssText);
      } else {
        const primaryFamily = this.extractPrimaryFamilyName(familyCss, record.name);
        this.injectLegacySingleFontFace(record.id, primaryFamily, blobUrl, weights, mimeType);
      }
      return {
        blobUrl,
        blobUrls: [blobUrl],
        size: record.size || record.data.byteLength
      };
    }

    return null;
  }

  private mimeTypeToCssFormat(mimeType: string, url = ''): string {
    const lower = `${mimeType} ${url}`.toLowerCase();
    if (lower.includes('woff2')) return 'woff2';
    if (lower.includes('woff')) return 'woff';
    if (lower.includes('ttf') || lower.includes('truetype')) return 'truetype';
    if (lower.includes('otf') || lower.includes('opentype')) return 'opentype';
    return 'woff2';
  }

  private inferMimeTypeFromUrl(url: string, contentType?: string | null): string {
    const cleanCt = (contentType || '').split(';')[0].trim().toLowerCase();
    if (cleanCt && cleanCt !== 'application/octet-stream' && cleanCt !== 'binary/octet-stream') {
      return cleanCt;
    }
    const cleanUrl = url.split('?')[0].split('#')[0].toLowerCase();
    if (cleanUrl.endsWith('.woff2')) return 'font/woff2';
    if (cleanUrl.endsWith('.woff')) return 'font/woff';
    if (cleanUrl.endsWith('.ttf')) return 'font/ttf';
    if (cleanUrl.endsWith('.otf')) return 'font/otf';
    return 'font/woff2';
  }

  private notifySwExplicitDownload(): void {
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'ALLOW_EXPLICIT_FONT_DOWNLOAD',
          durationMs: 25000
        });
      }
    } catch {}
  }

  // --- Permanent Offline Font Download Engine ---

  clearDownloadError(): void {
    this.downloadError.set(null);
  }

  async saveFontOffline(font: FontItem): Promise<void> {
    if (font.provider === 'system') {
      return;
    }

    this.downloadError.set(null);
    this.isDownloading.set(true);
    this.downloadingFontId.set(font.id);
    this.downloadProgress.set(`Downloading ${font.name} for permanent offline use...`);

    try {
      if (!font.cssUrl) {
        throw new Error(`No stylesheet URL configured for ${font.name}.`);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Your device appears to be offline. Reconnect briefly to download this typeface.');
      }

      this.notifySwExplicitDownload();

      const primaryFamily = this.extractPrimaryFamilyName(font.family, font.name);
      const isDirectBinary = /\.(woff2?|ttf|otf)(\?.*)?$/i.test(font.cssUrl);

      let cssTemplate = '';
      const assets: OfflineFontAsset[] = [];
      let totalBinaryBytes = 0;

      if (isDirectBinary) {
        const fontRes = await fetch(font.cssUrl);
        if (!fontRes.ok) throw new Error(`HTTP ${fontRes.status} fetching font file`);
        const buf = await fontRes.arrayBuffer();
        if (!buf.byteLength) throw new Error('Downloaded font binary was empty');
        const mimeType = this.inferMimeTypeFromUrl(font.cssUrl, fontRes.headers.get('content-type'));
        const fmt = this.mimeTypeToCssFormat(mimeType, font.cssUrl);
        const placeholder = '__ELOQUI_FONT_0__';
        assets.push({ placeholder, mimeType, data: buf });
        totalBinaryBytes = buf.byteLength;
        cssTemplate = this.fontsToSingleFamilyTemplate(primaryFamily, placeholder, fmt, font.weights);
      } else {
        let cssRes = await fetch(font.cssUrl);
        if (!cssRes.ok) throw new Error(`HTTP ${cssRes.status} fetching font stylesheet`);
        let cssText = await cssRes.text();

        if (
          cssText.includes('Skipped remote font fetch') ||
          cssText.includes('Font offline fallback')
        ) {
          throw new Error('Low-Data Mode or offline cache blocked stylesheet download. Please retry.');
        }

        // Follow single @import url(...) if stylesheet delegates to another CSS file
        if (!/@font-face\s*\{/i.test(cssText)) {
          const importMatch = cssText.match(/@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)/i);
          if (importMatch?.[1]) {
            const resolvedImport = new URL(importMatch[1], font.cssUrl).href;
            cssRes = await fetch(resolvedImport);
            if (!cssRes.ok) throw new Error(`HTTP ${cssRes.status} fetching imported font CSS`);
            cssText = await cssRes.text();
          }
        }

        const blockRegex = /(?:\/\*\s*([^*]+?)\s*\*\/\s*)?@font-face\s*\{([^}]+)\}/gi;
        const parsedBlocks: Array<{ comment: string; body: string }> = [];
        let match: RegExpExecArray | null;
        while ((match = blockRegex.exec(cssText)) !== null) {
          parsedBlocks.push({
            comment: (match[1] || '').trim(),
            body: match[2]
          });
        }

        if (parsedBlocks.length === 0) {
          throw new Error(`No @font-face rules found for ${font.name}.`);
        }

        // Keep Latin/default blocks (avoid downloading 25+ unused Cyrillic/Greek/Vietnamese subsets when Latin exists)
        const latinCompatible = parsedBlocks.filter(b => {
          if (!b.comment) return true;
          if (/^latin(-ext)?$/i.test(b.comment)) return true;
          return /unicode-range\s*:[^;]*(U\+0000|U\+0020|U\+0100)/i.test(b.body);
        });
        const selectedBlocks = latinCompatible.length > 0 ? latinCompatible : parsedBlocks;

        const urlToPlaceholder = new Map<string, { placeholder: string; format: string }>();
        const rewrittenBlocks: string[] = [];

        for (const block of selectedBlocks) {
          let newBody = block.body;
          const srcMatch = newBody.match(/src\s*:([^;]+);/i);
          if (!srcMatch) continue;

          const srcVal = srcMatch[1];
          const urlEntryRegex = /url\(\s*['"]?([^'")]+)['"]?\s*\)(?:\s*format\(\s*['"]?([^'")]+)['"]?\s*\))?/gi;
          const candidates: Array<{ rawUrl: string; resolvedUrl: string; format: string; isData: boolean }> = [];
          let uMatch: RegExpExecArray | null;
          while ((uMatch = urlEntryRegex.exec(srcVal)) !== null) {
            const rawUrl = uMatch[1].trim();
            const fmtHint = (uMatch[2] || '').trim().toLowerCase();
            if (rawUrl.startsWith('data:')) {
              candidates.push({ rawUrl, resolvedUrl: rawUrl, format: fmtHint || 'woff2', isData: true });
            } else {
              const resolvedUrl = new URL(rawUrl, font.cssUrl).href;
              const inferredFmt = fmtHint || this.mimeTypeToCssFormat('', resolvedUrl);
              candidates.push({ rawUrl, resolvedUrl, format: inferredFmt, isData: false });
            }
          }

          if (candidates.length === 0) continue;

          // Prefer modern compact WOFF2 over redundant WOFF/TTF fallbacks when present in the same src list
          const woff2Only = candidates.filter(c => c.format === 'woff2' || /\.woff2(\?|$)/i.test(c.resolvedUrl));
          const chosen = woff2Only.length > 0 ? woff2Only : [candidates[0]];

          const rewrittenSrcParts: string[] = [];
          for (const entry of chosen) {
            if (entry.isData) {
              rewrittenSrcParts.push(`url('${entry.rawUrl}') format('${entry.format}')`);
            } else {
              let ref = urlToPlaceholder.get(entry.resolvedUrl);
              if (!ref) {
                const placeholder = `__ELOQUI_FONT_${urlToPlaceholder.size}__`;
                ref = { placeholder, format: entry.format };
                urlToPlaceholder.set(entry.resolvedUrl, ref);
              }
              rewrittenSrcParts.push(`url('${ref.placeholder}') format('${ref.format}')`);
            }
          }

          newBody = newBody.replace(srcMatch[0], `src: ${rewrittenSrcParts.join(', ')};`);
          rewrittenBlocks.push(`@font-face {\n${newBody.trim()}\n}`);
        }

        if (rewrittenBlocks.length === 0) {
          throw new Error(`Could not extract downloadable font files for ${font.name}.`);
        }

        cssTemplate = rewrittenBlocks.join('\n');

        const urlEntries = Array.from(urlToPlaceholder.entries());
        let completed = 0;
        const batchSize = 4;

        for (let i = 0; i < urlEntries.length; i += batchSize) {
          const batch = urlEntries.slice(i, i + batchSize);
          const downloadedBatch = await Promise.all(
            batch.map(async ([assetUrl, ref]) => {
              const fontRes = await fetch(assetUrl);
              if (!fontRes.ok) {
                throw new Error(`HTTP ${fontRes.status} fetching font binary`);
              }
              const data = await fontRes.arrayBuffer();
              if (!data || data.byteLength === 0) {
                throw new Error('Downloaded font binary was empty');
              }
              const mimeType = this.inferMimeTypeFromUrl(assetUrl, fontRes.headers.get('content-type'));
              completed += 1;
              this.downloadProgress.set(
                `Downloading ${font.name} (${completed}/${urlEntries.length} files)...`
              );
              return {
                placeholder: ref.placeholder,
                mimeType,
                data
              } as OfflineFontAsset;
            })
          );
          for (const item of downloadedBatch) {
            totalBinaryBytes += item.data.byteLength;
            assets.push(item);
          }
        }
      }

      if (assets.length === 0 && !cssTemplate.includes('data:')) {
        throw new Error('Could not parse font binary for offline caching');
      }

      // 2. Save complete offline font bundle in IndexedDB
      await this.initDatabase();
      if (!this.db) {
        throw new Error('Browser IndexedDB storage is unavailable (check Private Browsing or storage permissions).');
      }

      const record: OfflineFontRecord = {
        id: font.id,
        name: font.name,
        provider: font.provider,
        category: font.category,
        family: font.family,
        cssUrl: font.cssUrl,
        weights: font.weights,
        description: font.description,
        sampleText: font.sampleText,
        cssTemplate,
        assets,
        size: totalBinaryBytes,
        savedAt: Date.now()
      };

      await new Promise<void>((resolve, reject) => {
        const tx = this.db!.transaction([this.OFFLINE_FONTS_STORE], 'readwrite');
        const store = tx.objectStore(this.OFFLINE_FONTS_STORE);
        const req = store.put(record);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error || new Error('IndexedDB write failed'));
      });

      // 3. Revoke any old blob URLs for this font, remove remote CDN <link>, and inject complete offline @font-face CSS
      for (const oldUrl of font.offlineBlobUrls || []) {
        URL.revokeObjectURL(oldUrl);
      }
      if (font.offlineBlobUrl && !font.offlineBlobUrls?.includes(font.offlineBlobUrl)) {
        URL.revokeObjectURL(font.offlineBlobUrl);
      }
      const remoteLink = document.getElementById(`font-link-${font.id}`);
      if (remoteLink) remoteLink.remove();

      const materialized = this.materializeOfflineRecord(record, font.family, font.weights);
      if (!materialized) {
        throw new Error('Failed to inject downloaded font stylesheet');
      }

      // 4. Update font state
      this.fonts.update(all => all.map(f => {
        if (f.id === font.id) {
          return {
            ...f,
            isOffline: true,
            offlineSize: totalBinaryBytes,
            offlineBlobUrl: materialized.blobUrl,
            offlineBlobUrls: materialized.blobUrls
          };
        }
        return f;
      }));

      const summary = `Saved ${font.name} permanently (${(totalBinaryBytes / 1024).toFixed(1)} KB, ${assets.length} file${assets.length === 1 ? '' : 's'})!`;
      this.downloadProgress.set(summary);
      this.remoteFetchStatus.set(summary);
      setTimeout(() => {
        if (this.remoteFetchStatus() === summary) {
          this.remoteFetchStatus.set(null);
        }
      }, 3500);
      this.isDownloading.set(false);
      this.downloadingFontId.set(null);
    } catch (err: any) {
      const msg = err?.message || 'Unable to download font for offline use';
      console.error('Failed to download font offline', err);
      this.downloadError.set(`${font.name}: ${msg}`);
      this.downloadProgress.set(`Failed: ${msg}`);
      this.isDownloading.set(false);
      this.downloadingFontId.set(null);
      throw err;
    }
  }

  private fontsToSingleFamilyTemplate(
    fontFamily: string,
    placeholder: string,
    fmt: string,
    weights: number[]
  ): string {
    return weights
      .map(
        w => `
        @font-face {
          font-family: '${fontFamily}';
          font-style: normal;
          font-weight: ${w};
          font-display: swap;
          src: url('${placeholder}') format('${fmt}');
        }
      `
      )
      .join('\n');
  }

  async removeFontOffline(fontId: string): Promise<void> {
    await this.initDatabase();
    try {
      if (this.db) {
        await new Promise<void>((resolve, reject) => {
          const tx = this.db!.transaction([this.OFFLINE_FONTS_STORE], 'readwrite');
          const store = tx.objectStore(this.OFFLINE_FONTS_STORE);
          const req = store.delete(fontId);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      }

      const target = this.fonts().find(f => f.id === fontId);
      const primaryFamily = target ? this.extractPrimaryFamilyName(target.family, target.name) : undefined;
      this.removeOfflineStyleTags(fontId, primaryFamily);

      this.fonts.update(all => all.map(f => {
        if (f.id === fontId) {
          for (const url of f.offlineBlobUrls || []) {
            URL.revokeObjectURL(url);
          }
          if (f.offlineBlobUrl && !f.offlineBlobUrls?.includes(f.offlineBlobUrl)) {
            URL.revokeObjectURL(f.offlineBlobUrl);
          }
          return {
            ...f,
            isOffline: false,
            offlineSize: undefined,
            offlineBlobUrl: undefined,
            offlineBlobUrls: undefined
          };
        }
        return f;
      }));
    } catch (err) {
      console.warn('Error removing offline font', err);
    }
  }

  // Add custom user web font
  addCustomFont(name: string, cssUrl: string, category: FontCategory = 'serif') {
    const id = `custom-${Date.now()}`;
    const newFont: FontItem = {
      id,
      name,
      provider: 'custom',
      category,
      family: `'${name}', sans-serif`,
      cssUrl,
      weights: [400, 700],
      description: 'Custom user web font from URL'
    };

    this.ensureFontLoaded(newFont);
    this.saveFontTemporaryCache(newFont);
    this.fonts.update(all => [newFont, ...all]);
    this.setBodyFont(newFont);
  }

  // --- Dynamic Remote List Loader from Multiple Sites ---

  loadRemoteListFromProvider(provider: FontProvider): number {
    const existingIds = new Set(this.fonts().map(f => f.id));
    let newFonts: FontItem[] = [];

    if (provider === 'google') {
      newFonts = this.getExtendedGoogleFonts().filter(f => !existingIds.has(f.id));
    } else if (provider === 'bunny') {
      newFonts = this.getExtendedBunnyFonts().filter(f => !existingIds.has(f.id));
    } else if (provider === 'fontshare') {
      newFonts = this.getExtendedFontshareFonts().filter(f => !existingIds.has(f.id));
    } else if (provider === 'fontsource') {
      newFonts = this.getExtendedFontsourceFonts().filter(f => !existingIds.has(f.id));
    } else if (provider === 'system') {
      newFonts = this.getExtendedSystemFonts().filter(f => !existingIds.has(f.id));
    }

    if (newFonts.length > 0) {
      this.fonts.update(all => [...all, ...newFonts]);
      this.remoteFetchStatus.set(`Loaded ${newFonts.length} remote typefaces from ${provider.toUpperCase()}`);
      setTimeout(() => this.remoteFetchStatus.set(null), 3500);
    } else {
      this.remoteFetchStatus.set(`All available fonts from ${provider.toUpperCase()} are already loaded!`);
      setTimeout(() => this.remoteFetchStatus.set(null), 3000);
    }

    return newFonts.length;
  }

  // Query local system fonts via Chrome / Chromium Font Access API
  async queryLocalSystemFonts(): Promise<number> {
    if (typeof window === 'undefined') return 0;
    try {
      if ('queryLocalFonts' in window && typeof (window as any).queryLocalFonts === 'function') {
        const availableFonts: any[] = await (window as any).queryLocalFonts();
        const familyNames = Array.from(new Set(availableFonts.map(f => f.family))).slice(0, 30);
        
        const existingIds = new Set(this.fonts().map(f => f.id));
        const systemFontsToAdd: FontItem[] = [];

        for (const family of familyNames) {
          const id = `sys-${family.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
          if (!existingIds.has(id)) {
            systemFontsToAdd.push({
              id,
              name: family,
              provider: 'system',
              category: 'sans-serif',
              family: `'${family}', system-ui, sans-serif`,
              weights: [400, 700],
              description: 'Local operating system typeface discovered on device.',
              sampleText: 'Discovered natively via OS Font Access API.'
            });
          }
        }

        if (systemFontsToAdd.length > 0) {
          this.fonts.update(all => [...all, ...systemFontsToAdd]);
          this.remoteFetchStatus.set(`Discovered ${systemFontsToAdd.length} local system fonts!`);
          setTimeout(() => this.remoteFetchStatus.set(null), 3500);
          return systemFontsToAdd.length;
        }
      }
    } catch (err: any) {
      console.info('Local font query permission not granted or unsupported', err);
    }
    return 0;
  }

  // Dynamically load any Google font by name
  loadGoogleFontByName(fontName: string, category: FontCategory = 'serif'): FontItem {
    const formattedFamily = fontName.trim().replace(/\s+/g, '+');
    const cleanId = `gfont-${fontName.trim().toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

    // Check if already in catalog
    const existing = this.fonts().find(f => f.id === cleanId || f.name.toLowerCase() === fontName.trim().toLowerCase());
    if (existing) {
      this.ensureFontLoaded(existing);
      this.saveFontTemporaryCache(existing);
      return existing;
    }

    const newFont: FontItem = {
      id: cleanId,
      name: fontName.trim(),
      provider: 'google',
      category,
      family: `'${fontName.trim()}', sans-serif`,
      cssUrl: `https://fonts.googleapis.com/css2?family=${formattedFamily}:ital,wght@0,400;0,600;0,700;1,400&display=swap`,
      weights: [400, 600, 700],
      description: `Remotely requested Google Font: ${fontName.trim()}`,
      sampleText: 'The morning mist hovered quietly above the winding river stones.',
      isTempCached: true
    };

    this.ensureFontLoaded(newFont);
    this.fonts.update(all => [newFont, ...all]);
    this.persistTempCachedIds();
    return newFont;
  }

  // --- Initial & Extended Catalogs ---

  private getInitialFontCatalog(): FontItem[] {
    return [
      // 1. Google Fonts - Literary & Editorial Classics
      {
        id: 'merriweather',
        name: 'Merriweather',
        provider: 'google',
        category: 'serif',
        family: "'Merriweather', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Merriweather:ital,wght@0,300;0,400;0,700;1,300;1,400&display=swap',
        weights: [300, 400, 700],
        description: 'Warm, highly readable editorial serif optimized for long prose and novels.',
        sampleText: 'The quiet lantern flickered against the damp stone of the harbor.'
      },
      {
        id: 'inter',
        name: 'Inter',
        provider: 'google',
        category: 'sans-serif',
        family: "'Inter', system-ui, -apple-system, sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap',
        weights: [300, 400, 500, 600, 700],
        description: 'Crisp, contemporary geometric sans-serif engineered for digital screens.',
        sampleText: 'Observation without judgment is the highest form of human intelligence.'
      },
      {
        id: 'eb-garamond',
        name: 'EB Garamond',
        provider: 'google',
        category: 'serif',
        family: "'EB Garamond', Garamond, Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&display=swap',
        weights: [400, 600, 700],
        description: 'Classical renaissance humanist typeface faithful to Claude Garamont’s 1592 specimen.',
        sampleText: 'In the twilight of the grand library, illuminated manuscripts slumbered.'
      },
      {
        id: 'playfair-display',
        name: 'Playfair Display',
        provider: 'google',
        category: 'display',
        family: "'Playfair Display', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;0,900;1,400;1,700&display=swap',
        weights: [400, 700, 900],
        description: 'High-contrast transitional serif influenced by John Baskerville with dramatic flair.',
        sampleText: 'A Symphony of Midnight Shadows & Velvet Elegance'
      },
      {
        id: 'lora',
        name: 'Lora',
        provider: 'google',
        category: 'serif',
        family: "'Lora', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400;1,600&display=swap',
        weights: [400, 600],
        description: 'Contemporary serif with calligraphic roots, perfect for storytelling and fiction.',
        sampleText: 'She stepped into the mist, knowing there was no return across the valley.'
      },
      {
        id: 'cormorant-garamond',
        name: 'Cormorant Garamond',
        provider: 'google',
        category: 'serif',
        family: "'Cormorant Garamond', serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&display=swap',
        weights: [400, 600, 700],
        description: 'Extravagant, delicate traditional serif featuring razor-sharp serifs and historical poise.',
        sampleText: 'The chronicles of the old empire were etched in moonstone.'
      },
      {
        id: 'fira-code',
        name: 'Fira Code',
        provider: 'google',
        category: 'monospace',
        family: "'Fira Code', monospace",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;700&display=swap',
        weights: [400, 500, 700],
        description: 'Monospaced font with programming ligatures for technical essays and code blocks.',
        sampleText: 'const sovereignVault = await crypto.encryptText(manuscript);'
      },
      {
        id: 'cinzel',
        name: 'Cinzel',
        provider: 'google',
        category: 'display',
        family: "'Cinzel', serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700;900&display=swap',
        weights: [400, 700, 900],
        description: 'Inspired by first-century Roman inscriptions, ideal for fantasy, mythology, and titles.',
        sampleText: 'LEGENDS OF THE OBSIDIAN THRONE'
      },
      {
        id: 'source-serif',
        name: 'Source Serif 4',
        provider: 'google',
        category: 'serif',
        family: "'Source Serif 4', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap',
        weights: [400, 600],
        description: 'Versatile academic and literary reading face designed by Frank Grießhammer for Adobe.',
        sampleText: 'Quantitative linguistic analysis reveals distinctive narrative cadence.'
      },

      // 2. Bunny Fonts (GDPR Privacy-First European Mirrors)
      {
        id: 'bunny-alegreya',
        name: 'Alegreya (Bunny)',
        provider: 'bunny',
        category: 'serif',
        family: "'Alegreya', Georgia, serif",
        cssUrl: 'https://fonts.bunny.net/css?family=alegreya:400,400i,700,700i',
        weights: [400, 700],
        description: 'Voted one of the top ten "Fonts of the Decade" for literature and long texts.',
        sampleText: 'The traveler opened his worn notebook as rain tapped on the attic window.'
      },
      {
        id: 'bunny-crimson-pro',
        name: 'Crimson Pro (Bunny)',
        provider: 'bunny',
        category: 'serif',
        family: "'Crimson Pro', Georgia, serif",
        cssUrl: 'https://fonts.bunny.net/css?family=crimson-pro:400,400i,600,700',
        weights: [400, 600, 700],
        description: 'Book production typeface inspired by the works of Jan Tschichold.',
        sampleText: 'Words carved into ancient vellum withstand the decay of centuries.'
      },
      {
        id: 'bunny-bitter',
        name: 'Bitter (Bunny)',
        provider: 'bunny',
        category: 'serif',
        family: "'Bitter', serif",
        cssUrl: 'https://fonts.bunny.net/css?family=bitter:400,500,700',
        weights: [400, 500, 700],
        description: 'Slab-serif specially designed for comfortable reading on screens of any density.',
        sampleText: 'Clear contrasts maintain effortless legibility across all chapters.'
      },
      {
        id: 'bunny-dm-sans',
        name: 'DM Sans (Bunny)',
        provider: 'bunny',
        category: 'sans-serif',
        family: "'DM Sans', sans-serif",
        cssUrl: 'https://fonts.bunny.net/css?family=dm-sans:400,500,700',
        weights: [400, 500, 700],
        description: 'Clean, low-contrast geometric sans font suitable for modern screenplays and non-fiction.',
        sampleText: 'Clarity is the companion of deliberate contemplation.'
      },

      // 3. Fontshare (Modern Independent Typography)
      {
        id: 'fontshare-satoshi',
        name: 'Satoshi (Fontshare)',
        provider: 'fontshare',
        category: 'sans-serif',
        family: "'Satoshi', sans-serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700&display=swap',
        weights: [400, 500, 700],
        description: 'Modernist neo-grotesque sans inspired by classic Swiss rational design.',
        sampleText: 'Precision and restraint embody the core tenets of modern literature.'
      },
      {
        id: 'fontshare-general-sans',
        name: 'General Sans (Fontshare)',
        provider: 'fontshare',
        category: 'sans-serif',
        family: "'General Sans', sans-serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600,700&display=swap',
        weights: [400, 500, 600, 700],
        description: 'Versatile corporate and literary sans with crisp ink-traps and humanist curves.',
        sampleText: 'Designing with intention eliminates unnecessary visual friction.'
      },

      // 4. System Safe Fonts (Always 100% Offline with Zero Downloads)
      {
        id: 'system-georgia',
        name: 'Georgia (System)',
        provider: 'system',
        category: 'serif',
        family: "Georgia, 'Times New Roman', serif",
        weights: [400, 700],
        description: 'Universal system serif by Matthew Carter, found on virtually every device on Earth.',
        sampleText: 'Native serif elegance without a single kilobyte downloaded over the wire.'
      },
      {
        id: 'system-palatino',
        name: 'Palatino / Book Antiqua',
        provider: 'system',
        category: 'serif',
        family: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
        weights: [400, 700],
        description: 'Hermann Zapf’s legendary typeface inspired by Italian Renaissance calligraphy.',
        sampleText: 'Classic proportions offer effortless rhythm during long evening writing sessions.'
      },
      {
        id: 'system-sans',
        name: 'System Native UI Sans',
        provider: 'system',
        category: 'sans-serif',
        family: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        weights: [400, 600, 700],
        description: 'Uses your OS hardware typeface: San Francisco on Apple, Segoe on Windows, Roboto on Android.',
        sampleText: 'Instant zero-latency rendering with full native operating system acceleration.'
      }
    ];
  }

  private getExtendedGoogleFonts(): FontItem[] {
    return [
      {
        id: 'google-spectral',
        name: 'Spectral',
        provider: 'google',
        category: 'serif',
        family: "'Spectral', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,300;0,400;0,600;0,700;1,400&display=swap',
        weights: [300, 400, 600, 700],
        description: 'Designed by Production Type exclusively for digital reading environments and rich documents.',
        sampleText: 'The silver moon illuminated the winding mountain path through the pines.'
      },
      {
        id: 'google-caveat',
        name: 'Caveat (Handwriting)',
        provider: 'google',
        category: 'handwriting',
        family: "'Caveat', cursive",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Caveat:wght@400;600;700&display=swap',
        weights: [400, 600, 700],
        description: 'Charming handwritten typeface ideal for personal author diaries, annotations, and notes.',
        sampleText: 'Dear journal, today the unexpected journey finally began under grey skies...'
      },
      {
        id: 'google-space-grotesk',
        name: 'Space Grotesk',
        provider: 'google',
        category: 'sans-serif',
        family: "'Space Grotesk', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap',
        weights: [400, 500, 700],
        description: 'Proportional sci-fi sans typeface based on Colophon Foundry’s Space Mono.',
        sampleText: 'Sub-orbital transmission received at 04:00 hours UTC.'
      },
      {
        id: 'google-oswald',
        name: 'Oswald',
        provider: 'google',
        category: 'display',
        family: "'Oswald', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Oswald:wght@400;600;700&display=swap',
        weights: [400, 600, 700],
        description: 'Reworking of classic gothic alternate styles, strong and condensed for dramatic chapter titles.',
        sampleText: 'THE CHRONICLES OF REDEMPTION'
      },
      {
        id: 'google-libre-baskerville',
        name: 'Libre Baskerville',
        provider: 'google',
        category: 'serif',
        family: "'Libre Baskerville', serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&display=swap',
        weights: [400, 700],
        description: 'Traditional American Type Founder Baskerville variant optimized for on-screen reading.',
        sampleText: 'No person could foresee the storm brewing upon the northern horizon.'
      },
      {
        id: 'google-montserrat',
        name: 'Montserrat',
        provider: 'google',
        category: 'sans-serif',
        family: "'Montserrat', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,500;0,700;1,400&display=swap',
        weights: [400, 500, 700],
        description: 'Geometric sans-serif inspired by the old posters and signs in the Montserrat neighborhood.',
        sampleText: 'Metropolitan streets glowed amber beneath vintage incandescent lamps.'
      },
      {
        id: 'google-cinzel-decorative',
        name: 'Cinzel Decorative',
        provider: 'google',
        category: 'display',
        family: "'Cinzel Decorative', serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@400;700;900&display=swap',
        weights: [400, 700, 900],
        description: 'Ornate swashes and classical flourishes for epic fantasy and mythological novels.',
        sampleText: 'REALMS OF THE ANCIENT VALKYRIES'
      },
      {
        id: 'google-roboto',
        name: 'Roboto',
        provider: 'google',
        category: 'sans-serif',
        family: "'Roboto', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,300;0,400;0,500;0,700;1,400&display=swap',
        weights: [300, 400, 500, 700],
        description: 'Dual nature geometric neo-grotesque with open curves and natural reading rhythm.',
        sampleText: 'Clear structural hierarchy enables deep reading comprehension.'
      },
      {
        id: 'google-newsreader',
        name: 'Newsreader',
        provider: 'google',
        category: 'serif',
        family: "'Newsreader', Georgia, serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&display=swap',
        weights: [400, 600],
        description: 'Production Type serif crafted for continuous reading in editorial publications.',
        sampleText: 'Investigations revealed deeper currents moving beneath the diplomatic surface.'
      },
      {
        id: 'google-nunito',
        name: 'Nunito',
        provider: 'google',
        category: 'sans-serif',
        family: "'Nunito', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Nunito:ital,wght@0,400;0,600;0,700;1,400&display=swap',
        weights: [400, 600, 700],
        description: 'Well-balanced rounded terminal sans typeface with friendly, approachable cadence.',
        sampleText: 'Gentle morning breezes carried the scent of wildflowers into the study.'
      }
    ];
  }

  private getExtendedBunnyFonts(): FontItem[] {
    return [
      {
        id: 'bunny-jetbrains-mono',
        name: 'JetBrains Mono (Bunny)',
        provider: 'bunny',
        category: 'monospace',
        family: "'JetBrains Mono', monospace",
        cssUrl: 'https://fonts.bunny.net/css?family=jetbrains-mono:400,500,700',
        weights: [400, 500, 700],
        description: 'Developer favorite monospaced font with increased letter heights and clear punctuation.',
        sampleText: 'git commit -m "feat(manuscript): completed chapter twelve"'
      },
      {
        id: 'bunny-syne',
        name: 'Syne (Bunny)',
        provider: 'bunny',
        category: 'display',
        family: "'Syne', sans-serif",
        cssUrl: 'https://fonts.bunny.net/css?family=syne:400,700,800',
        weights: [400, 700, 800],
        description: 'Avant-garde Parisian design typeface with eccentric artistic proportions.',
        sampleText: 'AVANT-GARDE ARCHIVE // EDITION ZERO'
      },
      {
        id: 'bunny-plus-jakarta',
        name: 'Plus Jakarta Sans (Bunny)',
        provider: 'bunny',
        category: 'sans-serif',
        family: "'Plus Jakarta Sans', sans-serif",
        cssUrl: 'https://fonts.bunny.net/css?family=plus-jakarta-sans:400,500,600,700',
        weights: [400, 500, 600, 700],
        description: 'Fresh geometric sans with clean lines and high screen legibility.',
        sampleText: 'Modern prose thrives on balanced typographic rhythm.'
      },
      {
        id: 'bunny-cabinet-grotesk',
        name: 'Cabinet Grotesk (Bunny)',
        provider: 'bunny',
        category: 'sans-serif',
        family: "'Cabinet Grotesk', sans-serif",
        cssUrl: 'https://fonts.bunny.net/css?family=cabinet-grotesk:400,700,800',
        weights: [400, 700, 800],
        description: 'Punchy neo-grotesque with distinct curved terminal quirks.',
        sampleText: 'Architectural perspectives of the forgotten citadel.'
      }
    ];
  }

  private getExtendedFontshareFonts(): FontItem[] {
    return [
      {
        id: 'fontshare-zodiak',
        name: 'Zodiak (Fontshare)',
        provider: 'fontshare',
        category: 'serif',
        family: "'Zodiak', serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=zodiak@400,700,900&display=swap',
        weights: [400, 700, 900],
        description: 'Eccentric serif with flared serifs, heavy ink contrast, and poetic swagger.',
        sampleText: 'Echoes of velvet and parchment resonated down the grand corridor.'
      },
      {
        id: 'fontshare-clash-display',
        name: 'Clash Display (Fontshare)',
        provider: 'fontshare',
        category: 'display',
        family: "'Clash Display', sans-serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=clash-display@500,600,700&display=swap',
        weights: [500, 600, 700],
        description: 'Bold, provocative headline face with unexpected curves and futuristic authority.',
        sampleText: 'THE CHRONO ARCHIVE // SECTOR 09'
      },
      {
        id: 'fontshare-switzer',
        name: 'Switzer (Fontshare)',
        provider: 'fontshare',
        category: 'sans-serif',
        family: "'Switzer', sans-serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=switzer@400,500,700&display=swap',
        weights: [400, 500, 700],
        description: 'Contemporary neo-grotesque homage to classic Helvetica and Univers.',
        sampleText: 'Refined neutral clarity suited for essays and contemporary fiction.'
      },
      {
        id: 'fontshare-telma',
        name: 'Telma (Fontshare)',
        provider: 'fontshare',
        category: 'display',
        family: "'Telma', serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=telma@400,700&display=swap',
        weights: [400, 700],
        description: 'Slightly flared fantasy serif with expressive organic silhouettes.',
        sampleText: 'Whispers among the ancient willow branches at twilight.'
      },
      {
        id: 'fontshare-boska',
        name: 'Boska (Fontshare)',
        provider: 'fontshare',
        category: 'serif',
        family: "'Boska', serif",
        cssUrl: 'https://api.fontshare.com/v2/css?f[]=boska@400,500,700&display=swap',
        weights: [400, 500, 700],
        description: 'Dramatic editorial display serif with razor-thin details.',
        sampleText: 'A high-society romance set against gilded ballrooms.'
      }
    ];
  }

  private getExtendedFontsourceFonts(): FontItem[] {
    return [
      {
        id: 'fontsource-atkinson',
        name: 'Atkinson Hyperlegible (Open Source)',
        provider: 'fontsource',
        category: 'sans-serif',
        family: "'Atkinson Hyperlegible', sans-serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&display=swap',
        weights: [400, 700],
        description: 'Created by the Braille Institute to maximize character recognition and low-vision legibility.',
        sampleText: 'Unambiguous character distinctions protect against reading fatigue.'
      },
      {
        id: 'fontsource-cascadia-code',
        name: 'Cascadia Code (Microsoft)',
        provider: 'fontsource',
        category: 'monospace',
        family: "'Cascadia Code', monospace",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Cascadia+Code:wght@400;600;700&display=swap',
        weights: [400, 600, 700],
        description: 'Microsoft open-source monospaced font with cursive programming italics.',
        sampleText: 'if (author.isWriting()) { continueDrafting(); }'
      },
      {
        id: 'fontsource-charis-sil',
        name: 'Charis SIL (Linguistic)',
        provider: 'fontsource',
        category: 'serif',
        family: "'Charis SIL', serif",
        cssUrl: 'https://fonts.googleapis.com/css2?family=Charis+SIL:ital,wght@0,400;0,700;1,400&display=swap',
        weights: [400, 700],
        description: 'SIL International typeface designed to provide high clarity across world writing systems.',
        sampleText: 'Universal orthographic fidelity across international dialects.'
      }
    ];
  }

  private getExtendedSystemFonts(): FontItem[] {
    return [
      {
        id: 'system-courier',
        name: 'Courier Prime (System)',
        provider: 'system',
        category: 'monospace',
        family: "'Courier New', Courier, monospace",
        weights: [400, 700],
        description: 'Standard typewriter monospaced typeface for screenplays, outlines, and manuscripts.',
        sampleText: 'INT. COFFEE SHOP - NIGHT. The writer stares at the blinking cursor.'
      },
      {
        id: 'system-times',
        name: 'Times New Roman (System)',
        provider: 'system',
        category: 'serif',
        family: "'Times New Roman', Times, serif",
        weights: [400, 700],
        description: 'Historic British newspaper serif designed by Stanley Morison in 1931.',
        sampleText: 'The standard submission format for traditional publishing houses.'
      },
      {
        id: 'system-trebuchet',
        name: 'Trebuchet MS (System)',
        provider: 'system',
        category: 'sans-serif',
        family: "'Trebuchet MS', 'Lucida Grande', sans-serif",
        weights: [400, 700],
        description: 'Humanist sans-serif with distinctive open loops and energetic reading flow.',
        sampleText: 'Vigorous narrative pacing keeps pages turning late into the night.'
      }
    ];
  }
}
