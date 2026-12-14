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
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { EditorComponent as HugeRteEditorComponent, HUGERTE_SCRIPT_SRC } from '@hugerte/hugerte-angular';
import type { Editor as HugeRTEEditor, RawEditorOptions } from 'hugerte';

import { BlockService } from '../../services/block.service';
import { AiService, Suggestion } from '../../services/ai.service';
import { AuthService } from '../../services/auth.service';
import { FontService } from '../../services/font.service';
import { OfflineService } from '../../services/offline.service';
import { VaultContextService } from '../../services/vault-context.service';
import { ModelService } from '../../services/model.service';
import { ThemeService } from '../../services/theme.service';
import { TypingAnalyticsService, EditorViewMode } from '../../services/typing-analytics.service';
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

@Component({
  selector: 'app-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: HUGERTE_SCRIPT_SRC, useValue: '/hugerte/hugerte.min.js' }
  ],
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    HugeRteEditorComponent,
    ParaphraseModalComponent,
    EditorAiBubbleComponent,
    ModelPickerComponent
  ],
  host: {
    '(window:keydown)': 'onWindowKeyDown($event)'
  },
  templateUrl: './editor.component.html',
  styleUrl: './editor.component.scss'
})
export class EditorComponent implements OnDestroy {
  blockService = inject(BlockService);
  aiService = inject(AiService);
  authService = inject(AuthService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  modelService = inject(ModelService);
  themeService = inject(ThemeService);
  typingAnalytics = inject(TypingAnalyticsService);
  private vaultContext = inject(VaultContextService);
  sanitizer = inject(DomSanitizer);
  cdr = inject(ChangeDetectorRef);

  extremeDraftText = signal<string>('');
  extremeActionNotice = signal<string | null>(null);
  private lastExtremeSyncedKey: string | null = null;

  @Output() focusModeChange = new EventEmitter<boolean>();
  @Output() requestExport = new EventEmitter<void>();
  @Output() requestFontPicker = new EventEmitter<void>();
  @Output() requestMetrics = new EventEmitter<void>();

  editorContent = signal<string>('');
  safeContent = computed(() => this.sanitizer.bypassSecurityTrustHtml(this.editorContent()));
  isFocusMode = signal(false);
  isHugeRteReady = signal(false);

  private hugeEditor: HugeRTEEditor | null = null;
  private hugeEditorBookmark: any = null;
  private isApplyingExternalContent = false;
  private isTyping = false;
  private lastPlainLengthForFallback = 0;
  private inputDebounceTimer: any = null;
  private pendingEditTarget: { docId: string; chapterId: string; epoch: number; html: string } | null = null;
  private lastRenderedKey: string | null = null;
  private lastRenderedEpoch = 0;
  private readonly MAX_UNDO_STEPS = 60;
  private chapterHistory = new Map<string, ChapterHistoryState>();

  // Selection & Paraphrase State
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
  savedSelectedText: string = '';

  // Mobile Formatting Dock State
  showMobileFormatBar = signal<boolean>(false);
  mobileFormatCategory = signal<'styles' | 'inline' | 'lists' | 'ai'>('styles');

  // Linguix Review State
  isScanning = signal(false);
  scanResults = signal<Suggestion[]>([]);
  linguixScore = signal<number | null>(null);
  showReviewDrawer = signal(false);
  scanMessage = signal<string | null>(null);

  // Censorship Preview State
  showRedactedPreview = signal(false);
  redactedSafeContent = computed(() => {
    return this.sanitizer.bypassSecurityTrustHtml(this.blockService.activeChapterRenderedHtml());
  });

  // Live WPM Sparkline Points for the Expandable Drawer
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
    if (!line) return '';
    return `0,40 ${line} 220,40`;
  });

  readonly hugeRteInit: RawEditorOptions = {
    base_url: '/hugerte',
    suffix: '.min',
    promotion: false,
    branding: false,
    skin: 'oxide',
    content_css: 'default',
    menubar: 'edit insert view format table tools',
    plugins: [
      'advlist',
      'autolink',
      'autoresize',
      'charmap',
      'code',
      'codesample',
      'fullscreen',
      'insertdatetime',
      'link',
      'lists',
      'quickbars',
      'searchreplace',
      'table',
      'visualblocks',
      'wordcount'
    ].join(' '),
    toolbar:
      'undo redo | blocks fontfamily fontsize | bold italic underline strikethrough | forecolor backcolor | alignleft aligncenter alignright | bullist numlist eloquichecklist | link table codesample | searchreplace code fullscreen | eloquiAiAssist eloquiParaphrase',
    toolbar_mode: 'sliding',
    statusbar: false,
    min_height: 460,
    autoresize_bottom_margin: 36,
    autoresize_overflow_padding: 0,
    placeholder: "Start writing freely. Use formatting tools or type '/' for commands...",
    quickbars_selection_toolbar: 'eloquiAiAssist eloquiParaphrase | bold italic underline | quicklink | h2 blockquote',
    quickbars_insert_toolbar: 'eloquichecklist quicktable codesample hr',
    table_toolbar:
      'tableprops tabledelete | tableinsertrowbefore tableinsertrowafter tabledeleterow | tableinsertcolbefore tableinsertcolafter tabledeletecol',
    link_default_target: '_blank',
    paste_as_text: false,
    paste_data_images: false,
    paste_preprocess: (_plugin, args) => {
      this.typingAnalytics.suppressSpeedBurst(650);
      if (args.content) {
        const sanitized = this.sanitizePastedHtml(args.content);
        if (sanitized) {
          args.content = sanitized;
        }
      }
    },
    content_style: this.buildHugeRteContentCss(),
    setup: (editor: HugeRTEEditor) => {
      this.registerHugeRteExtensions(editor);
    }
  };

  constructor() {
    // Full reset when account namespace / session epoch transitions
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

    // Sync ACTIVE CHAPTER content from service to HugeRTE / Extreme fallback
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
        this.editorContent.set(content);
        this.lastPlainLengthForFallback = this.typingAnalytics.charCount();

        if (compositeKey) {
          const existing = this.chapterHistory.get(compositeKey);
          if (!existing) {
            this.chapterHistory.set(compositeKey, {
              past: [],
              future: [],
              lastSnapshot: content
            });
          } else if (!chapterChanged && content !== existing.lastSnapshot) {
            this.pushHistorySnapshot(compositeKey, content);
          }
        }

        if (chapterChanged || compositeKey !== this.lastExtremeSyncedKey) {
          this.lastExtremeSyncedKey = compositeKey;
          this.extremeDraftText.set(this.htmlToPlainTextForFallback(content));
        }

        if (this.hugeEditor && !this.hugeEditor.removed) {
          const currentEditorHtml = this.hugeEditor.getContent();
          if (chapterChanged || currentEditorHtml !== content) {
            this.applyExternalHtmlToHugeRte(content, chapterChanged);
          }
        }
        this.cdr.markForCheck();
      }
    });

    // Live sync theme (Light/Dark) and FontService typography tokens into the HugeRTE iframe
    effect(() => {
      const dark = this.themeService.isDark();
      const bodyFont = this.fontService.activeFontFamily();
      const headingFont = this.fontService.activeHeadingFontFamily();
      const fontSize = this.fontService.activeFontSize();
      const lineHeight = this.fontService.activeLineHeight();
      const letterSpacing = this.fontService.activeLetterSpacing();
      const editorReady = this.isHugeRteReady();

      if (editorReady && this.hugeEditor && !this.hugeEditor.removed) {
        this.syncIframeThemeAndFonts(dark, bodyFont, headingFont, fontSize, lineHeight, letterSpacing);
      }
    });
  }

  ngOnDestroy() {
    this.flushPendingDebounceToOrigin();
    this.hugeEditor = null;
  }

  setViewMode(mode: EditorViewMode) {
    this.typingAnalytics.setEditorViewMode(mode);
    setTimeout(() => {
      if (this.hugeEditor && !this.hugeEditor.removed) {
        try {
          this.hugeEditor.dispatch('ResizeWindow');
        } catch {}
      }
    }, 60);
  }

  toggleMobileFormatBar() {
    this.showMobileFormatBar.update((v) => !v);
  }

  setMobileFormatCategory(category: 'styles' | 'inline' | 'lists' | 'ai') {
    this.mobileFormatCategory.set(category);
  }

  // --- HugeRTE Lifecycle & Extensions ---

  onHugeRteInit(event: { editor: HugeRTEEditor }) {
    this.hugeEditor = event.editor;
    this.isHugeRteReady.set(true);

    const initialHtml = this.blockService.activeChapterContent();
    this.typingAnalytics.syncContent(initialHtml, true);
    this.lastPlainLengthForFallback = this.typingAnalytics.charCount();

    if (initialHtml && event.editor.getContent() !== initialHtml) {
      this.applyExternalHtmlToHugeRte(initialHtml, true);
    }

    this.syncIframeThemeAndFonts(
      this.themeService.isDark(),
      this.fontService.activeFontFamily(),
      this.fontService.activeHeadingFontFamily(),
      this.fontService.activeFontSize(),
      this.fontService.activeLineHeight(),
      this.fontService.activeLetterSpacing()
    );
    this.cdr.markForCheck();
  }

  private registerHugeRteExtensions(editor: HugeRTEEditor) {
    // 1. Register Custom Icons
    editor.ui.registry.addIcon(
      'eloqui-sparkle',
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2ZM19 15L20.1 17.9L23 19L20.1 20.1L19 23L17.9 20.1L15 19L17.9 17.9L19 15Z"/></svg>'
    );
    editor.ui.registry.addIcon(
      'eloqui-paraphrase',
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>'
    );
    editor.ui.registry.addIcon(
      'eloqui-checklist',
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>'
    );

    // 2. Custom Toolbar & Quickbar Buttons
    editor.ui.registry.addButton('eloquiAiAssist', {
      icon: 'eloqui-sparkle',
      text: 'AI Assist',
      tooltip: 'Open Eloqui AI Assist for selection or current scene',
      onAction: () => {
        this.captureHugeRteSelection();
        this.openAiBubble();
      }
    });

    editor.ui.registry.addButton('eloquiParaphrase', {
      icon: 'eloqui-paraphrase',
      text: 'Paraphrase',
      tooltip: 'Paraphrase & transform style (Ctrl+Shift+P)',
      onAction: () => {
        this.captureHugeRteSelection();
        this.openParaphraseModal();
      }
    });

    editor.ui.registry.addButton('eloquichecklist', {
      icon: 'eloqui-checklist',
      tooltip: 'Insert Interactive Checklist',
      onAction: () => {
        this.insertChecklist(editor);
      }
    });

    // 3. Inline Slash ("/") Command Autocompleter
    editor.ui.registry.addAutocompleter('eloqui_slash', {
      trigger: '/',
      minChars: 0,
      columns: 1,
      fetch: async (pattern: string) => {
        const q = (pattern || '').trim().toLowerCase();
        const commands = [
          {
            value: 'h1',
            text: 'Heading 1 — Large Chapter or Act Heading',
            icon: 'h1'
          },
          {
            value: 'h2',
            text: 'Heading 2 — Section Heading',
            icon: 'h2'
          },
          {
            value: 'blockquote',
            text: 'Blockquote — Editorial Callout or Quote',
            icon: 'quote'
          },
          {
            value: 'checklist',
            text: 'Checklist — Interactive Task & Beat List',
            icon: 'checklist'
          },
          {
            value: 'table',
            text: 'Table — Structured 3x3 Manuscript Grid',
            icon: 'table'
          },
          {
            value: 'code',
            text: 'Code Block — Technical Snippet',
            icon: 'code-sample'
          },
          {
            value: 'hr',
            text: 'Scene Divider — Horizontal Rule',
            icon: 'horizontal-rule'
          },
          {
            value: 'ai_continue',
            text: 'AI: Continue Scene — Draft Next Paragraph',
            icon: 'ai'
          },
          {
            value: 'ai_paraphrase',
            text: 'AI: Paraphrase — Rewrite Current Context',
            icon: 'edit-block'
          }
        ];

        return commands
          .filter((cmd) => !q || cmd.text.toLowerCase().includes(q) || cmd.value.includes(q))
          .map((cmd) => ({
            type: 'autocompleteitem' as const,
            value: cmd.value,
            text: cmd.text,
            icon: cmd.icon
          }));
      },
      onAction: (autocompleterApi, rng, value) => {
        editor.selection.setRng(rng);
        editor.execCommand('Delete');
        autocompleterApi.hide();

        switch (value) {
          case 'h1':
            editor.execCommand('FormatBlock', false, 'h1');
            break;
          case 'h2':
            editor.execCommand('FormatBlock', false, 'h2');
            break;
          case 'blockquote':
            editor.execCommand('FormatBlock', false, 'blockquote');
            break;
          case 'checklist':
            this.insertChecklist(editor);
            break;
          case 'table':
            editor.insertContent(
              '<table><thead><tr><th>Beat</th><th>Character</th><th>Notes</th></tr></thead><tbody><tr><td>Opening</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>Turning Point</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p></p>'
            );
            break;
          case 'code':
            editor.insertContent('<pre class="language-typescript"><code>// Notes or technical excerpt\n</code></pre><p></p>');
            break;
          case 'hr':
            editor.execCommand('InsertHorizontalRule');
            break;
          case 'ai_continue':
            void this.runSlashAiContinue(editor);
            break;
          case 'ai_paraphrase':
            this.captureHugeRteSelection();
            this.openParaphraseModal();
            break;
        }
        this.syncHugeRteContentImmediate(editor);
      }
    });

    // 4. Interactive Checklist Click Toggle
    editor.on('click', (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const li = target?.closest?.('ul.eloqui-checklist > li') as HTMLElement | null;
      if (!li) return;

      const rect = li.getBoundingClientRect();
      const clickedCheckboxZone = e.clientX - rect.left <= 30;
      if (clickedCheckboxZone || e.altKey) {
        const nextChecked = li.getAttribute('data-checked') !== 'true';
        li.setAttribute('data-checked', nextChecked ? 'true' : 'false');
        if (nextChecked) {
          li.classList.add('eloqui-task-done');
        } else {
          li.classList.remove('eloqui-task-done');
        }
        this.syncHugeRteContentImmediate(editor);
      }
    });

    // 5. Paraphrase shortcut inside iframe (Ctrl+Shift+P)
    editor.on('keydown', (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        this.captureHugeRteSelection();
        this.openParaphraseModal();
      }
    });
  }

  private insertChecklist(editor: HugeRTEEditor) {
    const selected = editor.selection.getContent({ format: 'text' }).trim();
    const firstItem = selected || 'First task or story beat';
    editor.insertContent(
      `<ul class="eloqui-checklist"><li data-checked="false">${this.escapeHtml(firstItem)}</li><li data-checked="false">Next item</li></ul><p></p>`
    );
    this.syncHugeRteContentImmediate(editor);
  }

  private async runSlashAiContinue(editor: HugeRTEEditor) {
    const plain = this.typingAnalytics.extractPlainText(editor.getContent());
    const contextSlice = plain.slice(-1400).trim();
    const prompt = contextSlice
      ? `Continue the following manuscript seamlessly in the same voice, tense, and style. Write 1 vivid paragraph without preamble:\n\n${contextSlice}`
      : 'Write a compelling opening paragraph for a literary chapter.';

    try {
      this.typingAnalytics.suppressSpeedBurst(1200);
      const continuation = await this.aiService.generateText(prompt, contextSlice);
      if (continuation?.trim()) {
        const html = this.formatPlainTextAsHtml(continuation.trim());
        editor.insertContent(html);
        this.syncHugeRteContentImmediate(editor);
      }
    } catch (err) {
      console.warn('Slash AI Continue failed:', err);
    }
  }

  private applyExternalHtmlToHugeRte(html: string, resetScroll = false) {
    if (!this.hugeEditor || this.hugeEditor.removed) return;
    this.isApplyingExternalContent = true;
    try {
      this.typingAnalytics.suppressSpeedBurst(350);
      this.hugeEditor.setContent(html || '<p></p>');
      if (resetScroll) {
        const win = this.hugeEditor.getWin();
        win?.scrollTo?.(0, 0);
        this.hugeEditorBookmark = null;
      }
    } finally {
      this.isApplyingExternalContent = false;
    }
  }

  private syncIframeThemeAndFonts(
    isDark: boolean,
    bodyFont: string,
    headingFont: string,
    fontSize: string,
    lineHeight: string,
    letterSpacing: string
  ) {
    if (!this.hugeEditor || this.hugeEditor.removed) return;
    try {
      const doc = this.hugeEditor.getDoc();
      if (!doc || !doc.head || !doc.documentElement) return;

      if (isDark) {
        doc.documentElement.classList.add('dark');
      } else {
        doc.documentElement.classList.remove('dark');
      }

      // Mirror active external/offline font links from parent document into iframe <head>
      if (typeof document !== 'undefined') {
        const parentFontNodes = document.querySelectorAll('link[id^="font-link-"], style[id^="font-offline-"]');
        parentFontNodes.forEach((node) => {
          const cloneId = `iframe-${node.id}`;
          const existing = doc.getElementById(cloneId);
          if (node.tagName === 'LINK') {
            const href = (node as HTMLLinkElement).href;
            if (!existing) {
              const link = doc.createElement('link');
              link.id = cloneId;
              link.rel = 'stylesheet';
              link.href = href;
              link.crossOrigin = 'anonymous';
              doc.head.appendChild(link);
            } else if ((existing as HTMLLinkElement).href !== href) {
              (existing as HTMLLinkElement).href = href;
            }
          } else if (node.tagName === 'STYLE') {
            const text = node.textContent || '';
            if (!existing) {
              const st = doc.createElement('style');
              st.id = cloneId;
              st.textContent = text;
              doc.head.appendChild(st);
            } else if (existing.textContent !== text) {
              existing.textContent = text;
            }
          }
        });
      }

      let styleTag = doc.getElementById('eloqui-hugerte-dynamic') as HTMLStyleElement | null;
      if (!styleTag) {
        styleTag = doc.createElement('style');
        styleTag.id = 'eloqui-hugerte-dynamic';
        doc.head.appendChild(styleTag);
      }

      styleTag.textContent = this.buildHugeRteDynamicVarsCss(
        isDark,
        bodyFont,
        headingFont,
        fontSize,
        lineHeight,
        letterSpacing
      );
    } catch {}
  }

  private buildHugeRteDynamicVarsCss(
    isDark: boolean,
    bodyFont: string,
    headingFont: string,
    fontSize: string,
    lineHeight: string,
    letterSpacing: string
  ): string {
    const bg = isDark ? '#1f1e1b' : '#ffffff';
    const text = isDark ? '#f3efe6' : '#2c2824';
    const secondary = isDark ? '#d6d0c4' : '#5c574e';
    const muted = isDark ? '#a8a195' : '#7a7469';
    const subtle = isDark ? '#272522' : '#f3efe6';
    const elevated = isDark ? '#22211e' : '#fcfbfa';
    const accentText = isDark ? '#c4b5fd' : '#6d28d9';
    const accent = isDark ? '#a78bfa' : '#7c3aed';
    const accentSoft = isDark ? 'rgba(139, 92, 246, 0.16)' : 'rgba(124, 58, 237, 0.10)';

    return `
      :root, body {
        --eloqui-bg: ${bg};
        --eloqui-text: ${text};
        --eloqui-text-secondary: ${secondary};
        --eloqui-text-muted: ${muted};
        --eloqui-subtle: ${subtle};
        --eloqui-elevated: ${elevated};
        --eloqui-accent: ${accent};
        --eloqui-accent-text: ${accentText};
        --eloqui-accent-soft: ${accentSoft};
        --eloqui-body-font: ${bodyFont};
        --eloqui-heading-font: ${headingFont};
        --eloqui-font-size: ${fontSize};
        --eloqui-line-height: ${lineHeight};
        --eloqui-letter-spacing: ${letterSpacing};
      }
    `;
  }

  private buildHugeRteContentCss(): string {
    return `
      html, body {
        margin: 0 !important;
        padding: 4px 2px 24px !important;
        background-color: var(--eloqui-bg, #ffffff) !important;
        color: var(--eloqui-text, #2c2824) !important;
        font-family: var(--eloqui-body-font, 'Source Serif 4', Georgia, serif) !important;
        font-size: var(--eloqui-font-size, 17px) !important;
        line-height: var(--eloqui-line-height, 1.75) !important;
        letter-spacing: var(--eloqui-letter-spacing, normal) !important;
        -webkit-font-smoothing: antialiased;
        overflow-x: hidden;
      }
      body.mce-content-body[data-mce-placeholder]:not(.mce-visualblocks)::before {
        color: var(--eloqui-text-muted, #7a7469);
        opacity: 0.72;
        font-style: italic;
      }
      p { margin: 0 0 1.05em; }
      h1, h2, h3, h4, h5, h6 {
        font-family: var(--eloqui-heading-font, 'Fraunces', Georgia, serif);
        color: var(--eloqui-text, #2c2824);
        line-height: 1.25;
        margin: 1.2em 0 0.45em;
      }
      h1 { font-size: 1.85em; font-weight: 700; }
      h2 { font-size: 1.45em; font-weight: 700; }
      h3 { font-size: 1.2em; font-weight: 600; }
      blockquote {
        margin: 1.2em 0;
        padding: 12px 16px;
        background-color: var(--eloqui-subtle, #f3efe6);
        border: none;
        border-radius: 10px;
        color: var(--eloqui-text-secondary, #5c574e);
        font-style: italic;
      }
      hr {
        border: none;
        height: 1px;
        background-color: var(--eloqui-subtle, #ebe4d6);
        margin: 2rem 0;
      }
      a {
        color: var(--eloqui-accent-text, #6d28d9);
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      ul, ol {
        padding-left: 1.5em;
        margin: 0.5em 0 1em;
      }
      ul.eloqui-checklist {
        list-style: none;
        padding-left: 0;
        margin: 0.8em 0 1.1em;
      }
      ul.eloqui-checklist > li {
        position: relative;
        padding: 4px 8px 4px 30px;
        border-radius: 6px;
        margin-bottom: 4px;
        cursor: text;
      }
      ul.eloqui-checklist > li::before {
        content: '';
        position: absolute;
        left: 4px;
        top: 8px;
        width: 16px;
        height: 16px;
        border-radius: 4px;
        background-color: var(--eloqui-subtle, #f3efe6);
        cursor: pointer;
        transition: background-color 140ms ease;
      }
      ul.eloqui-checklist > li[data-checked="true"]::before {
        background-color: var(--eloqui-accent, #7c3aed);
      }
      ul.eloqui-checklist > li[data-checked="true"]::after {
        content: '✓';
        position: absolute;
        left: 7px;
        top: 4px;
        font-size: 12px;
        font-weight: 700;
        color: #ffffff;
        pointer-events: none;
      }
      ul.eloqui-checklist > li[data-checked="true"] {
        color: var(--eloqui-text-muted, #7a7469);
        text-decoration: line-through;
      }
      table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        margin: 1.2em 0;
        border-radius: 10px;
        overflow: hidden;
        background-color: var(--eloqui-elevated, #fcfbfa);
      }
      th, td {
        border: none !important;
        padding: 10px 12px;
        text-align: left;
        vertical-align: top;
      }
      th {
        background-color: var(--eloqui-subtle, #f3efe6);
        font-weight: 700;
        font-size: 0.88em;
      }
      tr:nth-child(even) td {
        background-color: rgba(122, 116, 105, 0.05);
      }
      pre, code {
        font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
      }
      pre {
        background-color: var(--eloqui-subtle, #f3efe6);
        padding: 14px 16px;
        border-radius: 10px;
        overflow-x: auto;
        font-size: 0.875rem;
        line-height: 1.55;
      }
      code {
        background-color: var(--eloqui-subtle, #f3efe6);
        padding: 2px 5px;
        border-radius: 4px;
        font-size: 0.88em;
      }
      pre code {
        background: transparent;
        padding: 0;
      }
      .eloqui-inserted-suggestion {
        margin-top: 8px;
        padding: 10px 14px;
        background-color: var(--eloqui-accent-soft);
        border-radius: 8px;
      }
    `;
  }

  // --- HugeRTE Event Handlers & Typing Telemetry ---

  onHugeRteKeyDown(obj: { event: KeyboardEvent; editor: HugeRTEEditor }) {
    if (this.isApplyingExternalContent) return;
    this.typingAnalytics.recordKeyDown(obj.event);
  }

  onHugeRteInput(obj: { event: Event; editor: HugeRTEEditor }) {
    if (this.isApplyingExternalContent) return;
    const html = obj.editor.getContent();
    const prevLen = this.lastPlainLengthForFallback;
    this.typingAnalytics.syncContent(html, true);
    const nextLen = this.typingAnalytics.charCount();
    this.lastPlainLengthForFallback = nextLen;

    // Mobile virtual keyboards often emit 'Unidentified' on keydown; bridge if needed
    const inputEvent = obj.event as InputEvent | undefined;
    if (inputEvent?.inputType && !inputEvent.inputType.includes('Paste')) {
      const diff = nextLen - prevLen;
      if (this.typingAnalytics.totalKeystrokes() === 0 && diff !== 0) {
        this.typingAnalytics.recordInputDelta(diff > 0 ? diff : 0, diff < 0 ? Math.abs(diff) : 0);
      }
    }

    this.scheduleChapterSave(html);
  }

  onHugeRteChange(obj: { editor: HugeRTEEditor }) {
    if (this.isApplyingExternalContent) return;
    const html = obj.editor.getContent();
    this.typingAnalytics.syncContent(html, true);
    this.lastPlainLengthForFallback = this.typingAnalytics.charCount();
    this.scheduleChapterSave(html);
  }

  onHugeRtePaste(_obj: { event: ClipboardEvent; editor: HugeRTEEditor }) {
    this.typingAnalytics.suppressSpeedBurst(650);
  }

  onHugeRteBlur(obj: { editor: HugeRTEEditor }) {
    this.isTyping = false;
    this.cancelPendingDebounce();
    const docId = this.blockService.currentDocId();
    const chapterId = this.blockService.activeChapterId();
    if (docId && chapterId && obj.editor && !obj.editor.removed) {
      const html = obj.editor.getContent();
      this.pushHistorySnapshot(`${docId}::${chapterId}`, html);
      this.blockService.updateChapterContent(docId, chapterId, html);
    }
  }

  onHugeRteSelectionChange() {
    if (this.showParaphraseModal()) return;
    this.captureHugeRteSelection();
  }

  private captureHugeRteSelection() {
    if (!this.hugeEditor || this.hugeEditor.removed) return;
    try {
      const text = this.hugeEditor.selection.getContent({ format: 'text' }).trim();
      if (!text) {
        this.selectedText.set('');
        return;
      }

      this.savedSelectedText = text;
      this.selectedText.set(text);
      try {
        this.hugeEditorBookmark = this.hugeEditor.selection.getBookmark(2, true);
      } catch {}

      const bodyText = this.hugeEditor.getContent({ format: 'text' }) || '';
      const idx = bodyText.indexOf(text);
      let before = '';
      let after = '';
      if (idx !== -1) {
        before = bodyText.substring(Math.max(0, idx - 800), idx);
        after = bodyText.substring(idx + text.length, Math.min(bodyText.length, idx + text.length + 800));
      }
      this.contextBefore.set(before);
      this.contextAfter.set(after);
      this.surroundingContext.set(
        before || after ? `${before} >>> [TARGET: "${text}"] <<< ${after}` : text
      );
    } catch {}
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
    }, 150);
  }

  private syncHugeRteContentImmediate(editor: HugeRTEEditor) {
    if (!editor || editor.removed) return;
    const html = editor.getContent();
    this.typingAnalytics.syncContent(html, true);
    this.lastPlainLengthForFallback = this.typingAnalytics.charCount();
    this.editorContent.set(html);
    const historyKey = this.getActiveHistoryKey();
    if (historyKey) {
      this.pushHistorySnapshot(historyKey, html);
    }
    this.blockService.updateActiveChapterContent(html);
    this.cdr.markForCheck();
  }

  // --- Chapter History & Debounce Helpers ---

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

  private resetTransientEditorUi() {
    this.selectedText.set('');
    this.savedSelectedText = '';
    this.hugeEditorBookmark = null;
    this.showParaphraseModal.set(false);
    this.showAiBubble.set(false);
    this.isScanning.set(false);
    this.scanResults.set([]);
    this.linguixScore.set(null);
    this.showReviewDrawer.set(false);
    this.scanMessage.set(null);
    this.showRedactedPreview.set(false);
    this.extremeActionNotice.set(null);
  }

  private getOrCreateHistory(chapterId: string, fallbackContent: string): ChapterHistoryState {
    let state = this.chapterHistory.get(chapterId);
    if (!state) {
      state = { past: [], future: [], lastSnapshot: fallbackContent };
      this.chapterHistory.set(chapterId, state);
    }
    return state;
  }

  private pushHistorySnapshot(chapterId: string, newHtml: string) {
    if (!chapterId) return;
    const state = this.getOrCreateHistory(chapterId, newHtml);
    if (state.lastSnapshot === newHtml) return;
    state.past.push(state.lastSnapshot);
    if (state.past.length > this.MAX_UNDO_STEPS) {
      state.past.shift();
    }
    state.future = [];
    state.lastSnapshot = newHtml;
  }

  // --- Opera Mini Extreme Fallback ---

  private htmlToPlainTextForFallback(html: string): string {
    if (!html) return '';
    try {
      const normalized = html
        .replace(/<\/(p|div|h1|h2|h3|h4|li|blockquote)>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');
      const parser = new DOMParser();
      const doc = parser.parseFromString(normalized, 'text/html');
      return (doc.body.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  onExtremeDraftChange(text: string) {
    this.extremeDraftText.set(text);
    this.typingAnalytics.syncContent(text, false);
  }

  saveExtremeDraftToChapter() {
    const plain = this.extremeDraftText();
    const html = this.formatPlainTextAsHtml(plain) || '<p></p>';
    const historyKey = this.getActiveHistoryKey();
    if (historyKey) {
      this.pushHistorySnapshot(historyKey, html);
    }
    this.editorContent.set(html);
    this.blockService.updateActiveChapterContent(html);
    this.setExtremeNotice('Draft applied to active chapter.');
  }

  downloadExtremeDraft(ext: 'md' | 'txt') {
    const title = (this.blockService.activeChapterTitle() || this.blockService.docTitle() || 'eloqui-draft').trim();
    const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'eloqui-draft';
    const body = this.extremeDraftText().trim() || this.htmlToPlainTextForFallback(this.blockService.activeChapterContent());
    const content = ext === 'md' ? `# ${title}\n\n${body}\n` : `${title}\n\n${body}\n`;
    const mime = ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const filename = `${safeName}.${ext}`;

    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.setExtremeNotice(`Downloaded ${filename}`);
    } catch {
      try {
        const dataUri = `data:${mime},${encodeURIComponent(content)}`;
        const a = document.createElement('a');
        a.href = dataUri;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        this.setExtremeNotice(`Exported ${filename}`);
      } catch {
        this.setExtremeNotice('Download blocked. Use Copy Text instead.');
      }
    }
  }

  async copyExtremeDraft() {
    const text = this.extremeDraftText().trim() || this.htmlToPlainTextForFallback(this.blockService.activeChapterContent());
    const ok = await copyTextSafely(text);
    this.setExtremeNotice(ok ? 'Copied draft to clipboard.' : 'Select text manually to copy.');
  }

  exitExtremeFallbackMode() {
    this.offlineService.setExtremeFallbackPreview(false);
    if (this.offlineService.lowDataPreference() === 'on') {
      this.offlineService.setLowDataPreference('auto');
    } else if (this.offlineService.operaDataSavingTier() === 'extreme') {
      this.offlineService.setLowDataPreference('off');
    }
  }

  private setExtremeNotice(message: string) {
    this.extremeActionNotice.set(message);
    setTimeout(() => {
      if (this.extremeActionNotice() === message) {
        this.extremeActionNotice.set(null);
      }
    }, 3500);
  }

  // --- Shared Commands & Formatting Bridge ---

  undo(): boolean {
    if (this.hugeEditor && !this.hugeEditor.removed) {
      if (this.hugeEditor.undoManager.hasUndo()) {
        this.hugeEditor.undoManager.undo();
        this.syncHugeRteContentImmediate(this.hugeEditor);
        return true;
      }
    }

    const historyKey = this.getActiveHistoryKey();
    if (!historyKey) return false;
    this.cancelPendingDebounce();

    const currentHtml = this.blockService.activeChapterContent();
    const state = this.getOrCreateHistory(historyKey, currentHtml);
    if (state.past.length > 0) {
      const previousHtml = state.past.pop()!;
      state.future.push(state.lastSnapshot);
      state.lastSnapshot = previousHtml;
      this.isTyping = true;
      this.applyExternalHtmlToHugeRte(previousHtml, false);
      this.editorContent.set(previousHtml);
      this.typingAnalytics.syncContent(previousHtml, true);
      this.blockService.updateActiveChapterContent(previousHtml);
      this.cdr.markForCheck();
      return true;
    }
    return false;
  }

  redo(): boolean {
    if (this.hugeEditor && !this.hugeEditor.removed) {
      if (this.hugeEditor.undoManager.hasRedo()) {
        this.hugeEditor.undoManager.redo();
        this.syncHugeRteContentImmediate(this.hugeEditor);
        return true;
      }
    }

    const historyKey = this.getActiveHistoryKey();
    if (!historyKey) return false;
    this.cancelPendingDebounce();

    const state = this.getOrCreateHistory(historyKey, this.blockService.activeChapterContent());
    if (state.future.length > 0) {
      const nextHtml = state.future.pop()!;
      state.past.push(state.lastSnapshot);
      state.lastSnapshot = nextHtml;
      this.isTyping = true;
      this.applyExternalHtmlToHugeRte(nextHtml, false);
      this.editorContent.set(nextHtml);
      this.typingAnalytics.syncContent(nextHtml, true);
      this.blockService.updateActiveChapterContent(nextHtml);
      this.cdr.markForCheck();
      return true;
    }
    return false;
  }

  toggleFocusMode() {
    this.isFocusMode.update((v) => !v);
    this.focusModeChange.emit(this.isFocusMode());
  }

  exec(command: string, value: string = '') {
    const editor = this.hugeEditor;
    if (!editor || editor.removed) return;

    editor.focus();
    const cmdLower = command.toLowerCase();

    if (cmdLower === 'formatblock' && value) {
      const cleanTag = value.replace(/[<>]/g, '').toLowerCase();
      editor.execCommand('FormatBlock', false, cleanTag);
    } else if (cmdLower === 'bold') {
      editor.execCommand('Bold');
    } else if (cmdLower === 'italic') {
      editor.execCommand('Italic');
    } else if (cmdLower === 'underline') {
      editor.execCommand('Underline');
    } else if (cmdLower === 'strikethrough') {
      editor.execCommand('Strikethrough');
    } else if (cmdLower === 'insertunorderedlist') {
      editor.execCommand('InsertUnorderedList');
    } else if (cmdLower === 'insertorderedlist') {
      editor.execCommand('InsertOrderedList');
    } else if (cmdLower === 'inserthorizontalrule') {
      editor.execCommand('InsertHorizontalRule');
    } else if (cmdLower === 'checklist') {
      this.insertChecklist(editor);
    } else if (cmdLower === 'searchreplace') {
      editor.execCommand('SearchReplace');
    } else if (cmdLower === 'codeview') {
      editor.execCommand('mceCodeEditor');
    } else if (cmdLower === 'fullscreen') {
      editor.execCommand('mceFullScreen');
    } else {
      editor.execCommand(command, false, value);
    }

    this.syncHugeRteContentImmediate(editor);
  }

  nextChapter() {
    this.isTyping = false;
    this.blockService.selectNextChapter();
  }

  prevChapter() {
    this.isTyping = false;
    this.blockService.selectPrevChapter();
  }

  // --- Paste Sanitization & Plain Text Helper ---

  private sanitizePastedHtml(rawHtml: string): string {
    try {
      const withoutFragments = rawHtml
        .replace(/<!--StartFragment-->/gi, '')
        .replace(/<!--EndFragment-->/gi, '');
      const parser = new DOMParser();
      const doc = parser.parseFromString(withoutFragments, 'text/html');
      const forbiddenTags = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'svg', 'canvas', 'form', 'input'];
      forbiddenTags.forEach((tag) => {
        doc.querySelectorAll(tag).forEach((el) => el.remove());
      });

      doc.body.querySelectorAll('*').forEach((el) => {
        const attrsToRemove: string[] = [];
        for (let i = 0; i < el.attributes.length; i++) {
          const attrName = el.attributes[i].name.toLowerCase();
          if (
            attrName.startsWith('on') ||
            attrName.startsWith('data-') ||
            attrName.startsWith('mso-') ||
            attrName.startsWith('v:') ||
            attrName.startsWith('o:') ||
            attrName === 'style' ||
            attrName === 'class' ||
            attrName === 'id'
          ) {
            attrsToRemove.push(el.attributes[i].name);
          }
        }
        attrsToRemove.forEach((a) => el.removeAttribute(a));
      });

      return doc.body.innerHTML.trim();
    } catch {
      return '';
    }
  }

  private formatPlainTextAsHtml(text: string): string {
    if (!text) return '';
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const paragraphs = normalized.split(/\n{2,}/);

    return paragraphs
      .map((p) => {
        const trimmed = p.trim();
        if (!trimmed) return '';
        const escaped = this.escapeHtml(trimmed);
        return `<p>${escaped.replace(/\n/g, '<br>')}</p>`;
      })
      .filter((p) => p.length > 0)
      .join('');
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // --- Linguix Style Grammar Review ---

  onLinguixModelChange(newModelId: string) {
    this.modelService.setTaskRole('grammarModelId', newModelId);
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    if (plainText.length >= 5) {
      this.runLinguixScan();
    }
  }

  async runLinguixScan() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startChapterId = this.blockService.activeChapterId();
    const rawContent = this.blockService.activeChapterContent();
    const plainText = this.typingAnalytics.extractPlainText(rawContent).trim();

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

      const wordCount = plainText.split(/\s+/).length;
      const issues = suggestions.length;
      const computedScore = Math.max(70, Math.min(100, Math.round(100 - (issues * 100) / Math.max(wordCount, 15))));
      this.linguixScore.set(computedScore);
    } catch (e: any) {
      console.error('Linguix scan failed', e);
      this.scanMessage.set(e?.message || 'Linguix review failed. Check your AI model settings and try again.');
    } finally {
      this.isScanning.set(false);
    }
  }

  acceptSuggestion(s: Suggestion) {
    const current = this.blockService.activeChapterContent();
    if (current.includes(s.original)) {
      const updated = current.replace(s.original, s.suggestion);
      const historyKey = this.getActiveHistoryKey();
      if (historyKey) this.pushHistorySnapshot(historyKey, updated);
      this.typingAnalytics.suppressSpeedBurst(400);
      this.typingAnalytics.syncContent(updated, true);
      this.blockService.updateActiveChapterContent(updated);
      this.applyExternalHtmlToHugeRte(updated, false);
    }
    this.scanResults.update((list) => list.filter((item) => item !== s));
  }

  dismissSuggestion(s: Suggestion) {
    this.scanResults.update((list) => list.filter((item) => item !== s));
  }

  applyAllSuggestions() {
    let content = this.blockService.activeChapterContent();
    for (const s of this.scanResults()) {
      if (content.includes(s.original)) {
        content = content.replace(s.original, s.suggestion);
      }
    }
    const historyKey = this.getActiveHistoryKey();
    if (historyKey) this.pushHistorySnapshot(historyKey, content);
    this.typingAnalytics.suppressSpeedBurst(400);
    this.typingAnalytics.syncContent(content, true);
    this.blockService.updateActiveChapterContent(content);
    this.applyExternalHtmlToHugeRte(content, false);
    this.scanResults.set([]);
    this.linguixScore.set(100);
  }

  // --- Keyboard Shortcuts ---

  onWindowKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      this.captureHugeRteSelection();
      this.openParaphraseModal();
    }
  }

  // --- AI Bubble & Paraphrase Integration ---

  openParaphraseModal(fallbackText?: string) {
    this.captureHugeRteSelection();

    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
      const raw = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent());
      const idx = raw.indexOf(fallbackText);
      if (idx !== -1) {
        const before = raw.substring(Math.max(0, idx - 600), idx);
        const after = raw.substring(idx + fallbackText.length, Math.min(raw.length, idx + fallbackText.length + 600));
        this.contextBefore.set(before);
        this.contextAfter.set(after);
        this.surroundingContext.set(`${before} >>> [TARGET: "${fallbackText}"] <<< ${after}`);
      }
    } else if (!this.selectedText()) {
      const raw = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
      if (raw) {
        const paragraphs = raw.split(/\n{2,}/);
        const candidate = paragraphs[0]?.trim() || raw;
        this.selectedText.set(candidate);
        this.savedSelectedText = candidate;
        const remainder = raw.slice(candidate.length);
        this.contextBefore.set('');
        this.contextAfter.set(remainder.slice(0, 800));
        this.surroundingContext.set(`>>> [TARGET: "${candidate}"] <<< ${remainder.slice(0, 800)}`);
      }
    }
    this.showParaphraseModal.set(true);
  }

  closeParaphraseModal() {
    this.showParaphraseModal.set(false);
  }

  openAiBubble(fallbackText?: string) {
    this.captureHugeRteSelection();

    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
    } else if (!this.selectedText()) {
      const raw = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
      if (raw) {
        const paragraphs = raw.split(/\n{2,}/);
        const candidate = paragraphs[0]?.trim() || raw;
        this.selectedText.set(candidate);
        this.savedSelectedText = candidate;
      }
    }

    const coords = this.computeBubbleCoordinates();
    this.aiBubbleTop.set(coords.top);
    this.aiBubbleLeft.set(coords.left);
    this.showAiBubble.set(true);
  }

  private computeBubbleCoordinates(): { top: number; left: number } {
    const winWidth = typeof window !== 'undefined' ? window.innerWidth : 800;
    try {
      if (this.hugeEditor && !this.hugeEditor.removed) {
        const rng = this.hugeEditor.selection.getRng();
        const iframe = this.hugeEditor.iframeElement;
        if (rng && iframe) {
          const rect = rng.getBoundingClientRect();
          const frameRect = iframe.getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            const top = Math.max(70, frameRect.top + rect.top - 30);
            const left = Math.min(
              Math.max(16, frameRect.left + rect.left + rect.width / 2 - 180),
              Math.max(16, winWidth - 380)
            );
            return { top, left };
          }
        }
      }
    } catch {}
    return {
      top: 120,
      left: winWidth > 600 ? Math.floor(winWidth / 2) - 180 : 16
    };
  }

  closeAiBubble() {
    this.showAiBubble.set(false);
  }

  applyAiText(newText: string) {
    this.applyParaphraseReplacement(newText);
  }

  insertBelowAiText(newText: string) {
    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(600);
    const formatted = `<p>${this.escapeHtml(newText).replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;

    if (this.hugeEditor && !this.hugeEditor.removed) {
      const current = this.hugeEditor.getContent();
      const updated = current + formatted;
      this.applyExternalHtmlToHugeRte(updated, false);
      this.syncHugeRteContentImmediate(this.hugeEditor);
      return;
    }

    const current = this.blockService.activeChapterContent();
    const updated = current + formatted;
    const historyKey = this.getActiveHistoryKey();
    if (historyKey) this.pushHistorySnapshot(historyKey, updated);
    this.typingAnalytics.syncContent(updated, true);
    this.blockService.updateActiveChapterContent(updated);
    this.cdr.markForCheck();
  }

  applyParaphraseReplacement(newText: string) {
    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(600);
    let replaced = false;
    const historyKey = this.getActiveHistoryKey();

    if (this.hugeEditor && !this.hugeEditor.removed) {
      try {
        this.hugeEditor.focus();
        if (this.hugeEditorBookmark) {
          this.hugeEditor.selection.moveToBookmark(this.hugeEditorBookmark);
        }
        const activeSelection = this.hugeEditor.selection.getContent({ format: 'text' }).trim();
        if (activeSelection) {
          this.hugeEditor.insertContent(this.escapeHtml(newText).replace(/\n/g, '<br>'));
          replaced = true;
          this.syncHugeRteContentImmediate(this.hugeEditor);
        }
      } catch (err) {
        console.warn('HugeRTE bookmark replacement failed, falling back', err);
      }
    }

    if (!replaced) {
      const current = this.blockService.activeChapterContent();
      if (this.savedSelectedText && current.includes(this.savedSelectedText)) {
        const updated = current.replace(this.savedSelectedText, this.escapeHtml(newText));
        if (historyKey) this.pushHistorySnapshot(historyKey, updated);
        this.typingAnalytics.syncContent(updated, true);
        this.blockService.updateActiveChapterContent(updated);
        this.applyExternalHtmlToHugeRte(updated, false);
      }
    }

    this.savedSelectedText = newText;
    this.selectedText.set(newText);
    this.cdr.markForCheck();
  }
}
