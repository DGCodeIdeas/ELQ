import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { BlockService } from '../../services/block.service';
import { TypingAnalyticsService } from '../../services/typing-analytics.service';
import { ModelService } from '../../services/model.service';
import {
  UsageTrackerService,
  ModelUsageAggregate,
  formatTokenCount,
  formatCostUsd
} from '../../services/usage-tracker.service';
import {
  ButtonComponent,
  ContainerComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent
} from '../ui';

@Component({
  selector: 'app-metrics-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent
  ],
  styles: [`
    .met-stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .met-stat-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 680px) {
      .met-stat-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 480px) {
      .met-stat-val {
        font-size: 1.25rem;
      }
    }
    .met-stat-label {
      font-size: 0.6875rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      display: block;
    }
    .met-stat-val {
      font-size: 1.5rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      display: block;
      margin-top: 4px;
      line-height: 1.15;
    }
    .met-stat-sub {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      display: block;
      margin-top: 4px;
    }
    .met-section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
    }
    .met-section-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-text-primary);
    }
    .met-section-title mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: var(--ds-accent-text);
    }
    .met-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.65625rem;
      font-weight: 600;
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .met-bridge-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .met-bridge-copy {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .met-bridge-meta {
      font-size: 0.78125rem;
      color: var(--ds-text-secondary);
    }
    .met-dual-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 700px) {
      .met-dual-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .met-score-foot {
      padding-top: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .met-meter-track {
      width: 100%;
      height: 10px;
      border-radius: 5px;
      background-color: var(--ds-bg-subtle);
      overflow: hidden;
    }
    .met-meter-fill {
      height: 100%;
      border-radius: 5px;
      transition: width 250ms ease;
    }
    .met-chart-box {
      position: relative;
      width: 100%;
      height: 170px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      padding: 8px;
      overflow: hidden;
    }
    .met-chart-svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .met-chart-gridline {
      stroke: rgba(122, 116, 105, 0.18);
      stroke-width: 1;
    }
    .met-chart-point {
      fill: var(--ds-bg-surface);
      stroke: var(--ds-accent);
      stroke-width: 2;
      cursor: pointer;
    }
    .met-chart-tooltip {
      position: absolute;
      top: 8px;
      left: 50%;
      transform: translateX(-50%);
      padding: 4px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--mat-sys-inverse-surface);
      color: var(--mat-sys-inverse-on-surface);
      font-size: 0.6875rem;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      pointer-events: none;
      box-shadow: var(--ds-shadow-card);
      white-space: nowrap;
    }
    .met-range {
      width: 100%;
      accent-color: var(--ds-accent);
      cursor: pointer;
    }
    .met-range--success {
      accent-color: var(--ds-success);
    }
    .met-btn-icon {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      line-height: 15px !important;
    }
    .met-usage-table-wrap {
      border-radius: var(--ds-radius-md);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      background-color: var(--ds-bg-surface);
      overflow-x: auto;
    }
    .met-usage-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.75rem;
    }
    .met-usage-table th {
      text-align: left;
      padding: 8px 12px;
      font-size: 0.65625rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      white-space: nowrap;
    }
    .met-usage-table td {
      padding: 9px 12px;
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.06));
      color: var(--ds-text-primary);
      vertical-align: middle;
    }
    .met-usage-table tr:last-child td {
      border-bottom: none;
    }
    .met-usage-num {
      text-align: right;
      white-space: nowrap;
    }
    .met-usage-model-name {
      font-weight: 600;
      color: var(--ds-text-primary);
      display: block;
    }
    .met-usage-model-sub {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      display: block;
    }
    .met-usage-empty {
      padding: 18px 14px;
      text-align: center;
      font-size: 0.78125rem;
      color: var(--ds-text-muted);
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
    }
    .met-budget-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .met-budget-presets {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .met-budget-btn {
      padding: 4px 10px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.12));
      background-color: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .met-budget-btn--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-contrast, #fff);
      border-color: transparent;
    }
    .met-budget-input {
      width: 78px;
      padding: 4px 8px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.14));
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      font-size: 0.71875rem;
    }
    .met-budget-track {
      width: 100%;
      height: 5px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-elevated);
      overflow: hidden;
    }
    .met-budget-fill {
      height: 100%;
      background-color: var(--ds-accent);
      transition: width 180ms ease;
    }
    .met-budget-fill--warn {
      background-color: var(--ds-warning-text, #d97706);
    }
    .met-budget-fill--exceeded {
      background-color: var(--ds-danger-text, #dc2626);
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Writing Metrics and Goals" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Productivity &amp; Goals"
        title="Writing Metrics &amp; Targets"
        subtitle="Live typing velocity, word targets, daily streaks, and manuscript history"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">monitoring</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="met-stack">
        <!-- Live Typing Telemetry (Synced with Editor Drawer) -->
        <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
          <div class="met-stack" style="gap: 12px;">
            <div class="met-section-head" style="padding-bottom: 0;">
              <div>
                <div class="met-section-title">
                  <mat-icon fontSet="material-symbols-rounded">speed</mat-icon>
                  <span>Live Typing Telemetry</span>
                  <span class="met-tag">{{ typingAnalytics.editorModeLabel() }} Mode</span>
                </div>
                <p class="m3-dialog-subtitle" style="margin-top: 2px;">
                  Real-time WPM cadence, character density, and keystroke accuracy synced with the editor
                </p>
              </div>
              <app-ui-button variant="secondary" size="xs" (click)="typingAnalytics.resetSession()">
                <mat-icon fontSet="material-symbols-rounded" class="met-btn-icon">restart_alt</mat-icon>
                <span>Reset Session</span>
              </app-ui-button>
            </div>

            <div class="met-stat-grid">
              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Live Speed</span>
                <span class="met-stat-val eloqui-tabular">{{ typingAnalytics.currentWpm() }} WPM</span>
                <span class="met-stat-sub">Peak {{ typingAnalytics.peakWpm() }} · Avg {{ typingAnalytics.avgSessionWpm() }}</span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Characters &amp; Lines</span>
                <span class="met-stat-val eloqui-tabular">{{ typingAnalytics.charCount() | number }}</span>
                <span class="met-stat-sub">{{ typingAnalytics.charCountNoSpaces() | number }} no spaces · {{ typingAnalytics.lineCount() }} lines · {{ typingAnalytics.readingMinutes() }}m read</span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Keystroke Accuracy</span>
                <span class="met-stat-val eloqui-tabular">{{ typingAnalytics.accuracyPct() }}%</span>
                <span class="met-stat-sub">{{ typingAnalytics.productiveKeystrokes() }} clean · {{ typingAnalytics.correctionKeystrokes() }} edits</span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Active Time</span>
                <span class="met-stat-val eloqui-tabular">{{ typingAnalytics.formattedActiveTime() }}</span>
                <span class="met-stat-sub">+{{ typingAnalytics.netWordsDelta() | number }} net words · {{ typingAnalytics.cpm() }} CPM</span>
              </app-ui-container>
            </div>
          </div>
        </app-ui-container>

        <!-- AI Model Token & Cost Breakdown -->
        <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
          <div class="met-stack" style="gap: 12px;">
            <div class="met-section-head" style="padding-bottom: 0;">
              <div>
                <div class="met-section-title">
                  <mat-icon fontSet="material-symbols-rounded">receipt_long</mat-icon>
                  <span>AI Model Token &amp; Cost Ledger</span>
                </div>
                <p class="m3-dialog-subtitle" style="margin-top: 2px;">
                  Real token accounting and metered spend across active AI providers
                </p>
              </div>
              @if (usageTracker.totalCalls() > 0) {
                <app-ui-button variant="secondary" size="xs" (click)="usageTracker.resetAllUsage()">
                  <mat-icon fontSet="material-symbols-rounded" class="met-btn-icon">restart_alt</mat-icon>
                  <span>Reset Usage</span>
                </app-ui-button>
              }
            </div>

            <div class="met-stat-grid">
              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">AI Calls</span>
                <span class="met-stat-val eloqui-tabular">{{ usageTracker.totalCalls() | number }}</span>
                <span class="met-stat-sub">{{ usageTracker.sortedModelUsage().length }} active model(s)</span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Total Tokens</span>
                <span class="met-stat-val eloqui-tabular">{{ formatTok(usageTracker.totalTokens()) }}</span>
                <span class="met-stat-sub eloqui-tabular">
                  {{ formatTok(usageTracker.totalPromptTokens()) }} in · {{ formatTok(usageTracker.totalCompletionTokens()) }} out
                </span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Reasoning</span>
                <span class="met-stat-val eloqui-tabular">{{ formatTok(usageTracker.totalReasoningTokens()) }}</span>
                <span class="met-stat-sub">thinking tokens</span>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <span class="met-stat-label">Total Spend</span>
                <span class="met-stat-val eloqui-tabular">{{ formatUsd(usageTracker.totalCostUsd()) }}</span>
                <span class="met-stat-sub">
                  @if (usageTracker.sessionBudgetUsd() !== null) {
                    of {{ formatUsd(usageTracker.sessionBudgetUsd()!) }} cap · {{ usageTracker.isBudgetExceeded() ? 'Cap reached' : usageTracker.budgetProgressPct() + '%' }}
                  } @else {
                    {{ usageTracker.totalCostUsd() === 0 ? 'Free / local tier' : 'Cumulative session' }}
                  }
                </span>
              </app-ui-container>
            </div>

            <!-- Session Spend Cap & Auto-Fallback Guardrail -->
            <div class="met-budget-bar">
              <div style="display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 240px;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:0.75rem;font-weight:700;color:var(--ds-text-primary);">Session Spend Cap</span>
                  <span class="eloqui-mono eloqui-tabular" style="font-size:0.71875rem;color:var(--ds-text-muted);">
                    {{ usageTracker.sessionBudgetUsd() === null ? 'Unlimited' : formatUsd(usageTracker.sessionBudgetUsd()!) }}
                  </span>
                </div>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.71875rem;color:var(--ds-text-secondary);cursor:pointer;">
                  <input
                    type="checkbox"
                    [checked]="usageTracker.autoFallbackOnBudget()"
                    (change)="usageTracker.setAutoFallbackOnBudget($any($event.target).checked)"
                  />
                  <span>Auto-fallback paid calls to Free when cap reached</span>
                </label>
              </div>

              <div class="met-budget-presets">
                <button
                  type="button"
                  class="met-budget-btn"
                  [class.met-budget-btn--active]="usageTracker.sessionBudgetUsd() === null"
                  (click)="applyBudgetPreset(null)"
                >Unlimited</button>
                @for (amt of budgetPresets; track amt) {
                  <button
                    type="button"
                    class="met-budget-btn eloqui-mono eloqui-tabular"
                    [class.met-budget-btn--active]="usageTracker.sessionBudgetUsd() === amt"
                    (click)="applyBudgetPreset(amt)"
                  >{{ '$' + amt.toFixed(2) }}</button>
                }
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  class="met-budget-input eloqui-mono eloqui-tabular"
                  placeholder="Custom $"
                  [ngModel]="customBudgetInput()"
                  (ngModelChange)="onCustomBudgetChange($event)"
                  aria-label="Custom session spend cap USD"
                />
              </div>

              @if (usageTracker.sessionBudgetUsd() !== null) {
                <div class="met-budget-track">
                  <div
                    class="met-budget-fill"
                    [class.met-budget-fill--warn]="usageTracker.budgetProgressPct() >= 75 && !usageTracker.isBudgetExceeded()"
                    [class.met-budget-fill--exceeded]="usageTracker.isBudgetExceeded()"
                    [style.width.%]="usageTracker.budgetProgressPct()"
                  ></div>
                </div>
              }
            </div>

            @if (usageTracker.sortedModelUsage().length > 0) {
              <div class="met-usage-table-wrap">
                <table class="met-usage-table">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th class="met-usage-num">Calls</th>
                      <th class="met-usage-num">Tokens (In / Out / Think)</th>
                      <th class="met-usage-num">Rate</th>
                      <th class="met-usage-num">Spend</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (agg of usageTracker.sortedModelUsage(); track agg.modelId) {
                      <tr>
                        <td>
                          <span class="met-usage-model-name">{{ agg.modelName || agg.modelId }}</span>
                          <span class="met-usage-model-sub eloqui-mono">{{ agg.providerLabel || agg.modelId }}</span>
                        </td>
                        <td class="met-usage-num eloqui-mono eloqui-tabular">{{ agg.calls }}</td>
                        <td class="met-usage-num eloqui-mono eloqui-tabular">
                          {{ formatTok(agg.promptTokens) }} / {{ formatTok(agg.completionTokens) }}
                          @if (agg.reasoningTokens > 0) {
                            / {{ formatTok(agg.reasoningTokens) }}
                          }
                        </td>
                        <td class="met-usage-num eloqui-mono eloqui-tabular">{{ rateLabelForAggregate(agg) }}</td>
                        <td class="met-usage-num eloqui-mono eloqui-tabular">
                          <strong>{{ agg.totalCostUsd > 0 ? formatUsd(agg.totalCostUsd) : (agg.lastCall?.isFree ? 'Free' : '$0.00') }}</strong>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <div class="met-usage-empty">
                Run any AI rewrite, chat, paraphrase, or model suite test to track live token usage and cost.
              </div>
            }
          </div>
        </app-ui-container>

        <!-- Core Stat Cards -->
        <div class="met-stat-grid">
          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <span class="met-stat-label">Current Words</span>
            <span class="met-stat-val eloqui-tabular">{{ blockService.wordCount() | number }}</span>
            <span class="met-stat-sub">{{ blockService.chapters().length }} chapter(s)</span>
          </app-ui-container>

          <app-ui-container surface="accent" padding="sm" radius="lg" border="accent">
            <span class="met-stat-label" style="color: var(--ds-accent-text);">Document Goal</span>
            <span class="met-stat-val eloqui-tabular" style="color: var(--ds-accent-text);">{{ blockService.documentProgress() }}%</span>
            <span class="met-stat-sub">{{ wordsLeftToDocTarget() | number }} words remaining</span>
          </app-ui-container>

          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <span class="met-stat-label" style="color: var(--ds-success-text);">Reading Time</span>
            <span class="met-stat-val eloqui-tabular">{{ blockService.readingTime() }} min</span>
            <span class="met-stat-sub">at ~200 wpm</span>
          </app-ui-container>

          <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
            <span class="met-stat-label" style="color: var(--ds-info-text);">Speaking Time</span>
            <span class="met-stat-val eloqui-tabular">{{ blockService.speakingTime() }} min</span>
            <span class="met-stat-sub">at ~130 wpm</span>
          </app-ui-container>
        </div>

        <!-- Readability Moved to Prose Review (Single Source of Truth) -->
        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
          <div class="met-bridge-row">
            <div class="met-bridge-copy">
              <div class="met-section-title">
                <mat-icon fontSet="material-symbols-rounded">spellcheck</mat-icon>
                <span>Readability &amp; Audience Calibration</span>
              </div>
              <span class="met-bridge-meta eloqui-tabular">
                Active chapter: Grade {{ blockService.activeChapterReadability().fleschKincaidGradeLevel }} ·
                Flesch {{ blockService.activeChapterReadability().fleschReadingEase }}/100 ·
                {{ blockService.readabilityService.currentAudienceProfile().shortLabel }}
              </span>
            </div>
            <app-ui-button variant="secondary" size="sm" (click)="openProseReview.emit()">
              <mat-icon fontSet="material-symbols-rounded" class="met-btn-icon">arrow_forward</mat-icon>
              <span>Open Prose Review</span>
            </app-ui-button>
          </div>
        </app-ui-container>

        <!-- Historical Word Count Line Chart -->
        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
          <div class="met-stack" style="gap: 10px;">
            <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;">
              <div>
                <div class="met-section-title">
                  <mat-icon fontSet="material-symbols-rounded">monitoring</mat-icon>
                  <span>Historical Word Count Over Time</span>
                </div>
                <p class="m3-dialog-subtitle" style="margin-top: 2px;">Visual progression of document length across writing sessions</p>
              </div>
              <app-ui-button variant="secondary" size="xs" (click)="recordSnapshot()">
                <mat-icon fontSet="material-symbols-rounded" class="met-btn-icon">add_circle</mat-icon>
                <span>Log Checkpoint</span>
              </app-ui-button>
            </div>

            <div class="met-chart-box">
              @if (chartPoints().length > 1) {
                <svg class="met-chart-svg" viewBox="0 0 500 130" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="wordCountGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" style="stop-color: var(--ds-accent); stop-opacity: 0.28;" />
                      <stop offset="100%" style="stop-color: var(--ds-accent); stop-opacity: 0.0;" />
                    </linearGradient>
                  </defs>

                  <line x1="0" y1="20" x2="500" y2="20" class="met-chart-gridline" />
                  <line x1="0" y1="65" x2="500" y2="65" class="met-chart-gridline" />
                  <line x1="0" y1="110" x2="500" y2="110" class="met-chart-gridline" />

                  <polygon [attr.points]="chartAreaPoints()" fill="url(#wordCountGradient)" />
                  <polyline
                    [attr.points]="chartPolylinePoints()"
                    fill="none"
                    stroke="var(--ds-accent)"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />

                  @for (pt of chartPoints(); track pt.timestamp) {
                    <circle
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      class="met-chart-point"
                      (mouseenter)="hoveredPoint.set(pt)"
                      (mouseleave)="hoveredPoint.set(null)"
                    />
                  }
                </svg>

                @if (hoveredPoint(); as h) {
                  <div class="met-chart-tooltip eloqui-tabular">
                    <strong>{{ h.count | number }} words</strong>
                    <span>·</span>
                    <span>{{ h.formattedTime }}</span>
                  </div>
                }
              } @else {
                <div style="height: 100%; display: flex; align-items: center; justify-content: center; font-size: 0.78125rem; color: var(--ds-text-muted);">
                  Record more checkpoints as you write to populate trend analysis.
                </div>
              }
            </div>

            <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--ds-text-muted);">
              <span>Start of Tracked Sessions</span>
              <span>Recent Output</span>
              <span>Current Checkpoint</span>
            </div>
          </div>
        </app-ui-container>

        <!-- Productivity Targets -->
        <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
          <div class="met-stack" style="gap: 12px;">
            <div class="met-section-title">
              <mat-icon fontSet="material-symbols-rounded" style="color: var(--ds-success-text);">track_changes</mat-icon>
              <span>Writing Productivity Targets</span>
            </div>

            <div class="met-dual-grid">
              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <div style="display: flex; justify-content: space-between; font-size: 0.78125rem; margin-bottom: 8px;">
                  <span>Document Target</span>
                  <strong class="eloqui-tabular" style="color: var(--ds-accent-text);">{{ docTargetInput | number }} words</strong>
                </div>
                <input
                  type="range"
                  min="500"
                  max="50000"
                  step="500"
                  [(ngModel)]="docTargetInput"
                  (ngModelChange)="applyGoals()"
                  class="met-range"
                  aria-label="Document target words"
                />
                <div class="met-meter-track" style="height: 8px; margin-top: 8px;">
                  <div class="met-meter-fill" style="background-color: var(--ds-accent);" [style.width.%]="blockService.documentProgress()"></div>
                </div>
                <div class="met-score-foot" style="padding-top: 6px;">
                  <span>{{ blockService.wordCount() | number }} written</span>
                  <span>{{ blockService.documentProgress() }}% achieved</span>
                </div>
              </app-ui-container>

              <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
                <div style="display: flex; justify-content: space-between; font-size: 0.78125rem; margin-bottom: 8px;">
                  <span>Daily Target</span>
                  <strong class="eloqui-tabular" style="color: var(--ds-success-text);">{{ dailyTargetInput | number }} words/day</strong>
                </div>
                <input
                  type="range"
                  min="100"
                  max="5000"
                  step="100"
                  [(ngModel)]="dailyTargetInput"
                  (ngModelChange)="applyGoals()"
                  class="met-range met-range--success"
                  aria-label="Daily target words"
                />
                <div class="met-meter-track" style="height: 8px; margin-top: 8px;">
                  <div class="met-meter-fill" style="background-color: var(--ds-success);" [style.width.%]="blockService.dailyProgress()"></div>
                </div>
                <div class="met-score-foot" style="padding-top: 6px;">
                  <span>Streak: {{ blockService.currentStreak() }} day(s)</span>
                  <span>{{ blockService.dailyProgress() }}% today</span>
                </div>
              </app-ui-container>
            </div>
          </div>
        </app-ui-container>
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <span footer-start>
          <mat-icon fontSet="material-symbols-rounded" style="font-size: 15px; width: 15px; height: 15px; color: var(--ds-success-text);">verified</mat-icon>
          <span>Live stats across {{ blockService.chapters().length }} chapters</span>
        </span>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class MetricsModalComponent {
  blockService = inject(BlockService);
  typingAnalytics = inject(TypingAnalyticsService);
  usageTracker = inject(UsageTrackerService);
  modelService = inject(ModelService);
  @Output() close = new EventEmitter<void>();
  @Output() openProseReview = new EventEmitter<void>();

  formatTok(n: number): string {
    return formatTokenCount(n);
  }

  formatUsd(n: number): string {
    return formatCostUsd(n, n === 0);
  }

  rateLabelForAggregate(agg: ModelUsageAggregate): string {
    const curated = this.modelService.allModels.find(m => m.id === agg.modelId);
    const custom = curated ? undefined : this.modelService.customModels().find(m => m.id === agg.modelId);
    return this.usageTracker.getRateSummary({
      modelId: agg.modelId,
      tier: curated?.tier,
      endpointUrl: custom?.endpointUrl,
      providerType: custom?.providerType,
      pricingPromptPer1M: curated?.pricingPromptPer1M,
      pricingCompletionPer1M: curated?.pricingCompletionPer1M
    }).shortLabel;
  }

  docTargetInput = this.blockService.documentTarget();
  dailyTargetInput = this.blockService.dailyTarget();
  readonly budgetPresets = [0.25, 1.0, 5.0];
  customBudgetInput = signal<string>(
    this.usageTracker.sessionBudgetUsd() !== null ? String(this.usageTracker.sessionBudgetUsd()) : ''
  );

  applyBudgetPreset(amount: number | null) {
    this.usageTracker.setSessionBudget(amount);
    this.customBudgetInput.set(amount !== null ? String(amount) : '');
  }

  onCustomBudgetChange(raw: string | number) {
    const str = String(raw ?? '').trim();
    this.customBudgetInput.set(str);
    if (!str) {
      this.usageTracker.setSessionBudget(null);
      return;
    }
    const parsed = Number(str);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.usageTracker.setSessionBudget(parsed);
    }
  }

  hoveredPoint = signal<{ x: number; y: number; count: number; formattedTime: string } | null>(null);

  wordsLeftToDocTarget = computed(() => {
    const rem = this.blockService.documentTarget() - this.blockService.wordCount();
    return rem > 0 ? rem : 0;
  });

  chartPoints = computed(() => {
    const raw = this.blockService.wordCountHistory();
    if (!raw || raw.length === 0) return [];

    const counts = raw.map((p) => p.wordCount);
    const max = Math.max(...counts, this.blockService.documentTarget(), 100);
    const min = 0;
    const range = max - min || 1;

    const width = 500;
    const height = 110;
    const paddingX = 15;
    const paddingY = 15;

    return raw.map((pt, idx) => {
      const x = raw.length === 1 ? width / 2 : paddingX + (idx / (raw.length - 1)) * (width - 2 * paddingX);
      const normalizedY = (pt.wordCount - min) / range;
      const y = height - normalizedY * (height - 2 * paddingY) + paddingY;

      const date = new Date(pt.timestamp);
      const formattedTime = `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

      return {
        x: Math.round(x),
        y: Math.round(y),
        count: pt.wordCount,
        timestamp: pt.timestamp,
        formattedTime
      };
    });
  });

  chartPolylinePoints = computed(() => {
    return this.chartPoints()
      .map((p) => `${p.x},${p.y}`)
      .join(' ');
  });

  chartAreaPoints = computed(() => {
    const points = this.chartPoints();
    if (points.length === 0) return '';
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    const baseline = 130;
    const lineCoords = points.map((p) => `${p.x},${p.y}`).join(' ');
    return `${firstX},${baseline} ${lineCoords} ${lastX},${baseline}`;
  });

  applyGoals() {
    this.blockService.updateGoals(this.docTargetInput, this.dailyTargetInput);
  }

  recordSnapshot() {
    this.blockService.recordWordCountSnapshot();
  }
}
