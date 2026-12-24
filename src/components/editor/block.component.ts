import { Component, ChangeDetectionStrategy, Input, Output, EventEmitter, ElementRef, ViewChild, AfterViewInit, OnChanges, SimpleChanges, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Block } from '../../services/storage.service';
import { AiService, Suggestion, AiMode } from '../../services/ai.service';

@Component({
  selector: 'app-block',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './block.component.html',
  styles: [`
    :host { display: block; }
    .blk-row {
      position: relative;
      display: flex;
      flex-direction: column;
      padding: 4px 0;
    }
    @media (min-width: 768px) {
      .blk-row {
        padding-left: 32px;
        margin-left: -32px;
      }
    }
    .blk-handle {
      display: none;
      position: absolute;
      left: 0;
      top: 6px;
      z-index: 10;
      width: 24px;
      height: 24px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0;
      transition: opacity 140ms ease, background-color 140ms ease, color 140ms ease;
    }
    @media (min-width: 768px) {
      .blk-handle { display: inline-flex; }
    }
    .blk-row:hover .blk-handle,
    .blk-row:focus-within .blk-handle,
    .blk-handle--open {
      opacity: 1;
    }
    .blk-handle:hover {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .blk-menu {
      position: absolute;
      left: 0;
      top: 32px;
      z-index: 30;
      width: 256px;
      max-height: 360px;
      overflow-y: auto;
      background-color: var(--ds-bg-surface);
      border: none;
      border-radius: var(--ds-radius-lg);
      box-shadow: var(--ds-shadow-modal);
      display: flex;
      flex-direction: column;
    }
    .blk-menu-head {
      padding: 7px 12px;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      background-color: var(--ds-bg-elevated);
      border-bottom: none;
      position: sticky;
      top: 0;
    }
    .blk-menu-item {
      padding: 8px 12px;
      border: none;
      background: transparent;
      color: var(--ds-text-primary);
      text-align: left;
      font-size: 0.8125rem;
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
    }
    .blk-menu-item:hover {
      background-color: var(--ds-bg-subtle);
    }
    .blk-menu-badge {
      width: 22px;
      height: 22px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-muted);
      font-size: 0.6875rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .blk-editable {
      outline: none;
      min-width: 200px;
      width: 100%;
    }
    .blk-editable::selection,
    .blk-editable *::selection {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .blk-h1 {
      font-family: var(--eloqui-font-display);
      font-size: 2rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      margin: 24px 0 12px;
      line-height: 1.2;
    }
    .blk-h2 {
      font-family: var(--eloqui-font-display);
      font-size: 1.45rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      margin: 20px 0 10px;
      line-height: 1.3;
    }
    .blk-p {
      font-size: 1.0625rem;
      color: var(--ds-text-primary);
      line-height: 1.75;
      margin-bottom: 8px;
    }
    .blk-bullet {
      display: list-item;
      list-style-type: disc;
      margin-left: 22px;
      font-size: 1.0625rem;
      color: var(--ds-text-primary);
      line-height: 1.7;
      margin-bottom: 4px;
    }
    .blk-code {
      font-family: var(--eloqui-font-mono);
      font-size: 0.875rem;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      padding: 14px;
      border-radius: var(--ds-radius-md);
      border: none;
      margin: 14px 0;
      overflow-x: auto;
    }
    .blk-quote {
      font-size: 1.0625rem;
      font-style: italic;
      color: var(--ds-text-secondary);
      background-color: var(--ds-bg-subtle);
      border: none;
      border-radius: var(--ds-radius-md);
      padding: 12px 16px;
      margin: 18px 0;
    }
    .blk-divider-row {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 24px 0;
      user-select: none;
    }
    .blk-divider-line {
      position: absolute;
      inset-inline: 0;
      height: 1px;
      background-color: var(--ds-bg-subtle);
    }
    .blk-divider-label {
      position: relative;
      background-color: var(--ds-bg-surface);
      padding: 0 14px;
      font-size: 0.71875rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
    }
    .empty-block:empty:before {
      content: attr(placeholder);
      color: var(--ds-text-muted);
      pointer-events: none;
    }
    .blk-review-bar {
      position: absolute;
      top: -28px;
      right: 0;
      z-index: 20;
      background-color: var(--mat-sys-inverse-surface);
      color: var(--mat-sys-inverse-on-surface);
      font-size: 0.6875rem;
      padding: 4px 10px;
      border-radius: var(--ds-radius-md);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .blk-popover {
      position: absolute;
      z-index: 50;
      width: 320px;
      max-width: calc(100vw - 24px);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      border-radius: var(--ds-radius-lg);
      box-shadow: var(--ds-shadow-modal);
      border: none;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
  `]
})
export class BlockComponent implements AfterViewInit, OnChanges {
  aiService = inject(AiService);
  sanitizer = inject(DomSanitizer);

  @Input({ required: true }) block!: Block;
  @Input() isFocused = false;

  @Output() update = new EventEmitter<string>();
  @Output() addNext = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();
  @Output() focusNext = new EventEmitter<void>();
  @Output() focusPrev = new EventEmitter<void>();
  @Output() typeChange = new EventEmitter<Block['type']>();
  @Output() aiRequest = new EventEmitter<AiMode>();
  @Output() blockFocus = new EventEmitter<void>();
  @Output() notify = new EventEmitter<{ type: 'success' | 'error' | 'info'; message: string }>();

  @ViewChild('editable') editableRef!: ElementRef<HTMLDivElement>;

  showMenu = signal(false);
  isHovered = false;

  isReviewing = signal(false);
  isReviewMode = signal(false);
  suggestions = signal<Suggestion[]>([]);
  reviewHtmlSafe: SafeHtml = '';
  activeSuggestion = signal<Suggestion | null>(null);
  popoverPosition = { x: 0, y: 0 };

  private internalContent = '';

  ngAfterViewInit() {
    if (this.editableRef && this.block.type !== 'divider') {
      this.editableRef.nativeElement.innerText = this.block.content;
    }
    if (this.isFocused) {
      this.focusEnd();
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['block']) {
      this.internalContent = this.block.content;
      if (this.isReviewMode()) {
        this.generateReviewHtml();
      } else if (this.editableRef && document.activeElement !== this.editableRef.nativeElement && this.block.type !== 'divider') {
        this.editableRef.nativeElement.innerText = this.block.content;
      }
    }
  }

  getClass() {
    switch (this.block.type) {
      case 'h1': return 'blk-editable blk-h1';
      case 'h2': return 'blk-editable blk-h2';
      case 'bullet': return 'blk-editable blk-bullet';
      case 'code': return 'blk-editable blk-code';
      case 'quote': return 'blk-editable blk-quote';
      case 'divider': return '';
      default: return 'blk-editable blk-p';
    }
  }

  getPlaceholder() {
    switch (this.block.type) {
      case 'h1': return 'Heading 1';
      case 'h2': return 'Heading 2';
      case 'code': return 'Type code...';
      case 'quote': return 'Empty quote...';
      default: return "Type '/' for commands";
    }
  }

  onInput(e: Event) {
    const target = e.target as HTMLElement;
    const text = target.innerText;
    this.internalContent = text;
    this.update.emit(text);

    if (text === '/') {
      this.showMenu.set(true);
    } else if (this.showMenu() && !text.startsWith('/')) {
      this.showMenu.set(false);
    }
  }

  onKeyDown(e: KeyboardEvent) {
    if (this.isReviewMode()) {
      if (e.key === 'Escape') this.exitReviewMode();
      return;
    }

    if (e.key === 'Enter') {
      if (!e.shiftKey) {
        e.preventDefault();
        if (this.showMenu()) this.showMenu.set(false);
        this.addNext.emit();
      }
    } else if (e.key === 'Backspace') {
      if (this.block.type === 'divider') {
        e.preventDefault();
        this.remove.emit();
        return;
      }

      const selection = window.getSelection();
      const isAtStart = selection?.anchorOffset === 0 && selection?.focusOffset === 0;
      const isEmpty = this.editableRef.nativeElement.innerText.length === 0;

      if (isEmpty || isAtStart) {
        if (this.block.type !== 'paragraph' && isAtStart) {
          e.preventDefault();
          this.changeType('paragraph');
          return;
        }
        e.preventDefault();
        this.remove.emit();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.focusPrev.emit();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.focusNext.emit();
    } else if (e.key === 'Escape') {
      this.showMenu.set(false);
    }
  }

  onFocus() {
    this.blockFocus.emit();
  }

  preventBlur(e: MouseEvent) {
    e.preventDefault();
  }

  focusEnd() {
    if (this.isReviewMode() || !this.editableRef) return;
    const el = this.editableRef.nativeElement;
    el.focus();
    if (this.block.type === 'divider') return;

    if (typeof window.getSelection !== 'undefined' && typeof document.createRange !== 'undefined') {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }

  toggleMenu() {
    this.showMenu.update(v => !v);
  }

  changeType(type: Block['type']) {
    if (this.editableRef && this.editableRef.nativeElement.innerText === '/') {
      this.editableRef.nativeElement.innerText = '';
      this.update.emit('');
    }
    this.typeChange.emit(type);
    this.showMenu.set(false);
    setTimeout(() => {
      if (this.editableRef) this.editableRef.nativeElement.focus();
    });
  }

  askAI(mode: AiMode) {
    if (this.editableRef.nativeElement.innerText === '/') {
      this.editableRef.nativeElement.innerText = '';
      this.update.emit('');
    }
    if (mode === 'alternatives') {
      this.suggestAlternatives();
      this.showMenu.set(false);
      return;
    }
    this.aiRequest.emit(mode);
    this.showMenu.set(false);
  }

  async triggerReview() {
    if (this.editableRef.nativeElement.innerText === '/') {
      this.editableRef.nativeElement.innerText = '';
      this.update.emit('');
    }
    this.showMenu.set(false);
    const text = this.block.content;
    if (!text || text.trim().length < 5) return;

    this.isReviewing.set(true);
    try {
      const results = await this.aiService.reviewText(text);
      if (results.length > 0) {
        this.suggestions.set(results);
        this.generateReviewHtml();
        this.isReviewMode.set(true);
        this.notify.emit({ type: 'success', message: `${results.length} suggestions found` });
      } else {
        this.notify.emit({ type: 'success', message: 'No issues found. Good job!' });
      }
    } catch {
      this.notify.emit({ type: 'error', message: 'Could not review text' });
    } finally {
      this.isReviewing.set(false);
    }
  }

  async suggestAlternatives() {
    const text = this.block.content;
    if (!text || text.trim().length < 3) return;
    this.isReviewing.set(true);
    try {
      const results = await this.aiService.getAlternatives(text);
      if (results.length > 0) {
        this.suggestions.set(results);
        this.generateReviewHtml();
        this.isReviewMode.set(true);
        this.notify.emit({ type: 'success', message: `${results.length} alternatives found` });
      } else {
        this.notify.emit({ type: 'info', message: 'No alternatives found' });
      }
    } catch {
      this.notify.emit({ type: 'error', message: 'Could not find alternatives' });
    } finally {
      this.isReviewing.set(false);
    }
  }

  generateReviewHtml() {
    let html = this.internalContent
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

    const uniqueSuggestions = this.suggestions();
    const markers: Map<string, string> = new Map();

    uniqueSuggestions.forEach((s, index) => {
      const safeOriginal = s.original
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
      const escapedRegex = safeOriginal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const marker = `__REVIEW_MARKER_${index}__`;

      let className = 'review-style';
      const type = s.type.toLowerCase();
      if (type.includes('grammar') || type.includes('spelling') || type.includes('typo')) {
        className = 'review-error';
      } else if (type.includes('clarity') || type.includes('simplify')) {
        className = 'review-clarity';
      } else if (type.includes('style') || type.includes('tone')) {
        className = 'review-style';
      } else if (type.includes('alternative')) {
        className = 'review-alternative';
      }

      const span = `<span class="review-highlight ${className}" data-index="${index}">${safeOriginal}</span>`;
      markers.set(marker, span);
      html = html.replace(new RegExp(escapedRegex), marker);
    });

    markers.forEach((span, marker) => {
      html = html.replace(marker, span);
    });

    this.reviewHtmlSafe = this.sanitizer.bypassSecurityTrustHtml(html);
  }

  handleReviewClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.classList.contains('review-highlight')) {
      const indexStr = target.getAttribute('data-index');
      if (indexStr !== null) {
        const index = parseInt(indexStr, 10);
        const suggestions = this.suggestions();
        if (index >= 0 && index < suggestions.length) {
          this.activeSuggestion.set(suggestions[index]);
          const rect = target.getBoundingClientRect();
          const parentRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          this.popoverPosition = {
            x: rect.left - parentRect.left,
            y: rect.top - parentRect.top - 170
          };
          const container = e.currentTarget as HTMLElement;
          container.querySelectorAll('.review-active').forEach(el => el.classList.remove('review-active'));
          target.classList.add('review-active');
        }
      }
    } else {
      this.activeSuggestion.set(null);
      if (e.currentTarget instanceof HTMLElement) {
        e.currentTarget.querySelectorAll('.review-active').forEach(el => el.classList.remove('review-active'));
      }
    }
  }

  acceptSuggestion(s: Suggestion) {
    let content = this.internalContent;
    content = content.replace(s.original, s.suggestion);
    this.internalContent = content;
    this.update.emit(content);

    const newSuggestions = this.suggestions().filter(item => item !== s);
    this.suggestions.set(newSuggestions);
    this.activeSuggestion.set(null);

    if (newSuggestions.length === 0) {
      this.notify.emit({ type: 'success', message: 'All suggestions resolved' });
      this.exitReviewMode();
    } else {
      this.generateReviewHtml();
      this.notify.emit({ type: 'success', message: 'Suggestion applied' });
    }
  }

  dismissSuggestion(s: Suggestion) {
    const newSuggestions = this.suggestions().filter(item => item !== s);
    this.suggestions.set(newSuggestions);
    this.activeSuggestion.set(null);
    if (newSuggestions.length === 0) {
      this.exitReviewMode();
    } else {
      this.generateReviewHtml();
    }
  }

  exitReviewMode() {
    this.isReviewMode.set(false);
    this.activeSuggestion.set(null);
    this.suggestions.set([]);
    setTimeout(() => {
      if (this.editableRef) {
        this.editableRef.nativeElement.innerText = this.block.content;
        this.focusEnd();
      }
    });
  }
}