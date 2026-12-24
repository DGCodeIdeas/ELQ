import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { CustomPrompt, ShortcutsService, TypingShortcut } from '../../services/shortcuts.service';
import { ModalFooterComponent, ModalHeaderComponent, ModalShellComponent, SegmentedTabsComponent, UiSegmentedTab } from '../ui';

export type ShortcutsModalTab = 'shortcuts' | 'prompts';

@Component({
  selector: 'app-shortcuts-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    SegmentedTabsComponent
  ],
  styles: [`
    .sc-stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .sc-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .sc-search-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 220px;
      min-width: 0;
      padding: 0 12px;
      height: 38px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-muted);
    }
    .sc-search-input {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-size: 0.8125rem;
      outline: none;
    }
    .sc-cat-select {
      height: 38px;
      padding: 0 10px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      font-size: 0.78125rem;
      font-weight: 500;
      cursor: pointer;
    }
    .sc-sync-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
    }
    .sc-sync-dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 999px;
      margin-right: 6px;
      background-color: var(--ds-text-muted);
    }
    .sc-sync-dot--ok { background-color: var(--ds-success-text); }
    .sc-sync-dot--warn { background-color: var(--ds-warning-text); }
    .sc-sync-dot--err { background-color: var(--ds-danger-text); }

    .sc-form-card {
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sc-form-grid {
      display: grid;
      grid-template-columns: minmax(140px, 1fr) minmax(140px, 1fr);
      gap: 12px;
    }
    .sc-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .sc-label {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-text-secondary);
    }
    .sc-input,
    .sc-textarea {
      width: 100%;
      box-sizing: border-box;
      border: none;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      padding: 9px 11px;
      font-size: 0.84375rem;
      line-height: 1.5;
      outline: none;
    }
    .sc-input:focus,
    .sc-textarea:focus {
      box-shadow: 0 0 0 2px var(--ds-accent-soft);
    }
    .sc-textarea {
      min-height: 92px;
      resize: vertical;
      font-family: var(--eloqui-font-ui);
    }
    .sc-vars-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
    }
    .sc-var-btn {
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-accent-text);
      border-radius: var(--ds-radius-sm);
      padding: 3px 8px;
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      cursor: pointer;
    }
    .sc-var-btn:hover {
      background-color: var(--ds-accent-soft);
    }
    .sc-form-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }
    .sc-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .sc-row {
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-elevated);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      transition: opacity 150ms ease, background-color 140ms ease;
    }
    .sc-row--disabled {
      opacity: 0.6;
    }
    .sc-row-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sc-row-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 8px;
    }
    .sc-trigger {
      font-family: var(--eloqui-font-mono);
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-accent-text);
    }
    .sc-prompt-title {
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--ds-text-primary);
    }
    .sc-meta {
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .sc-preview {
      font-size: 0.78125rem;
      line-height: 1.48;
      color: var(--ds-text-secondary);
      white-space: pre-wrap;
      word-break: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .sc-row-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .sc-empty {
      padding: 28px 16px;
      text-align: center;
      color: var(--ds-text-muted);
      font-size: 0.8125rem;
      background-color: var(--ds-bg-subtle);
      border-radius: var(--ds-radius-lg);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .sc-confirm-inline {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.75rem;
      color: var(--ds-danger-text);
      font-weight: 600;
    }
    .sc-hidden-file {
      display: none;
    }
    .sc-footer-tools {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    @media (max-width: 640px) {
      .sc-form-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .sc-search-wrap,
      .sc-cat-select,
      .sc-input,
      .sc-textarea {
        font-size: 16px;
      }
      .sc-search-wrap,
      .sc-cat-select {
        min-height: 44px;
      }
      .sc-var-btn {
        min-height: 36px;
        padding: 6px 10px;
      }
      .sc-row {
        flex-direction: column;
      }
      .sc-row-actions {
        width: 100%;
        justify-content: flex-end;
      }
      .sc-row-actions button[mat-icon-button] {
        width: 44px;
        height: 44px;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="2xl" bodyPadding="md" ariaLabel="Typing Shortcuts and Custom AI Prompts" (close)="close.emit()">
      <app-ui-modal-header
        title="Shortcuts & AI Prompts"
        eyebrow="Unlimited Writing Library"
        subtitle="Expand snippets while typing and save reusable actions for the inline rewrite popover"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">keyboard_command_key</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="sc-stack">
        <app-ui-segmented-tabs
          [tabs]="tabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          ariaLabel="Library section"
          (activeIdChange)="switchTab($event)"
        ></app-ui-segmented-tabs>

        <div class="sc-sync-line">
          <span>
            <span
              class="sc-sync-dot"
              [class.sc-sync-dot--ok]="shortcutsService.canSyncCloud() && shortcutsService.syncState() === 'synced'"
              [class.sc-sync-dot--warn]="shortcutsService.syncState() === 'syncing'"
              [class.sc-sync-dot--err]="shortcutsService.syncState() === 'error'"
            ></span>
            {{ shortcutsService.syncStatusLabel() }}
          </span>
          <span class="sc-meta">
            {{ activeTab() === 'shortcuts' ? shortcutsService.shortcuts().length + ' shortcuts' : shortcutsService.customPrompts().length + ' prompts' }}
            · No cap
          </span>
        </div>

        @if (statusMessage()) {
          <div class="m3-callout" [class.m3-callout--danger]="statusIsError()">
            <mat-icon fontSet="material-symbols-rounded">{{ statusIsError() ? 'error' : 'check_circle' }}</mat-icon>
            <span>{{ statusMessage() }}</span>
          </div>
        }

        <div class="sc-toolbar">
          <div class="sc-search-wrap">
            <mat-icon fontSet="material-symbols-rounded" style="font-size: 18px; width: 18px; height: 18px;">search</mat-icon>
            <input
              type="search"
              class="sc-search-input"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              [placeholder]="activeTab() === 'shortcuts' ? 'Search triggers or expansions…' : 'Search custom prompts…'"
              aria-label="Search library"
            />
          </div>

          <select
            class="sc-cat-select"
            [ngModel]="selectedCategory()"
            (ngModelChange)="selectedCategory.set($event)"
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            @for (cat of activeCategories(); track cat) {
              <option [value]="cat">{{ cat }}</option>
            }
          </select>

          <button mat-flat-button color="primary" type="button" (click)="openNewForm()">
            <mat-icon fontSet="material-symbols-rounded">add</mat-icon>
            <span>{{ activeTab() === 'shortcuts' ? 'New Shortcut' : 'New Prompt' }}</span>
          </button>
        </div>

        <!-- Inline Editor Form: Shortcuts -->
        @if (activeTab() === 'shortcuts' && editingShortcut()) {
          <div class="sc-form-card">
            <div class="sc-form-grid">
              <div class="sc-field">
                <label class="sc-label" for="scTriggerInput">Trigger (no spaces)</label>
                <input
                  id="scTriggerInput"
                  type="text"
                  class="sc-input eloqui-mono"
                  maxlength="64"
                  [(ngModel)]="scTrigger"
                  placeholder=";sig or /thanks"
                />
              </div>
              <div class="sc-field">
                <label class="sc-label" for="scCatInput">Category</label>
                <input
                  id="scCatInput"
                  type="text"
                  class="sc-input"
                  maxlength="64"
                  [(ngModel)]="scCategory"
                  placeholder="General, Fiction, Emails…"
                />
              </div>
            </div>

            <div class="sc-field">
              <label class="sc-label" for="scDescInput">Note (optional)</label>
              <input
                id="scDescInput"
                type="text"
                class="sc-input"
                maxlength="240"
                [(ngModel)]="scDescription"
                placeholder="Brief reminder of when to use it"
              />
            </div>

            <div class="sc-field">
              <label class="sc-label" for="scExpandInput">Expansion text</label>
              <textarea
                id="scExpandInput"
                class="sc-textarea"
                maxlength="20000"
                [(ngModel)]="scExpansion"
                placeholder="Type what this shortcut expands into when you press Space, Tab, or Enter…"
              ></textarea>
              <div class="sc-vars-row">
                <span>Insert variable:</span>
                @for (v of templateVars; track v.token) {
                  <button type="button" class="sc-var-btn" (click)="appendVar(v.token)" [title]="v.hint">
                    {{ v.token }}
                  </button>
                }
              </div>
            </div>

            <div class="sc-form-actions">
              <button mat-button type="button" (click)="cancelForm()">Cancel</button>
              <button mat-flat-button color="primary" type="button" (click)="submitShortcut()">
                {{ editingShortcutId() ? 'Save Changes' : 'Create Shortcut' }}
              </button>
            </div>
          </div>
        }

        <!-- Inline Editor Form: Prompts -->
        @if (activeTab() === 'prompts' && editingPrompt()) {
          <div class="sc-form-card">
            <div class="sc-form-grid">
              <div class="sc-field">
                <label class="sc-label" for="prTitleInput">Action label</label>
                <input
                  id="prTitleInput"
                  type="text"
                  class="sc-input"
                  maxlength="80"
                  [(ngModel)]="prTitle"
                  placeholder="e.g. Sharpen Dialogue"
                />
              </div>
              <div class="sc-field">
                <label class="sc-label" for="prCatInput">Category</label>
                <input
                  id="prCatInput"
                  type="text"
                  class="sc-input"
                  maxlength="64"
                  [(ngModel)]="prCategory"
                  placeholder="Style, Fiction, Editing…"
                />
              </div>
            </div>

            <div class="sc-field">
              <label class="sc-label" for="prInstrInput">Instruction</label>
              <textarea
                id="prInstrInput"
                class="sc-textarea"
                maxlength="4000"
                [(ngModel)]="prInstruction"
                placeholder="Describe exactly how the AI should rewrite or improve the selected text…"
              ></textarea>
            </div>

            <div class="sc-vars-row" style="justify-content: space-between;">
              <span>Output style:</span>
              <div style="display: flex; gap: 6px;">
                <button
                  type="button"
                  class="sc-var-btn"
                  [style.backgroundColor]="prOutputMode === 'multi' ? 'var(--ds-accent-soft)' : null"
                  (click)="prOutputMode = 'multi'"
                >
                  4 diff variants
                </button>
                <button
                  type="button"
                  class="sc-var-btn"
                  [style.backgroundColor]="prOutputMode === 'single' ? 'var(--ds-accent-soft)' : null"
                  (click)="prOutputMode = 'single'"
                >
                  Single rewrite
                </button>
              </div>
            </div>

            <div class="sc-form-actions">
              <button mat-button type="button" (click)="cancelForm()">Cancel</button>
              <button mat-flat-button color="primary" type="button" (click)="submitPrompt()">
                {{ editingPromptId() ? 'Save Changes' : 'Save Prompt' }}
              </button>
            </div>
          </div>
        }

        <!-- Shortcuts List -->
        @if (activeTab() === 'shortcuts') {
          @if (filteredShortcuts().length > 0) {
            <div class="sc-list">
              @for (item of filteredShortcuts(); track item.id) {
                <div class="sc-row" [class.sc-row--disabled]="!item.enabled">
                  <div class="sc-row-main">
                    <div class="sc-row-head">
                      <span class="sc-trigger">{{ item.trigger }}</span>
                      <span class="sc-meta">{{ item.category }} · {{ item.useCount }} uses{{ item.enabled ? '' : ' · Paused' }}</span>
                    </div>
                    @if (item.description) {
                      <div class="sc-meta">{{ item.description }}</div>
                    }
                    <div class="sc-preview">{{ item.expansion }}</div>
                  </div>

                  <div class="sc-row-actions">
                    @if (confirmDeleteId() === item.id) {
                      <span class="sc-confirm-inline">
                        <button mat-button type="button" (click)="confirmDeleteId.set(null)">Cancel</button>
                        <button mat-flat-button color="warn" type="button" (click)="confirmDeleteShortcut(item.id)">Delete</button>
                      </span>
                    } @else {
                      <mat-slide-toggle
                        [checked]="item.enabled"
                        (change)="shortcutsService.toggleShortcutEnabled(item.id)"
                        [attr.aria-label]="'Toggle shortcut ' + item.trigger"
                      ></mat-slide-toggle>
                      <button mat-icon-button type="button" (click)="editShortcut(item)" title="Edit shortcut" aria-label="Edit shortcut">
                        <mat-icon fontSet="material-symbols-rounded">edit</mat-icon>
                      </button>
                      <button mat-icon-button type="button" (click)="duplicateShortcut(item)" title="Duplicate" aria-label="Duplicate shortcut">
                        <mat-icon fontSet="material-symbols-rounded">content_copy</mat-icon>
                      </button>
                      <button mat-icon-button type="button" (click)="confirmDeleteId.set(item.id)" title="Delete" aria-label="Delete shortcut">
                        <mat-icon fontSet="material-symbols-rounded">delete_outline</mat-icon>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          } @else {
            <div class="sc-empty">
              <mat-icon fontSet="material-symbols-rounded">bolt</mat-icon>
              <span>No typing shortcuts match your filter yet. Create one to expand text on Space, Tab, or Enter.</span>
            </div>
          }
        }

        <!-- Custom AI Prompts List -->
        @if (activeTab() === 'prompts') {
          @if (filteredPrompts().length > 0) {
            <div class="sc-list">
              @for (item of filteredPrompts(); track item.id) {
                <div class="sc-row">
                  <div class="sc-row-main">
                    <div class="sc-row-head">
                      <span class="sc-prompt-title">{{ item.title }}</span>
                      <span class="sc-meta">{{ item.category }} · {{ item.outputMode === 'multi' ? '4 variants' : 'Single rewrite' }}</span>
                    </div>
                    <div class="sc-preview">{{ item.instruction }}</div>
                  </div>
                  <div class="sc-row-actions">
                    @if (confirmDeleteId() === item.id) {
                      <span class="sc-confirm-inline">
                        <button mat-button type="button" (click)="confirmDeleteId.set(null)">Cancel</button>
                        <button mat-flat-button color="warn" type="button" (click)="confirmDeletePrompt(item.id)">Delete</button>
                      </span>
                    } @else {
                      <button mat-icon-button type="button" (click)="editPrompt(item)" title="Edit prompt" aria-label="Edit prompt">
                        <mat-icon fontSet="material-symbols-rounded">edit</mat-icon>
                      </button>
                      <button mat-icon-button type="button" (click)="confirmDeleteId.set(item.id)" title="Delete" aria-label="Delete prompt">
                        <mat-icon fontSet="material-symbols-rounded">delete_outline</mat-icon>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          } @else {
            <div class="sc-empty">
              <mat-icon fontSet="material-symbols-rounded">auto_awesome</mat-icon>
              <span>Save reusable instructions here — they appear directly inside the inline AI rewrite popover.</span>
            </div>
          }
        }
      </div>

      <app-ui-modal-footer justify="between">
        <div modal-footer-start class="sc-footer-tools">
          <input #jsonInput type="file" accept="application/json,.json" class="sc-hidden-file" (change)="onImportFile($event)" />
          <button mat-button type="button" (click)="jsonInput.click()">
            <mat-icon fontSet="material-symbols-rounded">upload_file</mat-icon>
            <span>Import JSON</span>
          </button>
          <button mat-button type="button" (click)="exportJson()">
            <mat-icon fontSet="material-symbols-rounded">download</mat-icon>
            <span>Export JSON</span>
          </button>
          @if (shortcutsService.canSyncCloud()) {
            <button mat-button type="button" (click)="syncNow()" [disabled]="shortcutsService.syncState() === 'syncing'">
              <mat-icon fontSet="material-symbols-rounded">sync</mat-icon>
              <span>Sync Now</span>
            </button>
          }
        </div>
        <button mat-flat-button color="primary" type="button" (click)="close.emit()">Done</button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ShortcutsModalComponent implements OnInit {
  shortcutsService = inject(ShortcutsService);

  @Input() initialTab: ShortcutsModalTab = 'shortcuts';
  @Input() openCreateOnInit = false;
  @Output() close = new EventEmitter<void>();

  activeTab = signal<ShortcutsModalTab>('shortcuts');
  searchQuery = signal('');
  selectedCategory = signal('all');
  statusMessage = signal('');
  statusIsError = signal(false);
  confirmDeleteId = signal<string | null>(null);

  // Shortcut form state
  editingShortcut = signal(false);
  editingShortcutId = signal<string | null>(null);
  scTrigger = '';
  scExpansion = '';
  scDescription = '';
  scCategory = 'General';

  // Prompt form state
  editingPrompt = signal(false);
  editingPromptId = signal<string | null>(null);
  prTitle = '';
  prInstruction = '';
  prCategory = 'Style';
  prOutputMode: 'multi' | 'single' = 'multi';

  readonly tabs: UiSegmentedTab[] = [
    { id: 'shortcuts', label: 'Typing Shortcuts' },
    { id: 'prompts', label: 'Custom AI Prompts' }
  ];

  readonly templateVars = [
    { token: '{{date}}', hint: 'Inserts today’s formatted date' },
    { token: '{{time}}', hint: 'Inserts current local time' },
    { token: '{{chapter}}', hint: 'Inserts active chapter title' },
    { token: '{{cursor}}', hint: 'Places the caret here after expanding' }
  ];

  readonly activeCategories = computed(() =>
    this.activeTab() === 'shortcuts'
      ? this.shortcutsService.shortcutCategories()
      : this.shortcutsService.promptCategories()
  );

  readonly filteredShortcuts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.selectedCategory();
    return this.shortcutsService.shortcuts().filter(item => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.trigger.toLowerCase().includes(q) ||
        item.expansion.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  });

  readonly filteredPrompts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.selectedCategory();
    return this.shortcutsService.customPrompts().filter(item => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.instruction.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  });

  ngOnInit() {
    this.activeTab.set(this.initialTab || 'shortcuts');
    if (this.openCreateOnInit) {
      this.openNewForm();
    }
  }

  switchTab(id: string) {
    if (id !== 'shortcuts' && id !== 'prompts') return;
    this.activeTab.set(id);
    this.selectedCategory.set('all');
    this.confirmDeleteId.set(null);
    this.cancelForm();
    this.clearStatus();
  }

  openNewForm() {
    this.clearStatus();
    if (this.activeTab() === 'shortcuts') {
      this.editingShortcutId.set(null);
      this.scTrigger = '';
      this.scExpansion = '';
      this.scDescription = '';
      this.scCategory = 'General';
      this.editingShortcut.set(true);
    } else {
      this.editingPromptId.set(null);
      this.prTitle = '';
      this.prInstruction = '';
      this.prCategory = 'Style';
      this.prOutputMode = 'multi';
      this.editingPrompt.set(true);
    }
  }

  editShortcut(item: TypingShortcut) {
    this.clearStatus();
    this.editingShortcutId.set(item.id);
    this.scTrigger = item.trigger;
    this.scExpansion = item.expansion;
    this.scDescription = item.description || '';
    this.scCategory = item.category;
    this.editingShortcut.set(true);
  }

  editPrompt(item: CustomPrompt) {
    this.clearStatus();
    this.editingPromptId.set(item.id);
    this.prTitle = item.title;
    this.prInstruction = item.instruction;
    this.prCategory = item.category;
    this.prOutputMode = item.outputMode;
    this.editingPrompt.set(true);
  }

  cancelForm() {
    this.editingShortcut.set(false);
    this.editingShortcutId.set(null);
    this.editingPrompt.set(false);
    this.editingPromptId.set(null);
  }

  appendVar(token: string) {
    this.scExpansion = `${this.scExpansion}${this.scExpansion && !/\s$/.test(this.scExpansion) ? ' ' : ''}${token}`;
  }

  submitShortcut() {
    const res = this.shortcutsService.saveShortcut({
      id: this.editingShortcutId() || undefined,
      trigger: this.scTrigger,
      expansion: this.scExpansion,
      description: this.scDescription,
      category: this.scCategory
    });
    if (!res.ok) {
      this.setStatus(res.error || 'Could not save shortcut.', true);
      return;
    }
    this.setStatus(this.editingShortcutId() ? 'Shortcut updated.' : `Shortcut "${res.item?.trigger}" created.`, false);
    this.cancelForm();
  }

  submitPrompt() {
    const res = this.shortcutsService.savePrompt({
      id: this.editingPromptId() || undefined,
      title: this.prTitle,
      instruction: this.prInstruction,
      category: this.prCategory,
      outputMode: this.prOutputMode
    });
    if (!res.ok) {
      this.setStatus(res.error || 'Could not save prompt.', true);
      return;
    }
    this.setStatus(this.editingPromptId() ? 'Prompt updated.' : `Prompt "${res.item?.title}" saved.`, false);
    this.cancelForm();
  }

  duplicateShortcut(item: TypingShortcut) {
    const copy = this.shortcutsService.duplicateShortcut(item.id);
    if (copy) {
      this.setStatus(`Duplicated as "${copy.trigger}".`, false);
    }
  }

  async confirmDeleteShortcut(id: string) {
    await this.shortcutsService.deleteShortcut(id);
    this.confirmDeleteId.set(null);
    this.setStatus('Shortcut deleted.', false);
  }

  async confirmDeletePrompt(id: string) {
    await this.shortcutsService.deletePrompt(id);
    this.confirmDeleteId.set(null);
    this.setStatus('Prompt deleted.', false);
  }

  async syncNow() {
    await this.shortcutsService.pullAndMergeFromCloud();
    if (this.shortcutsService.syncState() === 'synced') {
      this.setStatus('Synced with Firestore.', false);
    }
  }

  exportJson() {
    const json = this.shortcutsService.exportBundleJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eloqui-shortcuts-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.setStatus('Exported shortcuts & prompts JSON.', false);
  }

  async onImportFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = this.shortcutsService.importBundleJson(text);
      if (!res.ok) {
        this.setStatus(res.error || 'Import failed.', true);
      } else {
        this.setStatus(`Imported ${res.importedShortcuts} shortcuts and ${res.importedPrompts} prompts.`, false);
      }
    } catch {
      this.setStatus('Could not read the selected file.', true);
    } finally {
      input.value = '';
    }
  }

  private setStatus(msg: string, isError: boolean) {
    this.statusMessage.set(msg);
    this.statusIsError.set(isError);
  }

  private clearStatus() {
    this.statusMessage.set('');
    this.statusIsError.set(false);
  }
}
