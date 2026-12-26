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
import { AiService, ContinuityAuditIssue, Suggestion } from '../../services/ai.service';
import { AuthService } from '../../services/auth.service';
import { ManuscriptMemoryService } from '../../services/manuscript-memory.service';
import { Chapter, MarginComment } from '../../services/storage.service';
import { FontService } from '../../services/font.service';
import { OfflineService } from '../../services/offline.service';
import { VaultContextService } from '../../services/vault-context.service';
import { ModelService } from '../../services/model.service';
import { UsageTrackerService } from '../../services/usage-tracker.service';
import { ThemeService } from '../../services/theme.service';
import {
  TypingAnalyticsService,
  EditorViewMode,
  EditorThemePreset
} from '../../services/typing-analytics.service';
import { MarkdownCodecService, OutlineHeading } from '../../services/markdown-codec.service';
import {
  ProseAnalyzerService,
  ProseAnalysisSummary,
  ProseCategory,
  ProseIssue,
  ProsePackDefinition,
  ProsePackId
} from '../../services/prose-analyzer.service';
import {
  PREP_SUBGROUPS,
  ProseGuideDetail,
  ProseReferenceEntry,
  ProseReferenceService,
  REFERENCE_CATEGORIES
} from '../../services/prose-reference.service';
import { ReadabilityService, AudienceLevelId, ReadabilityMetrics, AudienceMatchResult } from '../../services/readability.service';
import { ShortcutsService } from '../../services/shortcuts.service';
import { ParaphraseModalComponent } from '../paraphrase/paraphrase-modal.component';
import { EditorAiBubbleComponent } from './editor-ai-bubble.component';
import { ModelPickerComponent } from '../ui';
import { copyTextSafely } from '../../utils/clipboard.util';
import {
  ChapterSearchMatchSnippet,
  ChapterSearchSummary,
  replaceTextNodesInHtml,
  searchAcrossChapters
} from '../../utils/chapter-search.util';
import {
  buildTrackedChangeElement,
  buildTrackedChangeHtml,
  createTrackedChangeId,
  extractTrackedChanges,
  resolveSingleTrackedChangeInHtml,
  stripTrackedChangeMarkup,
  TrackedChangeUnit
} from '../../utils/tracked-changes.util';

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

export interface ProseUnderlineRect {
  key: string;
  issueId: string;
  left: number;
  top: number;
  width: number;
  height: number;
  severity: 'critical' | 'suggestion';
  occurrenceIndex: number;
}

export type ProseDrawerTab = 'suggestions' | 'continuity' | 'readability' | 'rules' | 'reference';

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
  usageTracker = inject(UsageTrackerService);
  authService = inject(AuthService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  modelService = inject(ModelService);
  themeService = inject(ThemeService);
  typingAnalytics = inject(TypingAnalyticsService);
  markdownCodec = inject(MarkdownCodecService);
  proseAnalyzer = inject(ProseAnalyzerService);
  proseReference = inject(ProseReferenceService);
  readabilityService = inject(ReadabilityService);
  shortcutsService = inject(ShortcutsService);
  manuscriptMemory = inject(ManuscriptMemoryService);
  private vaultContext = inject(VaultContextService);
  sanitizer = inject(DomSanitizer);
  cdr = inject(ChangeDetectorRef);

  @ViewChild('wysiwymEl') wysiwymEl?: ElementRef<HTMLDivElement>;
  @ViewChild('proseSurfaceWrap') proseSurfaceWrap?: ElementRef<HTMLDivElement>;
  @ViewChild('sourceEl') sourceEl?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('splitPreviewEl') splitPreviewEl?: ElementRef<HTMLDivElement>;
  @ViewChild('docSearchInput') docSearchInput?: ElementRef<HTMLInputElement>;

  @Output() focusModeChange = new EventEmitter<boolean>();
  @Output() requestExport = new EventEmitter<void>();
  @Output() requestFontPicker = new EventEmitter<void>();
  @Output() requestMetrics = new EventEmitter<void>();
  @Output() requestShortcuts = new EventEmitter<'shortcuts' | 'prompts'>();
  @Output() mobileEditingChange = new EventEmitter<boolean>();
  @Output() selectionTextChange = new EventEmitter<string>();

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
  editorRailPinned = signal<boolean>(this.loadEditorRailPinned());
  showEditorFabMenu = signal<boolean>(false);

  private loadEditorRailPinned(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem('eloqui_editor_rail_pinned') === 'true';
    } catch {
      return false;
    }
  }

  toggleEditorRailPin() {
    const next = !this.editorRailPinned();
    this.editorRailPinned.set(next);
    this.showEditorFabMenu.set(false);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('eloqui_editor_rail_pinned', String(next));
      }
    } catch {}
    this.showNotice(next ? 'Editor toolbar pinned' : 'Editor toolbar moved to top-right button');
  }

  toggleEditorFabMenu() {
    this.showEditorFabMenu.update(v => !v);
  }

  closeEditorFabMenu() {
    this.showEditorFabMenu.set(false);
  }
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

  showDocSearchModal = signal<boolean>(false);
  docSearchQuery = signal<string>('');
  docReplaceQuery = signal<string>('');
  docSearchCaseSensitive = signal<boolean>(false);
  docSearchWholeWord = signal<boolean>(false);
  lastCrossChapterUndo = signal<{ label: string; snapshots: { chapterId: string; content: string }[] } | null>(null);
  docSearchSummary = computed<ChapterSearchSummary>(() => {
    if (!this.showDocSearchModal()) {
      return { totalMatches: 0, matchedChapterCount: 0, groups: [] };
    }
    return searchAcrossChapters(this.blockService.chapters(), this.docSearchQuery(), {
      caseSensitive: this.docSearchCaseSensitive(),
      wholeWord: this.docSearchWholeWord()
    });
  });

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

  // Inline Track-Changes State
  pendingRevisions = computed<TrackedChangeUnit[]>(() => extractTrackedChanges(this.editorContent()));
  activeTrackedPopover = signal<{ id: string; original: string; proposed: string; top: number; left: number } | null>(null);

  // Side-by-Side Reference Pane State (Chapters · Memory & Beats · Margin Comments)
  showReferencePane = signal<boolean>(false);
  referenceTab = signal<'chapters' | 'memory' | 'comments'>('chapters');
  referenceChapterId = signal<string | null>(null);
  expandingRefBeats = signal<boolean>(false);
  quickCharName = signal<string>('');
  quickCharRole = signal<string>('');
  readonly referenceChapter = computed<Chapter | null>(() => {
    const chapters = this.blockService.chapters();
    const picked = this.referenceChapterId();
    if (picked) {
      const found = chapters.find(c => c.id === picked);
      if (found) return found;
    }
    const activeId = this.blockService.activeChapterId();
    return chapters.find(c => c.id !== activeId) || chapters[0] || null;
  });
  readonly referenceChapterSafeHtml = computed<SafeHtml>(() => {
    const ch = this.referenceChapter();
    if (!ch) return '';
    return this.sanitizer.bypassSecurityTrustHtml(stripTrackedChangeMarkup(ch.content || '', 'accept'));
  });

  // Inline Margin Comments & Revision TODOs
  showCommentComposer = signal<boolean>(false);
  commentDraft = signal<string>('');
  commentAnchorQuote = signal<string>('');
  newCommentNote = signal<string>('');
  readonly activeChapterComments = computed<MarginComment[]>(() => this.blockService.activeChapter()?.comments || []);
  readonly openCommentCount = computed<number>(() => this.activeChapterComments().filter(c => !c.resolved).length);

  // Subtle Focus Sprint Timer (Default Collapsed)
  showSprintControls = signal<boolean>(false);
  sprintMinutes = signal<number>(15);
  sprintWordGoal = signal<number>(300);
  sprintSecondsLeft = signal<number>(15 * 60);
  sprintRunning = signal<boolean>(false);
  sprintBaselineWords = signal<number | null>(null);
  private sprintInterval: any = null;
  readonly sprintWordsGained = computed<number>(() => {
    const base = this.sprintBaselineWords();
    if (base === null) return 0;
    return Math.max(0, this.typingAnalytics.wordCount() - base);
  });
  readonly sprintFormattedTime = computed<string>(() => {
    const total = Math.max(0, this.sprintSecondsLeft());
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });

  // Cross-Chapter Continuity Audit State
  continuityScope = signal<'chapter' | 'document'>('document');
  continuityIssues = signal<ContinuityAuditIssue[]>([]);
  isAuditingContinuity = signal<boolean>(false);
  continuityRan = signal<boolean>(false);
  continuityError = signal<string | null>(null);

  // Prose Review State
  isScanning = signal(false);
  scanResults = signal<ProseIssue[]>([]);
  proseSummary = signal<ProseAnalysisSummary | null>(null);
  proseScore = signal<number | null>(null);
  proseCategoryFilter = signal<'all' | ProseCategory>('all');
  proseDrawerTab = signal<ProseDrawerTab>('suggestions');
  showReviewDrawer = signal(false);
  scanMessage = signal<string | null>(null);
  lastReviewUndoHtml = signal<string | null>(null);
  expandedIssueId = signal<string | null>(null);

  // Reference Explorer State (Tier 2 Lazy Index + Tier 3 Shards)
  refSearchQuery = signal('');
  refCategoryFilter = signal<string>('all');
  refPrepSubFilter = signal<'all' | 'Verbs' | 'Adjectives' | 'Nouns & Phrases'>('all');
  expandedRefId = signal<string | null>(null);
  refDetailMap = signal<Record<string, ProseGuideDetail | null>>({});
  readonly referenceCategories = REFERENCE_CATEGORIES;
  readonly prepSubGroups = PREP_SUBGROUPS;
  readonly filteredReferenceEntries = computed<ProseReferenceEntry[]>(() => {
    // Track index entries signal so list refreshes once lazy JSON loads
    this.proseReference.entries();
    return this.proseReference.search(
      this.refSearchQuery(),
      this.refCategoryFilter(),
      60,
      this.refPrepSubFilter()
    );
  });

  readonly prosePackGroups: Array<{ id: 'accuracy' | 'prepositions' | 'style' | 'specialized'; label: string; packs: ProsePackDefinition[] }> = [
    { id: 'accuracy', label: 'Core Accuracy', packs: this.proseAnalyzer.rulePacks.filter(p => p.group === 'accuracy') },
    { id: 'prepositions', label: 'Prepositions & Collocations', packs: this.proseAnalyzer.rulePacks.filter(p => p.group === 'prepositions') },
    { id: 'style', label: 'Clarity & Style', packs: this.proseAnalyzer.rulePacks.filter(p => p.group === 'style') },
    { id: 'specialized', label: 'Specialized (Optional)', packs: this.proseAnalyzer.rulePacks.filter(p => p.group === 'specialized') }
  ];

  // Live Inline Underlines & Click-to-Fix Popover
  underlineRects = signal<ProseUnderlineRect[]>([]);
  activeUnderlineIssue = signal<{ issue: ProseIssue; occurrenceIndex: number; top: number; left: number } | null>(null);
  private dismissedLiveRuleKeys = new Set<string>();
  private liveProseTimer: any = null;
  private underlineRafId: number | null = null;
  private aiIssuesCache: ProseIssue[] = [];

  // Readability Tab State (Consolidated from Metrics Modal)
  readabilityScope = signal<'chapter' | 'document'>('chapter');
  showReadabilitySentenceInspector = signal(false);
  readonly audienceProfiles = this.readabilityService.profiles;
  readonly selectedAudienceId = this.readabilityService.selectedAudienceId;
  readonly currentAudienceProfile = this.readabilityService.currentAudienceProfile;

  readonly readabilityMetrics = computed<ReadabilityMetrics>(() => {
    return this.readabilityScope() === 'chapter'
      ? this.blockService.activeChapterReadability()
      : this.blockService.fullDocumentReadability();
  });

  readonly readabilityAudienceMatch = computed<AudienceMatchResult>(() => {
    return this.readabilityService.evaluateAudienceMatch(
      this.readabilityMetrics(),
      this.currentAudienceProfile()
    );
  });

  readonly sentenceDistribution = computed(() => {
    const m = this.readabilityMetrics();
    const total = m.sentenceCount || 1;
    return {
      shortPct: Math.max(0, Math.min(100, Math.round((m.shortSentencesCount / total) * 100))),
      mediumPct: Math.max(0, Math.min(100, Math.round((m.mediumSentencesCount / total) * 100))),
      longPct: Math.max(0, Math.min(100, Math.round((m.longSentencesCount / total) * 100)))
    };
  });

  // Custom Dictionary & Ignored Rules Manager State
  dictWordInput = signal('');
  dictSearchQuery = signal('');
  readonly filteredDictionaryWords = computed(() => {
    const q = this.dictSearchQuery().trim().toLowerCase();
    const words = this.proseAnalyzer.customDictionary();
    if (!q) return words;
    return words.filter(w => w.includes(q));
  });

  readonly proseCategories: Array<{ id: 'all' | ProseCategory; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'spelling', label: 'Spelling' },
    { id: 'homophone', label: 'Word choice' },
    { id: 'preposition', label: 'Prepositions' },
    { id: 'agreement', label: 'Agreement' },
    { id: 'punctuation', label: 'Punct.' },
    { id: 'compounding', label: 'Compounding' },
    { id: 'casing', label: 'Casing' },
    { id: 'redundancy', label: 'Redundancy' },
    { id: 'clarity', label: 'Clarity' },
    { id: 'style', label: 'Style' },
    { id: 'tone', label: 'Tone' },
    { id: 'grammar', label: 'Grammar' }
  ];

  readonly filteredScanResults = computed(() => {
    const filter = this.proseCategoryFilter();
    const list = this.scanResults();
    if (filter === 'all') return list;
    return list.filter(item => item.category === filter);
  });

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
    effect(() => {
      this.selectionTextChange.emit(this.selectedText());
    });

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
        if (chapterChanged) {
          this.scheduleLiveProseScan(320);
        }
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
          this.scheduleLiveProseScan(120);
        }, 0);
      } else {
        this.underlineRects.set([]);
        this.activeUnderlineIssue.set(null);
      }
    });

    // React to inline underline toggle changes
    effect(() => {
      const enabled = this.proseAnalyzer.inlineUnderlinesEnabled();
      if (!enabled) {
        this.underlineRects.set([]);
        this.activeUnderlineIssue.set(null);
      } else {
        this.scheduleUnderlineRectRefresh();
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
    this.scheduleLiveProseScan(320);
  }

  ngOnDestroy() {
    this.flushPendingDebounceToOrigin();
    if (this.mdSyncTimer) clearTimeout(this.mdSyncTimer);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    if (this.touchTimer) clearTimeout(this.touchTimer);
    if (this.liveProseTimer) clearTimeout(this.liveProseTimer);
    if (this.sprintInterval) clearInterval(this.sprintInterval);
    if (this.underlineRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.underlineRafId);
    }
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
    this.scheduleUnderlineRectRefresh();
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

    // Handle typing shortcuts expansion on Space, Tab, or Enter
    if ((e.key === ' ' || e.key === 'Tab' || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (this.tryExpandShortcutInWysiwym(e.key)) {
        e.preventDefault();
        return;
      }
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
    this.activeUnderlineIssue.set(null);
    this.scheduleChapterSave(html);
    this.scheduleLiveProseScan(380);
  }

  onWysiwymClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 0. Click on staged inline Track Changes unit (.eloqui-tc-unit)
    const tcUnit = target.closest('.eloqui-tc-unit') as HTMLElement | null;
    if (tcUnit && this.wysiwymEl?.nativeElement.contains(tcUnit)) {
      e.preventDefault();
      e.stopPropagation();
      const id = tcUnit.getAttribute('data-eloqui-tc-id') || '';
      const original = tcUnit.querySelector('.eloqui-tc-del')?.textContent || '';
      const proposed = tcUnit.querySelector('.eloqui-tc-ins')?.textContent || '';
      const rect = tcUnit.getBoundingClientRect();
      const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
      this.activeTrackedPopover.set({
        id,
        original,
        proposed,
        top: Math.max(70, rect.bottom + 8),
        left: Math.min(Math.max(12, rect.left), Math.max(12, winW - 360))
      });
      this.cdr.markForCheck();
      return;
    }

    // 0b. Click on inline margin comment anchor (.eloqui-comment-ref)
    const commentRef = target.closest('.eloqui-comment-ref') as HTMLElement | null;
    if (commentRef && this.wysiwymEl?.nativeElement.contains(commentRef)) {
      this.showReferencePane.set(true);
      this.referenceTab.set('comments');
      this.cdr.markForCheck();
      return;
    }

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

    // Typing shortcut expansion in Source textarea
    if ((e.key === ' ' || e.key === 'Tab' || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (this.tryExpandShortcutInSource(ta, e.key)) {
        e.preventDefault();
        return;
      }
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
    if (this.activeUnderlineIssue()) {
      this.activeUnderlineIssue.set(null);
    }
    this.scheduleUnderlineRectRefresh();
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
    const opts = { caseSensitive: this.findCaseSensitive(), wholeWord: false };

    if (this.typingAnalytics.editorViewMode() === 'source') {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, this.findCaseSensitive() ? '' : 'i');
      const nextMd = this.markdownDraft().replace(re, this.replaceQuery());
      this.markdownDraft.set(nextMd);
      this.commitHtmlImmediate(this.markdownCodec.markdownToHtml(nextMd));
    } else {
      const res = replaceTextNodesInHtml(this.editorContent(), q, this.replaceQuery(), opts, true);
      if (res.count > 0) {
        this.commitHtmlImmediate(res.html);
        this.applyHtmlToDom(res.html, false);
        this.scheduleUnderlineRectRefresh();
      }
    }
    this.refreshFindMatches();
  }

  replaceAllMatches() {
    const q = this.findQuery();
    if (!q) return;
    this.typingAnalytics.suppressSpeedBurst(700);
    const opts = { caseSensitive: this.findCaseSensitive(), wholeWord: false };

    if (this.typingAnalytics.editorViewMode() === 'source') {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, this.findCaseSensitive() ? 'g' : 'gi');
      let count = 0;
      const nextMd = this.markdownDraft().replace(re, () => {
        count++;
        return this.replaceQuery();
      });
      this.markdownDraft.set(nextMd);
      this.commitHtmlImmediate(this.markdownCodec.markdownToHtml(nextMd));
      this.refreshFindMatches();
      this.showNotice(`Replaced ${count} match${count === 1 ? '' : 'es'}.`);
    } else {
      const res = replaceTextNodesInHtml(this.editorContent(), q, this.replaceQuery(), opts, false);
      if (res.count > 0) {
        this.commitHtmlImmediate(res.html);
        this.applyHtmlToDom(res.html, false);
        this.scheduleUnderlineRectRefresh();
      }
      this.refreshFindMatches();
      this.showNotice(`Replaced ${res.count} match${res.count === 1 ? '' : 'es'}.`);
    }
  }

  // --- Cross-Chapter Search & Replace ---

  openDocSearchModal(initialQuery?: string) {
    const seed =
      initialQuery !== undefined
        ? initialQuery
        : this.findQuery() || this.selectedText().trim().slice(0, 80);
    if (seed) {
      this.docSearchQuery.set(seed);
    }
    this.showEditorFabMenu.set(false);
    this.showMobileMoreMenu.set(false);
    this.showDocSearchModal.set(true);
    setTimeout(() => {
      const el = this.docSearchInput?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
  }

  closeDocSearchModal() {
    this.showDocSearchModal.set(false);
  }

  toggleDocSearchCase() {
    this.docSearchCaseSensitive.update(v => !v);
  }

  toggleDocSearchWholeWord() {
    this.docSearchWholeWord.update(v => !v);
  }

  jumpToSearchSnippet(snippet: ChapterSearchMatchSnippet) {
    const query = this.docSearchQuery();
    const caseSensitive = this.docSearchCaseSensitive();
    const needsSwitch = this.blockService.activeChapterId() !== snippet.chapterId;

    this.showDocSearchModal.set(false);
    if (needsSwitch) {
      this.blockService.selectChapter(snippet.chapterId);
    }

    this.showFindBar.set(true);
    this.findQuery.set(query);
    this.findCaseSensitive.set(caseSensitive);

    setTimeout(() => {
      this.refreshFindMatches();
      const total = this.findMatchCount();
      if (total > 0) {
        this.findActiveIndex.set(Math.min(snippet.matchIndexInChapter, total - 1));
      }
    }, needsSwitch ? 120 : 0);
  }

  replaceInSingleChapter(chapterId: string, chapterTitle: string) {
    const query = this.docSearchQuery();
    if (!query) return;
    const chapter = this.blockService.chapters().find(c => c.id === chapterId);
    if (!chapter) return;

    const res = replaceTextNodesInHtml(
      chapter.content || '',
      query,
      this.docReplaceQuery(),
      {
        caseSensitive: this.docSearchCaseSensitive(),
        wholeWord: this.docSearchWholeWord()
      },
      false
    );
    if (res.count === 0) return;

    this.typingAnalytics.suppressSpeedBurst(700);
    this.lastCrossChapterUndo.set({
      label: `Replaced ${res.count} match${res.count === 1 ? '' : 'es'} in ${chapterTitle}.`,
      snapshots: [{ chapterId: chapter.id, content: chapter.content || '' }]
    });
    this.blockService.applyBatchChapterContentUpdates([{ chapterId: chapter.id, content: res.html }]);
    this.syncActiveChapterAfterBatchReplace([{ chapterId: chapter.id, content: res.html }]);
  }

  replaceAcrossAllChapters() {
    const query = this.docSearchQuery();
    if (!query) return;
    const opts = {
      caseSensitive: this.docSearchCaseSensitive(),
      wholeWord: this.docSearchWholeWord()
    };
    const replacement = this.docReplaceQuery();
    const chapters = this.blockService.chapters();
    const updates: { chapterId: string; content: string }[] = [];
    const snapshots: { chapterId: string; content: string }[] = [];
    let totalReplaced = 0;

    for (const ch of chapters) {
      const original = ch.content || '';
      const res = replaceTextNodesInHtml(original, query, replacement, opts, false);
      if (res.count > 0) {
        snapshots.push({ chapterId: ch.id, content: original });
        updates.push({ chapterId: ch.id, content: res.html });
        totalReplaced += res.count;
      }
    }

    if (updates.length === 0) return;

    this.typingAnalytics.suppressSpeedBurst(800);
    this.lastCrossChapterUndo.set({
      label: `Replaced ${totalReplaced} match${totalReplaced === 1 ? '' : 'es'} across ${updates.length} chapter${updates.length === 1 ? '' : 's'}.`,
      snapshots
    });
    this.blockService.applyBatchChapterContentUpdates(updates);
    this.syncActiveChapterAfterBatchReplace(updates);
  }

  undoLastCrossChapterReplace() {
    const undo = this.lastCrossChapterUndo();
    if (!undo || undo.snapshots.length === 0) return;

    this.typingAnalytics.suppressSpeedBurst(700);
    this.blockService.applyBatchChapterContentUpdates(undo.snapshots);
    this.syncActiveChapterAfterBatchReplace(undo.snapshots);
    this.lastCrossChapterUndo.set(null);
    this.showNotice('Restored chapters before replace.');
  }

  private syncActiveChapterAfterBatchReplace(updates: { chapterId: string; content: string }[]) {
    const activeId = this.blockService.activeChapterId();
    const activeUpdate = updates.find(u => u.chapterId === activeId);
    if (activeUpdate) {
      this.editorContent.set(activeUpdate.content);
      this.applyHtmlToDom(activeUpdate.content, false);
      if (this.typingAnalytics.editorViewMode() !== 'wysiwyg') {
        this.markdownDraft.set(this.markdownCodec.htmlToMarkdown(activeUpdate.content));
      }
      this.scheduleUnderlineRectRefresh();
    }
    this.refreshFindMatches();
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
    this.showDocSearchModal.set(false);
    this.lastCrossChapterUndo.set(null);
    this.showParaphraseModal.set(false);
    this.showAiBubble.set(false);
    this.mediaEditor.set(null);
    this.isScanning.set(false);
    this.scanResults.set([]);
    this.proseSummary.set(null);
    this.proseScore.set(null);
    this.proseCategoryFilter.set('all');
    this.showReviewDrawer.set(false);
    this.scanMessage.set(null);
    this.lastReviewUndoHtml.set(null);
    this.underlineRects.set([]);
    this.activeUnderlineIssue.set(null);
    this.dismissedLiveRuleKeys.clear();
    this.aiIssuesCache = [];
    this.showRedactedPreview.set(false);
    this.extremeActionNotice.set(null);
    this.showCommentComposer.set(false);
    this.activeTrackedPopover.set(null);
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
      if (this.showDocSearchModal()) { this.closeDocSearchModal(); return; }
      if (this.showCommentComposer()) { this.showCommentComposer.set(false); return; }
      if (this.activeTrackedPopover()) { this.activeTrackedPopover.set(null); return; }
      if (this.activeUnderlineIssue()) { this.activeUnderlineIssue.set(null); return; }
      if (this.mediaEditor()) { this.mediaEditor.set(null); return; }
      if (this.showExportInspector()) { this.showExportInspector.set(false); return; }
      if (this.showThemePanel()) { this.showThemePanel.set(false); return; }
      if (this.showFindBar()) { this.closeFindBar(); return; }
      if (this.showSlashMenu()) { this.showSlashMenu.set(false); return; }
      if (this.showMobileMoreMenu()) { this.showMobileMoreMenu.set(false); return; }
      if (this.showEditorFabMenu()) { this.showEditorFabMenu.set(false); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      this.openDocSearchModal();
      return;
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

  // --- Prose Review (Local Baseline + Deep AI Review) ---

  private normalizeAiCategory(rawType: string): ProseCategory {
    const t = String(rawType || '').toLowerCase();
    if (t.includes('spell')) return 'spelling';
    if (t.includes('homo') || t.includes('confus') || t.includes('choice')) return 'homophone';
    if (t.includes('prep') || t.includes('colloc')) return 'preposition';
    if (t.includes('agree') || t.includes('modal')) return 'agreement';
    if (t.includes('punct')) return 'punctuation';
    if (t.includes('compound') || t.includes('hyphen')) return 'compounding';
    if (t.includes('cas')) return 'casing';
    if (t.includes('redund') || t.includes('wordi')) return 'redundancy';
    if (t.includes('tone') || t.includes('voice')) return 'tone';
    if (t.includes('clar') || t.includes('concis') || t.includes('read')) return 'clarity';
    if (t.includes('style')) return 'style';
    return 'grammar';
  }

  private mapSuggestionToIssue(s: Suggestion, idx: number): ProseIssue {
    const category = this.normalizeAiCategory(s.type);
    const packId = (s.packId && this.proseAnalyzer.rulePacks.some(p => p.id === s.packId)
      ? s.packId
      : category === 'preposition' ? 'prepositions_verbs'
      : category === 'homophone' ? 'homophones_confused'
      : category === 'agreement' ? 'agreement_modals'
      : category === 'punctuation' ? 'punctuation_apostrophes'
      : category === 'compounding' ? 'compounding_hyphenation'
      : category === 'casing' ? 'casing_proper'
      : category === 'redundancy' ? 'redundancy_conciseness'
      : category === 'clarity' ? 'plain_english_clarity'
      : category === 'style' || category === 'tone' ? 'style_cliches'
      : 'spelling_typos') as ProsePackId;
    const ruleKey = `ai:${category}:${String(s.original || '').trim().toLowerCase().slice(0, 48)}`;
    const isCritical = category === 'grammar' || category === 'spelling' || category === 'homophone' || category === 'preposition' || category === 'agreement' || category === 'punctuation';
    return {
      id: `ai-${idx}-${ruleKey.slice(0, 20)}`,
      ruleKey,
      source: 'ai',
      category,
      severity: isCritical ? 'critical' : 'suggestion',
      packId,
      packLabel: this.proseAnalyzer.getPackLabel(packId),
      original: s.original,
      suggestion: s.suggestion,
      explanation: s.explanation,
      canAutoApply: Boolean(s.original && s.original !== s.suggestion)
    };
  }

  private filterIssuesForDisplay(issues: ProseIssue[]): ProseIssue[] {
    const ignored = this.proseAnalyzer.ignoredRuleKeys();
    return issues.filter(i => {
      if (ignored.has(i.ruleKey)) return false;
      if (this.dismissedLiveRuleKeys.has(i.ruleKey)) return false;
      if (this.proseAnalyzer.isSingleWordIssue(i.original) && this.proseAnalyzer.isWordInDictionary(i.original)) {
        return false;
      }
      return true;
    });
  }

  private scheduleLiveProseScan(delayMs = 380) {
    if (this.liveProseTimer) clearTimeout(this.liveProseTimer);
    this.liveProseTimer = setTimeout(() => {
      this.liveProseTimer = null;
      this.runLiveLocalProseScan();
    }, delayMs);
  }

  private runLiveLocalProseScan() {
    if (this.offlineService.isExtremeModeActive() || this.showRedactedPreview()) {
      this.underlineRects.set([]);
      return;
    }
    const plainText = this.typingAnalytics.extractPlainText(this.editorContent() || this.blockService.activeChapterContent()).trim();
    if (plainText.length < 4) {
      this.proseSummary.set(null);
      this.proseScore.set(null);
      this.scanResults.set([]);
      this.underlineRects.set([]);
      return;
    }
    const local = this.proseAnalyzer.analyze(plainText);
    this.proseSummary.set(local);
    this.proseScore.set(local.overallScore);
    const merged: ProseIssue[] = [...this.filterIssuesForDisplay(local.issues)];
    const seen = new Set(merged.map(i => `${i.original.toLowerCase()}→${i.suggestion.toLowerCase()}`));
    for (const ai of this.filterIssuesForDisplay(this.aiIssuesCache)) {
      const key = `${ai.original.toLowerCase()}→${ai.suggestion.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(ai);
      }
    }
    this.scanResults.set(merged);
    this.scheduleUnderlineRectRefresh();
    this.cdr.markForCheck();
  }

  private scheduleUnderlineRectRefresh() {
    if (typeof requestAnimationFrame === 'undefined') return;
    if (this.underlineRafId !== null) cancelAnimationFrame(this.underlineRafId);
    this.underlineRafId = requestAnimationFrame(() => {
      this.underlineRafId = null;
      this.recomputeUnderlineRects();
    });
  }

  private recomputeUnderlineRects() {
    if (
      !this.proseAnalyzer.inlineUnderlinesEnabled() ||
      this.typingAnalytics.editorViewMode() !== 'wysiwyg' ||
      this.offlineService.isExtremeModeActive() ||
      this.showRedactedPreview()
    ) {
      this.underlineRects.set([]);
      return;
    }
    const root = this.wysiwymEl?.nativeElement;
    const wrap = this.proseSurfaceWrap?.nativeElement;
    if (!root || !wrap) {
      this.underlineRects.set([]);
      return;
    }

    const issues = this.scanResults().filter(i => {
      const orig = (i.original || '').trim();
      return orig.length >= 1 && orig.length <= 80 && !orig.endsWith('…');
    });

    if (issues.length === 0) {
      this.underlineRects.set([]);
      return;
    }

    const wrapRect = wrap.getBoundingClientRect();
    const rects: ProseUnderlineRect[] = [];
    const MAX_RECTS = 60;

    // Collect eligible text nodes once per pass
    const textNodes: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (!parent) continue;
      if (parent.closest('pre, code, .eloqui-math-block, .eloqui-math-inline, .eloqui-diagram-block')) continue;
      if (n.textContent && n.textContent.trim().length > 0) textNodes.push(n as Text);
    }

    const isBoundaryChar = (ch: string | undefined) => !ch || !/[A-Za-z0-9]/.test(ch);

    for (const issue of issues) {
      if (rects.length >= MAX_RECTS) break;
      const needleRaw = issue.original;
      const needleTrim = needleRaw.trim();
      const needleLower = (needleTrim.length > 0 ? needleTrim : needleRaw).toLowerCase();
      if (!needleLower) continue;
      const needsStartBoundary = /^[A-Za-z]/.test(needleLower);
      const needsEndBoundary = /[A-Za-z]$/.test(needleLower);

      let occIdx = 0;
      for (const tn of textNodes) {
        if (rects.length >= MAX_RECTS) break;
        const hay = tn.textContent || '';
        const hayLower = hay.toLowerCase();
        let searchFrom = 0;
        while (searchFrom <= hayLower.length - needleLower.length && rects.length < MAX_RECTS) {
          const found = hayLower.indexOf(needleLower, searchFrom);
          if (found === -1) break;
          const end = found + needleLower.length;
          const prevCh = found > 0 ? hay[found - 1] : undefined;
          const nextCh = end < hay.length ? hay[end] : undefined;
          const validStart = !needsStartBoundary || isBoundaryChar(prevCh);
          const validEnd = !needsEndBoundary || isBoundaryChar(nextCh);

          if (validStart && validEnd) {
            try {
              const range = document.createRange();
              range.setStart(tn, found);
              range.setEnd(tn, end);
              const clientRects = range.getClientRects();
              for (let r = 0; r < clientRects.length && rects.length < MAX_RECTS; r++) {
                const cr = clientRects[r];
                if (cr.width < 2 || cr.height < 2) continue;
                rects.push({
                  key: `${issue.id}-${occIdx}-${r}`,
                  issueId: issue.id,
                  left: Math.round(cr.left - wrapRect.left),
                  top: Math.round(cr.bottom - wrapRect.top - 2),
                  width: Math.round(cr.width),
                  height: Math.max(8, Math.round(cr.height * 0.36)),
                  severity: issue.severity,
                  occurrenceIndex: occIdx
                });
              }
            } catch {}
            occIdx++;
          }
          searchFrom = found + Math.max(1, needleLower.length);
        }
      }
    }

    this.underlineRects.set(rects);
    this.cdr.markForCheck();
  }

  openUnderlinePopover(rect: ProseUnderlineRect, event: MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    const issue = this.scanResults().find(i => i.id === rect.issueId);
    if (!issue) return;
    const target = event.currentTarget as HTMLElement | null;
    const elRect = target?.getBoundingClientRect();
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const popW = Math.min(320, winW - 24);
    const left = elRect
      ? Math.min(Math.max(12, elRect.left + elRect.width / 2 - popW / 2), Math.max(12, winW - popW - 12))
      : Math.max(12, Math.floor((winW - popW) / 2));
    const preferBelow = elRect ? elRect.bottom + 12 : 120;
    const top = elRect && preferBelow + 180 > winH ? Math.max(64, elRect.top - 178) : preferBelow;

    this.activeUnderlineIssue.set({
      issue,
      occurrenceIndex: rect.occurrenceIndex,
      top: Math.round(top),
      left: Math.round(left)
    });
  }

  closeUnderlinePopover() {
    this.activeUnderlineIssue.set(null);
  }

  applyPopoverFix() {
    const active = this.activeUnderlineIssue();
    if (!active) return;
    this.acceptSuggestion(active.issue, active.occurrenceIndex);
    this.activeUnderlineIssue.set(null);
  }

  toggleInlineUnderlines() {
    this.proseAnalyzer.toggleInlineUnderlines();
    this.showNotice(
      this.proseAnalyzer.inlineUnderlinesEnabled()
        ? 'Inline prose underlines enabled'
        : 'Inline prose underlines hidden'
    );
  }

  openProseReview(tab: ProseDrawerTab = 'suggestions') {
    this.showMobileMoreMenu.set(false);
    this.proseDrawerTab.set(tab);
    if (tab === 'reference') {
      void this.proseReference.ensureIndexLoaded();
    }
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    if (plainText.length < 5) {
      this.proseSummary.set(null);
      this.scanResults.set([]);
      this.proseScore.set(null);
      this.scanMessage.set(tab === 'suggestions' ? 'Write a few sentences first to run Prose Review.' : null);
      this.showReviewDrawer.set(true);
      return;
    }

    const local = this.proseAnalyzer.analyze(plainText);
    this.proseSummary.set(local);
    this.proseScore.set(local.overallScore);
    const merged: ProseIssue[] = [...this.filterIssuesForDisplay(local.issues)];
    const seen = new Set(merged.map(i => `${i.original.toLowerCase()}→${i.suggestion.toLowerCase()}`));
    for (const ai of this.filterIssuesForDisplay(this.aiIssuesCache)) {
      const key = `${ai.original.toLowerCase()}→${ai.suggestion.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(ai);
      }
    }
    this.scanResults.set(merged);
    this.scanMessage.set(null);
    this.proseCategoryFilter.set('all');
    this.showReviewDrawer.set(true);
    this.scheduleUnderlineRectRefresh();
  }

  switchProseDrawerTab(tab: ProseDrawerTab) {
    this.proseDrawerTab.set(tab);
    if (tab === 'reference') {
      void this.proseReference.ensureIndexLoaded();
    }
  }

  toggleIssueExample(issueId: string) {
    this.expandedIssueId.update(prev => prev === issueId ? null : issueId);
  }

  toggleProseRulePack(packId: ProsePackId) {
    this.proseAnalyzer.togglePack(packId);
    // Drop cached AI issues that belong to a freshly disabled pack
    const enabled = this.proseAnalyzer.enabledPackIds();
    this.aiIssuesCache = this.aiIssuesCache.filter(i => enabled.has(i.packId));
    this.runLiveLocalProseScan();
  }

  applyProsePreset(presetId: 'defaults' | 'balanced' | 'exam' | 'all') {
    this.proseAnalyzer.applyPreset(presetId);
    const enabled = this.proseAnalyzer.enabledPackIds();
    this.aiIssuesCache = this.aiIssuesCache.filter(i => enabled.has(i.packId));
    this.runLiveLocalProseScan();
    const label = this.proseAnalyzer.presets.find(p => p.id === presetId)?.label || presetId;
    this.showNotice(`Rule pack preset applied: ${label}`);
  }

  async openReferenceForIssue(issue: ProseIssue) {
    this.activeUnderlineIssue.set(null);
    this.showReviewDrawer.set(true);
    this.proseDrawerTab.set('reference');
    await this.proseReference.ensureIndexLoaded();
    if (issue.refId) {
      const entry = this.proseReference.getEntryById(issue.refId);
      if (entry) {
        this.refCategoryFilter.set(entry.cat);
        if (entry.cat === 'Prepositions' && (entry.subGroup === 'Verbs' || entry.subGroup === 'Adjectives' || entry.subGroup === 'Nouns & Phrases')) {
          this.refPrepSubFilter.set(entry.subGroup);
          this.refSearchQuery.set(entry.headword || entry.title.split('(')[0].trim());
        } else {
          this.refPrepSubFilter.set('all');
          this.refSearchQuery.set(entry.title.split('(')[0].trim());
        }
        await this.toggleReferenceDetail(entry);
        return;
      }
    }
    this.refCategoryFilter.set('all');
    this.refPrepSubFilter.set('all');
    this.refSearchQuery.set(issue.original.trim().slice(0, 32));
  }

  async toggleReferenceDetail(entry: ProseReferenceEntry) {
    if (this.expandedRefId() === entry.id) {
      this.expandedRefId.set(null);
      return;
    }
    this.expandedRefId.set(entry.id);
    if (Object.prototype.hasOwnProperty.call(this.refDetailMap(), entry.id)) return;
    const detail = await this.proseReference.loadGuideDetail(entry);
    this.refDetailMap.update(prev => ({ ...prev, [entry.id]: detail }));
  }

  setReadabilityScope(scope: 'chapter' | 'document') {
    this.readabilityScope.set(scope);
  }

  onAudienceChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    this.readabilityService.setTargetAudience(select.value as AudienceLevelId);
  }

  getReadingEaseBarColor(score: number): string {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#059669';
    if (score >= 50) return '#f59e0b';
    if (score >= 30) return '#6366f1';
    return '#f43f5e';
  }

  onProseReviewModelChange(newModelId: string) {
    this.modelService.applyModelSelection('grammarModelId', newModelId);
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    if (plainText.length >= 5) void this.runDeepProseReview();
  }

  async runDeepProseReview() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startChapterId = this.blockService.activeChapterId();
    const plainText = this.typingAnalytics.extractPlainText(this.blockService.activeChapterContent()).trim();
    this.showMobileMoreMenu.set(false);
    this.proseDrawerTab.set('suggestions');

    if (plainText.length < 5) {
      this.scanMessage.set('Please write a few sentences before running Prose Review.');
      this.showReviewDrawer.set(true);
      return;
    }

    // Always render instant local baseline first so the writer has immediate feedback
    const local = this.proseAnalyzer.analyze(plainText);
    this.proseSummary.set(local);
    this.proseScore.set(local.overallScore);
    this.scanResults.set(this.filterIssuesForDisplay(local.issues));
    this.scanMessage.set(null);
    this.isScanning.set(true);
    this.showReviewDrawer.set(true);

    try {
      await this.proseReference.ensureIndexLoaded().catch(() => {});
      const enabledSet = this.proseAnalyzer.enabledPackIds();
      const ruleHints = this.proseReference.findHintsForText(plainText, enabledSet, 10);
      const aiSuggestions = await this.aiService.reviewText(plainText, {
        enabledPacks: Array.from(enabledSet),
        ruleHints
      });
      if (
        startEpoch !== this.vaultContext.sessionEpoch() ||
        startDocId !== this.blockService.currentDocId() ||
        startChapterId !== this.blockService.activeChapterId()
      ) {
        return;
      }

      const mapped = aiSuggestions.map((s, idx) => this.mapSuggestionToIssue(s, idx));
      this.aiIssuesCache = mapped;
      const merged: ProseIssue[] = [...this.filterIssuesForDisplay(local.issues)];
      const seen = new Set(merged.map(i => `${i.original.toLowerCase()}→${i.suggestion.toLowerCase()}`));

      for (const issue of this.filterIssuesForDisplay(mapped)) {
        const key = `${issue.original.toLowerCase()}→${issue.suggestion.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(issue);
        }
      }

      this.scanResults.set(merged);
      this.scheduleUnderlineRectRefresh();
      const aiScore = this.aiService.proseScore();
      if (typeof aiScore === 'number') {
        this.proseScore.set(Math.round((local.overallScore + aiScore) / 2));
      }
    } catch (e: any) {
      this.scanMessage.set(e?.message || 'Deep AI review unavailable — showing local Prose Review checks.');
    } finally {
      this.isScanning.set(false);
    }
  }

  private replaceOccurrenceInTextNodes(html: string, target: string, replacement: string, occurrenceIndex = 0): { html: string; replaced: boolean } {
    if (!target || typeof DOMParser === 'undefined') return { html, replaced: false };
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const needle = target.trim() || target;
    const needleLower = needle.toLowerCase();
    const needsStart = /^[A-Za-z]/.test(needleLower);
    const needsEnd = /[A-Za-z]$/.test(needleLower);
    const isBoundary = (ch: string | undefined) => !ch || !/[A-Za-z0-9]/.test(ch);

    let seenCount = 0;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (parent?.closest('pre, code, .eloqui-math-block, .eloqui-math-inline, .eloqui-diagram-block')) continue;
      const text = node.textContent || '';
      const lower = text.toLowerCase();
      let from = 0;
      while (from <= lower.length - needleLower.length) {
        const idx = lower.indexOf(needleLower, from);
        if (idx === -1) break;
        const end = idx + needleLower.length;
        if ((!needsStart || isBoundary(text[idx - 1])) && (!needsEnd || isBoundary(text[end]))) {
          if (seenCount === occurrenceIndex) {
            node.textContent = text.slice(0, idx) + replacement + text.slice(end);
            return { html: doc.body.innerHTML, replaced: true };
          }
          seenCount++;
        }
        from = idx + Math.max(1, needleLower.length);
      }
    }

    // Fallback: match exact literal inside text nodes ignoring boundary check
    const walker2 = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    while ((node = walker2.nextNode())) {
      const text = node.textContent || '';
      const idx = text.indexOf(target);
      if (idx !== -1) {
        node.textContent = text.slice(0, idx) + replacement + text.slice(idx + target.length);
        return { html: doc.body.innerHTML, replaced: true };
      }
    }
    return { html, replaced: false };
  }

  acceptSuggestion(s: ProseIssue, occurrenceIndex = 0) {
    if (!s.canAutoApply) {
      this.dismissSuggestion(s);
      return;
    }
    const current = this.editorContent();
    const res = this.replaceOccurrenceInTextNodes(current, s.original, s.suggestion, occurrenceIndex);
    if (res.replaced) {
      this.lastReviewUndoHtml.set(current);
      this.typingAnalytics.suppressSpeedBurst(400);
      this.commitHtmlImmediate(res.html);
      this.applyHtmlToDom(res.html, false);
      const updatedPlain = this.typingAnalytics.extractPlainText(res.html).trim();
      const summary = this.proseAnalyzer.analyze(updatedPlain);
      this.proseSummary.set(summary);
      this.proseScore.set(summary.overallScore);
    }
    this.aiIssuesCache = this.aiIssuesCache.filter(i => i.id !== s.id);
    this.scanResults.update(list => list.filter(i => i.id !== s.id));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
  }

  dismissSuggestion(s: ProseIssue) {
    this.dismissedLiveRuleKeys.add(s.ruleKey);
    this.scanResults.update(list => list.filter(i => i.id !== s.id));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
  }

  ignoreProseRule(s: ProseIssue) {
    this.proseAnalyzer.ignoreRule(s.ruleKey);
    this.scanResults.update(list => list.filter(i => i.ruleKey !== s.ruleKey));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
    this.showNotice('Rule ignored for future checks.');
  }

  unignoreProseRule(ruleKey: string) {
    this.proseAnalyzer.unignoreRule(ruleKey);
    this.dismissedLiveRuleKeys.delete(ruleKey);
    this.runLiveLocalProseScan();
    this.showNotice('Rule restored.');
  }

  clearAllIgnoredRules() {
    this.proseAnalyzer.clearIgnoredRules();
    this.dismissedLiveRuleKeys.clear();
    this.runLiveLocalProseScan();
    this.showNotice('All ignored rules restored.');
  }

  addIssueWordToDictionary(s: ProseIssue) {
    if (!this.proseAnalyzer.isSingleWordIssue(s.original)) return;
    const added = this.proseAnalyzer.addDictionaryWord(s.original);
    this.scanResults.update(list => list.filter(i => i.original.trim().toLowerCase() !== s.original.trim().toLowerCase()));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
    this.showNotice(added ? `Added "${s.original.trim()}" to dictionary.` : 'Already in dictionary.');
  }

  addManualDictionaryWord() {
    const raw = this.dictWordInput().trim();
    if (!raw) return;
    const added = this.proseAnalyzer.addDictionaryWord(raw);
    this.dictWordInput.set('');
    if (added) {
      this.runLiveLocalProseScan();
      this.showNotice(`Added "${raw}" to dictionary.`);
    } else {
      this.showNotice('Word already exists or is invalid.');
    }
  }

  removeDictionaryWord(word: string) {
    this.proseAnalyzer.removeDictionaryWord(word);
    this.runLiveLocalProseScan();
  }

  clearDictionary() {
    this.proseAnalyzer.clearDictionary();
    this.runLiveLocalProseScan();
    this.showNotice('Custom dictionary cleared.');
  }

  undoLastReviewFix() {
    const prev = this.lastReviewUndoHtml();
    if (!prev) return;
    this.lastReviewUndoHtml.set(null);
    this.typingAnalytics.suppressSpeedBurst(400);
    this.commitHtmlImmediate(prev);
    this.applyHtmlToDom(prev, false);
    this.openProseReview('suggestions');
    this.showNotice('Reverted last Prose Review fix.');
  }

  applyAllSuggestions() {
    const applicable = this.scanResults().filter(s => s.canAutoApply);
    if (applicable.length === 0) return;
    let content = this.editorContent();
    this.lastReviewUndoHtml.set(content);
    let appliedCount = 0;
    for (const s of applicable) {
      const res = this.replaceOccurrenceInTextNodes(content, s.original, s.suggestion, 0);
      if (res.replaced) {
        content = res.html;
        appliedCount++;
      }
    }
    this.typingAnalytics.suppressSpeedBurst(400);
    this.commitHtmlImmediate(content);
    this.applyHtmlToDom(content, false);
    this.aiIssuesCache = this.aiIssuesCache.filter(s => !s.canAutoApply);
    this.scanResults.update(list => list.filter(s => !s.canAutoApply));
    const summary = this.proseAnalyzer.analyze(this.typingAnalytics.extractPlainText(content).trim());
    this.proseSummary.set(summary);
    this.proseScore.set(summary.overallScore);
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
    this.showNotice(`Applied ${appliedCount} fix${appliedCount === 1 ? '' : 'es'}.`);
  }

  stageSuggestionAsTrackedChange(s: ProseIssue, occurrenceIndex = 0) {
    if (!s.canAutoApply) return;
    const current = this.editorContent();
    const id = createTrackedChangeId();
    const placeholder = `__ELOQUI_REVIEW_TC_${id}__`;
    const res = this.replaceOccurrenceInTextNodes(current, s.original, placeholder, occurrenceIndex);
    if (!res.replaced) {
      this.showNotice('Could not locate exact phrase in editor to stage diff.');
      return;
    }
    const nextHtml = res.html.replace(placeholder, buildTrackedChangeHtml(id, s.original, s.suggestion));
    this.lastReviewUndoHtml.set(current);
    this.typingAnalytics.suppressSpeedBurst(400);
    this.commitHtmlImmediate(nextHtml);
    this.applyHtmlToDom(nextHtml, false);
    this.aiIssuesCache = this.aiIssuesCache.filter(i => i.id !== s.id);
    this.scanResults.update(list => list.filter(i => i.id !== s.id));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
    this.showNotice('Staged fix as inline Track Change.');
  }

  stageAllSuggestions() {
    const applicable = this.scanResults().filter(s => s.canAutoApply);
    if (applicable.length === 0) return;
    let content = this.editorContent();
    this.lastReviewUndoHtml.set(content);
    let stagedCount = 0;
    for (const s of applicable) {
      const id = createTrackedChangeId();
      const placeholder = `__ELOQUI_REVIEW_TC_${id}__`;
      const res = this.replaceOccurrenceInTextNodes(content, s.original, placeholder, 0);
      if (res.replaced) {
        content = res.html.replace(placeholder, buildTrackedChangeHtml(id, s.original, s.suggestion));
        stagedCount++;
      }
    }
    if (stagedCount === 0) {
      this.showNotice('No auto-applicable suggestions matched the active draft.');
      return;
    }
    this.typingAnalytics.suppressSpeedBurst(400);
    this.commitHtmlImmediate(content);
    this.applyHtmlToDom(content, false);
    this.aiIssuesCache = this.aiIssuesCache.filter(s => !s.canAutoApply);
    this.scanResults.update(list => list.filter(s => !s.canAutoApply));
    this.activeUnderlineIssue.set(null);
    this.scheduleUnderlineRectRefresh();
    this.showNotice(`Staged ${stagedCount} revision${stagedCount === 1 ? '' : 's'} as inline Track Changes.`);
  }

  async runContinuityAudit() {
    if (this.isAuditingContinuity()) return;
    this.isAuditingContinuity.set(true);
    this.continuityError.set(null);
    this.continuityRan.set(true);
    try {
      const scope = this.continuityScope();
      const chapters = scope === 'chapter'
        ? (() => {
            const ch = this.blockService.activeChapter();
            return ch ? [{ id: ch.id, title: ch.title || 'Active Chapter', text: this.editorContent() || ch.content || '' }] : [];
          })()
        : this.blockService.chapters().map(c => ({
            id: c.id,
            title: c.title || 'Untitled Chapter',
            text: c.id === this.blockService.activeChapterId() ? (this.editorContent() || c.content || '') : (c.content || '')
          }));
      const issues = await this.aiService.auditManuscriptContinuity(
        chapters,
        scope === 'chapter' ? (this.blockService.activeChapterTitle() || 'Active Chapter') : (this.blockService.docTitle() || 'Full Manuscript')
      );
      this.continuityIssues.set(issues);
    } catch (err: any) {
      this.continuityError.set(err?.message || 'Continuity audit failed. Check your AI model connection.');
    } finally {
      this.isAuditingContinuity.set(false);
    }
  }

  stageContinuityIssueFix(issue: ContinuityAuditIssue) {
    if (!issue.suggestedFix || !issue.quote) return;
    const activeId = this.blockService.activeChapterId();
    if (issue.chapterId && issue.chapterId !== activeId) {
      this.blockService.selectChapter(issue.chapterId);
      setTimeout(() => {
        this.stageTrackedChange(issue.suggestedFix!, issue.quote);
      }, 120);
      return;
    }
    this.stageTrackedChange(issue.suggestedFix, issue.quote);
    this.continuityIssues.update(list => list.filter(i => i.id !== issue.id));
  }

  openContinuityChapter(issue: ContinuityAuditIssue) {
    if (!issue.chapterId) return;
    if (this.blockService.activeChapterId() !== issue.chapterId) {
      this.blockService.selectChapter(issue.chapterId);
    }
    if (issue.quote) {
      this.showFindBar.set(true);
      this.findQuery.set(issue.quote);
      setTimeout(() => this.refreshFindMatches(), 120);
    }
  }

  // --- Side-by-Side Reference Pane, Beats, Margin Comments, Split Chapter & Sprint ---

  toggleReferencePane(tab?: 'chapters' | 'memory' | 'comments') {
    this.showMobileMoreMenu.set(false);
    this.showEditorFabMenu.set(false);
    if (tab) {
      this.referenceTab.set(tab);
      this.showReferencePane.set(true);
    } else {
      this.showReferencePane.update(v => !v);
    }
    if (this.showReferencePane() && !this.referenceChapterId()) {
      const activeId = this.blockService.activeChapterId();
      const other = this.blockService.chapters().find(c => c.id !== activeId);
      if (other) this.referenceChapterId.set(other.id);
    }
  }

  activeChapterBeatsText(): string {
    const beats = this.blockService.activeChapter()?.beats;
    return Array.isArray(beats) ? beats.join('\n') : '';
  }

  saveActiveChapterSynopsis(val: string) {
    const ch = this.blockService.activeChapter();
    if (ch) this.blockService.updateChapterMeta(ch.id, { synopsis: val });
  }

  saveActiveChapterBeats(raw: string) {
    const ch = this.blockService.activeChapter();
    if (!ch) return;
    const beats = String(raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    this.blockService.updateChapterMeta(ch.id, { beats });
  }

  async expandActiveBeatsToDraft() {
    const ch = this.blockService.activeChapter();
    if (!ch || this.expandingRefBeats()) return;
    const beatsText = this.activeChapterBeatsText().trim();
    if (!beatsText) {
      this.showNotice('Add scene beats first before expanding into a draft.');
      return;
    }
    this.expandingRefBeats.set(true);
    try {
      const plain = this.typingAnalytics.extractPlainText(this.editorContent());
      const md = await this.aiService.expandSceneBeatsToDraft({
        chapterTitle: ch.title,
        beatsText,
        synopsis: ch.synopsis,
        existingProse: plain,
        documentType: this.blockService.documentType()
      });
      const newHtml = this.markdownCodec.markdownToHtml(md);
      const updated = plain.trim().length > 0 ? `${this.editorContent()}${newHtml}` : newHtml;
      this.typingAnalytics.suppressSpeedBurst(1200);
      this.commitHtmlImmediate(updated);
      this.applyHtmlToDom(updated, false);
      if ((ch.status || 'outline') === 'outline') {
        this.blockService.updateChapterMeta(ch.id, { status: 'draft' });
      }
      this.showNotice('Expanded scene beats into chapter draft.');
    } catch (err: any) {
      this.showNotice(err?.message || 'Could not expand scene beats.');
    } finally {
      this.expandingRefBeats.set(false);
    }
  }

  addQuickMemoryCharacter() {
    const name = this.quickCharName().trim();
    if (!name) return;
    this.manuscriptMemory.upsertCharacter({
      name,
      role: this.quickCharRole().trim(),
      traits: ''
    });
    this.quickCharName.set('');
    this.quickCharRole.set('');
    this.showNotice(`Saved "${name}" to Manuscript Memory.`);
  }

  openCommentComposer() {
    this.showSelectionBar.set(false);
    const quote = (this.savedSelectedText || this.selectedText() || '').trim();
    this.commentAnchorQuote.set(quote || 'Chapter revision note');
    this.commentDraft.set('');
    this.showCommentComposer.set(true);
  }

  saveCommentFromComposer() {
    const note = this.commentDraft().trim();
    const ch = this.blockService.activeChapter();
    if (!note || !ch) return;
    const quote = this.commentAnchorQuote().trim();
    const comment = this.blockService.addChapterComment(ch.id, quote, note);

    if (comment && typeof document !== 'undefined' && this.savedRange && this.wysiwymEl?.nativeElement.contains(this.savedRange.commonAncestorContainer)) {
      try {
        const rangeText = this.savedRange.toString().trim();
        if (rangeText.length > 0) {
          const span = document.createElement('span');
          span.className = 'eloqui-comment-ref';
          span.setAttribute('data-comment-id', comment.id);
          span.title = note;
          const contents = this.savedRange.extractContents();
          span.appendChild(contents);
          this.savedRange.insertNode(span);
          this.syncWysiwymImmediate();
        }
      } catch {}
    }

    this.commentDraft.set('');
    this.showCommentComposer.set(false);
    this.showReferencePane.set(true);
    this.referenceTab.set('comments');
    this.showNotice('Added revision note.');
  }

  addStandaloneComment() {
    const note = this.newCommentNote().trim();
    const ch = this.blockService.activeChapter();
    if (!note || !ch) return;
    const quote = this.selectedText().trim() || 'General chapter note';
    this.blockService.addChapterComment(ch.id, quote, note);
    this.newCommentNote.set('');
    this.showNotice('Added revision TODO.');
  }

  toggleResolveMarginComment(commentId: string) {
    const ch = this.blockService.activeChapter();
    if (ch) this.blockService.toggleResolveComment(ch.id, commentId);
  }

  deleteMarginComment(commentId: string) {
    const ch = this.blockService.activeChapter();
    if (!ch) return;
    this.blockService.removeChapterComment(ch.id, commentId);
    const root = this.wysiwymEl?.nativeElement;
    if (root) {
      const spans = root.querySelectorAll(`.eloqui-comment-ref[data-comment-id="${CSS.escape(commentId)}"]`);
      if (spans.length > 0) {
        spans.forEach(sp => {
          const frag = document.createDocumentFragment();
          while (sp.firstChild) frag.appendChild(sp.firstChild);
          sp.replaceWith(frag);
        });
        this.syncWysiwymImmediate();
      }
    }
  }

  splitActiveChapterAtCursor() {
    this.showEditorFabMenu.set(false);
    this.showMobileMoreMenu.set(false);
    const ch = this.blockService.activeChapter();
    const root = this.wysiwymEl?.nativeElement;
    if (!ch || !root) return;

    const children = Array.from(root.children);
    if (children.length < 2) {
      this.showNotice('Write at least two paragraphs and place your cursor where you want to split.');
      return;
    }

    let splitIdx = Math.floor(children.length / 2);
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && sel.rangeCount > 0 && root.contains(sel.anchorNode)) {
      let node: Node | null = sel.anchorNode;
      while (node && node.parentNode !== root) {
        node = node.parentNode;
      }
      if (node && node instanceof Element) {
        const idx = children.indexOf(node);
        if (idx > 0) splitIdx = idx;
        else if (idx === 0) splitIdx = 1;
      }
    }

    const beforeHtml = children.slice(0, splitIdx).map(el => el.outerHTML).join('');
    const afterHtml = children.slice(splitIdx).map(el => el.outerHTML).join('');
    if (!beforeHtml.trim() || !afterHtml.trim()) {
      this.showNotice('Move cursor into a middle paragraph to split chapter cleanly.');
      return;
    }
    this.blockService.splitChapter(ch.id, beforeHtml, afterHtml, `${ch.title || 'Chapter'} (Part 2)`);
    this.showNotice('Split chapter into two chapters.');
  }

  toggleSprintControls() {
    this.showSprintControls.update(v => !v);
  }

  setSprintPreset(minutes: number) {
    this.sprintMinutes.set(minutes);
    if (!this.sprintRunning()) {
      this.sprintSecondsLeft.set(minutes * 60);
    }
  }

  toggleSprintRun() {
    if (this.sprintRunning()) {
      this.sprintRunning.set(false);
      if (this.sprintInterval) {
        clearInterval(this.sprintInterval);
        this.sprintInterval = null;
      }
      return;
    }
    if (this.sprintBaselineWords() === null) {
      this.sprintBaselineWords.set(this.typingAnalytics.wordCount());
    }
    if (this.sprintSecondsLeft() <= 0) {
      this.sprintSecondsLeft.set(this.sprintMinutes() * 60);
    }
    this.sprintRunning.set(true);
    this.sprintInterval = setInterval(() => {
      const next = this.sprintSecondsLeft() - 1;
      if (next <= 0) {
        this.sprintSecondsLeft.set(0);
        this.sprintRunning.set(false);
        clearInterval(this.sprintInterval);
        this.sprintInterval = null;
        this.showNotice(`Sprint complete! +${this.sprintWordsGained()} words drafted.`);
      } else {
        this.sprintSecondsLeft.set(next);
      }
      this.cdr.markForCheck();
    }, 1000);
  }

  resetSprint() {
    this.sprintRunning.set(false);
    if (this.sprintInterval) {
      clearInterval(this.sprintInterval);
      this.sprintInterval = null;
    }
    this.sprintSecondsLeft.set(this.sprintMinutes() * 60);
    this.sprintBaselineWords.set(this.typingAnalytics.wordCount());
  }

  // --- Inline Typing Shortcut Expander ---

  private tryExpandShortcutInWysiwym(triggerKey: string): boolean {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) return false;
    const textNode = node as Text;
    const offset = range.startOffset;
    const before = textNode.textContent?.slice(0, offset) || '';
    const match = this.shortcutsService.matchTriggerBeforeCursor(before);
    if (!match) return false;

    const chapterTitle = this.blockService.activeChapter()?.title;
    const expanded = this.shortcutsService.expandTemplate(match.expansion, chapterTitle);
    const trailing = triggerKey === ' ' ? ' ' : triggerKey === 'Tab' ? '  ' : '';
    const insertText = expanded.text + trailing;
    const startIdx = offset - match.trigger.length;

    const fullText = textNode.textContent || '';
    textNode.textContent = fullText.slice(0, startIdx) + insertText + fullText.slice(offset);

    const nextCaret = startIdx + Math.min(expanded.cursorOffset, expanded.text.length);
    const newRange = document.createRange();
    newRange.setStart(textNode, Math.min(nextCaret, textNode.textContent.length));
    newRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(newRange);

    const root = this.wysiwymEl?.nativeElement;
    if (root) {
      this.typingAnalytics.suppressSpeedBurst(600);
      this.commitHtmlImmediate(root.innerHTML);
    }
    this.shortcutsService.recordShortcutUsage(match.id);
    this.showNotice(`Expanded ${match.trigger}`);
    return true;
  }

  private tryExpandShortcutInSource(ta: HTMLTextAreaElement, triggerKey: string): boolean {
    if (ta.selectionStart !== ta.selectionEnd) return false;
    const caret = ta.selectionStart;
    const val = ta.value;
    const before = val.slice(0, caret);
    const match = this.shortcutsService.matchTriggerBeforeCursor(before);
    if (!match) return false;

    const chapterTitle = this.blockService.activeChapter()?.title;
    const expanded = this.shortcutsService.expandTemplate(match.expansion, chapterTitle);
    const trailing = triggerKey === ' ' ? ' ' : triggerKey === 'Tab' ? '  ' : '\n';
    const startIdx = caret - match.trigger.length;
    const next = val.slice(0, startIdx) + expanded.text + trailing + val.slice(caret);
    ta.value = next;
    const nextCaret = startIdx + expanded.cursorOffset;
    ta.selectionStart = ta.selectionEnd = nextCaret;
    this.typingAnalytics.suppressSpeedBurst(600);
    this.onSourceInput(next);
    this.shortcutsService.recordShortcutUsage(match.id);
    this.showNotice(`Expanded ${match.trigger}`);
    return true;
  }

  openCreatePromptModal() {
    this.closeAiBubble();
    this.requestShortcuts.emit('prompts');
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

  handoffBubbleToStudio() {
    this.showAiBubble.set(false);
    this.openParaphraseModal();
  }

  stageTrackedChange(proposedText: string, originalFallback?: string) {
    const nextProposal = String(proposedText || '').trim();
    if (!nextProposal) return;

    this.isTyping = true;
    this.typingAnalytics.suppressSpeedBurst(600);
    this.showSelectionBar.set(false);
    this.activeTrackedPopover.set(null);

    const id = createTrackedChangeId();
    const doc = typeof document !== 'undefined' ? document : null;
    let staged = false;

    if (doc && this.savedRange && this.wysiwymEl?.nativeElement.contains(this.savedRange.commonAncestorContainer)) {
      const rangeText = this.savedRange.toString() || originalFallback || this.savedSelectedText;
      if (rangeText.trim().length > 0) {
        const unitEl = buildTrackedChangeElement(doc, id, rangeText, nextProposal);
        this.savedRange.deleteContents();
        this.savedRange.insertNode(unitEl);
        this.savedRange.setStartAfter(unitEl);
        this.savedRange.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(this.savedRange);
        this.syncWysiwymImmediate();
        staged = true;
      }
    }

    const searchTarget = originalFallback || this.savedSelectedText || this.selectedText();
    if (!staged && searchTarget.trim().length > 0) {
      const placeholder = `__ELOQUI_TC_${id}__`;
      const res = replaceTextNodesInHtml(
        this.editorContent(),
        searchTarget,
        placeholder,
        { caseSensitive: true, wholeWord: false },
        true
      );
      if (res.count > 0) {
        const html = res.html.replace(placeholder, buildTrackedChangeHtml(id, searchTarget, nextProposal));
        this.commitHtmlImmediate(html);
        this.applyHtmlToDom(html, false);
        staged = true;
      }
    }

    if (!staged) {
      this.applyParaphraseReplacement(nextProposal);
      return;
    }

    this.savedSelectedText = nextProposal;
    this.selectedText.set(nextProposal);
    this.showNotice('Staged revision — click inline highlight to Accept or Reject');
    this.scheduleUnderlineRectRefresh();
    this.cdr.markForCheck();
  }

  closeTrackedPopover() {
    this.activeTrackedPopover.set(null);
  }

  acceptTrackedChange(id: string) {
    const nextHtml = resolveSingleTrackedChangeInHtml(this.editorContent(), id, 'accept');
    this.activeTrackedPopover.set(null);
    this.commitHtmlImmediate(nextHtml);
    this.applyHtmlToDom(nextHtml, false);
    this.scheduleUnderlineRectRefresh();
    this.showNotice('Accepted revision');
  }

  rejectTrackedChange(id: string) {
    const nextHtml = resolveSingleTrackedChangeInHtml(this.editorContent(), id, 'reject');
    this.activeTrackedPopover.set(null);
    this.commitHtmlImmediate(nextHtml);
    this.applyHtmlToDom(nextHtml, false);
    this.scheduleUnderlineRectRefresh();
    this.showNotice('Rejected revision');
  }

  acceptAllTrackedChanges() {
    const count = this.pendingRevisions().length;
    if (count === 0) return;
    const nextHtml = stripTrackedChangeMarkup(this.editorContent(), 'accept');
    this.activeTrackedPopover.set(null);
    this.commitHtmlImmediate(nextHtml);
    this.applyHtmlToDom(nextHtml, false);
    this.scheduleUnderlineRectRefresh();
    this.showNotice(`Accepted ${count} revision${count === 1 ? '' : 's'}`);
  }

  rejectAllTrackedChanges() {
    const count = this.pendingRevisions().length;
    if (count === 0) return;
    const nextHtml = stripTrackedChangeMarkup(this.editorContent(), 'reject');
    this.activeTrackedPopover.set(null);
    this.commitHtmlImmediate(nextHtml);
    this.applyHtmlToDom(nextHtml, false);
    this.scheduleUnderlineRectRefresh();
    this.showNotice(`Rejected ${count} revision${count === 1 ? '' : 's'}`);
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

    if (!replaced && this.savedSelectedText) {
      const res = replaceTextNodesInHtml(
        this.editorContent(),
        this.savedSelectedText,
        newText,
        { caseSensitive: true, wholeWord: false },
        true
      );
      if (res.count > 0) {
        this.commitHtmlImmediate(res.html);
        this.applyHtmlToDom(res.html, false);
        replaced = true;
      }
    }

    this.savedSelectedText = newText;
    this.selectedText.set(newText);
    this.scheduleUnderlineRectRefresh();
    this.cdr.markForCheck();
  }
}
