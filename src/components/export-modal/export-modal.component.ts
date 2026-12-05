import { ChangeDetectionStrategy, Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ExportFormat, ExportScope, ExportService } from '../../services/export.service';
import { BlockService } from '../../services/block.service';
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
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    AlertCalloutComponent
  ],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Export Manuscript" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Client-Side Packaging"
        title="Export Manuscript"
        subtitle="Export to PDF, Markdown, Plain Text, EPUB, or HTML respecting your redactions"
        tone="elevated"
        (close)="close.emit()"
      >
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-accent-soft text-accent-text border border-accent-border flex items-center justify-center"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
      </app-ui-modal-header>

      <div class="space-y-6">
        <!-- 1. Format Selection -->
        <div>
          <label class="block text-xs font-bold text-ink-secondary uppercase tracking-wider mb-2.5">
            1. Choose Export Format
          </label>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <!-- PDF -->
            <button
              type="button"
              (click)="setFormat('pdf')"
              [class]="'ds-focus-ring p-3 rounded-ds-lg border text-left transition-all flex flex-col justify-between cursor-pointer ' +
                (selectedFormat() === 'pdf'
                  ? 'border-accent bg-accent-soft shadow-ds-xs ring-1 ring-accent/25'
                  : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-subtle/60')"
            >
              <div class="flex items-center justify-between mb-2">
                <div [class]="'w-8 h-8 rounded-ds-md flex items-center justify-center font-black text-xs ' +
                  (selectedFormat() === 'pdf' ? 'bg-red-500 text-white' : 'bg-status-danger-soft text-status-danger-text')">
                  PDF
                </div>
                @if (selectedFormat() === 'pdf') {
                  <span class="w-2 h-2 rounded-full bg-accent"></span>
                }
              </div>
              <div>
                <div class="text-xs font-bold text-ink">PDF Document</div>
                <div class="text-[10px] text-ink-muted mt-0.5">Paginated, serif print layout with redactions</div>
              </div>
            </button>

            <!-- Markdown -->
            <button
              type="button"
              (click)="setFormat('markdown')"
              [class]="'ds-focus-ring p-3 rounded-ds-lg border text-left transition-all flex flex-col justify-between cursor-pointer ' +
                (selectedFormat() === 'markdown'
                  ? 'border-accent bg-accent-soft shadow-ds-xs ring-1 ring-accent/25'
                  : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-subtle/60')"
            >
              <div class="flex items-center justify-between mb-2">
                <div [class]="'w-8 h-8 rounded-ds-md flex items-center justify-center font-black text-xs ' +
                  (selectedFormat() === 'markdown' ? 'bg-indigo-600 text-white' : 'bg-status-info-soft text-status-info-text')">
                  MD
                </div>
                @if (selectedFormat() === 'markdown') {
                  <span class="w-2 h-2 rounded-full bg-accent"></span>
                }
              </div>
              <div>
                <div class="text-xs font-bold text-ink">Markdown (.md)</div>
                <div class="text-[10px] text-ink-muted mt-0.5">CommonMark syntax, headings & block elements</div>
              </div>
            </button>

            <!-- Plain Text -->
            <button
              type="button"
              (click)="setFormat('txt')"
              [class]="'ds-focus-ring p-3 rounded-ds-lg border text-left transition-all flex flex-col justify-between cursor-pointer ' +
                (selectedFormat() === 'txt'
                  ? 'border-accent bg-accent-soft shadow-ds-xs ring-1 ring-accent/25'
                  : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-subtle/60')"
            >
              <div class="flex items-center justify-between mb-2">
                <div [class]="'w-8 h-8 rounded-ds-md flex items-center justify-center font-black text-xs ' +
                  (selectedFormat() === 'txt' ? 'bg-ink text-ink-inverse' : 'bg-subtle text-ink-secondary')">
                  TXT
                </div>
                @if (selectedFormat() === 'txt') {
                  <span class="w-2 h-2 rounded-full bg-accent"></span>
                }
              </div>
              <div>
                <div class="text-xs font-bold text-ink">Plain Text (.txt)</div>
                <div class="text-[10px] text-ink-muted mt-0.5">Clean universal text with structured redactions</div>
              </div>
            </button>

            <!-- EPUB -->
            <button
              type="button"
              (click)="setFormat('epub')"
              [class]="'ds-focus-ring p-3 rounded-ds-lg border text-left transition-all flex flex-col justify-between cursor-pointer ' +
                (selectedFormat() === 'epub'
                  ? 'border-accent bg-accent-soft shadow-ds-xs ring-1 ring-accent/25'
                  : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-subtle/60')"
            >
              <div class="flex items-center justify-between mb-2">
                <div [class]="'w-8 h-8 rounded-ds-md flex items-center justify-center font-black text-xs ' +
                  (selectedFormat() === 'epub' ? 'bg-accent text-accent-fg' : 'bg-accent-soft text-accent-text')">
                  EPUB
                </div>
                @if (selectedFormat() === 'epub') {
                  <span class="w-2 h-2 rounded-full bg-accent"></span>
                }
              </div>
              <div>
                <div class="text-xs font-bold text-ink">EPUB E-Book</div>
                <div class="text-[10px] text-ink-muted mt-0.5">E-reader package with TOC & chapters</div>
              </div>
            </button>

            <!-- HTML -->
            <button
              type="button"
              (click)="setFormat('html')"
              [class]="'ds-focus-ring p-3 rounded-ds-lg border text-left transition-all flex flex-col justify-between cursor-pointer ' +
                (selectedFormat() === 'html'
                  ? 'border-accent bg-accent-soft shadow-ds-xs ring-1 ring-accent/25'
                  : 'border-hairline bg-surface hover:border-hairline-strong hover:bg-subtle/60')"
            >
              <div class="flex items-center justify-between mb-2">
                <div [class]="'w-8 h-8 rounded-ds-md flex items-center justify-center font-black text-xs ' +
                  (selectedFormat() === 'html' ? 'bg-amber-600 text-white' : 'bg-status-warning-soft text-status-warning-text')">
                  HTML
                </div>
                @if (selectedFormat() === 'html') {
                  <span class="w-2 h-2 rounded-full bg-accent"></span>
                }
              </div>
              <div>
                <div class="text-xs font-bold text-ink">HTML Web Page</div>
                <div class="text-[10px] text-ink-muted mt-0.5">Standalone styled web document</div>
              </div>
            </button>
          </div>
        </div>

        <!-- 2. Export Scope & Options Grid -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- Scope Card -->
          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
            <label class="block text-xs font-bold text-ink-secondary uppercase tracking-wider">
              2. Export Scope
            </label>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                (click)="setScope('document')"
                [class]="'ds-focus-ring p-2.5 rounded-ds-md border text-left transition-all cursor-pointer ' +
                  (selectedScope() === 'document'
                    ? 'border-accent bg-accent-soft text-accent-text font-bold'
                    : 'border-hairline bg-elevated text-ink-secondary font-medium hover:bg-subtle')"
              >
                <div class="flex items-center gap-1.5 text-xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
                  </svg>
                  <span>Full Document</span>
                </div>
                <div class="text-[10px] text-ink-muted font-normal mt-1 tabular-nums">
                  All {{ blockService.chapters().length }} chapters ({{ blockService.wordCount() | number }}w)
                </div>
              </button>

              <button
                type="button"
                (click)="setScope('chapter')"
                [class]="'ds-focus-ring p-2.5 rounded-ds-md border text-left transition-all cursor-pointer ' +
                  (selectedScope() === 'chapter'
                    ? 'border-accent bg-accent-soft text-accent-text font-bold'
                    : 'border-hairline bg-elevated text-ink-secondary font-medium hover:bg-subtle')"
              >
                <div class="flex items-center gap-1.5 text-xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span>Current Chapter</span>
                </div>
                <div class="text-[10px] text-ink-muted font-normal mt-1 truncate">
                  {{ blockService.activeChapterTitle() || 'Active Chapter' }}
                </div>
              </button>
            </div>

            <!-- Title & Filename Customization -->
            <div class="pt-1">
              <app-ui-form-field label="Document Title in Export" forId="export-doc-title">
                <app-ui-input
                  inputId="export-doc-title"
                  size="sm"
                  [(ngModel)]="customTitle"
                  (ngModelChange)="onOptionChange()"
                  placeholder="Document Title"
                ></app-ui-input>
              </app-ui-form-field>
            </div>

            <!-- Include Header Metadata Checkbox -->
            <label class="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                [(ngModel)]="includeMetadata"
                (ngModelChange)="onOptionChange()"
                class="rounded text-accent focus:ring-accent h-3.5 w-3.5"
              />
              <span class="text-xs text-ink-secondary font-medium">Include title banner & export timestamp metadata</span>
            </label>
          </app-ui-container>

          <!-- 3. Redactions Respect Control Card -->
          <app-ui-container
            [surface]="respectRedactions() ? 'elevated' : 'surface'"
            padding="md"
            radius="lg"
            [border]="respectRedactions() ? 'strong' : 'subtle'"
            class="space-y-3"
          >
            <div class="flex items-center justify-between gap-2">
              <div>
                <label class="block text-xs font-bold text-ink uppercase tracking-wider">
                  3. Redaction Compliance
                </label>
                <div class="text-[11px] text-ink-muted mt-0.5">
                  Controls whether sensitive terms are masked
                </div>
              </div>

              <button
                type="button"
                (click)="toggleRedactions()"
                [class]="'ds-focus-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ' +
                  (respectRedactions() ? 'bg-status-warning' : 'bg-subtle border-hairline-strong')"
                role="switch"
                [attr.aria-checked]="respectRedactions()"
                title="Toggle redaction masking on or off"
              >
                <span
                  [class]="'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ' +
                    (respectRedactions() ? 'translate-x-5' : 'translate-x-0')"
                ></span>
              </button>
            </div>

            <app-ui-alert-callout
              [tone]="respectRedactions() ? 'warning' : 'neutral'"
              [compact]="true"
              [title]="respectRedactions() ? 'Redactions Respected' : 'Uncensored / Full'"
              [description]="respectRedactions() ? 'Sensitive terms obscured on export.' : 'Raw unredacted text exported.'"
            >
              <div callout-actions>
                <span class="text-[11px] font-mono tabular-nums font-bold text-ink-secondary">
                  {{ previewData().redactedCount }} masked
                </span>
              </div>
            </app-ui-alert-callout>

            @if (respectRedactions()) {
              <div class="pt-1 space-y-1.5 animate-in fade-in-50 duration-150">
                <label class="block text-[11px] font-semibold text-ink-secondary">Masking Style</label>
                <div class="grid grid-cols-3 gap-1.5">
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
          </app-ui-container>
        </div>

        <!-- 4. Live Output Preview -->
        <app-ui-container surface="surface" padding="none" radius="lg" border="subtle" class="overflow-hidden">
          <div class="px-4 py-2.5 bg-elevated border-b border-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2">
              <span class="font-bold text-ink">Export Preview:</span>
              <span class="font-mono text-[11px] text-ink-secondary bg-subtle px-2 py-0.5 rounded-ds-sm border border-hairline">
                {{ previewData().filename }}
              </span>
            </div>
            <div class="flex items-center gap-2 text-ink-muted text-[11px] font-mono tabular-nums">
              <span>{{ previewData().wordCount | number }} words</span>
              <span>·</span>
              <span class="font-semibold text-status-warning-text">{{ previewData().redactedCount }} redactions</span>
            </div>
          </div>

          <div class="p-4 max-h-56 overflow-y-auto font-mono text-xs text-ink leading-relaxed bg-canvas whitespace-pre-wrap select-all border-b border-hairline">
            {{ previewData().content }}
          </div>

          <div class="px-4 py-2 bg-surface flex items-center justify-between text-xs text-ink-secondary">
            <span class="text-[11px] text-ink-muted">Shows live preview with applied settings</span>

            <app-ui-button variant="ghost" size="xs" (click)="copyToClipboard()">
              @if (isCopied()) {
                <span class="text-status-success-text font-semibold">Copied to Clipboard</span>
              } @else {
                <span>Copy Text</span>
              }
            </app-ui-button>
          </div>
        </app-ui-container>
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start>
          <span class="w-2 h-2 rounded-full bg-status-success"></span>
          <span>Client-side generation with zero server retention</span>
        </div>

        <app-ui-button variant="ghost" size="md" (click)="close.emit()">Cancel</app-ui-button>
        <app-ui-button
          variant="secondary"
          size="md"
          title="Open browser print dialog for formatted PDF output"
          (click)="printDocument()"
        >
          Print View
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
export class ExportModalComponent implements OnInit {
  exportService = inject(ExportService);
  blockService = inject(BlockService);

  @Output() close = new EventEmitter<void>();

  selectedFormat = signal<ExportFormat>('pdf');
  selectedScope = signal<ExportScope>('document');
  respectRedactions = signal<boolean>(true);
  redactionStyle = signal<'blackout' | 'blackbar' | 'blur' | 'spoiler' | 'asterisks' | 'redact_pill'>('blackout');

  customTitle = '';
  includeMetadata = true;

  isExporting = signal<boolean>(false);
  isCopied = signal<boolean>(false);
  private copyTimer: any = null;

  previewData = computed(() => {
    return this.exportService.generatePreview({
      format: this.selectedFormat(),
      scope: this.selectedScope(),
      respectRedactions: this.respectRedactions(),
      redactionStyle: this.redactionStyle(),
      customTitle: this.customTitle.trim() || undefined,
      includeMetadata: this.includeMetadata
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
        includeMetadata: this.includeMetadata
      });
      setTimeout(() => {
        this.isExporting.set(false);
      }, 500);
    } catch (e) {
      console.error('Export error', e);
      this.isExporting.set(false);
    }
  }

  async copyToClipboard() {
    const text = this.previewData().content;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    this.isCopied.set(true);
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.isCopied.set(false);
    }, 2500);
  }

  printDocument() {
    const preview = this.previewData();
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${this.customTitle || 'Export'}</title>
        <style>
          body { font-family: Georgia, serif; line-height: 1.6; max-width: 800px; margin: 30px auto; padding: 0 20px; color: #111; }
          h1 { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 30px; }
          pre { white-space: pre-wrap; font-family: inherit; }
          @media print {
            body { max-width: 100%; margin: 0; }
          }
        </style>
      </head>
      <body>
        <h1>${this.customTitle || 'Document Export'}</h1>
        <pre>${preview.content}</pre>
        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  }
}
