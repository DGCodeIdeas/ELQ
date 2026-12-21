import { Component, ChangeDetectionStrategy, OnInit, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  ModelService,
  CuratedModel,
  CustomModel,
  TaskModelConfig,
  ModelCategory,
  ModelApiHost,
  ModelGroupingMode,
  ModelDiagnosticSuiteResult
} from '../../services/model.service';
import { AuthService } from '../../services/auth.service';
import { CryptoService, ApiKeyConfig, ByokProviderId } from '../../services/crypto.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  ModelPickerComponent,
  SegmentedTabsComponent,
  UiSegmentedTab
} from '../ui';

interface VaultProviderCard {
  id: ByokProviderId;
  title: string;
  subtitle: string;
  tierLabel: 'Paid BYOK' | 'Free / Trial';
  requirements: string;
  placeholder: string;
  signupUrl: string;
  supportsBaseUrl?: boolean;
  defaultBaseUrl?: string;
  endpointNote?: string;
}

@Component({
  selector: 'app-models-modal',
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
    ButtonComponent,
    InputComponent,
    ModelPickerComponent,
    SegmentedTabsComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .models-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .health-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      border: none;
      outline: none;
      background-color: var(--ds-bg-elevated);
    }
    .health-banner--online {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
    }
    .health-banner--warning {
      background-color: var(--ds-warning-soft);
      color: var(--ds-warning-text);
    }
    .health-banner--danger {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
    }
    .health-banner--checking {
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-secondary);
    }
    .health-banner-main {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      flex: 1 1 320px;
      min-width: 0;
    }
    .health-banner-icon {
      flex-shrink: 0;
      margin-top: 1px;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .health-banner-body {
      min-width: 0;
      flex: 1 1 auto;
    }
    .health-banner-title-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .health-banner-title {
      font-size: 0.8125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      line-height: 1.3;
    }
    .health-banner-meta {
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--ds-radius-sm);
      border: none;
      outline: none;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
    }
    .health-banner-detail {
      margin: 3px 0 0;
      font-size: 0.75rem;
      line-height: 1.45;
      color: var(--ds-text-secondary);
    }
    .health-banner-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      flex-shrink: 0;
    }
    .models-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .models-search-wrap {
      flex: 1 1 240px;
      max-width: 340px;
    }
    .models-cat-row {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
      padding-bottom: 2px;
      max-width: 100%;
    }
    .models-cat-row::-webkit-scrollbar {
      display: none;
    }
    .models-cat-btn {
      padding: 6px 11px;
      min-height: 34px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .models-cat-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .models-cat-btn--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .group-toggle-wrap {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      flex-shrink: 0;
    }
    .group-toggle-btn {
      border: none;
      outline: none;
      background: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      padding: 5px 10px;
      min-height: 30px;
      border-radius: var(--ds-radius-sm);
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .group-toggle-btn--active {
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      box-shadow: var(--ds-shadow-xs);
    }
    .group-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .group-header-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 2px 2px;
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .group-header-title {
      margin: 0;
      font-size: 0.78125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      letter-spacing: 0.01em;
    }
    .group-header-meta {
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      font-variant-numeric: tabular-nums;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .sync-link-btn {
      border: none;
      outline: none;
      background: transparent;
      padding: 2px 6px;
      min-height: 28px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.71875rem;
      font-weight: 600;
      color: var(--ds-accent-text);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .sync-link-btn:hover:not(:disabled) {
      background-color: var(--ds-bg-subtle);
      text-decoration: underline;
    }
    .sync-link-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .diag-command-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
    }
    .diag-summary-metrics {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
      color: var(--ds-text-secondary);
    }
    .diag-metric-pass { color: var(--ds-success-text); font-weight: 700; }
    .diag-metric-warn { color: var(--ds-warning-text); font-weight: 700; }
    .diag-metric-fail { color: var(--ds-danger-text); font-weight: 700; }
    .diag-toggle-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.75rem;
      color: var(--ds-text-secondary);
      cursor: pointer;
      user-select: none;
    }
    .models-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .model-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      padding: 15px;
      border-radius: var(--ds-radius-lg);
      border: none;
      outline: none;
      background-color: var(--ds-bg-elevated);
      min-width: 0;
    }
    .model-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .model-title {
      margin: 0;
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .model-sub {
      display: block;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      margin-top: 2px;
      overflow-wrap: anywhere;
    }
    .model-desc {
      margin: 6px 0 0;
      font-size: 0.78125rem;
      line-height: 1.48;
      color: var(--ds-text-secondary);
    }
    .model-note-line {
      margin-top: 6px;
      font-size: 0.71875rem;
      line-height: 1.4;
      color: var(--ds-warning-text);
      font-weight: 500;
    }
    .model-spec-col {
      text-align: right;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .model-req-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 12px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      font-size: 0.71875rem;
    }
    .model-req-label {
      display: block;
      font-size: 0.65625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
    }
    .model-req-value {
      display: block;
      color: var(--ds-text-primary);
      font-weight: 600;
      margin-top: 1px;
      word-break: break-word;
    }
    .model-status-line {
      font-size: 0.75rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .status-ok { color: var(--ds-success-text); }
    .status-warn { color: var(--ds-warning-text); }
    .status-err { color: var(--ds-danger-text); }
    .suite-box {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .suite-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.75rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .suite-check-row {
      display: grid;
      grid-template-columns: 16px auto 1fr auto;
      align-items: baseline;
      gap: 8px;
      font-size: 0.71875rem;
      line-height: 1.35;
      padding: 4px 0;
    }
    .suite-check-label {
      font-weight: 600;
      color: var(--ds-text-primary);
      white-space: nowrap;
    }
    .suite-check-detail {
      color: var(--ds-text-secondary);
      overflow-wrap: anywhere;
    }
    .suite-check-ms {
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--ds-text-muted);
      white-space: nowrap;
    }
    .suite-audio-player {
      width: 100%;
      height: 36px;
      margin-top: 4px;
      border-radius: var(--ds-radius-md);
    }
    .suite-image-preview {
      width: 100%;
      max-height: 180px;
      object-fit: cover;
      border-radius: var(--ds-radius-md);
      margin-top: 4px;
    }
    .model-card-foot {
      padding-top: 6px;
      border: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .model-row-between {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .model-role-btn {
      padding: 5px 9px;
      min-height: 30px;
      border-radius: var(--ds-radius-sm);
      border: none;
      outline: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.6875rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .model-role-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .model-role-btn--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .model-link-btn {
      background: transparent;
      border: none;
      outline: none;
      padding: 4px 0;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-warning-text);
      text-decoration: underline;
      cursor: pointer;
    }
    .model-ext-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-accent-text);
      text-decoration: none;
      flex-shrink: 0;
    }
    .model-ext-link:hover {
      text-decoration: underline;
    }
    .model-empty-box {
      padding: 28px 16px;
      text-align: center;
      border: none;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-subtle);
    }
    .vault-field-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .vault-field-row > .vault-grow {
      flex: 1 1 200px;
      min-width: 0;
    }
    .vault-tier-tag {
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--ds-text-muted);
    }
    .vault-tier-tag--paid {
      color: var(--ds-warning-text);
    }
    @media (max-width: 820px) {
      .models-grid-2 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 640px) {
      .models-search-wrap {
        max-width: none;
        width: 100%;
        flex: 1 1 100%;
      }
      .group-toggle-wrap {
        width: 100%;
        display: flex;
      }
      .group-toggle-btn {
        flex: 1 1 0%;
        min-height: 44px;
        font-size: 0.78125rem;
      }
      .models-cat-btn {
        min-height: 44px;
        padding: 0 14px;
        font-size: 0.8125rem;
      }
      .model-role-btn {
        min-height: 44px;
        padding: 0 12px;
        font-size: 0.78125rem;
        flex: 1 1 calc(50% - 4px);
      }
      .sync-link-btn {
        min-height: 44px;
        padding: 0 10px;
        font-size: 0.78125rem;
      }
      .model-req-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .model-req-span-2 {
        grid-column: auto !important;
      }
      .m3-text-input,
      .m3-select-input {
        font-size: 16px;
        min-height: 44px;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="md" ariaLabel="AI Model Hub & Engine Routing" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Multi-Engine AI Routing & Meaningful Diagnostics"
        title="AI Model Hub & Diagnostic Suite"
        subtitle="Verify real JSON grammar, paraphrasing, drafting, chat recall, RAG embeddings, and Gemini 3.8 speech synthesis across free & paid engines"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">hub</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="models-stack">
        <!-- Live Backend Health & Routing Diagnostic Banner (100% Borderless) -->
        @if (modelService.backendHealth(); as health) {
          <div
            class="health-banner"
            role="status"
            [class.health-banner--online]="health.state === 'online'"
            [class.health-banner--warning]="health.state === 'missing_key' || health.state === 'static_spa' || health.state === 'warmup'"
            [class.health-banner--danger]="health.state === 'forbidden' || health.state === 'unreachable'"
            [class.health-banner--checking]="health.state === 'checking' || health.state === 'untested'"
          >
            <div class="health-banner-main">
              <mat-icon fontSet="material-symbols-rounded" class="health-banner-icon" aria-hidden="true">
                {{
                  health.state === 'online'
                    ? 'check_circle'
                    : (health.state === 'checking' || health.state === 'untested')
                      ? 'sync'
                      : (health.state === 'forbidden' || health.state === 'unreachable')
                        ? 'error'
                        : 'warning'
                }}
              </mat-icon>
              <div class="health-banner-body">
                <div class="health-banner-title-row">
                  <span class="health-banner-title">{{ health.summary }}</span>
                  @if (health.httpStatus > 0 || health.latencyMs > 0) {
                    <span class="health-banner-meta">
                      {{ health.httpStatus > 0 ? 'HTTP ' + health.httpStatus : 'LOCAL' }} · {{ health.latencyMs }}ms
                    </span>
                  }
                </div>
                <p class="health-banner-detail">{{ health.detail }}</p>
              </div>
            </div>

            <div class="health-banner-actions">
              @if (health.state === 'static_spa' || health.state === 'missing_key') {
                <app-ui-button variant="primary" size="xs" (click)="setActiveTab('vault')">
                  <mat-icon fontSet="material-symbols-rounded">vpn_key</mat-icon>
                  <span>Free Key Vault</span>
                </app-ui-button>
                <app-ui-button variant="secondary" size="xs" (click)="setActiveTab('custom')">
                  <mat-icon fontSet="material-symbols-rounded">dns</mat-icon>
                  <span>Custom &amp; Local</span>
                </app-ui-button>
              }
              <app-ui-button
                variant="secondary"
                size="xs"
                [loading]="health.state === 'checking'"
                (click)="recheckBackendHealth()"
              >
                <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
                <span>{{ health.state === 'checking' ? 'Checking...' : 'Re-check' }}</span>
              </app-ui-button>
            </div>
          </div>
        }

        <app-ui-segmented-tabs
          [tabs]="hubTabs()"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="md"
          ariaLabel="Model Hub sections"
          (activeIdChange)="setActiveTab($event)"
        ></app-ui-segmented-tabs>

        @if (activeTab() === 'curated' || activeTab() === 'paid') {
          <div class="models-stack">
            @if (activeTab() === 'paid') {
              <app-ui-alert-callout
                tone="warning"
                [compact]="true"
                title="Paid BYOK only · No silent fallback"
                description="Arena AI and paid Gemini 4 models need paid or promo balance. arena-auto is tuned for coding — pick a direct model for prose."
              ></app-ui-alert-callout>
            }

            <!-- Search, Grouping Toggle & Provider Filter Row -->
            <div class="models-toolbar">
              <div class="models-search-wrap">
                <app-ui-input
                  size="sm"
                  [value]="searchQuery()"
                  (valueChange)="searchQuery.set($event)"
                  [showClear]="true"
                  placeholder="Search models, creators, hosts, or modalities..."
                  ariaLabel="Search models"
                ></app-ui-input>
              </div>

              <div class="group-toggle-wrap" role="group" aria-label="Group models by">
                <button
                  type="button"
                  class="group-toggle-btn"
                  [class.group-toggle-btn--active]="modelService.groupingMode() === 'creator'"
                  (click)="setGroupingMode('creator')"
                >By Creator</button>
                <button
                  type="button"
                  class="group-toggle-btn"
                  [class.group-toggle-btn--active]="modelService.groupingMode() === 'host'"
                  (click)="setGroupingMode('host')"
                >By API Host</button>
              </div>
            </div>

            @if (activeTab() === 'curated') {
              <div class="models-cat-row" role="tablist" aria-label="Filter free models by API host">
                @for (cat of freeCategoryFilters; track cat.id) {
                  <button
                    type="button"
                    (click)="selectFreeCategory(cat.id, cat.apiHost)"
                    class="models-cat-btn"
                    [class.models-cat-btn--active]="selectedCategory() === cat.id"
                  >
                    {{ cat.label }} ({{ countFreeCategory(cat.id) }})
                  </button>
                }
              </div>
            } @else {
              <div class="models-cat-row" role="tablist" aria-label="Filter paid models by API host">
                @for (pcat of paidCategoryFilters; track pcat.id) {
                  <button
                    type="button"
                    (click)="selectPaidCategory(pcat.id, pcat.apiHost)"
                    class="models-cat-btn"
                    [class.models-cat-btn--active]="selectedPaidCategory() === pcat.id"
                  >
                    {{ pcat.label }} ({{ countPaidCategory(pcat.id) }})
                  </button>
                }
              </div>
            }

            <!-- Diagnostic Summary Bar -->
            <div class="diag-command-bar">
              <div class="diag-summary-metrics">
                <span class="diag-metric-pass">Passed: {{ suiteSummary().passed }}</span>
                <span class="diag-metric-warn">Degraded: {{ suiteSummary().degraded }}</span>
                <span class="diag-metric-fail">Failed: {{ suiteSummary().failed }}</span>
                <span>Untested: {{ suiteSummary().untested }}</span>
                @if (modelService.pollinationsCooldownRemainingSec() > 0) {
                  <span class="diag-metric-warn eloqui-mono">
                    Pollinations limit: {{ modelService.pollinationsCooldownRemainingSec() }}s
                  </span>
                }
              </div>

              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                @if (activeTab() === 'curated') {
                  <label class="diag-toggle-label" title="When enabled, Pollinations 402 rate limits automatically fall back to Gemini 4 Hydrogen and mark the test Degraded">
                    <input
                      type="checkbox"
                      [ngModel]="allowPollinationsFallback()"
                      (ngModelChange)="allowPollinationsFallback.set($event)"
                    />
                    <span>Pollinations 402 → Gemini Fallback</span>
                  </label>
                }

                @if (modelService.isBatchTesting()) {
                  <app-ui-button variant="danger" size="xs" (click)="modelService.stopBatchSuite()">
                    <mat-icon fontSet="material-symbols-rounded">stop_circle</mat-icon>
                    <span>Stop ({{ modelService.batchCompletedCount() }} / {{ modelService.batchTotalCount() }})</span>
                  </app-ui-button>
                } @else {
                  <app-ui-button
                    variant="primary"
                    size="xs"
                    [disabled]="visibleRoster().length === 0"
                    (click)="testAllVisible()"
                  >
                    <mat-icon fontSet="material-symbols-rounded">fact_check</mat-icon>
                    <span>Test Visible ({{ visibleRoster().length }})</span>
                  </app-ui-button>
                }
              </div>
            </div>

            <!-- Grouped Model Sections (Creator or API Host) -->
            @for (group of groupedVisibleRoster(); track group.key) {
              <section class="group-section">
                <div class="group-header-row">
                  <h3 class="group-header-title">
                    {{ group.label }}
                    <span class="eloqui-tabular" style="color:var(--ds-text-muted);font-weight:500;"> · {{ group.items.length }}</span>
                  </h3>

                  @if (group.apiHost && modelService.isSyncableHost(group.apiHost)) {
                    @let syncState = modelService.getProviderSyncState(group.apiHost);
                    @let cooldown = modelService.getProviderCooldownRemainingSec(group.apiHost);
                    <div class="group-header-meta">
                      @if (syncState.status === 'syncing') {
                        <span>Syncing live list...</span>
                      } @else if (cooldown > 0) {
                        <span class="status-warn">Rate limited · retry in {{ cooldown }}s</span>
                      } @else if (syncState.lastSyncedAt) {
                        <span>Synced {{ modelService.formatLastSynced(syncState.lastSyncedAt) }}</span>
                      } @else if (syncState.error) {
                        <span class="status-err">{{ syncState.error }}</span>
                      } @else {
                        <span>Curated list</span>
                      }
                      <button
                        type="button"
                        class="sync-link-btn"
                        [disabled]="syncState.status === 'syncing' || cooldown > 0"
                        (click)="refreshSingleProvider(group.apiHost)"
                      >
                        <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;">refresh</mat-icon>
                        <span>Refresh</span>
                      </button>
                    </div>
                  }
                </div>

                <div class="models-grid-2">
                  @for (m of group.items; track m.id) {
                    <div class="model-card">
                      <div>
                        <div class="model-head">
                          <div style="min-width:0;">
                            <h4 class="model-title">{{ m.name }}</h4>
                            <span class="model-sub">
                              {{ modelService.groupingMode() === 'creator' ? m.apiHostLabel : m.creator }} · {{ m.architecture }} · {{ m.modality | uppercase }}@if (m.isLiveSynced) { · Live}
                            </span>
                          </div>
                          <div class="model-spec-col">
                            <span class="model-sub eloqui-mono" style="margin-top:0;color:var(--ds-text-primary);font-weight:600;">{{ m.contextWindow }}</span>
                            <span class="model-sub eloqui-tabular">{{ m.speedTokPerSec }}</span>
                          </div>
                        </div>

                        <p class="model-desc">{{ m.description }}</p>

                        @if (m.routingNote) {
                          <div class="model-note-line">{{ m.routingNote }}</div>
                        }

                        <div class="model-req-grid" style="margin-top:10px;">
                          <div>
                            <span class="model-req-label">Key / Auth</span>
                            @if (m.keyRequirement === 'built-in') {
                              <span class="model-req-value status-ok">{{ m.authSummary }}</span>
                            } @else if (m.keyRequirement === 'none') {
                              <span class="model-req-value status-warn">{{ m.authSummary }}</span>
                            } @else if (m.vaultProvider === 'arena') {
                              @if (modelService.hasKeyForModel(m)) {
                                <span class="model-req-value status-ok">Vault Key Ready · Paid BYOK</span>
                              } @else {
                                <span class="model-req-value status-err">Missing Arena Key</span>
                              }
                            } @else if (m.keyRequirement === 'paid-key') {
                              <span class="model-req-value status-warn">{{ m.authSummary }}</span>
                            } @else if (modelService.hasKeyForModel(m)) {
                              <span class="model-req-value status-ok">Vault Key Ready</span>
                            } @else {
                              <span class="model-req-value status-err">Missing Key · {{ m.authSummary }}</span>
                            }
                          </div>

                          <div>
                            <span class="model-req-label">Limits &amp; Quotas</span>
                            <span class="model-req-value">{{ m.rateLimitSummary }}</span>
                          </div>

                          <div class="model-req-span-2" style="grid-column: span 2 / span 2;">
                            <span class="model-req-label">Notes</span>
                            <span class="model-sub" style="margin-top:1px;">{{ m.limitations[0] }}</span>
                          </div>
                        </div>

                        @if (getSuite(m.id); as suite) {
                          <div class="suite-box" style="margin-top:10px;">
                            <div class="suite-header">
                              @if (suite.status === 'running') {
                                <span class="model-status-line" style="color:var(--ds-accent-text);">
                                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">progress_activity</mat-icon>
                                  Running {{ m.modality === 'text' ? '4-task writing' : m.modality }} suite...
                                </span>
                              } @else if (suite.status === 'passed') {
                                <span class="model-status-line status-ok">
                                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">check_circle</mat-icon>
                                  Verified ({{ suite.passedCount }}/{{ suite.checks.length }})
                                  @if (suite.rawModelReported) {
                                    · {{ suite.rawModelReported }}
                                  }
                                </span>
                              } @else if (suite.status === 'degraded') {
                                <span class="model-status-line status-warn">
                                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">warning</mat-icon>
                                  {{ suite.fallbackUsed ? 'Degraded (Fallback)' : 'Partial Pass' }}
                                </span>
                              } @else {
                                <span class="model-status-line status-err">
                                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">error</mat-icon>
                                  Failed@if (suite.retryAfterSec) { · retry in {{ suite.retryAfterSec }}s}
                                </span>
                              }
                              @if (suite.totalLatencyMs) {
                                <span class="eloqui-mono" style="color:var(--ds-text-muted);">{{ suite.totalLatencyMs }}ms</span>
                              }
                            </div>

                            @if (suite.routingMode) {
                              <div class="model-sub eloqui-mono" style="margin-top:0;">X-Arena-Routing-Mode: {{ suite.routingMode }}</div>
                            }

                            @if (suite.fallbackUsed && suite.fallbackReason) {
                              <div class="model-sub status-warn" style="margin-top:0;">
                                {{ suite.fallbackReason }} → {{ suite.fallbackModelId || 'gemini-4-hydrogen' }}
                              </div>
                            }

                            @if (suite.error && suite.checks.length === 0) {
                              <div class="model-sub status-err" style="margin-top:0;">{{ suite.error }}</div>
                            }

                            @for (chk of suite.checks; track chk.taskId) {
                              <div class="suite-check-row">
                                <mat-icon
                                  fontSet="material-symbols-rounded"
                                  style="font-size:14px;width:14px;height:14px;"
                                  [class.status-ok]="chk.status === 'passed'"
                                  [class.status-warn]="chk.status === 'degraded'"
                                  [class.status-err]="chk.status === 'failed'"
                                >
                                  {{ chk.status === 'passed' ? 'check' : chk.status === 'degraded' ? 'warning' : 'close' }}
                                </mat-icon>
                                <span class="suite-check-label">{{ chk.label }}</span>
                                <span class="suite-check-detail">{{ chk.detail }}</span>
                                <span class="suite-check-ms">{{ chk.latencyMs }}ms</span>
                              </div>
                            }

                            @if (suite.audioBase64) {
                              <audio
                                controls
                                class="suite-audio-player"
                                [src]="'data:' + (suite.audioMimeType || 'audio/wav') + ';base64,' + suite.audioBase64"
                              ></audio>
                            }

                            @if (suite.imageDataUrl) {
                              <img
                                [src]="suite.imageDataUrl"
                                [alt]="m.name + ' generated output preview'"
                                class="suite-image-preview"
                              />
                            }
                          </div>
                        }
                      </div>

                      <div class="model-card-foot">
                        <div class="model-row-between">
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <app-ui-button
                              variant="outline"
                              size="xs"
                              [loading]="getSuite(m.id)?.status === 'running' || modelService.batchCurrentModelId() === m.id"
                              [disabled]="modelService.isBatchTesting() && modelService.batchCurrentModelId() !== m.id"
                              (click)="runSingleSuite(m)"
                            >
                              <mat-icon fontSet="material-symbols-rounded">science</mat-icon>
                              <span>{{ getSuite(m.id)?.status === 'running' ? 'Testing...' : 'Run Suite' }}</span>
                            </app-ui-button>

                            @if (m.vaultProvider && !modelService.hasKeyForModel(m)) {
                              <button
                                type="button"
                                (click)="openKeyVaultForProvider(m.vaultProvider)"
                                class="model-link-btn"
                              >
                                Add Key in Vault
                              </button>
                            }
                          </div>

                          @if (m.keySetupUrl) {
                            <a [href]="m.keySetupUrl" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                              <span>Get Key</span>
                              <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;">open_in_new</mat-icon>
                            </a>
                          }
                        </div>

                        @if (m.modality === 'text') {
                          <div class="model-row-between">
                            <span style="font-size:0.71875rem;color:var(--ds-text-muted);">Assign role:</span>
                            <div style="display:flex;gap:4px;flex-wrap:wrap;flex:1 1 auto;justify-content:flex-end;">
                              <button
                                type="button"
                                (click)="assignRole('grammar', m.id)"
                                class="model-role-btn"
                                [class.model-role-btn--active]="modelService.taskRoles().grammarModelId === m.id"
                              >Grammar</button>
                              <button
                                type="button"
                                (click)="assignRole('drafting', m.id)"
                                class="model-role-btn"
                                [class.model-role-btn--active]="modelService.taskRoles().draftingModelId === m.id"
                              >Drafting</button>
                              <button
                                type="button"
                                (click)="assignRole('paraphrase', m.id)"
                                class="model-role-btn"
                                [class.model-role-btn--active]="modelService.taskRoles().paraphraseModelId === m.id"
                              >Paraphrase</button>
                              <button
                                type="button"
                                (click)="assignRole('chat', m.id)"
                                class="model-role-btn"
                                [class.model-role-btn--active]="modelService.taskRoles().chatModelId === m.id"
                              >Chat</button>
                            </div>
                          </div>
                        } @else {
                          <div class="model-sub" style="margin-top:0;">
                            Specialized {{ m.modality | uppercase }} engine.
                          </div>
                        }
                      </div>
                    </div>
                  }
                </div>
              </section>
            }

            @if (visibleRoster().length === 0) {
              <div class="model-empty-box">
                <div style="font-size:0.875rem;font-weight:600;color:var(--ds-text-primary);">No matching models found.</div>
                <div class="model-sub" style="margin-top:4px;">Try clearing your search or choosing another filter.</div>
              </div>
            }
          </div>
        }

        @if (activeTab() === 'custom') {
          <div class="models-stack">
            <app-ui-container surface="elevated" padding="md" radius="lg" border="none">
              <div class="models-stack">
                <div class="model-row-between">
                  <div>
                    <h3 class="model-title">Add Any Cloud Model by ID</h3>
                    <span class="model-sub">Use any model from Google AI Studio, Arena AI, OpenRouter, Groq, Hugging Face, Mistral, Cohere, Cerebras, Together, or Pollinations without entering a server URL.</span>
                  </div>
                </div>

                @if (quickAddNotice()) {
                  <app-ui-alert-callout tone="success" [compact]="true" [description]="quickAddNotice()!"></app-ui-alert-callout>
                }

                <div class="m3-grid-2">
                  <div class="m3-field-group">
                    <label class="m3-field-label">Cloud Provider</label>
                    <select [(ngModel)]="quickProvider" class="m3-select-input">
                      <option value="auto">Auto / Direct ID (Gemini or org/model)</option>
                      <option value="gemini">Google AI Studio (Gemini ID)</option>
                      <option value="arena">Arena AI · Paid BYOK (arena:...)</option>
                      <option value="openrouter">OpenRouter (any org/model)</option>
                      <option value="groq">Groq Cloud (groq:...)</option>
                      <option value="huggingface">Hugging Face Router (hf:...)</option>
                      <option value="mistral">Mistral La Plateforme (mistral-api:...)</option>
                      <option value="cohere">Cohere Trial (cohere:...)</option>
                      <option value="cerebras">Cerebras Cloud (cerebras:...)</option>
                      <option value="together">Together AI (together:...)</option>
                      <option value="pollinations">Pollinations (pollinations-...)</option>
                    </select>
                  </div>

                  <div class="m3-field-group">
                    <label class="m3-field-label">Model Identifier</label>
                    <input
                      type="text"
                      [(ngModel)]="quickModelId"
                      (keydown.enter)="saveQuickCloudModel()"
                      placeholder="e.g. gemini-4-hydrogen or arena:claude-opus-5.5"
                      class="m3-text-input m3-mono-input"
                    />
                  </div>
                </div>

                <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
                  <app-ui-button
                    variant="primary"
                    size="sm"
                    [disabled]="!quickModelId.trim()"
                    (click)="saveQuickCloudModel()"
                  >
                    <mat-icon fontSet="material-symbols-rounded">add_circle</mat-icon>
                    <span>Add & Make Selectable</span>
                  </app-ui-button>
                </div>
              </div>
            </app-ui-container>

            <div class="model-row-between">
              <div>
                <h3 class="model-title">Self-Hosted & Private Custom Endpoints</h3>
                <span class="model-sub">Connect local Ollama (11434), LM Studio (1234), vLLM, or private OpenAI-compatible endpoints (expose localhost via tunnel for cloud previews)</span>
              </div>
              <app-ui-button variant="primary" size="sm" (click)="isAddingCustom.set(!isAddingCustom())">
                <mat-icon fontSet="material-symbols-rounded">{{ isAddingCustom() ? 'close' : 'add' }}</mat-icon>
                <span>{{ isAddingCustom() ? 'Cancel' : 'Add Custom Endpoint' }}</span>
              </app-ui-button>
            </div>

            @if (isAddingCustom()) {
              <app-ui-container surface="elevated" padding="md" radius="lg" border="none">
                <div class="models-stack">
                  <div class="model-row-between">
                    <span class="m3-section-label" style="margin:0;">Configure Custom Model Endpoint</span>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <span style="font-size:0.75rem;color:var(--ds-text-muted);">Presets:</span>
                      <app-ui-button variant="outline" size="xs" (click)="applyPreset('ollama')">Local Ollama</app-ui-button>
                      <app-ui-button variant="outline" size="xs" (click)="applyPreset('lmstudio')">LM Studio</app-ui-button>
                    </div>
                  </div>

                  @if (customFormError()) {
                    <app-ui-alert-callout tone="danger" [compact]="true" [description]="customFormError()!"></app-ui-alert-callout>
                  }

                  <div class="m3-grid-2">
                    <div class="m3-field-group">
                      <label class="m3-field-label">Model Name / Identifier</label>
                      <input type="text" [(ngModel)]="newModel.name" placeholder="e.g. llama3.3:70b" class="m3-text-input" />
                    </div>
                    <div class="m3-field-group">
                      <label class="m3-field-label">Provider Protocol</label>
                      <select [(ngModel)]="newModel.providerType" class="m3-select-input">
                        <option value="ollama">Ollama (Local / Tunneled Node)</option>
                        <option value="openai-compatible">OpenAI-Compatible Endpoint</option>
                        <option value="custom-endpoint">Custom HTTP Endpoint</option>
                      </select>
                    </div>
                    <div class="m3-field-group" style="grid-column:span 2 / span 2;">
                      <label class="m3-field-label">Endpoint URL</label>
                      <input type="text" [(ngModel)]="newModel.endpointUrl" placeholder="http://localhost:11434/v1/chat/completions" class="m3-text-input m3-mono-input" />
                    </div>
                    <div class="m3-field-group">
                      <label class="m3-field-label">API Key (Optional)</label>
                      <input type="password" [(ngModel)]="newModel.apiKey" placeholder="Bearer key if protected" class="m3-text-input" />
                    </div>
                    <div class="m3-field-group">
                      <label class="m3-field-label">Context Window (Tokens)</label>
                      <input type="number" [(ngModel)]="newModel.contextWindow" class="m3-text-input eloqui-tabular" />
                    </div>
                    <div class="m3-field-group" style="grid-column:span 2 / span 2;">
                      <label class="m3-field-label">Description / Notes</label>
                      <input type="text" [(ngModel)]="newModel.description" placeholder="Notes on specialization or quantization" class="m3-text-input" />
                    </div>
                  </div>

                  <div style="display:flex;justify-content:flex-end;gap:8px;">
                    <app-ui-button variant="ghost" size="sm" (click)="isAddingCustom.set(false)">Cancel</app-ui-button>
                    <app-ui-button variant="primary" size="sm" (click)="saveNewCustomModel()">Save Model</app-ui-button>
                  </div>
                </div>
              </app-ui-container>
            }

            @if (modelService.customModels().length === 0 && !isAddingCustom()) {
              <div class="model-empty-box">
                <div style="font-size:0.875rem;font-weight:600;color:var(--ds-text-primary);">No custom models configured yet.</div>
                <div class="model-sub" style="margin-top:4px;">Add your Ollama node, LM Studio server, or private vLLM endpoint to run diagnostics and assign writing roles.</div>
              </div>
            }

            @for (m of modelService.customModels(); track m.id) {
              <div class="model-card">
                <div class="model-head">
                  <div style="min-width:0;">
                    <h4 class="model-title">{{ m.name }}</h4>
                    <span class="model-sub eloqui-mono">{{ m.providerType }} · {{ m.endpointUrl }}</span>
                    <p class="model-desc" style="margin-top:4px;">{{ m.description }}</p>
                  </div>

                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <app-ui-button
                      variant="outline"
                      size="xs"
                      [loading]="testingCustomId() === m.id"
                      (click)="testCustomModel(m)"
                    >
                      <mat-icon fontSet="material-symbols-rounded">science</mat-icon>
                      <span>{{ testingCustomId() === m.id ? 'Testing...' : 'Run Suite' }}</span>
                    </app-ui-button>

                    @if (confirmDeleteId() === m.id) {
                      <app-ui-button variant="danger" size="xs" (click)="confirmDeleteModel(m.id)">Confirm</app-ui-button>
                      <app-ui-button variant="ghost" size="xs" (click)="confirmDeleteId.set(null)">Cancel</app-ui-button>
                    } @else {
                      <app-ui-button variant="ghost" size="xs" [iconOnly]="true" ariaLabel="Remove custom model" (click)="confirmDeleteId.set(m.id)">
                        <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-danger-text);">delete</mat-icon>
                      </app-ui-button>
                    }
                  </div>
                </div>

                @if (getSuite(m.id); as customSuite) {
                  <div class="suite-box">
                    <div class="suite-header">
                      <span [class.status-ok]="customSuite.status === 'passed'" [class.status-err]="customSuite.status === 'failed'">
                        {{ customSuite.status === 'passed' ? 'Verified' : 'Failed' }}
                      </span>
                      @if (customSuite.totalLatencyMs) {
                        <span class="eloqui-mono">{{ customSuite.totalLatencyMs }}ms</span>
                      }
                    </div>
                    @if (customSuite.error && customSuite.checks.length === 0) {
                      <span class="model-sub status-err">{{ customSuite.error }}</span>
                    }
                    @for (chk of customSuite.checks; track chk.taskId) {
                      <div class="suite-check-row">
                        <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;" [class.status-ok]="chk.status === 'passed'" [class.status-err]="chk.status === 'failed'">
                          {{ chk.status === 'passed' ? 'check' : 'close' }}
                        </mat-icon>
                        <span class="suite-check-label">{{ chk.label }}</span>
                        <span class="suite-check-detail">{{ chk.detail }}</span>
                        <span class="suite-check-ms">{{ chk.latencyMs }}ms</span>
                      </div>
                    }
                  </div>
                }

                <div class="model-card-foot">
                  <div class="model-row-between">
                    <span style="font-size:0.71875rem;color:var(--ds-text-muted);">Assign to Task:</span>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button type="button" (click)="assignRole('grammar', m.id)" class="model-role-btn" [class.model-role-btn--active]="modelService.taskRoles().grammarModelId === m.id">Grammar</button>
                      <button type="button" (click)="assignRole('drafting', m.id)" class="model-role-btn" [class.model-role-btn--active]="modelService.taskRoles().draftingModelId === m.id">Drafting</button>
                      <button type="button" (click)="assignRole('paraphrase', m.id)" class="model-role-btn" [class.model-role-btn--active]="modelService.taskRoles().paraphraseModelId === m.id">Paraphrase</button>
                      <button type="button" (click)="assignRole('chat', m.id)" class="model-role-btn" [class.model-role-btn--active]="modelService.taskRoles().chatModelId === m.id">Chat</button>
                    </div>
                  </div>
                </div>
              </div>
            }
          </div>
        }

        @if (activeTab() === 'assignments') {
          <app-ui-container surface="elevated" padding="md" radius="lg" border="none">
            <div class="models-stack">
              <div>
                <h3 class="model-title">Active Task Routing Matrix</h3>
                <span class="model-sub">Assign any verified text model across Free, Paid, or Custom nodes to each writing workflow.</span>
              </div>

              <div class="models-grid-2">
                @for (roleDef of roleCards; track roleDef.key) {
                  <div class="model-card" style="background-color:var(--ds-bg-subtle);">
                    <div class="model-row-between">
                      <span class="model-title">{{ roleDef.title }}</span>
                      <span class="status-ok" style="font-size:0.71875rem;font-weight:700;">Active</span>
                    </div>
                    <p class="model-desc" style="margin-top:0;">{{ roleDef.description }}</p>
                    <div class="m3-field-group">
                      <label class="m3-field-label">Assigned Model</label>
                      <app-ui-model-picker
                        label=""
                        [modelId]="getRoleModelId(roleDef.key)"
                        (modelIdChange)="assignRole(roleDef.key, $event)"
                        [ariaLabel]="roleDef.title + ' assigned model'"
                      ></app-ui-model-picker>
                    </div>
                  </div>
                }
              </div>
            </div>
          </app-ui-container>
        }

        @if (activeTab() === 'vault') {
          <div class="models-stack">
            <app-ui-alert-callout
              tone="info"
              title="API Key Vault · Paid &amp; Free Providers"
              description="Built-in Gemini models run automatically with no key required. Store encrypted keys here for Arena AI (Paid BYOK) and external free/trial providers. Live model lists sync lazily per provider only when you open or refresh them."
            ></app-ui-alert-callout>

            @if (vaultNotice()) {
              <app-ui-alert-callout tone="success" [compact]="true" [description]="vaultNotice()!"></app-ui-alert-callout>
            }

            <div class="models-grid-2">
              @for (vp of vaultProviders; track vp.id) {
                @let vpHost = toApiHost(vp.id);
                <div class="model-card">
                  <div class="model-row-between">
                    <div style="min-width:0;">
                      <span class="vault-tier-tag" [class.vault-tier-tag--paid]="vp.tierLabel === 'Paid BYOK'">{{ vp.tierLabel }}</span>
                      <h4 class="model-title">{{ vp.title }}</h4>
                      <span class="model-sub">{{ vp.subtitle }}</span>
                    </div>
                    <a [href]="vp.signupUrl" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                      <span>Get Key</span>
                      <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">open_in_new</mat-icon>
                    </a>
                  </div>

                  <div class="model-sub" style="margin-top:0;color:var(--ds-text-secondary);">
                    <strong>Requirements:</strong> {{ vp.requirements }}
                  </div>

                  @if (vp.supportsBaseUrl) {
                    <div class="m3-field-group">
                      <label class="m3-field-label">OpenAI-Compatible Base URL</label>
                      <app-ui-input
                        size="sm"
                        [monospace]="true"
                        [placeholder]="vp.defaultBaseUrl || 'https://api.arena.ai/v1'"
                        [value]="getVaultUrlInput(vp.id)"
                        (valueChange)="setVaultUrlInput(vp.id, $event)"
                        ariaLabel="Arena API base URL"
                      ></app-ui-input>
                      @if (vp.endpointNote) {
                        <span class="model-sub">{{ vp.endpointNote }}</span>
                      }
                    </div>
                  }

                  <div class="vault-field-row">
                    <div class="vault-grow">
                      <app-ui-input
                        type="password"
                        size="sm"
                        [monospace]="true"
                        [placeholder]="vp.placeholder"
                        [value]="getVaultInput(vp.id)"
                        (valueChange)="setVaultInput(vp.id, $event)"
                        [ariaLabel]="vp.title + ' API key'"
                      ></app-ui-input>
                    </div>
                    <app-ui-button variant="primary" size="sm" (click)="saveVaultKey(vp.id, vp.supportsBaseUrl)">
                      {{ vp.supportsBaseUrl ? 'Save & Verify' : (cryptoService.getActiveKeyForProvider(vp.id) ? 'Update' : 'Save Key') }}
                    </app-ui-button>
                  </div>

                  @if (vpHost && modelService.isSyncableHost(vpHost)) {
                    @let syncState = modelService.getProviderSyncState(vpHost);
                    @let cooldown = modelService.getProviderCooldownRemainingSec(vpHost);
                    <div class="group-header-meta" style="padding-top:2px;">
                      @if (syncState.status === 'syncing') {
                        <span>Syncing live models...</span>
                      } @else if (cooldown > 0) {
                        <span class="status-warn">Rate limited · retry in {{ cooldown }}s</span>
                      } @else if (syncState.status === 'synced' && syncState.lastSyncedAt) {
                        <span class="status-ok">Verified · {{ syncState.count || 0 }} models · {{ modelService.formatLastSynced(syncState.lastSyncedAt) }}</span>
                      } @else if (syncState.error) {
                        <span class="status-err">{{ syncState.error }}</span>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        }
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start>
          <span>Primary Drafting Engine: <strong>{{ modelService.getModelNameById(modelService.taskRoles().draftingModelId) }}</strong></span>
        </div>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ModelsModalComponent implements OnInit {
  modelService = inject(ModelService);
  authService = inject(AuthService);
  cryptoService = inject(CryptoService);
  @Output() close = new EventEmitter<void>();

  ngOnInit() {
    void this.modelService.checkBackendHealth();
  }

  recheckBackendHealth() {
    void this.modelService.checkBackendHealth();
  }

  activeTab = signal<'curated' | 'paid' | 'custom' | 'assignments' | 'vault'>('curated');
  selectedCategory = signal<ModelCategory | 'all'>('all');
  selectedPaidCategory = signal<'all' | 'arena' | 'gemini-paid'>('all');
  searchQuery = signal<string>('');
  isAddingCustom = signal<boolean>(false);
  testingCustomId = signal<string | null>(null);
  confirmDeleteId = signal<string | null>(null);
  customFormError = signal<string | null>(null);
  vaultNotice = signal<string | null>(null);
  quickAddNotice = signal<string | null>(null);
  allowPollinationsFallback = signal<boolean>(true);
  quickProvider = 'auto';
  quickModelId = '';

  readonly freeCategoryFilters: { id: ModelCategory | 'all'; label: string; apiHost?: ModelApiHost }[] = [
    { id: 'all', label: 'All Free' },
    { id: 'gemini', label: 'Google AI Studio', apiHost: 'google-ai' },
    { id: 'openrouter', label: 'OpenRouter :free', apiHost: 'openrouter' },
    { id: 'groq', label: 'Groq Cloud', apiHost: 'groq' },
    { id: 'cerebras', label: 'Cerebras', apiHost: 'cerebras' },
    { id: 'mistral', label: 'Mistral', apiHost: 'mistral' },
    { id: 'cohere', label: 'Cohere', apiHost: 'cohere' },
    { id: 'huggingface', label: 'Hugging Face', apiHost: 'huggingface' },
    { id: 'together', label: 'Together AI', apiHost: 'together' },
    { id: 'instant-free', label: 'Pollinations', apiHost: 'pollinations' },
    { id: 'local', label: 'Local Ollama', apiHost: 'ollama' }
  ];

  readonly paidCategoryFilters: { id: 'all' | 'arena' | 'gemini-paid'; label: string; apiHost?: ModelApiHost }[] = [
    { id: 'all', label: 'All Paid BYOK' },
    { id: 'arena', label: 'Arena AI', apiHost: 'arena' },
    { id: 'gemini-paid', label: 'Google AI Studio (Paid)', apiHost: 'google-ai' }
  ];

  readonly roleCards: { key: 'grammar' | 'drafting' | 'paraphrase' | 'chat'; title: string; description: string }[] = [
    {
      key: 'grammar',
      title: 'Linguix Grammar & Clarity',
      description: 'Powers continuous spelling, typo detection, conciseness, and structured JSON proofreading.'
    },
    {
      key: 'drafting',
      title: 'Notion Slash (/) Drafting',
      description: 'Powers inline block generation, scene continuation, and narrative drafting.'
    },
    {
      key: 'paraphrase',
      title: 'Register-Aware Paraphrasing',
      description: 'Powers human-sounding rewrites tailored to Novels (SFW/NSFW), Academic, and Legal registers.'
    },
    {
      key: 'chat',
      title: 'Eloqui Assistant Chat',
      description: 'Powers sidebar dialogue, RAG manuscript Q&A, and multi-turn plot brainstorming.'
    }
  ];

  readonly vaultProviders: VaultProviderCard[] = [
    {
      id: 'arena',
      title: 'Arena AI',
      subtitle: 'arena-auto router + direct Gemini 4, Claude 5, GPT-5 & Muse models',
      tierLabel: 'Paid BYOK',
      requirements: 'Paid or promotional balance required for direct models. Calls use Authorization: Bearer with no silent fallback.',
      placeholder: 'arena_...',
      signupUrl: 'https://arena.ai',
      supportsBaseUrl: true,
      defaultBaseUrl: 'https://api.arena.ai/v1',
      endpointNote: 'Anthropic-compatible root URL: https://api.arena.ai (without /v1).'
    },
    {
      id: 'openrouter',
      title: 'OpenRouter (:free & Auto-Router)',
      subtitle: 'Gemma 4 31B, Nemotron Ultra/Super/Lightning, openrouter/free',
      tierLabel: 'Free / Trial',
      requirements: 'Free signup key (no card). 20 RPM; 50 RPD (<$10 credits) or 1,000 RPD ($10+ lifetime).',
      placeholder: 'sk-or-v1-...',
      signupUrl: 'https://openrouter.ai/keys'
    },
    {
      id: 'groq',
      title: 'Groq Cloud LPU',
      subtitle: 'GPT-OSS 120B, GPT-OSS 20B, Qwen 3.8 27B, Whisper Large v3 Turbo',
      tierLabel: 'Free / Trial',
      requirements: 'Free signup key, no credit card. 30 RPM, generous daily quotas.',
      placeholder: 'gsk_...',
      signupUrl: 'https://console.groq.com/keys'
    },
    {
      id: 'cerebras',
      title: 'Cerebras Wafer-Scale Cloud',
      subtitle: 'GPT-OSS 120B, Qwen 3.8 27B, Inkling 2 Small at 1,800+ tok/s',
      tierLabel: 'Free / Trial',
      requirements: 'Developer key from cloud.cerebras.ai.',
      placeholder: 'csk-...',
      signupUrl: 'https://cloud.cerebras.ai/'
    },
    {
      id: 'mistral',
      title: 'Mistral La Plateforme',
      subtitle: 'Mistral Small Latest, Mistral Nemo 12B',
      tierLabel: 'Free / Trial',
      requirements: 'Free Experiment tier key (console.mistral.ai). 1 RPS limit.',
      placeholder: 'mistral key...',
      signupUrl: 'https://console.mistral.ai/api-keys/'
    },
    {
      id: 'cohere',
      title: 'Cohere Trial API',
      subtitle: 'Command A, Command R7B',
      tierLabel: 'Free / Trial',
      requirements: 'Free Trial key without card. Capped at 20 RPM and 1,000 calls/month.',
      placeholder: 'cohere trial key...',
      signupUrl: 'https://dashboard.cohere.com/api-keys'
    },
    {
      id: 'huggingface',
      title: 'Hugging Face Inference Router',
      subtitle: 'Mistral Small 24B & Command A via router.huggingface.co/v1',
      tierLabel: 'Free / Trial',
      requirements: 'HF_TOKEN with active monthly free Inference Providers credits.',
      placeholder: 'hf_...',
      signupUrl: 'https://huggingface.co/settings/tokens'
    },
    {
      id: 'together',
      title: 'Together AI Serverless',
      subtitle: 'Llama 3.3 70B Turbo Free & open weights',
      tierLabel: 'Free / Trial',
      requirements: 'API key from api.together.xyz.',
      placeholder: 'tgp_v1_...',
      signupUrl: 'https://api.together.xyz/settings/api-keys'
    }
  ];

  vaultKeyInputs = signal<Record<string, string>>({
    arena: this.cryptoService.getActiveKeyForProvider('arena') || '',
    openrouter: this.cryptoService.getActiveKeyForProvider('openrouter') || '',
    groq: this.cryptoService.getActiveKeyForProvider('groq') || '',
    cerebras: this.cryptoService.getActiveKeyForProvider('cerebras') || '',
    mistral: this.cryptoService.getActiveKeyForProvider('mistral') || '',
    cohere: this.cryptoService.getActiveKeyForProvider('cohere') || '',
    huggingface: this.cryptoService.getActiveKeyForProvider('huggingface') || '',
    together: this.cryptoService.getActiveKeyForProvider('together') || ''
  });

  vaultUrlInputs = signal<Record<string, string>>({
    arena: this.cryptoService.getActiveEndpointForProvider('arena') || 'https://api.arena.ai/v1'
  });

  readonly hubTabs = computed<UiSegmentedTab[]>(() => [
    { id: 'curated', label: 'Free & Built-in', badge: this.modelService.freeCatalog().length },
    { id: 'paid', label: 'Paid BYOK', badge: this.modelService.paidCatalog().length },
    { id: 'vault', label: 'Key Vault' },
    { id: 'assignments', label: 'Role Defaults' },
    { id: 'custom', label: 'Custom & Local', badge: this.modelService.customModels().length }
  ]);

  newModel: CustomModel = {
    id: '',
    name: '',
    version: 'v1.0',
    description: '',
    architecture: 'Llama-3.3-8B',
    providerType: 'ollama',
    endpointUrl: 'http://localhost:11434/v1/chat/completions',
    contextWindow: 16384,
    temperature: 0.7,
    systemPrompt: 'You are Eloqui AI, an intelligent, privacy-first writing companion.',
    assignedTasks: { grammar: false, drafting: true, paraphrase: true, chat: false },
    createdAt: Date.now()
  };

  visibleRoster = computed(() => {
    const isPaid = this.activeTab() === 'paid';
    let list = isPaid ? this.modelService.paidCatalog() : this.modelService.freeCatalog();
    if (isPaid) {
      const pcat = this.selectedPaidCategory();
      if (pcat !== 'all') {
        list = list.filter(m => m.category === pcat);
      }
    } else {
      const cat = this.selectedCategory();
      if (cat !== 'all') {
        list = list.filter(m => m.category === cat);
      }
    }
    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(m =>
        m.name.toLowerCase().includes(query) ||
        m.provider.toLowerCase().includes(query) ||
        m.creator.toLowerCase().includes(query) ||
        m.apiHostLabel.toLowerCase().includes(query) ||
        m.architecture.toLowerCase().includes(query) ||
        m.modality.toLowerCase().includes(query) ||
        m.description.toLowerCase().includes(query) ||
        m.authSummary.toLowerCase().includes(query) ||
        m.rateLimitSummary.toLowerCase().includes(query)
      );
    }
    return list;
  });

  groupedVisibleRoster = computed(() =>
    this.modelService.groupModelsBy(this.visibleRoster(), this.modelService.groupingMode())
  );

  suiteSummary = computed(() => {
    const roster = this.visibleRoster();
    const results = this.modelService.suiteResults();
    let passed = 0;
    let degraded = 0;
    let failed = 0;
    let untested = 0;
    for (const m of roster) {
      const r = results[m.id];
      if (!r || r.status === 'untested' || r.status === 'running') untested++;
      else if (r.status === 'passed') passed++;
      else if (r.status === 'degraded') degraded++;
      else failed++;
    }
    return { passed, degraded, failed, untested };
  });

  countFreeCategory(cat: ModelCategory | 'all'): number {
    const all = this.modelService.freeCatalog();
    if (cat === 'all') return all.length;
    return all.filter(m => m.category === cat).length;
  }

  countPaidCategory(cat: 'all' | 'arena' | 'gemini-paid'): number {
    const all = this.modelService.paidCatalog();
    if (cat === 'all') return all.length;
    return all.filter(m => m.category === cat).length;
  }

  getSuite(modelId: string): ModelDiagnosticSuiteResult | undefined {
    return this.modelService.suiteResults()[modelId];
  }

  setGroupingMode(mode: ModelGroupingMode) {
    this.modelService.setGroupingMode(mode);
  }

  selectFreeCategory(cat: ModelCategory | 'all', apiHost?: ModelApiHost) {
    this.selectedCategory.set(cat);
    if (apiHost && this.modelService.isSyncableHost(apiHost)) {
      void this.modelService.ensureProviderSynced(apiHost);
    }
  }

  selectPaidCategory(cat: 'all' | 'arena' | 'gemini-paid', apiHost?: ModelApiHost) {
    this.selectedPaidCategory.set(cat);
    if (apiHost && this.modelService.isSyncableHost(apiHost)) {
      void this.modelService.ensureProviderSynced(apiHost);
    }
  }

  refreshSingleProvider(apiHost: ModelApiHost) {
    void this.modelService.forceSyncProvider(apiHost);
  }

  toApiHost(providerId: ByokProviderId): ModelApiHost | null {
    const syncable: ByokProviderId[] = ['arena', 'openrouter', 'groq', 'cerebras', 'mistral', 'cohere', 'huggingface', 'together'];
    return syncable.includes(providerId) ? (providerId as ModelApiHost) : null;
  }

  setActiveTab(tabId: string) {
    if (tabId === 'curated' || tabId === 'paid' || tabId === 'custom' || tabId === 'assignments' || tabId === 'vault') {
      this.activeTab.set(tabId);
    }
  }

  openKeyVaultForProvider(_provider?: ByokProviderId) {
    this.activeTab.set('vault');
  }

  getVaultInput(providerId: string): string {
    return this.vaultKeyInputs()[providerId] || '';
  }

  setVaultInput(providerId: string, val: string) {
    this.vaultKeyInputs.update(curr => ({ ...curr, [providerId]: val }));
  }

  getVaultUrlInput(providerId: string): string {
    return this.vaultUrlInputs()[providerId] || 'https://api.arena.ai/v1';
  }

  setVaultUrlInput(providerId: string, val: string) {
    this.vaultUrlInputs.update(curr => ({ ...curr, [providerId]: val }));
  }

  saveVaultKey(provider: ByokProviderId, verifyAfterSave = false) {
    const key = (this.vaultKeyInputs()[provider] || '').trim();
    if (!key) return;
    const endpointUrl = provider === 'arena'
      ? ((this.vaultUrlInputs()['arena'] || '').trim() || 'https://api.arena.ai/v1')
      : undefined;
    const config: ApiKeyConfig = {
      provider,
      name: `${provider.toUpperCase()} Key`,
      key,
      endpointUrl,
      isActive: true,
      addedAt: Date.now()
    };
    this.cryptoService.saveApiKey(config);
    this.vaultNotice.set(
      provider === 'arena'
        ? 'Arena AI key & endpoint saved. Verifying live models now...'
        : `${provider.toUpperCase()} key saved in your active account vault.`
    );
    if (verifyAfterSave) {
      const host = this.toApiHost(provider);
      if (host) {
        void this.modelService.forceSyncProvider(host);
      }
    }
  }

  getRoleModelId(task: 'grammar' | 'drafting' | 'paraphrase' | 'chat'): string {
    const roles = this.modelService.taskRoles();
    if (task === 'grammar') return roles.grammarModelId;
    if (task === 'drafting') return roles.draftingModelId;
    if (task === 'paraphrase') return roles.paraphraseModelId;
    return roles.chatModelId;
  }

  assignRole(task: 'grammar' | 'drafting' | 'paraphrase' | 'chat', modelId: string) {
    const map: Record<'grammar' | 'drafting' | 'paraphrase' | 'chat', keyof TaskModelConfig> = {
      grammar: 'grammarModelId',
      drafting: 'draftingModelId',
      paraphrase: 'paraphraseModelId',
      chat: 'chatModelId'
    };
    this.modelService.setTaskRole(map[task], modelId);
  }

  async runSingleSuite(m: CuratedModel) {
    await this.modelService.runModelSuite(m.id, {
      allowPollinationsFallback: this.allowPollinationsFallback()
    });
  }

  async testAllVisible() {
    await this.modelService.runAllModelsSuite(this.visibleRoster(), {
      allowPollinationsFallback: this.allowPollinationsFallback()
    });
  }

  async testCustomModel(model: CustomModel) {
    this.testingCustomId.set(model.id);
    await this.modelService.runModelSuite(model.id, { customModel: model });
    this.testingCustomId.set(null);
  }

  applyPreset(type: 'ollama' | 'lmstudio') {
    if (type === 'ollama') {
      this.newModel.name = 'llama3.3:latest';
      this.newModel.architecture = 'Llama-3.3';
      this.newModel.providerType = 'ollama';
      this.newModel.endpointUrl = 'http://localhost:11434/v1/chat/completions';
      this.newModel.description = 'Local private Ollama server (zero data transmission)';
      this.newModel.contextWindow = 32768;
    } else if (type === 'lmstudio') {
      this.newModel.name = 'local-model';
      this.newModel.architecture = 'GGUF-Local';
      this.newModel.providerType = 'openai-compatible';
      this.newModel.endpointUrl = 'http://localhost:1234/v1/chat/completions';
      this.newModel.description = 'LM Studio local OpenAI-compatible inference server';
      this.newModel.contextWindow = 16384;
    }
  }

  confirmDeleteModel(id: string) {
    this.modelService.deleteCustomModel(id);
    this.confirmDeleteId.set(null);
  }

  saveQuickCloudModel() {
    const raw = this.quickModelId.trim();
    if (!raw) return;
    const normalized = this.modelService.normalizeModelIdWithProvider(this.quickProvider, raw);
    const created = this.modelService.addQuickModelById(this.quickProvider, raw);
    this.quickModelId = '';
    this.quickAddNotice.set(
      created
        ? `Added "${normalized}" to Custom Models. You can test it below or assign it to any writing tool.`
        : `"${normalized}" is already available in your Curated or Custom model roster.`
    );
  }

  saveNewCustomModel() {
    this.customFormError.set(null);
    if (!this.newModel.name.trim()) {
      this.customFormError.set('Please provide a name or identifier for the custom model.');
      return;
    }
    const modelToSave: CustomModel = {
      ...this.newModel,
      id: 'cm_' + Math.random().toString(36).substring(2, 9),
      createdAt: Date.now()
    };
    this.modelService.saveCustomModel(modelToSave);
    this.isAddingCustom.set(false);
  }
}
