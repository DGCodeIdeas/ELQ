import { Injectable, signal, computed, OnDestroy } from '@angular/core';

export type EditorViewMode = 'wysiwyg' | 'split' | 'source';
export type EditorThemePreset = 'parchment' | 'crisp' | 'sepia' | 'charcoal' | 'custom';

export interface TypingTelemetrySnapshot {
  currentWpm: number;
  peakWpm: number;
  avgSessionWpm: number;
  charCount: number;
  charCountNoSpaces: number;
  wordCount: number;
  lineCount: number;
  paragraphCount: number;
  readingMinutes: number;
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
  private readonly TYPEWRITER_STORAGE_KEY = 'eloqui_typewriter_mode';
  private readonly FOCUS_PARAGRAPH_STORAGE_KEY = 'eloqui_focus_paragraph_mode';
  private readonly OUTLINE_STORAGE_KEY = 'eloqui_outline_open';
  private readonly AUTOPAIR_BRACKETS_KEY = 'eloqui_autopair_brackets';
  private readonly AUTOPAIR_MARKDOWN_KEY = 'eloqui_autopair_markdown';
  private readonly THEME_PRESET_KEY = 'eloqui_editor_theme_preset';
  private readonly CUSTOM_CSS_KEY = 'eloqui_editor_custom_css';
  private readonly SYNC_SCROLL_KEY = 'eloqui_split_scroll_sync';

  private readonly IDLE_THRESHOLD_MS = 5000;
  private readonly ROLLING_WINDOW_MS = 15000;
  private readonly MAX_REALISTIC_WPM = 240;

  // Editor presentation & Typora writing aids
  readonly editorViewMode = signal<EditorViewMode>(this.loadEditorMode());
  readonly drawerExpanded = signal<boolean>(this.loadBool(this.DRAWER_STORAGE_KEY, false));
  readonly typewriterMode = signal<boolean>(this.loadBool(this.TYPEWRITER_STORAGE_KEY, false));
  readonly focusParagraphMode = signal<boolean>(this.loadBool(this.FOCUS_PARAGRAPH_STORAGE_KEY, false));
  readonly outlineOpen = signal<boolean>(this.loadBool(this.OUTLINE_STORAGE_KEY, false));
  readonly autoPairBrackets = signal<boolean>(this.loadBool(this.AUTOPAIR_BRACKETS_KEY, true));
  readonly autoPairMarkdown = signal<boolean>(this.loadBool(this.AUTOPAIR_MARKDOWN_KEY, true));
  readonly syncSplitScroll = signal<boolean>(this.loadBool(this.SYNC_SCROLL_KEY, true));
  readonly editorThemePreset = signal<EditorThemePreset>(this.loadThemePreset());
  readonly customEditorCss = signal<string>(this.loadString(this.CUSTOM_CSS_KEY, ''));

  readonly editorModeLabel = computed(() => {
    const mode = this.editorViewMode();
    if (mode === 'split') return 'Split';
    if (mode === 'source') return 'Source';
    return 'Write';
  });

  // Document & chapter content metrics
  readonly charCount = signal<number>(0);
  readonly charCountNoSpaces = signal<number>(0);
  readonly wordCount = signal<number>(0);
  readonly lineCount = signal<number>(0);
  readonly paragraphCount = signal<number>(0);

  readonly readingMinutes = computed(() => {
    const w = this.wordCount();
    if (w === 0) return 0;
    return Math.max(1, Math.ceil(w / 225));
  });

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
    lineCount: this.lineCount(),
    paragraphCount: this.paragraphCount(),
    readingMinutes: this.readingMinutes(),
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
      if (saved === 'wysiwyg' || saved === 'split' || saved === 'source') return saved;
      // Legacy migration from HugeRTE mode names
      if (saved === 'studio') return 'split';
      return 'wysiwyg';
    } catch {
      return 'wysiwyg';
    }
  }

  private loadThemePreset(): EditorThemePreset {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(this.THEME_PRESET_KEY) : null;
      if (saved === 'parchment' || saved === 'crisp' || saved === 'sepia' || saved === 'charcoal' || saved === 'custom') {
        return saved;
      }
      return 'parchment';
    } catch {
      return 'parchment';
    }
  }

  private loadBool(key: string, fallback: boolean): boolean {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      if (saved === null) return fallback;
      return saved === 'true';
    } catch {
      return fallback;
    }
  }

  private loadString(key: string, fallback: string): string {
    try {
      return (typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null) ?? fallback;
    } catch {
      return fallback;
    }
  }

  private persist(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  setEditorViewMode(mode: EditorViewMode) {
    this.editorViewMode.set(mode);
    this.persist(this.MODE_STORAGE_KEY, mode);
  }

  toggleEditorViewMode() {
    const order: EditorViewMode[] = ['wysiwyg', 'split', 'source'];
    const next = order[(order.indexOf(this.editorViewMode()) + 1) % order.length];
    this.setEditorViewMode(next);
  }

  cycleMobileMode() {
    this.setEditorViewMode(this.editorViewMode() === 'source' ? 'wysiwyg' : 'source');
  }

  setDrawerExpanded(expanded: boolean) {
    this.drawerExpanded.set(expanded);
    this.persist(this.DRAWER_STORAGE_KEY, expanded ? 'true' : 'false');
  }

  toggleDrawerExpanded() {
    this.setDrawerExpanded(!this.drawerExpanded());
  }

  toggleTypewriterMode() {
    const next = !this.typewriterMode();
    this.typewriterMode.set(next);
    this.persist(this.TYPEWRITER_STORAGE_KEY, String(next));
  }

  toggleFocusParagraphMode() {
    const next = !this.focusParagraphMode();
    this.focusParagraphMode.set(next);
    this.persist(this.FOCUS_PARAGRAPH_STORAGE_KEY, String(next));
  }

  setOutlineOpen(open: boolean) {
    this.outlineOpen.set(open);
    this.persist(this.OUTLINE_STORAGE_KEY, String(open));
  }

  toggleOutlineOpen() {
    this.setOutlineOpen(!this.outlineOpen());
  }

  toggleAutoPairBrackets() {
    const next = !this.autoPairBrackets();
    this.autoPairBrackets.set(next);
    this.persist(this.AUTOPAIR_BRACKETS_KEY, String(next));
  }

  toggleAutoPairMarkdown() {
    const next = !this.autoPairMarkdown();
    this.autoPairMarkdown.set(next);
    this.persist(this.AUTOPAIR_MARKDOWN_KEY, String(next));
  }

  toggleSyncSplitScroll() {
    const next = !this.syncSplitScroll();
    this.syncSplitScroll.set(next);
    this.persist(this.SYNC_SCROLL_KEY, String(next));
  }

  setEditorThemePreset(preset: EditorThemePreset) {
    this.editorThemePreset.set(preset);
    this.persist(this.THEME_PRESET_KEY, preset);
  }

  setCustomEditorCss(css: string) {
    this.customEditorCss.set(css);
    this.persist(this.CUSTOM_CSS_KEY, css);
  }

  suppressSpeedBurst(durationMs = 400) {
    this.suppressBurstUntil = Date.now() + durationMs;
  }

  syncContent(contentOrPlainText: string, isHtml = true) {
    const plain = isHtml ? this.extractPlainText(contentOrPlainText) : (contentOrPlainText || '');
    const chars = plain.length;
    const charsNoSpaces = plain.replace(/\s+/g, '').length;
    const trimmed = plain.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const lines = trimmed ? plain.split('\n').filter(l => l.length > 0).length : 0;
    const paragraphs = trimmed ? plain.split(/\n{1,}/).filter(l => l.trim().length > 0).length : 0;

    this.charCount.set(chars);
    this.charCountNoSpaces.set(charsNoSpaces);
    this.wordCount.set(words);
    this.lineCount.set(Math.max(lines, trimmed ? 1 : 0));
    this.paragraphCount.set(paragraphs);

    if (this.baselineWordCount === null) {
      this.baselineWordCount = words;
    }
    this.netWordsDelta.set(Math.max(0, words - this.baselineWordCount));
  }

  syncChapterSwitch(htmlContent: string) {
    const plain = this.extractPlainText(htmlContent);
    const trimmed = plain.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    this.baselineWordCount = words - this.netWordsDelta();
    this.syncContent(plain, false);
  }

  recordKeyDown(e: KeyboardEvent) {
    if (!e || e.isComposing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (Date.now() < this.suppressBurstUntil) return;

    const key = e.key;
    if (!key) return;

    const isCorrection = key === 'Backspace' || key === 'Delete';
    const isProductiveKey = key.length === 1 || key === 'Enter' || key === ' ';
    if (!isCorrection && !isProductiveKey) return;

    const now = Date.now();
    const prevAt = this.lastKeystrokeAt;
    this.lastKeystrokeAt = now;

    if (prevAt > 0) {
      const delta = now - prevAt;
      if (delta <= this.IDLE_THRESHOLD_MS) {
        this.activeTypingMs.update(ms => ms + delta);
      } else {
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
