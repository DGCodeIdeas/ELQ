import { Injectable, signal, computed, effect } from '@angular/core';

export type AppOrientation = 'portrait' | 'landscape';
export type OrientationLockPreference = 'auto' | 'portrait' | 'landscape';
export type NativeOrientationLockStatus = 'idle' | 'locked' | 'blocked' | 'unsupported';

export interface ExperimentalOrientationFlags {
  fullscreenBeforeLock: boolean;
  counterRotateViewport: boolean;
  uprightAspectFrame: boolean;
}

const DEFAULT_EXPERIMENTAL_FLAGS: ExperimentalOrientationFlags = {
  fullscreenBeforeLock: false,
  counterRotateViewport: false,
  uprightAspectFrame: false
};

@Injectable({
  providedIn: 'root'
})
export class OrientationService {
  private readonly STORAGE_KEY = 'eloqui_orientation_lock';
  private readonly EXPERIMENTAL_STORAGE_KEY = 'eloqui_orientation_experimental';

  private baseManifest: Record<string, any> | null = null;
  private activeManifestBlobUrl: string | null = null;
  private manifestSyncSeq = 0;

  readonly viewportWidth = signal<number>(typeof window !== 'undefined' ? window.innerWidth : 1024);
  readonly viewportHeight = signal<number>(typeof window !== 'undefined' ? window.innerHeight : 768);
  readonly deviceOrientation = signal<AppOrientation>(this.readDeviceOrientation());
  readonly userLockPreference = signal<OrientationLockPreference>(this.loadSavedLockPreference());
  readonly experimentalFlags = signal<ExperimentalOrientationFlags>(this.loadExperimentalFlags());

  readonly manifestOrientation = signal<'any' | 'portrait' | 'landscape'>(
    this.mapLockToManifestOrientation(this.userLockPreference())
  );
  readonly nativeLockStatus = signal<NativeOrientationLockStatus>('idle');
  readonly nativeLockMessage = signal<string>('Auto-syncing with device orientation');

  /**
   * Effective orientation takes into account any user-enforced lock preference
   * (or falls back cleanly to the physical device / window orientation).
   */
  readonly effectiveOrientation = computed<AppOrientation>(() => {
    const pref = this.userLockPreference();
    if (pref === 'portrait') return 'portrait';
    if (pref === 'landscape') return 'landscape';
    return this.deviceOrientation();
  });

  readonly isPortrait = computed(() => this.effectiveOrientation() === 'portrait');
  readonly isLandscape = computed(() => this.effectiveOrientation() === 'landscape');

  readonly isOrientationMismatch = computed(() => {
    const pref = this.userLockPreference();
    return pref !== 'auto' && pref !== this.deviceOrientation();
  });

  readonly isCounterRotateActive = computed(() => {
    return this.isOrientationMismatch() && this.experimentalFlags().counterRotateViewport;
  });

  readonly isAspectFrameActive = computed(() => {
    return (
      this.isOrientationMismatch() &&
      !this.experimentalFlags().counterRotateViewport &&
      this.experimentalFlags().uprightAspectFrame
    );
  });

  /**
   * Effective layout dimensions account for optional experimental 90-deg rotation or aspect framing.
   */
  readonly effectiveLayoutWidth = computed(() => {
    const w = this.viewportWidth();
    const h = this.viewportHeight();
    if (this.isCounterRotateActive()) {
      return h;
    }
    if (this.isAspectFrameActive() && this.isPortrait()) {
      return Math.min(w, 460);
    }
    return w;
  });

  readonly effectiveLayoutHeight = computed(() => {
    const w = this.viewportWidth();
    const h = this.viewportHeight();
    if (this.isCounterRotateActive()) {
      return w;
    }
    if (this.isAspectFrameActive() && this.isLandscape()) {
      return Math.min(h, Math.max(360, Math.round(w * 0.6)));
    }
    return h;
  });

  /**
   * Screen size category helpers for unified layout, toolbar, drawer & bottom nav orchestration.
   */
  readonly isMobilePortrait = computed(() => this.isPortrait() && this.effectiveLayoutWidth() < 600);
  readonly isTabletPortrait = computed(
    () => this.isPortrait() && this.effectiveLayoutWidth() >= 600 && this.effectiveLayoutWidth() < 1024
  );
  readonly isMobileLandscape = computed(() => {
    if (!this.isLandscape()) return false;
    const minSide = Math.min(this.viewportWidth(), this.viewportHeight());
    return this.effectiveLayoutHeight() < 540 || (this.userLockPreference() === 'landscape' && minSide < 600);
  });
  readonly isCompactLandscape = computed(() => this.isLandscape() && this.effectiveLayoutHeight() < 640);
  readonly isCompactPhoneLayout = computed(() => this.effectiveLayoutWidth() < 768 || this.isMobileLandscape());

  readonly shouldShowMobileNav = computed(() => {
    if (this.isPortrait()) {
      return this.effectiveLayoutWidth() < 1024;
    }
    return false;
  });

  readonly canUseScreenOrientationLock = computed(() => {
    if (typeof screen === 'undefined') return false;
    const orientationApi = (screen as any).orientation;
    return !!(orientationApi && typeof orientationApi.lock === 'function');
  });

  constructor() {
    this.initListeners();
    void this.syncPwaManifestOrientation(this.userLockPreference());

    const initialPref = this.userLockPreference();
    if (!this.canUseScreenOrientationLock()) {
      this.nativeLockStatus.set('unsupported');
      this.nativeLockMessage.set(
        initialPref === 'auto'
          ? 'Screen Orientation API not exposed by this browser; using PWA layout sync.'
          : `Restored ${initialPref} lock; PWA manifest & ${initialPref} workspace layout are active.`
      );
    } else if (initialPref !== 'auto') {
      this.nativeLockMessage.set(
        `Restored ${initialPref} lock; PWA manifest & ${initialPref} layout are synced (tap ${initialPref} to re-request OS lock).`
      );
    }

    // Live effect to synchronize DOM root classes and attributes across the entire shell
    effect(() => {
      if (typeof document === 'undefined') return;
      const orient = this.effectiveOrientation();
      const lockPref = this.userLockPreference();
      const counterRotate = this.isCounterRotateActive();
      const aspectFrame = this.isAspectFrameActive();
      const compactHeader = this.isMobileLandscape();
      const hideBottomNav = !this.shouldShowMobileNav();
      const compactPhone = this.isCompactPhoneLayout();
      const root = document.documentElement;

      root.classList.toggle('orientation-portrait', orient === 'portrait');
      root.classList.toggle('orientation-landscape', orient === 'landscape');
      root.setAttribute('data-orientation', orient);

      root.classList.toggle('orientation-locked', lockPref !== 'auto');
      root.classList.toggle('orientation-locked-portrait', lockPref === 'portrait');
      root.classList.toggle('orientation-locked-landscape', lockPref === 'landscape');

      root.classList.toggle('orientation-compact-header', compactHeader);
      root.classList.toggle('orientation-compact-phone', compactPhone);
      root.classList.toggle('orientation-hide-bottom-nav', hideBottomNav);
      root.classList.toggle('orientation-exp-counter-rotate', counterRotate);
      root.classList.toggle('orientation-exp-aspect-frame', aspectFrame);
    });
  }

  private mapLockToManifestOrientation(pref: OrientationLockPreference): 'any' | 'portrait' | 'landscape' {
    return pref === 'portrait' || pref === 'landscape' ? pref : 'any';
  }

  private loadSavedLockPreference(): OrientationLockPreference {
    if (typeof localStorage === 'undefined') return 'auto';
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved === 'portrait' || saved === 'landscape' || saved === 'auto') {
        return saved;
      }
    } catch {}
    return 'auto';
  }

  private loadExperimentalFlags(): ExperimentalOrientationFlags {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_EXPERIMENTAL_FLAGS };
    try {
      const raw = localStorage.getItem(this.EXPERIMENTAL_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_EXPERIMENTAL_FLAGS };
      const parsed = JSON.parse(raw);
      return {
        fullscreenBeforeLock: Boolean(parsed?.fullscreenBeforeLock),
        counterRotateViewport: Boolean(parsed?.counterRotateViewport),
        uprightAspectFrame: Boolean(parsed?.uprightAspectFrame)
      };
    } catch {
      return { ...DEFAULT_EXPERIMENTAL_FLAGS };
    }
  }

  private saveExperimentalFlags(flags: ExperimentalOrientationFlags): void {
    try {
      localStorage.setItem(this.EXPERIMENTAL_STORAGE_KEY, JSON.stringify(flags));
    } catch {}
  }

  setExperimentalFlag(key: keyof ExperimentalOrientationFlags, enabled: boolean): void {
    const current = this.experimentalFlags();
    const next: ExperimentalOrientationFlags = {
      ...current,
      [key]: enabled
    };
    // Counter-rotation and upright aspect framing are mutually exclusive visual strategies
    if (key === 'counterRotateViewport' && enabled) {
      next.uprightAspectFrame = false;
    } else if (key === 'uprightAspectFrame' && enabled) {
      next.counterRotateViewport = false;
    }
    this.experimentalFlags.set(next);
    this.saveExperimentalFlags(next);

    // If fullscreen fallback was just enabled while a lock is active, apply immediately on this user gesture
    if (key === 'fullscreenBeforeLock' && enabled && this.userLockPreference() !== 'auto') {
      void this.applyNativeOrientationLock(this.userLockPreference());
    }
  }

  resetExperimentalFlags(): void {
    const next = { ...DEFAULT_EXPERIMENTAL_FLAGS };
    this.experimentalFlags.set(next);
    this.saveExperimentalFlags(next);
  }

  private readDeviceOrientation(): AppOrientation {
    if (typeof window === 'undefined') return 'portrait';

    if (window.matchMedia) {
      if (window.matchMedia('(orientation: portrait)').matches) {
        return 'portrait';
      }
      if (window.matchMedia('(orientation: landscape)').matches) {
        return 'landscape';
      }
    }

    if (typeof screen !== 'undefined' && screen.orientation?.type) {
      return screen.orientation.type.startsWith('portrait') ? 'portrait' : 'landscape';
    }

    return window.innerHeight >= window.innerWidth ? 'portrait' : 'landscape';
  }

  private initListeners(): void {
    if (typeof window === 'undefined') return;

    const updateMetrics = () => {
      this.viewportWidth.set(window.innerWidth);
      this.viewportHeight.set(window.innerHeight);
      this.deviceOrientation.set(this.readDeviceOrientation());
    };

    updateMetrics();

    window.addEventListener('resize', updateMetrics, { passive: true });
    document.addEventListener('fullscreenchange', updateMetrics, { passive: true });

    window.addEventListener(
      'orientationchange',
      () => {
        setTimeout(updateMetrics, 50);
        setTimeout(updateMetrics, 200);
      },
      { passive: true }
    );

    if (typeof screen !== 'undefined' && screen.orientation?.addEventListener) {
      screen.orientation.addEventListener('change', updateMetrics);
    }

    if (window.matchMedia) {
      try {
        const portraitMq = window.matchMedia('(orientation: portrait)');
        if (portraitMq.addEventListener) {
          portraitMq.addEventListener('change', updateMetrics);
        } else if ((portraitMq as any).addListener) {
          (portraitMq as any).addListener(updateMetrics);
        }
      } catch {}
    }
  }

  private resolveManifestUrl(raw: string, origin: string): string {
    if (!raw || typeof raw !== 'string') return raw;
    try {
      return new URL(raw, origin).href;
    } catch {
      return raw;
    }
  }

  private async loadBaseManifest(): Promise<Record<string, any>> {
    if (this.baseManifest) {
      return this.baseManifest;
    }
    const fallback: Record<string, any> = {
      id: '/',
      name: 'Eloqui - Private AI Writing Assistant & Block Editor',
      short_name: 'Eloqui',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      theme_color: '#7c3aed',
      background_color: '#1a1917'
    };
    if (typeof fetch === 'undefined') {
      this.baseManifest = fallback;
      return fallback;
    }
    try {
      const res = await fetch('/manifest.json', { cache: 'no-cache' });
      if (res.ok) {
        this.baseManifest = await res.json();
        return this.baseManifest!;
      }
    } catch {}
    this.baseManifest = fallback;
    return fallback;
  }

  async syncPwaManifestOrientation(preference: OrientationLockPreference): Promise<void> {
    const targetOrient = this.mapLockToManifestOrientation(preference);
    this.manifestOrientation.set(targetOrient);

    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const seq = ++this.manifestSyncSeq;
    const linkEl = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    if (!linkEl) return;

    const base = await this.loadBaseManifest();
    if (seq !== this.manifestSyncSeq) return;

    const origin = window.location.origin;
    const updated: Record<string, any> = {
      ...base,
      id: this.resolveManifestUrl(base['id'] || '/', origin),
      start_url: this.resolveManifestUrl(base['start_url'] || '/', origin),
      scope: this.resolveManifestUrl(base['scope'] || '/', origin),
      orientation: targetOrient
    };

    if (Array.isArray(base['icons'])) {
      updated['icons'] = base['icons'].map((icon: any) => ({
        ...icon,
        src: this.resolveManifestUrl(icon.src, origin)
      }));
    }
    if (Array.isArray(base['shortcuts'])) {
      updated['shortcuts'] = base['shortcuts'].map((sc: any) => ({
        ...sc,
        url: this.resolveManifestUrl(sc.url, origin),
        icons: Array.isArray(sc.icons)
          ? sc.icons.map((ic: any) => ({ ...ic, src: this.resolveManifestUrl(ic.src, origin) }))
          : undefined
      }));
    }
    if (Array.isArray(base['screenshots'])) {
      updated['screenshots'] = base['screenshots'].map((shot: any) => ({
        ...shot,
        src: this.resolveManifestUrl(shot.src, origin)
      }));
    }
    if (Array.isArray(base['file_handlers'])) {
      updated['file_handlers'] = base['file_handlers'].map((fh: any) => ({
        ...fh,
        action: this.resolveManifestUrl(fh.action, origin)
      }));
    }
    if (base['share_target']?.action) {
      updated['share_target'] = {
        ...base['share_target'],
        action: this.resolveManifestUrl(base['share_target'].action, origin)
      };
    }

    try {
      const blob = new Blob([JSON.stringify(updated)], { type: 'application/manifest+json' });
      const blobUrl = URL.createObjectURL(blob);
      const prevUrl = this.activeManifestBlobUrl;
      this.activeManifestBlobUrl = blobUrl;
      linkEl.setAttribute('href', blobUrl);
      if (prevUrl) {
        setTimeout(() => URL.revokeObjectURL(prevUrl), 1000);
      }
    } catch {}
  }

  private async applyNativeOrientationLock(preference: OrientationLockPreference): Promise<void> {
    if (typeof screen === 'undefined') return;
    const orientationApi = (screen as any).orientation;

    if (preference === 'auto') {
      try {
        if (orientationApi && typeof orientationApi.unlock === 'function') {
          orientationApi.unlock();
        }
      } catch {}
      this.nativeLockStatus.set(this.canUseScreenOrientationLock() ? 'idle' : 'unsupported');
      this.nativeLockMessage.set('Auto-syncing with device orientation');
      return;
    }

    // Optional experimental pre-step: request fullscreen so Chromium/Android unlocks screen.orientation.lock()
    if (
      this.experimentalFlags().fullscreenBeforeLock &&
      typeof document !== 'undefined' &&
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    ) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {}
    }

    if (!orientationApi || typeof orientationApi.lock !== 'function') {
      this.nativeLockStatus.set('unsupported');
      this.nativeLockMessage.set(
        `Browser does not expose ScreenOrientation.lock(); PWA manifest & ${preference} workspace layout are active.`
      );
      return;
    }

    const primaryToken = preference === 'portrait' ? 'portrait-primary' : 'landscape-primary';
    try {
      await orientationApi.lock(preference);
      this.nativeLockStatus.set('locked');
      this.nativeLockMessage.set(`Native OS screen orientation locked to ${preference}.`);
      return;
    } catch {
      try {
        await orientationApi.lock(primaryToken);
        this.nativeLockStatus.set('locked');
        this.nativeLockMessage.set(`Native OS screen orientation locked to ${primaryToken}.`);
        return;
      } catch {
        this.nativeLockStatus.set('blocked');
        this.nativeLockMessage.set(
          `Browser blocked OS lock (requires installed standalone PWA or fullscreen). PWA manifest & ${preference} layout are synced.`
        );
      }
    }
  }

  setOrientationLock(preference: OrientationLockPreference): void {
    this.userLockPreference.set(preference);
    try {
      localStorage.setItem(this.STORAGE_KEY, preference);
    } catch {}

    void this.syncPwaManifestOrientation(preference);
    void this.applyNativeOrientationLock(preference);
  }

  cycleOrientationLock(): OrientationLockPreference {
    const current = this.userLockPreference();
    let next: OrientationLockPreference = 'auto';
    if (current === 'auto') {
      next = this.effectiveOrientation() === 'portrait' ? 'portrait' : 'landscape';
    } else if (current === 'portrait') {
      next = 'landscape';
    } else {
      next = 'auto';
    }
    this.setOrientationLock(next);
    return next;
  }
}
