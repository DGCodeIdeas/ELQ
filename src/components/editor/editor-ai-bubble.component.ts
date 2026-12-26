import { AfterViewInit, Component, ChangeDetectionStrategy, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal, input, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AiService } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { ModelService } from '../../services/model.service';
import { UsageTrackerService, ModelUsageSnapshot } from '../../services/usage-tracker.service';
import { CustomPrompt, ShortcutsService } from '../../services/shortcuts.service';
import { ManuscriptMemoryService } from '../../services/manuscript-memory.service';
import { DOCUMENT_TYPES, PARAPHRASE_STYLES } from '../../services/paraphrase.types';
import { copyTextSafely } from '../../utils/clipboard.util';
import { computeInlineChangedDiff, WordDiffToken } from '../../utils/word-diff.util';
import { ModelPickerComponent } from '../ui';

type RewriteActionId =
  | 'improve'
  | 'humanize'
  | 'shorter'
  | 'longer'
  | 'simplify'
  | 'grammar'
  | 'summarize'
  | 'tone'
  | 'translate'
  | 'custom';

interface VariantCard {
  id: string;
  text: string;
  tokens: WordDiffToken[];
}

const TONE_OPTIONS = [
  'Friendly',
  'Professional',
  'Confident',
  'Casual',
  'Empathetic',
  'Concise',
  'Dramatic',
  'Poetic',
  'Academic'
];

const LANGUAGE_OPTIONS = [
  'Spanish',
  'French',
  'German',
  'Italian',
  'Portuguese',
  'Japanese',
  'Korean',
  'Arabic',
  'Hindi'
];

@Component({
  selector: 'app-editor-ai-bubble',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, ModelPickerComponent],
  styles: [`
    .ai-popover {
      position: fixed;
      z-index: 75;
      width: 650px;
      max-width: calc(100vw - 24px);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      border-radius: var(--ds-radius-xl);
      box-shadow: var(--ds-shadow-modal);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      animation: aiPopIn 160ms cubic-bezier(0.16, 1, 0.3, 1);
      transform-origin: top left;
    }
    @keyframes aiPopIn {
      from { opacity: 0; transform: translateY(4px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .ai-pop-header {
      padding: 10px 14px;
      background-color: var(--ds-bg-elevated);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .ai-pop-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.8125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      min-width: 0;
    }
    .ai-pop-brand mat-icon {
      color: var(--ds-accent-text);
      font-size: 18px;
      width: 18px;
      height: 18px;
      line-height: 18px;
    }
    .ai-pop-meta {
      font-size: 0.71875rem;
      font-weight: 500;
      color: var(--ds-text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .ai-pop-header-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .ai-pop-split {
      display: grid;
      grid-template-columns: 188px minmax(0, 1fr);
      min-height: 290px;
      max-height: 410px;
    }
    .ai-pop-rail {
      background-color: var(--ds-bg-elevated);
      padding: 10px 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      overflow-y: auto;
    }
    .ai-rail-btn {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--ds-text-secondary);
      border-radius: var(--ds-radius-md);
      padding: 7px 9px;
      font-size: 0.78125rem;
      font-weight: 500;
      text-align: left;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 7px;
      cursor: pointer;
      transition: background-color 120ms ease, color 120ms ease;
    }
    .ai-rail-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .ai-rail-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .ai-rail-btn-inner {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .ai-rail-btn-inner span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-rail-btn mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      line-height: 16px;
      flex-shrink: 0;
    }
    .ai-rail-submenu {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px 6px 6px 26px;
    }
    .ai-sub-btn {
      border: none;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-secondary);
      border-radius: var(--ds-radius-sm);
      padding: 4px 7px;
      font-size: 0.6875rem;
      font-weight: 500;
      cursor: pointer;
    }
    .ai-sub-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .ai-sub-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .ai-rail-divider {
      height: 1px;
      background-color: var(--ds-border-subtle);
      margin: 6px 8px;
      opacity: 0.65;
    }
    .ai-rail-label {
      padding: 2px 9px;
      font-size: 0.65625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
    }
    .ai-create-prompt-btn {
      margin-top: auto;
      padding-top: 8px;
      border: none;
      background: transparent;
      color: var(--ds-accent-text);
      font-size: 0.78125rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 9px;
      border-radius: var(--ds-radius-md);
      cursor: pointer;
    }
    .ai-create-prompt-btn:hover {
      background-color: var(--ds-accent-soft);
    }
    .ai-pop-results {
      display: flex;
      flex-direction: column;
      min-width: 0;
      background-color: var(--ds-bg-surface);
      overflow: hidden;
    }
    .ai-results-scroll {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 0;
    }
    .ai-variant {
      padding: 11px 10px;
      border-radius: var(--ds-radius-md);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 7px;
      transition: background-color 120ms ease;
    }
    .ai-variant + .ai-variant {
      border-top: 1px solid var(--ds-border-subtle);
      border-top-left-radius: 0;
      border-top-right-radius: 0;
    }
    .ai-variant:hover {
      background-color: var(--ds-bg-elevated);
    }
    .ai-variant--selected {
      background-color: var(--ds-bg-elevated);
    }
    .ai-variant-prose {
      font-family: var(--eloqui-font-serif);
      font-size: 0.90625rem;
      line-height: 1.6;
      color: var(--ds-text-primary);
    }
    .ai-diff-changed {
      color: var(--ds-accent-text);
      background-color: var(--ds-accent-soft);
      border-radius: 3px;
      padding: 0 2px;
      font-weight: 500;
    }
    .ai-variant-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .ai-variant-btns {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .ai-inline-action {
      border: none;
      background: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      padding: 3px 7px;
      border-radius: var(--ds-radius-sm);
      cursor: pointer;
    }
    .ai-inline-action:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .ai-inline-action--accent {
      color: var(--ds-accent-text);
    }
    .ai-state-box {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 28px 18px;
      gap: 10px;
      font-size: 0.8125rem;
      color: var(--ds-text-muted);
    }
    .ai-error-box {
      margin: 12px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
      font-size: 0.78125rem;
      line-height: 1.45;
    }
    .ai-pop-footer {
      padding: 9px 14px;
      background-color: var(--ds-bg-elevated);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ai-footer-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .ai-footer-usage {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
    }
    @media (max-width: 720px) {
      .ai-popover {
        top: auto !important;
        left: 8px !important;
        right: 8px !important;
        bottom: calc(8px + env(safe-area-inset-bottom, 0px)) !important;
        width: auto;
        max-width: none;
        max-height: 82dvh;
      }
      .ai-pop-split {
        grid-template-columns: minmax(0, 1fr);
        max-height: calc(82dvh - 110px);
        overflow-y: auto;
      }
      .ai-pop-rail {
        flex-direction: row;
        flex-wrap: nowrap;
        overflow-x: auto;
        padding: 8px;
        gap: 6px;
      }
      .ai-rail-btn {
        width: auto;
        min-height: 44px;
        flex-shrink: 0;
        white-space: nowrap;
        background-color: var(--ds-bg-surface);
      }
      .ai-rail-divider,
      .ai-rail-label {
        display: none;
      }
      .ai-create-prompt-btn {
        min-height: 44px;
        flex-shrink: 0;
        white-space: nowrap;
        margin-top: 0;
      }
      .ai-rail-submenu {
        padding: 4px 8px;
      }
      .ai-sub-btn {
        min-height: 38px;
        padding: 6px 10px;
      }
    }
    .ai-studio-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background-color: var(--ds-bg-surface);
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.06));
      font-size: 0.6875rem;
    }
    .ai-studio-select {
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.6875rem;
      padding: 3px 6px;
      max-width: 148px;
      outline: none;
    }
    .ai-studio-toggle {
      border: none;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 3px 8px;
      cursor: pointer;
      white-space: nowrap;
    }
    .ai-studio-toggle--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .ai-custom-dir-row {
      padding: 6px 12px;
      background-color: var(--ds-bg-surface);
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.06));
      display: flex;
      gap: 6px;
    }
    .ai-custom-dir-input {
      flex: 1 1 auto;
      min-width: 0;
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      padding: 5px 8px;
      outline: none;
    }
  `],
  template: `
    <div #bubbleRoot class="ai-popover" [style.top.px]="adjustedTop()" [style.left.px]="adjustedLeft()" role="dialog" aria-label="Inline AI Rewrite">
      <div class="ai-pop-header">
        <div class="ai-pop-brand">
          <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
          <span>Eloqui Rewrite</span>
          @if (selectedWordCount() > 0) {
            <span class="ai-pop-meta">· {{ selectedWordCount() }} words</span>
          }
        </div>
        <div class="ai-pop-header-right">
          <app-ui-model-picker
            label=""
            [compact]="true"
            [taskRole]="'paraphraseModelId'"
            [modelId]="activeModelId()"
            (modelIdChange)="onModelChange($event)"
            ariaLabel="Rewrite AI model"
          ></app-ui-model-picker>
          <button mat-icon-button type="button" (click)="close.emit()" title="Close (Esc)" aria-label="Close rewrite popover">
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
          </button>
        </div>
      </div>

      <!-- Unified Studio Context & Register Bar -->
      <div class="ai-studio-bar">
        <select
          class="ai-studio-select"
          [ngModel]="selectedDocType()"
          (ngModelChange)="onDocTypeChange($event)"
          aria-label="Document register"
        >
          @for (dt of docTypes; track dt.id) {
            <option [value]="dt.id">{{ dt.name }}</option>
          }
        </select>

        <select
          class="ai-studio-select"
          [ngModel]="selectedStyle()"
          (ngModelChange)="onStyleChange($event)"
          aria-label="Rewrite style"
        >
          @for (s of styles; track s.id) {
            <option [value]="s.id">{{ s.name }}</option>
          }
        </select>

        <button
          type="button"
          class="ai-studio-toggle"
          [class.ai-studio-toggle--active]="useSurroundingContext()"
          (click)="toggleUseContext()"
          title="Include surrounding prose before and after selection"
        >
          Context: {{ useSurroundingContext() ? 'ON' : 'OFF' }}
        </button>

        <button
          type="button"
          class="ai-studio-toggle"
          [class.ai-studio-toggle--active]="showCustomDirection()"
          (click)="showCustomDirection.update(v => !v)"
        >
          + Direction
        </button>

        @if (memoryService.isActiveForPrompt()) {
          <span class="ai-pop-meta eloqui-mono" style="margin-left:auto;">
            · Memory ON
          </span>
        }
      </div>

      @if (showCustomDirection()) {
        <div class="ai-custom-dir-row">
          <input
            type="text"
            class="ai-custom-dir-input"
            [(ngModel)]="customDirectionText"
            (keydown.enter)="runCustomDirection()"
            placeholder="Custom instruction (e.g. 'sharper dialogue', 'more ominous')..."
          />
          <button mat-tonal-button type="button" (click)="runCustomDirection()" [disabled]="isLoading() || !customDirectionText.trim()">
            Apply
          </button>
        </div>
      }

      <div class="ai-pop-split">
        <!-- Left Quick-Action Rail -->
        <div class="ai-pop-rail custom-scrollbar" role="menu" aria-label="Rewrite actions">
          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'improve'"
            (click)="runAction('improve')"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">auto_fix_high</mat-icon>
              <span>Improve writing</span>
            </span>
          </button>

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'humanize'"
            (click)="runAction('humanize')"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">person</mat-icon>
              <span>Humanize</span>
            </span>
          </button>

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'tone' || showToneMenu()"
            (click)="toggleToneMenu()"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">mood</mat-icon>
              <span>Change tone</span>
            </span>
            <mat-icon fontSet="material-symbols-rounded">{{ showToneMenu() ? 'expand_more' : 'chevron_right' }}</mat-icon>
          </button>

          @if (showToneMenu()) {
            <div class="ai-rail-submenu">
              @for (tone of toneOptions; track tone) {
                <button
                  type="button"
                  class="ai-sub-btn"
                  [class.ai-sub-btn--active]="selectedTone() === tone && activeAction() === 'tone'"
                  (click)="runTone(tone)"
                >
                  {{ tone }}
                </button>
              }
            </div>
          }

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'shorter'"
            (click)="runAction('shorter')"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">short_text</mat-icon>
              <span>Make shorter</span>
            </span>
          </button>

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'longer'"
            (click)="runAction('longer')"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">subject</mat-icon>
              <span>Make longer</span>
            </span>
          </button>

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="activeAction() === 'simplify'"
            (click)="runAction('simplify')"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">lightbulb</mat-icon>
              <span>Simplify text</span>
            </span>
          </button>

          <button
            type="button"
            class="ai-rail-btn"
            [class.ai-rail-btn--active]="showMoreMenu() || activeAction() === 'grammar' || activeAction() === 'summarize' || activeAction() === 'translate'"
            (click)="showMoreMenu.set(!showMoreMenu())"
          >
            <span class="ai-rail-btn-inner">
              <mat-icon fontSet="material-symbols-rounded">more_horiz</mat-icon>
              <span>More options</span>
            </span>
            <mat-icon fontSet="material-symbols-rounded">{{ showMoreMenu() ? 'expand_more' : 'chevron_right' }}</mat-icon>
          </button>

          @if (showMoreMenu()) {
            <div class="ai-rail-submenu">
              <button
                type="button"
                class="ai-sub-btn"
                [class.ai-sub-btn--active]="activeAction() === 'grammar'"
                (click)="runAction('grammar')"
              >
                Fix grammar
              </button>
              <button
                type="button"
                class="ai-sub-btn"
                [class.ai-sub-btn--active]="activeAction() === 'summarize'"
                (click)="runAction('summarize')"
              >
                Summarize
              </button>
              @for (lang of languageOptions; track lang) {
                <button
                  type="button"
                  class="ai-sub-btn"
                  [class.ai-sub-btn--active]="activeAction() === 'translate' && selectedLanguage() === lang"
                  (click)="runTranslate(lang)"
                >
                  {{ lang }}
                </button>
              }
            </div>
          }

          @if (shortcutsService.customPrompts().length > 0) {
            <div class="ai-rail-divider"></div>
            <div class="ai-rail-label">Saved Prompts</div>
            @for (prompt of shortcutsService.customPrompts(); track prompt.id) {
              <button
                type="button"
                class="ai-rail-btn"
                [class.ai-rail-btn--active]="activeCustomPromptId() === prompt.id"
                (click)="runCustomPrompt(prompt)"
                [title]="prompt.instruction"
              >
                <span class="ai-rail-btn-inner">
                  <mat-icon fontSet="material-symbols-rounded">bookmark</mat-icon>
                  <span>{{ prompt.title }}</span>
                </span>
              </button>
            }
          }

          <div class="ai-rail-divider"></div>
          <button type="button" class="ai-create-prompt-btn" (click)="openCreatePrompt.emit()">
            <mat-icon fontSet="material-symbols-rounded" style="font-size: 16px; width: 16px; height: 16px;">add</mat-icon>
            <span>Create Prompt</span>
          </button>
        </div>

        <!-- Right Multi-Variant Diff Pane -->
        <div class="ai-pop-results">
          @if (errorMessage()) {
            <div class="ai-error-box">{{ errorMessage() }}</div>
          }

          @if (isLoading()) {
            <div class="ai-state-box">
              <mat-spinner [diameter]="26" strokeWidth="3"></mat-spinner>
              <span>Drafting {{ activeActionLabel() }} options…</span>
            </div>
          } @else if (variants().length > 0) {
            <div class="ai-results-scroll custom-scrollbar">
              @for (v of variants(); track v.id; let idx = $index) {
                <div
                  class="ai-variant"
                  [class.ai-variant--selected]="selectedVariantIndex() === idx"
                  (click)="selectedVariantIndex.set(idx)"
                >
                  <div class="ai-variant-prose">
                    @for (tok of v.tokens; track $index) {
                      @if (showDiffHighlights() && tok.type === 'added') {
                        <span class="ai-diff-changed">{{ tok.text }}</span>
                      } @else {
                        <span>{{ tok.text }}</span>
                      }
                    }
                  </div>
                  <div class="ai-variant-actions">
                    <span>Option {{ idx + 1 }}</span>
                    <div class="ai-variant-btns">
                      <button
                        type="button"
                        class="ai-inline-action"
                        (click)="copyVariant(v.text, $event)"
                      >
                        {{ copiedVariantText() === v.text ? 'Copied' : 'Copy' }}
                      </button>
                      <button
                        type="button"
                        class="ai-inline-action"
                        (click)="stageVariant(v.text, $event)"
                        title="Stage as inline track-changes diff in editor"
                      >
                        Stage Diff
                      </button>
                      <button
                        type="button"
                        class="ai-inline-action ai-inline-action--accent"
                        (click)="applyVariant(v.text, $event)"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              }
            </div>
          } @else if (!errorMessage()) {
            <div class="ai-state-box">
              <mat-icon fontSet="material-symbols-rounded" style="font-size: 28px; width: 28px; height: 28px; opacity: 0.6;">auto_awesome</mat-icon>
              <span>Pick an action on the left to generate rewrite options with word-level diffs.</span>
            </div>
          }
        </div>
      </div>

      <div class="ai-pop-footer">
        <div class="ai-footer-group">
          <button mat-button type="button" (click)="close.emit()">
            <mat-icon fontSet="material-symbols-rounded">delete_outline</mat-icon>
            <span>Discard</span>
          </button>
          <button mat-button type="button" (click)="showDiffHighlights.set(!showDiffHighlights())">
            <mat-icon fontSet="material-symbols-rounded">difference</mat-icon>
            <span>{{ showDiffHighlights() ? 'Hide Diffs' : 'Show Diffs' }}</span>
          </button>
          <button mat-button type="button" (click)="openFullStudio.emit()" title="Open Full Paraphrase Studio">
            <mat-icon fontSet="material-symbols-rounded">open_in_full</mat-icon>
            <span>Full Studio</span>
          </button>
          @if (lastUsage(); as u) {
            <span class="ai-footer-usage eloqui-mono eloqui-tabular" [title]="usageTooltip(u)">
              · {{ usageTracker.formatCompactUsage(u) }}
            </span>
          }
        </div>

        <div class="ai-footer-group">
          @if (selectedVariant()) {
            <button matButton="tonal" type="button" (click)="insertSelectedBelow()">
              Insert Below
            </button>
          }
          <button mat-flat-button color="primary" type="button" (click)="regenerate()" [disabled]="isLoading()">
            <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
            <span>Regenerate</span>
          </button>
        </div>
      </div>
    </div>
  `
})
export class EditorAiBubbleComponent implements OnInit, AfterViewInit, OnDestroy {
  aiService = inject(AiService);
  blockService = inject(BlockService);
  modelService = inject(ModelService);
  shortcutsService = inject(ShortcutsService);
  usageTracker = inject(UsageTrackerService);
  memoryService = inject(ManuscriptMemoryService);

  @ViewChild('bubbleRoot') bubbleRootEl?: ElementRef<HTMLDivElement>;

  text = input<string>('');
  contextBefore = input<string>('');
  contextAfter = input<string>('');
  top = input<number>(100);
  left = input<number>(100);

  close = output<void>();
  applyText = output<string>();
  stageDiffText = output<string>();
  insertBelowText = output<string>();
  openCreatePrompt = output<void>();
  openFullStudio = output<void>();

  readonly toneOptions = TONE_OPTIONS;
  readonly languageOptions = LANGUAGE_OPTIONS;
  readonly docTypes = DOCUMENT_TYPES;
  readonly styles = PARAPHRASE_STYLES;

  activeAction = signal<RewriteActionId>('improve');
  activeCustomPromptId = signal<string | null>(null);
  activeCustomPrompt = signal<CustomPrompt | null>(null);
  selectedTone = signal<string>('Confident');
  selectedLanguage = signal<string>('Spanish');
  selectedDocType = signal<string>('novel_sfw');
  selectedStyle = signal<string>('natural');
  useSurroundingContext = signal<boolean>(true);
  showCustomDirection = signal<boolean>(false);
  customDirectionText = '';

  showToneMenu = signal(false);
  showMoreMenu = signal(false);
  showDiffHighlights = signal(true);

  isLoading = signal(false);
  errorMessage = signal('');
  variants = signal<VariantCard[]>([]);
  selectedVariantIndex = signal(0);
  copiedVariantText = signal<string | null>(null);
  lastUsage = signal<ModelUsageSnapshot | null>(null);

  usageTooltip(u: ModelUsageSnapshot): string {
    const parts = [
      u.modelName || u.modelId,
      `${u.promptTokens} in / ${u.completionTokens} out`,
      u.reasoningTokens > 0 ? `${u.reasoningTokens} thinking` : ''
    ].filter(Boolean);
    return parts.join(' · ');
  }

  readonly selectedWordCount = computed(() => {
    const t = this.text().trim();
    return t ? t.split(/\s+/).filter(Boolean).length : 0;
  });

  readonly selectedVariant = computed(() => {
    const list = this.variants();
    return list[this.selectedVariantIndex()] || list[0] || null;
  });

  readonly activeModelId = computed(() => this.modelService.taskRoles().paraphraseModelId);

  readonly activeActionLabel = computed(() => {
    const custom = this.activeCustomPrompt();
    if (this.activeAction() === 'custom' && custom) return custom.title;
    if (this.activeAction() === 'tone') return `${this.selectedTone()} tone`;
    if (this.activeAction() === 'translate') return `${this.selectedLanguage()} translation`;
    const map: Record<RewriteActionId, string> = {
      improve: 'improved',
      humanize: 'humanized',
      shorter: 'shorter',
      longer: 'expanded',
      simplify: 'simplified',
      grammar: 'corrected',
      summarize: 'summary',
      tone: 'tone',
      translate: 'translated',
      custom: 'custom'
    };
    return map[this.activeAction()] || 'rewrite';
  });

  readonly adjustedLeft = computed(() => {
    const l = this.left();
    const width = 650;
    if (typeof window !== 'undefined') {
      const sw = window.innerWidth;
      if (l + width > sw - 16) return Math.max(12, sw - width - 16);
    }
    return Math.max(12, l);
  });

  readonly adjustedTop = computed(() => {
    const t = this.top();
    const estHeight = 460;
    if (typeof window !== 'undefined') {
      const sh = window.innerHeight;
      if (t + estHeight > sh - 16) return Math.max(16, sh - estHeight - 16);
    }
    return Math.max(16, t);
  });

  ngOnInit() {
    this.selectedDocType.set(this.blockService.documentType() || 'novel_sfw');
    if (this.effectiveTargetText().length > 0) {
      void this.runAction('improve');
    }
  }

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

  private effectiveTargetText(): string {
    const selected = this.text().trim();
    if (selected) return selected;
    return this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
  }

  onModelChange(newModelId: string) {
    this.modelService.applyModelSelection('paraphraseModelId', newModelId);
    if (this.variants().length > 0) {
      void this.regenerate();
    }
  }

  onDocTypeChange(nextType: string) {
    this.selectedDocType.set(nextType);
    this.blockService.setDocumentType(nextType);
    if (this.variants().length > 0) void this.regenerate();
  }

  onStyleChange(nextStyle: string) {
    this.selectedStyle.set(nextStyle);
    if (this.variants().length > 0) void this.regenerate();
  }

  toggleUseContext() {
    this.useSurroundingContext.update(v => !v);
    if (this.variants().length > 0) void this.regenerate();
  }

  async runCustomDirection() {
    const dir = this.customDirectionText.trim();
    if (!dir) return;
    this.activeAction.set('custom');
    this.activeCustomPromptId.set(null);
    this.activeCustomPrompt.set(null);
    await this.executeRewrite({ action: 'custom', customInstruction: dir, count: 4 });
  }

  toggleToneMenu() {
    this.showToneMenu.update(v => !v);
  }

  async runAction(action: RewriteActionId) {
    this.activeAction.set(action);
    this.activeCustomPromptId.set(null);
    this.activeCustomPrompt.set(null);
    await this.executeRewrite({ action, count: action === 'summarize' ? 2 : 4 });
  }

  async runTone(tone: string) {
    this.selectedTone.set(tone);
    this.activeAction.set('tone');
    this.activeCustomPromptId.set(null);
    this.activeCustomPrompt.set(null);
    await this.executeRewrite({ action: 'tone', tone, count: 4 });
  }

  async runTranslate(language: string) {
    this.selectedLanguage.set(language);
    this.activeAction.set('translate');
    this.activeCustomPromptId.set(null);
    this.activeCustomPrompt.set(null);
    await this.executeRewrite({ action: 'translate', targetLanguage: language, count: 3 });
  }

  async runCustomPrompt(prompt: CustomPrompt) {
    this.activeAction.set('custom');
    this.activeCustomPromptId.set(prompt.id);
    this.activeCustomPrompt.set(prompt);
    await this.executeRewrite({
      action: 'custom',
      customInstruction: prompt.instruction,
      count: prompt.outputMode === 'single' ? 1 : 4
    });
  }

  async regenerate() {
    const action = this.activeAction();
    const custom = this.activeCustomPrompt();
    if (action === 'custom' && custom) {
      await this.runCustomPrompt(custom);
    } else if (action === 'custom' && this.customDirectionText.trim()) {
      await this.runCustomDirection();
    } else if (action === 'tone') {
      await this.runTone(this.selectedTone());
    } else if (action === 'translate') {
      await this.runTranslate(this.selectedLanguage());
    } else {
      await this.runAction(action);
    }
  }

  private async executeRewrite(opts: {
    action: string;
    tone?: string;
    targetLanguage?: string;
    customInstruction?: string;
    count: number;
  }) {
    const target = this.effectiveTargetText();
    if (!target) {
      this.errorMessage.set('Select a passage or write a few sentences first.');
      return;
    }

    this.errorMessage.set('');
    this.isLoading.set(true);
    try {
      const res = await this.aiService.generateRewriteVariants({
        action: opts.action,
        text: target,
        tone: opts.tone,
        targetLanguage: opts.targetLanguage,
        documentType: this.selectedDocType(),
        style: this.selectedStyle(),
        useContext: this.useSurroundingContext(),
        customInstruction: opts.customInstruction,
        count: opts.count,
        contextBefore: this.contextBefore(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored() || this.selectedDocType() === 'novel_nsfw'
      });

      if (!res.ok) {
        this.variants.set([]);
        this.errorMessage.set(res.error || 'Could not generate rewrite options.');
        return;
      }

      const cards: VariantCard[] = res.variants.map((text, idx) => ({
        id: `${Date.now()}-${idx}`,
        text,
        tokens: opts.action === 'translate'
          ? [{ text, type: 'same' }]
          : computeInlineChangedDiff(target, text)
      }));
      this.variants.set(cards);
      this.selectedVariantIndex.set(0);
      this.lastUsage.set(res.usage || null);
    } finally {
      this.isLoading.set(false);
    }
  }

  applyVariant(text: string, event?: Event) {
    event?.stopPropagation();
    this.applyText.emit(text);
    this.close.emit();
  }

  stageVariant(text: string, event?: Event) {
    event?.stopPropagation();
    this.stageDiffText.emit(text);
    this.close.emit();
  }

  insertSelectedBelow() {
    const selected = this.selectedVariant();
    if (!selected) return;
    this.insertBelowText.emit(selected.text);
    this.close.emit();
  }

  async copyVariant(text: string, event?: Event) {
    event?.stopPropagation();
    const ok = await copyTextSafely(text);
    if (ok) {
      this.copiedVariantText.set(text);
      setTimeout(() => {
        if (this.copiedVariantText() === text) this.copiedVariantText.set(null);
      }, 1800);
    }
  }
}
