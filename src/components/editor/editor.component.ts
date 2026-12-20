import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  effect,
  Output,
  EventEmitter,
  ChangeDetectorRef,
  OnDestroy,
  OnInit,
  ViewChild,
  ElementRef,
  AfterViewInit
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { BlockService } from '../../services/block.service';
import { AiService, Suggestion } from '../../services/ai.service';
import { AuthService } from '../../services/auth.service';
import { FontService } from '../../services/font.service';
import { OfflineService } from '../../services/offline.service';
import { VaultContextService } from '../../services/vault-context.service';
import { ModelService } from '../../services/model.service';
import { ThemeService } from '../../services/theme.service';
import {
  TypingAnalyticsService,
  EditorViewMode,
  EditorThemePreset
} from '../../services/typing-analytics.service';
import { MarkdownCodecService, OutlineHeading } from '../../services/markdown-codec.service';
import { ParaphraseModalComponent } from '../paraphrase/paraphrase-modal.component';
import { EditorAiBubbleComponent } from './editor-ai-bubble.component';
import { ModelPickerComponent } from '../ui';
import { copyTextSafely } from '../../utils/clipboard.util';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

interface ChapterHistoryState {
  past: string[];
  future: string[];
  lastSnapshot: string;
}

export interface SlashCommandItem {
  id: string;
  label: string;
  hint: string;
  icon: string;
  keywords: string;
}

interface ActiveMediaEditorState {
  type: 'math-block' | 'math-inline' | 'mermaid' | 'image';
  element: HTMLElement;
  value: string;
  alt?: string;
}

@Component({
  selector: 'app-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    ParaphraseModalComponent,
    EditorAiBubbleComponent,
    ModelPickerComponent
  ],
  host: {
    '(window:keydown)': 'onWindowKeyDown($event)',
    '(window:resize)': 'onWindowResize()'
  },
  templateUrl: './editor.component.html',
  styleUrl: './editor.component.scss'
})
export class EditorComponent implements OnInit, AfterViewInit, OnDestroy {
  blockService = inject(BlockService);
  aiService = inject(AiService);
  authService = inject(AuthService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  modelService = inject(ModelService);
  themeService = inject(ThemeService);
  typingAnalytics = inject(TypingAnalyticsService);
  markdownCodec = inject(MarkdownCodecService);
  private vaultContext = inject(VaultContextService);
  sanitizer = inject(DomSanitizer);
  cdr = inject(ChangeDetectorRef);

  @ViewChild('wysiwymEl') wysiwymEl?: ElementRef<HTMLDivElement>;
  @ViewChild('sourceEl') sourceEl?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('splitPreviewEl') splitPreviewEl?: ElementRef<HTMLDivElement>;

  @Output() focusModeChange = new EventEmitter<boolean>();
  @Output() requestExport = new EventEmitter<void>();
  @Output() requestFontPicker = new EventEmitter<void>();
  @Output() requestMetrics = new EventEmitter<void>();
  @Output() mobileEditingChange = new EventEmitter<boolean>();

  // Core Content State (HTML truth + synced Markdown buffer)
  editorContent = signal<string>('');
  markdownDraft = signal<string>('');
  safeContent = computed<SafeHtml>(() => this.sanitizer.bypassSecurityTrustHtml(this.editorContent()));
  splitPreviewHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.markdownCodec.markdownToHtml(this.markdownDraft()))
  );

  isFocusMode = signal(false);
  isCompactMobile = signal<boolean>(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  isMobileEditing = signal<boolean>(false);
  keyboardInsetBottom = signal<number>(0);
  editorNotice = signal<string | null>(null);
  showMobileMoreMenu = signal<boolean>(false);

  // Opera Mini Extreme Fallback State
  extremeDraftText = signal<string>('');
  extremeActionNotice = signal<string | null>(null);
  private lastExtremeSyncedKey: string | null = null;

  // Outline Panel State
  outlineHeadings = computed<OutlineHeading[]>(() => {
    if (this.typingAnalytics.editorViewMode() === 'source') {
      return this.markdownCodec.extractOutline(this.markdownDraft(), true);
    }
    return this.markdownCodec.extractOutline(this.editorContent(), false);
  });
  activeOutlineIndex = signal<number>(0);

  // Overlays & Contextual UI
  showSlashMenu = signal<boolean>(false);
  slashQuery = signal<string>('');
  slashSelectedIndex = signal<number>(0);
  slashTop = signal<number>(120);
  slashLeft = signal<number>(120);
  private slashTriggerRange: Range | null = null;

  showSelectionBar = signal<boolean>(false);
  selectionBarTop = signal<number>(0);
  selectionBarLeft = signal<number>(0);

  showTableToolbar = signal<boolean>(false);
  tableToolbarTop = signal<number>(0);
  tableToolbarLeft = signal<number>(0);
  private activeTableCell: HTMLTableCellElement | null = null;

  showFindBar = signal<boolean>(false);
  findQuery = signal<string>('');
  replaceQuery = signal<string>('');
  findCaseSensitive = signal<boolean>(false);
  findMatchCount = signal<number>(0);
  findActiveIndex = signal<number>(0);

  showExportInspector = signal<boolean>(false);
  exportFormat = signal<'markdown' | 'html' | 'pdf'>('markdown');

  showThemePanel = signal<boolean>(false);
  mediaEditor = signal<ActiveMediaEditorState | null>(null);
  mediaEditorPreview = computed<SafeHtml>(() => {
    const ed = this.mediaEditor();
    if (!ed) return '';
    if (ed.type === 'math-block' || ed.type === 'math-inline') {
      return this.sanitizer.bypassSecurityTrustHtml(
        this.markdownCodec.renderMathHtml(ed.value, ed.type === 'math-block')
      );
    }
    if (ed.type === 'mermaid') {
      return this.sanitizer.bypassSecurityTrustHtml(this.markdownCodec.renderMermaidSvg(ed.value));
    }
    return '';
  });

  // Selection, AI Bubble & Paraphrase State
  selectedText = signal<string>('');
  selectionWordCount = computed(() => {
    const t = this.selectedText().trim();
    return t ? t.split(/\s+/).length : 0;
  });
  surroundingContext = signal<string>('');
  contextBefore = signal<string>('');
  contextAfter = signal<string>('');
  showParaphraseModal = signal<boolean>(false);
  showAiBubble = signal<boolean>(false);
  aiBubbleTop = signal<number>(100);
  aiBubbleLeft = signal<number>(100);
  savedSelectedText = '';
  private savedRange: Range | null = null;

  // Linguix Review State
  isScanning = signal(false);
  scanResults = signal<Suggestion[]>([]);
  linguixScore = signal<number | null>(null);
  showReviewDrawer = signal(false);
  scanMessage = signal<string | null>(null);

  // Filtered/Unfiltered Redaction Preview
  showRedactedPreview = signal(false);
  redactedSafeContent = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.blockService.activeChapterRenderedHtml())
  );

  // Theme Presets
  readonly themePresets: { id: EditorThemePreset; label: string; bg: string; ink: string }[] = [
    { id: 'parchment', label: 'Parchment', bg: '#ffffff', ink: '#2c2824' },
    { id: 'crisp', label: 'Crisp Paper', bg: '#fdfdfd', ink: '#18181b' },
    { id: 'sepia', label: 'Soft Sepia', bg: '#f6efe2', ink: '#3b3022' },
    { id: 'charcoal', label: 'Charcoal', bg: '#1d1c19', ink: '#f2ede2' },
    { id: 'custom', label: 'Custom CSS', bg: '#f3efe6', ink: '#2c2824' }
  ];

  // Slash Commands Catalog
  readonly allSlashCommands: SlashCommandItem[] = [
    { id: 'h1', label: 'Heading 1', hint: 'Large chapter/act title (#)', icon: 'format_h1', keywords: 'h1 title heading' },
    { id: 'h2', label: 'Heading 2', hint: 'Section heading (##)', icon: 'format_h2', keywords: 'h2 section heading' },
    { id: 'h3', label: 'Heading 3', hint: 'Subsection heading (###)', icon: 'format_h3', keywords: 'h3 subsection' },
    { id: 'blockquote', label: 'Quote', hint: 'Editorial callout (>)', icon: 'format_quote', keywords: 'quote blockquote callout' },
    { id: 'checklist', label: 'Task Checklist', hint: 'Interactive checkboxes (- [ ])', icon: 'check_box', keywords: 'todo task check checklist' },
    { id: 'table', label: 'GFM Table', hint: 'Structured 3×3 table', icon: 'table_chart', keywords: 'table grid matrix gfm' },
    { id: 'code', label: 'Code Fence', hint: 'Syntax-highlighted block (```)', icon: 'code', keywords: 'code pre snippet fence' },
    { id: 'math', label: 'Math Block', hint: 'LaTeX equation ($$)', icon: 'functions', keywords: 'math latex equation formula' },
    { id: 'mermaid', label: 'Mermaid Diagram', hint: 'Flowchart or sequence diagram', icon: 'account_tree', keywords: 'diagram mermaid flowchart chart' },
    { id: 'image', label: 'Inline Image', hint: 'Embed image URL (![alt](url))', icon: 'image', keywords: 'image photo media img' },
    { id: 'hr', label: 'Scene Divider', hint: 'Horizontal rule (---)', icon: 'horizontal_rule', keywords: 'hr divider scene break line' },
    { id: 'ai_continue', label: 'AI: Continue Scene', hint: 'Draft the next paragraph', icon: 'auto_awesome', keywords: 'ai write continue draft' },
    { id: 'ai_paraphrase', label: 'AI: Paraphrase', hint: 'Rewrite selected text', icon: 'edit_note', keywords: 'ai paraphrase rewrite' }
  ];

  readonly filteredSlashCommands = computed<SlashCommandItem[]>(() => {
    const q = this.slashQuery().trim().toLowerCase();
    if (!q) return this.allSlashCommands;
    return this.allSlashCommands.filter(
      c => c.label.toLowerCase().includes(q) || c.keywords.includes(q) || c.hint.toLowerCase().includes(q)
    );
  });

  // Live WPM Sparkline
  readonly sparklinePolyline = computed(() => {
    const history = this.typingAnalytics.wpmHistory();
    if (!history || history.length === 0) return '';
    if (history.length === 1) return '0,22 220,22';
    const maxWpm = Math.max(...history, 40);
    return history
      .map((val, idx) => {
        const x = Math.round((idx / (history.length - 1)) * 220);
        const y = Math.round(36 - (val / maxWpm) * 30);
        return `${x},${Math.max(4, Math.min(36, y))}`;
      })
      .join(' ');
  });

  readonly sparklineArea = computed(() => {
    const line = this.sparklinePolyline();
    return line ? `0,40 ${line} 220,40` : '';
  });

  // Export Preview Content
  readonly exportPreviewText = computed(() => {
    const fmt = this.exportFormat();
    const html = this.editorContent() || this.blockService.activeChapterContent();
    if (fmt === 'markdown') {
      return this.markdownCodec.htmlToMarkdown(html);
    }
    return html;
  });

  // Scoped Theme Host Variables
  readonly editorSurfaceClass = computed(() => {
    const preset = this.typingAnalytics.editorThemePreset();
    return `editor-preset--${preset}`;
  });

  // Internal Buffers & Guards
  private isApplyingExternalContent = false;
  private isTyping = false;
  private touchDragging = false;
  private touchTimer: any = null;
  private inputDebounceTimer: any = null;
  private mdSyncTimer: any = null;
  private noticeTimer: any = null;
  private pendingEditTarget: { docId: string; chapterId: string; epoch: number; html: string } | null = null;
  private lastRenderedKey: string | null = null;
  private lastRenderedEpoch = 0;
  private lastPlainLength = 0;
  private isSyncingScroll = false;
  private readonly MAX_UNDO_STEPS = 60;
  private chapterHistory = new Map<string, ChapterHistoryState>();
  private boundSelectionChange = () => this.onDocumentSelectionChange();
  private boundVisualViewport = () => this.updateViewportMetrics();
  private boundCanvasScroll = () => this.onCanvasScroll();
  private scrollContainer: HTMLElement | null = null;
  private customStyleEl: HTMLStyleElement | null = null;

  constructor() {
    // Full reset on vault session epoch change
    effect(() => {
      const epoch = this.vaultContext.sessionEpoch();
      if (epoch !== this.lastRenderedEpoch) {
        this.lastRenderedEpoch = epoch;
        this.cancelPendingDebounce();
        this.chapterHistory.clear();
        this.lastRenderedKey = null;
        this.lastExtremeSyncedKey = null;
        this.isTyping = false;
        this.resetTransientEditorUi();
        this.typingAnalytics.resetSession();
      }
    });

    // Sync active chapter HTML -> native WYSIWYM + Markdown draft
    effect(() => {
      const docId = this.blockService.currentDocId();
      const activeId = this.blockService.activeChapterId();
      const content = this.blockService.activeChapterContent();
      const epoch = this.vaultContext.sessionEpoch();
      const compositeKey = docId && activeId ? `${docId}::${activeId}` : null;

      if (compositeKey !== this.lastRenderedKey || !this.isTyping) {
        const chapterChanged = compositeKey !== this.lastRenderedKey;
        if (chapterChanged) {
          this.flushPendingDebounceToOrigin();
          this.resetTransientEditorUi();
          this.typingAnalytics.syncChapterSwitch(content);
        } else {
          this.typingAnalytics.syncContent(content, true);
        }

        this.lastRenderedKey = compositeKey;
        this.lastRenderedEpoch = epoch;
        this.isTyping = false;
        const processed = this.markdownCodec.postProcessHtml(content || '<p></p>');
        this.editorContent.set(processed);
        this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(processed));
        this.lastPlainLength = this.typingAnalytics.charCount();

        if (compositeKey) {
          const existing = this.chapterHistory.get(compositeKey);
          if (!existing) {
            this.chapterHistory.set(compositeKey, { past: [], future: [], lastSnapshot: processed });
          } else if (!chapterChanged && processed !== existing.lastSnapshot) {
            this.pushHistorySnapshot(compositeKey, processed);
          }
        }

        if (chapterChanged || compositeKey !== this.lastExtremeSyncedKey) {
          this.lastExtremeSyncedKey = compositeKey;
          this.extremeDraftText.set(this.htmlToPlainTextForFallback(content));
        }

        this.applyHtmlToDom(processed, chapterChanged);
        this.cdr.markForCheck();
      }
    });

    // Apply user custom scoped CSS cleanly
    effect(() => {
      const preset = this.typingAnalytics.editorThemePreset();
      const css = this.typingAnalytics.customEditorCss();
      this.applyCustomScopedCss(preset === 'custom' ? css : '');
    });

    // Re-sync DOM whenever view mode reveals WYSIWYM element
    effect(() => {
      const mode = this.typingAnalytics.editorViewMode();
      if (mode === 'wysiwyg') {
        setTimeout(() => {
          this.applyHtmlToDom(this.editorContent(), false);
          this.updateFocusParagraphHighlight();
        }, 0);
      }
    });
  }

  ngOnInit() {
    if (typeof window !== 'undefined') {
      this.updateViewportMetrics();
      document.addEventListener('selectionchange', this.boundSelectionChange);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', this.boundVisualViewport);
        window.visualViewport.addEventListener('scroll', this.boundVisualViewport);
      }
    }
  }

  ngAfterViewInit() {
    this.applyHtmlToDom(this.editorContent(), false);
    this.scrollContainer = document.querySelector('.app-main-canvas');
    this.scrollContainer?.addEventListener('scroll', this.boundCanvasScroll, { passive: true });
    this.updateFocusParagraphHighlight();
  }

  ngOnDestroy() {
    this.flushPendingDebounceToOrigin();
    if (this.mdSyncTimer) clearTimeout(this.mdSyncTimer);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    if (this.touchTimer) clearTimeout(this.touchTimer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('selectionchange', this.boundSelectionChange);
    }
    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.removeEventListener('resize', this.boundVisualViewport);
      window.visualViewport.removeEventListener('scroll', this.boundVisualViewport);
    }
    this.scrollContainer?.removeEventListener('scroll', this.boundCanvasScroll);
    this.customStyleEl?.remove();
  }

  // --- Viewport & Mobile Ergonomics ---

  onWindowResize() {
    this.updateViewportMetrics();
  }

  private updateViewportMetrics() {
    if (typeof window === 'undefined') return;
    this.isCompactMobile.set(window.innerWidth < 768);
    if (window.visualViewport) {
      const vv = window.visualViewport;
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      this.keyboardInsetBottom.set(inset > 80 ? inset : 0);
    } else {
      this.keyboardInsetBottom.set(0);
    }
  }

  enterMobileEditMode() {
    this.isMobileEditing.set(true);
    this.mobileEditingChange.emit(true);
    setTimeout(() => {
      if (this.typingAnalytics.editorViewMode() === 'source') {
        this.sourceEl?.nativeElement?.focus();
      } else {
        this.wysiwymEl?.nativeElement?.focus();
      }
    }, 30);
  }

  exitMobileEditMode() {
    this.isMobileEditing.set(false);
    this.mobileEditingChange.emit(false);
    this.showSlashMenu.set(false);
    this.showSelectionBar.set(false);
    this.showTableToolbar.set(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  onEditorTouchStart() {
    this.touchDragging = true;
    if (this.touchTimer) clearTimeout(this.touchTimer);
  }

  onEditorTouchEnd() {
    if (this.touchTimer) clearTimeout(this.touchTimer);
    this.touchTimer = setTimeout(() => {
      this.touchDragging = false;
    }, 450);
  }

  onEditorFocus() {
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {}
    if (this.isCompactMobile()) {
      this.isMobileEditing.set(true);
      this.mobileEditingChange.emit(true);
    }
    this.updateFocusParagraphHighlight();
  }

  // --- Mode Switching ---

  setViewMode(mode: EditorViewMode) {
    const prev = this.typingAnalytics.editorViewMode();
    if (prev === mode) return;

    // Flush pending edits cleanly before translating
    if (prev === 'source' || prev === 'split') {
      const compiled = this.markdownCodec.markdownToHtml(this.markdownDraft());
      this.commitHtmlImmediate(compiled);
    } else {
      const currentHtml = this.wysiwymEl?.nativeElement?.innerHTML ?? this.editorContent();
      const processed = this.markdownCodec.postProcessHtml(currentHtml);
      this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(processed));
      this.commitHtmlImmediate(processed);
    }

    this.showSlashMenu.set(false);
    this.showSelectionBar.set(false);
    this.showTableToolbar.set(false);
    this.typingAnalytics.setEditorViewMode(mode);

    setTimeout(() => {
      if (mode === 'wysiwyg') {
        this.applyHtmlToDom(this.editorContent(), false);
        this.updateFocusParagraphHighlight();
      } else if (mode === 'source') {
        this.sourceEl?.nativeElement?.focus();
      }
      this.cdr.markForCheck();
    }, 10);
  }

  // --- Native WYSIWYM Surface Event Handlers ---

  private applyHtmlToDom(html: string, resetScroll: boolean) {
    const el = this.wysiwymEl?.nativeElement;
    if (!el) return;
    if (el.innerHTML === html && !resetScroll) return;
    this.isApplyingExternalContent = true;
    try {
      this.typingAnalytics.suppressSpeedBurst(280);
      el.innerHTML = html || '<p></p>';
      if (resetScroll && this.scrollContainer) {
        this.scrollContainer.scrollTop = 0;
      }
    } finally {
      this.isApplyingExternalContent = false;
    }
  }

  onWysiwymKeyDown(e: KeyboardEvent) {
    if (this.isApplyingExternalContent) return;

    // Slash menu keyboard navigation
    if (this.showSlashMenu()) {
      const items = this.filteredSlashCommands();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.slashSelectedIndex.update(i => (items.length ? (i + 1) % items.length : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.slashSelectedIndex.update(i => (items.length ? (i - 1 + items.length) % items.length : 0));
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const picked = items[this.slashSelectedIndex()];
        if (picked) this.executeSlashCommand(picked.id);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        this.showSlashMenu.set(false);
        return;
      }
    }

    // Undo / Redo shortcuts
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        this.redo();
      } else {
        this.undo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }

    // Find & Replace shortcut
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      this.openFindBar();
      return;
    }

    // Bold / Italic shortcuts
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      this.exec('bold');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      this.exec('italic');
      return;
    }

    // Table Tab navigation
    if (e.key === 'Tab' && this.handleTableTab(e)) {
      return;
    }

    // Handle block Markdown triggers on Space or Enter
    if (e.key === ' ' && this.tryConvertBlockShortcutOnSpace()) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && this.tryConvertFenceOrHrOnEnter()) {
      e.preventDefault();
      return;
    }

    // Auto-Pair brackets, quotes & Markdown symbols
    if (!e.ctrlKey && !e.metaKey && !e.altKey && this.tryAutoPairWysiwym(e)) {
      return;
    }

    // Live typing telemetry
    this.typingAnalytics.recordKeyDown(e);
  }

  onWysiwymInput(e: Event) {
    if (this.isApplyingExternalContent) return;
    const el = this.wysiwymEl?.nativeElement;
    if (!el) return;

    this.tryConvertInlineMarkdownShortcuts();
    this.detectSlashTrigger();

    const html = el.innerHTML;
    const prevLen = this.lastPlainLength;
    this.typingAnalytics.syncContent(html, true);
    const nextLen = this.typingAnalytics.charCount();
    this.lastPlainLength = nextLen;

    const ie = e as InputEvent | undefined;
    if (ie?.inputType && !ie.inputType.includes('Paste')) {
      const diff = nextLen - prevLen;
      if (this.typingAnalytics.totalKeystrokes() === 0 && diff !== 0) {
        this.typingAnalytics.recordInputDelta(diff > 0 ? diff : 0, diff < 0 ? Math.abs(diff) : 0);
      }
    }

    this.updateFocusParagraphHighlight();
    if (this.typingAnalytics.typewriterMode() && !this.touchDragging) {
      this.scrollCaretToCenter();
    }
    this.scheduleChapterSave(html);
  }

  onWysiwymClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Toggle task checklist checkbox
    const li = target.closest('ul.eloqui-checklist > li') as HTMLElement | null;
    if (li) {
      const rect = li.getBoundingClientRect();
      const hitWidth = this.isCompactMobile() ? 46 : 36;
      if (e.clientX - rect.left <= hitWidth || e.altKey) {
        e.preventDefault();
        const checked = li.getAttribute('data-checked') !== 'true';
        li.setAttribute('data-checked', checked ? 'true' : 'false');
        this.syncWysiwymImmediate();
        return;
      }
    }

    // 2. Click-to-edit Math block / Inline Math
    const mathBlock = target.closest('.eloqui-math-block') as HTMLElement | null;
    if (mathBlock) {
      this.mediaEditor.set({
        type: 'math-block',
        element: mathBlock,
        value: mathBlock.getAttribute('data-latex') || ''
      });
      return;
    }
    const mathInline = target.closest('.eloqui-math-inline') as HTMLElement | null;
    if (mathInline) {
      this.mediaEditor.set({
        type: 'math-inline',
        element: mathInline,
        value: mathInline.getAttribute('data-latex') || ''
      });
      return;
    }

    // 3. Click-to-edit Mermaid diagram
    const diagram = target.closest('.eloqui-diagram-block') as HTMLElement | null;
    if (diagram) {
      this.mediaEditor.set({
        type: 'mermaid',
        element: diagram,
        value: diagram.getAttribute('data-mermaid') || ''
      });
      return;
    }

    // 4. Click-to-edit inline Image
    if (target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      this.mediaEditor.set({
        type: 'image',
        element: img,
        value: img.getAttribute('src') || '',
        alt: img.getAttribute('alt') || ''
      });
      return;
    }

    // 5. Update active table micro-toolbar
    const cell = target.closest('td, th') as HTMLTableCellElement | null;
    if (cell && this.wysiwymEl?.nativeElement.contains(cell)) {
      this.activeTableCell = cell;
      this.positionTableToolbar(cell);
    } else {
      this.activeTableCell = null;
      this.showTableToolbar.set(false);
    }

    this.updateFocusParagraphHighlight();
  }

  onWysiwymPaste(e: ClipboardEvent) {
    e.preventDefault();
    this.typingAnalytics.suppressSpeedBurst(700);
    const clip = e.clipboardData;
    if (!clip) return;

    const htmlData = clip.getData('text/html');
    const plainData = clip.getData('text/plain');

    if (plainData && !htmlData && this.markdownCodec.looksLikeMarkdown(plainData)) {
      const converted = this.markdownCodec.markdownToHtml(plainData);
      document.execCommand('insertHTML', false, converted);
      this.showNotice('Pasted Markdown converted cleanly.');
    } else if (htmlData) {
      const clean = this.markdownCodec.sanitizePastedHtml(htmlData);
      document.execCommand('insertHTML', false, clean || this.markdownCodec.escapeHtml(plainData));
    } else if (plainData) {
      if (this.markdownCodec.looksLikeMarkdown(plainData)) {
        document.execCommand('insertHTML', false, this.markdownCodec.markdownToHtml(plainData));
        this.showNotice('Pasted Markdown converted cleanly.');
      } else {
        document.execCommand('insertText', false, plainData);
      }
    }

    this.syncWysiwymImmediate();
  }

  onWysiwymBlur() {
    this.isTyping = false;
    this.flushPendingDebounceToOrigin();
  }

  // --- Markdown Source / Split Mode Handlers ---

  onSourceInput(val: string) {
    this.markdownDraft.set(val);
    this.isTyping = true;
    this.typingAnalytics.syncContent(val, false);
    this.lastPlainLength = this.typingAnalytics.charCount();

    if (this.mdSyncTimer) clearTimeout(this.mdSyncTimer);
    this.mdSyncTimer = setTimeout(() => {
      const html = this.markdownCodec.markdownToHtml(val);
      this.editorContent.set(html);
      this.scheduleChapterSave(html);
    }, 180);
  }

  onSourceKeyDown(e: KeyboardEvent) {
    const ta = e.target as HTMLTextAreaElement;
    if (!ta) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      this.openFindBar();
      return;
    }

    // Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const val = ta.value;
      const next = val.slice(0, start) + '  ' + val.slice(end);
      ta.value = next;
      ta.selectionStart = ta.selectionEnd = start + 2;
      this.onSourceInput(next);
      return;
    }

    // Smart list / checklist continuation on Enter
    if (e.key === 'Enter' && !e.shiftKey) {
      const start = ta.selectionStart;
      const val = ta.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const line = val.slice(lineStart, start);
      const taskMatch = /^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/.exec(line);
      const bulletMatch = /^(\s*[-*]\s+)(.*)$/.exec(line);
      const numMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);

      if (taskMatch && taskMatch[2].trim()) {
        e.preventDefault();
        const prefix = taskMatch[1].replace(/\[[xX]\]/, '[ ]');
        this.insertIntoTextarea(ta, `\n${prefix}`);
        return;
      }
      if (bulletMatch && bulletMatch[2].trim()) {
        e.preventDefault();
        this.insertIntoTextarea(ta, `\n${bulletMatch[1]}`);
        return;
      }
      if (numMatch && numMatch[3].trim()) {
        e.preventDefault();
        const nextNum = Number(numMatch[2]) + 1;
        this.insertIntoTextarea(ta, `\n${numMatch[1]}${nextNum}. `);
        return;
      }
    }

    // Auto-pair in Source textarea
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const pair = this.getAutoPairMap(e.key);
      if (pair) {
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const val = ta.value;
        if (start === end && val[start] === e.key && pair.open === pair.close) {
          e.preventDefault();
          ta.selectionStart = ta.selectionEnd = start + 1;
          return;
        }
        if (start === end && val[start] === pair.close && e.key === pair.close) {
          e.preventDefault();
          ta.selectionStart = ta.selectionEnd = start + 1;
          return;
        }
        if (e.key === pair.open) {
          e.preventDefault();
          const selected = val.slice(start, end);
          const next = val.slice(0, start) + pair.open + selected + pair.close + val.slice(end);
          ta.value = next;
          ta.selectionStart = start + 1;
          ta.selectionEnd = start + 1 + selected.length;
          this.onSourceInput(next);
          return;
        }
      }
    }

    this.typingAnalytics.recordKeyDown(e);
  }

  onSourceScroll() {
    if (!this.typingAnalytics.syncSplitScroll() || this.isSyncingScroll) return;
    const src = this.sourceEl?.nativeElement;
    const prev = this.splitPreviewEl?.nativeElement;
    if (!src || !prev) return;
    this.isSyncingScroll = true;
    const ratio = src.scrollTop / Math.max(1, src.scrollHeight - src.clientHeight);
    prev.scrollTop = ratio * Math.max(0, prev.scrollHeight - prev.clientHeight);
    requestAnimationFrame(() => (this.isSyncingScroll = false));
  }

  onSplitPreviewScroll() {
    if (!this.typingAnalytics.syncSplitScroll() || this.isSyncingScroll) return;
    const src = this.sourceEl?.nativeElement;
    const prev = this.splitPreviewEl?.nativeElement;
    if (!src || !prev) return;
    this.isSyncingScroll = true;
    const ratio = prev.scrollTop / Math.max(1, prev.scrollHeight - prev.clientHeight);
    src.scrollTop = ratio * Math.max(0, src.scrollHeight - src.clientHeight);
    requestAnimationFrame(() => (this.isSyncingScroll = false));
  }

  private insertIntoTextarea(ta: HTMLTextAreaElement, text: string) {
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const next = ta.value.slice(0, start) + text + ta.value.slice(end);
    ta.value = next;
    ta.selectionStart = ta.selectionEnd = start + text.length;
    this.onSourceInput(next);
  }

  // --- Live Typora Markdown Shortcuts ---

  private getCaretBlock(): HTMLElement | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const root = this.wysiwymEl?.nativeElement;
    if (!root) return null;
    let node: Node | null = sel.anchorNode;
    if (!node || !root.contains(node)) return null;
    while (node && node.parentElement !== root) {
      node = node.parentElement;
    }
    return node instanceof HTMLElement ? node : null;
  }

  private ensureCaretParagraph(): HTMLElement | null {
    const sel = window.getSelection();
    const root = this.wysiwymEl?.nativeElement;
    if (!sel || !root || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const container = range.startContainer;
    if (container.parentElement !== root) return this.getCaretBlock();

    const offset = range.startOffset;
    const isBlockEl = (n: Node) =>
      n.nodeType === Node.ELEMENT_NODE &&
      ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR', 'FIGURE'].includes(
        (n as Element).tagName
      );

    // Gather contiguous inline siblings on the same line
    let startNode: Node = container;
    while (startNode.previousSibling && !isBlockEl(startNode.previousSibling)) {
      startNode = startNode.previousSibling;
    }
    const lineNodes: Node[] = [];
    let cur: Node | null = startNode;
    while (cur && !isBlockEl(cur)) {
      lineNodes.push(cur);
      cur = cur.nextSibling;
    }
    const p = document.createElement('p');
    root.insertBefore(p, lineNodes[0]);
    for (const n of lineNodes) p.appendChild(n);

    try {
      const restored = document.createRange();
      restored.setStart(container, Math.min(offset, container.textContent?.length ?? 0));
      restored.collapse(true);
      sel.removeAllRanges();
      sel.addRange(restored);
    } catch {}
    return p;
  }

  private tryConvertBlockShortcutOnSpace(): boolean {
    const sel = window.getSelection();
    const root = this.wysiwymEl?.nativeElement;
    if (!sel || !sel.isCollapsed || !root || sel.rangeCount === 0) return false;

    let block = this.getCaretBlock();
    if (!block) {
      block = this.ensureCaretParagraph();
    }
    if (!block || ['PRE', 'TABLE', 'CODE'].includes(block.tagName)) return false;

    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType !== Node.TEXT_NODE) return false;
    const before = (range.startContainer.textContent || '').slice(0, range.startOffset).replace(/\u00A0/g, ' ');

    const replaceBlockWith = (el: HTMLElement, caretTarget?: HTMLElement) => {
      const target = caretTarget || el;
      const tail = (range.startContainer.textContent || '').slice(range.startOffset);
      target.textContent = tail;
      if (!tail) target.innerHTML = '<br>';
      block!.replaceWith(el);
      this.placeCaretInside(target);
      this.syncWysiwymImmediate();
    };

    const headingMatch = /^(#{1,6})$/.exec(before);
    if (headingMatch) {
      const h = document.createElement(`h${headingMatch[1].length}`);
      replaceBlockWith(h);
      return true;
    }

    if (before === '>') {
      const bq = document.createElement('blockquote');
      replaceBlockWith(bq);
      return true;
    }

    const taskMatch = /^(?:-\s*)?\[([ xX]?)\]$/.exec(before);
    if (taskMatch) {
      const checked = taskMatch[1].toLowerCase() === 'x';
      const activeLi = (range.startContainer.parentElement?.closest('li') as HTMLElement | null) || null;
      const ul = document.createElement('ul');
      ul.className = 'eloqui-checklist';
      const li = document.createElement('li');
      li.setAttribute('data-checked', checked ? 'true' : 'false');
      li.innerHTML = '<br>';
      ul.appendChild(li);

      if (activeLi && activeLi.parentElement?.tagName === 'UL' && activeLi.parentElement.children.length > 1) {
        activeLi.replaceWith(li);
        activeLi.parentElement.classList.add('eloqui-checklist');
      } else {
        block.replaceWith(ul);
      }
      this.placeCaretInside(li);
      this.syncWysiwymImmediate();
      return true;
    }

    if (before === '-' || before === '*' || before === '+') {
      const ul = document.createElement('ul');
      const li = document.createElement('li');
      ul.appendChild(li);
      replaceBlockWith(ul, li);
      return true;
    }

    if (/^1\.$/.test(before)) {
      const ol = document.createElement('ol');
      const li = document.createElement('li');
      ol.appendChild(li);
      replaceBlockWith(ol, li);
      return true;
    }

    return false;
  }

  private tryConvertFenceOrHrOnEnter(): boolean {
    const block = this.getCaretBlock();
    if (!block || !this.wysiwymEl?.nativeElement) return false;
    const text = (block.textContent || '').trim();

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(text)) {
      const hr = document.createElement('hr');
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      block.replaceWith(hr, p);
      this.placeCaretInside(p);
      this.syncWysiwymImmediate();
      return true;
    }

    if (text === '$$') {
      const div = document.createElement('div');
      div.className = 'eloqui-math-block';
      div.setAttribute('contenteditable', 'false');
      div.setAttribute('data-latex', 'E = mc^2');
      div.innerHTML = this.markdownCodec.renderMathHtml('E = mc^2', true);
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      block.replaceWith(div, p);
      this.mediaEditor.set({ type: 'math-block', element: div, value: 'E = mc^2' });
      this.syncWysiwymImmediate();
      return true;
    }

    const fenceMatch = /^```([a-zA-Z0-9_+-]*)$/.exec(text);
    if (fenceMatch) {
      const lang = (fenceMatch[1] || 'text').toLowerCase();
      if (lang === 'mermaid') {
        const defaultSrc = 'flowchart LR\n  A[Idea] --> B[Draft]\n  B --> C[Publish]';
        const div = document.createElement('div');
        div.className = 'eloqui-diagram-block';
        div.setAttribute('contenteditable', 'false');
        div.setAttribute('data-mermaid', defaultSrc);
        div.innerHTML = `<span class="eloqui-diagram-label">Mermaid · tap to edit</span>${this.markdownCodec.renderMermaidSvg(defaultSrc)}`;
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        block.replaceWith(div, p);
        this.mediaEditor.set({ type: 'mermaid', element: div, value: defaultSrc });
        this.syncWysiwymImmediate();
        return true;
      }
      const pre = document.createElement('pre');
      pre.setAttribute('data-lang', lang);
      const code = document.createElement('code');
      code.className = `language-${lang}`;
      code.textContent = '// Code block';
      pre.appendChild(code);
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      block.replaceWith(pre, p);
      this.placeCaretInside(code);
      this.syncWysiwymImmediate();
      return true;
    }

    return false;
  }

  private tryConvertInlineMarkdownShortcuts() {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const parentEl = node.parentElement;
    if (!parentEl || parentEl.closest('code, pre')) return;

    const text = node.textContent || '';
    const offset = sel.anchorOffset;
    const before = text.slice(0, offset);

    const rules: { regex: RegExp; render: (m: RegExpExecArray) => HTMLElement }[] = [
      {
        regex: /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/,
        render: m => {
          const img = document.createElement('img');
          img.src = m[2];
          img.alt = m[1];
          img.className = 'eloqui-md-img';
          img.setAttribute('referrerpolicy', 'no-referrer');
          return img;
        }
      },
      {
        regex: /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/,
        render: m => {
          const a = document.createElement('a');
          a.href = m[2];
          a.textContent = m[1];
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          return a;
        }
      },
      {
        regex: /\*\*([^*\n]+?)\*\*$/,
        render: m => {
          const el = document.createElement('strong');
          el.textContent = m[1];
          return el;
        }
      },
      {
        regex: /~~([^~\n]+?)~~$/,
        render: m => {
          const el = document.createElement('del');
          el.textContent = m[1];
          return el;
        }
      },
      {
        regex: /`([^`\n]+?)`$/,
        render: m => {
          const el = document.createElement('code');
          el.textContent = m[1];
          return el;
        }
      },
      {
        regex: /(?<!\*)\*([^*\n]+?)\*$/,
        render: m => {
          const el = document.createElement('em');
          el.textContent = m[1];
          return el;
        }
      },
      {
        regex: /(?<!\$)\$([^$\n]+?)\$$/,
        render: m => {
          const span = document.createElement('span');
          span.className = 'eloqui-math-inline';
          span.setAttribute('contenteditable', 'false');
          span.setAttribute('data-latex', m[1].trim());
          span.innerHTML = this.markdownCodec.renderMathHtml(m[1].trim(), false);
          return span;
        }
      }
    ];

    for (const rule of rules) {
      const m = rule.regex.exec(before);
      if (m) {
        const startIdx = before.length - m[0].length;
        const after = text.slice(offset);
        const beforeNode = document.createTextNode(before.slice(0, startIdx));
        const formatted = rule.render(m);
        const trail = document.createTextNode(after.startsWith(' ') ? after : '\u200B' + after);

        const frag = document.createDocumentFragment();
        if (beforeNode.textContent) frag.appendChild(beforeNode);
        frag.appendChild(formatted);
        frag.appendChild(trail);

        node.parentNode?.replaceChild(frag, node);

        const nextRange = document.createRange();
        nextRange.setStart(trail, trail.textContent?.startsWith('\u200B') ? 1 : 0);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        return;
      }
    }
  }

  private getAutoPairMap(key: string): { open: string; close: string } | null {
    const bracketPairs: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
    const mdPairs: Record<string, string> = { '*': '*', '_': '_', '`': '`', '~': '~', '$': '$' };
    if (this.typingAnalytics.autoPairBrackets() && bracketPairs[key]) {
      return { open: key, close: bracketPairs[key] };
    }
    if (this.typingAnalytics.autoPairMarkdown() && mdPairs[key]) {
      return { open: key, close: mdPairs[key] };
    }
    return null;
  }

  private tryAutoPairWysiwym(e: KeyboardEvent): boolean {
    const pair = this.getAutoPairMap(e.key);
    if (!pair) return false;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    const parentEl = range.startContainer.parentElement;
    if (parentEl?.closest('code, pre')) return false;

    // Skip over matching closing character
    if (sel.isCollapsed && range.startContainer.nodeType === Node.TEXT_NODE) {
      const nextChar = (range.startContainer.textContent || '')[range.startOffset];
      if (nextChar === pair.close && e.key === pair.close) {
        e.preventDefault();
        range.setStart(range.startContainer, range.startOffset + 1);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
    }

    // Wrap selected text or insert pair with caret inside
    if (!sel.isCollapsed) {
      e.preventDefault();
      const text = sel.toString();
      document.execCommand('insertText', false, `${pair.open}${text}${pair.close}`);
      return true;
    }

    return false;
  }

  private clearPrefix(node: Node, endOffset: number) {
    if (node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent || '';
    node.textContent = text.slice(endOffset);
  }

  private placeCaretInside(el: HTMLElement) {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // --- Focus Mode Block Emphasis & Typewriter Mode ---

  private updateFocusParagraphHighlight() {
    const root = this.wysiwymEl?.nativeElement;
    if (!root) return;
    const active = this.typingAnalytics.focusParagraphMode() ? this.getCaretBlock() : null;
    Array.from(root.children).forEach(child => {
      if (active && child === active) {
        child.classList.add('eloqui-block-active');
      } else {
        child.classList.remove('eloqui-block-active');
      }
    });
  }

  private scrollCaretToCenter() {
    const container = this.scrollContainer;
    if (!container) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.top === 0 && rect.bottom === 0)) return;
    const cRect = container.getBoundingClientRect();
    const targetOffset = rect.top - cRect.top - cRect.height * 0.42;
    if (Math.abs(targetOffset) > 28) {
      container.scrollBy({ top: targetOffset, behavior: 'smooth' });
    }
  }

  private onCanvasScroll() {
    // Update active Outline heading based on scroll position
    const root = this.wysiwymEl?.nativeElement;
    if (!root) return;
    const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    if (headings.length === 0) return;
    let activeIdx = 0;
    headings.forEach((h, idx) => {
      if (h.getBoundingClientRect().top <= 160) {
        activeIdx = idx;
      }
    });
    this.activeOutlineIndex.set(activeIdx);
  }

  jumpToOutlineHeading(heading: OutlineHeading) {
    if (this.typingAnalytics.editorViewMode() === 'source') {
      const ta = this.sourceEl?.nativeElement;
      if (ta) {
        const lineIndex = Number(heading.id.replace('md-h-', '')) || 0;
        const lines = ta.value.split('\n');
        let pos = 0;
        for (let i = 0; i < lineIndex; i++) pos += (lines[i]?.length || 0) + 1;
        ta.focus();
        ta.setSelectionRange(pos, pos);
      }
    } else {
      const root = this.wysiwymEl?.nativeElement;
      const headings = root?.querySelectorAll('h1, h2, h3, h4, h5, h6');
      const target = headings?.[heading.index] as HTMLElement | undefined;
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    this.activeOutlineIndex.set(heading.index);
    if (this.isCompactMobile()) {
      this.typingAnalytics.setOutlineOpen(false);
    }
  }

  // --- Slash ("/") Commands & Insert Sheet ---

  private detectSlashTrigger() {
    const sel = window.getSelection();
    const root = this.wysiwymEl?.nativeElement;
    if (!sel || !sel.isCollapsed || !root || sel.rangeCount === 0) {
      this.showSlashMenu.set(false);
      return;
    }
    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType !== Node.TEXT_NODE) {
      this.showSlashMenu.set(false);
      return;
    }
    const text = (range.startContainer.textContent || '').slice(0, range.startOffset);
    const match = /(?:^|\s)\/([a-zA-Z0-9_-]*)$/.exec(text);
    if (!match) {
      this.showSlashMenu.set(false);
      this.slashTriggerRange = null;
      return;
    }

    const q = match[1] || '';
    this.slashQuery.set(q);
    this.slashSelectedIndex.set(0);

    const slashStart = range.startOffset - q.length - 1;
    const triggerRange = document.createRange();
    triggerRange.setStart(range.startContainer, Math.max(0, slashStart));
    triggerRange.setEnd(range.startContainer, range.startOffset);
    this.slashTriggerRange = triggerRange;

    const rect = range.getBoundingClientRect();
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    this.slashTop.set(Math.min(window.innerHeight - 280, Math.max(72, rect.bottom + 8)));
    this.slashLeft.set(Math.min(winW - 300, Math.max(16, rect.left)));
    this.showSlashMenu.set(true);
  }

  openInsertSheet() {
    this.slashQuery.set('');
    this.slashSelectedIndex.set(0);
    this.slashTriggerRange = null;
    this.showSlashMenu.set(true);
  }

  executeSlashCommand(id: string) {
    this.showSlashMenu.set(false);

    if (this.slashTriggerRange && this.typingAnalytics.editorViewMode() !== 'source') {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(this.slashTriggerRange);
        document.execCommand('delete');
      }
      this.slashTriggerRange = null;
    }

    if (this.typingAnalytics.editorViewMode() === 'source') {
      this.insertMarkdownSnippetIntoSource(id);
      return;
    }

    this.wysiwymEl?.nativeElement?.focus();
    switch (id) {
      case 'h1': this.exec('formatBlock', 'h1'); break;
      case 'h2': this.exec('formatBlock', 'h2'); break;
      case 'h3': this.exec('formatBlock', 'h3'); break;
      case 'blockquote': this.exec('formatBlock', 'blockquote'); break;
      case 'checklist': this.insertChecklist(); break;
      case 'table': this.insertTable(); break;
      case 'code': this.insertCodeFence(); break;
      case 'math': this.insertMathBlock(); break;
      case 'mermaid': this.insertMermaidBlock(); break;
      case 'image': this.insertImageBlock(); break;
      case 'hr': this.exec('insertHorizontalRule'); break;
      case 'ai_continue': void this.runSlashAiContinue(); break;
      case 'ai_paraphrase': this.openParaphraseModal(); break;
    }
  }

  private insertMarkdownSnippetIntoSource(id: string) {
    const ta = this.sourceEl?.nativeElement;
    if (!ta) return;
    const snippets: Record<string, string> = {
      h1: '\n# Heading 1\n',
      h2: '\n## Heading 2\n',
      h3: '\n### Heading 3\n',
      blockquote: '\n> Quote text\n',
      checklist: '\n- [ ] First task\n- [ ] Second task\n',
      table: '\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Cell | Cell | Cell |\n',
      code: '\n```typescript\n// Code here\n```\n',
      math: '\n$$\nE = mc^2\n$$\n',
      mermaid: '\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n',
      image: '\n![Image description](https://)\n',
      hr: '\n---\n'
    };
    if (snippets[id]) {
      this.insertIntoTextarea(ta, snippets[id]);
    } else if (id === 'ai_continue') {
      void this.runSlashAiContinue();
    } else if (id === 'ai_paraphrase') {
      this.openParaphraseModal();
    }
  }

  insertChecklist() {
    const sel = this.selectedText().trim() || 'First task or story beat';
    const html = `<ul class="eloqui-checklist"><li data-checked="false">${this.markdownCodec.escapeHtml(sel)}</li><li data-checked="false">Next item</li></ul><p></p>`;
    document.execCommand('insertHTML', false, html);
    this.syncWysiwymImmediate();
  }

  insertTable() {
    const html =
      `<div class="eloqui-table-scroll"><table>` +
      `<thead><tr><th>Beat</th><th>Character</th><th>Notes</th></tr></thead>` +
      `<tbody><tr><td>Opening</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>Turning Point</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody>` +
      `</table></div><p></p>`;
    document.execCommand('insertHTML', false, html);
    this.syncWysiwymImmediate();
  }

  insertCodeFence() {
    const html = `<pre data-lang="typescript"><code class="language-typescript">// Code or technical notes\n</code></pre><p></p>`;
    document.execCommand('insertHTML', false, html);
    this.syncWysiwymImmediate();
  }

  insertMathBlock() {
    const html =
      `<div class="eloqui-math-block" contenteditable="false" data-latex="E = mc^2">` +
      `${this.markdownCodec.renderMathHtml('E = mc^2', true)}</div><p></p>`;
    document.execCommand('insertHTML', false, html);
    this.syncWysiwymImmediate();
    const block = this.wysiwymEl?.nativeElement.querySelector('.eloqui-math-block:last-of-type') as HTMLElement | null;
    if (block) {
      this.mediaEditor.set({ type: 'math-block', element: block, value: 'E = mc^2' });
    }
  }

  insertMermaidBlock() {
    const src = 'flowchart LR\n  A[Outline] --> B[Draft]\n  B --> C[Revise]';
    const html =
      `<div class="eloqui-diagram-block" contenteditable="false" data-mermaid="${this.markdownCodec.escapeAttr(src)}">` +
      `<span class="eloqui-diagram-label">Mermaid · tap to edit</span>${this.markdownCodec.renderMermaidSvg(src)}</div><p></p>`;
    document.execCommand('insertHTML', false, html);
    this.syncWysiwymImmediate();
  }

  insertImageBlock() {
    const img = document.createElement('img');
    img.src = 'https://';
    img.alt = 'Illustration';
    img.className = 'eloqui-md-img';
    this.mediaEditor.set({ type: 'image', element: img, value: '', alt: '' });
  }

  // --- Math / Diagram / Image Inline Editor ---

  applyMediaEditor() {
    const ed = this.mediaEditor();
    if (!ed) return;
    if (ed.type === 'image') {
      const url = ed.value.trim();
      if (!url) {
        this.mediaEditor.set(null);
        return;
      }
      if (!ed.element.isConnected) {
        const html = `<p><img src="${this.markdownCodec.escapeAttr(url)}" alt="${this.markdownCodec.escapeAttr(ed.alt || '')}" class="eloqui-md-img" referrerpolicy="no-referrer"></p>`;
        this.wysiwymEl?.nativeElement?.focus();
        document.execCommand('insertHTML', false, html);
      } else {
        ed.element.setAttribute('src', url);
        ed.element.setAttribute('alt', ed.alt || '');
      }
    } else if (ed.type === 'math-block' || ed.type === 'math-inline') {
      const expr = ed.value.trim();
      ed.element.setAttribute('data-latex', expr);
      ed.element.innerHTML = this.markdownCodec.renderMathHtml(expr, ed.type === 'math-block');
    } else if (ed.type === 'mermaid') {
      const src = ed.value.trim();
      ed.element.setAttribute('data-mermaid', src);
      ed.element.innerHTML = `<span class="eloqui-diagram-label">Mermaid · tap to edit</span>${this.markdownCodec.renderMermaidSvg(src)}`;
    }
    this.mediaEditor.set(null);
    this.syncWysiwymImmediate();
  }

  deleteMediaElement() {
    const ed = this.mediaEditor();
    if (ed?.element?.isConnected) {
      ed.element.remove();
      this.syncWysiwymImmediate();
    }
    this.mediaEditor.set(null);
  }

  // --- Interactive GFM Table Controls ---

  private handleTableTab(e: KeyboardEvent): boolean {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const node = sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
    const cell = node?.closest('td, th') as HTMLTableCellElement | null;
    if (!cell || !this.wysiwymEl?.nativeElement.contains(cell)) return false;

    const table = cell.closest('table');
    if (!table) return false;
    e.preventDefault();

    const cells = Array.from(table.querySelectorAll('th, td')) as HTMLTableCellElement[];
    const idx = cells.indexOf(cell);
    const nextIdx = e.shiftKey ? idx - 1 : idx + 1;

    if (nextIdx >= 0 && nextIdx < cells.length) {
      this.placeCaretInside(cells[nextIdx]);
      this.activeTableCell = cells[nextIdx];
      this.positionTableToolbar(cells[nextIdx]);
      return true;
    }

    if (!e.shiftKey && nextIdx === cells.length) {
      this.activeTableCell = cell;
      this.tableAddRow('after');
      return true;
    }
    return true;
  }

  private positionTableToolbar(cell: HTMLTableCellElement) {
    const table = cell.closest('table');
    if (!table) return;
    const rect = table.getBoundingClientRect();
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    this.tableToolbarTop.set(Math.max(68, rect.top - 42));
    this.tableToolbarLeft.set(Math.min(Math.max(12, rect.left), Math.max(12, winW - 360)));
    this.showTableToolbar.set(true);
  }

  tableAddRow(where: 'before' | 'after') {
    const cell = this.activeTableCell;
    const row = cell?.closest('tr') as HTMLTableRowElement | null;
    const table = cell?.closest('table');
    if (!row || !table) return;
    const colCount = row.cells.length || 1;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement('td');
      td.innerHTML = '&nbsp;';
      newRow.appendChild(td);
    }
    if (where === 'before') {
      row.parentNode?.insertBefore(newRow, row);
    } else if (row.parentElement?.tagName === 'THEAD') {
      const tbody = table.querySelector('tbody') || table.appendChild(document.createElement('tbody'));
      tbody.insertBefore(newRow, tbody.firstChild);
    } else {
      row.parentNode?.insertBefore(newRow, row.nextSibling);
    }
    this.syncWysiwymImmediate();
  }

  tableDeleteRow() {
    const row = this.activeTableCell?.closest('tr');
    const table = this.activeTableCell?.closest('table');
    if (!row || !table) return;
    if (table.querySelectorAll('tr').length <= 1) {
      this.tableDelete();
      return;
    }
    row.remove();
    this.showTableToolbar.set(false);
    this.activeTableCell = null;
    this.syncWysiwymImmediate();
  }

  tableAddColumn(where: 'before' | 'after') {
    const cell = this.activeTableCell;
    const table = cell?.closest('table');
    if (!cell || !table) return;
    const colIdx = cell.cellIndex;
    table.querySelectorAll('tr').forEach(tr => {
      const isHeader = tr.parentElement?.tagName === 'THEAD';
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      newCell.innerHTML = isHeader ? 'Header' : '&nbsp;';
      const ref = tr.cells[colIdx];
      if (where === 'before' && ref) {
        tr.insertBefore(newCell, ref);
      } else if (ref?.nextSibling) {
        tr.insertBefore(newCell, ref.nextSibling);
      } else {
        tr.appendChild(newCell);
      }
    });
    this.syncWysiwymImmediate();
  }

  tableDeleteColumn() {
    const cell = this.activeTableCell;
    const table = cell?.closest('table');
    if (!cell || !table) return;
    const colIdx = cell.cellIndex;
    const colCount = table.rows[0]?.cells.length || 0;
    if (colCount <= 1) {
      this.tableDelete();
      return;
    }
    table.querySelectorAll('tr').forEach(tr => {
      if (tr.cells[colIdx]) tr.deleteCell(colIdx);
    });
    this.syncWysiwymImmediate();
  }

  tableAlignColumn(align: 'left' | 'center' | 'right') {
    const cell = this.activeTableCell;
    const table = cell?.closest('table');
    if (!cell || !table) return;
    const colIdx = cell.cellIndex;
    table.querySelectorAll('tr').forEach(tr => {
      const target = tr.cells[colIdx];
      if (target) {
        target.style.textAlign = align;
        target.setAttribute('data-align', align);
      }
    });
    this.syncWysiwymImmediate();
  }

  tableDelete() {
    const table = this.activeTableCell?.closest('table');
    if (!table) return;
    const wrap = table.closest('.eloqui-table-scroll');
    (wrap || table).remove();
    this.activeTableCell = null;
    this.showTableToolbar.set(false);
    this.syncWysiwymImmediate();
  }

  // --- Selection Tracking & Floating Toolbar ---

  private onDocumentSelectionChange() {
    if (this.showParaphraseModal() || this.showAiBubble()) return;
    if (this.typingAnalytics.editorViewMode() === 'source') {
      const ta = this.sourceEl?.nativeElement;
      if (ta) {
        const text = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
        this.selectedText.set(text);
        if (text) this.savedSelectedText = text;
      }
      this.showSelectionBar.set(false);
      return;
    }

    const sel = window.getSelection();
    const root = this.wysiwymEl?.nativeElement;
    if (!sel || !root || sel.rangeCount === 0) {
      this.showSelectionBar.set(false);
      return;
    }

    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) {
      this.showSelectionBar.set(false);
      return;
    }

    this.updateFocusParagraphHighlight();

    const text = sel.toString().trim();
    if (!text) {
      this.selectedText.set('');
      this.showSelectionBar.set(false);
      return;
    }

    this.savedSelectedText = text;
    this.selectedText.set(text);
    this.savedRange = range.cloneRange();

    const bodyText = this.typingAnalytics.extractPlainText(this.editorContent());
    const idx = bodyText.indexOf(text);
    const before = idx !== -1 ? bodyText.substring(Math.max(0, idx - 800), idx) : '';
    const after = idx !== -1 ? bodyText.substring(idx + text.length, Math.min(bodyText.length, idx + text.length + 800)) : '';
    this.contextBefore.set(before);
    this.contextAfter.set(after);
    this.surroundingContext.set(before || after ? `${before} >>> [TARGET: "${text}"] <<< ${after}` : text);

    // Floating bar only on desktop; mobile routes selection actions through the bottom dock
    if (!this.isCompactMobile()) {
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        const winW = window.innerWidth;
        this.selectionBarTop.set(Math.max(66, rect.top - 50));
        this.selectionBarLeft.set(Math.min(Math.max(12, rect.left + rect.width / 2 - 190), Math.max(12, winW - 400)));
        this.showSelectionBar.set(true);
      }
    } else {
      this.showSelectionBar.set(false);
    }
  }

  // --- Find & Replace ---

  openFindBar() {
    this.showFindBar.set(true);
    this.refreshFindMatches();
  }

  closeFindBar() {
    this.showFindBar.set(false);
    this.findQuery.set('');
    this.findMatchCount.set(0);
    this.findActiveIndex.set(0);
  }

  onFindQueryChange(q: string) {
    this.findQuery.set(q);
    this.findActiveIndex.set(0);
    this.refreshFindMatches();
  }

  toggleFindCase() {
    this.findCaseSensitive.update(v => !v);
    this.refreshFindMatches();
  }

  refreshFindMatches() {
    const q = this.findQuery();
    if (!q) {
      this.findMatchCount.set(0);
      return;
    }
    const sourceText =
      this.typingAnalytics.editorViewMode() === 'source'
        ? this.markdownDraft()
        : this.typingAnalytics.extractPlainText(this.editorContent());
    const flags = this.findCaseSensitive() ? 'g' : 'gi';
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = sourceText.match(new RegExp(escaped, flags)) || [];
    this.findMatchCount.set(matches.length);
    if (this.findActiveIndex() >= matches.length) {
      this.findActiveIndex.set(0);
    }
  }

  stepFindMatch(delta: number) {
    const total = this.findMatchCount();
    if (total === 0) return;
    const next = (this.findActiveIndex() + delta + total) % total;
    this.findActiveIndex.set(next);

    if (this.typingAnalytics.editorViewMode() === 'source') {
      const ta = this.sourceEl?.nativeElement;
      if (!ta) return;
      const flags = this.findCaseSensitive() ? 'g' : 'gi';
      const escaped = this.findQuery().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, flags);
      let m: RegExpExecArray | null;
      let idx = 0;
      while ((m = re.exec(ta.value))) {
        if (idx === next) {
          ta.focus();
          ta.setSelectionRange(m.index, m.index + m[0].length);
          break;
        }
        idx++;
      }
    } else if (typeof window !== 'undefined' && (window as any).find) {
      (window as any).find(this.findQuery(), this.findCaseSensitive(), delta < 0, true);
    }
  }

  replaceOneMatch() {
    const q = this.findQuery();
    if (!q) return;
    this.typingAnalytics.suppressSpeedBurst(600);
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, this.findCaseSensitive() ? '' : 'i');

    if (this.typingAnalytics.editorViewMode() === 'source') {
      const nextMd = this.markdownDraft().replace(re, this.replaceQuery());
      this.markdownDraft.set(nextMd);
      this.commitHtmlImmediate(this.markdownCodec.markdownToHtml(nextMd));
    } else {
      const nextHtml = this.editorContent().replace(re, this.markdownCodec.escapeHtml(this.replaceQuery()));
      this.commitHtmlImmediate(nextHtml);
      this.applyHtmlToDom(nextHtml, false);
    }
    this.refreshFindMatches();
  }

  replaceAllMatches() {
    const q = this.findQuery();
    if (!q) return;
    this.typingAnalytics.suppressSpeedBurst(700);
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, this.findCaseSensitive() ? 'g' : 'gi');
    const count = this.findMatchCount();

    if (this.typingAnalytics.editorViewMode() === 'source') {
      const nextMd = this.markdownDraft().replace(re, this.replaceQuery());
      this.markdownDraft.set(nextMd);
      this.commitHtmlImmediate(this.markdownCodec.markdownToHtml(nextMd));
    } else {
      const nextHtml = this.replaceTextNodesOnly(this.editorContent(), re, this.replaceQuery());
      this.commitHtmlImmediate(nextHtml);
      this.applyHtmlToDom(nextHtml, false);
    }
    this.refreshFindMatches();
    this.showNotice(`Replaced ${count} match${count === 1 ? '' : 'es'}.`);
  }

  private replaceTextNodesOnly(html: string, regex: RegExp, replacement: string): string {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    nodes.forEach(n => {
      if (n.textContent && regex.test(n.textContent)) {
        n.textContent = n.textContent.replace(regex, replacement);
      }
    });
    return doc.body.innerHTML;
  }

  // --- Export Inspector (Markdown / HTML / Print PDF) ---

  openExportInspector(fmt: 'markdown' | 'html' | 'pdf' = 'markdown') {
    this.exportFormat.set(fmt);
    this.showExportInspector.set(true);
    this.showMobileMoreMenu.set(false);
  }

  async copyExportPreview() {
    const ok = await copyTextSafely(this.exportPreviewText());
    this.showNotice(ok ? `Copied ${this.exportFormat().toUpperCase()} to clipboard.` : 'Copy failed — select manually.');
  }

  downloadExportFile() {
    const fmt = this.exportFormat();
    if (fmt === 'pdf') {
      this.triggerPrintPdf();
      return;
    }
    const title = (this.blockService.activeChapterTitle() || this.blockService.docTitle() || 'eloqui-chapter').trim();
    const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chapter';
    const ext = fmt === 'markdown' ? 'md' : 'html';
    const mime = fmt === 'markdown' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8';
    const body =
      fmt === 'markdown'
        ? `# ${title}\n\n${this.exportPreviewText()}\n`
        : `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${this.markdownCodec.escapeHtml(title)}</title></head><body><h1>${this.markdownCodec.escapeHtml(title)}</h1>${this.exportPreviewText()}</body></html>`;
    try {
      const blob = new Blob([body], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showNotice(`Downloaded ${safeName}.${ext}`);
    } catch {
      this.showNotice('Download blocked. Use Copy instead.');
    }
  }

  triggerPrintPdf() {
    this.showExportInspector.set(false);
    setTimeout(() => {
      try {
        window.print();
      } catch {
        this.showNotice('Print dialog unavailable in this browser.');
      }
    }, 120);
  }

  // --- Shared Commands Bridge ---

  exec(command: string, value: string = '') {
    if (this.typingAnalytics.editorViewMode() === 'source') {
      const ta = this.sourceEl?.nativeElement;
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const sel = ta.value.slice(start, end) || 'text';
      let wrapped = sel;
      switch (command.toLowerCase()) {
        case 'bold': wrapped = `**${sel}**`; break;
        case 'italic': wrapped = `*${sel}*`; break;
        case 'underline': wrapped = `<u>${sel}</u>`; break;
        case 'strikethrough': wrapped = `~~${sel}~~`; break;
        case 'code': wrapped = `\`${sel}\``; break;
        case 'insertunorderedlist': wrapped = `\n- ${sel}\n`; break;
        case 'insertorderedlist': wrapped = `\n1. ${sel}\n`; break;
        case 'checklist': wrapped = `\n- [ ] ${sel}\n`; break;
        case 'inserthorizontalrule': wrapped = `\n---\n`; break;
        case 'formatblock': {
          const t = value.toLowerCase();
          if (t === 'h1') wrapped = `\n# ${sel}\n`;
          else if (t === 'h2') wrapped = `\n## ${sel}\n`;
          else if (t === 'h3') wrapped = `\n### ${sel}\n`;
          else if (t === 'blockquote') wrapped = `\n> ${sel}\n`;
          else wrapped = sel;
          break;
        }
      }
      const next = ta.value.slice(0, start) + wrapped + ta.value.slice(end);
      ta.value = next;
      ta.focus();
      ta.setSelectionRange(start, start + wrapped.length);
      this.onSourceInput(next);
      return;
    }

    const root = this.wysiwymEl?.nativeElement;
    if (!root) return;
    root.focus();

    if (this.savedRange && window.getSelection()?.isCollapsed) {
      const sel = window.getSelection();
      if (sel && root.contains(this.savedRange.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(this.savedRange);
      }
    }

    const cmd = command.toLowerCase();
    if (cmd === 'formatblock' && value) {
      document.execCommand('formatBlock', false, value.replace(/[<>]/g, ''));
    } else if (cmd === 'code') {
      const txt = window.getSelection()?.toString() || 'code';
      document.execCommand('insertHTML', false, `<code>${this.markdownCodec.escapeHtml(txt)}</code>`);
    } else if (cmd === 'createlink') {
      const url = value || window.prompt('Enter link URL:', 'https://');
      if (url && /^https?:\/\//i.test(url.trim())) {
        document.execCommand('createLink', false, url.trim());
      }
    } else if (cmd === 'checklist') {
      this.insertChecklist();
      return;
    } else if (cmd === 'table') {
      this.insertTable();
      return;
    } else if (cmd === 'searchreplace') {
      this.openFindBar();
      return;
    } else {
      document.execCommand(command, false, value);
    }

    this.syncWysiwymImmediate();
  }

  undo(): boolean {
    const historyKey = this.getActiveHistoryKey();
    if (!historyKey) return false;
    this.cancelPendingDebounce();

    const currentHtml = this.editorContent();
    const state = this.getOrCreateHistory(historyKey, currentHtml);
    if (state.past.length === 0) return false;

    const previousHtml = state.past.pop()!;
    state.future.push(state.lastSnapshot);
    state.lastSnapshot = previousHtml;
    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(350);
    this.editorContent.set(previousHtml);
    this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(previousHtml));
    this.applyHtmlToDom(previousHtml, false);
    this.typingAnalytics.syncContent(previousHtml, true);
    this.blockService.updateActiveChapterContent(previousHtml);
    this.cdr.markForCheck();
    return true;
  }

  redo(): boolean {
    const historyKey = this.getActiveHistoryKey();
    if (!historyKey) return false;
    this.cancelPendingDebounce();

    const state = this.getOrCreateHistory(historyKey, this.editorContent());
    if (state.future.length === 0) return false;

    const nextHtml = state.future.pop()!;
    state.past.push(state.lastSnapshot);
    state.lastSnapshot = nextHtml;
    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(350);
    this.editorContent.set(nextHtml);
    this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(nextHtml));
    this.applyHtmlToDom(nextHtml, false);
    this.typingAnalytics.syncContent(nextHtml, true);
    this.blockService.updateActiveChapterContent(nextHtml);
    this.cdr.markForCheck();
    return true;
  }

  toggleFocusMode() {
    this.isFocusMode.update(v => !v);
    this.focusModeChange.emit(this.isFocusMode());
  }

  nextChapter() {
    this.isTyping = false;
    this.blockService.selectNextChapter();
  }

  prevChapter() {
    this.isTyping = false;
    this.blockService.selectPrevChapter();
  }

  // --- Persistence & History Helpers ---

  private syncWysiwymImmediate() {
    const el = this.wysiwymEl?.nativeElement;
    if (!el) return;
    const html = this.markdownCodec.postProcessHtml(el.innerHTML);
    this.commitHtmlImmediate(html);
  }

  private commitHtmlImmediate(html: string) {
    this.typingAnalytics.syncContent(html, true);
    this.lastPlainLength = this.typingAnalytics.charCount();
    this.editorContent.set(html);
    this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(html));
    const key = this.getActiveHistoryKey();
    if (key) this.pushHistorySnapshot(key, html);
    this.blockService.updateActiveChapterContent(html);
    this.cdr.markForCheck();
  }

  private scheduleChapterSave(html: string) {
    this.isTyping = true;
    this.editorContent.set(html);
    const docId = this.blockService.currentDocId();
    const chapterId = this.blockService.activeChapterId();
    const epoch = this.vaultContext.sessionEpoch();
    if (!docId || !chapterId) return;

    this.cancelPendingDebounce();
    this.pendingEditTarget = { docId, chapterId, epoch, html };
    this.inputDebounceTimer = setTimeout(() => {
      this.inputDebounceTimer = null;
      this.pendingEditTarget = null;
      if (
        epoch !== this.vaultContext.sessionEpoch() ||
        docId !== this.blockService.currentDocId() ||
        chapterId !== this.blockService.activeChapterId()
      ) {
        return;
      }
      this.pushHistorySnapshot(`${docId}::${chapterId}`, html);
      this.blockService.updateChapterContent(docId, chapterId, html);
    }, 180);
  }

  private getActiveHistoryKey(): string | null {
    const docId = this.blockService.currentDocId();
    const chId = this.blockService.activeChapterId();
    return docId && chId ? `${docId}::${chId}` : null;
  }

  private cancelPendingDebounce() {
    if (this.inputDebounceTimer) {
      clearTimeout(this.inputDebounceTimer);
      this.inputDebounceTimer = null;
    }
    this.pendingEditTarget = null;
  }

  private flushPendingDebounceToOrigin() {
    if (this.inputDebounceTimer) {
      clearTimeout(this.inputDebounceTimer);
      this.inputDebounceTimer = null;
    }
    const pending = this.pendingEditTarget;
    this.pendingEditTarget = null;
    if (pending && pending.epoch === this.vaultContext.sessionEpoch()) {
      const key = `${pending.docId}::${pending.chapterId}`;
      this.pushHistorySnapshot(key, pending.html);
      this.blockService.updateChapterContent(pending.docId, pending.chapterId, pending.html);
    }
  }

  private getOrCreateHistory(key: string, fallback: string): ChapterHistoryState {
    let state = this.chapterHistory.get(key);
    if (!state) {
      state = { past: [], future: [], lastSnapshot: fallback };
      this.chapterHistory.set(key, state);
    }
    return state;
  }

  private pushHistorySnapshot(key: string, newHtml: string) {
    const state = this.getOrCreateHistory(key, newHtml);
    if (state.lastSnapshot === newHtml) return;
    state.past.push(state.lastSnapshot);
    if (state.past.length > this.MAX_UNDO_STEPS) state.past.shift();
    state.future = [];
    state.lastSnapshot = newHtml;
  }

  private resetTransientEditorUi() {
    this.selectedText.set('');
    this.savedSelectedText = '';
    this.savedRange = null;
    this.showSlashMenu.set(false);
    this.showSelectionBar.set(false);
    this.showTableToolbar.set(false);
    this.showFindBar.set(false);
    this.showParaphraseModal.set(false);
    this.showAiBubble.set(false);
    this.mediaEditor.set(null);
    this.isScanning.set(false);
    this.scanResults.set([]);
    this.linguixScore.set(null);
    this.showReviewDrawer.set(false);
    this.scanMessage.set(null);
    this.showRedactedPreview.set(false);
    this.extremeActionNotice.set(null);
  }

  private applyCustomScopedCss(css: string) {
    if (typeof document === 'undefined') return;
    if (!css || !css.trim()) {
      this.customStyleEl?.remove();
      this.customStyleEl = null;
      return;
    }
    if (!this.customStyleEl) {
      this.customStyleEl = document.createElement('style');
      this.customStyleEl.id = 'eloqui-custom-editor-css';
      document.head.appendChild(this.customStyleEl);
    }
    // Scope safely to editor host to prevent breaking outer app shell
    const sanitized = css.replace(/<\/?style[^>]*>/gi, '').replace(/@import[^;]*;/gi, '');
    this.customStyleEl.textContent = `.editor-paper { ${sanitized} }`;
  }

  private showNotice(msg: string) {
    this.editorNotice.set(msg);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      if (this.editorNotice() === msg) this.editorNotice.set(null);
    }, 3000);
  }

  // --- Window Keyboard Shortcuts ---

  onWindowKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.mediaEditor()) { this.mediaEditor.set(null); return; }
      if (this.showExportInspector()) { this.showExportInspector.set(false); return; }
      if (this.showThemePanel()) { this.showThemePanel.set(false); return; }
      if (this.showFindBar()) { this.closeFindBar(); return; }
      if (this.showSlashMenu()) { this.showSlashMenu.set(false); return; }
      if (this.showMobileMoreMenu()) { this.showMobileMoreMenu.set(false); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      this.openParaphraseModal();
    }
  }

  // --- Opera Mini Extreme Fallback ---

  private htmlToPlainTextForFallback(html: string): string {
    if (!html) return '';
    return this.typingAnalytics.extractPlainText(html).replace(/\n{3,}/g, '\n\n').trim();
  }

  onExtremeDraftChange(text: string) {
    this.extremeDraftText.set(text);
    this.typingAnalytics.syncContent(text, false);
  }

  saveExtremeDraftToChapter() {
    const html = this.markdownCodec.markdownToHtml(this.extremeDraftText());
    this.commitHtmlImmediate(html);
    this.extremeActionNotice.set('Draft applied to active chapter.');
    setTimeout(() => this.extremeActionNotice.set(null), 3500);
  }

  downloadExtremeDraft(ext: 'md' | 'txt') {
    const title = (this.blockService.activeChapterTitle() || this.blockService.docTitle() || 'eloqui-draft').trim();
    const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'eloqui-draft';
    const body = this.extremeDraftText().trim() || this.htmlToPlainTextForFallback(this.blockService.activeChapterContent());
    const content = ext === 'md' ? `# ${title}\n\n${body}\n` : `${title}\n\n${body}\n`;
    const blob = new Blob([content], { type: ext === 'md' ? 'text/markdown' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async copyExtremeDraft() {
    const ok = await copyTextSafely(this.extremeDraftText().trim());
    this.extremeActionNotice.set(ok ? 'Copied draft.' : 'Copy manually.');
  }

  exitExtremeFallbackMode() {
    this.offlineService.setExtremeFallbackPreview(false);
    if (this.offlineService.lowDataPreference() === 'on') {
      this.offlineService.setLowDataPreference('auto');
    } else if (this.offlineService.operaDataSavingTier() === 'extreme') {
      this.offlineService.setLowDataPreference('off');
    }
  }

  // --- Linguix Grammar Review ---

  onLinguixModelChange(newModelId: string) {
    this.modelService.setTaskRole('grammarModelId', newModelId);
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    if (plainText.length >= 5) void this.runLinguixScan();
  }

  async runLinguixScan() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startChapterId = this.blockService.activeChapterId();
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    this.showMobileMoreMenu.set(false);

    if (plainText.length < 5) {
      this.scanMessage.set('Please write a few sentences before initiating a quality check.');
      this.showReviewDrawer.set(true);
      return;
    }

    this.scanMessage.set(null);
    this.isScanning.set(true);
    this.showReviewDrawer.set(true);

    try {
      const suggestions = await this.aiService.reviewText(plainText);
      if (
        startEpoch !== this.vaultContext.sessionEpoch() ||
        startDocId !== this.blockService.currentDocId() ||
        startChapterId !== this.blockService.activeChapterId()
      ) {
        return;
      }
      this.scanResults.set(suggestions);
      const wc = plainText.split(/\s+/).length;
      this.linguixScore.set(Math.max(70, Math.min(100, Math.round(100 - (suggestions.length * 100) / Math.max(wc, 15)))));
    } catch (e: any) {
      this.scanMessage.set(e?.message || 'Linguix review failed. Check your AI model settings.');
    } finally {
      this.isScanning.set(false);
    }
  }

  acceptSuggestion(s: Suggestion) {
    const current = this.editorContent();
    if (current.includes(s.original)) {
      const updated = current.replace(s.original, s.suggestion);
      this.typingAnalytics.suppressSpeedBurst(400);
      this.commitHtmlImmediate(updated);
      this.applyHtmlToDom(updated, false);
    }
    this.scanResults.update(list => list.filter(i => i !== s));
  }

  dismissSuggestion(s: Suggestion) {
    this.scanResults.update(list => list.filter(i => i !== s));
  }

  applyAllSuggestions() {
    let content = this.editorContent();
    for (const s of this.scanResults()) {
      if (content.includes(s.original)) content = content.replace(s.original, s.suggestion);
    }
    this.typingAnalytics.suppressSpeedBurst(400);
    this.commitHtmlImmediate(content);
    this.applyHtmlToDom(content, false);
    this.scanResults.set([]);
    this.linguixScore.set(100);
  }

  // --- AI Assist & Paraphrase Integration ---

  private async runSlashAiContinue() {
    const plain = this.typingAnalytics.extractPlainText(this.editorContent());
    const contextSlice = plain.slice(-1400).trim();
    const prompt = contextSlice
      ? `Continue the following manuscript seamlessly in the same voice, tense, and style. Write 1 vivid paragraph without preamble:\n\n${contextSlice}`
      : 'Write a compelling opening paragraph for a literary chapter.';
    try {
      this.typingAnalytics.suppressSpeedBurst(1200);
      this.showNotice('Drafting continuation...');
      const continuation = await this.aiService.generateText(prompt, contextSlice);
      if (continuation?.trim()) {
        const html = this.markdownCodec.markdownToHtml(continuation.trim());
        const updated = `${this.editorContent()}${html}`;
        this.commitHtmlImmediate(updated);
        this.applyHtmlToDom(updated, false);
        this.showNotice('Inserted AI continuation.');
      }
    } catch {
      this.showNotice('AI continue failed. Check model settings.');
    }
  }

  openParaphraseModal(fallbackText?: string) {
    this.showSelectionBar.set(false);
    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
    } else if (!this.selectedText()) {
      const raw = this.typingAnalytics.extractPlainText(this.editorContent()).trim();
      if (raw) {
        const firstPara = raw.split(/\n{2,}/)[0]?.trim() || raw;
        this.selectedText.set(firstPara);
        this.savedSelectedText = firstPara;
        this.contextBefore.set('');
        this.contextAfter.set(raw.slice(firstPara.length, firstPara.length + 800));
        this.surroundingContext.set(`>>> [TARGET: "${firstPara}"] <<<`);
      }
    }
    this.showParaphraseModal.set(true);
  }

  closeParaphraseModal() {
    this.showParaphraseModal.set(false);
  }

  openAiBubble(fallbackText?: string) {
    this.showSelectionBar.set(false);
    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
    } else if (!this.selectedText()) {
      const raw = this.typingAnalytics.extractPlainText(this.editorContent()).trim();
      if (raw) {
        const firstPara = raw.split(/\n{2,}/)[0]?.trim() || raw;
        this.selectedText.set(firstPara);
        this.savedSelectedText = firstPara;
      }
    }

    const winW = typeof window !== 'undefined' ? window.innerWidth : 800;
    const rect = this.savedRange?.getBoundingClientRect();
    this.aiBubbleTop.set(rect ? Math.max(70, rect.top - 24) : 120);
    this.aiBubbleLeft.set(
      rect
        ? Math.min(Math.max(16, rect.left + rect.width / 2 - 180), Math.max(16, winW - 380))
        : winW > 600 ? Math.floor(winW / 2) - 180 : 16
    );
    this.showAiBubble.set(true);
  }

  closeAiBubble() {
    this.showAiBubble.set(false);
  }

  applyAiText(newText: string) {
    this.applyParaphraseReplacement(newText);
  }

  insertBelowAiText(newText: string) {
    this.typingAnalytics.suppressSpeedBurst(600);
    const html = this.markdownCodec.markdownToHtml(newText);
    const updated = this.editorContent() + html;
    this.commitHtmlImmediate(updated);
    this.applyHtmlToDom(updated, false);
  }

  applyParaphraseReplacement(newText: string) {
    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(600);
    let replaced = false;

    if (this.savedRange && this.wysiwymEl?.nativeElement.contains(this.savedRange.commonAncestorContainer)) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(this.savedRange);
        document.execCommand('insertText', false, newText);
        replaced = true;
        this.syncWysiwymImmediate();
      }
    }

    if (!replaced && this.savedSelectedText && this.editorContent().includes(this.savedSelectedText)) {
      const updated = this.editorContent().replace(this.savedSelectedText, this.markdownCodec.escapeHtml(newText));
      this.commitHtmlImmediate(updated);
      this.applyHtmlToDom(updated, false);
    }

    this.savedSelectedText = newText;
    this.selectedText.set(newText);
    this.cdr.markForCheck();
  }
}
