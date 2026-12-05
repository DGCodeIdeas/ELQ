import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Chapter } from '../../services/storage.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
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
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    AlertCalloutComponent
  ],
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
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-status-danger-soft text-status-danger-text border border-status-danger-border flex items-center justify-center"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M3 6h18" />
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            <line x1="10" y1="11" x2="10" y2="17" />
            <line x1="14" y1="11" x2="14" y2="17" />
          </svg>
        </div>
      </app-ui-modal-header>

      <div class="space-y-4">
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

        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted px-0.5">
            <span>{{ chapters().length === 1 ? 'Chapter to delete' : 'Chapters to delete (' + chapters().length + ')' }}</span>
            <span class="font-mono">{{ totalWordsToDelete() | number }} words</span>
          </div>

          <app-ui-container surface="elevated" padding="none" radius="lg" border="subtle">
            <div class="max-h-52 overflow-y-auto divide-y divide-hairline custom-scrollbar">
              @for (ch of chapters(); track ch.id; let i = $index) {
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-5 h-5 rounded-ds-sm bg-status-danger-soft text-status-danger-text text-[10px] font-bold flex items-center justify-center shrink-0">
                      {{ i + 1 }}
                    </span>
                    <span class="font-medium text-ink truncate">
                      {{ ch.title || 'Untitled Chapter' }}
                    </span>
                  </div>
                  <span class="text-[11px] font-mono text-ink-muted shrink-0">
                    {{ countWords(ch.content) | number }}w
                  </span>
                </div>
              }
            </div>
          </app-ui-container>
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
