import { Injectable, signal, computed, OnDestroy } from '@angular/core';

export type EditorViewMode = 'prose' | 'studio';

export interface TypingTelemetrySnapshot {
  currentWpm: number;
  peakWpm: number;
  avgSessionWpm: number;
  charCount: number;
  charCountNoSpaces: number;
  wordCount: number;
  totalKeystrokes: number;
  productiveKeystrokes: number;
  correctionKeystrokes: number;
  accuracyPct: number;
  activeTypingMs: number;
  netWordsDelta: number;
  cpm: number;
  isActivelyTyping: boolean;
  wpmHistory: number[];
}

@Injectable({
  providedIn: 'root'
})
export class TypingAnalyticsService implements OnDestroy {
  private readonly MODE_STORAGE_KEY = 'eloqui_editor_view_mode';
  private readonly DRAWER_STORAGE_KEY = 'eloqui_typing_drawer_expanded';
  private readonly IDLE_THRESHOLD_MS = 5000;
  private readonly ROLLING_WINDOW_MS = 15000;
  private readonly MAX_REALISTIC_WPM = 240;

  // Editor presentation state shared cleanly
  readonly editorViewMode = signal<EditorViewMode>(this.loadEditorMode());
  readonly drawerExpanded = signal<boolean>(this.loadDrawerExpanded());

  // Document & chapter content metrics
  readonly charCount = signal<number>(0);
  readonly charCountNoSpaces = signal<number>(0);
  readonly wordCount = signal<number>(0);

  // Live typing session metrics
  readonly totalKeystrokes = signal<number>(0);
  readonly correctionKeystrokes = signal<number>(0);
  readonly activeTypingMs = signal<number>(0);
  readonly currentWpm = signal<number>(0);
  readonly peakWpm = signal<number>(0);
  readonly avgSessionWpm = signal<number>(0);
  readonly isActivelyTyping = signal<boolean>(false);
  readonly wpmHistory = signal<number[]>([]);
  readonly netWordsDelta = signal<number>(0);

  readonly productiveKeystrokes = computed(() =>
    Math.max(0, this.totalKeystrokes() - this.correctionKeystrokes())
  );

  readonly accuracyPct = computed(() => {
    const total = this.totalKeystrokes();
    if (total === 0) return 100;
    const clean = Math.max(0, total - this.correctionKeystrokes());
    return Math.max(0, Math.min(100, Number(((clean / total) * 100).toFixed(1))));
  });

  readonly cpm = computed(() => {
    const mins = this.activeTypingMs() / 60000;
    if (mins < 0.03) return this.currentWpm() * 5;
    return Math.min(1200, Math.round(this.productiveKeystrokes() / mins));
  });

  readonly formattedActiveTime = computed(() => {
    const totalSec = Math.floor(this.activeTypingMs() / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });

  readonly snapshot = computed<TypingTelemetrySnapshot>(() => ({
    currentWpm: this.currentWpm(),
    peakWpm: this.peakWpm(),
    avgSessionWpm: this.avgSessionWpm(),
    charCount: this.charCount(),
    charCountNoSpaces: this.charCountNoSpaces(),
    wordCount: this.wordCount(),
    totalKeystrokes: this.totalKeystrokes(),
    productiveKeystrokes: this.productiveKeystrokes(),
    correctionKeystrokes: this.correctionKeystrokes(),
    accuracyPct: this.accuracyPct(),
    activeTypingMs: this.activeTypingMs(),
    netWordsDelta: this.netWordsDelta(),
    cpm: this.cpm(),
    isActivelyTyping: this.isActivelyTyping(),
    wpmHistory: this.wpmHistory()
  }));

  private lastKeystrokeAt = 0;
  private lastSparklineSampleAt = 0;
  private baselineWordCount: number | null = null;
  private recentProductiveTimestamps: number[] = [];
  private suppressBurstUntil = 0;
  private idleTimer: any = null;

  private loadEditorMode(): EditorViewMode {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(this.MODE_STORAGE_KEY) : null;
      return saved === 'studio' ? 'studio' : 'prose';
    } catch {
      return 'prose';
    }
  }

  private loadDrawerExpanded(): boolean {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(this.DRAWER_STORAGE_KEY) : null;
      return saved === 'true';
    } catch {
      return false;
    }
  }

  setEditorViewMode(mode: EditorViewMode) {
    this.editorViewMode.set(mode);
    try {
      localStorage.setItem(this.MODE_STORAGE_KEY, mode);
    } catch {}
  }

  toggleEditorViewMode() {
    this.setEditorViewMode(this.editorViewMode() === 'prose' ? 'studio' : 'prose');
  }

  setDrawerExpanded(expanded: boolean) {
    this.drawerExpanded.set(expanded);
    try {
      localStorage.setItem(this.DRAWER_STORAGE_KEY, expanded ? 'true' : 'false');
    } catch {}
  }

  toggleDrawerExpanded() {
    this.setDrawerExpanded(!this.drawerExpanded());
  }

  /**
   * Call before pasting or AI text insertion so pasted characters update counts
   * without artificially spiking typing speed (WPM).
   */
  suppressSpeedBurst(durationMs = 400) {
    this.suppressBurstUntil = Date.now() + durationMs;
  }

  /**
   * Synchronize live character and word counts from plain text or HTML content.
   */
  syncContent(contentOrPlainText: string, isHtml = true) {
    const plain = isHtml ? this.extractPlainText(contentOrPlainText) : (contentOrPlainText || '');
    const chars = plain.length;
    const charsNoSpaces = plain.replace(/\s+/g, '').length;
    const trimmed = plain.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;

    this.charCount.set(chars);
    this.charCountNoSpaces.set(charsNoSpaces);
    this.wordCount.set(words);

    if (this.baselineWordCount === null) {
      this.baselineWordCount = words;
    }
    this.netWordsDelta.set(Math.max(0, words - this.baselineWordCount));
  }

  /**
   * Call when switching chapters or resetting baseline so chapter-to-chapter switches
   * update counts cleanly without distorting net words typed.
   */
  syncChapterSwitch(htmlContent: string) {
    const plain = this.extractPlainText(htmlContent);
    const trimmed = plain.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    this.baselineWordCount = words - this.netWordsDelta();
    this.syncContent(plain, false);
  }

  /**
   * Record a real keyboard interaction inside the editor.
   */
  recordKeyDown(e: KeyboardEvent) {
    if (!e || e.isComposing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (Date.now() < this.suppressBurstUntil) return;

    const key = e.key;
    if (!key) return;

    const isCorrection = key === 'Backspace' || key === 'Delete';
    const isProductiveKey =
      key.length === 1 || key === 'Enter' || key === ' ';

    if (!isCorrection && !isProductiveKey) {
      return;
    }

    const now = Date.now();
    const prevAt = this.lastKeystrokeAt;
    this.lastKeystrokeAt = now;

    if (prevAt > 0) {
      const delta = now - prevAt;
      if (delta <= this.IDLE_THRESHOLD_MS) {
        this.activeTypingMs.update(ms => ms + delta);
      } else {
        // Seed new active burst with realistic baseline keystroke interval
        this.activeTypingMs.update(ms => ms + 320);
      }
    } else {
      this.activeTypingMs.set(320);
    }

    this.totalKeystrokes.update(n => n + 1);
    if (isCorrection) {
      this.correctionKeystrokes.update(n => n + 1);
    } else {
      this.recentProductiveTimestamps.push(now);
    }

    this.pruneRollingWindow(now);
    this.recomputeWpm(now);
    this.scheduleIdleSettling();
  }

  /**
   * Direct helper for programmatic fallback/input events (e.g., mobile virtual keyboards
   * where keydown may report 'Unidentified').
   */
  recordInputDelta(addedChars: number, deletedChars: number) {
    if (Date.now() < this.suppressBurstUntil) return;
    if (addedChars <= 0 && deletedChars <= 0) return;

    const now = Date.now();
    const prevAt = this.lastKeystrokeAt;
    this.lastKeystrokeAt = now;

    if (prevAt > 0) {
      const delta = now - prevAt;
      this.activeTypingMs.update(ms => ms + (delta <= this.IDLE_THRESHOLD_MS ? delta : 320));
    } else {
      this.activeTypingMs.set(320);
    }

    if (addedChars > 0) {
      const clampedAdd = Math.min(addedChars, 8);
      this.totalKeystrokes.update(n => n + clampedAdd);
      for (let i = 0; i < clampedAdd; i++) {
        this.recentProductiveTimestamps.push(now);
      }
    }
    if (deletedChars > 0) {
      const clampedDel = Math.min(deletedChars, 6);
      this.totalKeystrokes.update(n => n + clampedDel);
      this.correctionKeystrokes.update(n => n + clampedDel);
    }

    this.pruneRollingWindow(now);
    this.recomputeWpm(now);
    this.scheduleIdleSettling();
  }

  resetSession() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.lastKeystrokeAt = 0;
    this.lastSparklineSampleAt = 0;
    this.recentProductiveTimestamps = [];
    this.totalKeystrokes.set(0);
    this.correctionKeystrokes.set(0);
    this.activeTypingMs.set(0);
    this.currentWpm.set(0);
    this.peakWpm.set(0);
    this.avgSessionWpm.set(0);
    this.isActivelyTyping.set(false);
    this.wpmHistory.set([]);
    this.baselineWordCount = this.wordCount();
    this.netWordsDelta.set(0);
  }

  private pruneRollingWindow(now: number) {
    const cutoff = now - this.ROLLING_WINDOW_MS;
    while (this.recentProductiveTimestamps.length > 0 && this.recentProductiveTimestamps[0] < cutoff) {
      this.recentProductiveTimestamps.shift();
    }
  }

  private recomputeWpm(now: number) {
    this.isActivelyTyping.set(true);

    const activeMinutes = this.activeTypingMs() / 60000;
    const productive = this.productiveKeystrokes();
    const sessionRaw = activeMinutes >= 0.03 ? (productive / 5) / activeMinutes : 0;
    const sessionWpm = Math.min(this.MAX_REALISTIC_WPM, Math.max(0, Math.round(sessionRaw)));
    this.avgSessionWpm.set(sessionWpm);

    const windowHits = this.recentProductiveTimestamps.length;
    let instantWpm = sessionWpm;
    if (windowHits >= 3) {
      const spanMs = Math.max(2500, now - this.recentProductiveTimestamps[0]);
      const windowMinutes = spanMs / 60000;
      const rollingRaw = (windowHits / 5) / windowMinutes;
      instantWpm = Math.min(this.MAX_REALISTIC_WPM, Math.max(0, Math.round(rollingRaw)));
    }

    const smoothed = this.currentWpm() > 0 && windowHits >= 3
      ? Math.round(this.currentWpm() * 0.35 + instantWpm * 0.65)
      : instantWpm;
    const finalWpm = Math.min(this.MAX_REALISTIC_WPM, Math.max(0, smoothed));

    this.currentWpm.set(finalWpm);

    if (productive >= 10 && finalWpm > this.peakWpm()) {
      this.peakWpm.set(finalWpm);
    }

    if (now - this.lastSparklineSampleAt >= 2000 && productive >= 4) {
      this.lastSparklineSampleAt = now;
      this.wpmHistory.update(hist => [...hist.slice(-23), finalWpm]);
    }
  }

  private scheduleIdleSettling() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    this.idleTimer = setTimeout(() => {
      this.isActivelyTyping.set(false);
    }, this.IDLE_THRESHOLD_MS);
  }

  extractPlainText(html: string): string {
    if (!html) return '';
    try {
      const normalized = html
        .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|pre|tr)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');
      if (typeof DOMParser !== 'undefined') {
        const parser = new DOMParser();
        const doc = parser.parseFromString(normalized, 'text/html');
        return (doc.body.textContent || '')
          .replace(/\u00A0/g, ' ')
          .replace(/\r\n/g, '\n')
          .replace(/\n+$/, '');
      }
      return normalized.replace(/\u00A0/g, ' ').replace(/\n+$/, '');
    } catch {
      return html.replace(/<[^>]*>/g, '').replace(/\u00A0/g, ' ').trim();
    }
  }

  ngOnDestroy() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
  }
}
