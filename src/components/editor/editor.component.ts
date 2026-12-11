import { Component, ChangeDetectionStrategy, inject, signal, computed, ViewChild, ElementRef, effect, Output, EventEmitter, ChangeDetectorRef, AfterViewInit, OnDestroy } from '@angular/core';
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
    '(document:selectionchange)': 'onDocumentSelectionChange()'
  },
  templateUrl: './editor.component.html',
  styleUrl: './editor.component.scss'
})
export class EditorComponent implements AfterViewInit, OnDestroy {
  blockService = inject(BlockService);
  aiService = inject(AiService);
  authService = inject(AuthService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  modelService = inject(ModelService);
  private vaultContext = inject(VaultContextService);
  sanitizer = inject(DomSanitizer);
  cdr = inject(ChangeDetectorRef);

  extremeDraftText = signal<string>('');
  extremeActionNotice = signal<string | null>(null);
  private lastExtremeSyncedKey: string | null = null;

  @ViewChild('editor') editorRef!: ElementRef<HTMLDivElement>;
  @Output() focusModeChange = new EventEmitter<boolean>();
  @Output() requestExport = new EventEmitter<void>();
  @Output() requestFontPicker = new EventEmitter<void>();
  
  editorContent = signal<string>('');
  safeContent = computed(() => this.sanitizer.bypassSecurityTrustHtml(this.editorContent()));
  isFocusMode = signal(false);
  private isTyping = false;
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
  showFloatingPill = signal<boolean>(false);
  floatingPillTop = signal<number>(0);
  floatingPillLeft = signal<number>(0);
  showParaphraseModal = signal<boolean>(false);
  showAiBubble = signal<boolean>(false);
  aiBubbleTop = signal<number>(100);
  aiBubbleLeft = signal<number>(100);
  savedRange: Range | null = null;
  savedSelectedText: string = '';

  // HugeRTE Mobile Formatting Toolbar State
  showMobileFormatBar = signal<boolean>(false);
  mobileFormatCategory = signal<'styles' | 'inline' | 'lists' | 'ai'>('styles');

  toggleMobileFormatBar() {
    this.showMobileFormatBar.update((v) => !v);
  }

  setMobileFormatCategory(category: 'styles' | 'inline' | 'lists' | 'ai') {
    this.mobileFormatCategory.set(category);
  }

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
      }
    });

    // Sync ACTIVE CHAPTER content from service to editor with composite (docId::chapterId) isolation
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
        }
        this.lastRenderedKey = compositeKey;
        this.lastRenderedEpoch = epoch;
        this.isTyping = false;
        this.editorContent.set(content);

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

        if (this.editorRef?.nativeElement) {
          this.editorRef.nativeElement.innerHTML = content;
          if (chapterChanged) {
            this.editorRef.nativeElement.scrollTop = 0;
            this.savedRange = null;
          }
          this.ensureParagraphSeparator();
        }
        this.cdr.markForCheck();
      }
    });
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

  private resetTransientEditorUi() {
    this.selectedText.set('');
    this.savedSelectedText = '';
    this.savedRange = null;
    this.showFloatingPill.set(false);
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

  ngAfterViewInit() {
    this.ensureParagraphSeparator();
  }

  ngOnDestroy() {
    this.flushPendingDebounceToOrigin();
  }

  private ensureParagraphSeparator() {
    try {
      if (typeof document !== 'undefined' && document.queryCommandSupported?.('defaultParagraphSeparator')) {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      }
    } catch {}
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

  focusEditor() {
    if (this.editorRef?.nativeElement) {
      this.editorRef.nativeElement.focus();
      this.ensureParagraphSeparator();
    }
  }

  onEditorFocus() {
    this.ensureParagraphSeparator();
  }

  onEditorKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          this.redo();
        } else {
          this.undo();
        }
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }
    }
  }

  undo(): boolean {
    const editor = this.editorRef?.nativeElement;
    const historyKey = this.getActiveHistoryKey();
    if (!editor || !historyKey) {
      return document.execCommand('undo');
    }

    this.cancelPendingDebounce();

    const currentHtml = editor.innerHTML;
    const state = this.getOrCreateHistory(historyKey, currentHtml);
    if (currentHtml !== state.lastSnapshot) {
      state.past.push(state.lastSnapshot);
      if (state.past.length > this.MAX_UNDO_STEPS) state.past.shift();
      state.lastSnapshot = currentHtml;
    }

    if (state.past.length > 0) {
      const previousHtml = state.past.pop()!;
      state.future.push(state.lastSnapshot);
      state.lastSnapshot = previousHtml;
      this.isTyping = true;
      editor.innerHTML = previousHtml;
      this.editorContent.set(previousHtml);
      this.blockService.updateActiveChapterContent(previousHtml);
      this.restoreCaretToEnd(editor);
      this.cdr.markForCheck();
      return true;
    }

    editor.focus();
    const nativeResult = document.execCommand('undo');
    if (nativeResult) {
      const updated = editor.innerHTML;
      state.lastSnapshot = updated;
      this.blockService.updateActiveChapterContent(updated);
    }
    return nativeResult;
  }

  redo(): boolean {
    const editor = this.editorRef?.nativeElement;
    const historyKey = this.getActiveHistoryKey();
    if (!editor || !historyKey) {
      return document.execCommand('redo');
    }

    this.cancelPendingDebounce();

    const state = this.getOrCreateHistory(historyKey, editor.innerHTML);
    if (state.future.length > 0) {
      const nextHtml = state.future.pop()!;
      state.past.push(state.lastSnapshot);
      if (state.past.length > this.MAX_UNDO_STEPS) state.past.shift();
      state.lastSnapshot = nextHtml;
      this.isTyping = true;
      editor.innerHTML = nextHtml;
      this.editorContent.set(nextHtml);
      this.blockService.updateActiveChapterContent(nextHtml);
      this.restoreCaretToEnd(editor);
      this.cdr.markForCheck();
      return true;
    }

    editor.focus();
    const nativeResult = document.execCommand('redo');
    if (nativeResult) {
      const updated = editor.innerHTML;
      state.lastSnapshot = updated;
      this.blockService.updateActiveChapterContent(updated);
    }
    return nativeResult;
  }

  private restoreCaretToEnd(editor: HTMLElement) {
    try {
      editor.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      this.savedRange = range.cloneRange();
    } catch {}
  }

  onInput(e: Event) {
    this.isTyping = true;
    const html = (e.target as HTMLElement).innerHTML;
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

  onBlur() {
    this.isTyping = false;
    this.cancelPendingDebounce();
    const docId = this.blockService.currentDocId();
    const chapterId = this.blockService.activeChapterId();
    if (this.editorRef?.nativeElement && docId && chapterId) {
      const html = this.editorRef.nativeElement.innerHTML;
      this.pushHistorySnapshot(`${docId}::${chapterId}`, html);
      this.blockService.updateChapterContent(docId, chapterId, html);
    }
  }

  onPaste(e: ClipboardEvent) {
    e.preventDefault();
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const pastedHtml = clipboardData.getData('text/html');
    const pastedText = clipboardData.getData('text/plain');

    let cleanHtml = '';
    if (pastedHtml && pastedHtml.length < 500000) {
      cleanHtml = this.sanitizePastedHtml(pastedHtml);
    }
    if (!cleanHtml && pastedText) {
      cleanHtml = this.formatPlainTextAsHtml(pastedText);
    }
    if (!cleanHtml) return;

    this.isTyping = true;
    const editor = this.editorRef?.nativeElement;
    if (editor) {
      editor.focus();
    }

    let inserted = false;
    try {
      if (document.queryCommandSupported?.('insertHTML')) {
        inserted = document.execCommand('insertHTML', false, cleanHtml);
      }
    } catch {
      inserted = false;
    }

    if (!inserted) {
      try {
        const selection = window.getSelection();
        if (selection && editor) {
          if (selection.rangeCount === 0 || !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
            const fallbackRange = document.createRange();
            fallbackRange.selectNodeContents(editor);
            fallbackRange.collapse(false);
            selection.removeAllRanges();
            selection.addRange(fallbackRange);
          }
          const range = selection.getRangeAt(0);
          range.deleteContents();
          const temp = document.createElement('div');
          temp.innerHTML = cleanHtml;
          const frag = document.createDocumentFragment();
          let node: ChildNode | null;
          let lastInserted: ChildNode | null = null;
          while ((node = temp.firstChild)) {
            lastInserted = frag.appendChild(node);
          }
          range.insertNode(frag);
          if (lastInserted) {
            const afterRange = document.createRange();
            afterRange.setStartAfter(lastInserted);
            afterRange.collapse(true);
            selection.removeAllRanges();
            selection.addRange(afterRange);
            this.savedRange = afterRange.cloneRange();
          }
          inserted = true;
        }
      } catch {
        inserted = false;
      }
    }

    if (!inserted && pastedText) {
      try {
        document.execCommand('insertText', false, pastedText);
      } catch {}
    }

    if (editor) {
      const updated = editor.innerHTML;
      const historyKey = this.getActiveHistoryKey();
      if (historyKey) {
        this.pushHistorySnapshot(historyKey, updated);
      }
      this.blockService.updateActiveChapterContent(updated);
    }
  }

  private sanitizePastedHtml(rawHtml: string): string {
    try {
      const withoutFragments = rawHtml
        .replace(/<!--StartFragment-->/gi, '')
        .replace(/<!--EndFragment-->/gi, '');
      const parser = new DOMParser();
      const doc = parser.parseFromString(withoutFragments, 'text/html');
      const forbiddenTags = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'svg', 'canvas', 'form', 'input'];
      forbiddenTags.forEach(tag => {
        const elements = doc.querySelectorAll(tag);
        elements.forEach(el => el.remove());
      });

      const allElements = doc.body.querySelectorAll('*');
      allElements.forEach(el => {
        const attrsToRemove: string[] = [];
        for (let i = 0; i < el.attributes.length; i++) {
          const attrName = el.attributes[i].name.toLowerCase();
          if (attrName.startsWith('on') || 
              attrName.startsWith('data-') || 
              attrName.startsWith('mso-') || 
              attrName.startsWith('v:') || 
              attrName.startsWith('o:') || 
              attrName === 'style' || 
              attrName === 'class' || 
              attrName === 'id') {
            attrsToRemove.push(el.attributes[i].name);
          }
        }
        attrsToRemove.forEach(a => el.removeAttribute(a));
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

    return paragraphs.map(p => {
      const trimmed = p.trim();
      if (!trimmed) return '';
      const escaped = trimmed
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const withBreaks = escaped.replace(/\n/g, '<br>');
      return `<p>${withBreaks}</p>`;
    }).filter(p => p.length > 0).join('');
  }
  
  toggleFocusMode() {
    this.isFocusMode.update(v => !v);
    this.focusModeChange.emit(this.isFocusMode());
  }

  exec(command: string, value: string = '') {
    const editor = this.editorRef?.nativeElement;
    if (editor) {
      editor.focus();
      this.ensureParagraphSeparator();
      try {
        const sel = window.getSelection();
        if (
          sel &&
          this.savedRange &&
          (sel.rangeCount === 0 || !editor.contains(sel.getRangeAt(0).commonAncestorContainer)) &&
          editor.contains(this.savedRange.commonAncestorContainer)
        ) {
          sel.removeAllRanges();
          sel.addRange(this.savedRange);
        }
      } catch {}
    }

    let normalizedValue = value;
    if (command === 'formatBlock' && value) {
      const cleanTag = value.replace(/[<>]/g, '').toLowerCase();
      normalizedValue = `<${cleanTag}>`;
    }

    document.execCommand(command, false, normalizedValue);

    if (editor) {
      const html = editor.innerHTML;
      const historyKey = this.getActiveHistoryKey();
      if (historyKey) {
        this.pushHistorySnapshot(historyKey, html);
      }
      this.blockService.updateActiveChapterContent(html);
      editor.focus();
    }
  }

  nextChapter() {
    this.isTyping = false;
    this.blockService.selectNextChapter();
  }
  
  prevChapter() {
    this.isTyping = false;
    this.blockService.selectPrevChapter();
  }

  // --- Linguix Style Grammar Review ---
  onLinguixModelChange(newModelId: string) {
    this.modelService.setTaskRole('grammarModelId', newModelId);
    const plainText = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').trim();
    if (plainText.length >= 5) {
      this.runLinguixScan();
    }
  }

  async runLinguixScan() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startChapterId = this.blockService.activeChapterId();
    const rawContent = this.blockService.activeChapterContent();
    const plainText = rawContent.replace(/<[^>]*>/g, ' ').trim();
    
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

      // Calculate Linguix score
      const wordCount = plainText.split(/\s+/).length;
      const issues = suggestions.length;
      const computedScore = Math.max(70, Math.min(100, Math.round(100 - (issues * 100 / Math.max(wordCount, 15)))));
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
    // Replace first occurrence of original with suggestion safely
    if (current.includes(s.original)) {
      const updated = current.replace(s.original, s.suggestion);
      const historyKey = this.getActiveHistoryKey();
      if (historyKey) this.pushHistorySnapshot(historyKey, updated);
      this.blockService.updateActiveChapterContent(updated);
      if (this.editorRef?.nativeElement) {
        this.editorRef.nativeElement.innerHTML = updated;
      }
    }
    // Remove from results list
    this.scanResults.update(list => list.filter(item => item !== s));
  }

  dismissSuggestion(s: Suggestion) {
    this.scanResults.update(list => list.filter(item => item !== s));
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
    this.blockService.updateActiveChapterContent(content);
    if (this.editorRef?.nativeElement) {
      this.editorRef.nativeElement.innerHTML = content;
    }
    this.scanResults.set([]);
    this.linguixScore.set(100);
  }

  // --- Keyboard Shortcuts ---
  onWindowKeyDown(e: KeyboardEvent) {
    // Ctrl+Shift+P or Cmd+Shift+P to trigger Paraphrasing
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      this.openParaphraseModal();
    }
  }

  // --- Real-time Selection Detection ---
  onDocumentSelectionChange() {
    if (this.showParaphraseModal()) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !this.editorRef?.nativeElement) {
      this.showFloatingPill.set(false);
      this.selectedText.set('');
      return;
    }

    const text = sel.toString().trim();
    if (text.length === 0) {
      this.showFloatingPill.set(false);
      this.selectedText.set('');
      return;
    }

    if (sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    // Verify selection belongs inside this editor element
    if (!this.editorRef.nativeElement.contains(range.commonAncestorContainer)) {
      this.showFloatingPill.set(false);
      return;
    }

    this.savedRange = range.cloneRange();
    this.savedSelectedText = text;
    this.selectedText.set(text);

    // Accurately extract surrounding context (up to 800 chars before and 800 chars after)
    let before = '';
    let after = '';

    try {
      const preRange = document.createRange();
      preRange.selectNodeContents(this.editorRef.nativeElement);
      preRange.setEnd(range.startContainer, range.startOffset);
      const fullPreText = preRange.toString();
      before = fullPreText.slice(-800);

      const postRange = document.createRange();
      postRange.selectNodeContents(this.editorRef.nativeElement);
      postRange.setStart(range.endContainer, range.endOffset);
      const fullPostText = postRange.toString();
      after = fullPostText.slice(0, 800);
    } catch {
      const fullContent = this.editorRef.nativeElement.innerText || '';
      const idx = fullContent.indexOf(text);
      if (idx !== -1) {
        before = fullContent.substring(Math.max(0, idx - 500), idx);
        after = fullContent.substring(idx + text.length, Math.min(fullContent.length, idx + text.length + 500));
      }
    }

    this.contextBefore.set(before);
    this.contextAfter.set(after);

    if (before || after) {
      this.surroundingContext.set(`${before} >>> [TARGET: "${text}"] <<< ${after}`);
    } else {
      this.surroundingContext.set(text);
    }

    // Position floating pill above selection
    const rect = range.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      const top = Math.max(10, rect.top - 44);
      const winWidth = typeof window !== 'undefined' ? window.innerWidth : 800;
      const left = Math.min(Math.max(80, rect.left + rect.width / 2), Math.max(80, winWidth - 80));
      this.floatingPillTop.set(top);
      this.floatingPillLeft.set(left);
      this.showFloatingPill.set(true);
    } else {
      this.showFloatingPill.set(false);
    }
  }

  openParaphraseModal(fallbackText?: string) {
    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
      const raw = this.editorRef?.nativeElement?.innerText || '';
      const idx = raw.indexOf(fallbackText);
      if (idx !== -1) {
        const before = raw.substring(Math.max(0, idx - 600), idx);
        const after = raw.substring(idx + fallbackText.length, Math.min(raw.length, idx + fallbackText.length + 600));
        this.contextBefore.set(before);
        this.contextAfter.set(after);
        this.surroundingContext.set(`${before} >>> [TARGET: "${fallbackText}"] <<< ${after}`);
      }
    } else if (!this.selectedText()) {
      // If nothing highlighted, pick the current line/paragraph from editor
      const raw = this.editorRef?.nativeElement?.innerText?.trim() || '';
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
    this.showFloatingPill.set(false);
    this.showParaphraseModal.set(true);
  }

  closeParaphraseModal() {
    this.showParaphraseModal.set(false);
  }

  openAiBubble(fallbackText?: string) {
    if (fallbackText && !this.selectedText()) {
      this.selectedText.set(fallbackText);
      this.savedSelectedText = fallbackText;
    } else if (!this.selectedText()) {
      const raw = this.editorRef?.nativeElement?.innerText?.trim() || '';
      if (raw) {
        const paragraphs = raw.split(/\n{2,}/);
        const candidate = paragraphs[0]?.trim() || raw;
        this.selectedText.set(candidate);
        this.savedSelectedText = candidate;
      }
    }
    
    if (this.floatingPillTop() > 0) {
      this.aiBubbleTop.set(Math.max(20, this.floatingPillTop() - 30));
      this.aiBubbleLeft.set(Math.max(20, this.floatingPillLeft() - 100));
    } else {
      this.aiBubbleTop.set(120);
      const winWidth = typeof window !== 'undefined' ? window.innerWidth : 800;
      this.aiBubbleLeft.set(winWidth > 600 ? Math.floor(winWidth / 2) - 180 : 16);
    }
    this.showFloatingPill.set(false);
    this.showAiBubble.set(true);
  }

  closeAiBubble() {
    this.showAiBubble.set(false);
  }

  applyAiText(newText: string) {
    this.applyParaphraseReplacement(newText);
  }

  insertBelowAiText(newText: string) {
    this.isTyping = true;
    const formatted = `<p>${newText.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
    const current = this.blockService.activeChapterContent();
    const updated = current + formatted;
    const historyKey = this.getActiveHistoryKey();
    if (historyKey) this.pushHistorySnapshot(historyKey, updated);
    this.blockService.updateActiveChapterContent(updated);
    if (this.editorRef?.nativeElement) {
      this.editorRef.nativeElement.innerHTML = updated;
    }
    this.cdr.markForCheck();
  }

  applyParaphraseReplacement(newText: string) {
    this.isTyping = true;
    let replaced = false;
    const historyKey = this.getActiveHistoryKey();

    if (this.savedRange && this.editorRef?.nativeElement) {
      try {
        this.editorRef.nativeElement.focus();
        const sel = window.getSelection();
        if (sel && this.editorRef.nativeElement.contains(this.savedRange.commonAncestorContainer)) {
          sel.removeAllRanges();
          sel.addRange(this.savedRange);
          replaced = document.execCommand('insertText', false, newText);
          if (sel.rangeCount > 0) {
            this.savedRange = sel.getRangeAt(0).cloneRange();
          }
        }
      } catch (err) {
        console.warn('execCommand failed, falling back to direct replacement', err);
      }
    }

    if (!replaced) {
      const current = this.blockService.activeChapterContent();
      if (this.savedSelectedText && current.includes(this.savedSelectedText)) {
        const updated = current.replace(this.savedSelectedText, newText);
        if (historyKey) this.pushHistorySnapshot(historyKey, updated);
        this.blockService.updateActiveChapterContent(updated);
        if (this.editorRef?.nativeElement) {
          this.editorRef.nativeElement.innerHTML = updated;
        }
      }
    } else if (this.editorRef?.nativeElement) {
      const updated = this.editorRef.nativeElement.innerHTML;
      if (historyKey) this.pushHistorySnapshot(historyKey, updated);
      this.blockService.updateActiveChapterContent(updated);
    }

    this.savedSelectedText = newText;
    this.selectedText.set(newText);
    this.cdr.markForCheck();
  }

  applyParaphraseInsertBelow(newText: string) {
    if (this.editorRef?.nativeElement) {
      const current = this.blockService.activeChapterContent();
      const insertHtml = `<p class="eloqui-inserted-suggestion">${newText}</p>`;

      let updated = '';
      if (this.savedSelectedText && current.includes(this.savedSelectedText)) {
        updated = current.replace(this.savedSelectedText, `${this.savedSelectedText}${insertHtml}`);
      } else {
        updated = current + insertHtml;
      }

      const historyKey = this.getActiveHistoryKey();
      if (historyKey) this.pushHistorySnapshot(historyKey, updated);
      this.blockService.updateActiveChapterContent(updated);
      this.editorRef.nativeElement.innerHTML = updated;
      this.cdr.markForCheck();
    }
  }
}
