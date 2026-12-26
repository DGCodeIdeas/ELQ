import { Component, ChangeDetectionStrategy, inject, signal, computed, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AiService } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { ModelService } from '../../services/model.service';
import { UsageTrackerService, ModelUsageSnapshot } from '../../services/usage-tracker.service';
import { copyTextSafely } from '../../utils/clipboard.util';
import { ModalShellComponent, ModalHeaderComponent, ModalFooterComponent, ModelPickerComponent } from '../ui';
import {
  DOCUMENT_TYPES,
  PARAPHRASE_STYLES,
  DocumentTypeDefinition,
  ParaphraseAlternative
} from '../../services/paraphrase.types';

import { computeWordDiff, WordDiffToken } from '../../utils/word-diff.util';

@Component({
  selector: 'app-paraphrase-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatProgressSpinnerModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ModelPickerComponent
  ],
  styles: [`
    .pm-stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .pm-model-select-box {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      border: none;
      font-size: 0.75rem;
    }
    .pm-model-select {
      border: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-weight: 600;
      font-size: 0.75rem;
      outline: none;
      cursor: pointer;
    }
    .pm-controls-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: none;
    }
    @media (max-width: 768px) {
      .pm-controls-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 640px) {
      .pm-controls-grid {
        padding: 12px;
        gap: 12px;
      }
      .pm-model-select-box {
        width: 100%;
        min-height: 44px;
      }
      .pm-model-select {
        width: 100%;
        font-size: 16px;
        min-height: 40px;
      }
    }
    .pm-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .pm-label-meta {
      font-size: 0.71875rem;
      font-weight: 500;
      color: var(--ds-accent-text);
    }
    .pm-desc {
      margin: 6px 0 0;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      line-height: 1.45;
    }
    .pm-context-card {
      padding: 14px 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pm-context-card--active {
      background-color: var(--ds-accent-soft);
    }
    .pm-context-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .pm-context-snapshot {
      padding: 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: none;
      font-family: var(--eloqui-font-serif);
      font-size: 0.875rem;
      line-height: 1.65;
    }
    .pm-highlight-target {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
      padding: 1px 6px;
      border-radius: var(--ds-radius-sm);
      border: none;
    }
    .pm-action-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .pm-alt-card {
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .pm-alt-card:hover {
      box-shadow: var(--ds-shadow-xs);
    }
    .pm-alt-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.78125rem;
    }
    .pm-alt-prose {
      padding: 14px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: none;
      font-family: var(--eloqui-font-serif);
      font-size: 0.9375rem;
      line-height: 1.7;
      color: var(--ds-text-primary);
    }
    .pm-diff-add {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
      padding: 1px 4px;
      border-radius: 4px;
      font-weight: 600;
    }
    .pm-diff-rem {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
      text-decoration: line-through;
      padding: 1px 4px;
      border-radius: 4px;
    }
    .pm-alt-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 6px;
      border: none;
    }
    .pm-empty-card {
      padding: 32px 20px;
      text-align: center;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-subtle);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="AI Paraphrasing and Style Transformer" (close)="close.emit()">
      <app-ui-modal-header
        title="AI Paraphrasing & Style Transformer"
        [eyebrow]="detectedScope() + (isMatureRegister() ? ' · Mature 18+ Unfiltered' : '')"
        [subtitle]="useSurroundingContext() ? 'Context-aware alternatives matched to your surrounding prose & register' : 'Standalone rewrites focused strictly on the selected text in isolation'"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">auto_fix_high</mat-icon>
        </div>

        <div modal-header-actions style="display: flex; align-items: center; gap: 8px;">
          <app-ui-model-picker
            label="Model"
            [taskRole]="'paraphraseModelId'"
            [modelId]="modelService.taskRoles().paraphraseModelId"
            (modelIdChange)="onModelChange($event)"
            ariaLabel="Paraphrase AI model"
          ></app-ui-model-picker>

          @if (hasReplaced()) {
            <button matButton="tonal" type="button" (click)="onUndo()">
              <mat-icon fontSet="material-symbols-rounded">undo</mat-icon>
              <span>Undo Replacement</span>
            </button>
          }
        </div>
      </app-ui-modal-header>

      <div class="pm-stack">
        <!-- Register & Style Controls -->
        <div class="pm-controls-grid">
          <div>
            <div class="pm-label-row">
              <span>Document Register</span>
              <span class="pm-label-meta">{{ selectedDocDef()?.category }}</span>
            </div>
            <select [ngModel]="currentDocType()" (ngModelChange)="onDocumentTypeChange($event)" class="m3-select-input">
              <optgroup label="Fiction & Creative">
                @for (dt of getDocTypesByCategory('Fiction & Creative'); track dt.id) {
                  <option [value]="dt.id">{{ dt.name }}</option>
                }
              </optgroup>
              <optgroup label="Academic & Research">
                @for (dt of getDocTypesByCategory('Academic & Research'); track dt.id) {
                  <option [value]="dt.id">{{ dt.name }}</option>
                }
              </optgroup>
              <optgroup label="Legal & Regulatory">
                @for (dt of getDocTypesByCategory('Legal & Regulatory'); track dt.id) {
                  <option [value]="dt.id">{{ dt.name }}</option>
                }
              </optgroup>
              <optgroup label="Professional & Business">
                @for (dt of getDocTypesByCategory('Professional & Business'); track dt.id) {
                  <option [value]="dt.id">{{ dt.name }}</option>
                }
              </optgroup>
              <optgroup label="Specialized & Media">
                @for (dt of getDocTypesByCategory('Specialized & Media'); track dt.id) {
                  <option [value]="dt.id">{{ dt.name }}</option>
                }
              </optgroup>
            </select>
            <p class="pm-desc">{{ selectedDocDef()?.description }}</p>
          </div>

          <div>
            <div class="pm-label-row">
              <span>Paraphrase Style</span>
              <span class="pm-label-meta">{{ selectedStyleDef()?.badge }}</span>
            </div>
            <select [ngModel]="currentStyle()" (ngModelChange)="onStyleChange($event)" class="m3-select-input">
              @for (style of styles; track style.id) {
                <option [value]="style.id">{{ style.name }}</option>
              }
            </select>
            <p class="pm-desc">{{ selectedStyleDef()?.description }}</p>
          </div>
        </div>

        <!-- Surrounding Context Banner -->
        <div class="pm-context-card" [class.pm-context-card--active]="useSurroundingContext()">
          <div class="pm-context-row">
            <div style="font-size: 0.8125rem;">
              <strong>Surrounding Context:</strong>
              <span style="margin-left: 6px; color: var(--ds-text-secondary);">
                {{ useSurroundingContext() ? 'Harmonized with surrounding prose' : 'Standalone isolation' }}
                @if (useSurroundingContext() && hasSurroundingContext()) {
                  · {{ (contextBefore.length + contextAfter.length) || surroundingContext.length }} chars
                }
              </span>
            </div>

            <div style="display: flex; align-items: center; gap: 12px;">
              @if (useSurroundingContext()) {
                <button mat-button type="button" (click)="showContextViewer.set(!showContextViewer())">
                  {{ showContextViewer() ? 'Hide Context' : 'Inspect Context' }}
                </button>
              }
              <mat-slide-toggle [checked]="useSurroundingContext()" (change)="toggleSurroundingContext()">
                {{ useSurroundingContext() ? 'Context ON' : 'Context OFF' }}
              </mat-slide-toggle>
            </div>
          </div>

          @if (useSurroundingContext() && showContextViewer()) {
            <div class="pm-context-snapshot">
              <span style="color: var(--ds-text-muted);">{{ contextBefore ? '…' + contextBefore.slice(-250) : '(Start of section)' }} </span>
              <span class="pm-highlight-target">{{ editableText() }}</span>
              <span style="color: var(--ds-text-muted);"> {{ contextAfter ? contextAfter.slice(0, 250) + '…' : '(End of section)' }}</span>
            </div>
          }
        </div>

        <!-- Source Text & Custom Guidance -->
        <div class="m3-field-group">
          <div class="pm-label-row">
            <span>Selected Text · {{ textWordCount() }} words, {{ editableText().length }} chars</span>
            <button mat-button type="button" (click)="showCustomGuidance.set(!showCustomGuidance())">
              {{ showCustomGuidance() ? 'Hide Custom Guidance' : '+ Add Custom Direction' }}
            </button>
          </div>

          <textarea
            [ngModel]="editableText()"
            (ngModelChange)="editableText.set($event)"
            rows="2"
            class="m3-textarea-input"
            style="font-family: var(--eloqui-font-serif); font-size: 0.9375rem;"
            placeholder="Type or select text to paraphrase..."
          ></textarea>

          @if (showCustomGuidance()) {
            <input
              type="text"
              [ngModel]="customInstruction()"
              (ngModelChange)="customInstruction.set($event)"
              placeholder="Custom instruction (e.g., 'Make it more cynical', 'Adopt Victorian cadence')..."
              class="m3-text-input"
            />
          }

          <div class="pm-action-bar" style="flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px;">
              <button
                matButton="tonal"
                type="button"
                (click)="showDiffMode.set(!showDiffMode())"
              >
                Diff: {{ showDiffMode() ? 'ON' : 'OFF' }}
              </button>
              <button mat-button type="button" (click)="runQuickPreset('concise', 'Improve clarity and tighten rhythm')" [disabled]="isLoading() || !editableText().trim()">
                Improve
              </button>
              <button mat-button type="button" (click)="runQuickPreset('vivid', 'Make prose naturally human, expressive, and sensory')" [disabled]="isLoading() || !editableText().trim()">
                Humanize
              </button>
              <button mat-button type="button" (click)="runQuickPreset('concise', 'Make noticeably shorter and punchier while keeping essential meaning')" [disabled]="isLoading() || !editableText().trim()">
                Shorter
              </button>
              <button mat-button type="button" (click)="runQuickPreset('natural', 'Fix grammar, spelling, and awkward syntax with minimal voice changes')" [disabled]="isLoading() || !editableText().trim()">
                Fix Grammar
              </button>
            </div>

            <button
              mat-flat-button
              color="primary"
              type="button"
              (click)="generateAlternatives()"
              [disabled]="isLoading() || !editableText().trim()"
            >
              @if (isLoading()) {
                <span>Synthesizing Alternatives...</span>
              } @else {
                <span>Generate Alternatives</span>
              }
            </button>
          </div>
        </div>

        <!-- Alternatives List -->
        <div class="pm-stack" style="gap: 12px;">
          <div class="pm-label-row" style="flex-wrap: wrap;">
            <span>AI Suggested Alternatives ({{ alternatives().length }})</span>
            <span style="display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; font-weight: 400; color: var(--ds-text-muted);">
              @if (lastGeneratedRegister()) {
                <span>
                  Tuned for: <strong style="color: var(--ds-text-primary);">{{ lastGeneratedRegister() }}</strong>
                </span>
              }
              @if (lastUsage(); as u) {
                <span class="eloqui-mono eloqui-tabular" style="font-size: 0.71875rem; color: var(--ds-text-secondary);" [title]="usageTooltip(u)">
                  · {{ u.modelName || lastModelUsed() || u.modelId }} · {{ usageTracker.formatCompactUsage(u) }}
                </span>
              }
            </span>
          </div>

          @if (isLoading()) {
            <div class="pm-empty-card">
              <mat-spinner [diameter]="28" strokeWidth="3"></mat-spinner>
              <span class="m3-body-text">Synthesizing register-tuned alternatives...</span>
            </div>
          } @else if (errorMessage()) {
            <div class="pm-empty-card" style="background-color: var(--ds-danger-soft); color: var(--ds-danger-text);">
              <mat-icon fontSet="material-symbols-rounded">error_outline</mat-icon>
              <strong>Paraphrase Failed</strong>
              <p class="m3-body-text" style="max-width: 420px; color: var(--ds-danger-text);">{{ errorMessage() }}</p>
              <button matButton="tonal" type="button" (click)="generateAlternatives()">
                <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
                <span>Retry Paraphrase</span>
              </button>
            </div>
          } @else if (alternatives().length === 0) {
            <div class="pm-empty-card">
              <mat-icon fontSet="material-symbols-rounded" style="color: var(--ds-accent-text);">auto_awesome</mat-icon>
              <strong>No alternatives generated yet</strong>
              <p class="m3-body-text" style="max-width: 380px;">
                Select your desired document type and paraphrasing style above, then click Generate Alternatives.
              </p>
            </div>
          } @else {
            @for (alt of alternatives(); track alt.text) {
              <div class="pm-alt-card">
                <div class="pm-alt-head">
                  <div>
                    <strong style="color: var(--ds-accent-text);">{{ alt.label || 'Natural Flow' }}</strong>
                    @if (alt.tone) {
                      <span style="color: var(--ds-text-muted); margin-left: 8px; font-style: italic;">· {{ alt.tone }}</span>
                    }
                  </div>
                  <span class="eloqui-mono" style="color: var(--ds-success-text); font-weight: 600;">
                    {{ alt.fitScore || 96 }}% Fit
                  </span>
                </div>

                <div class="pm-alt-prose">
                  @if (showDiffMode()) {
                    @for (token of getDiff(editableText(), alt.text); track $index) {
                      @if (token.type === 'added') {
                        <span class="pm-diff-add">{{ token.text }}</span>
                      } @else if (token.type === 'removed') {
                        <span class="pm-diff-rem">{{ token.text }}</span>
                      } @else {
                        <span>{{ token.text }}</span>
                      }
                      <span> </span>
                    }
                  } @else {
                    {{ alt.text }}
                  }
                </div>

                @if (alt.explanation) {
                  <p class="m3-body-text" style="font-size: 0.78125rem;">
                    <strong>Rationale:</strong> {{ alt.explanation }}
                  </p>
                }

                @if (previewContextForAlt() === alt.text) {
                  <div class="pm-context-snapshot">
                    <div class="m3-section-label">Full Passage Flow Preview</div>
                    <span style="color: var(--ds-text-muted);">{{ getContextExcerptBefore() }}</span>
                    <span class="pm-highlight-target">{{ alt.text }}</span>
                    <span style="color: var(--ds-text-muted);">{{ getContextExcerptAfter() }}</span>
                  </div>
                }

                <div class="pm-alt-actions">
                  <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px;">
                    <button matButton="tonal" type="button" (click)="toggleContextPreview(alt.text)">
                      {{ previewContextForAlt() === alt.text ? 'Hide Flow' : 'Flow in Context' }}
                    </button>
                    <button matButton="tonal" type="button" (click)="copyAlternative(alt.text)">
                      {{ copiedText() === alt.text ? 'Copied!' : 'Copy' }}
                    </button>
                    <button matButton="tonal" type="button" (click)="onInsertBelow(alt.text)">
                      Insert Below
                    </button>
                    <button matButton="tonal" type="button" (click)="onStageDiff(alt.text)">
                      Stage Diff
                    </button>
                  </div>

                  <button mat-flat-button color="primary" type="button" (click)="onReplace(alt.text)">
                    Replace Selection
                  </button>
                </div>
              </div>
            }
          }
        </div>
      </div>

      <app-ui-modal-footer align="between">
        <span footer-start>Shortcut: <strong>Ctrl+Shift+P</strong> to paraphrase selection</span>
        <button matButton="tonal" type="button" (click)="close.emit()">Done</button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ParaphraseModalComponent implements OnInit, OnChanges {
  aiService = inject(AiService);
  blockService = inject(BlockService);
  modelService = inject(ModelService);

  @Input() selectedText = '';
  @Input() surroundingContext = '';
  @Input() contextBefore = '';
  @Input() contextAfter = '';
  @Input() initialDocumentType?: string;
  @Input() initialStyle = 'natural';
  @Input() initialUseSurroundingContext?: boolean;

  @Output() close = new EventEmitter<void>();
  @Output() replace = new EventEmitter<string>();
  @Output() stageChange = new EventEmitter<string>();
  @Output() insertBelow = new EventEmitter<string>();
  @Output() undo = new EventEmitter<void>();

  docTypes = DOCUMENT_TYPES;
  styles = PARAPHRASE_STYLES;

  editableText = signal<string>('');
  currentDocType = signal<string>('novel_sfw');
  currentStyle = signal<string>('natural');
  customInstruction = signal<string>('');
  showCustomGuidance = signal<boolean>(false);
  showDiffMode = signal<boolean>(false);
  showContextViewer = signal<boolean>(false);
  previewContextForAlt = signal<string | null>(null);
  useSurroundingContext = signal<boolean>(true);

  isLoading = signal<boolean>(false);
  errorMessage = signal<string>('');
  alternatives = signal<ParaphraseAlternative[]>([]);
  lastGeneratedRegister = signal<string>('');
  hasReplaced = signal<boolean>(false);
  originalReplacedText = signal<string>('');
  copiedText = signal<string | null>(null);

  selectedDocDef = computed(() => {
    return this.docTypes.find(d => d.id === this.currentDocType()) || this.docTypes[0];
  });

  selectedStyleDef = computed(() => {
    return this.styles.find(s => s.id === this.currentStyle()) || this.styles[0];
  });

  isMatureRegister = computed(() => {
    return this.currentDocType() === 'novel_nsfw';
  });

  textWordCount = computed(() => {
    const txt = this.editableText().trim();
    if (!txt) return 0;
    return txt.split(/\s+/).length;
  });

  detectedScope = computed<'Word' | 'Sentence' | 'Paragraph'>(() => {
    const count = this.textWordCount();
    if (count <= 1) return 'Word';
    if (count <= 32) return 'Sentence';
    return 'Paragraph';
  });

  hasSurroundingContext = computed(() => {
    return !!(this.contextBefore || this.contextAfter || (this.surroundingContext && this.surroundingContext !== this.selectedText));
  });

  ngOnInit() {
    this.initFromInputs();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['selectedText'] && changes['selectedText'].currentValue) {
      this.initFromInputs();
    }
  }

  usageTracker = inject(UsageTrackerService);
  lastUsage = signal<ModelUsageSnapshot | null>(null);
  lastModelUsed = signal<string>('');

  usageTooltip(u: ModelUsageSnapshot): string {
    const parts = [
      u.modelName || u.modelId,
      `${u.promptTokens} in / ${u.completionTokens} out`,
      u.reasoningTokens > 0 ? `${u.reasoningTokens} thinking` : ''
    ].filter(Boolean);
    return parts.join(' · ');
  }

  private initFromInputs() {
    const raw = this.selectedText || '';
    this.editableText.set(raw);
    this.lastUsage.set(null);
    this.lastModelUsed.set('');

    const docType = this.initialDocumentType || this.blockService.documentType() || 'novel_sfw';
    this.currentDocType.set(docType);
    this.currentStyle.set(this.initialStyle || 'natural');

    const savedPref = typeof localStorage !== 'undefined' ? localStorage.getItem('novelist_paraphrase_use_context') : null;
    if (this.initialUseSurroundingContext !== undefined) {
      this.useSurroundingContext.set(this.initialUseSurroundingContext);
    } else if (savedPref !== null) {
      this.useSurroundingContext.set(savedPref !== 'false');
    }

    if (raw.trim().length > 0) {
      this.generateAlternatives();
    }
  }

  toggleSurroundingContext() {
    const newVal = !this.useSurroundingContext();
    this.useSurroundingContext.set(newVal);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('novelist_paraphrase_use_context', String(newVal));
      }
    } catch {}
    if (this.editableText().trim()) {
      this.generateAlternatives();
    }
  }

  getDocTypesByCategory(category: string): DocumentTypeDefinition[] {
    return this.docTypes.filter(d => d.category === category);
  }

  onDocumentTypeChange(type: string) {
    this.currentDocType.set(type);
    this.blockService.setDocumentType(type);
    this.generateAlternatives();
  }

  onStyleChange(style: string) {
    this.currentStyle.set(style);
    this.generateAlternatives();
  }

  onModelChange(newModelId: string) {
    this.modelService.applyModelSelection('paraphraseModelId', newModelId);
    if (this.editableText().trim()) {
      this.generateAlternatives();
    }
  }

  runQuickPreset(styleId: string, direction: string) {
    this.currentStyle.set(styleId);
    this.customInstruction.set(direction);
    this.showCustomGuidance.set(true);
    this.showDiffMode.set(true);
    if (this.editableText().trim()) {
      void this.generateAlternatives();
    }
  }

  async generateAlternatives() {
    const text = this.editableText().trim();
    if (!text) return;

    this.errorMessage.set('');
    this.isLoading.set(true);
    const docDef = this.selectedDocDef();
    const contextTag = this.useSurroundingContext() ? 'Context-Aware' : 'Standalone';
    this.lastGeneratedRegister.set(docDef ? `${docDef.name} (${this.selectedStyleDef()?.name}) · ${contextTag}` : '');

    try {
      const resp = await this.aiService.paraphraseText({
        text,
        selectionType: this.detectedScope().toLowerCase() as any,
        documentType: this.currentDocType(),
        style: this.currentStyle(),
        customInstruction: this.customInstruction(),
        surroundingContext: this.useSurroundingContext() ? this.surroundingContext : undefined,
        contextBefore: this.useSurroundingContext() ? this.contextBefore : undefined,
        contextAfter: this.useSurroundingContext() ? this.contextAfter : undefined,
        useSurroundingContext: this.useSurroundingContext(),
        isDocUncensored: this.blockService.isUncensored() || this.isMatureRegister()
      });

      this.alternatives.set(resp.alternatives || []);
      this.lastUsage.set(resp.usage || null);
      this.lastModelUsed.set(resp.modelUsed || '');
    } catch (err: any) {
      console.error('Failed to generate alternatives:', err);
      this.alternatives.set([]);
      this.errorMessage.set(err?.message || 'Unable to generate alternatives.');
    } finally {
      this.isLoading.set(false);
    }
  }

  getContextExcerptBefore(): string {
    const raw = this.contextBefore || '';
    if (!raw) return '';
    const slice = raw.slice(-120);
    return raw.length > 120 ? `…${slice}` : slice;
  }

  getContextExcerptAfter(): string {
    const raw = this.contextAfter || '';
    if (!raw) return '';
    const slice = raw.slice(0, 120);
    return raw.length > 120 ? `${slice}…` : slice;
  }

  toggleContextPreview(altText: string) {
    if (this.previewContextForAlt() === altText) {
      this.previewContextForAlt.set(null);
    } else {
      this.previewContextForAlt.set(altText);
    }
  }

  onReplace(newText: string) {
    this.originalReplacedText.set(this.editableText());
    this.hasReplaced.set(true);
    this.replace.emit(newText);
    this.editableText.set(newText);
  }

  onInsertBelow(newText: string) {
    this.insertBelow.emit(newText);
  }

  onStageDiff(newText: string) {
    this.stageChange.emit(newText);
    this.close.emit();
  }

  onUndo() {
    const prev = this.originalReplacedText();
    if (prev) {
      this.replace.emit(prev);
      this.editableText.set(prev);
      this.hasReplaced.set(false);
    }
    this.undo.emit();
  }

  async copyAlternative(text: string) {
    const copied = await copyTextSafely(text);
    if (copied) {
      this.copiedText.set(text);
      setTimeout(() => {
        if (this.copiedText() === text) {
          this.copiedText.set(null);
        }
      }, 2000);
    }
  }

  getDiff(original: string, modified: string): WordDiffToken[] {
    return computeWordDiff(original, modified);
  }
}
