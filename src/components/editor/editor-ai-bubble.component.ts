import { AfterViewInit, Component, ChangeDetectionStrategy, ElementRef, OnDestroy, ViewChild, inject, signal, input, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AiService, Suggestion } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { ModelService } from '../../services/model.service';
import { SegmentedTabsComponent, UiSegmentedTab, ModelPickerComponent } from '../ui';

export type AssistTab = 'grammar' | 'style' | 'prompt';
export type StylePreset = 'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue';

@Component({
  selector: 'app-editor-ai-bubble',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, SegmentedTabsComponent, ModelPickerComponent],
  styles: [`
    .ai-bubble {
      position: fixed;
      z-index: 70;
      width: 400px;
      max-width: 94vw;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      border: none;
      border-radius: var(--ds-radius-xl);
      box-shadow: var(--ds-shadow-modal);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .ai-bubble-header {
      padding: 10px 14px;
      background-color: var(--ds-bg-elevated);
      border-bottom: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .ai-bubble-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.78125rem;
      font-weight: 700;
      color: var(--ds-accent-text);
    }
    .ai-bubble-tabs {
      padding: 8px 12px;
      background-color: var(--ds-bg-elevated);
      border-bottom: none;
    }
    .ai-bubble-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ai-bubble-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.75rem;
      color: var(--ds-text-secondary);
    }
    .ai-bubble-result {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      border: none;
      font-size: 0.8125rem;
      line-height: 1.55;
      max-height: 180px;
      overflow-y: auto;
      color: var(--ds-text-primary);
    }
    .ai-bubble-suggestions {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 140px;
      overflow-y: auto;
    }
    .ai-bubble-sugg-row {
      padding: 8px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent-soft);
      border: none;
      font-size: 0.75rem;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .ai-bubble-presets {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .ai-bubble-preset-btn {
      padding: 7px 6px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-secondary);
      font-size: 0.75rem;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .ai-bubble-preset-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .ai-bubble-preset-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .ai-bubble-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ai-bubble-chip {
      padding: 4px 9px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.6875rem;
      cursor: pointer;
    }
    .ai-bubble-chip:hover {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .ai-bubble-footer {
      padding: 10px 14px;
      background-color: var(--ds-bg-elevated);
      border-top: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
  `],
  template: `
    <div #bubbleRoot class="ai-bubble" [style.top.px]="top()" [style.left.px]="adjustedLeft()">
      <div class="ai-bubble-header">
        <div class="ai-bubble-title-group">
          <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
          <span>AI Assist</span>
          @if (selectedWordCount() > 0) {
            <span class="eloqui-mono" style="color: var(--ds-text-muted); font-weight: 500;">
              · {{ selectedWordCount() }}w
            </span>
          }
        </div>
        <div style="display: flex; align-items: center; gap: 4px;">
          <app-ui-model-picker
            label=""
            [compact]="true"
            [modelId]="activeRoleModelId()"
            (modelIdChange)="onBubbleModelChange($event)"
            ariaLabel="AI Assist model"
          ></app-ui-model-picker>
          <button mat-icon-button type="button" (click)="close.emit()" title="Close" aria-label="Close AI Assist">
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
          </button>
        </div>
      </div>

      <div class="ai-bubble-tabs">
        <app-ui-segmented-tabs
          [tabs]="assistTabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="sm"
          ariaLabel="AI assist mode"
          (activeIdChange)="setAssistTab($event)"
        ></app-ui-segmented-tabs>
      </div>

      @if (errorMessage()) {
        <div style="margin: 10px 14px 0; padding: 8px 10px; border-radius: var(--ds-radius-md); background-color: var(--ds-danger-soft); color: var(--ds-danger-text); font-size: 0.75rem;">
          {{ errorMessage() }}
        </div>
      }

      @if (activeTab() === 'grammar') {
        <div class="ai-bubble-body">
          <div class="ai-bubble-row">
            <span>Proofreads spelling, punctuation, and clarity.</span>
            <button mat-flat-button color="primary" type="button" (click)="runGrammarCheck()" [disabled]="isLoading()">
              {{ isLoading() ? 'Checking...' : 'Check Text' }}
            </button>
          </div>

          @if (grammarResult()) {
            <div class="ai-bubble-result">{{ grammarResult() }}</div>
            @if (grammarSuggestions().length > 0) {
              <div class="ai-bubble-suggestions custom-scrollbar">
                @for (s of grammarSuggestions(); track $index) {
                  <div class="ai-bubble-sugg-row">
                    <div>
                      <span style="text-decoration: line-through; color: var(--ds-danger-text); margin-right: 6px;">{{ s.original }}</span>
                      <span style="font-weight: 600; color: var(--ds-success-text);">→ {{ s.suggestion }}</span>
                      <div style="font-size: 0.6875rem; color: var(--ds-text-muted); margin-top: 2px;">{{ s.explanation }}</div>
                    </div>
                    <span style="font-size: 0.6875rem; font-weight: 600; color: var(--ds-accent-text);">{{ s.type }}</span>
                  </div>
                }
              </div>
            }
          }
        </div>
      }

      @if (activeTab() === 'style') {
        <div class="ai-bubble-body">
          <div class="m3-section-label">Style Register</div>
          <div class="ai-bubble-presets">
            @for (preset of stylePresets; track preset.id) {
              <button
                type="button"
                (click)="selectedPreset.set(preset.id)"
                class="ds-focus-ring ai-bubble-preset-btn"
                [class.ai-bubble-preset-btn--active]="selectedPreset() === preset.id"
              >
                {{ preset.label }}
              </button>
            }
          </div>

          <button mat-flat-button color="primary" type="button" (click)="runStylePolish()" [disabled]="isLoading()">
            {{ isLoading() ? 'Polishing...' : 'Polish Prose (' + selectedPreset() + ')' }}
          </button>

          @if (styleResult()) {
            <div class="ai-bubble-result">{{ styleResult() }}</div>
            @if (styleExplanation()) {
              <p class="m3-body-text" style="font-size: 0.71875rem; font-style: italic;">"{{ styleExplanation() }}"</p>
            }
          }
        </div>
      }

      @if (activeTab() === 'prompt') {
        <div class="ai-bubble-body">
          <div class="m3-field-group">
            <label class="m3-field-label">Prompt Instruction</label>
            <textarea
              [(ngModel)]="promptInput"
              placeholder="e.g. Continue the scene with high tension, describe the setting in rich detail..."
              rows="2"
              class="m3-textarea-input"
              style="resize: none;"
            ></textarea>
          </div>

          <div class="ai-bubble-chips">
            @for (chip of quickPrompts; track chip) {
              <button type="button" (click)="promptInput = chip" class="ai-bubble-chip">
                + {{ chip }}
              </button>
            }
          </div>

          <button
            mat-flat-button
            color="primary"
            type="button"
            (click)="runGenerate()"
            [disabled]="isLoading() || (!promptInput.trim() && !text())"
          >
            {{ isLoading() ? 'Generating...' : 'Generate Prose' }}
          </button>

          @if (generateResult()) {
            <div class="ai-bubble-result">{{ generateResult() }}</div>
          }
        </div>
      }

      @if (currentOutput()) {
        <div class="ai-bubble-footer">
          <button mat-button type="button" (click)="copyToClipboard()">
            {{ copied() ? 'Copied!' : 'Copy' }}
          </button>

          <div style="display: flex; align-items: center; gap: 6px;">
            <button matButton="tonal" type="button" (click)="insertBelow()">
              Insert Below
            </button>
            <button mat-flat-button color="primary" type="button" (click)="applyReplacement()">
              Apply
            </button>
          </div>
        </div>
      }
    </div>
  `
})
export class EditorAiBubbleComponent implements AfterViewInit, OnDestroy {
  aiService = inject(AiService);
  blockService = inject(BlockService);
  modelService = inject(ModelService);

  @ViewChild('bubbleRoot') bubbleRootEl?: ElementRef<HTMLDivElement>;

  text = input<string>('');
  contextBefore = input<string>('');
  contextAfter = input<string>('');
  top = input<number>(100);
  left = input<number>(100);

  ngAfterViewInit() {
    if (typeof document !== 'undefined' && this.bubbleRootEl?.nativeElement) {
      const el = this.bubbleRootEl.nativeElement;
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
    }
  }

  ngOnDestroy() {
    if (this.bubbleRootEl?.nativeElement?.parentElement === document.body) {
      this.bubbleRootEl.nativeElement.remove();
    }
  }

  close = output<void>();
  applyText = output<string>();
  insertBelowText = output<string>();

  activeTab = signal<AssistTab>('grammar');
  isLoading = signal<boolean>(false);
  copied = signal<boolean>(false);
  errorMessage = signal<string>('');

  grammarResult = signal<string>('');
  grammarSuggestions = signal<Suggestion[]>([]);
  styleResult = signal<string>('');
  styleExplanation = signal<string>('');
  generateResult = signal<string>('');

  selectedPreset = signal<StylePreset>('vivid');
  promptInput = '';

  readonly assistTabs: UiSegmentedTab[] = [
    { id: 'grammar', label: 'Grammar' },
    { id: 'style', label: 'Style' },
    { id: 'prompt', label: 'Generate' }
  ];

  stylePresets = [
    { id: 'vivid' as StylePreset, label: 'Vivid' },
    { id: 'concise' as StylePreset, label: 'Concise' },
    { id: 'dramatic' as StylePreset, label: 'Dramatic' },
    { id: 'poetic' as StylePreset, label: 'Poetic' },
    { id: 'academic' as StylePreset, label: 'Academic' },
    { id: 'dialogue' as StylePreset, label: 'Dialogue' }
  ];

  quickPrompts = [
    'Continue with suspense',
    'Add sensory imagery',
    'Show internal conflict',
    'Tighten pacing',
    'Expand dialogue'
  ];

  selectedWordCount = computed(() => {
    const t = this.text().trim();
    return t ? t.split(/\s+/).filter(Boolean).length : 0;
  });

  adjustedLeft = computed(() => {
    const l = this.left();
    const maxWidth = 400;
    if (typeof window !== 'undefined') {
      const screenWidth = window.innerWidth;
      if (l + maxWidth > screenWidth - 20) {
        return Math.max(10, screenWidth - maxWidth - 20);
      }
    }
    return Math.max(10, l);
  });

  currentOutput = computed(() => {
    const tab = this.activeTab();
    if (tab === 'grammar') return this.grammarResult();
    if (tab === 'style') return this.styleResult();
    return this.generateResult();
  });

  activeRoleModelId = computed(() => {
    const roles = this.modelService.taskRoles();
    const tab = this.activeTab();
    if (tab === 'grammar') return roles.grammarModelId;
    if (tab === 'style') return roles.paraphraseModelId;
    return roles.draftingModelId;
  });

  onBubbleModelChange(newModelId: string) {
    const tab = this.activeTab();
    const key = tab === 'grammar' ? 'grammarModelId' : tab === 'style' ? 'paraphraseModelId' : 'draftingModelId';
    this.modelService.setTaskRole(key, newModelId);
  }

  setAssistTab(tab: string) {
    if (tab === 'grammar' || tab === 'style' || tab === 'prompt') {
      this.activeTab.set(tab);
      this.errorMessage.set('');
    }
  }

  async runGrammarCheck() {
    const target = (this.text() || this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ')).trim().slice(0, 1000);
    if (!target) {
      this.errorMessage.set('Select text or write a passage first.');
      return;
    }
    this.errorMessage.set('');
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'grammar',
        text: target,
        contextBefore: this.contextBefore(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (!res.ok) {
        this.errorMessage.set(res.error || 'Grammar check failed.');
        return;
      }
      this.grammarResult.set(res.correctedText || '');
      this.grammarSuggestions.set(res.suggestions || []);
    } finally {
      this.isLoading.set(false);
    }
  }

  async runStylePolish() {
    const target = (this.text() || this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ')).trim().slice(0, 1000);
    if (!target) {
      this.errorMessage.set('Select text or write a passage first.');
      return;
    }
    this.errorMessage.set('');
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'style',
        text: target,
        stylePreset: this.selectedPreset(),
        contextBefore: this.contextBefore(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (!res.ok) {
        this.errorMessage.set(res.error || 'Style polish failed.');
        return;
      }
      this.styleResult.set(res.styledText || '');
      this.styleExplanation.set(res.explanation || '');
    } finally {
      this.isLoading.set(false);
    }
  }

  async runGenerate() {
    this.errorMessage.set('');
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'generate',
        text: this.text(),
        prompt: this.promptInput || 'Continue the scene with compelling narrative momentum',
        contextBefore: this.contextBefore() || this.text(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (!res.ok) {
        this.errorMessage.set(res.error || 'Prose generation failed.');
        return;
      }
      this.generateResult.set(res.generatedText || '');
    } finally {
      this.isLoading.set(false);
    }
  }

  applyReplacement() {
    const output = this.currentOutput();
    if (output) {
      this.applyText.emit(output);
      this.close.emit();
    }
  }

  insertBelow() {
    const output = this.currentOutput();
    if (output) {
      this.insertBelowText.emit(output);
      this.close.emit();
    }
  }

  copyToClipboard() {
    const output = this.currentOutput();
    if (output && typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(output);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    }
  }
}
