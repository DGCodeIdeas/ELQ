import { Component, ChangeDetectionStrategy, OnInit, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  ModelService,
  CuratedModel,
  CustomModel,
  TaskModelConfig,
  LiveProviderHost,
  LiveProviderTabMeta,
  ModelDiagnosticSuiteResult,
  DEFAULT_FREE_MODEL_ID
} from '../../services/model.service';
import { AuthService } from '../../services/auth.service';
import { CryptoService, ApiKeyConfig, ByokProviderId } from '../../services/crypto.service';
import { OfflineService } from '../../services/offline.service';
import { UsageTrackerService, formatTokenCount, formatCostUsd } from '../../services/usage-tracker.service';
import {
  ArenaCorsTestResult,
  buildArenaCloudflareWorkerCode,
  buildArenaWranglerConfig,
  isCustomArenaBaseUrl,
  normalizeArenaBaseUrl,
  testArenaBrowserCors
} from '../../utils/ai-http.util';
import { copyTextSafely } from '../../utils/clipboard.util';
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
      min-width: 0;
    }

    /* Compact Collapsible Role Defaults Bar */
    .roles-bar {
      background-color: var(--ds-bg-elevated);
      border-radius: var(--ds-radius-lg);
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .roles-bar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      background: transparent;
      border: none;
      padding: 0;
      color: var(--ds-text-primary);
      text-align: left;
      cursor: pointer;
    }
    .roles-bar-summary {
      min-width: 0;
      flex: 1 1 auto;
    }
    .roles-bar-title {
      font-size: 0.78125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      line-height: 1.3;
    }
    .roles-bar-meta {
      margin-top: 2px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .roles-bar-chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--ds-text-muted);
      flex-shrink: 0;
      gap: 4px;
      font-size: 0.71875rem;
      font-weight: 600;
    }
    .roles-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .role-mini-card {
      background-color: var(--ds-bg-surface);
      border-radius: var(--ds-radius-md);
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .role-mini-title {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--ds-text-primary);
    }
    .roles-routing-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      padding-top: 8px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .roles-preset-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .roles-preset-btn {
      padding: 4px 10px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.12));
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .roles-preset-btn:hover {
      border-color: var(--ds-accent);
      color: var(--ds-text-primary);
    }
    .roles-switch-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
    }
    .roles-switch-group label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }
    .model-pin-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-muted);
      cursor: pointer;
      flex-shrink: 0;
    }
    .model-pin-btn--active {
      color: #f59e0b;
      border-color: rgba(245, 158, 11, 0.4);
      background-color: rgba(245, 158, 11, 0.1);
    }

    /* Health Banner */
    /* Compact Runtime Status Pill */
    .health-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 10px;
      padding: 6px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
    }
    .health-banner--online { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .health-banner--warning { background-color: var(--ds-warning-soft); color: var(--ds-warning-text); }
    .health-banner--danger { background-color: var(--ds-danger-soft); color: var(--ds-danger-text); }
    .health-banner--checking { background-color: var(--ds-bg-elevated); color: var(--ds-text-secondary); }
    .health-banner-main {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      flex: 1 1 200px;
      min-width: 0;
    }
    .health-banner-icon {
      flex-shrink: 0;
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .health-banner-title {
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1.25;
      white-space: nowrap;
    }
    .health-banner-sep {
      opacity: 0.45;
      font-size: 0.75rem;
    }
    .health-banner-detail {
      margin: 0;
      font-size: 0.71875rem;
      line-height: 1.3;
      color: var(--ds-text-secondary);
    }
    .health-banner-meta {
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 0.6875rem;
      opacity: 0.8;
      white-space: nowrap;
    }

    /* Dedicated Provider Tab Strip */
    .provider-tabs-row {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      scroll-snap-type: x proximity;
      scrollbar-width: none;
      padding: 2px 0 4px;
      max-width: 100%;
    }
    .provider-tabs-row::-webkit-scrollbar {
      display: none;
    }
    .provider-tab-btn {
      scroll-snap-align: start;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      min-height: 36px;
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
    .provider-tab-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .provider-tab-btn--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .provider-tab-count {
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 0.6875rem;
      opacity: 0.8;
    }

    /* Provider Header & Polite Toolbar */
    .provider-head-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
    }
    .provider-head-info {
      min-width: 0;
      flex: 1 1 240px;
    }
    .provider-head-title {
      margin: 0;
      font-size: 0.90625rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .provider-head-sub {
      margin: 3px 0 0;
      font-size: 0.75rem;
      color: var(--ds-text-secondary);
      line-height: 1.4;
    }
    .provider-head-status {
      margin-top: 4px;
      font-size: 0.71875rem;
      font-variant-numeric: tabular-nums;
      color: var(--ds-text-muted);
    }
    .provider-head-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .models-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .models-search-wrap {
      flex: 1 1 220px;
      max-width: 340px;
      min-width: 0;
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
    }
    .diag-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      font-size: 0.75rem;
    }
    .models-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .model-card {
      background-color: var(--ds-bg-elevated);
      border-radius: var(--ds-radius-lg);
      padding: 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
    }
    .model-card--highlight {
      outline: 2px solid var(--ds-accent);
      outline-offset: 2px;
    }
    .model-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
    }
    .model-title {
      margin: 0;
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      line-height: 1.3;
      word-break: break-word;
    }
    .model-sub {
      display: block;
      margin-top: 2px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      line-height: 1.4;
      word-break: break-word;
    }
    .model-spec-col {
      text-align: right;
      flex-shrink: 0;
    }
    .model-desc {
      margin: 8px 0 0;
      font-size: 0.75rem;
      line-height: 1.45;
      color: var(--ds-text-secondary);
    }
    .model-note-line {
      margin-top: 6px;
      font-size: 0.71875rem;
      color: var(--ds-warning-text);
      line-height: 1.4;
    }
    .model-note-line--router {
      padding: 6px 8px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-warning-soft, rgba(180, 120, 20, 0.1));
      font-weight: 600;
      display: flex;
      align-items: flex-start;
      gap: 5px;
    }
    .usage-summary-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      padding: 9px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      font-size: 0.75rem;
    }
    .usage-summary-stats {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      color: var(--ds-text-secondary);
    }
    .model-usage-strip {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.06));
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 10px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .model-usage-rate {
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .model-usage-rate--free {
      color: var(--ds-success-text);
    }
    .arena-tools-card {
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .arena-tools-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .arena-tools-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .arena-cors-result {
      padding: 8px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      font-size: 0.75rem;
      line-height: 1.4;
      word-break: break-word;
    }
    .worker-helper-body {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      min-width: 0;
    }
    .worker-origin-row {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }
    .worker-controls-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      align-items: start;
    }
    .worker-mode-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .worker-mode-btn {
      border: none;
      outline: none;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      padding: 6px 10px;
      min-height: 34px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .worker-mode-btn--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .worker-check-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 0.75rem;
      line-height: 1.4;
      color: var(--ds-text-secondary);
      cursor: pointer;
    }
    .worker-check-row input[type="checkbox"] {
      margin-top: 2px;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      accent-color: var(--ds-accent);
    }
    .worker-guard-note {
      padding: 8px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      font-size: 0.71875rem;
      line-height: 1.45;
      color: var(--ds-text-secondary);
    }
    .worker-guard-note--warn {
      color: var(--ds-warning-text);
      background-color: var(--ds-warning-soft, rgba(180, 120, 20, 0.1));
    }
    .worker-code-tabs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .worker-code-pre {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      line-height: 1.5;
      overflow-x: auto;
      max-height: 280px;
      white-space: pre;
      -webkit-overflow-scrolling: touch;
    }
    @media (max-width: 640px) {
      .worker-controls-grid {
        grid-template-columns: 1fr;
      }
      .worker-mode-btn {
        min-height: 44px;
        flex: 1 1 0%;
        text-align: center;
      }
    }
    .model-req-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 10px;
      padding: 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
    }
    .model-req-label {
      display: block;
      font-size: 0.65625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      margin-bottom: 1px;
    }
    .model-req-value {
      display: block;
      font-size: 0.71875rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      line-height: 1.35;
      word-break: break-word;
    }
    .model-req-span-2 {
      grid-column: span 2 / span 2;
    }
    .status-ok { color: var(--ds-success-text); }
    .status-warn { color: var(--ds-warning-text); }
    .status-err { color: var(--ds-danger-text); }
    .model-status-line {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 700;
      font-size: 0.71875rem;
    }
    .suite-box {
      padding: 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .suite-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.71875rem;
    }
    .suite-check-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.71875rem;
      color: var(--ds-text-secondary);
      min-width: 0;
    }
    .suite-check-label { font-weight: 600; color: var(--ds-text-primary); flex-shrink: 0; }
    .suite-check-detail { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-text-muted); }
    .suite-check-ms { font-family: var(--eloqui-font-mono); font-variant-numeric: tabular-nums; flex-shrink: 0; color: var(--ds-text-muted); }
    .model-card-foot {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.06));
    }
    .model-row-between {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .model-role-grid {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .model-role-btn {
      border: none;
      outline: none;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 5px 8px;
      min-height: 28px;
      cursor: pointer;
      white-space: nowrap;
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
    .model-ext-link {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 0.71875rem;
      font-weight: 600;
      color: var(--ds-accent-text);
      text-decoration: none;
      white-space: nowrap;
      min-height: 28px;
    }
    .model-ext-link:hover { text-decoration: underline; }
    .model-empty-box {
      padding: 24px 18px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .model-empty-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 6px;
    }
    .m3-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .m3-field-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }
    .m3-field-label {
      font-size: 0.71875rem;
      font-weight: 600;
      color: var(--ds-text-secondary);
    }
    .m3-text-input,
    .m3-select-input {
      width: 100%;
      padding: 8px 10px;
      min-height: 38px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.78125rem;
      box-sizing: border-box;
    }
    .m3-mono-input {
      font-family: var(--eloqui-font-mono);
    }
    .vault-card-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .vault-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .span-2 {
      grid-column: span 2 / span 2;
    }

    @media (max-width: 900px) {
      .models-grid-2,
      .vault-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .models-search-wrap {
        max-width: 100%;
        flex: 1 1 100%;
      }
    }

    @media (max-width: 640px) {
      .roles-grid,
      .models-grid-2,
      .vault-grid,
      .m3-grid-2 {
        grid-template-columns: 1fr;
      }
      .span-2,
      .model-req-span-2 {
        grid-column: span 1 / span 1;
      }
      .roles-bar-head {
        min-height: 44px;
      }
      .provider-tab-btn {
        min-height: 44px;
        padding: 0 14px;
      }
      .group-toggle-wrap {
        width: 100%;
      }
      .group-toggle-btn {
        flex: 1 1 0%;
        min-height: 40px;
      }
      .provider-head-actions {
        width: 100%;
      }
      .provider-head-actions app-ui-button {
        flex: 1 1 auto;
      }
      .model-role-grid {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }
      .model-role-btn {
        min-height: 44px;
        font-size: 0.78125rem;
      }
      .model-ext-link {
        min-height: 44px;
        padding: 0 4px;
      }
      .m3-text-input,
      .m3-select-input {
        min-height: 44px;
        font-size: 16px;
      }
      .model-req-grid {
        grid-template-columns: 1fr;
      }
      .vault-card-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      .vault-card-actions > :first-child {
        grid-column: span 2 / span 2;
      }
      .arena-tools-actions,
      .worker-origin-row {
        width: 100%;
        flex-direction: column;
        align-items: stretch;
      }
      .arena-tools-actions app-ui-button,
      .worker-origin-row app-ui-button {
        width: 100%;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="md" ariaLabel="AI Models & BYOK Vault" (close)="close.emit()">
      <app-ui-modal-header
        title="AI Models & BYOK Vault"
        subtitle="Live (Polite) · Free (No Key) · BYOK Free & Paid Vault"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--accent">
          <mat-icon fontSet="material-symbols-rounded">hub</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="models-stack">
        <!-- Backend Health Strip (Honest, Zero Gemini References) -->
        <!-- Compact Runtime Status Pill -->
        @let health = modelService.backendHealth();
        <div
          class="health-banner"
          role="status"
          aria-live="polite"
          [class.health-banner--online]="health.state === 'online'"
          [class.health-banner--warning]="health.state === 'static_spa' || health.state === 'warmup'"
          [class.health-banner--danger]="health.state === 'unreachable' || health.state === 'forbidden'"
          [class.health-banner--checking]="health.state === 'checking' || health.state === 'untested'"
        >
          <div class="health-banner-main">
            <mat-icon fontSet="material-symbols-rounded" class="health-banner-icon">
              {{ health.state === 'online' ? 'check_circle' : health.state === 'static_spa' ? 'bolt' : health.state === 'checking' ? 'progress_activity' : 'warning' }}
            </mat-icon>
            <span class="health-banner-title">{{ health.summary }}</span>
            <span class="health-banner-sep">·</span>
            <span class="health-banner-detail">{{ health.detail }}</span>
            @if (health.state === 'online' && health.latencyMs > 0) {
              <span class="health-banner-meta">{{ health.latencyMs }}ms</span>
            }
          </div>
          <app-ui-button variant="ghost" size="xs" (click)="recheckBackendHealth()">
            <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
            <span>Recheck</span>
          </app-ui-button>
        </div>

        <!-- Opera Mini / Extreme Fallback Mode Notice -->
        @if (isFallbackMode()) {
          <app-ui-alert-callout
            tone="warning"
            [compact]="true"
            title="Lightweight / Opera Mini proxy mode detected"
            description="Live BYOK actions, CORS probes, and key sync are disabled while client-side requests are restricted. You can still browse cached settings."
          ></app-ui-alert-callout>
        }

        <!-- Strictly 3 Top-Level Tabs: Live (Polite), Free (No Key), BYOK -->
        <app-ui-segmented-tabs
          [tabs]="hubTabs()"
          [activeId]="activeTab()"
          [fullWidth]="true"
          ariaLabel="Models Hub sections"
          (activeIdChange)="onMainTabChange($event)"
        ></app-ui-segmented-tabs>

        <!-- Compact Collapsible Active Role Defaults Bar (No 4th Top-Level Tab) -->
        <div class="roles-bar">
          <button
            type="button"
            class="roles-bar-head"
            [attr.aria-expanded]="rolesExpanded()"
            (click)="rolesExpanded.set(!rolesExpanded())"
          >
            <div class="roles-bar-summary">
              <div class="roles-bar-title">Active Role Defaults</div>
              <div class="roles-bar-meta">
                Grammar: {{ modelService.getModelNameById(modelService.taskRoles().grammarModelId) }}
                · Drafting: {{ modelService.getModelNameById(modelService.taskRoles().draftingModelId) }}
                · Paraphrase: {{ modelService.getModelNameById(modelService.taskRoles().paraphraseModelId) }}
                · Chat: {{ modelService.getModelNameById(modelService.taskRoles().chatModelId) }}
              </div>
            </div>
            <span class="roles-bar-chevron">
              <span>{{ rolesExpanded() ? 'Hide' : 'Edit' }}</span>
              <mat-icon fontSet="material-symbols-rounded" style="font-size:18px;width:18px;height:18px;">
                {{ rolesExpanded() ? 'expand_less' : 'expand_more' }}
              </mat-icon>
            </span>
          </button>

          @if (rolesExpanded()) {
            <div class="roles-grid">
              @for (rc of roleCards; track rc.key) {
                <div class="role-mini-card">
                  <span class="role-mini-title">{{ rc.title }}</span>
                  <app-ui-model-picker
                    [compact]="true"
                    [label]="''"
                    [taskRole]="getTaskRoleKey(rc.key)"
                    [ariaLabel]="'Select model for ' + rc.title"
                    [modelId]="getRoleModelId(rc.key)"
                    (modelIdChange)="assignRole(rc.key, $event)"
                  ></app-ui-model-picker>
                </div>
              }
            </div>

            <div class="roles-routing-row">
              <div class="roles-preset-strip">
                <span style="font-size:0.71875rem;font-weight:600;color:var(--ds-text-muted);">Quick Preset (All Roles):</span>
                @for (preset of modelService.smartPresets; track preset.id) {
                  <button
                    type="button"
                    class="roles-preset-btn"
                    [title]="preset.description"
                    (click)="applyPresetToAllRoles(preset.id)"
                  >{{ preset.name }}</button>
                }
              </div>

              <div class="roles-switch-group">
                <label>
                  <input
                    type="checkbox"
                    [checked]="modelService.syncAllTasks()"
                    (change)="modelService.setSyncAllTasks($any($event.target).checked)"
                  />
                  <span>Sync across tools</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    [checked]="modelService.autoFallbackEnabled()"
                    (change)="modelService.setAutoFallbackEnabled($any($event.target).checked)"
                  />
                  <span>Auto-fallback on errors</span>
                </label>
              </div>
            </div>
          }
        </div>

        <!-- Session Token & Spend Telemetry Bar -->
        <div class="usage-summary-bar" role="region" aria-label="Session token and cost usage">
          <div class="usage-summary-stats">
            <span style="font-weight:700;color:var(--ds-text-primary);">Tokens &amp; Spend</span>
            <span class="eloqui-mono eloqui-tabular">
              {{ usageTracker.totalCalls() }} calls
              · {{ fmtTokens(usageTracker.totalTokens()) }} tok
              @if (usageTracker.totalTokens() > 0) {
                ({{ fmtTokens(usageTracker.totalPromptTokens()) }} in / {{ fmtTokens(usageTracker.totalCompletionTokens()) }} out@if (usageTracker.totalReasoningTokens() > 0) { · {{ fmtTokens(usageTracker.totalReasoningTokens()) }} think})
              }
              · <strong style="color:var(--ds-text-primary);">{{ fmtUsd(usageTracker.totalCostUsd(), false) }}</strong>
            </span>
          </div>
          @if (usageTracker.totalCalls() > 0) {
            <app-ui-button variant="ghost" size="xs" (click)="usageTracker.resetAllUsage()">
              <mat-icon fontSet="material-symbols-rounded">restart_alt</mat-icon>
              <span>Reset Usage</span>
            </app-ui-button>
          }
        </div>

        <!-- TAB 1: LIVE (POLITE) — Dedicated tab per API-key provider -->
        @if (activeTab() === 'live') {
          <div class="models-stack">
            <div class="provider-tabs-row" role="tablist" aria-label="Live API providers">
              @for (pt of modelService.liveProviderTabs; track pt.id) {
                @let cachedCount = modelService.liveModelsForHost(pt.id).length;
                <button
                  type="button"
                  role="tab"
                  class="provider-tab-btn"
                  [class.provider-tab-btn--active]="activeLiveHost() === pt.id"
                  [attr.aria-selected]="activeLiveHost() === pt.id"
                  (click)="selectLiveHost(pt.id)"
                >
                  <span>{{ pt.label }}</span>
                  @if (pt.tier === 'paid') {
                    <span class="provider-tab-count">· Paid</span>
                  }
                  @if (cachedCount > 0) {
                    <span class="provider-tab-count">({{ cachedCount }})</span>
                  }
                </button>
              }
            </div>

            @if (activeLiveMeta(); as meta) {
              @let syncState = modelService.getProviderSyncState(meta.id);
              @let cooldown = modelService.getProviderCooldownRemainingSec(meta.id);
              @let hasKey = modelService.hasSavedKeyForHost(meta.id);

              <div class="provider-head-bar">
                <div class="provider-head-info">
                  <h3 class="provider-head-title">
                    <span>{{ meta.fullName }}</span>
                    <span style="font-size:0.71875rem;font-weight:600;color:var(--ds-text-muted);">{{ meta.tierLabel }}</span>
                  </h3>
                  <p class="provider-head-sub">{{ meta.subtitle }}</p>
                  <div class="provider-head-status">
                    @if (syncState.status === 'syncing') {
                      Syncing live model list politely...
                    } @else if (cooldown > 0) {
                      <span class="status-warn">Rate limited · retry in {{ cooldown }}s</span>
                    } @else if (syncState.lastSyncedAt) {
                      <span class="status-ok">Synced {{ modelService.formatLastSynced(syncState.lastSyncedAt) }}</span>
                      · {{ activeLiveModels().length }} models · 6h cache
                    } @else if (syncState.error) {
                      <span class="status-err">{{ syncState.error }}</span>
                    } @else if (!hasKey) {
                      Auto-sync paused · add key in BYOK ({{ meta.tier === 'paid' ? 'Paid' : 'Free' }})
                    } @else {
                      Ready to sync politely on demand
                    }
                  </div>
                </div>

                <div class="provider-head-actions">
                  @if (!hasKey) {
                    <app-ui-button variant="primary" size="sm" (click)="openByokForProvider(meta)">
                      <mat-icon fontSet="material-symbols-rounded">key</mat-icon>
                      <span>Add Key in BYOK</span>
                    </app-ui-button>
                  }
                  @if (hasKey || meta.id === 'openrouter') {
                    <app-ui-button
                      variant="outline"
                      size="sm"
                      [loading]="syncState.status === 'syncing'"
                      [disabled]="isFallbackMode() || syncState.status === 'syncing' || cooldown > 0"
                      (click)="refreshSingleProvider(meta.id)"
                    >
                      <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
                      <span>{{ cooldown > 0 ? 'Retry in ' + cooldown + 's' : 'Refresh Live List' }}</span>
                    </app-ui-button>
                  }
                </div>
              </div>

              @if (meta.id === 'arena') {
                <app-ui-alert-callout
                  tone="warning"
                  [compact]="true"
                  title="Paid BYOK only · Prefer direct models for writing"
                  description="Arena calls use your saved key directly via https://api.arena.ai/v1 with streaming SSE and zero silent fallback. Avoid arena-auto for creative prose (it is tuned for coding). Anthropic root: https://api.arena.ai."
                ></app-ui-alert-callout>

                <div class="arena-tools-card">
                  <div class="arena-tools-head">
                    <div style="min-width:0;flex:1 1 200px;">
                      <div style="font-size:0.8125rem;font-weight:700;color:var(--ds-text-primary);">Direct Browser CORS &amp; Worker Proxy</div>
                      <div class="model-sub" style="margin-top:2px;">
                        Active endpoint: <span class="eloqui-mono">{{ activeArenaBaseUrl() }}</span>
                      </div>
                    </div>
                    <div class="arena-tools-actions">
                      <app-ui-button
                        variant="outline"
                        size="sm"
                        [loading]="arenaCorsTesting()"
                        [disabled]="isFallbackMode() || arenaCorsTesting() || (!hasKey && !isUsingCustomArenaWorker())"
                        (click)="runArenaCorsTest()"
                      >
                        <mat-icon fontSet="material-symbols-rounded">wifi_tethering</mat-icon>
                        <span>Test Browser CORS</span>
                      </app-ui-button>
                      <app-ui-button
                        variant="ghost"
                        size="sm"
                        (click)="workerHelperOpen.set(!workerHelperOpen())"
                      >
                        <mat-icon fontSet="material-symbols-rounded">{{ workerHelperOpen() ? 'expand_less' : 'code' }}</mat-icon>
                        <span>{{ workerHelperOpen() ? 'Hide Worker' : 'Worker Helper' }}</span>
                      </app-ui-button>
                    </div>
                  </div>

                  @if (arenaCorsResult(); as cors) {
                    <div
                      class="arena-cors-result"
                      role="status"
                      [class.status-ok]="cors.state === 'allowed'"
                      [class.status-warn]="cors.state === 'blocked'"
                      [class.status-err]="cors.state === 'error'"
                    >
                      <strong>{{ cors.state === 'allowed' ? 'CORS Allowed' : cors.state === 'blocked' ? 'CORS Blocked' : 'Check Failed' }}:</strong>
                      {{ cors.message }}
                    </div>
                  }

                  @if (workerHelperOpen()) {
                    <ng-container *ngTemplateOutlet="arenaWorkerPanel; context: { scope: 'live' }"></ng-container>
                  }
                </div>
              }

              @if (activeLiveModels().length > 0) {
                <div class="models-toolbar">
                  <div class="models-search-wrap">
                    <app-ui-input
                      type="search"
                      size="sm"
                      [showClear]="true"
                      [ngModel]="searchQuery()"
                      (ngModelChange)="searchQuery.set($event)"
                      placeholder="Filter live models..."
                      ariaLabel="Filter live models"
                    >
                      <mat-icon prefix fontSet="material-symbols-rounded" style="font-size:16px;width:16px;height:16px;">search</mat-icon>
                    </app-ui-input>
                  </div>

                  <div class="group-toggle-wrap" role="group" aria-label="Model grouping">
                    <button
                      type="button"
                      class="group-toggle-btn"
                      [class.group-toggle-btn--active]="modelService.groupingMode() === 'creator'"
                      (click)="modelService.setGroupingMode('creator')"
                    >By Creator</button>
                    <button
                      type="button"
                      class="group-toggle-btn"
                      [class.group-toggle-btn--active]="modelService.groupingMode() === 'host'"
                      (click)="modelService.setGroupingMode('host')"
                    >By API Host</button>
                  </div>
                </div>

                @if (groupedLiveModels().length > 0) {
                  @for (group of groupedLiveModels(); track group.key) {
                    <section class="group-section">
                      <div class="group-header-row">
                        <h4 class="group-header-title">
                          {{ group.label }}
                          <span class="eloqui-tabular" style="color:var(--ds-text-muted);font-weight:500;"> · {{ group.items.length }}</span>
                        </h4>
                      </div>
                      <div class="models-grid-2">
                        @for (m of group.items; track m.id) {
                          @let rate = getModelRate(m);
                          @let agg = getModelUsage(m.id);
                          <div class="model-card">
                            <div>
                              <div class="model-head">
                                <div style="min-width:0;">
                                  <h4 class="model-title">{{ m.name }}</h4>
                                  <span class="model-sub">
                                    {{ modelService.groupingMode() === 'creator' ? m.apiHostLabel : m.creator }} · {{ m.architecture }}
                                  </span>
                                </div>
                                <div style="display:flex;align-items:flex-start;gap:8px;flex-shrink:0;">
                                  <div class="model-spec-col">
                                    <span class="model-sub eloqui-mono" style="margin-top:0;color:var(--ds-text-primary);font-weight:600;">{{ m.contextWindow }}</span>
                                    <span class="model-sub eloqui-mono eloqui-tabular" [class.status-ok]="rate.isFree">{{ rate.shortLabel }}</span>
                                  </div>
                                  <button
                                    type="button"
                                    class="model-pin-btn"
                                    [class.model-pin-btn--active]="modelService.isModelPinned(m.id)"
                                    (click)="modelService.togglePinModel(m.id)"
                                    [title]="modelService.isModelPinned(m.id) ? 'Unpin favorite model' : 'Pin favorite model'"
                                    [attr.aria-label]="modelService.isModelPinned(m.id) ? 'Unpin model' : 'Pin model'"
                                  >
                                    <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">
                                      {{ modelService.isModelPinned(m.id) ? 'star' : 'star_outline' }}
                                    </mat-icon>
                                  </button>
                                </div>
                              </div>
                              <p class="model-desc">{{ m.description }}</p>
                              @if (m.routingNote) {
                                <div class="model-note-line" [class.model-note-line--router]="!!m.isRouter">
                                  @if (m.isRouter) {
                                    <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;flex-shrink:0;margin-top:1px;">warning</mat-icon>
                                  }
                                  <span>{{ m.routingNote }}</span>
                                </div>
                              }
                              <div class="model-usage-strip eloqui-tabular">
                                <span class="model-usage-rate eloqui-mono" [class.model-usage-rate--free]="rate.isFree">
                                  {{ rate.label }}@if (rate.source === 'observed') { (live)}
                                </span>
                                <span class="eloqui-mono">
                                  @if (agg && agg.calls > 0) {
                                    {{ agg.calls }} calls · {{ fmtTokens(agg.totalTokens) }} tok ({{ fmtTokens(agg.promptTokens) }}/{{ fmtTokens(agg.completionTokens) }}@if (agg.reasoningTokens > 0) { · {{ fmtTokens(agg.reasoningTokens) }} think}) · {{ rate.isFree ? '$0.00' : (agg.totalCostUsd > 0 ? fmtUsd(agg.totalCostUsd, false) : 'Metered') }}
                                  } @else {
                                    0 calls tracked
                                  }
                                </span>
                              </div>
                              @if (getSuite(m.id); as suite) {
                                <div class="suite-box" style="margin-top:10px;">
                                  <div class="suite-header">
                                    @if (suite.status === 'running') {
                                      <span class="model-status-line" style="color:var(--ds-accent-text);">Running writing suite...</span>
                                    } @else if (suite.status === 'passed') {
                                      <span class="model-status-line status-ok">Verified ({{ suite.passedCount }}/{{ suite.checks.length }})</span>
                                    } @else {
                                      <span class="model-status-line status-err">Failed@if (suite.retryAfterSec) { · retry in {{ suite.retryAfterSec }}s}</span>
                                    }
                                    <span class="eloqui-mono eloqui-tabular" style="color:var(--ds-text-muted);">
                                      @if (suite.totalLatencyMs) { {{ suite.totalLatencyMs }}ms }
                                      @if (suite.usage) { · {{ usageTracker.formatCompactUsage(suite.usage) }} }
                                    </span>
                                  </div>
                                  @if (suite.error && suite.checks.length === 0) {
                                    <div class="model-sub status-err" style="margin-top:0;">{{ suite.error }}</div>
                                  }
                                  @for (chk of suite.checks; track chk.taskId) {
                                    <div class="suite-check-row">
                                      <span class="suite-check-label">{{ chk.label }}</span>
                                      <span class="suite-check-detail">{{ chk.detail }}</span>
                                      <span class="suite-check-ms">{{ chk.latencyMs }}ms</span>
                                    </div>
                                  }
                                </div>
                              }
                            </div>

                            <div class="model-card-foot">
                              <div class="model-row-between">
                                <app-ui-button
                                  variant="outline"
                                  size="xs"
                                  [loading]="getSuite(m.id)?.status === 'running'"
                                  [disabled]="isFallbackMode() || getSuite(m.id)?.status === 'running'"
                                  (click)="runSingleSuite(m)"
                                >
                                  <mat-icon fontSet="material-symbols-rounded">science</mat-icon>
                                  <span>Run Suite</span>
                                </app-ui-button>
                                <span class="model-sub" style="margin-top:0;">
                                  @if (hasKey) {
                                    <span class="status-ok">Key Ready</span>
                                  } @else {
                                    <span class="status-err">Key Required</span>
                                  }
                                </span>
                              </div>
                              <div class="model-row-between">
                                <span style="font-size:0.71875rem;color:var(--ds-text-muted);">Assign role:</span>
                                <div class="model-role-grid">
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
                    </section>
                  }
                } @else {
                  <div class="model-empty-box">
                    <div style="font-size:0.875rem;font-weight:600;color:var(--ds-text-primary);">No matching live models.</div>
                    <div class="model-sub">Try clearing your search filter.</div>
                  </div>
                }
              } @else {
                <div class="model-empty-box">
                  <mat-icon fontSet="material-symbols-rounded" style="font-size:28px;width:28px;height:28px;color:var(--ds-text-muted);">
                    {{ hasKey ? 'cloud_sync' : 'lock' }}
                  </mat-icon>
                  <div style="font-size:0.90625rem;font-weight:700;color:var(--ds-text-primary);">
                    @if (!hasKey) {
                      No {{ meta.label }} key saved yet
                    } @else if (syncState.status === 'syncing') {
                      Syncing {{ meta.label }} models politely...
                    } @else {
                      No live models cached for {{ meta.label }}
                    }
                  </div>
                  <p class="model-desc" style="max-width:460px;margin:0;">
                    @if (!hasKey) {
                      To stay polite and avoid unauthenticated errors, Eloqui only auto-syncs providers that have a key saved in BYOK ({{ meta.tierLabel }}).
                    } @else {
                      Click Refresh Live List to pull the current models available to your saved {{ meta.label }} key (cached for 6 hours).
                    }
                  </p>
                  <div class="model-empty-actions">
                    @if (!hasKey) {
                      <app-ui-button variant="primary" size="sm" (click)="openByokForProvider(meta)">
                        <mat-icon fontSet="material-symbols-rounded">vpn_key</mat-icon>
                        <span>Configure in BYOK ({{ meta.tier === 'paid' ? 'Paid' : 'Free' }})</span>
                      </app-ui-button>
                      @if (meta.id === 'openrouter') {
                        <app-ui-button variant="outline" size="sm" (click)="refreshSingleProvider('openrouter')">
                          <mat-icon fontSet="material-symbols-rounded">sync</mat-icon>
                          <span>Browse :free list manually</span>
                        </app-ui-button>
                      }
                    } @else {
                      <app-ui-button variant="primary" size="sm" [loading]="syncState.status === 'syncing'" [disabled]="isFallbackMode() || cooldown > 0" (click)="refreshSingleProvider(meta.id)">
                        <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
                        <span>Refresh Live List</span>
                      </app-ui-button>
                    }
                    <a [href]="meta.signupUrl" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                      <span>Get Key</span>
                      <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;">open_in_new</mat-icon>
                    </a>
                  </div>
                </div>
              }
            }
          </div>
        }

        <!-- TAB 2: FREE (NO KEY) — Pollinations Zero-Key + Local & Custom -->
        @if (activeTab() === 'free') {
          <div class="models-stack">
            <app-ui-segmented-tabs
              [tabs]="freeSubTabs()"
              [activeId]="freeSubTab()"
              size="sm"
              ariaLabel="Free no-key sections"
              (activeIdChange)="onFreeSubTabChange($event)"
            ></app-ui-segmented-tabs>

            @if (freeSubTab() === 'pollinations') {
              @if (modelService.pollinationsCooldownRemainingSec() > 0) {
                <app-ui-alert-callout
                  tone="warning"
                  [compact]="true"
                  title="Polite cooldown active"
                  [description]="'Pollinations public tier allows 1 request every 45s per IP. Retry in ' + modelService.pollinationsCooldownRemainingSec() + 's. No silent fallback is used.'"
                ></app-ui-alert-callout>
              }

              <div class="diag-bar">
                <span style="color:var(--ds-text-secondary);">
                  Zero-key instant endpoints · No API key or credit card · 45s polite cooldown per IP
                </span>
                @if (modelService.isBatchTesting()) {
                  <app-ui-button variant="danger" size="xs" (click)="modelService.stopBatchSuite()">
                    <mat-icon fontSet="material-symbols-rounded">stop_circle</mat-icon>
                    <span>Stop ({{ modelService.batchCompletedCount() }}/{{ modelService.batchTotalCount() }})</span>
                  </app-ui-button>
                } @else {
                  <app-ui-button variant="outline" size="xs" (click)="testPollinationsModels()">
                    <mat-icon fontSet="material-symbols-rounded">fact_check</mat-icon>
                    <span>Test Zero-Key ({{ modelService.pollinationsModels().length }})</span>
                  </app-ui-button>
                }
              </div>

              <div class="models-grid-2">
                @for (m of modelService.pollinationsModels(); track m.id) {
                  @let rate = getModelRate(m);
                  @let agg = getModelUsage(m.id);
                  <div class="model-card">
                    <div>
                      <div class="model-head">
                        <div style="min-width:0;">
                          <h4 class="model-title">{{ m.name }}</h4>
                          <span class="model-sub">{{ m.creator }} · {{ m.architecture }} · Zero Key</span>
                        </div>
                        <div style="display:flex;align-items:flex-start;gap:8px;flex-shrink:0;">
                          <div class="model-spec-col">
                            <span class="model-sub eloqui-mono" style="margin-top:0;color:var(--ds-text-primary);font-weight:600;">{{ m.contextWindow }}</span>
                            <span class="model-sub eloqui-mono status-ok">{{ rate.label }}</span>
                          </div>
                          <button
                            type="button"
                            class="model-pin-btn"
                            [class.model-pin-btn--active]="modelService.isModelPinned(m.id)"
                            (click)="modelService.togglePinModel(m.id)"
                            [title]="modelService.isModelPinned(m.id) ? 'Unpin favorite model' : 'Pin favorite model'"
                            [attr.aria-label]="modelService.isModelPinned(m.id) ? 'Unpin model' : 'Pin model'"
                          >
                            <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">
                              {{ modelService.isModelPinned(m.id) ? 'star' : 'star_outline' }}
                            </mat-icon>
                          </button>
                        </div>
                      </div>
                      <p class="model-desc">{{ m.description }}</p>
                      <div class="model-req-grid" style="margin-top:10px;">
                        <div>
                          <span class="model-req-label">Auth</span>
                          <span class="model-req-value status-ok">No Key Required</span>
                        </div>
                        <div>
                          <span class="model-req-label">Rate Limit</span>
                          <span class="model-req-value">1 req / 45s per IP</span>
                        </div>
                        <div class="model-req-span-2">
                          <span class="model-req-label">Polite Behavior</span>
                          <span class="model-sub" style="margin-top:1px;">{{ m.limitations[0] }}</span>
                        </div>
                      </div>

                      <div class="model-usage-strip eloqui-tabular">
                        <span class="model-usage-rate model-usage-rate--free eloqui-mono">{{ rate.label }}</span>
                        <span class="eloqui-mono">
                          @if (agg && agg.calls > 0) {
                            {{ agg.calls }} calls · {{ fmtTokens(agg.totalTokens) }} tok · $0.00
                          } @else {
                            0 calls tracked · $0.00
                          }
                        </span>
                      </div>

                      @if (getSuite(m.id); as suite) {
                        <div class="suite-box" style="margin-top:10px;">
                          <div class="suite-header">
                            @if (suite.status === 'running') {
                              <span class="model-status-line" style="color:var(--ds-accent-text);">Running suite...</span>
                            } @else if (suite.status === 'passed') {
                              <span class="model-status-line status-ok">Verified ({{ suite.passedCount }}/{{ suite.checks.length }})</span>
                            } @else {
                              <span class="model-status-line status-err">Failed@if (suite.cooldownRemainingSec) { · wait {{ suite.cooldownRemainingSec }}s}</span>
                            }
                            <span class="eloqui-mono eloqui-tabular" style="color:var(--ds-text-muted);">
                              @if (suite.totalLatencyMs) { {{ suite.totalLatencyMs }}ms }
                              @if (suite.usage) { · {{ usageTracker.formatCompactUsage(suite.usage) }} }
                            </span>
                          </div>
                          @if (suite.error && suite.checks.length === 0) {
                            <div class="model-sub status-err" style="margin-top:0;">{{ suite.error }}</div>
                          }
                        </div>
                      }
                    </div>

                    <div class="model-card-foot">
                      <div class="model-row-between">
                        <app-ui-button
                          variant="outline"
                          size="xs"
                          [loading]="getSuite(m.id)?.status === 'running'"
                          (click)="runSingleSuite(m)"
                        >
                          <mat-icon fontSet="material-symbols-rounded">science</mat-icon>
                          <span>Run Suite</span>
                        </app-ui-button>
                      </div>
                      <div class="model-row-between">
                        <span style="font-size:0.71875rem;color:var(--ds-text-muted);">Assign role:</span>
                        <div class="model-role-grid">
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

            @if (freeSubTab() === 'local') {
              <div class="models-stack">
                <app-ui-container surface="elevated" padding="md" radius="lg" border="none">
                  <div class="models-stack">
                    <div>
                      <h3 class="model-title">Add Any Model ID</h3>
                      <span class="model-sub">Quickly register a specific OpenRouter, Groq, Cerebras, Mistral, Cohere, Hugging Face, Together, Arena, or Pollinations model ID.</span>
                    </div>

                    @if (quickAddNotice()) {
                      <app-ui-alert-callout tone="success" [compact]="true" [description]="quickAddNotice()!"></app-ui-alert-callout>
                    }

                    <div class="m3-grid-2">
                      <div class="m3-field-group">
                        <label class="m3-field-label">Provider</label>
                        <select [(ngModel)]="quickProvider" class="m3-select-input">
                          <option value="auto">Auto / Direct ID (org/model)</option>
                          <option value="openrouter">OpenRouter (any org/model)</option>
                          <option value="groq">Groq Cloud (groq:...)</option>
                          <option value="cerebras">Cerebras Cloud (cerebras:...)</option>
                          <option value="mistral">Mistral La Plateforme (mistral-api:...)</option>
                          <option value="cohere">Cohere Trial (cohere:...)</option>
                          <option value="huggingface">Hugging Face Router (hf:...)</option>
                          <option value="together">Together AI (together:...)</option>
                          <option value="arena">Arena AI · Paid BYOK (arena:...)</option>
                          <option value="pollinations">Pollinations (pollinations-...)</option>
                        </select>
                      </div>

                      <div class="m3-field-group">
                        <label class="m3-field-label">Model Identifier</label>
                        <input
                          type="text"
                          [(ngModel)]="quickModelId"
                          (keydown.enter)="saveQuickCloudModel()"
                          placeholder="e.g. openai/gpt-oss-120b or arena:claude-sonnet-4"
                          class="m3-text-input m3-mono-input"
                        />
                      </div>
                    </div>

                    <div style="display:flex;justify-content:flex-end;">
                      <app-ui-button
                        variant="primary"
                        size="sm"
                        [disabled]="!quickModelId.trim()"
                        (click)="saveQuickCloudModel()"
                      >
                        <mat-icon fontSet="material-symbols-rounded">add_circle</mat-icon>
                        <span>Add &amp; Make Selectable</span>
                      </app-ui-button>
                    </div>
                  </div>
                </app-ui-container>

                <div class="model-row-between">
                  <div>
                    <h3 class="model-title">Local Ollama &amp; Private Endpoints</h3>
                    <span class="model-sub">Connect local Ollama (11434), LM Studio (1234), or private OpenAI-compatible servers.</span>
                  </div>
                  <app-ui-button variant="primary" size="sm" (click)="isAddingCustom.set(!isAddingCustom())">
                    <mat-icon fontSet="material-symbols-rounded">{{ isAddingCustom() ? 'close' : 'add' }}</mat-icon>
                    <span>{{ isAddingCustom() ? 'Cancel' : 'Add Endpoint' }}</span>
                  </app-ui-button>
                </div>

                @if (isAddingCustom()) {
                  <app-ui-container surface="elevated" padding="md" radius="lg" border="none">
                    <div class="models-stack">
                      <div class="model-row-between">
                        <span style="font-size:0.78125rem;font-weight:700;color:var(--ds-text-primary);">Configure Endpoint</span>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <app-ui-button variant="outline" size="xs" (click)="applyPreset('ollama')">Local Ollama</app-ui-button>
                          <app-ui-button variant="outline" size="xs" (click)="applyPreset('lmstudio')">LM Studio</app-ui-button>
                        </div>
                      </div>

                      @if (customFormError()) {
                        <app-ui-alert-callout tone="danger" [compact]="true" [description]="customFormError()!"></app-ui-alert-callout>
                      }

                      <div class="m3-grid-2">
                        <div class="m3-field-group">
                          <label class="m3-field-label">Model Name / ID</label>
                          <input type="text" [(ngModel)]="newModel.name" placeholder="e.g. llama3.3:70b" class="m3-text-input" />
                        </div>
                        <div class="m3-field-group">
                          <label class="m3-field-label">Protocol</label>
                          <select [(ngModel)]="newModel.providerType" class="m3-select-input">
                            <option value="ollama">Ollama (Local / Tunnel)</option>
                            <option value="openai-compatible">OpenAI-Compatible</option>
                            <option value="custom-endpoint">Custom HTTP Endpoint</option>
                          </select>
                        </div>
                        <div class="m3-field-group span-2">
                          <label class="m3-field-label">Endpoint URL</label>
                          <input type="text" [(ngModel)]="newModel.endpointUrl" placeholder="http://localhost:11434/v1/chat/completions" class="m3-text-input m3-mono-input" />
                        </div>
                        <div class="m3-field-group">
                          <label class="m3-field-label">API Key (Optional)</label>
                          <input type="password" [(ngModel)]="newModel.apiKey" placeholder="Bearer token if protected" class="m3-text-input" />
                        </div>
                        <div class="m3-field-group">
                          <label class="m3-field-label">Context Window</label>
                          <input type="number" [(ngModel)]="newModel.contextWindow" class="m3-text-input eloqui-tabular" />
                        </div>
                      </div>

                      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
                        <app-ui-button variant="ghost" size="sm" (click)="isAddingCustom.set(false)">Cancel</app-ui-button>
                        <app-ui-button variant="primary" size="sm" (click)="saveNewCustomModel()">Save Model</app-ui-button>
                      </div>
                    </div>
                  </app-ui-container>
                }

                @if (modelService.customModels().length === 0 && !isAddingCustom()) {
                  <div class="model-empty-box">
                    <div style="font-size:0.875rem;font-weight:600;color:var(--ds-text-primary);">No local or custom endpoints added yet.</div>
                    <div class="model-sub">Use Add Endpoint above for Ollama/LM Studio, or Add Any Model ID for quick cloud overrides.</div>
                  </div>
                }

                @for (m of modelService.customModels(); track m.id) {
                  @let cRate = getCustomModelRate(m);
                  @let cAgg = getModelUsage(m.id);
                  <div class="model-card">
                    <div class="model-head">
                      <div style="min-width:0;">
                        <h4 class="model-title">{{ m.name }}</h4>
                        <span class="model-sub eloqui-mono">{{ m.providerType }}@if (m.endpointUrl) { · {{ m.endpointUrl }}}</span>
                        <p class="model-desc">{{ m.description }}</p>
                      </div>
                      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                        <app-ui-button variant="outline" size="xs" [loading]="testingCustomId() === m.id" (click)="testCustomModel(m)">
                          <mat-icon fontSet="material-symbols-rounded">science</mat-icon>
                          <span>Test</span>
                        </app-ui-button>
                        @if (confirmDeleteId() === m.id) {
                          <app-ui-button variant="danger" size="xs" (click)="confirmDeleteModel(m.id)">Confirm</app-ui-button>
                          <app-ui-button variant="ghost" size="xs" (click)="confirmDeleteId.set(null)">Cancel</app-ui-button>
                        } @else {
                          <app-ui-button variant="ghost" size="xs" [iconOnly]="true" ariaLabel="Remove custom model" (click)="confirmDeleteId.set(m.id)">
                            <mat-icon fontSet="material-symbols-rounded" style="font-size:16px;width:16px;height:16px;color:var(--ds-danger-text);">delete</mat-icon>
                          </app-ui-button>
                        }
                      </div>
                    </div>
                    <div class="model-usage-strip eloqui-tabular">
                      <span class="model-usage-rate eloqui-mono" [class.model-usage-rate--free]="cRate.isFree">{{ cRate.label }}</span>
                      <span class="eloqui-mono">
                        @if (cAgg && cAgg.calls > 0) {
                          {{ cAgg.calls }} calls · {{ fmtTokens(cAgg.totalTokens) }} tok · {{ cRate.isFree ? '$0.00' : (cAgg.totalCostUsd > 0 ? fmtUsd(cAgg.totalCostUsd, false) : 'Metered') }}
                        } @else {
                          0 calls tracked
                        }
                      </span>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- TAB 3: BYOK (THE VAULT) — Free & Paid Sub-Tabs -->
        @if (activeTab() === 'byok') {
          <div class="models-stack">
            <app-ui-segmented-tabs
              [tabs]="byokSubTabs()"
              [activeId]="byokSubTab()"
              size="sm"
              ariaLabel="BYOK Vault tiers"
              (activeIdChange)="onByokSubTabChange($event)"
            ></app-ui-segmented-tabs>

            @if (vaultNotice()) {
              <app-ui-alert-callout tone="success" [compact]="true" [description]="vaultNotice()!"></app-ui-alert-callout>
            }

            @if (byokSubTab() === 'paid') {
              <app-ui-alert-callout
                tone="warning"
                [compact]="true"
                title="Paid BYOK Vault · Direct billing"
                description="Paid keys are encrypted locally and only used when you pick a model from that provider's Live tab. Zero silent fallback."
              ></app-ui-alert-callout>
            } @else {
              <app-ui-alert-callout
                tone="info"
                [compact]="true"
                title="Free & Trial BYOK Vault"
                description="Keys are stored encrypted on this device. Adding a key enables polite lazy sync (6h cache) inside Live (Polite)."
              ></app-ui-alert-callout>
            }

            <div class="vault-grid">
              @for (p of visibleVaultProviders(); track p.id) {
                @let savedKey = cryptoService.getActiveKeyForProvider(p.id);
                @let hasWorkerEndpoint = p.id === 'arena' && isCustomArenaUrl(cryptoService.getActiveEndpointForProvider('arena'));
                @let isConfigured = !!savedKey || hasWorkerEndpoint;
                <div class="model-card" [class.model-card--highlight]="highlightedVaultId() === p.id">
                  <div class="models-stack" style="gap:10px;">
                    <div class="model-head">
                      <div style="min-width:0;">
                        <h4 class="model-title">{{ p.fullName }}</h4>
                        <span class="model-sub">{{ p.subtitle }}</span>
                      </div>
                      <span class="model-sub" [class.status-ok]="isConfigured" [class.status-err]="!isConfigured" style="font-weight:700;flex-shrink:0;margin-top:0;">
                        {{ savedKey ? 'Saved' : (hasWorkerEndpoint ? 'Worker' : 'Not set') }}
                      </span>
                    </div>

                    <p class="model-desc" style="margin-top:0;">{{ p.requirements }}</p>

                    <div class="m3-field-group">
                      <label class="m3-field-label">{{ p.id === 'arena' ? 'API Key (optional with secret-backed Worker)' : 'API Key' }}</label>
                      <app-ui-input
                        type="password"
                        size="sm"
                        [monospace]="true"
                        [ngModel]="vaultKeyInputs()[p.id] || ''"
                        (ngModelChange)="updateVaultInput(p.id, $event)"
                        [placeholder]="p.placeholder"
                        [ariaLabel]="p.fullName + ' API key'"
                      ></app-ui-input>
                    </div>

                    @if (p.supportsBaseUrl) {
                      <div class="m3-field-group">
                        <label class="m3-field-label">OpenAI-Compatible Base URL</label>
                        <app-ui-input
                          type="url"
                          size="sm"
                          [monospace]="true"
                          [ngModel]="vaultUrlInputs()[p.id] || p.defaultBaseUrl || ''"
                          (ngModelChange)="updateVaultUrlInput(p.id, $event)"
                          [placeholder]="p.defaultBaseUrl || ''"
                          [ariaLabel]="p.fullName + ' base URL'"
                        ></app-ui-input>
                        @if (p.endpointNote) {
                          <span class="model-sub">{{ p.endpointNote }}</span>
                        }
                      </div>
                    }
                  </div>

                  <div class="vault-card-actions">
                    <app-ui-button
                      variant="primary"
                      size="sm"
                      [disabled]="isFallbackMode() || !canSaveVaultProvider(p)"
                      (click)="saveVaultKey(p)"
                    >
                      <mat-icon fontSet="material-symbols-rounded">save</mat-icon>
                      <span>Save &amp; Sync</span>
                    </app-ui-button>

                    @if (isConfigured) {
                      <app-ui-button variant="outline" size="sm" (click)="openLiveTabForProvider(p.id)">
                        <mat-icon fontSet="material-symbols-rounded">open_in_new</mat-icon>
                        <span>Live Tab</span>
                      </app-ui-button>
                      <app-ui-button variant="ghost" size="sm" (click)="removeVaultKey(p)">
                        <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-danger-text);">delete</mat-icon>
                        <span>Remove</span>
                      </app-ui-button>
                    } @else {
                      <a [href]="p.signupUrl" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                        <span>Get Key</span>
                        <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;">open_in_new</mat-icon>
                      </a>
                    }
                  </div>
                </div>
              }
            </div>

            @if (byokSubTab() === 'paid') {
              <div class="arena-tools-card">
                <div class="arena-tools-head">
                  <div style="min-width:0;flex:1 1 200px;">
                    <div style="font-size:0.8125rem;font-weight:700;color:var(--ds-text-primary);">Arena Browser CORS Check &amp; Cloudflare Worker</div>
                    <div class="model-sub" style="margin-top:2px;">
                      Tests <span class="eloqui-mono">{{ activeArenaBaseUrl() }}/models</span> directly from your browser. Keys stay encrypted in your local AES-256 vault.
                    </div>
                  </div>
                  <div class="arena-tools-actions">
                    <app-ui-button
                      variant="outline"
                      size="sm"
                      [loading]="arenaCorsTesting()"
                      [disabled]="isFallbackMode() || arenaCorsTesting() || (!(vaultKeyInputs()['arena'] || '').trim() && !isUsingCustomArenaWorker())"
                      (click)="runArenaCorsTest()"
                    >
                      <mat-icon fontSet="material-symbols-rounded">wifi_tethering</mat-icon>
                      <span>Test Browser CORS</span>
                    </app-ui-button>
                    <app-ui-button
                      variant="ghost"
                      size="sm"
                      (click)="workerHelperOpen.set(!workerHelperOpen())"
                    >
                      <mat-icon fontSet="material-symbols-rounded">{{ workerHelperOpen() ? 'expand_less' : 'code' }}</mat-icon>
                      <span>{{ workerHelperOpen() ? 'Hide Worker' : 'Worker Helper' }}</span>
                    </app-ui-button>
                  </div>
                </div>

                @if (arenaCorsResult(); as cors) {
                  <div
                    class="arena-cors-result"
                    role="status"
                    [class.status-ok]="cors.state === 'allowed'"
                    [class.status-warn]="cors.state === 'blocked'"
                    [class.status-err]="cors.state === 'error'"
                  >
                    <strong>{{ cors.state === 'allowed' ? 'CORS Allowed' : cors.state === 'blocked' ? 'CORS Blocked' : 'Check Failed' }}:</strong>
                    {{ cors.message }}
                  </div>
                }

                @if (workerHelperOpen()) {
                  <ng-container *ngTemplateOutlet="arenaWorkerPanel; context: { scope: 'byok' }"></ng-container>
                }
              </div>
            }
          </div>
        }

        <ng-template #arenaWorkerPanel let-scope="scope">
          <div class="worker-helper-body">
            <div class="worker-guard-note">
              <strong>3-layer guard:</strong>
              (1) <strong>Env-configured Origin check</strong> runs before <span class="eloqui-mono">OPTIONS</span> — CORS hygiene only, stops cross-site browsers, not <span class="eloqui-mono">curl</span>.
              (2) <strong>Per-IP + path rate limiting</strong> runs before secret hashing to bound floods (pair with a Cloudflare WAF rule).
              (3) Optional <strong>X-Proxy-Secret</strong> uses constant-time comparison.
              Routes: <span class="eloqui-mono">GET /health</span> (public probe), <span class="eloqui-mono">GET /v1/models</span>, <span class="eloqui-mono">POST /v1/chat/completions</span>, <span class="eloqui-mono">POST /v1/messages</span>. Header-phase timeout (<span class="eloqui-mono">15s</span>), <span class="eloqui-mono">1 MiB</span> body cap, and redirect refusal (<span class="eloqui-mono">502</span>).
            </div>

            <div class="worker-controls-grid">
              <div class="m3-field-group">
                <label class="m3-field-label">Key Mode</label>
                <div class="worker-mode-row" role="group" aria-label="Worker key mode">
                  <button
                    type="button"
                    class="worker-mode-btn"
                    [class.worker-mode-btn--active]="workerKeyMode() === 'secret'"
                    (click)="workerKeyMode.set('secret')"
                  >Worker Secret (Default)</button>
                  <button
                    type="button"
                    class="worker-mode-btn"
                    [class.worker-mode-btn--active]="workerKeyMode() === 'byok'"
                    (click)="workerKeyMode.set('byok')"
                  >BYOK Opt-In</button>
                </div>
              </div>

              <div class="m3-field-group">
                <label class="m3-field-label" [attr.for]="'arena-worker-origin-' + scope">Allowed Origin (ALLOWED_ORIGIN)</label>
                <input
                  [id]="'arena-worker-origin-' + scope"
                  type="url"
                  class="m3-text-input m3-mono-input"
                  [ngModel]="workerAllowedOrigin()"
                  (ngModelChange)="workerAllowedOrigin.set($event)"
                  placeholder="https://eloqui.ai.studio"
                />
              </div>
            </div>

            @if (workerKeyMode() === 'byok') {
              <div class="worker-guard-note worker-guard-note--warn">
                <strong>BYOK opt-in enabled:</strong> Browser-sent keys appear in devtools and can be read by XSS. Setting <span class="eloqui-mono">ARENA_API_KEY</span> as a Worker secret still overrides and ignores client keys.
              </div>
            }

            <label class="worker-check-row">
              <input
                type="checkbox"
                [checked]="workerIncludeSecretHeader()"
                (change)="workerIncludeSecretHeader.set($any($event.target).checked)"
              />
              <span>Include optional <span class="eloqui-mono">X-Proxy-Secret</span> verification (active only when <span class="eloqui-mono">PROXY_SECRET</span> is set via <span class="eloqui-mono">wrangler secret put</span>).</span>
            </label>

            @if (isUsingCustomArenaWorker() && workerIncludeSecretHeader()) {
              <div class="m3-field-group">
                <label class="m3-field-label" [attr.for]="'arena-proxy-secret-' + scope">Test X-Proxy-Secret (in memory only, never saved)</label>
                <input
                  [id]="'arena-proxy-secret-' + scope"
                  type="password"
                  class="m3-text-input m3-mono-input"
                  [ngModel]="workerProbeSecret()"
                  (ngModelChange)="workerProbeSecret.set($event)"
                  placeholder="Optional header value for Test Browser CORS"
                />
              </div>
            }

            <div class="worker-code-tabs">
              <div class="worker-mode-row" role="tablist" aria-label="Worker export files">
                <button
                  type="button"
                  role="tab"
                  class="worker-mode-btn"
                  [class.worker-mode-btn--active]="workerSnippetTab() === 'worker'"
                  [attr.aria-selected]="workerSnippetTab() === 'worker'"
                  (click)="workerSnippetTab.set('worker')"
                >src/index.js</button>
                <button
                  type="button"
                  role="tab"
                  class="worker-mode-btn"
                  [class.worker-mode-btn--active]="workerSnippetTab() === 'wrangler'"
                  [attr.aria-selected]="workerSnippetTab() === 'wrangler'"
                  (click)="workerSnippetTab.set('wrangler')"
                >wrangler.jsonc</button>
              </div>
              <app-ui-button variant="primary" size="sm" (click)="copyActiveWorkerSnippet()">
                <mat-icon fontSet="material-symbols-rounded">{{ workerCopied() ? 'check' : 'content_copy' }}</mat-icon>
                <span>{{ workerCopied() ? 'Copied!' : (workerSnippetTab() === 'worker' ? 'Copy Worker JS' : 'Copy wrangler.jsonc') }}</span>
              </app-ui-button>
            </div>

            <pre class="worker-code-pre"><code>{{ activeWorkerSnippet() }}</code></pre>

            <div class="model-sub" style="margin-top:0;">
              Files are also exported in <span class="eloqui-mono">workers/arena-proxy/</span> for review before running <span class="eloqui-mono">npx wrangler deploy</span>.
            </div>
          </div>
        </ng-template>
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start style="font-size:0.71875rem;color:var(--ds-text-muted);">
          Active Chat: <strong style="color:var(--ds-text-primary);">{{ modelService.getModelNameById(modelService.taskRoles().chatModelId) }}</strong>
          @if (usageTracker.totalCalls() > 0) {
            <span class="eloqui-mono eloqui-tabular"> · {{ fmtTokens(usageTracker.totalTokens()) }} tok · {{ fmtUsd(usageTracker.totalCostUsd(), false) }}</span>
          }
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
  offlineService = inject(OfflineService);
  usageTracker = inject(UsageTrackerService);
  @Output() close = new EventEmitter<void>();

  activeTab = signal<'live' | 'free' | 'byok'>('free');
  activeLiveHost = signal<LiveProviderHost>('openrouter');
  freeSubTab = signal<'pollinations' | 'local'>('pollinations');
  byokSubTab = signal<'free' | 'paid'>('free');
  rolesExpanded = signal<boolean>(false);
  highlightedVaultId = signal<LiveProviderHost | null>(null);

  searchQuery = signal<string>('');
  isAddingCustom = signal<boolean>(false);
  testingCustomId = signal<string | null>(null);
  confirmDeleteId = signal<string | null>(null);
  customFormError = signal<string | null>(null);
  vaultNotice = signal<string | null>(null);
  quickAddNotice = signal<string | null>(null);
  quickProvider = 'auto';
  quickModelId = '';

  arenaCorsTesting = signal<boolean>(false);
  arenaCorsResult = signal<ArenaCorsTestResult | null>(null);
  workerHelperOpen = signal<boolean>(false);
  workerAllowedOrigin = signal<string>(
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://eloqui.ai.studio'
  );
  workerKeyMode = signal<'secret' | 'byok'>('secret');
  workerIncludeSecretHeader = signal<boolean>(true);
  workerSnippetTab = signal<'worker' | 'wrangler'>('worker');
  workerProbeSecret = signal<string>('');
  workerCopied = signal<boolean>(false);

  readonly isFallbackMode = computed(() =>
    (this.offlineService.isOperaMini() && this.offlineService.isOperaMiniProxyHeuristic()) ||
    this.offlineService.extremeFallbackPreview()
  );

  readonly activeArenaBaseUrl = computed(() =>
    normalizeArenaBaseUrl(
      this.vaultUrlInputs()['arena'] || this.cryptoService.getActiveEndpointForProvider('arena') || 'https://api.arena.ai/v1'
    )
  );

  readonly isUsingCustomArenaWorker = computed(() =>
    isCustomArenaBaseUrl(this.activeArenaBaseUrl())
  );

  readonly arenaWorkerCode = computed(() =>
    buildArenaCloudflareWorkerCode({
      allowedOrigin: this.workerAllowedOrigin(),
      allowByok: this.workerKeyMode() === 'byok',
      includeSecretHeader: this.workerIncludeSecretHeader()
    })
  );

  readonly arenaWranglerConfig = computed(() =>
    buildArenaWranglerConfig({
      allowedOrigin: this.workerAllowedOrigin(),
      allowByok: this.workerKeyMode() === 'byok',
      includeSecretHeader: this.workerIncludeSecretHeader()
    })
  );

  readonly activeWorkerSnippet = computed(() =>
    this.workerSnippetTab() === 'worker' ? this.arenaWorkerCode() : this.arenaWranglerConfig()
  );

  readonly roleCards: { key: 'grammar' | 'drafting' | 'paraphrase' | 'chat'; title: string }[] = [
    { key: 'grammar', title: 'Grammar & Clarity' },
    { key: 'drafting', title: 'Inline Drafting' },
    { key: 'paraphrase', title: 'Paraphrasing' },
    { key: 'chat', title: 'Assistant Chat' }
  ];

  vaultKeyInputs = signal<Record<string, string>>({
    openrouter: this.cryptoService.getActiveKeyForProvider('openrouter') || '',
    groq: this.cryptoService.getActiveKeyForProvider('groq') || '',
    cerebras: this.cryptoService.getActiveKeyForProvider('cerebras') || '',
    mistral: this.cryptoService.getActiveKeyForProvider('mistral') || '',
    cohere: this.cryptoService.getActiveKeyForProvider('cohere') || '',
    huggingface: this.cryptoService.getActiveKeyForProvider('huggingface') || '',
    together: this.cryptoService.getActiveKeyForProvider('together') || '',
    arena: this.cryptoService.getActiveKeyForProvider('arena') || ''
  });

  vaultUrlInputs = signal<Record<string, string>>({
    arena: this.cryptoService.getActiveEndpointForProvider('arena') || 'https://api.arena.ai/v1'
  });

  readonly configuredKeyCount = computed(() =>
    this.modelService.liveProviderTabs.filter(p =>
      !!this.cryptoService.getActiveKeyForProvider(p.id) ||
      (p.id === 'arena' && isCustomArenaBaseUrl(this.cryptoService.getActiveEndpointForProvider('arena')))
    ).length
  );

  // Strictly 3 top-level tabs: Live (Polite), Free (No Key), BYOK
  readonly hubTabs = computed<UiSegmentedTab[]>(() => [
    {
      id: 'live',
      label: 'Live (Polite)',
      badge: this.modelService.liveModelsCount() > 0 ? this.modelService.liveModelsCount() : undefined
    },
    {
      id: 'free',
      label: 'Free (No Key)',
      badge: this.modelService.pollinationsModels().length + this.modelService.customModels().length
    },
    {
      id: 'byok',
      label: 'BYOK',
      badge: this.configuredKeyCount() > 0 ? this.configuredKeyCount() : undefined
    }
  ]);

  readonly freeSubTabs = computed<UiSegmentedTab[]>(() => [
    { id: 'pollinations', label: 'Pollinations', badge: this.modelService.pollinationsModels().length },
    { id: 'local', label: 'Local & Custom', badge: this.modelService.customModels().length }
  ]);

  readonly byokSubTabs = computed<UiSegmentedTab[]>(() => {
    const freeCount = this.modelService.liveProviderTabs.filter(p => p.tier === 'free').length;
    const paidCount = this.modelService.liveProviderTabs.filter(p => p.tier === 'paid').length;
    return [
      { id: 'free', label: 'Free Keys', badge: freeCount },
      { id: 'paid', label: 'Paid Keys', badge: paidCount }
    ];
  });

  readonly activeLiveMeta = computed<LiveProviderTabMeta | undefined>(() =>
    this.modelService.getLiveProviderMeta(this.activeLiveHost())
  );

  readonly activeLiveModels = computed<CuratedModel[]>(() =>
    this.modelService.liveModelsForHost(this.activeLiveHost())
  );

  readonly filteredLiveModels = computed<CuratedModel[]>(() => {
    const list = this.activeLiveModels();
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return list;
    return list.filter(m =>
      m.name.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.creator.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q)
    );
  });

  readonly groupedLiveModels = computed(() =>
    this.modelService.groupModelsBy(this.filteredLiveModels(), this.modelService.groupingMode())
  );

  readonly visibleVaultProviders = computed(() =>
    this.modelService.liveProviderTabs.filter(p => p.tier === this.byokSubTab())
  );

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
    systemPrompt: 'You are Eloqui AI, a privacy-first writing companion.',
    assignedTasks: { grammar: false, drafting: true, paraphrase: true, chat: false },
    createdAt: Date.now()
  };

  ngOnInit() {
    void this.modelService.checkBackendHealth();
    // If user already has a saved key, start on Live (Polite) politely without firing eager sync for unconfigured providers
    const firstKeyed = this.modelService.liveProviderTabs.find(p => !!this.cryptoService.getActiveKeyForProvider(p.id));
    if (firstKeyed) {
      this.activeLiveHost.set(firstKeyed.id);
    }
  }

  recheckBackendHealth() {
    void this.modelService.checkBackendHealth();
  }

  onMainTabChange(tabId: string) {
    if (tabId === 'live' || tabId === 'free' || tabId === 'byok') {
      this.activeTab.set(tabId);
      if (tabId === 'live') {
        void this.modelService.ensureProviderSynced(this.activeLiveHost());
      }
    }
  }

  onFreeSubTabChange(subId: string) {
    if (subId === 'pollinations' || subId === 'local') {
      this.freeSubTab.set(subId);
    }
  }

  onByokSubTabChange(subId: string) {
    if (subId === 'free' || subId === 'paid') {
      this.byokSubTab.set(subId);
      this.highlightedVaultId.set(null);
    }
  }

  selectLiveHost(host: LiveProviderHost) {
    this.activeLiveHost.set(host);
    this.searchQuery.set('');
    void this.modelService.ensureProviderSynced(host);
  }

  refreshSingleProvider(host: LiveProviderHost) {
    void this.modelService.forceSyncProvider(host);
  }

  openByokForProvider(meta: LiveProviderTabMeta) {
    this.byokSubTab.set(meta.tier);
    this.highlightedVaultId.set(meta.id);
    this.activeTab.set('byok');
  }

  openLiveTabForProvider(host: LiveProviderHost) {
    this.activeLiveHost.set(host);
    this.activeTab.set('live');
    void this.modelService.ensureProviderSynced(host);
  }

  getTaskRoleKey(key: 'grammar' | 'drafting' | 'paraphrase' | 'chat'): keyof TaskModelConfig {
    const map: Record<typeof key, keyof TaskModelConfig> = {
      grammar: 'grammarModelId',
      drafting: 'draftingModelId',
      paraphrase: 'paraphraseModelId',
      chat: 'chatModelId'
    };
    return map[key];
  }

  getRoleModelId(key: 'grammar' | 'drafting' | 'paraphrase' | 'chat'): string {
    const roles = this.modelService.taskRoles();
    if (key === 'grammar') return roles.grammarModelId;
    if (key === 'drafting') return roles.draftingModelId;
    if (key === 'paraphrase') return roles.paraphraseModelId;
    return roles.chatModelId;
  }

  assignRole(role: 'grammar' | 'drafting' | 'paraphrase' | 'chat', modelId: string) {
    this.modelService.applyModelSelection(this.getTaskRoleKey(role), modelId || DEFAULT_FREE_MODEL_ID);
  }

  applyPresetToAllRoles(presetId: string) {
    for (const rc of this.roleCards) {
      this.modelService.setTaskRole(this.getTaskRoleKey(rc.key), presetId);
    }
  }

  getSuite(modelId: string): ModelDiagnosticSuiteResult | undefined {
    return this.modelService.suiteResults()[modelId];
  }

  getModelRate(m: CuratedModel) {
    return this.usageTracker.getRateSummary({
      modelId: m.id,
      tier: m.tier,
      pricingPromptPer1M: m.pricingPromptPer1M,
      pricingCompletionPer1M: m.pricingCompletionPer1M
    });
  }

  getCustomModelRate(m: CustomModel) {
    return this.usageTracker.getRateSummary({
      modelId: m.id,
      endpointUrl: m.endpointUrl,
      providerType: m.providerType
    });
  }

  getModelUsage(id: string) {
    return this.usageTracker.getUsageForModel(id);
  }

  fmtTokens(n: number): string {
    return formatTokenCount(n);
  }

  fmtUsd(n: number, isFree: boolean): string {
    return formatCostUsd(n, isFree);
  }

  runSingleSuite(model: CuratedModel) {
    void this.modelService.runModelSuite(model.id);
  }

  testPollinationsModels() {
    void this.modelService.runAllModelsSuite(this.modelService.pollinationsModels());
  }

  updateVaultInput(id: string, value: string) {
    this.vaultKeyInputs.update(curr => ({ ...curr, [id]: value }));
  }

  updateVaultUrlInput(id: string, value: string) {
    this.vaultUrlInputs.update(curr => ({ ...curr, [id]: value }));
  }

  async runArenaCorsTest() {
    if (this.isFallbackMode() || this.arenaCorsTesting()) return;
    const key = (
      this.vaultKeyInputs()['arena'] ||
      this.cryptoService.getActiveKeyForProvider('arena') ||
      ''
    ).trim();
    const baseUrl = this.activeArenaBaseUrl();
    const proxySecret = this.workerIncludeSecretHeader() ? this.workerProbeSecret().trim() : '';
    this.arenaCorsTesting.set(true);
    try {
      const res = await testArenaBrowserCors(key, baseUrl, proxySecret);
      this.arenaCorsResult.set(res);
      if (res.state === 'blocked') {
        this.workerHelperOpen.set(true);
      }
    } finally {
      this.arenaCorsTesting.set(false);
    }
  }

  async copyActiveWorkerSnippet() {
    const ok = await copyTextSafely(this.activeWorkerSnippet());
    if (ok) {
      this.workerCopied.set(true);
      setTimeout(() => this.workerCopied.set(false), 2000);
    }
  }

  isCustomArenaUrl(raw?: string): boolean {
    return isCustomArenaBaseUrl(raw);
  }

  canSaveVaultProvider(meta: LiveProviderTabMeta): boolean {
    const keyVal = (this.vaultKeyInputs()[meta.id] || '').trim();
    if (keyVal) return true;
    if (meta.id === 'arena') {
      return isCustomArenaBaseUrl(this.vaultUrlInputs()['arena']);
    }
    return false;
  }

  saveVaultKey(meta: LiveProviderTabMeta) {
    if (this.isFallbackMode()) return;
    const keyVal = (this.vaultKeyInputs()[meta.id] || '').trim();
    const baseUrl = meta.supportsBaseUrl
      ? (this.vaultUrlInputs()[meta.id] || meta.defaultBaseUrl || '').trim()
      : undefined;
    const allowArenaWorkerOnly = meta.id === 'arena' && isCustomArenaBaseUrl(baseUrl);
    if (!keyVal && !allowArenaWorkerOnly) return;

    const existing = this.cryptoService.apiKeys().find(k => k.provider === meta.id);
    if (existing) {
      this.cryptoService.removeApiKey(existing.name);
    }

    const cfg: ApiKeyConfig = {
      provider: meta.id as ByokProviderId,
      name: allowArenaWorkerOnly && !keyVal ? `${meta.fullName} Worker Proxy` : `${meta.fullName} Key`,
      key: keyVal,
      endpointUrl: baseUrl || undefined,
      isActive: true,
      addedAt: Date.now()
    };
    this.cryptoService.saveApiKey(cfg);
    this.highlightedVaultId.set(meta.id);
    this.vaultNotice.set(
      keyVal
        ? `${meta.label} key encrypted locally. Syncing live catalog...`
        : `${meta.label} Worker URL saved. Syncing live catalog...`
    );
    this.activeLiveHost.set(meta.id);
    void this.modelService.forceSyncProvider(meta.id);
  }

  removeVaultKey(meta: LiveProviderTabMeta) {
    const matches = this.cryptoService.apiKeys().filter(k => k.provider === meta.id);
    for (const m of matches) {
      this.cryptoService.removeApiKey(m.name);
    }
    this.updateVaultInput(meta.id, '');
    if (meta.id === 'arena') {
      this.updateVaultUrlInput('arena', meta.defaultBaseUrl || 'https://api.arena.ai/v1');
      this.arenaCorsResult.set(null);
    }
    this.vaultNotice.set(`Removed ${meta.label} configuration from vault.`);
  }

  saveQuickCloudModel() {
    const raw = this.quickModelId.trim();
    if (!raw) return;
    const added = this.modelService.addQuickModelById(this.quickProvider, raw);
    this.quickModelId = '';
    this.quickAddNotice.set(
      added
        ? `Added "${added.name}" and made it selectable across pickers.`
        : 'That model ID is already available in the catalog.'
    );
  }

  applyPreset(type: 'ollama' | 'lmstudio') {
    if (type === 'ollama') {
      this.newModel.providerType = 'ollama';
      this.newModel.name = this.newModel.name || 'llama3.3:8b';
      this.newModel.endpointUrl = 'http://localhost:11434/v1/chat/completions';
      this.newModel.description = 'Local Ollama node (zero cloud retention)';
    } else {
      this.newModel.providerType = 'openai-compatible';
      this.newModel.name = this.newModel.name || 'local-model';
      this.newModel.endpointUrl = 'http://localhost:1234/v1/chat/completions';
      this.newModel.description = 'Local LM Studio server';
    }
  }

  saveNewCustomModel() {
    const name = this.newModel.name.trim();
    const url = this.newModel.endpointUrl.trim();
    if (!name || !url) {
      this.customFormError.set('Please enter both a model name and endpoint URL.');
      return;
    }
    this.customFormError.set(null);
    const saved: CustomModel = {
      ...this.newModel,
      id: `custom-${Date.now()}`,
      name,
      endpointUrl: url,
      description: this.newModel.description.trim() || `${this.newModel.providerType} custom node`,
      createdAt: Date.now()
    };
    this.modelService.saveCustomModel(saved);
    this.isAddingCustom.set(false);
    this.newModel = {
      id: '',
      name: '',
      version: 'v1.0',
      description: '',
      architecture: 'Local Node',
      providerType: 'ollama',
      endpointUrl: 'http://localhost:11434/v1/chat/completions',
      contextWindow: 16384,
      temperature: 0.7,
      systemPrompt: 'You are Eloqui AI, a privacy-first writing companion.',
      assignedTasks: { grammar: false, drafting: true, paraphrase: true, chat: false },
      createdAt: Date.now()
    };
  }

  async testCustomModel(m: CustomModel) {
    this.testingCustomId.set(m.id);
    try {
      await this.modelService.runModelSuite(m.id, { customModel: m });
    } finally {
      this.testingCustomId.set(null);
    }
  }

  confirmDeleteModel(id: string) {
    this.modelService.deleteCustomModel(id);
    this.confirmDeleteId.set(null);
  }
}
