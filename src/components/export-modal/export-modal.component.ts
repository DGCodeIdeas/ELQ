import { ChangeDetectionStrategy, Component, EventEmitter, OnDestroy, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ExportFormat, ExportScope, ExportService } from '../../services/export.service';
import { BlockService } from '../../services/block.service';
import { BookFrontMatter } from '../../services/storage.service';
import { OrientationService } from '../../services/orientation.service';
import { copyTextSafely } from '../../utils/clipboard.util';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent
} from '../ui';

@Component({
  selector: 'app-export-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    MatSlideToggleModule,
    MatCheckboxModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .exp-stack {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .exp-format-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 960px) {
      .exp-format-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
    @media (max-width: 560px) {
      .exp-format-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .exp-format-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      padding: 12px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .exp-format-card:hover {
      background-color: var(--ds-bg-subtle);
    }
    .exp-format-card--active {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .exp-format-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .exp-badge {
      height: 30px;
      min-width: 40px;
      padding: 0 8px;
      border-radius: var(--ds-radius-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .exp-badge--pdf { background-color: var(--ds-danger-soft); color: var(--ds-danger-text); }
    .exp-badge--md { background-color: var(--ds-info-soft); color: var(--ds-info-text); }
    .exp-badge--txt { background-color: var(--ds-bg-subtle); color: var(--ds-text-secondary); }
    .exp-badge--epub { background-color: var(--ds-accent-soft); color: var(--ds-accent-text); }
    .exp-badge--html { background-color: var(--ds-warning-soft); color: var(--ds-warning-text); }

    .exp-format-card--active .exp-badge--epub,
    .exp-format-card--active .exp-badge--md,
    .exp-format-card--active .exp-badge--pdf,
    .exp-format-card--active .exp-badge--txt,
    .exp-format-card--active .exp-badge--html {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .exp-check-icon {
      font-size: 16px !important;
      width: 16px !important;
      height: 16px !important;
      line-height: 16px !important;
      color: var(--ds-accent-text);
    }
    .exp-format-title {
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .exp-format-desc {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      line-height: 1.35;
      margin-top: 2px;
    }

    .exp-options-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 760px) {
      .exp-options-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .exp-card-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .exp-scope-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .exp-scope-btn {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-secondary);
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .exp-scope-btn:hover {
      background-color: var(--ds-bg-subtle);
    }
    .exp-scope-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .exp-scope-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.78125rem;
      font-weight: 600;
    }
    .exp-scope-title mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
      line-height: 15px;
    }
    .exp-scope-meta {
      margin-top: 4px;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .exp-redaction-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .exp-redaction-title {
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .exp-redaction-sub {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      margin-top: 2px;
    }
    .exp-mask-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    .exp-preview-bar {
      padding: 10px 16px;
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.75rem;
    }
    .exp-preview-file {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .exp-filename-chip {
      padding: 2px 8px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      border: none;
      color: var(--ds-text-secondary);
      font-size: 0.6875rem;
    }
    .exp-preview-stats {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
    }
    .exp-preview-warn {
      color: var(--ds-warning-text);
      font-weight: 600;
    }
    .exp-preview-body {
      padding: 16px;
      max-height: 220px;
      overflow-y: auto;
      background-color: var(--ds-bg-canvas);
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      line-height: 1.65;
      white-space: pre-wrap;
      user-select: all;
      border: none;
    }
    .exp-preview-foot {
      padding: 8px 16px;
      background-color: var(--ds-bg-surface);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .exp-btn-icon {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      line-height: 15px !important;
    }
    .exp-footer-trust {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .exp-footer-trust mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
      line-height: 15px;
      color: var(--ds-success-text);
    }
    .exp-orient-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 640px) {
      .exp-format-card {
        min-height: 88px;
      }
      .exp-scope-grid,
      .exp-orient-grid,
      .exp-mask-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .exp-scope-btn {
        min-height: 44px;
      }
      .exp-preview-bar,
      .exp-preview-foot {
        padding: 10px 12px;
        flex-wrap: wrap;
      }
      .exp-footer-trust {
        width: 100%;
        font-size: 0.71875rem;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Export Manuscript" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Client-Side Packaging"
        title="Export Manuscript"
        subtitle="Export to PDF, Markdown, Plain Text, EPUB, or HTML respecting your redactions"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">download</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="exp-stack">
        <!-- 1. Format Selection -->
        <div>
          <p class="m3-section-label">1. Choose Export Format</p>
          <div class="exp-format-grid">
            <button
              type="button"
              (click)="setFormat('pdf')"
              class="ds-focus-ring exp-format-card"
              [class.exp-format-card--active]="selectedFormat() === 'pdf'"
            >
              <div class="exp-format-top">
                <span class="exp-badge exp-badge--pdf">PDF</span>
                @if (selectedFormat() === 'pdf') {
                  <mat-icon fontSet="material-symbols-rounded" class="exp-check-icon">check_circle</mat-icon>
                }
              </div>
              <div>
                <div class="exp-format-title">PDF Document</div>
                <div class="exp-format-desc">Paginated, serif print layout with redactions</div>
              </div>
            </button>

            <button
              type="button"
              (click)="setFormat('markdown')"
              class="ds-focus-ring exp-format-card"
              [class.exp-format-card--active]="selectedFormat() === 'markdown'"
            >
              <div class="exp-format-top">
                <span class="exp-badge exp-badge--md">MD</span>
                @if (selectedFormat() === 'markdown') {
                  <mat-icon fontSet="material-symbols-rounded" class="exp-check-icon">check_circle</mat-icon>
                }
              </div>
              <div>
                <div class="exp-format-title">Markdown (.md)</div>
                <div class="exp-format-desc">CommonMark syntax, headings &amp; block elements</div>
              </div>
            </button>

            <button
              type="button"
              (click)="setFormat('txt')"
              class="ds-focus-ring exp-format-card"
              [class.exp-format-card--active]="selectedFormat() === 'txt'"
            >
              <div class="exp-format-top">
                <span class="exp-badge exp-badge--txt">TXT</span>
                @if (selectedFormat() === 'txt') {
                  <mat-icon fontSet="material-symbols-rounded" class="exp-check-icon">check_circle</mat-icon>
                }
              </div>
              <div>
                <div class="exp-format-title">Plain Text (.txt)</div>
                <div class="exp-format-desc">Clean universal text with structured redactions</div>
              </div>
            </button>

            <button
              type="button"
              (click)="setFormat('epub')"
              class="ds-focus-ring exp-format-card"
              [class.exp-format-card--active]="selectedFormat() === 'epub'"
            >
              <div class="exp-format-top">
                <span class="exp-badge exp-badge--epub">EPUB</span>
                @if (selectedFormat() === 'epub') {
                  <mat-icon fontSet="material-symbols-rounded" class="exp-check-icon">check_circle</mat-icon>
                }
              </div>
              <div>
                <div class="exp-format-title">EPUB E-Book</div>
                <div class="exp-format-desc">E-reader package with TOC &amp; chapters</div>
              </div>
            </button>

            <button
              type="button"
              (click)="setFormat('html')"
              class="ds-focus-ring exp-format-card"
              [class.exp-format-card--active]="selectedFormat() === 'html'"
            >
              <div class="exp-format-top">
                <span class="exp-badge exp-badge--html">HTML</span>
                @if (selectedFormat() === 'html') {
                  <mat-icon fontSet="material-symbols-rounded" class="exp-check-icon">check_circle</mat-icon>
                }
              </div>
              <div>
                <div class="exp-format-title">HTML Web Page</div>
                <div class="exp-format-desc">Standalone styled web document</div>
              </div>
            </button>
          </div>
        </div>

        <!-- 2. Export Scope & Redaction Options Grid -->
        <div class="exp-options-grid">
          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
            <div class="exp-card-stack">
              <p class="m3-section-label">2. Export Scope</p>

              <div class="exp-scope-grid">
                <button
                  type="button"
                  (click)="setScope('document')"
                  class="ds-focus-ring exp-scope-btn"
                  [class.exp-scope-btn--active]="selectedScope() === 'document'"
                >
                  <div class="exp-scope-title">
                    <mat-icon fontSet="material-symbols-rounded">menu_book</mat-icon>
                    <span>Full Document</span>
                  </div>
                  <div class="exp-scope-meta eloqui-tabular">
                    All {{ blockService.chapters().length }} chapters ({{ blockService.wordCount() | number }}w)
                  </div>
                </button>

                <button
                  type="button"
                  (click)="setScope('chapter')"
                  class="ds-focus-ring exp-scope-btn"
                  [class.exp-scope-btn--active]="selectedScope() === 'chapter'"
                >
                  <div class="exp-scope-title">
                    <mat-icon fontSet="material-symbols-rounded">description</mat-icon>
                    <span>Current Chapter</span>
                  </div>
                  <div class="exp-scope-meta">
                    {{ blockService.activeChapterTitle() || 'Active Chapter' }}
                  </div>
                </button>
              </div>

              <app-ui-form-field label="Document Title in Export" forId="export-doc-title">
                <app-ui-input
                  inputId="export-doc-title"
                  size="sm"
                  [(ngModel)]="customTitle"
                  (ngModelChange)="onOptionChange()"
                  placeholder="Document Title"
                ></app-ui-input>
              </app-ui-form-field>

              <mat-checkbox
                [(ngModel)]="includeMetadata"
                (ngModelChange)="onOptionChange()"
              >
                <span style="font-size: 0.78125rem; color: var(--ds-text-secondary);">
                  Include title banner &amp; export timestamp metadata
                </span>
              </mat-checkbox>

              @if (selectedFormat() === 'pdf' || selectedFormat() === 'html') {
                <div style="margin-top: 4px;">
                  <p class="m3-section-label">Page Orientation</p>
                  <div class="exp-orient-grid">
                    <button
                      type="button"
                      (click)="setPageOrientation('portrait')"
                      class="ds-focus-ring exp-scope-btn"
                      [class.exp-scope-btn--active]="pageOrientation() === 'portrait'"
                    >
                      <div class="exp-scope-title">
                        <mat-icon fontSet="material-symbols-rounded">stay_current_portrait</mat-icon>
                        <span>Portrait</span>
                      </div>
                      <div class="exp-scope-meta">Standard Letter/Book</div>
                    </button>
                    <button
                      type="button"
                      (click)="setPageOrientation('landscape')"
                      class="ds-focus-ring exp-scope-btn"
                      [class.exp-scope-btn--active]="pageOrientation() === 'landscape'"
                    >
                      <div class="exp-scope-title">
                        <mat-icon fontSet="material-symbols-rounded">stay_current_landscape</mat-icon>
                        <span>Landscape</span>
                      </div>
                      <div class="exp-scope-meta">Wide / Two-Column</div>
                    </button>
                  </div>
                </div>
              }
            </div>
          </app-ui-container>

          <app-ui-container
            [surface]="respectRedactions() ? 'elevated' : 'surface'"
            padding="md"
            radius="lg"
            [border]="respectRedactions() ? 'strong' : 'subtle'"
          >
            <div class="exp-card-stack">
              <div class="exp-redaction-header">
                <div>
                  <div class="exp-redaction-title">3. Redaction Compliance</div>
                  <div class="exp-redaction-sub">Controls whether sensitive terms are masked</div>
                </div>

                <mat-slide-toggle
                  [checked]="respectRedactions()"
                  (change)="toggleRedactions()"
                  aria-label="Toggle redaction masking on or off"
                ></mat-slide-toggle>
              </div>

              <app-ui-alert-callout
                [tone]="respectRedactions() ? 'warning' : 'neutral'"
                [compact]="true"
                [title]="respectRedactions() ? 'Redactions Respected' : 'Uncensored / Full'"
                [description]="respectRedactions() ? 'Sensitive terms obscured on export.' : 'Raw unredacted text exported.'"
              >
                <div callout-actions>
                  <span class="eloqui-mono" style="font-size: 0.6875rem; font-weight: 700;">
                    {{ previewData().redactedCount }} masked
                  </span>
                </div>
              </app-ui-alert-callout>

              @if (respectRedactions()) {
                <div>
                  <p class="m3-section-label">Masking Style</p>
                  <div class="exp-mask-grid">
                    <app-ui-button
                      [variant]="redactionStyle() === 'blackout' ? 'primary' : 'secondary'"
                      size="xs"
                      [fullWidth]="true"
                      (click)="setRedactionStyle('blackout')"
                    >
                      ████ Blackout
                    </app-ui-button>
                    <app-ui-button
                      [variant]="redactionStyle() === 'redact_pill' ? 'primary' : 'secondary'"
                      size="xs"
                      [fullWidth]="true"
                      (click)="setRedactionStyle('redact_pill')"
                    >
                      [REDACTED]
                    </app-ui-button>
                    <app-ui-button
                      [variant]="redactionStyle() === 'asterisks' ? 'primary' : 'secondary'"
                      size="xs"
                      [fullWidth]="true"
                      (click)="setRedactionStyle('asterisks')"
                    >
                      **** Asterisks
                    </app-ui-button>
                  </div>
                </div>
              }
            </div>
          </app-ui-container>
        </div>

        <!-- 3b. Collapsible Book Front & Back Matter (EPUB · PDF · HTML) -->
        <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div>
              <div style="font-size:0.8125rem;font-weight:600;color:var(--ds-text-primary);">Book Front &amp; Back Matter</div>
              <div style="font-size:0.6875rem;color:var(--ds-text-muted);">Author name, subtitle, dedication, epigraph &amp; author bio for full-book exports</div>
            </div>
            <app-ui-button variant="ghost" size="xs" (click)="showFrontMatter.set(!showFrontMatter())">
              <span>{{ showFrontMatter() ? 'Hide' : 'Configure' }}</span>
            </app-ui-button>
          </div>

          @if (showFrontMatter()) {
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:12px;">
              <app-ui-form-field label="Author Name">
                <app-ui-input
                  [ngModel]="blockService.frontMatter().authorName || ''"
                  (ngModelChange)="updateFrontMatterField('authorName', $event)"
                  placeholder="Pen name or author"
                ></app-ui-input>
              </app-ui-form-field>
              <app-ui-form-field label="Book Subtitle">
                <app-ui-input
                  [ngModel]="blockService.frontMatter().subtitle || ''"
                  (ngModelChange)="updateFrontMatterField('subtitle', $event)"
                  placeholder="A Novel / Volume I"
                ></app-ui-input>
              </app-ui-form-field>
              <app-ui-form-field label="Dedication">
                <app-ui-input
                  [ngModel]="blockService.frontMatter().dedication || ''"
                  (ngModelChange)="updateFrontMatterField('dedication', $event)"
                  placeholder="For..."
                ></app-ui-input>
              </app-ui-form-field>
              <app-ui-form-field label="Epigraph">
                <app-ui-input
                  [ngModel]="blockService.frontMatter().epigraph || ''"
                  (ngModelChange)="updateFrontMatterField('epigraph', $event)"
                  placeholder="Opening quote or verse"
                ></app-ui-input>
              </app-ui-form-field>
            </div>
            <div style="margin-top:10px;">
              <app-ui-form-field label="About the Author (Back Matter)">
                <app-ui-input
                  [ngModel]="blockService.frontMatter().authorBio || ''"
                  (ngModelChange)="updateFrontMatterField('authorBio', $event)"
                  placeholder="Short author biography for end page"
                ></app-ui-input>
              </app-ui-form-field>
            </div>
          }
        </app-ui-container>

        <!-- 4. Live Output Preview -->
        <app-ui-container surface="surface" padding="none" radius="lg" border="subtle">
          <div class="exp-preview-bar">
            <div class="exp-preview-file">
              <strong style="color: var(--ds-text-primary);">Export Preview</strong>
              <span class="exp-filename-chip eloqui-mono">{{ previewData().filename }}</span>
            </div>
            <div class="exp-preview-stats eloqui-mono">
              <span>{{ previewData().wordCount | number }} words</span>
              <span>·</span>
              <span class="exp-preview-warn">{{ previewData().redactedCount }} redactions</span>
            </div>
          </div>

          <div class="exp-preview-body eloqui-mono custom-scrollbar">{{ previewData().content }}</div>

          <div class="exp-preview-foot">
            <span>Shows live preview with applied settings</span>

            <app-ui-button variant="ghost" size="xs" (click)="copyToClipboard()">
              <mat-icon fontSet="material-symbols-rounded" class="exp-btn-icon">
                {{ isCopied() ? 'check' : 'content_copy' }}
              </mat-icon>
              <span>{{ isCopied() ? 'Copied to Clipboard' : 'Copy Text' }}</span>
            </app-ui-button>
          </div>
        </app-ui-container>
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start class="exp-footer-trust">
          <mat-icon fontSet="material-symbols-rounded">verified_user</mat-icon>
          <span>Client-side generation with zero server retention</span>
        </div>

        <app-ui-button variant="ghost" size="md" (click)="close.emit()">Cancel</app-ui-button>
        <app-ui-button
          variant="secondary"
          size="md"
          title="Open browser print dialog for formatted PDF output"
          (click)="printDocument()"
        >
          <mat-icon fontSet="material-symbols-rounded" class="exp-btn-icon">print</mat-icon>
          <span>Print View</span>
        </app-ui-button>
        <app-ui-button
          variant="primary"
          size="md"
          [loading]="isExporting()"
          (click)="executeExport()"
        >
          @if (isExporting()) {
            <span>Generating {{ selectedFormat().toUpperCase() }}...</span>
          } @else {
            <span>Download {{ formatLabel() }}</span>
          }
        </app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ExportModalComponent implements OnInit, OnDestroy {
  exportService = inject(ExportService);
  blockService = inject(BlockService);
  orientationService = inject(OrientationService);

  @Output() close = new EventEmitter<void>();

  selectedFormat = signal<ExportFormat>('pdf');
  selectedScope = signal<ExportScope>('document');
  respectRedactions = signal<boolean>(true);
  redactionStyle = signal<'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill'>('blackout');
  pageOrientation = signal<'portrait' | 'landscape'>(this.orientationService.isLandscape() ? 'landscape' : 'portrait');

  setPageOrientation(orient: 'portrait' | 'landscape') {
    this.pageOrientation.set(orient);
  }

  customTitle = '';
  includeMetadata = true;

  showFrontMatter = signal<boolean>(false);
  isExporting = signal<boolean>(false);
  isCopied = signal<boolean>(false);
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private printFrame: HTMLIFrameElement | null = null;

  updateFrontMatterField<K extends keyof BookFrontMatter>(field: K, value: string) {
    this.blockService.updateFrontMatter({ [field]: value });
  }

  previewData = computed(() => {
    return this.exportService.generatePreview({
      format: this.selectedFormat(),
      scope: this.selectedScope(),
      respectRedactions: this.respectRedactions(),
      redactionStyle: this.redactionStyle(),
      customTitle: this.customTitle.trim() || undefined,
      includeMetadata: this.includeMetadata,
      frontMatter: this.blockService.frontMatter()
    });
  });

  formatLabel = computed(() => {
    switch (this.selectedFormat()) {
      case 'pdf':
        return 'PDF (.pdf)';
      case 'markdown':
        return 'Markdown (.md)';
      case 'txt':
        return 'Plain Text (.txt)';
      case 'epub':
        return 'EPUB Book (.epub)';
      case 'html':
        return 'HTML File (.html)';
    }
  });

  ngOnInit() {
    const doc = this.blockService.currentDoc();
    if (doc) {
      this.customTitle = doc.title || 'Untitled Document';
      this.respectRedactions.set(!doc.isUncensored);
      const style = doc.censorshipConfig?.redactionStyle;
      if (style) {
        this.redactionStyle.set(style);
      }
    }
  }

  ngOnDestroy() {
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
    this.removePrintFrame();
  }

  setFormat(format: ExportFormat) {
    this.selectedFormat.set(format);
  }

  setScope(scope: ExportScope) {
    this.selectedScope.set(scope);
  }

  toggleRedactions() {
    this.respectRedactions.update((v) => !v);
  }

  setRedactionStyle(style: 'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill') {
    this.redactionStyle.set(style);
  }

  onOptionChange() {}

  async executeExport() {
    this.isExporting.set(true);
    try {
      await this.exportService.exportDocument({
        format: this.selectedFormat(),
        scope: this.selectedScope(),
        respectRedactions: this.respectRedactions(),
        redactionStyle: this.redactionStyle(),
        customTitle: this.customTitle.trim() || undefined,
        includeMetadata: this.includeMetadata,
        pageOrientation: this.pageOrientation(),
        frontMatter: this.blockService.frontMatter()
      });
      setTimeout(() => {
        this.isExporting.set(false);
      }, 450);
    } catch (e) {
      console.error('Export error', e);
      this.isExporting.set(false);
    }
  }

  async copyToClipboard() {
    const text = this.previewData().content;
    const copied = await copyTextSafely(text);
    if (copied) {
      this.isCopied.set(true);
      if (this.copyTimer) clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => {
        this.isCopied.set(false);
      }, 2500);
    }
  }

  printDocument() {
    if (typeof document === 'undefined') return;
    const preview = this.previewData();
    const safeTitle = this.escapeHtml(this.customTitle || 'Document Export');
    const safeBody = this.escapeHtml(preview.content);
    const orientation = this.pageOrientation();

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <title>${safeTitle}</title>
  <style>
    @page { size: ${orientation}; margin: 15mm; }
    body { font-family: Georgia, serif; line-height: 1.6; max-width: 900px; margin: 30px auto; padding: 0 20px; color: #111; }
    h1 { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 30px; }
    pre { white-space: pre-wrap; font-family: inherit; }
    @media print { body { max-width: 100%; margin: 0; } }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  <pre>${safeBody}</pre>
</body>
</html>`;

    this.removePrintFrame();
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Ignore blocked print dialogs in restricted sandboxes
      }
    };
    iframe.srcdoc = htmlContent;
    document.body.appendChild(iframe);
    this.printFrame = iframe;
  }

  private removePrintFrame() {
    if (this.printFrame && this.printFrame.parentNode) {
      this.printFrame.parentNode.removeChild(this.printFrame);
      this.printFrame = null;
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
