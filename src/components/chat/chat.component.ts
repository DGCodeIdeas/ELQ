import { Component, ChangeDetectionStrategy, inject, signal, computed, effect, ViewChild, ElementRef, AfterViewChecked, Output, EventEmitter } from '@angular/core';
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

        <!-- VIEW 1: CONTENT STUDIO PANEL -->
        @if (mode() === 'assist') {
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
                  <span style="font-size: 0.71875rem; font-weight: 600; color: var(--ds-success-text);">Ready to apply</span>
                  <button mat-flat-button color="primary" type="button" (click)="applyCorrectedChapter()">
                    Apply to Chapter
                  </button>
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
                  <span class="m3-body-text" style="font-size: 0.71875rem; font-style: italic;">{{ stylePolishExplanation() }}</span>
                  <button mat-flat-button color="primary" type="button" (click)="applyStyledChapter()">
                    Apply to Chapter
                  </button>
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
                <div style="display: flex; justify-content: flex-end;">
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

            @if (messages().length <= 1) {
              <div class="chat-quick-actions">
                <div class="chat-quick-label">
                  @if (mode() === 'book') { Deep Mode Actions }
                  @else if (mode() === 'dictionary') { Quick Lookups }
                  @else if (mode() === 'uncensored') { Unfiltered Actions }
                  @else { Quick Actions }
                </div>

                @if (mode() === 'book') {
                  <button type="button" (click)="setInput('Summarize the entire plot arc across all chapters.'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Analyze Full Plot</div>
                    <div class="chat-quick-sub">Trace the arc across the whole manuscript.</div>
                  </button>
                  <button type="button" (click)="setInput('List all characters and their development.'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Character Audit</div>
                    <div class="chat-quick-sub">Track roles, arcs, and continuity.</div>
                  </button>
                } @else if (mode() === 'dictionary') {
                  <button type="button" (click)="setInput('Serendipity'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Define "Serendipity"</div>
                    <div class="chat-quick-sub">Origin, usage, and nuances.</div>
                  </button>
                } @else if (mode() === 'uncensored') {
                  <button type="button" (click)="setInput('Draft an objective, tension-filled confrontation scene between characters.'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Unfiltered Scene Draft</div>
                    <div class="chat-quick-sub">Direct narrative execution without commentary.</div>
                  </button>
                } @else {
                  <button type="button" (click)="setInput('Summarize this chapter.'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Summarize Chapter</div>
                    <div class="chat-quick-sub">Get a concise chapter overview.</div>
                  </button>
                  <button type="button" (click)="setInput('Check for tone inconsistencies in this chapter.'); sendMessage()" class="chat-quick-card">
                    <div class="chat-quick-title">Critique Tone</div>
                    <div class="chat-quick-sub">Inspect voice, pacing, and flow.</div>
                  </button>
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
                      <button type="button" (click)="insertText(msg.text, $index)" class="chat-msg-action-btn">
                        {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'insert' ? '✓ Inserted' : 'Insert' }}
                      </button>
                      <button type="button" (click)="copyText(msg.text, $index)" class="chat-msg-action-btn">
                        {{ actionFeedback()?.index === $index && actionFeedback()?.type === 'copy' ? '✓ Copied' : 'Copy' }}
                      </button>
                    </div>
                  </div>
                }
              }
            }

            @if (isLoading() && messages()[messages().length - 1]?.role === 'user') {
              <div class="chat-thinking">
                <mat-spinner [diameter]="16" strokeWidth="2.5"></mat-spinner>
                <span>Thinking...</span>
              </div>
            }
          </div>

          <!-- Chat Input Bar -->
          <div class="chat-composer">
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
  private vaultContext = inject(VaultContextService);

  onChatModelChange(newModelId: string) {
    this.modelService.setTaskRole('chatModelId', newModelId);
  }

  @Output() closeChat = new EventEmitter<void>();

  @ViewChild('scrollContainer') scrollContainer!: ElementRef;
  @ViewChild('inputBox') inputBox!: ElementRef<HTMLTextAreaElement>;

  messages = computed(() => {
    return this.blockService.activeSession()?.messages || [];
  });

  input = signal('');
  isLoading = signal(false);
  mode = signal<'chapter' | 'book' | 'assist' | 'dictionary' | 'search' | 'uncensored'>('chapter');
  showHistory = signal(false);

  actionFeedback = signal<{ index: number; type: 'copy' | 'insert' } | null>(null);

  isStudioLoading = signal(false);
  studioError = signal<string>('');
  selectedStudioPreset = signal<'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue'>('vivid');
  studioPrompt = '';
  proofreadResult = signal<string>('');
  stylePolishResult = signal<string>('');
  stylePolishExplanation = signal<string>('');
  studioDraftResult = signal<string>('');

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
        this.stylePolishResult.set('');
        this.stylePolishExplanation.set('');
        this.studioDraftResult.set('');
        this.studioPrompt = '';
        this.actionFeedback.set(null);
      }
    });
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

  setMode(m: 'chapter' | 'book' | 'assist' | 'dictionary' | 'search' | 'uncensored') {
    this.mode.set(m);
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
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyCorrectedChapter() {
    const corrected = this.proofreadResult();
    if (corrected) {
      this.blockService.updateActiveChapterContent(this.textToSafeHtmlParagraphs(corrected));
      this.proofreadResult.set('');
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
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyStyledChapter() {
    const styled = this.stylePolishResult();
    if (styled) {
      this.blockService.updateActiveChapterContent(this.textToSafeHtmlParagraphs(styled));
      this.stylePolishResult.set('');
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

    try {
      let docContext = '';

      if (this.mode() === 'dictionary') {
        const response = await this.aiService.generateText(userMsg, '', 'dictionary');
        if (isStale()) return;
        this.blockService.updateActiveSessionMessages([...withUser, { role: 'model', text: response }]);
      } else if (this.mode() === 'search') {
        const response = await this.aiService.generateText(userMsg, '', 'search');
        if (isStale()) return;
        this.blockService.updateActiveSessionMessages([...withUser, { role: 'model', text: response }]);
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
          this.blockService.updateActiveSessionMessages([
            ...withUser,
            { role: 'model', text: accumulated || 'No response received from the selected model.' }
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

  insertText(text: string, index: number) {
    const content = this.blockService.activeChapterContent();
    this.blockService.updateActiveChapterContent(content + this.textToSafeHtmlParagraphs(text));
    this.actionFeedback.set({ index, type: 'insert' });
    setTimeout(() => this.actionFeedback.set(null), 2000);
  }

  copyText(text: string, index: number) {
    navigator.clipboard.writeText(text).then(() => {
      this.actionFeedback.set({ index, type: 'copy' });
      setTimeout(() => this.actionFeedback.set(null), 2000);
    });
  }

  renderMarkdown(text: string): string {
    try {
      return marked.parse(text, { async: false }) as string;
    } catch {
      return text;
    }
  }
}