import { Injectable, signal, computed, effect } from '@angular/core';

export interface CacheEntryInfo {
  name: string;
  itemCount: number;
  estimatedSizeKb: number;
}

export type OperaBrowserVariant = 'none' | 'opera_desktop' | 'opera_gx' | 'opera_mobile' | 'opera_mini' | 'opera_ios';
export type OperaDataSavingTier = 'none' | 'standard' | 'high' | 'extreme';
export type LowDataPreference = 'auto' | 'on' | 'off';

@Injectable({
  providedIn: 'root'
})
export class OfflineService {
  private readonly SIMULATE_OFFLINE_KEY = 'eloqui_simulate_offline_mode';
  private readonly MOBILE_BANNER_DISMISSED_KEY = 'eloqui_pwa_mobile_banner_dismissed';
  private readonly LOW_DATA_PREF_KEY = 'eloqui_low_data_mode';
  private readonly MOBILE_DWELL_MS = 12000;

  private swRegistration: ServiceWorkerRegistration | null = null;
  private mobileDwellTimer: ReturnType<typeof setTimeout> | null = null;
  private isRefreshingForUpdate = false;

  readonly isDeviceOnline = signal<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  readonly isSimulatingOffline = signal<boolean>(this.loadSimulatedOfflineState());

  // PWA Installation & Platform Signals
  readonly deferredInstallPrompt = signal<any>(null);
  readonly canInstallPwa = signal<boolean>(false);
  readonly isAppInstalled = signal<boolean>(false);
  readonly isIOS = signal<boolean>(this.detectIOS());
  readonly isAndroid = signal<boolean>(this.detectAndroid());
  readonly isFirefox = signal<boolean>(this.detectFirefox());
  readonly isFirefoxAndroid = computed(() => this.isFirefox() && this.isAndroid());
  readonly isFirefoxDesktop = computed(() => this.isFirefox() && !this.isAndroid() && !this.isIOS());

  // Opera Family & Data Saving Signals
  readonly operaVariant = signal<OperaBrowserVariant>(this.detectOperaVariant());
  readonly isOpera = computed(() => this.operaVariant() !== 'none');
  readonly isOperaDesktop = computed(() => this.operaVariant() === 'opera_desktop' || this.operaVariant() === 'opera_gx');
  readonly isOperaGX = computed(() => this.operaVariant() === 'opera_gx');
  readonly isOperaMobile = computed(() => this.operaVariant() === 'opera_mobile' || this.operaVariant() === 'opera_ios');
  readonly isOperaMini = computed(() => this.operaVariant() === 'opera_mini');
  readonly isOperaMiniProxyHeuristic = signal<boolean>(this.detectOperaMiniExtremeHeuristic());

  readonly isNetworkSaveData = signal<boolean>(this.readNetworkSaveData());
  readonly networkEffectiveType = signal<string>(this.readNetworkEffectiveType());
  readonly lowDataPreference = signal<LowDataPreference>(this.loadLowDataPreference());
  readonly extremeFallbackPreview = signal<boolean>(false);

  readonly operaDataSavingTier = computed<OperaDataSavingTier>(() => {
    if (this.extremeFallbackPreview()) return 'extreme';
    const variant = this.operaVariant();
    if (variant === 'opera_mini' && this.isOperaMiniProxyHeuristic()) {
      return 'extreme';
    }
    if (this.isNetworkSaveData() || this.networkEffectiveType() === '2g' || this.networkEffectiveType() === 'slow-2g') {
      return 'high';
    }
    if (variant === 'opera_mini') {
      return 'high';
    }
    if (variant !== 'none') {
      return 'standard';
    }
    return 'none';
  });

  readonly isLowDataModeActive = computed(() => {
    const pref = this.lowDataPreference();
    if (pref === 'on') return true;
    if (pref === 'off') return false;
    const tier = this.operaDataSavingTier();
    return tier === 'high' || tier === 'extreme' || this.isNetworkSaveData();
  });

  readonly isExtremeModeActive = computed(() => {
    if (this.extremeFallbackPreview()) return true;
    if (this.lowDataPreference() === 'off') return false;
    return this.operaDataSavingTier() === 'extreme';
  });

  readonly showInstallGuide = signal<boolean>(false);
  readonly mobileBannerDwellElapsed = signal<boolean>(false);
  readonly mobileBannerDismissed = signal<boolean>(this.loadMobileBannerDismissed());

  // Storage Persistence & Private Browsing Fallback Signals
  readonly isStoragePersistent = signal<boolean | null>(null);
  readonly storagePersistenceSupported = signal<boolean>(
    typeof navigator !== 'undefined' && !!navigator.storage?.persist
  );
  readonly isPrivateStorageFallback = signal<boolean>(false);

  // Service Worker Lifecycle & Update Banner
  readonly isServiceWorkerActive = signal<boolean>(false);
  readonly updateAvailable = signal<boolean>(false);
  readonly isCheckingForUpdate = signal<boolean>(false);
  readonly dismissedUpdateBanner = signal<boolean>(false);

  // Cache stats
  readonly cachedEntries = signal<CacheEntryInfo[]>([]);
  readonly totalCacheSizeMb = signal<number>(0);

  // Effective online/offline state
  readonly isOffline = computed(() => {
    return !this.isDeviceOnline() || this.isSimulatingOffline();
  });

  readonly statusLabel = computed(() => {
    if (this.isSimulatingOffline()) return 'Offline Mode (Manual)';
    if (!this.isDeviceOnline()) return 'Offline (No Connection)';
    if (this.isExtremeModeActive()) return 'Opera Mini Extreme Fallback';
    if (this.isLowDataModeActive()) return 'Online (Low-Data Mode)';
    return 'Online (Synced)';
  });

  readonly canShowInstallTrigger = computed(() => {
    return (
      !this.isAppInstalled() &&
      (this.canInstallPwa() || this.isIOS() || this.isFirefoxDesktop() || this.isFirefoxAndroid() || this.isOpera())
    );
  });

  readonly showMobileInstallBanner = computed(() => {
    return (
      !this.isAppInstalled() &&
      !this.mobileBannerDismissed() &&
      this.mobileBannerDwellElapsed() &&
      (this.canInstallPwa() || this.isIOS() || this.isFirefoxAndroid() || this.isOperaMobile() || this.isOperaMini())
    );
  });

  readonly showUpdateBanner = computed(() => {
    return this.updateAvailable() && !this.dismissedUpdateBanner();
  });

  constructor() {
    effect(() => {
      const lowData = this.isLowDataModeActive();
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('low-data-mode', lowData);
      }
    });

    this.initNetworkListeners();
    this.initServiceWorkerAndPwa();
    this.initMobileDwellTimer();
    this.refreshCacheStats();
    void this.checkStoragePersistence();
  }

  private detectIOS(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isAppleMobile = /iphone|ipad|ipod/i.test(ua);
    const isIPadOS = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    return isAppleMobile || isIPadOS;
  }

  private detectAndroid(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /android/i.test(navigator.userAgent || '');
  }

  private detectFirefox(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /firefox|fxios/i.test(navigator.userAgent || '');
  }

  private detectOperaVariant(): OperaBrowserVariant {
    if (typeof navigator === 'undefined') return 'none';
    const ua = navigator.userAgent || '';
    if (/opera mini|operamini/i.test(ua)) return 'opera_mini';
    if (/opios/i.test(ua)) return 'opera_ios';
    const isOperaUa = /\bopr\/|\bopera\b|opera gx|\bopgx/i.test(ua);
    if (!isOperaUa) return 'none';
    if (/android|mobile|opera mobi|opera touch/i.test(ua)) return 'opera_mobile';
    if (/opera gx|\bopgx/i.test(ua)) return 'opera_gx';
    return 'opera_desktop';
  }

  private detectOperaMiniExtremeHeuristic(): boolean {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (!/opera mini|operamini/i.test(ua)) return false;
    // Extreme / OBML proxy mode typically reports Presto or omits Chrome/ServiceWorker/IndexedDB
    const hasPrestoOrMini = /presto/i.test(ua) || !/chrome\//i.test(ua);
    const lacksCoreApis = !('indexedDB' in window) || !('serviceWorker' in navigator);
    return hasPrestoOrMini || lacksCoreApis;
  }

  private getNetworkConnection(): any {
    if (typeof navigator === 'undefined') return null;
    return (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection || null;
  }

  private readNetworkSaveData(): boolean {
    try {
      return Boolean(this.getNetworkConnection()?.saveData);
    } catch {
      return false;
    }
  }

  private readNetworkEffectiveType(): string {
    try {
      return this.getNetworkConnection()?.effectiveType || 'unknown';
    } catch {
      return 'unknown';
    }
  }

  private loadLowDataPreference(): LowDataPreference {
    try {
      const val = localStorage.getItem(this.LOW_DATA_PREF_KEY);
      if (val === 'auto' || val === 'on' || val === 'off') return val;
    } catch {}
    return 'auto';
  }

  setLowDataPreference(pref: LowDataPreference) {
    this.lowDataPreference.set(pref);
    try {
      localStorage.setItem(this.LOW_DATA_PREF_KEY, pref);
    } catch {}
    this.syncLowDataStateToServiceWorker();
  }

  setExtremeFallbackPreview(enabled: boolean) {
    this.extremeFallbackPreview.set(enabled);
  }

  openObmlServerView() {
    if (typeof window !== 'undefined') {
      window.location.href = '/obml';
    }
  }

  private syncLowDataStateToServiceWorker() {
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SET_LOW_DATA_MODE',
          enabled: this.isLowDataModeActive()
        });
      }
    } catch {}
  }

  reportStorageFallback(isFallback: boolean) {
    if (isFallback) {
      this.isPrivateStorageFallback.set(true);
    }
  }

  async checkStoragePersistence(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
      return false;
    }
    try {
      const persisted = await navigator.storage.persisted();
      this.isStoragePersistent.set(persisted);
      return persisted;
    } catch {
      return false;
    }
  }

  async requestStoragePersistence(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return false;
    }
    try {
      const granted = await navigator.storage.persist();
      this.isStoragePersistent.set(granted);
      return granted;
    } catch {
      return false;
    }
  }

  private loadSimulatedOfflineState(): boolean {
    try {
      return localStorage.getItem(this.SIMULATE_OFFLINE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private loadMobileBannerDismissed(): boolean {
    try {
      return localStorage.getItem(this.MOBILE_BANNER_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private initMobileDwellTimer() {
    if (typeof window === 'undefined') return;
    if (this.isAppInstalled() || this.mobileBannerDismissed()) return;

    this.mobileDwellTimer = setTimeout(() => {
      this.mobileBannerDwellElapsed.set(true);
    }, this.MOBILE_DWELL_MS);
  }

  private initNetworkListeners() {
    if (typeof window === 'undefined') return;

    window.addEventListener('online', () => {
      this.isDeviceOnline.set(true);
      this.refreshCacheStats();
    });

    window.addEventListener('offline', () => {
      this.isDeviceOnline.set(false);
    });

    const updateDisplayMode = () => {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches ||
        (window.navigator as any).standalone === true;
      this.isAppInstalled.set(isStandalone);
    };

    updateDisplayMode();
    try {
      window.matchMedia('(display-mode: standalone)').addEventListener('change', updateDisplayMode);
      window.matchMedia('(display-mode: window-controls-overlay)').addEventListener('change', updateDisplayMode);
    } catch {}

    const conn = this.getNetworkConnection();
    if (conn && typeof conn.addEventListener === 'function') {
      try {
        conn.addEventListener('change', () => {
          this.isNetworkSaveData.set(this.readNetworkSaveData());
          this.networkEffectiveType.set(this.readNetworkEffectiveType());
          this.syncLowDataStateToServiceWorker();
        });
      } catch {}
    }
  }

  private initServiceWorkerAndPwa() {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (e: any) => {
      e.preventDefault();
      this.deferredInstallPrompt.set(e);
      this.canInstallPwa.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt.set(null);
      this.canInstallPwa.set(false);
      this.isAppInstalled.set(true);
      this.showInstallGuide.set(false);
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (this.isRefreshingForUpdate) {
          this.isRefreshingForUpdate = false;
          window.location.reload();
        }
      });

      navigator.serviceWorker.register('/sw.js').then((reg) => {
        this.swRegistration = reg;
        this.isServiceWorkerActive.set(!!reg.active);

        if (reg.waiting && navigator.serviceWorker.controller) {
          this.updateAvailable.set(true);
        }

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') {
              this.isServiceWorkerActive.set(true);
              if (navigator.serviceWorker.controller) {
                this.dismissedUpdateBanner.set(false);
                this.updateAvailable.set(true);
              }
              this.warmLoadedShellAssets();
              this.refreshCacheStats();
            }
          });
        });
      }).catch((err) => {
        console.warn('Service worker registration notice:', err.message);
      });

      navigator.serviceWorker.ready.then(() => {
        this.isServiceWorkerActive.set(true);
        this.syncLowDataStateToServiceWorker();
        void this.warmLoadedShellAssets();
        if (document.readyState !== 'complete') {
          window.addEventListener('load', () => {
            void this.warmLoadedShellAssets();
          }, { once: true });
        }
      }).catch(() => {});
    }
  }

  private async warmLoadedShellAssets(): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    if (this.isLowDataModeActive()) return;
    try {
      const origin = window.location.origin;
      const urls = new Set<string>();

      document.querySelectorAll('script[src], link[rel="stylesheet"]').forEach((el) => {
        const raw = el.getAttribute('src') || el.getAttribute('href');
        if (!raw) return;
        try {
          const resolved = new URL(raw, origin);
          if (resolved.origin === origin && !resolved.pathname.startsWith('/@vite/') && resolved.pathname !== '/sw.js') {
            urls.add(resolved.href);
          }
        } catch {}
      });

      if ('performance' in window && performance.getEntriesByType) {
        for (const entry of performance.getEntriesByType('resource')) {
          try {
            const resolved = new URL(entry.name);
            if (
              resolved.origin === origin &&
              /\.(js|mjs|css)(\?|$)/i.test(resolved.pathname) &&
              !resolved.pathname.startsWith('/@vite/') &&
              resolved.pathname !== '/sw.js'
            ) {
              urls.add(resolved.href);
            }
          } catch {}
        }
      }

      if (urls.size > 0) {
        const cache = await caches.open('eloqui-pwa-assets-v6');
        await Promise.all(
          Array.from(urls).map(async (url) => {
            try {
              const existing = await cache.match(url);
              if (existing) return;
              const res = await fetch(url);
              if (res.ok || res.type === 'opaque') {
                await cache.put(url, res);
              }
            } catch {}
          })
        );
        await this.refreshCacheStats();
      }
    } catch {}
  }

  toggleSimulatedOffline(): boolean {
    const next = !this.isSimulatingOffline();
    this.isSimulatingOffline.set(next);
    try {
      localStorage.setItem(this.SIMULATE_OFFLINE_KEY, next ? 'true' : 'false');
    } catch {}
    return next;
  }

  async installOrGuide(): Promise<boolean> {
    if (!this.isFirefox() && !this.isOperaMini() && this.canInstallPwa() && this.deferredInstallPrompt()) {
      return this.triggerPwaInstall();
    }
    this.showInstallGuide.set(true);
    return false;
  }

  openInstallGuide() {
    this.showInstallGuide.set(true);
  }

  closeInstallGuide() {
    this.showInstallGuide.set(false);
  }

  dismissMobileInstallBanner() {
    this.mobileBannerDismissed.set(true);
    try {
      localStorage.setItem(this.MOBILE_BANNER_DISMISSED_KEY, 'true');
    } catch {}
  }

  dismissUpdateBanner() {
    this.dismissedUpdateBanner.set(true);
  }

  async checkForUpdates(): Promise<boolean> {
    if (!this.swRegistration || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return false;
    }
    this.isCheckingForUpdate.set(true);
    try {
      await this.swRegistration.update();
      if (this.swRegistration.waiting && navigator.serviceWorker.controller) {
        this.dismissedUpdateBanner.set(false);
        this.updateAvailable.set(true);
        return true;
      }
      return this.updateAvailable();
    } catch (e) {
      console.warn('Service worker update check notice:', e);
      return false;
    } finally {
      this.isCheckingForUpdate.set(false);
    }
  }

  applyAppUpdate() {
    const waitingWorker = this.swRegistration?.waiting;
    if (waitingWorker) {
      this.isRefreshingForUpdate = true;
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }

  async triggerPwaInstall(): Promise<boolean> {
    const prompt = this.deferredInstallPrompt();
    if (!prompt) return false;

    try {
      prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.canInstallPwa.set(false);
        this.deferredInstallPrompt.set(null);
        return true;
      }
      return false;
    } catch (e) {
      console.warn('PWA install error', e);
      return false;
    }
  }

  async refreshCacheStats() {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const keys = await caches.keys();
      const results: CacheEntryInfo[] = [];
      let totalBytes = 0;

      for (const k of keys) {
        const cache = await caches.open(k);
        const reqs = await cache.keys();
        const estBytes = reqs.length * 30 * 1024;
        totalBytes += estBytes;
        results.push({
          name: k,
          itemCount: reqs.length,
          estimatedSizeKb: Math.round(estBytes / 1024)
        });
      }

      this.cachedEntries.set(results);
      this.totalCacheSizeMb.set(Math.round((totalBytes / (1024 * 1024)) * 10) / 10);
    } catch (e) {
      console.warn('Cache stats check error', e);
    }
  }

  async purgeAllCaches(): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const keys = await caches.keys();
      for (const k of keys) {
        await caches.delete(k);
      }
      await this.refreshCacheStats();
    } catch (e) {
      console.warn('Failed to purge caches', e);
    }
  }
}
