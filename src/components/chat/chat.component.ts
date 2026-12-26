import { Component, ChangeDetectionStrategy, inject, signal, computed, effect, ViewChild, ElementRef, AfterViewChecked, Output, EventEmitter, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AiService } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { RagService } from '../../services/rag.service';
import { VaultContextService } from '../../services/vault-context.service';
import { ModelService } from '../../services/model.service';
import { UsageTrackerService, ModelUsageSnapshot, formatTokenCount, formatCostUsd } from '../../services/usage-tracker.service';
import { ProseAnalyzerService } from '../../services/prose-analyzer.service';
import { ShortcutsService, CustomPrompt } from '../../services/shortcuts.service';
import { ManuscriptMemoryService } from '../../services/manuscript-memory.service';
import { copyTextSafely } from '../../utils/clipboard.util';
import { ModelPickerComponent } from '../ui';
import { marked } from 'marked';

@Component({
  selector: 'app-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatProgressBarModule, MatProgressSpinnerModule, ModelPickerComponent],
  styles: [`
    :host {
      display: block;
      height: 100%;
      overflow: hidden;
    }
    .chat-shell {
      height: 100%;
      display: flex;
      flex-direction: column;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      position: relative;
    }
    .chat-skeleton {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .chat-skel-box {
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
    }
    .chat-header {
      padding: 10px 14px 8px;
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 0;
      z-index: 20;
    }
    .chat-header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .chat-brand {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .chat-brand-mark {
      width: 24px;
      height: 24px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
      font-family: var(--eloqui-font-display);
      font-size: 0.75rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .chat-title {
      margin: 0;
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .chat-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
    }
    .chat-tab {
      padding: 5px 10px;
      border: none;
      border-radius: var(--ds-radius-md);
      background: transparent;
      color: var(--ds-text-muted);
      font-size: 0.75rem;
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: color 140ms ease, background-color 140ms ease;
    }
    .chat-tab:hover {
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-subtle);
    }
    .chat-tab--active {
      color: var(--ds-accent-text);
      background-color: var(--ds-accent-soft);
      font-weight: 600;
    }
    .chat-tab--studio {
      border-radius: var(--ds-radius-md);
      padding: 5px 10px;
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .chat-tab--studio.chat-tab--active {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .chat-history-overlay {
      position: absolute;
      inset: 92px 0 0;
      z-index: 30;
      background-color: var(--ds-bg-surface);
      border: none;
      display: flex;
      flex-direction: column;
    }
    .chat-history-head {
      padding: 12px 16px;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
      background-color: var(--ds-bg-elevated);
      border: none;
    }
    .chat-history-row {
      display: flex;
      align-items: center;
      border: none;
      padding-right: 8px;
      border-radius: var(--ds-radius-md);
      margin: 2px 8px;
    }
    .chat-history-row:hover {
      background-color: var(--ds-bg-subtle);
    }
    .chat-history-btn {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      background: transparent;
      text-align: left;
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      cursor: pointer;
      color: var(--ds-text-secondary);
    }
    .chat-history-btn--active {
      color: var(--ds-text-primary);
      font-weight: 600;
      background-color: var(--ds-accent-soft);
    }
    .chat-history-title {
      font-size: 0.78125rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chat-history-time {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      margin-top: 2px;
    }
    .chat-history-footer {
      padding: 10px 14px;
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      justify-content: flex-end;
    }
    .chat-studio-scroll {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .chat-studio-card {
      padding: 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .chat-studio-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .chat-studio-title {
      margin: 0;
      font-size: 0.78125rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .chat-studio-result {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: none;
      font-size: 0.78125rem;
      line-height: 1.55;
      max-height: 150px;
      overflow-y: auto;
    }
    .chat-presets-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .chat-preset-btn {
      padding: 6px 4px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 500;
      cursor: pointer;
    }
    @media (max-width: 640px) {
      .chat-presets-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .chat-preset-btn {
        min-height: 40px;
        font-size: 0.78125rem;
      }
    }
    .chat-preset-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .chat-preset-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .chat-messages-scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 12px 0;
      position: relative;
    }
    .chat-rag-banner {
      padding: 8px 14px;
      background-color: var(--ds-accent-soft);
      border: none;
      font-size: 0.71875rem;
      font-weight: 600;
      color: var(--ds-accent-text);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .chat-context-hint {
      text-align: center;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      padding: 4px 12px 10px;
    }
    .chat-quick-actions {
      padding: 12px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .chat-quick-label {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
      text-align: center;
      margin-bottom: 2px;
    }
    .chat-quick-card {
      padding: 12px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .chat-quick-card:hover {
      background-color: var(--ds-bg-hover);
    }
    .chat-quick-title {
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      margin-bottom: 2px;
    }
    .chat-quick-sub {
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .chat-msg-user-wrap {
      display: flex;
      justify-content: flex-end;
      padding: 0 16px;
      margin: 10px 0 14px;
    }
    .chat-msg-user-bubble {
      max-width: 86%;
      padding: 10px 14px;
      border-radius: var(--ds-radius-lg) var(--ds-radius-lg) 4px var(--ds-radius-lg);
      background-color: var(--ds-accent-soft);
      border: none;
      color: var(--ds-text-primary);
      font-size: 0.8125rem;
      line-height: 1.5;
    }
    .chat-msg-model-wrap {
      padding: 8px 18px 14px;
    }
    .chat-msg-model-role {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
      margin-bottom: 6px;
    }
    .chat-msg-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 8px;
      padding-top: 6px;
      border: none;
    }
    .chat-msg-action-btn {
      padding: 4px 10px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 500;
      cursor: pointer;
    }
    .chat-msg-action-btn:hover {
      color: var(--ds-accent-text);
      background-color: var(--ds-accent-soft);
    }
    .chat-msg-usage {
      margin-top: 6px;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      line-height: 1.35;
    }
    .chat-studio-usage {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
    }
    .chat-thinking {
      padding: 12px 18px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.78125rem;
      color: var(--ds-text-muted);
    }
    .chat-composer {
      padding: 12px;
      border: none;
      background-color: var(--ds-bg-elevated);
      flex-shrink: 0;
    }
    .chat-composer-box {
      position: relative;
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }
    .chat-composer-input {
      width: 100%;
      padding: 10px 44px 10px 12px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.8125rem;
      line-height: 1.5;
      resize: none;
      max-height: 128px;
      outline: none;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .chat-composer-input:focus {
      background-color: var(--ds-bg-surface);
      box-shadow: var(--ds-shadow-xs);
    }
    .chat-send-btn {
      position: absolute;
      right: 6px;
      bottom: 6px;
      z-index: 2;
    }
    .chat-error-banner {
      padding: 8px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-danger-soft);
      border: none;
      color: var(--ds-danger-text);
      font-size: 0.75rem;
      line-height: 1.4;
    }
    .chat-prose-card {
      margin: 0 12px 6px;
      padding: 9px 12px;
      border: none;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: pointer;
      text-align: left;
      transition: background-color 140ms ease;
    }
    .chat-prose-card:hover {
      background-color: var(--ds-bg-hover);
    }
    .chat-prose-card-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .chat-prose-count {
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
      font-size: 0.71875rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .chat-prose-count--clean {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
    }
    .chat-prose-label {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .chat-prose-action {
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--ds-accent-text);
      white-space: nowrap;
    }
    .chat-selection-bar {
      margin: 0 12px 6px;
      padding: 7px 10px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-size: 0.71875rem;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .chat-selection-meta {
      font-weight: 700;
      font-size: 0.6875rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .chat-selection-preview {
      color: var(--ds-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-style: italic;
    }
    .chat-rewrite-panel {
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .chat-rewrite-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    .chat-rewrite-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      border: none;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .chat-rewrite-btn:hover:not(:disabled) {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .chat-rewrite-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .chat-rewrite-btn mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: var(--ds-accent-text);
      flex-shrink: 0;
    }
    .chat-translate-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .chat-lang-select {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      padding: 7px 10px;
      font-size: 0.75rem;
      outline: none;
    }
    .chat-custom-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 4px;
    }
    .chat-custom-link {
      border: none;
      background: transparent;
      color: var(--ds-accent-text);
      font-size: 0.6875rem;
      font-weight: 600;
      cursor: pointer;
      padding: 2px 4px;
    }
    .chat-composer-tools {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 6px;
    }
    .chat-composer-toggle {
      border: none;
      background: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      padding: 4px 6px;
      border-radius: var(--ds-radius-sm);
    }
    .chat-composer-toggle:hover,
    .chat-composer-toggle--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .chat-composer-toggle mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
    }
    .chat-composer-scope {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .chat-composer-spend {
      color: var(--ds-text-secondary);
    }
    .chat-msg-action-btn--primary {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .chat-msg-actions {
      flex-wrap: wrap;
    }
    .mem-panel {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 12px 14px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .mem-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .mem-toggle-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      cursor: pointer;
    }
    .mem-meta {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
    }
    .mem-card {
      padding: 11px 12px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mem-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mem-card-title {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .mem-card-title mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: var(--ds-accent-text);
    }
    .mem-field-label {
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--ds-text-secondary);
      margin-bottom: 2px;
    }
    .mem-input, .mem-textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 7px 9px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      line-height: 1.45;
      outline: none;
      font-family: inherit;
    }
    .mem-input:focus, .mem-textarea:focus {
      border-color: var(--ds-accent);
    }
    .mem-list-item {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 9px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-bg-subtle);
    }
    .mem-list-title {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .mem-list-sub {
      font-size: 0.6875rem;
      color: var(--ds-text-secondary);
      margin-top: 2px;
      line-height: 1.4;
    }
    .mem-icon-del {
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      cursor: pointer;
      padding: 2px;
      border-radius: var(--ds-radius-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .mem-icon-del:hover {
      color: var(--ds-danger-text, #e11d48);
      background-color: var(--ds-bg-surface);
    }
    .mem-add-grid {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .mem-add-row {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    @media (max-width: 640px) {
      .chat-rewrite-btn,
      .chat-lang-select,
      .chat-msg-action-btn {
        min-height: 40px;
      }
      .chat-lang-select,
      .chat-composer-input {
        font-size: 16px;
      }
    }
  `],
  template: `
    <div class="chat-shell">
      @if (blockService.isLoading()) {
        <div class="chat-skeleton">
          <div class="chat-skel-box" style="height: 28px; width: 45%;"></div>
          <div class="chat-skel-box" style="height: 112px; width: 100%;"></div>
        </div>
      } @else {
        <!-- Header & Mode Tabs -->
        <div class="chat-header">
          <div class="chat-header-top">
            <div style="display: flex; align-items: center; gap: 4px;">
              <button mat-icon-button type="button" (click)="toggleHistory()" title="Conversation History" aria-label="Conversation History">
                <mat-icon fontSet="material-symbols-rounded">history</mat-icon>
              </button>
              <div class="chat-brand">
                <span class="chat-brand-mark">E</span>
                <h3 class="chat-title">Eloqui Assistant</h3>
              </div>
            </div>

            <div style="display: flex; align-items: center; gap: 2px;">
              <button mat-icon-button type="button" (click)="newChat()" title="New Chat" aria-label="New Chat">
                <mat-icon fontSet="material-symbols-rounded">add</mat-icon>
              </button>
              <button mat-icon-button type="button" (click)="closeChat.emit()" title="Close AI Drawer" aria-label="Close AI Drawer">
                <mat-icon fontSet="material-symbols-rounded">chevron_right</mat-icon>
              </button>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <app-ui-model-picker
              label="Model"
              [compact]="true"
              [taskRole]="'chatModelId'"
              [modelId]="modelService.taskRoles().chatModelId"
              (modelIdChange)="onChatModelChange($event)"
              ariaLabel="Chat assistant model"
            ></app-ui-model-picker>
          </div>

          <div class="chat-tabs no-scrollbar">
            <button
              type="button"
              (click)="setMode('assist')"
              class="chat-tab chat-tab--studio"
              [class.chat-tab--active]="mode() === 'assist'"
            >
              <span>Content Studio</span>
            </button>
            <button type="button" (click)="setMode('memory')" class="chat-tab" [class.chat-tab--active]="mode() === 'memory'">
              <span>Memory</span>
              @if (memoryService.entryCount() > 0) {
                <span class="eloqui-mono" style="opacity:0.78;">· {{ memoryService.entryCount() }}</span>
              }
            </button>
            <button type="button" (click)="setMode('chapter')" class="chat-tab" [class.chat-tab--active]="mode() === 'chapter'">
              Chapter
            </button>
            <button type="button" (click)="setMode('book')" class="chat-tab" [class.chat-tab--active]="mode() === 'book'">
              Deep Book
            </button>
            <button type="button" (click)="setMode('uncensored')" class="chat-tab" [class.chat-tab--active]="mode() === 'uncensored'">
              Unfiltered
            </button>
            <button type="button" (click)="setMode('dictionary')" class="chat-tab" [class.chat-tab--active]="mode() === 'dictionary'">
              Dictionary
            </button>
            <button type="button" (click)="setMode('search')" class="chat-tab" [class.chat-tab--active]="mode() === 'search'">
              Web
            </button>
          </div>
        </div>

        <!-- Compact Live Prose Review Summary -->
        <button
          type="button"
          class="chat-prose-card"
          (click)="openProseReview.emit()"
          title="Open Prose Review Inspector"
        >
          <div class="chat-prose-card-left">
            <span
              class="chat-prose-count eloqui-mono"
              [class.chat-prose-count--clean]="activeIssueCount() === 0"
            >
              {{ activeIssueCount() }}
            </span>
            <span class="chat-prose-label">
              {{ activeIssueCount() === 0 ? 'Clean prose' : (activeIssueCount() === 1 ? 'Prose issue' : 'Prose issues') }}
            </span>
          </div>
          <span class="chat-prose-action">Review</span>
        </button>

        @if (hasSelection()) {
          <div class="chat-selection-bar">
            <span class="chat-selection-meta eloqui-mono">Targeting selection · {{ selectionWordCount() }}w</span>
            <span class="chat-selection-preview">“{{ selectionPreview() }}”</span>
          </div>
        }

        <!-- Conversation History Overlay -->
        @if (showHistory()) {
          <div class="chat-history-overlay">
            <div class="chat-history-head">Recent Conversations</div>
            <div style="flex: 1 1 auto; overflow-y: auto;">
              @for (session of blockService.sessions(); track session.id) {
                <div class="chat-history-row">
                  <button
                    type="button"
                    (click)="selectSession(session.id)"
                    class="chat-history-btn"
                    [class.chat-history-btn--active]="session.id === blockService.activeSessionId()"
                  >
                    <div class="chat-history-title">{{ session.title }}</div>
                    <div class="chat-history-time">{{ session.timestamp | date:'MMM d, h:mm a' }}</div>
                  </button>
                  <button mat-icon-button type="button" (click)="deleteSession(session.id, $event)" title="Delete Chat" aria-label="Delete Chat">
                    <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
                  </button>
                </div>
              }
            </div>
            <div class="chat-history-footer">
              <button mat-button type="button" (click)="toggleHistory()">Close History</button>
            </div>
          </div>
        }

        <!-- VIEW 1B: MANUSCRIPT MEMORY PANEL -->
        @if (mode() === 'memory') {
          <div class="mem-panel custom-scrollbar">
            <div class="mem-top-bar">
              <div>
                <label class="mem-toggle-row">
                  <input
                    type="checkbox"
                    [checked]="memoryService.memory().enabled"
                    (change)="memoryService.toggleEnabled()"
                  />
                  <span>Auto-inject Memory into AI</span>
                </label>
                <div class="mem-meta eloqui-mono eloqui-tabular" style="margin-top:2px;">
                  @if (memoryService.isActiveForPrompt()) {
                    Active · {{ memoryService.entryCount() }} entries · ~{{ memoryService.promptCharacterCount() }} chars
                  } @else if (!memoryService.memory().enabled) {
                    Paused for this manuscript
                  } @else {
                    Empty · Add notes or extract from chapter
                  }
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:6px;">
                <button
                  mat-flat-button
                  color="primary"
                  type="button"
                  (click)="extractMemoryFromChapter()"
                  [disabled]="isExtractingMemory()"
                  style="white-space:nowrap;"
                >
                  <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
                  <span>{{ isExtractingMemory() ? 'Extracting…' : 'Extract from Chapter' }}</span>
                </button>
              </div>
            </div>

            @if (memoryStatusMessage()) {
              <div class="chat-context-hint" style="text-align:left;padding:6px 10px;">
                {{ memoryStatusMessage() }}
              </div>
            }

            <!-- Tone, Voice & Style Rules -->
            <div class="mem-card">
              <div class="mem-card-title">
                <mat-icon fontSet="material-symbols-rounded">record_voice_over</mat-icon>
                <span>Tone, Voice & Style Rules</span>
              </div>
              <div>
                <div class="mem-field-label">Narrative Voice & Tone</div>
                <textarea
                  rows="2"
                  class="mem-textarea"
                  placeholder="e.g. Close third-person, past tense, understated noir tension, wry internal monologue..."
                  [ngModel]="memoryService.memory().toneAndVoice"
                  (ngModelChange)="memoryService.updateMemory({ toneAndVoice: $event })"
                ></textarea>
              </div>
              <div>
                <div class="mem-field-label">Style Guardrails</div>
                <textarea
                  rows="2"
                  class="mem-textarea"
                  placeholder="e.g. Avoid melodrama, prefer sensory verbs, keep dialogue crisp and unhurried..."
                  [ngModel]="memoryService.memory().styleRules"
                  (ngModelChange)="memoryService.updateMemory({ styleRules: $event })"
                ></textarea>
              </div>
            </div>

            <!-- Characters -->
            <div class="mem-card">
              <div class="mem-card-head">
                <div class="mem-card-title">
                  <mat-icon fontSet="material-symbols-rounded">group</mat-icon>
                  <span>Characters ({{ memoryService.memory().characters.length }})</span>
                </div>
              </div>

              @for (ch of memoryService.memory().characters; track ch.id) {
                <div class="mem-list-item">
                  <div style="min-width:0;flex:1 1 auto;">
                    <div class="mem-list-title">
                      {{ ch.name }}
                      @if (ch.role) {
                        <span style="font-weight:400;color:var(--ds-text-muted);"> · {{ ch.role }}</span>
                      }
                    </div>
                    @if (ch.traits) {
                      <div class="mem-list-sub">{{ ch.traits }}</div>
                    }
                  </div>
                  <button type="button" class="mem-icon-del" (click)="memoryService.removeCharacter(ch.id)" title="Remove character" aria-label="Remove character">
                    <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">close</mat-icon>
                  </button>
                </div>
              }

              <div class="mem-add-grid">
                <div class="mem-add-row">
                  <input type="text" class="mem-input" placeholder="Character name" [(ngModel)]="newCharName" />
                  <input type="text" class="mem-input" placeholder="Role (optional)" [(ngModel)]="newCharRole" />
                </div>
                <div class="mem-add-row">
                  <input
                    type="text"
                    class="mem-input"
                    placeholder="Speech habits, traits, motivation..."
                    [(ngModel)]="newCharTraits"
                    (keydown.enter)="addCharacterEntry()"
                  />
                  <button mat-tonal-button type="button" (click)="addCharacterEntry()" [disabled]="!newCharName.trim()" style="white-space:nowrap;">
                    Add
                  </button>
                </div>
              </div>
            </div>

            <!-- World & Lore -->
            <div class="mem-card">
              <div class="mem-card-title">
                <mat-icon fontSet="material-symbols-rounded">public</mat-icon>
                <span>World, Locations & Lore ({{ memoryService.memory().worldAndLore.length }})</span>
              </div>

              @for (item of memoryService.memory().worldAndLore; track item.id) {
                <div class="mem-list-item">
                  <div style="min-width:0;flex:1 1 auto;">
                    <div class="mem-list-title">{{ item.term }}</div>
                    @if (item.details) {
                      <div class="mem-list-sub">{{ item.details }}</div>
                    }
                  </div>
                  <button type="button" class="mem-icon-del" (click)="memoryService.removeLore(item.id)" title="Remove lore entry" aria-label="Remove lore entry">
                    <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">close</mat-icon>
                  </button>
                </div>
              }

              <div class="mem-add-grid">
                <input type="text" class="mem-input" placeholder="Term, place, faction, or object" [(ngModel)]="newLoreTerm" />
                <div class="mem-add-row">
                  <input
                    type="text"
                    class="mem-input"
                    placeholder="Canonical fact or spelling rule..."
                    [(ngModel)]="newLoreDetails"
                    (keydown.enter)="addLoreEntry()"
                  />
                  <button mat-tonal-button type="button" (click)="addLoreEntry()" [disabled]="!newLoreTerm.trim()" style="white-space:nowrap;">
                    Add
                  </button>
                </div>
              </div>
            </div>

            <!-- Continuity Notes -->
            <div class="mem-card">
              <div class="mem-card-head">
                <div class="mem-card-title">
                  <mat-icon fontSet="material-symbols-rounded">timeline</mat-icon>
                  <span>Continuity & Plot Threads</span>
                </div>
                @if (memoryService.hasContent()) {
                  <button type="button" class="chat-custom-link" (click)="memoryService.clearAll()">Clear All</button>
                }
              </div>
              <textarea
                rows="3"
                class="mem-textarea"
                placeholder="Track time of day, injuries, promises, objects held, or details that must remain consistent across chapters..."
                [ngModel]="memoryService.memory().continuityNotes"
                (ngModelChange)="memoryService.updateMemory({ continuityNotes: $event })"
              ></textarea>
            </div>
          </div>
        } @else if (mode() === 'assist') {
          <div class="chat-studio-scroll custom-scrollbar">
            @if (studioError()) {
              <div class="chat-error-banner" role="alert">{{ studioError() }}</div>
            }
            <div class="chat-studio-card">
              <div class="chat-studio-head">
                <h4 class="chat-studio-title">
                  <mat-icon fontSet="material-symbols-rounded">spellcheck</mat-icon>
                  <span>Proofread & Grammar</span>
                </h4>
                <button mat-flat-button color="primary" type="button" (click)="runChapterProofread()" [disabled]="isStudioLoading()">
                  {{ isStudioLoading() ? 'Auditing...' : 'Audit Chapter' }}
                </button>
              </div>
              <p class="m3-body-text" style="font-size: 0.75rem;">
                Scan current chapter for spelling errors, awkward syntax, punctuation, and clarity.
              </p>

              @if (proofreadResult()) {
                <div class="chat-studio-result custom-scrollbar">{{ proofreadResult() }}</div>
                <div class="chat-studio-head">
                  <div style="display:flex;flex-direction:column;gap:2px;">
                    <span style="font-size: 0.71875rem; font-weight: 600; color: var(--ds-success-text);">Ready to apply</span>
                    @if (proofreadUsage(); as u) {
                      <span class="chat-studio-usage eloqui-mono eloqui-tabular">{{ usageTracker.formatCompactUsage(u) }}</span>
                    }
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    @if (hasSelection()) {
                      <button mat-stroked-button type="button" (click)="stageDiffWithMessage(proofreadResult(), -1)">
                        Stage Diff
                      </button>
                    }
                    <button mat-flat-button color="primary" type="button" (click)="applyCorrectedChapter()">
                      Apply to Chapter
                    </button>
                  </div>
                </div>
              }
            </div>

            <div class="chat-studio-card">
              <div class="chat-studio-head">
                <h4 class="chat-studio-title">
                  <mat-icon fontSet="material-symbols-rounded">palette</mat-icon>
                  <span>Style Polishing</span>
                </h4>
                <button mat-flat-button color="primary" type="button" (click)="runChapterStylePolish()" [disabled]="isStudioLoading()">
                  {{ isStudioLoading() ? 'Polishing...' : 'Polish Chapter' }}
                </button>
              </div>

              <div class="chat-presets-grid">
                @for (preset of studioPresets; track preset.id) {
                  <button
                    type="button"
                    (click)="selectedStudioPreset.set(preset.id)"
                    class="chat-preset-btn"
                    [class.chat-preset-btn--active]="selectedStudioPreset() === preset.id"
                  >
                    {{ preset.label }}
                  </button>
                }
              </div>

              @if (stylePolishResult()) {
                <div class="chat-studio-result custom-scrollbar">{{ stylePolishResult() }}</div>
                <div class="chat-studio-head">
                  <div style="display:flex;flex-direction:column;gap:2px;min-width:0;">
                    <span class="m3-body-text" style="font-size: 0.71875rem; font-style: italic;">{{ stylePolishExplanation() }}</span>
                    @if (stylePolishUsage(); as u) {
                      <span class="chat-studio-usage eloqui-mono eloqui-tabular">{{ usageTracker.formatCompactUsage(u) }}</span>
                    }
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    @if (hasSelection()) {
                      <button mat-stroked-button type="button" (click)="stageDiffWithMessage(stylePolishResult(), -2)">
                        Stage Diff
                      </button>
                    }
                    <button mat-flat-button color="primary" type="button" (click)="applyStyledChapter()">
                      Apply to Chapter
                    </button>
                  </div>
                </div>
              }
            </div>

            <div class="chat-studio-card">
              <h4 class="chat-studio-title">
                <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
                <span>Scene Continuation & Prompts</span>
              </h4>
              <textarea
                [(ngModel)]="studioPrompt"
                placeholder="e.g. Continue with intense confrontation between protagonist and mentor..."
                rows="2"
                class="m3-textarea-input"
                style="resize: none;"
              ></textarea>
              <button
                mat-flat-button
                color="primary"
                type="button"
                (click)="runStudioDraft()"
                [disabled]="isStudioLoading() || !studioPrompt.trim()"
              >
                {{ isStudioLoading() ? 'Drafting Scene...' : 'Draft Next Passage' }}
              </button>

              @if (studioDraftResult()) {
                <div class="chat-studio-result custom-scrollbar" style="font-family: var(--eloqui-font-serif);">
                  {{ studioDraftResult() }}
                </div>
                <div class="chat-studio-head">
                  @if (studioDraftUsage(); as u) {
                    <span class="chat-studio-usage eloqui-mono eloqui-tabular">{{ usageTracker.formatCompactUsage(u) }}</span>
                  } @else {
                    <span></span>
                  }
                  <button mat-flat-button color="primary" type="button" (click)="insertStudioDraft()">
                    Insert at End of Chapter
                  </button>
                </div>
              }
            </div>
          </div>
        } @else {
          <!-- VIEW 2: CONVERSATION STREAM -->
          <div #scrollContainer class="chat-messages-scroll custom-scrollbar">
            @if (ragService.isIndexing()) {
              <div class="chat-rag-banner">
                <span>Indexing Book for Deep Mode... {{ ragService.progress() }}%</span>
                <mat-progress-bar mode="determinate" [value]="ragService.progress()"></mat-progress-bar>
              </div>
            }

            @if (mode() !== 'search') {
              <div class="chat-context-hint">
                @if (mode() === 'book') {
                  Deep Analysis · Full Manuscript Context
                } @else if (mode() === 'dictionary') {
                  Dictionary Lookup
                } @else if (mode() === 'uncensored') {
                  Unfiltered Mode · Direct & Objective
                } @else {
                  Active Chapter Context
                }
              </div>
            }

            @if (messages().length <= 1 || showQuickActionsDrawer()) {
              <div class="chat-rewrite-panel">
                <div class="chat-quick-label" style="text-align: left;">
                  @if (mode() === 'book') { Deep Mode Actions }
                  @else if (mode() === 'dictionary') { Quick Lookups }
                  @else if (mode() === 'uncensored') { Unfiltered Actions }
                  @else { Quick Rewrite Actions }
                </div>

                @if (mode() === 'book') {
                  <div class="chat-quick-actions" style="padding: 0;">
                    <button type="button" (click)="setInput('Summarize the entire plot arc across all chapters.'); sendMessage()" class="chat-quick-card">
                      <div class="chat-quick-title">Analyze Full Plot</div>
                      <div class="chat-quick-sub">Trace the arc across the whole manuscript.</div>
                    </button>
                    <button type="button" (click)="setInput('List all characters and their development.'); sendMessage()" class="chat-quick-card">
                      <div class="chat-quick-title">Character Audit</div>
                      <div class="chat-quick-sub">Track roles, arcs, and continuity.</div>
                    </button>
                  </div>
                } @else if (mode() === 'dictionary') {
                  <button type="button" (click)="setInput('Serendipity'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Define "Serendipity"</div>
                    <div class="chat-quick-sub">Origin, usage, and nuances.</div>
                  </button>
                } @else {
                  <div class="chat-rewrite-grid">
                    @for (qa of quickRewriteActions; track qa.id) {
                      <button
                        type="button"
                        class="chat-rewrite-btn"
                        [disabled]="isLoading()"
                        (click)="runQuickRewrite(qa.action, qa.label, qa.tone)"
                      >
                        <mat-icon fontSet="material-symbols-rounded">{{ qa.icon }}</mat-icon>
                        <span>{{ qa.label }}</span>
                      </button>
                    }
                  </div>

                  <div class="chat-translate-row">
                    <select
                      class="chat-lang-select"
                      [ngModel]="targetLanguage()"
                      (ngModelChange)="targetLanguage.set($event)"
                      aria-label="Translation language"
                    >
                      @for (lang of languages; track lang) {
                        <option [value]="lang">{{ lang }}</option>
                      }
                    </select>
                    <button
                      type="button"
                      class="chat-rewrite-btn"
                      [disabled]="isLoading()"
                      (click)="runQuickRewrite('translate', 'Translate to ' + targetLanguage())"
                    >
                      <mat-icon fontSet="material-symbols-rounded">translate</mat-icon>
                      <span>Translate</span>
                    </button>
                  </div>

                  @if (shortcutsService.customPrompts().length > 0) {
                    <div class="chat-custom-head">
                      <span class="chat-quick-label" style="margin: 0;">Custom Prompts</span>
                      <button type="button" class="chat-custom-link" (click)="openCustomPrompts.emit()">Manage</button>
                    </div>
                    <div class="chat-rewrite-grid">
                      @for (prompt of shortcutsService.customPrompts().slice(0, 6); track prompt.id) {
                        <button
                          type="button"
                          class="chat-rewrite-btn"
                          [disabled]="isLoading()"
                          (click)="runCustomPrompt(prompt)"
                          [title]="prompt.instruction"
                        >
                          <mat-icon fontSet="material-symbols-rounded">auto_fix_high</mat-icon>
                          <span>{{ prompt.title }}</span>
                        </button>
                      }
                    </div>
                  }
                }
              </div>
            }

            @for (msg of messages(); track $index) {
              @if (msg.role === 'user' || msg.text.length > 0) {
                @if (msg.role === 'user') {
                  <div class="chat-msg-user-wrap">
                    <div class="chat-msg-user-bubble markdown-body" [innerHTML]="renderMarkdown(msg.text)"></div>
                  </div>
                } @else {
                  <div class="chat-msg-model-wrap">
                    <div class="chat-msg-model-role">Eloqui</div>
                    <div class="markdown-body" [innerHTML]="renderMarkdown(msg.text)"></div>
                    <div class="chat-msg-actions">
                      @if (hasSelection() && $index > 0) {
                        <button
                          type="button"
                          (click)="replaceWithMessage(msg.text, $index)"
                          class="chat-msg-action-btn chat-msg-action-btn--primary"
                        >
                          {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'replace' ? '✓ Replaced' : 'Replace selection' }}
                        </button>
                        <button
                          type="button"
                          (click)="stageDiffWithMessage(msg.text, $index)"
                          class="chat-msg-action-btn"
                          title="Stage as inline track-changes diff in editor"
                        >
                          {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'stage' ? '✓ Staged' : 'Stage Diff' }}
                        </button>
                      }
                      <button type="button" (click)="insertText(msg.text, $index)" class="chat-msg-action-btn">
                        {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'insert' ? '✓ Inserted' : 'Insert' }}
                      </button>
                      @if ($index === messages().length - 1 && $index > 0 && lastRewriteAction() && !isLoading()) {
                        <button type="button" (click)="retryLastAction()" class="chat-msg-action-btn">
                          Retry
                        </button>
                      }
                      <button type="button" (click)="copyText(msg.text, $index)" class="chat-msg-action-btn">
                        {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'copy' ? '✓ Copied' : 'Copy' }}
                      </button>
                    </div>
                    @if (msg.usage; as u) {
                      <div class="chat-msg-usage eloqui-mono eloqui-tabular" [title]="formatUsageTooltip(u)">
                        <span>{{ u.modelName || u.modelId }}</span>
                        <span>·</span>
                        <span>{{ usageTracker.formatCompactUsage(u) }}</span>
                      </div>
                    }
                  </div>
                }
              }
            }

            @if (isLoading() && messages()[messages().length - 1]?.role === 'user') {
              <div class="chat-thinking">
                <mat-spinner [diameter]="16" strokeWidth="2.5"></mat-spinner>
                <span>Rewriting...</span>
              </div>
            }
          </div>

          <!-- Chat Input Bar -->
          <div class="chat-composer">
            <div class="chat-composer-tools">
              <button
                type="button"
                class="chat-composer-toggle"
                [class.chat-composer-toggle--active]="showQuickActionsDrawer()"
                (click)="showQuickActionsDrawer.update(v => !v)"
              >
                <mat-icon fontSet="material-symbols-rounded">bolt</mat-icon>
                <span>Quick actions</span>
              </button>
              <span class="chat-composer-scope eloqui-mono eloqui-tabular">
                <span>{{ hasSelection() ? selectionWordCount() + 'w selected' : 'Active chapter' }}</span>
                @if (usageTracker.totalCalls() > 0) {
                  <span class="chat-composer-spend" [title]="sessionSpendTooltip()">
                    · {{ formatTokens(usageTracker.totalTokens()) }} tok · {{ formatSpend(usageTracker.totalCostUsd()) }}
                  </span>
                }
              </span>
            </div>
            <div class="chat-composer-box">
              <textarea
                #inputBox
                [value]="input()"
                (input)="input.set(inputBox.value)"
                (keydown.enter)="onEnter($event)"
                rows="2"
                [placeholder]="getPlaceholder()"
                class="chat-composer-input"
              ></textarea>
              <button
                mat-icon-button
                color="primary"
                type="button"
                (click)="sendMessage()"
                [disabled]="!input().trim() || isLoading()"
                class="chat-send-btn"
                title="Send"
                aria-label="Send message"
              >
                <mat-icon fontSet="material-symbols-rounded">send</mat-icon>
              </button>
            </div>
          </div>
        }
      }
    </div>
  `
})
export class ChatComponent implements AfterViewChecked {
  private aiService = inject(AiService);
  blockService = inject(BlockService);
  ragService = inject(RagService);
  modelService = inject(ModelService);
  usageTracker = inject(UsageTrackerService);
  proseAnalyzer = inject(ProseAnalyzerService);
  shortcutsService = inject(ShortcutsService);
  memoryService = inject(ManuscriptMemoryService);
  private vaultContext = inject(VaultContextService);

  @Input() set selectedText(val: string) {
    this.editorSelection.set((val || '').trim());
  }

  onChatModelChange(newModelId: string) {
    this.modelService.applyModelSelection('chatModelId', newModelId);
  }

  @Output() closeChat = new EventEmitter<void>();
  @Output() openProseReview = new EventEmitter<void>();
  @Output() replaceSelection = new EventEmitter<string>();
  @Output() stageSelectionDiff = new EventEmitter<string>();
  @Output() openCustomPrompts = new EventEmitter<void>();

  @ViewChild('scrollContainer') scrollContainer!: ElementRef;
  @ViewChild('inputBox') inputBox!: ElementRef<HTMLTextAreaElement>;

  editorSelection = signal('');
  readonly hasSelection = computed(() => this.editorSelection().length > 0);
  readonly selectionWordCount = computed(() => {
    const t = this.editorSelection();
    return t ? t.split(/\s+/).length : 0;
  });
  readonly selectionPreview = computed(() => {
    const t = this.editorSelection().replace(/\s+/g, ' ');
    return t.length > 72 ? t.slice(0, 72) + '…' : t;
  });

  readonly activeIssueCount = computed(() => {
    const raw = this.blockService.activeChapterContent();
    if (!raw) return 0;
    const plain = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return 0;
    return this.proseAnalyzer.analyze(plain).issues.length;
  });

  showQuickActionsDrawer = signal(false);
  targetLanguage = signal('Spanish');
  readonly languages = ['Spanish', 'French', 'German', 'Japanese', 'Portuguese', 'Italian', 'Arabic'];
  readonly quickRewriteActions: Array<{ id: string; action: string; label: string; icon: string; tone?: string }> = [
    { id: 'grammar', action: 'grammar', label: 'Fix grammar', icon: 'spellcheck' },
    { id: 'humanize', action: 'humanize', label: 'Humanize', icon: 'person' },
    { id: 'shorter', action: 'shorter', label: 'Make shorter', icon: 'compress' },
    { id: 'simplify', action: 'simplify', label: 'Make simpler', icon: 'short_text' },
    { id: 'friendly', action: 'tone', label: 'Make friendly', icon: 'mood', tone: 'friendly' },
    { id: 'summarize', action: 'summarize', label: 'Summarize', icon: 'summarize' }
  ];

  lastRewriteAction = signal<{ label: string; action: string; tone?: string; customInstruction?: string } | null>(null);

  messages = computed(() => {
    return this.blockService.activeSession()?.messages || [];
  });

  input = signal('');
  isLoading = signal(false);
  mode = signal<'chapter' | 'book' | 'assist' | 'memory' | 'dictionary' | 'search' | 'uncensored'>('chapter');
  showHistory = signal(false);

  actionFeedback = signal<{ index: number; type: 'copy' | 'insert' | 'replace' | 'stage' } | null>(null);

  // Manuscript Memory form state
  newCharName = '';
  newCharRole = '';
  newCharTraits = '';
  newLoreTerm = '';
  newLoreDetails = '';
  isExtractingMemory = signal(false);
  memoryStatusMessage = signal('');

  isStudioLoading = signal(false);
  studioError = signal<string>('');
  selectedStudioPreset = signal<'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue'>('vivid');
  studioPrompt = '';
  proofreadResult = signal<string>('');
  proofreadUsage = signal<ModelUsageSnapshot | null>(null);
  stylePolishResult = signal<string>('');
  stylePolishExplanation = signal<string>('');
  stylePolishUsage = signal<ModelUsageSnapshot | null>(null);
  studioDraftResult = signal<string>('');
  studioDraftUsage = signal<ModelUsageSnapshot | null>(null);

  private lastDocId: string | null = null;
  private lastEpoch = 0;

  studioPresets = [
    { id: 'vivid' as const, label: 'Vivid' },
    { id: 'concise' as const, label: 'Concise' },
    { id: 'dramatic' as const, label: 'Dramatic' },
    { id: 'poetic' as const, label: 'Poetic' },
    { id: 'academic' as const, label: 'Academic' },
    { id: 'dialogue' as const, label: 'Dialogue' }
  ];

  constructor() {
    effect(() => {
      this.blockService.activeSessionId();
      this.showHistory.set(false);
    });

    effect(() => {
      const docId = this.blockService.currentDocId();
      const epoch = this.vaultContext.sessionEpoch();
      if (docId !== this.lastDocId || epoch !== this.lastEpoch) {
        this.lastDocId = docId;
        this.lastEpoch = epoch;
        this.showHistory.set(false);
        this.input.set('');
        this.isLoading.set(false);
        this.isStudioLoading.set(false);
        this.studioError.set('');
        this.proofreadResult.set('');
        this.proofreadUsage.set(null);
        this.stylePolishResult.set('');
        this.stylePolishExplanation.set('');
        this.stylePolishUsage.set(null);
        this.studioDraftResult.set('');
        this.studioDraftUsage.set(null);
        this.studioPrompt = '';
        this.actionFeedback.set(null);
      }
    });
  }

  formatTokens(n: number): string {
    return formatTokenCount(n);
  }

  formatSpend(costUsd: number): string {
    return formatCostUsd(costUsd, costUsd === 0);
  }

  formatUsageTooltip(u: ModelUsageSnapshot): string {
    const parts = [
      u.modelName || u.modelId,
      `${u.promptTokens} in / ${u.completionTokens} out`,
      u.reasoningTokens > 0 ? `${u.reasoningTokens} thinking` : '',
      u.isEstimatedTokens ? 'token count estimated' : 'exact usage'
    ].filter(Boolean);
    return parts.join(' · ');
  }

  sessionSpendTooltip(): string {
    return `${this.usageTracker.totalCalls()} calls · ${this.usageTracker.totalPromptTokens()} in / ${this.usageTracker.totalCompletionTokens()} out`;
  }

  isBookTooLarge() {
    return this.blockService.chapters().length > 50;
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  scrollToBottom() {
    if (this.scrollContainer && this.isLoading()) {
      const el = this.scrollContainer.nativeElement;
      el.scrollTop = el.scrollHeight;
    }
  }

  toggleHistory() {
    this.showHistory.update(v => !v);
  }

  newChat() {
    this.blockService.createChatSession();
    this.showHistory.set(false);
    setTimeout(() => {
      if (this.inputBox) this.inputBox.nativeElement.focus();
    });
  }

  selectSession(id: string) {
    this.blockService.selectChatSession(id);
    this.toggleHistory();
  }

  deleteSession(id: string, e: Event) {
    e.stopPropagation();
    this.blockService.deleteChatSession(id);
  }

  setMode(m: 'chapter' | 'book' | 'assist' | 'memory' | 'dictionary' | 'search' | 'uncensored') {
    this.mode.set(m);
  }

  addCharacterEntry() {
    if (!this.newCharName.trim()) return;
    this.memoryService.upsertCharacter({
      name: this.newCharName,
      role: this.newCharRole,
      traits: this.newCharTraits
    });
    this.newCharName = '';
    this.newCharRole = '';
    this.newCharTraits = '';
  }

  addLoreEntry() {
    if (!this.newLoreTerm.trim()) return;
    this.memoryService.upsertLore({
      term: this.newLoreTerm,
      details: this.newLoreDetails
    });
    this.newLoreTerm = '';
    this.newLoreDetails = '';
  }

  async extractMemoryFromChapter() {
    if (this.isExtractingMemory()) return;
    this.isExtractingMemory.set(true);
    this.memoryStatusMessage.set('');
    try {
      const extracted = await this.aiService.extractManuscriptMemoryFromChapter(
        this.blockService.activeChapterContent(),
        this.blockService.currentDoc()?.title
      );
      const { addedCharacters, addedLore } = this.memoryService.mergeExtracted(extracted);
      this.memoryStatusMessage.set(
        `Extracted +${addedCharacters} character(s) and +${addedLore} lore entry(ies) from "${this.blockService.activeChapterTitle()}".`
      );
    } catch (err: any) {
      this.memoryStatusMessage.set(err?.message || 'Unable to extract memory from active chapter.');
    } finally {
      this.isExtractingMemory.set(false);
    }
  }

  setInput(text: string) {
    this.input.set(text);
    if (this.inputBox) this.inputBox.nativeElement.focus();
  }

  getPlaceholder() {
    switch (this.mode()) {
      case 'chapter': return 'Ask about this chapter...';
      case 'book': return 'Ask about the entire book...';
      case 'dictionary': return 'Type a word to define...';
      case 'search': return 'Search the web...';
      case 'uncensored': return 'Direct, unfiltered prompt or question...';
      default: return 'Type your prompt...';
    }
  }

  onEnter(e: KeyboardEvent) {
    if (!e.shiftKey) {
      e.preventDefault();
      this.sendMessage();
    }
  }

  private textToSafeHtmlParagraphs(text: string): string {
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    return `<p>${escaped.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
  }

  async runChapterProofread() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const plain = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
    if (!plain) {
      this.studioError.set('Write some prose in the active chapter before auditing.');
      return;
    }
    this.studioError.set('');
    this.isStudioLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'grammar',
        text: plain,
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (startEpoch !== this.vaultContext.sessionEpoch() || startDocId !== this.blockService.currentDocId()) {
        return;
      }
      if (!res.ok) {
        this.studioError.set(res.error || 'Proofread request failed.');
        return;
      }
      this.proofreadResult.set(res.correctedText || '');
      this.proofreadUsage.set(res.usage || null);
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyCorrectedChapter() {
    const corrected = this.proofreadResult();
    if (corrected) {
      this.blockService.updateActiveChapterContent(this.textToSafeHtmlParagraphs(corrected));
      this.proofreadResult.set('');
      this.proofreadUsage.set(null);
    }
  }

  async runChapterStylePolish() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const plain = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
    if (!plain) {
      this.studioError.set('Write some prose in the active chapter before polishing.');
      return;
    }
    this.studioError.set('');
    this.isStudioLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'style',
        text: plain,
        stylePreset: this.selectedStudioPreset(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (startEpoch !== this.vaultContext.sessionEpoch() || startDocId !== this.blockService.currentDocId()) {
        return;
      }
      if (!res.ok) {
        this.studioError.set(res.error || 'Style polishing request failed.');
        return;
      }
      this.stylePolishResult.set(res.styledText || '');
      this.stylePolishExplanation.set(res.explanation || '');
      this.stylePolishUsage.set(res.usage || null);
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyStyledChapter() {
    const styled = this.stylePolishResult();
    if (styled) {
      this.blockService.updateActiveChapterContent(this.textToSafeHtmlParagraphs(styled));
      this.stylePolishResult.set('');
      this.stylePolishUsage.set(null);
    }
  }

  async runStudioDraft() {
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    this.studioError.set('');
    this.isStudioLoading.set(true);
    try {
      const current = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(-800);
      const res = await this.aiService.contentAssist({
        action: 'generate',
        prompt: this.studioPrompt,
        contextBefore: current,
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      if (startEpoch !== this.vaultContext.sessionEpoch() || startDocId !== this.blockService.currentDocId()) {
        return;
      }
      if (!res.ok) {
        this.studioError.set(res.error || 'Scene drafting failed.');
        return;
      }
      this.studioDraftResult.set(res.generatedText || '');
      this.studioDraftUsage.set(res.usage || null);
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  insertStudioDraft() {
    const draft = this.studioDraftResult();
    if (draft) {
      const existing = this.blockService.activeChapterContent();
      this.blockService.updateActiveChapterContent(existing + this.textToSafeHtmlParagraphs(draft));
      this.studioDraftResult.set('');
      this.studioPrompt = '';
    }
  }

  async sendMessage() {
    const userMsg = this.input().trim();
    if (!userMsg || this.isLoading()) return;

    const ensuredSessionId = this.blockService.activeSessionId() || this.blockService.ensureActiveSession();
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startSessionId = ensuredSessionId;
    const isStale = () =>
      startEpoch !== this.vaultContext.sessionEpoch() ||
      startDocId !== this.blockService.currentDocId() ||
      startSessionId !== this.blockService.activeSessionId();

    const currentMessages = [...this.messages()];
    const withUser = [...currentMessages, { role: 'user' as const, text: userMsg }];
    this.blockService.updateActiveSessionMessages(withUser);

    this.input.set('');
    this.isLoading.set(true);

    setTimeout(() => {
      if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
    });

    const callStartedAt = Date.now();
    try {
      let docContext = '';

      if (this.mode() === 'dictionary') {
        const response = await this.aiService.generateText(userMsg, '', 'dictionary');
        if (isStale()) return;
        const latestUsage = this.aiService.lastGenerateUsage();
        const usage = latestUsage && latestUsage.timestamp >= callStartedAt ? latestUsage : undefined;
        this.blockService.updateActiveSessionMessages([...withUser, { role: 'model', text: response, usage }]);
      } else if (this.mode() === 'search') {
        const response = await this.aiService.generateText(userMsg, '', 'search');
        if (isStale()) return;
        const latestUsage = this.aiService.lastGenerateUsage();
        const usage = latestUsage && latestUsage.timestamp >= callStartedAt ? latestUsage : undefined;
        this.blockService.updateActiveSessionMessages([...withUser, { role: 'model', text: response, usage }]);
      } else {
        if (this.mode() === 'book') {
          if (this.isBookTooLarge() || this.ragService.isReady()) {
            const retrieved = await this.ragService.retrieve(userMsg);
            docContext = retrieved || 'No relevant context found in book.';
          } else {
            const raw = this.blockService.entireBookContent();
            docContext = raw.replace(/<[^>]*>/g, '\n').replace(/\n\s*\n/g, '\n');
          }
        } else {
          const raw = this.blockService.activeChapterContent();
          docContext = raw.replace(/<[^>]*>/g, '\n').replace(/\n\s*\n/g, '\n');
        }

        if (isStale()) return;

        const history = currentMessages.map(m => ({
          role: m.role,
          parts: [{ text: m.text }]
        }));

        this.blockService.updateActiveSessionMessages([...withUser, { role: 'model', text: '' }]);

        let aiMode: 'doc' | 'think' | 'uncensored' | 'unfiltered' = 'doc';
        if (this.mode() === 'book') aiMode = 'think';
        if (this.mode() === 'uncensored' || this.blockService.isUnfiltered()) aiMode = 'unfiltered';

        const stream = this.aiService.chatStream(
          history,
          userMsg,
          docContext,
          aiMode,
          this.blockService.isUnfiltered()
        );

        let accumulated = '';
        let lastUpdateTime = 0;
        for await (const chunk of stream) {
          if (isStale()) break;
          accumulated += chunk;
          const now = Date.now();
          if (now - lastUpdateTime > 50) {
            lastUpdateTime = now;
            this.blockService.updateActiveSessionMessages([
              ...withUser,
              { role: 'model', text: accumulated }
            ]);
          }
        }
        if (!isStale()) {
          const chatReceipt = this.usageTracker.taskReceipts()['chat'];
          const usage = chatReceipt && chatReceipt.timestamp >= callStartedAt ? chatReceipt : undefined;
          this.blockService.updateActiveSessionMessages([
            ...withUser,
            { role: 'model', text: accumulated || 'No response received from the selected model.', usage }
          ]);
        }
      }
    } catch (err: any) {
      if (!isStale()) {
        const msg = err?.message || 'Unable to connect to the AI assistant.';
        this.blockService.updateActiveSessionMessages([
          ...withUser,
          { role: 'model', text: `**Assistant Error:** ${msg}` }
        ]);
      }
    } finally {
      this.isLoading.set(false);
      setTimeout(() => {
        if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
        if (this.inputBox) this.inputBox.nativeElement.focus();
      }, 100);
    }
  }

  async runQuickRewrite(action: string, label: string, tone?: string, customInstruction?: string) {
    if (this.isLoading()) return;
    const sourceText = this.editorSelection()
      || this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
    if (!sourceText) {
      const current = [...this.messages()];
      this.blockService.updateActiveSessionMessages([
        ...current,
        { role: 'model', text: 'Write or select a passage in the active chapter first, then try a quick action.' }
      ]);
      return;
    }

    this.showQuickActionsDrawer.set(false);
    this.lastRewriteAction.set({ label, action, tone, customInstruction });
    const startEpoch = this.vaultContext.sessionEpoch();
    const startDocId = this.blockService.currentDocId();
    const startSessionId = this.blockService.activeSessionId() || this.blockService.ensureActiveSession();
    const isStale = () =>
      startEpoch !== this.vaultContext.sessionEpoch() ||
      startDocId !== this.blockService.currentDocId() ||
      startSessionId !== this.blockService.activeSessionId();

    const scopeLabel = this.hasSelection() ? 'selection' : 'chapter excerpt';
    const currentMessages = [...this.messages()];
    const withUser = [...currentMessages, { role: 'user' as const, text: `${label} (${scopeLabel})` }];
    this.blockService.updateActiveSessionMessages(withUser);
    this.isLoading.set(true);

    setTimeout(() => {
      if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
    });

    try {
      const res = await this.aiService.generateRewriteVariants({
        action,
        text: sourceText,
        tone,
        targetLanguage: action === 'translate' ? this.targetLanguage() : undefined,
        customInstruction,
        count: 1,
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUnfiltered()
      });
      if (isStale()) return;
      if (!res.ok || res.variants.length === 0) {
        this.blockService.updateActiveSessionMessages([
          ...withUser,
          { role: 'model', text: `**Rewrite Error:** ${res.error || 'Could not generate a rewrite.'}` }
        ]);
        return;
      }
      this.blockService.updateActiveSessionMessages([
        ...withUser,
        { role: 'model', text: res.variants[0], usage: res.usage }
      ]);
    } catch (err: any) {
      if (!isStale()) {
        this.blockService.updateActiveSessionMessages([
          ...withUser,
          { role: 'model', text: `**Rewrite Error:** ${err?.message || 'Unable to reach the selected model.'}` }
        ]);
      }
    } finally {
      this.isLoading.set(false);
      setTimeout(() => {
        if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
      }, 60);
    }
  }

  runCustomPrompt(prompt: CustomPrompt) {
    void this.runQuickRewrite('custom', prompt.title, undefined, prompt.instruction);
  }

  retryLastAction() {
    const last = this.lastRewriteAction();
    if (!last || this.isLoading()) return;
    void this.runQuickRewrite(last.action, last.label, last.tone, last.customInstruction);
  }

  replaceWithMessage(text: string, index: number) {
    this.replaceSelection.emit(text);
    this.actionFeedback.set({ index, type: 'replace' });
    setTimeout(() => this.actionFeedback.set(null), 2000);
  }

  stageDiffWithMessage(text: string, index: number) {
    this.stageSelectionDiff.emit(text);
    this.actionFeedback.set({ index, type: 'stage' });
    setTimeout(() => this.actionFeedback.set(null), 2000);
  }

  insertText(text: string, index: number) {
    const content = this.blockService.activeChapterContent();
    this.blockService.updateActiveChapterContent(content + this.textToSafeHtmlParagraphs(text));
    this.actionFeedback.set({ index, type: 'insert' });
    setTimeout(() => this.actionFeedback.set(null), 2000);
  }

  async copyText(text: string, index: number) {
    const ok = await copyTextSafely(text);
    if (ok) {
      this.actionFeedback.set({ index, type: 'copy' });
      setTimeout(() => this.actionFeedback.set(null), 2000);
    }
  }

  renderMarkdown(text: string): string {
    try {
      return marked.parse(text, { async: false }) as string;
    } catch {
      return text;
    }
  }
}