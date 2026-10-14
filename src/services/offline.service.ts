import { Injectable, signal, computed } from '@angular/core';

export interface CacheEntryInfo {
  name: string;
  itemCount: number;
  estimatedSizeKb: number;
}

@Injectable({
  providedIn: 'root'
})
export class OfflineService {
  private readonly SIMULATE_OFFLINE_KEY = 'eloqui_simulate_offline_mode';

  readonly isDeviceOnline = signal<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  readonly isSimulatingOffline = signal<boolean>(this.loadSimulatedOfflineState());
  
  // PWA Installation prompt event
  readonly deferredInstallPrompt = signal<any>(null);
  readonly canInstallPwa = signal<boolean>(false);
  readonly isAppInstalled = signal<boolean>(false);

  // Cache stats
  readonly cachedEntries = signal<CacheEntryInfo[]>([]);
  readonly totalCacheSizeMb = signal<number>(0);
  readonly isServiceWorkerActive = signal<boolean>(false);

  // Effective status
  readonly isOffline = computed(() => {
    return !this.isDeviceOnline() || this.isSimulatingOffline();
  });

  readonly statusLabel = computed(() => {
    if (this.isSimulatingOffline()) return 'Offline Mode (Manual)';
    if (!this.isDeviceOnline()) return 'Offline (No Connection)';
    return 'Online (Synced)';
  });

  constructor() {
    this.initNetworkListeners();
    this.initServiceWorkerAndPwa();
    this.refreshCacheStats();
  }

  private loadSimulatedOfflineState(): boolean {
    try {
      return localStorage.getItem(this.SIMULATE_OFFLINE_KEY) === 'true';
    } catch {
      return false;
    }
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

    // Check if running as installed standalone PWA
    if (window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone) {
      this.isAppInstalled.set(true);
    }
  }

  private initServiceWorkerAndPwa() {
    if (typeof window === 'undefined') return;

    // Listen for beforeinstallprompt
    window.addEventListener('beforeinstallprompt', (e: any) => {
      e.preventDefault();
      this.deferredInstallPrompt.set(e);
      this.canInstallPwa.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt.set(null);
      this.canInstallPwa.set(false);
      this.isAppInstalled.set(true);
    });

    // Register service worker if available
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        this.isServiceWorkerActive.set(!!reg.active);
      }).catch((err) => {
        console.warn('Service worker registration notice:', err.message);
      });
    }
  }

  toggleSimulatedOffline(): boolean {
    const next = !this.isSimulatingOffline();
    this.isSimulatingOffline.set(next);
    try {
      localStorage.setItem(this.SIMULATE_OFFLINE_KEY, next ? 'true' : 'false');
    } catch {}
    return next;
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
        // Estimated approx 30kb per asset on average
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
