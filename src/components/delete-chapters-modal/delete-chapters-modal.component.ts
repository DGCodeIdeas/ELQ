import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { Chapter } from '../../services/storage.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent
} from '../ui';

@Component({
  selector: 'app-delete-chapters-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ButtonComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .dc-body {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .dc-list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
      padding: 0 2px;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
    }
    .dc-row-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .dc-index-badge {
      width: 22px;
      height: 22px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
      font-size: 0.6875rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
  `],
  template: `
    <app-ui-modal-shell
      maxWidth="md"
      bodyPadding="md"
      zIndexClass="z-[120]"
      [ariaLabel]="modalTitle()"
      (close)="cancel.emit()"
    >
      <app-ui-modal-header
        eyebrow="Chapter Management"
        [title]="modalTitle()"
        [subtitle]="modalSubtitle()"
        tone="elevated"
        (close)="cancel.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--danger">
          <mat-icon fontSet="material-symbols-rounded">delete</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="dc-body">
        <app-ui-alert-callout
          tone="danger"
          [title]="chapters().length === 1 ? 'Permanent chapter removal' : 'Permanent bulk chapter removal'"
          [description]="summaryText()"
        ></app-ui-alert-callout>

        @if (isDeletingAllChapters()) {
          <app-ui-alert-callout
            tone="warning"
            [compact]="true"
            title="Fresh Chapter 1 will be created"
            description="Every document keeps at least one editable chapter, so a blank Chapter 1 will replace the removed chapters."
          ></app-ui-alert-callout>
        }

        <div>
          <div class="dc-list-header">
            <span>{{ chapters().length === 1 ? 'Chapter to delete' : 'Chapters to delete (' + chapters().length + ')' }}</span>
            <span class="eloqui-mono">{{ totalWordsToDelete() | number }} words</span>
          </div>

          <div class="m3-surface-list custom-scrollbar">
            @for (ch of chapters(); track ch.id; let i = $index) {
              <div class="m3-surface-list-row">
                <div class="dc-row-left">
                  <span class="dc-index-badge">{{ i + 1 }}</span>
                  <span class="m3-surface-list-title">{{ ch.title || 'Untitled Chapter' }}</span>
                </div>
                <span class="m3-surface-list-meta eloqui-mono">{{ countWords(ch.content) | number }}w</span>
              </div>
            }
          </div>
        </div>
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <span footer-start>
          @if (remainingCount() > 0) {
            {{ remainingCount() }} {{ remainingCount() === 1 ? 'chapter' : 'chapters' }} will remain
          } @else {
            Replaces with 1 blank chapter
          }
        </span>

        <app-ui-button variant="secondary" size="sm" (click)="cancel.emit()">
          Cancel
        </app-ui-button>
        <app-ui-button variant="danger" size="sm" (click)="confirm.emit()">
          {{ confirmLabel() }}
        </app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class DeleteChaptersModalComponent {
  chapters = input.required<Chapter[]>();
  totalChapterCount = input<number>(1);
  documentTitle = input<string>('Untitled Book');

  @Output() cancel = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();

  readonly modalTitle = computed(() => {
    const count = this.chapters().length;
    return count === 1 ? 'Delete Chapter' : `Delete ${count} Chapters`;
  });

  readonly modalSubtitle = computed(() => {
    const title = this.documentTitle() || 'Untitled Book';
    return `From "${title}"`;
  });

  readonly isDeletingAllChapters = computed(() => {
    return this.chapters().length >= this.totalChapterCount() && this.totalChapterCount() > 0;
  });

  readonly remainingCount = computed(() => {
    return Math.max(0, this.totalChapterCount() - this.chapters().length);
  });

  readonly totalWordsToDelete = computed(() => {
    return this.chapters().reduce((acc, ch) => acc + this.countWords(ch.content), 0);
  });

  readonly summaryText = computed(() => {
    const list = this.chapters();
    const words = this.totalWordsToDelete();
    if (list.length === 1) {
      const title = list[0].title || 'Untitled Chapter';
      return `"${title}" (${words.toLocaleString()} words) will be permanently removed from this manuscript.`;
    }
    return `${list.length} selected chapters (${words.toLocaleString()} words total) will be permanently removed from this manuscript.`;
  });

  readonly confirmLabel = computed(() => {
    const count = this.chapters().length;
    return count === 1 ? 'Delete Chapter' : `Delete ${count} Chapters`;
  });

  countWords(html: string): number {
    if (!html) return 0;
    const clean = html.replace(/<[^>]*>/g, ' ').trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
  }
}
