import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { BlockService } from '../../services/block.service';
import { ReadabilityService, AudienceLevelId, ReadabilityMetrics, AudienceMatchResult } from '../../services/readability.service';
import { TypingAnalyticsService } from '../../services/typing-analytics.service';
import {
  ButtonComponent,
  ContainerComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  UiSegmentedTab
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
    SegmentedTabsComponent,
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
    }
    .m3-tone--success {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
    }
    .m3-tone--warning {
      background-color: var(--ds-warning-soft);
      color: var(--ds-warning-text);
    }
    .m3-tone--info {
      background-color: var(--ds-info-soft);
      color: var(--ds-info-text);
    }
    .m3-tone--danger {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
    }
    .m3-tone--neutral {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
    }
    .m3-tone--accent {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .met-audience-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .met-audience-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .met-audience-label mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: var(--ds-accent-text);
    }
    .met-audience-meta {
      margin-top: 10px;
      padding-top: 8px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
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
    .met-score-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }
    .met-score-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .met-score-big {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      line-height: 1.1;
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
    .met-mini-grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 8px;
      text-align: center;
    }
    @media (max-width: 780px) {
      .met-mini-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
    @media (max-width: 480px) {
      .met-mini-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .met-mini-val {
      font-size: 1rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      margin-top: 4px;
      display: block;
    }
    .met-mini-sub {
      font-size: 0.625rem;
      color: var(--ds-text-muted);
    }
    .met-rhythm-bar {
      width: 100%;
      height: 12px;
      border-radius: 6px;
      background-color: var(--ds-bg-subtle);
      overflow: hidden;
      display: flex;
    }
    .met-legend-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
    }
    .met-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .met-swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      display: inline-block;
    }
    .met-inspector-toggle {
      padding-top: 10px;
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
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Document Productivity and Readability" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Quantitative Analysis"
        [title]="'Document Productivity & Readability (Grade ' + currentMetrics().fleschKincaidGradeLevel + ')'"
        subtitle="Flesch-Kincaid complexity metrics, audience calibration, and writing progression"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">menu_book</mat-icon>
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
                  <span class="met-tag m3-tone--accent">{{ typingAnalytics.editorModeLabel() }} Mode</span>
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
                <span class="met-stat-label">Characters & Lines</span>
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

        <!-- Readability & Audience Calibration -->
        <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
          <div class="met-stack">
            <div class="met-section-head">
              <div>
                <div class="met-section-title">
                  <mat-icon fontSet="material-symbols-rounded">schedule</mat-icon>
                  <span>Text Readability &amp; Complexity Score</span>
                  <span class="met-tag m3-tone--success">Live Analyzer</span>
                </div>
                <p class="m3-dialog-subtitle" style="margin-top: 2px;">
                  Flesch-Kincaid &amp; multi-index algorithms calibrated against intended reader demographics
                </p>
              </div>

              <app-ui-segmented-tabs
                [tabs]="scopeTabs"
                [activeId]="analysisScope()"
                size="sm"
                ariaLabel="Readability Analysis Scope"
                (activeIdChange)="onScopeChange($event)"
              ></app-ui-segmented-tabs>
            </div>

            <!-- Intended Audience Selector -->
            <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
              <div class="met-audience-row">
                <label for="audienceSelect" class="met-audience-label">
                  <mat-icon fontSet="material-symbols-rounded">group</mat-icon>
                  <span>Intended Audience Level</span>
                </label>

                <select
                  id="audienceSelect"
                  [value]="selectedAudienceId()"
                  (change)="onAudienceChange($event)"
                  class="m3-select-input"
                  style="width: auto; min-width: 240px;"
                >
                  @for (profile of audienceProfiles; track profile.id) {
                    <option [value]="profile.id">
                      {{ profile.name }} (Grades {{ profile.targetGradeMin }}–{{ profile.targetGradeMax }})
                    </option>
                  }
                </select>
              </div>

              <div class="met-audience-meta">
                <span><strong>Benchmark:</strong> {{ currentAudienceProfile().benchmarkExamples }}</span>
                <span>
                  <strong>Target Ease:</strong> {{ currentAudienceProfile().targetFleschMin }}–{{ currentAudienceProfile().targetFleschMax }} Flesch ·
                  <strong>Pacing:</strong> {{ currentAudienceProfile().recommendedSentenceLength }}
                </span>
              </div>
            </app-ui-container>

            <!-- Audience Calibration Callout -->
            <div [class]="'m3-callout ' + audienceMatch().badgeClass">
              <mat-icon fontSet="material-symbols-rounded">
                {{ audienceMatch().status === 'optimal' ? 'check_circle' : (audienceMatch().status === 'too_dense' ? 'error' : 'info') }}
              </mat-icon>
              <div style="flex: 1 1 auto; min-width: 0;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <strong style="font-size: 0.78125rem; text-transform: uppercase; letter-spacing: 0.03em;">
                    {{ audienceMatch().label }}
                  </strong>
                  <span class="met-tag m3-tone--neutral eloqui-tabular">
                    @if (audienceMatch().deltaGrade === 0) {
                      Perfect Target Alignment
                    } @else if (audienceMatch().deltaGrade > 0) {
                      +{{ audienceMatch().deltaGrade }} Grades vs Target Midpoint
                    } @else {
                      {{ audienceMatch().deltaGrade }} Grades vs Target Midpoint
                    }
                  </span>
                </div>
                <p style="margin: 4px 0 0; font-weight: 500;">{{ audienceMatch().message }}</p>
                <p style="margin: 4px 0 0; opacity: 0.9;"><strong>Tip:</strong> {{ audienceMatch().actionableTip }}</p>
              </div>
            </div>

            <!-- Dual Primary Readability Gauges -->
            <div class="met-dual-grid">
              <app-ui-container surface="surface" padding="md" radius="md" border="subtle">
                <div class="met-score-card">
                  <div class="met-score-head">
                    <div>
                      <span class="met-stat-label">Flesch-Kincaid Grade</span>
                      <span class="met-stat-sub">US Educational Grade Equivalent</span>
                    </div>
                    <span class="met-tag m3-tone--accent">FKGL Score</span>
                  </div>

                  <div>
                    <div class="met-score-big eloqui-tabular" style="color: var(--ds-accent-text);">
                      Grade {{ currentMetrics().fleschKincaidGradeLevel }}
                    </div>
                    <div style="font-size: 0.75rem; color: var(--ds-text-secondary); margin-top: 2px;">
                      {{ currentMetrics().gradeLevelEquivalent }}
                    </div>
                  </div>

                  <div class="met-score-foot">
                    <span>Typical Reader Age</span>
                    <strong style="color: var(--ds-text-primary);">{{ currentMetrics().typicalAgeRange }}</strong>
                  </div>
                </div>
              </app-ui-container>

              <app-ui-container surface="surface" padding="md" radius="md" border="subtle">
                <div class="met-score-card">
                  <div class="met-score-head">
                    <div>
                      <span class="met-stat-label">Flesch Reading Ease</span>
                      <span class="met-stat-sub">0 to 100 Scale (Higher = Easier)</span>
                    </div>
                    <span [class]="'met-tag ' + currentMetrics().readingEaseColor">
                      {{ currentMetrics().readingEaseLabel }}
                    </span>
                  </div>

                  <div>
                    <div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px;">
                      <span class="met-score-big eloqui-tabular">
                        {{ currentMetrics().fleschReadingEase }}
                        <span style="font-size: 0.9375rem; font-weight: 400; color: var(--ds-text-muted);">/ 100</span>
                      </span>
                      <span style="font-size: 0.75rem; font-weight: 600; color: var(--ds-text-secondary);">
                        {{ currentMetrics().fleschReadingEase >= 60 ? 'Accessible' : 'Dense' }}
                      </span>
                    </div>

                    <div class="met-meter-track">
                      <div
                        class="met-meter-fill"
                        [style.width.%]="currentMetrics().fleschReadingEase"
                        [style.backgroundColor]="getReadingEaseBarColor(currentMetrics().fleschReadingEase)"
                      ></div>
                    </div>
                  </div>

                  <div class="met-score-foot">
                    <span>Target Range ({{ currentAudienceProfile().shortLabel }})</span>
                    <strong class="eloqui-tabular" style="color: var(--ds-text-primary);">
                      {{ currentAudienceProfile().targetFleschMin }}–{{ currentAudienceProfile().targetFleschMax }}
                    </strong>
                  </div>
                </div>
              </app-ui-container>
            </div>

            <!-- Quantitative Breakdown Grid -->
            <div>
              <p class="m3-section-label">Quantitative Linguistic Breakdown</p>
              <div class="met-mini-grid">
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Avg Sentence</span>
                  <span class="met-mini-val eloqui-tabular">{{ currentMetrics().avgWordsPerSentence }}</span>
                  <span class="met-mini-sub">words/sentence</span>
                </app-ui-container>
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Avg Word</span>
                  <span class="met-mini-val eloqui-tabular">{{ currentMetrics().avgSyllablesPerWord }}</span>
                  <span class="met-mini-sub">syllables/word</span>
                </app-ui-container>
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Complex Words</span>
                  <span class="met-mini-val eloqui-tabular">{{ currentMetrics().complexWordPercentage }}%</span>
                  <span class="met-mini-sub">3+ syllables</span>
                </app-ui-container>
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Gunning Fog</span>
                  <span class="met-mini-val eloqui-tabular" style="color: var(--ds-info-text);">{{ currentMetrics().gunningFogIndex }}</span>
                  <span class="met-mini-sub">Fog Index</span>
                </app-ui-container>
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Coleman-Liau</span>
                  <span class="met-mini-val eloqui-tabular" style="color: var(--ds-info-text);">{{ currentMetrics().colemanLiauIndex }}</span>
                  <span class="met-mini-sub">CLI Index</span>
                </app-ui-container>
                <app-ui-container surface="surface" padding="xs" radius="md" border="subtle">
                  <span class="met-mini-sub">Auto Index</span>
                  <span class="met-mini-val eloqui-tabular" style="color: var(--ds-info-text);">{{ currentMetrics().automatedReadabilityIndex }}</span>
                  <span class="met-mini-sub">ARI Score</span>
                </app-ui-container>
              </div>
            </div>

            <!-- Sentence Rhythm & Flow -->
            <app-ui-container surface="surface" padding="sm" radius="md" border="subtle">
              <div class="met-stack" style="gap: 10px;">
                <div style="display: flex; align-items: center; justify-content: space-between; font-size: 0.78125rem;">
                  <strong style="color: var(--ds-text-primary);">Sentence Length Rhythm &amp; Flow</strong>
                  <span class="eloqui-tabular" style="font-size: 0.71875rem; color: var(--ds-text-muted);">
                    {{ currentMetrics().sentenceCount }} sentences detected
                  </span>
                </div>

                <div class="met-rhythm-bar">
                  <div style="background-color: #10b981;" [style.width.%]="sentenceDistribution().shortPct"></div>
                  <div style="background-color: #0ea5e9;" [style.width.%]="sentenceDistribution().mediumPct"></div>
                  <div style="background-color: #f59e0b;" [style.width.%]="sentenceDistribution().longPct"></div>
                </div>

                <div class="met-legend-row eloqui-tabular">
                  <span class="met-legend-item">
                    <span class="met-swatch" style="background-color: #10b981;"></span>
                    Short (&lt;12w): <strong>{{ currentMetrics().shortSentencesCount }}</strong> ({{ sentenceDistribution().shortPct }}%)
                  </span>
                  <span class="met-legend-item">
                    <span class="met-swatch" style="background-color: #0ea5e9;"></span>
                    Balanced (12–24w): <strong>{{ currentMetrics().mediumSentencesCount }}</strong> ({{ sentenceDistribution().mediumPct }}%)
                  </span>
                  <span class="met-legend-item">
                    <span class="met-swatch" style="background-color: #f59e0b;"></span>
                    Complex (&gt;24w): <strong>{{ currentMetrics().longSentencesCount }}</strong> ({{ sentenceDistribution().longPct }}%)
                  </span>
                </div>

                @if (currentMetrics().longestSentences.length > 0) {
                  <div class="met-inspector-toggle">
                    <app-ui-button variant="ghost" size="xs" (click)="showSentenceInspector.update(v => !v)">
                      <span>{{ showSentenceInspector() ? 'Hide' : 'Inspect' }} Longest Sentences</span>
                      <mat-icon fontSet="material-symbols-rounded" class="met-btn-icon">
                        {{ showSentenceInspector() ? 'expand_less' : 'expand_more' }}
                      </mat-icon>
                    </app-ui-button>

                    @if (showSentenceInspector()) {
                      <div class="met-stack" style="gap: 8px; margin-top: 8px;">
                        @for (s of currentMetrics().longestSentences; track s.text; let i = $index) {
                          <app-ui-container surface="elevated" padding="xs" radius="md" border="subtle">
                            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                              <span style="font-size: 0.6875rem; font-weight: 700; color: var(--ds-accent-text);">Sentence #{{ i + 1 }}</span>
                              <span class="met-tag m3-tone--warning eloqui-tabular">{{ s.wordCount }} words</span>
                            </div>
                            <p style="margin: 0; font-family: var(--eloqui-font-serif); font-style: italic; font-size: 0.8125rem; color: var(--ds-text-primary); line-height: 1.55;">
                              "{{ s.text }}"
                            </p>
                          </app-ui-container>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            </app-ui-container>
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
                      <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.32" />
                      <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.0" />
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
          <span>Real-time analysis active across {{ blockService.chapters().length }} chapters</span>
        </span>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class MetricsModalComponent {
  blockService = inject(BlockService);
  readabilityService = inject(ReadabilityService);
  typingAnalytics = inject(TypingAnalyticsService);
  @Output() close = new EventEmitter<void>();

  readonly scopeTabs: UiSegmentedTab[] = [
    { id: 'chapter', label: 'Active Chapter' },
    { id: 'document', label: 'Entire Manuscript' }
  ];

  analysisScope = signal<'chapter' | 'document'>('chapter');
  showSentenceInspector = signal(false);

  audienceProfiles = this.readabilityService.profiles;
  selectedAudienceId = this.readabilityService.selectedAudienceId;
  currentAudienceProfile = this.readabilityService.currentAudienceProfile;

  currentMetrics = computed<ReadabilityMetrics>(() => {
    return this.analysisScope() === 'chapter'
      ? this.blockService.activeChapterReadability()
      : this.blockService.fullDocumentReadability();
  });

  audienceMatch = computed<AudienceMatchResult>(() => {
    return this.readabilityService.evaluateAudienceMatch(
      this.currentMetrics(),
      this.currentAudienceProfile()
    );
  });

  sentenceDistribution = computed(() => {
    const m = this.currentMetrics();
    const total = m.sentenceCount || 1;
    return {
      shortPct: Math.max(0, Math.min(100, Math.round((m.shortSentencesCount / total) * 100))),
      mediumPct: Math.max(0, Math.min(100, Math.round((m.mediumSentencesCount / total) * 100))),
      longPct: Math.max(0, Math.min(100, Math.round((m.longSentencesCount / total) * 100)))
    };
  });

  docTargetInput = this.blockService.documentTarget();
  dailyTargetInput = this.blockService.dailyTarget();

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

  onScopeChange(scope: string) {
    if (scope === 'chapter' || scope === 'document') {
      this.analysisScope.set(scope);
    }
  }

  onAudienceChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    this.readabilityService.setTargetAudience(select.value as AudienceLevelId);
  }

  getReadingEaseBarColor(score: number): string {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#059669';
    if (score >= 50) return '#f59e0b';
    if (score >= 30) return '#6366f1';
    return '#f43f5e';
  }

  applyGoals() {
    this.blockService.updateGoals(this.docTargetInput, this.dailyTargetInput);
  }

  recordSnapshot() {
    this.blockService.recordWordCountSnapshot();
  }
}
