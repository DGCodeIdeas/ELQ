import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Output,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { BlockService } from '../../services/block.service';
import { AiService, ContinuityAuditIssue } from '../../services/ai.service';
import { MarkdownCodecService } from '../../services/markdown-codec.service';
import { Chapter, ChapterStatus } from '../../services/storage.service';

@Component({
  selector: 'app-outline-board',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatIconModule, MatProgressSpinnerModule],
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 0;
    }
    .ob-shell {
      max-width: 1180px;
      margin: 0 auto;
      padding: 20px 24px 64px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    @media (max-width: 640px) {
      .ob-shell {
        padding: 14px 14px 80px;
      }
    }
    .ob-topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--ds-border-subtle);
    }
    .ob-title-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .ob-title {
      margin: 0;
      font-family: var(--eloqui-font-display);
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      letter-spacing: -0.02em;
    }
    .ob-sub {
      margin: 0;
      font-size: 0.78125rem;
      color: var(--ds-text-muted);
    }
    .ob-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .ob-select, .ob-btn {
      height: 34px;
      border-radius: var(--ds-radius-md);
      border: 1px solid var(--ds-border-subtle);
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      font-size: 0.78125rem;
      font-weight: 600;
      padding: 0 11px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .ob-btn:hover {
      background-color: var(--ds-bg-subtle);
    }
    .ob-btn--primary {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
      border-color: transparent;
    }
    .ob-btn--primary:hover {
      opacity: 0.92;
      background-color: var(--ds-accent);
    }
    .ob-btn--tonal {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      border-color: transparent;
    }
    .ob-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .ob-btn mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      line-height: 16px;
    }
    .ob-audit-panel {
      padding: 14px 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: 1px solid var(--ds-border-subtle);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ob-audit-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ob-audit-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 10px;
    }
    .ob-audit-card {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: 1px solid var(--ds-border-subtle);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.78125rem;
    }
    .ob-audit-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .ob-audit-crit {
      color: var(--ds-danger-text);
      font-weight: 700;
    }
    .ob-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 14px;
    }
    .ob-card {
      background-color: var(--ds-bg-elevated);
      border: 1px solid var(--ds-border-subtle);
      border-radius: var(--ds-radius-lg);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
    }
    .ob-card--active {
      border-color: var(--ds-accent);
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-accent) 28%, transparent);
    }
    .ob-card--dragover {
      border-color: var(--ds-accent);
      background-color: var(--ds-accent-soft);
    }
    .ob-card-head {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .ob-drag-handle {
      color: var(--ds-text-muted);
      cursor: grab;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }
    .ob-ch-num {
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      flex-shrink: 0;
    }
    .ob-ch-title {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-size: 0.9375rem;
      font-weight: 700;
      padding: 2px 4px;
      border-radius: var(--ds-radius-sm);
    }
    .ob-ch-title:focus {
      outline: 1px solid var(--ds-accent);
      background-color: var(--ds-bg-surface);
    }
    .ob-card-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ob-status-select {
      height: 26px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-size: 0.71875rem;
      font-weight: 600;
      padding: 0 6px;
      cursor: pointer;
    }
    .ob-wc-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .ob-target-input {
      width: 62px;
      height: 24px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-size: 0.71875rem;
      padding: 0 5px;
      text-align: right;
    }
    .ob-field-label {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      margin-bottom: 3px;
    }
    .ob-textarea {
      width: 100%;
      border-radius: var(--ds-radius-md);
      border: 1px solid var(--ds-border-subtle);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-size: 0.78125rem;
      line-height: 1.45;
      padding: 7px 9px;
      resize: vertical;
      font-family: inherit;
    }
    .ob-textarea:focus {
      outline: 1px solid var(--ds-accent);
    }
    .ob-card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      padding-top: 6px;
      border-top: 1px solid var(--ds-border-subtle);
    }
    .ob-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .ob-icon-btn:hover:not(:disabled) {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .ob-icon-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .ob-icon-btn mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .ob-notice {
      padding: 8px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-size: 0.78125rem;
      font-weight: 500;
    }
  `],
  template: `
    <div class="ob-shell">
      <div class="ob-topbar">
        <div class="ob-title-block">
          <h2 class="ob-title">{{ blockService.docTitle() || 'Manuscript' }} — Storyboard &amp; Outline</h2>
          <p class="ob-sub eloqui-mono eloqui-tabular">
            {{ blockService.chapters().length }} chapter{{ blockService.chapters().length === 1 ? '' : 's' }} · {{ totalWords() | number }} words total
          </p>
        </div>

        <div class="ob-controls">
          <select
            class="ob-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event)"
            aria-label="Filter chapters by status"
          >
            <option value="all">All Statuses</option>
            <option value="outline">Outline</option>
            <option value="draft">Draft</option>
            <option value="revised">Revised</option>
            <option value="final">Final</option>
          </select>

          <button
            type="button"
            class="ob-btn ob-btn--tonal"
            (click)="runAudit()"
            [disabled]="isAuditing()"
          >
            @if (isAuditing()) {
              <mat-spinner [diameter]="14" strokeWidth="2"></mat-spinner>
            } @else {
              <mat-icon fontSet="material-symbols-rounded">fact_check</mat-icon>
            }
            <span>{{ isAuditing() ? 'Auditing…' : 'Audit Continuity &amp; Names' }}</span>
          </button>

          <button type="button" class="ob-btn" (click)="blockService.addChapter()">
            <mat-icon fontSet="material-symbols-rounded">add</mat-icon>
            <span>New Chapter</span>
          </button>

          <button type="button" class="ob-btn ob-btn--primary" (click)="closeBoard.emit()">
            <mat-icon fontSet="material-symbols-rounded">edit_note</mat-icon>
            <span>Back to Write</span>
          </button>
        </div>
      </div>

      @if (notice()) {
        <div class="ob-notice" role="status">{{ notice() }}</div>
      }

      @if (auditRan()) {
        <section class="ob-audit-panel" aria-label="Manuscript Continuity Audit">
          <div class="ob-audit-head">
            <strong style="font-size: 0.875rem;">
              Continuity &amp; Name Consistency Audit ({{ auditIssues().length }} finding{{ auditIssues().length === 1 ? '' : 's' }})
            </strong>
            <button type="button" class="ob-btn" style="height:28px;" (click)="auditRan.set(false)">Dismiss</button>
          </div>
          @if (auditError()) {
            <p style="margin:0;font-size:0.78125rem;color:var(--ds-danger-text);">{{ auditError() }}</p>
          } @else if (auditIssues().length === 0) {
            <p style="margin:0;font-size:0.78125rem;color:var(--ds-success-text);">
              No character name drift, timeline contradictions, or voice breaks detected across chapters.
            </p>
          } @else {
            <div class="ob-audit-list">
              @for (issue of auditIssues(); track issue.id) {
                <div class="ob-audit-card">
                  <div class="ob-audit-meta">
                    <span [class.ob-audit-crit]="issue.severity === 'critical'">
                      {{ issue.category.replace('_', ' ') }} · {{ issue.source }}
                    </span>
                    <span class="eloqui-mono">{{ issue.chapterTitle }}</span>
                  </div>
                  @if (issue.quote) {
                    <div style="font-style:italic;color:var(--ds-text-secondary);">“{{ issue.quote }}”</div>
                  }
                  <div>{{ issue.explanation }}</div>
                  @if (issue.suggestedFix) {
                    <div style="color:var(--ds-success-text);font-weight:600;">Suggest: {{ issue.suggestedFix }}</div>
                  }
                  <div style="display:flex;gap:6px;margin-top:auto;">
                    @if (issue.chapterId) {
                      <button
                        type="button"
                        class="ob-btn"
                        style="height:26px;font-size:0.7rem;"
                        (click)="openChapter.emit(issue.chapterId!)"
                      >
                        Open Chapter
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </section>
      }

      <div class="ob-grid">
        @for (ch of filteredChapters(); track ch.id; let i = $index) {
          @let realIndex = getRealIndex(ch.id);
          <article
            class="ob-card"
            [class.ob-card--active]="blockService.activeChapterId() === ch.id"
            [class.ob-card--dragover]="dragOverIndex() === realIndex"
            draggable="true"
            (dragstart)="onDragStart(realIndex, $event)"
            (dragover)="onDragOver(realIndex, $event)"
            (dragleave)="onDragLeave(realIndex)"
            (drop)="onDrop(realIndex, $event)"
            (dragend)="onDragEnd()"
          >
            <div class="ob-card-head">
              <span class="ob-drag-handle" title="Drag to reorder chapter">
                <mat-icon fontSet="material-symbols-rounded">drag_indicator</mat-icon>
              </span>
              <span class="ob-ch-num eloqui-mono">Ch {{ realIndex + 1 }}</span>
              <input
                type="text"
                class="ob-ch-title"
                [ngModel]="ch.title"
                (ngModelChange)="updateTitle(ch.id, $event)"
                aria-label="Chapter title"
              />
            </div>

            <div class="ob-card-meta-row">
              <select
                class="ob-status-select"
                [ngModel]="ch.status || 'draft'"
                (ngModelChange)="updateStatus(ch.id, $event)"
                aria-label="Chapter status"
              >
                <option value="outline">Outline</option>
                <option value="draft">Draft</option>
                <option value="revised">Revised</option>
                <option value="final">Final</option>
              </select>

              <div class="ob-wc-group eloqui-mono eloqui-tabular">
                <span>{{ blockService.getChapterWordCount(ch) | number }}w</span>
                <span>/</span>
                <input
                  type="number"
                  min="0"
                  step="250"
                  class="ob-target-input eloqui-mono"
                  [ngModel]="ch.wordTarget || ''"
                  (ngModelChange)="updateWordTarget(ch.id, $event)"
                  placeholder="Target"
                  title="Optional chapter word count target"
                />
                @if (ch.comments?.length) {
                  <span title="Open revision notes">· {{ openCommentCount(ch) }} todo</span>
                }
              </div>
            </div>

            <div>
              <label class="ob-field-label">Synopsis</label>
              <textarea
                rows="2"
                class="ob-textarea"
                [ngModel]="ch.synopsis || ''"
                (ngModelChange)="updateSynopsis(ch.id, $event)"
                placeholder="One-sentence summary of what shifts in this chapter…"
              ></textarea>
            </div>

            <div>
              <label class="ob-field-label">Scene Beats (one per line)</label>
              <textarea
                rows="3"
                class="ob-textarea"
                [ngModel]="formatBeats(ch.beats)"
                (ngModelChange)="updateBeats(ch.id, $event)"
                placeholder="- Arrival at the northern gate&#10;- Confrontation with the envoy&#10;- Discovery of the sealed ledger"
              ></textarea>
            </div>

            <div class="ob-card-footer">
              <div style="display:flex;gap:4px;align-items:center;">
                <button
                  type="button"
                  class="ob-icon-btn"
                  [disabled]="realIndex <= 0"
                  (click)="moveChapter(realIndex, realIndex - 1)"
                  title="Move chapter earlier"
                  aria-label="Move chapter up"
                >
                  <mat-icon fontSet="material-symbols-rounded">arrow_upward</mat-icon>
                </button>
                <button
                  type="button"
                  class="ob-icon-btn"
                  [disabled]="realIndex >= blockService.chapters().length - 1"
                  (click)="moveChapter(realIndex, realIndex + 1)"
                  title="Move chapter later"
                  aria-label="Move chapter down"
                >
                  <mat-icon fontSet="material-symbols-rounded">arrow_downward</mat-icon>
                </button>
                @if (realIndex < blockService.chapters().length - 1) {
                  <button
                    type="button"
                    class="ob-btn"
                    style="height:28px;padding:0 8px;font-size:0.71875rem;"
                    (click)="mergeWithNext(ch)"
                    title="Merge next chapter into this chapter"
                  >
                    Merge Next
                  </button>
                }
              </div>

              <div style="display:flex;gap:6px;align-items:center;">
                <button
                  type="button"
                  class="ob-btn ob-btn--tonal"
                  style="height:28px;padding:0 9px;font-size:0.71875rem;"
                  [disabled]="expandingChapterId() === ch.id || !formatBeats(ch.beats).trim()"
                  (click)="expandBeats(ch)"
                  title="Generate draft paragraphs from Scene Beats using Manuscript Memory"
                >
                  @if (expandingChapterId() === ch.id) {
                    <mat-spinner [diameter]="12" strokeWidth="2"></mat-spinner>
                  } @else {
                    <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
                  }
                  <span>{{ expandingChapterId() === ch.id ? 'Drafting…' : 'Expand Beats' }}</span>
                </button>

                <button
                  type="button"
                  class="ob-btn ob-btn--primary"
                  style="height:28px;padding:0 10px;font-size:0.71875rem;"
                  (click)="openChapter.emit(ch.id)"
                >
                  Write
                </button>
              </div>
            </div>
          </article>
        }
      </div>
    </div>
  `
})
export class OutlineBoardComponent {
  blockService = inject(BlockService);
  private aiService = inject(AiService);
  private markdownCodec = inject(MarkdownCodecService);

  @Output() closeBoard = new EventEmitter<void>();
  @Output() openChapter = new EventEmitter<string>();

  statusFilter = signal<'all' | ChapterStatus>('all');
  draggedIndex = signal<number | null>(null);
  dragOverIndex = signal<number | null>(null);
  expandingChapterId = signal<string | null>(null);
  notice = signal<string | null>(null);

  isAuditing = signal(false);
  auditRan = signal(false);
  auditIssues = signal<ContinuityAuditIssue[]>([]);
  auditError = signal<string | null>(null);

  totalWords = computed(() =>
    this.blockService.chapters().reduce((acc, ch) => acc + this.blockService.getChapterWordCount(ch), 0)
  );

  filteredChapters = computed(() => {
    const filter = this.statusFilter();
    const list = this.blockService.chapters();
    if (filter === 'all') return list;
    return list.filter(c => (c.status || 'draft') === filter);
  });

  getRealIndex(chapterId: string): number {
    return this.blockService.chapters().findIndex(c => c.id === chapterId);
  }

  openCommentCount(ch: Chapter): number {
    return (ch.comments || []).filter(c => !c.resolved).length;
  }

  formatBeats(beats?: string[]): string {
    return Array.isArray(beats) ? beats.join('\n') : '';
  }

  updateTitle(chapterId: string, title: string) {
    this.blockService.updateChapterTitle(chapterId, title);
  }

  updateStatus(chapterId: string, status: ChapterStatus) {
    this.blockService.updateChapterMeta(chapterId, { status });
  }

  updateWordTarget(chapterId: string, rawVal: any) {
    const num = Number(rawVal);
    this.blockService.updateChapterMeta(chapterId, {
      wordTarget: Number.isFinite(num) && num > 0 ? Math.round(num) : undefined
    });
  }

  updateSynopsis(chapterId: string, synopsis: string) {
    this.blockService.updateChapterMeta(chapterId, { synopsis });
  }

  updateBeats(chapterId: string, rawText: string) {
    const beats = String(rawText || '')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
    this.blockService.updateChapterMeta(chapterId, { beats });
  }

  moveChapter(fromIndex: number, toIndex: number) {
    this.blockService.reorderChapters(fromIndex, toIndex);
  }

  onDragStart(index: number, event: DragEvent) {
    this.draggedIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(index: number, event: DragEvent) {
    if (this.draggedIndex() === null) return;
    event.preventDefault();
    this.dragOverIndex.set(index);
  }

  onDragLeave(index: number) {
    if (this.dragOverIndex() === index) {
      this.dragOverIndex.set(null);
    }
  }

  onDrop(toIndex: number, event: DragEvent) {
    event.preventDefault();
    const from = this.draggedIndex();
    this.draggedIndex.set(null);
    this.dragOverIndex.set(null);
    if (from !== null && from !== toIndex) {
      this.blockService.reorderChapters(from, toIndex);
      this.flashNotice(`Moved chapter to position ${toIndex + 1}`);
    }
  }

  onDragEnd() {
    this.draggedIndex.set(null);
    this.dragOverIndex.set(null);
  }

  mergeWithNext(ch: Chapter) {
    const ok = this.blockService.mergeChapterWithNext(ch.id);
    if (ok) {
      this.flashNotice(`Merged following chapter into "${ch.title || 'Chapter'}"`);
    }
  }

  async expandBeats(ch: Chapter) {
    const beatsText = this.formatBeats(ch.beats).trim();
    if (!beatsText || this.expandingChapterId()) return;
    this.expandingChapterId.set(ch.id);
    try {
      const existingPlain = String(ch.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const md = await this.aiService.expandSceneBeatsToDraft({
        chapterTitle: ch.title,
        beatsText,
        synopsis: ch.synopsis,
        existingProse: existingPlain,
        documentType: this.blockService.documentType()
      });
      const newHtml = this.markdownCodec.markdownToHtml(md);
      const docId = this.blockService.currentDocId();
      if (docId) {
        const currentContent = (ch.content || '').trim();
        const combined = existingPlain.length > 0 ? `${currentContent}${newHtml}` : newHtml;
        this.blockService.updateChapterContent(docId, ch.id, combined);
        if ((ch.status || 'outline') === 'outline') {
          this.blockService.updateChapterMeta(ch.id, { status: 'draft' });
        }
        this.flashNotice(`Expanded scene beats into "${ch.title || 'Chapter'}"`);
      }
    } catch (err: any) {
      this.flashNotice(err?.message || 'Could not expand beats. Check your active model settings.');
    } finally {
      this.expandingChapterId.set(null);
    }
  }

  async runAudit() {
    if (this.isAuditing()) return;
    this.isAuditing.set(true);
    this.auditError.set(null);
    this.auditRan.set(true);
    try {
      const payload = this.blockService.chapters().map(c => ({
        id: c.id,
        title: c.title || 'Untitled Chapter',
        text: c.content || ''
      }));
      const issues = await this.aiService.auditManuscriptContinuity(payload, this.blockService.docTitle() || 'Manuscript');
      this.auditIssues.set(issues);
    } catch (err: any) {
      this.auditError.set(err?.message || 'Continuity audit failed. Check your AI model connection.');
    } finally {
      this.isAuditing.set(false);
    }
  }

  private flashNotice(msg: string) {
    this.notice.set(msg);
    setTimeout(() => {
      if (this.notice() === msg) this.notice.set(null);
    }, 3500);
  }
}
