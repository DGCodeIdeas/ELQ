import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  ModelService,
  CuratedModel,
  CustomModel,
  TaskModelConfig,
  ModelCategory
} from '../../services/model.service';
import { AuthService } from '../../services/auth.service';
import { CryptoService, ApiKeyConfig } from '../../services/crypto.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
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
    FormFieldComponent,
    SegmentedTabsComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .models-stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .models-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .models-search-wrap {
      flex: 1 1 260px;
      max-width: 380px;
    }
    .models-cat-row {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 2px;
    }
    .models-cat-btn {
      padding: 6px 11px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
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
    .models-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 820px) {
      .models-grid-2 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .model-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      transition: box-shadow 150ms ease;
    }
    .model-card:hover {
      box-shadow: var(--ds-shadow-xs);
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
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .model-sub {
      display: block;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      margin-top: 2px;
    }
    .model-desc {
      margin: 8px 0 0;
      font-size: 0.78125rem;
      line-height: 1.5;
      color: var(--ds-text-secondary);
    }
    .model-spec-col {
      text-align: right;
      flex-shrink: 0;
    }
    .model-tag-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }
    .model-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.6875rem;
      font-weight: 600;
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      white-space: nowrap;
    }
    .model-tag--accent {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .model-tag--success {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
    }
    .model-tag--warning {
      background-color: var(--ds-warning-soft);
      color: var(--ds-warning-text);
    }
    .model-tag--info {
      background-color: var(--ds-info-soft);
      color: var(--ds-info-text);
    }
    .model-tag--danger {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
    }
    .model-card-foot {
      padding-top: 8px;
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
      padding: 4px 8px;
      border-radius: var(--ds-radius-sm);
      border: none;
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
      padding: 0;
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
  `],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="md" ariaLabel="AI Model Hub & Engine Routing" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Multi-Engine AI Routing"
        title="AI Model Hub & Engine Routing"
        subtitle="Route tasks to zero-config public models, wafer-speed engines, community tiers, or private Ollama nodes"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">hub</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="models-stack">
        <app-ui-segmented-tabs
          [tabs]="hubTabs()"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="md"
          ariaLabel="Model Hub sections"
          (activeIdChange)="setActiveTab($event)"
        ></app-ui-segmented-tabs>

        @if (activeTab() === 'curated') {
          <div class="models-stack">
            <div class="models-toolbar">
              <div class="models-search-wrap">
                <app-ui-input
                  size="sm"
                  [value]="searchQuery()"
                  (valueChange)="searchQuery.set($event)"
                  [showClear]="true"
                  placeholder="Search models, architectures, or capabilities..."
                  ariaLabel="Search curated models"
                ></app-ui-input>
              </div>

              <div class="models-cat-row">
                <button
                  type="button"
                  (click)="selectedCategory.set('all')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'all'"
                >
                  All ({{ modelService.freeModels.length }})
                </button>
                <button
                  type="button"
                  (click)="selectedCategory.set('instant-free')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'instant-free'"
                >
                  Zero-Config
                </button>
                <button
                  type="button"
                  (click)="selectedCategory.set('groq')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'groq'"
                >
                  Groq
                </button>
                <button
                  type="button"
                  (click)="selectedCategory.set('openrouter')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'openrouter'"
                >
                  OpenRouter :free
                </button>
                <button
                  type="button"
                  (click)="selectedCategory.set('cerebras')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'cerebras'"
                >
                  Cerebras
                </button>
                <button
                  type="button"
                  (click)="selectedCategory.set('gemini')"
                  class="models-cat-btn"
                  [class.models-cat-btn--active]="selectedCategory() === 'gemini'"
                >
                  Gemini Free
                </button>
              </div>
            </div>

            <div class="models-grid-2">
              @for (m of filteredModels(); track m.id) {
                <div class="model-card">
                  <div>
                    <div class="model-head">
                      <div style="min-width:0;">
                        <h3 class="model-title">{{ m.name }}</h3>
                        <span class="model-sub">{{ m.provider }} · {{ m.architecture }} · {{ m.version }}</span>
                      </div>
                      <div class="model-spec-col">
                        <span class="model-tag eloqui-mono">{{ m.contextWindow }}</span>
                        <span class="model-sub eloqui-tabular">{{ m.speedTokPerSec }}</span>
                      </div>
                    </div>

                    <p class="model-desc">{{ m.description }}</p>

                    <div class="model-tag-row">
                      @if (m.keyRequirement === 'none') {
                        <span class="model-tag model-tag--success">Zero Keys Needed</span>
                      } @else if (hasKeyForModel(m)) {
                        <span class="model-tag model-tag--success">Vault Key Active</span>
                      } @else {
                        <span class="model-tag model-tag--warning">Free Account Key Required</span>
                      }

                      <span class="model-tag">{{ m.latencyTier }}</span>

                      @if (m.privacyTier === 'zero-retention') {
                        <span class="model-tag model-tag--info">Zero Retention</span>
                      } @else if (m.privacyTier === 'zero-leak-local') {
                        <span class="model-tag model-tag--accent">Air-Gapped Local</span>
                      }

                      @for (cap of m.capabilities; track cap.name) {
                        <span [class]="'model-tag model-tag--' + cap.badgeColor">
                          {{ cap.name }}
                        </span>
                      }
                    </div>

                    @if (m.testedLatencyMs) {
                      <div style="margin-top:10px;">
                        <app-ui-alert-callout
                          [tone]="m.testStatus === 'success' ? 'success' : 'warning'"
                          [compact]="true"
                          [title]="'Latency: ' + m.testedLatencyMs + 'ms'"
                          [description]="m.lastTestedSnippet ? 'Sample: ' + m.lastTestedSnippet : ''"
                        ></app-ui-alert-callout>
                      </div>
                    }
                  </div>

                  <div class="model-card-foot">
                    <div class="model-row-between">
                      <app-ui-button
                        variant="outline"
                        size="xs"
                        [loading]="probingId() === m.id"
                        (click)="probeModel(m)"
                      >
                        <mat-icon fontSet="material-symbols-rounded">network_check</mat-icon>
                        <span>{{ probingId() === m.id ? 'Pinging...' : 'Ping Test' }}</span>
                      </app-ui-button>

                      @if (m.keyRequirement === 'free-key' && !hasKeyForModel(m)) {
                        <button
                          type="button"
                          (click)="openKeyVaultForProvider()"
                          class="model-link-btn"
                        >
                          Add Free Key
                        </button>
                      }
                    </div>

                    <div class="model-row-between">
                      <span style="font-size:0.71875rem;color:var(--ds-text-muted);">Route to:</span>
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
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
                  </div>
                </div>
              }
            </div>
          </div>
        }

        @if (activeTab() === 'custom') {
          <div class="models-stack">
            <div class="model-row-between">
              <div>
                <h3 class="model-title">Self-Hosted & Private Custom Endpoints</h3>
                <span class="model-sub">Connect local Ollama nodes (11434), LM Studio (1234), vLLM, or private OpenAI-compatible endpoints</span>
              </div>
              <app-ui-button variant="primary" size="sm" (click)="isAddingCustom.set(!isAddingCustom())">
                <mat-icon fontSet="material-symbols-rounded">{{ isAddingCustom() ? 'close' : 'add' }}</mat-icon>
                <span>{{ isAddingCustom() ? 'Cancel' : 'Add Custom Endpoint' }}</span>
              </app-ui-button>
            </div>

            @if (isAddingCustom()) {
              <app-ui-container surface="elevated" padding="md" radius="lg" border="accent">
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
                        <option value="ollama">Ollama (Native Local Node)</option>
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
                      <input type="text" [(ngModel)]="newModel.description" placeholder="Notes on specialization or quantized size" class="m3-text-input" />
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
                <div class="model-sub" style="margin-top:4px;">Add your local Ollama node or private vLLM endpoint to draft with complete data privacy.</div>
              </div>
            }

            @for (m of modelService.customModels(); track m.id) {
              <div class="model-card">
                <div class="model-head">
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <h4 class="model-title">{{ m.name }}</h4>
                      <span class="model-tag model-tag--accent eloqui-mono">{{ m.providerType }}</span>
                    </div>
                    <p class="model-desc" style="margin-top:4px;">{{ m.description }}</p>
                    <span class="model-sub eloqui-mono">{{ m.endpointUrl }}</span>
                  </div>

                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <app-ui-button
                      variant="outline"
                      size="xs"
                      [loading]="testingCustomId() === m.id"
                      (click)="testCustomModel(m)"
                    >
                      <mat-icon fontSet="material-symbols-rounded">network_check</mat-icon>
                      <span>{{ testingCustomId() === m.id ? 'Pinging...' : 'Test Ping' }}</span>
                    </app-ui-button>

                    @if (confirmDeleteId() === m.id) {
                      <app-ui-button variant="danger" size="xs" (click)="confirmDeleteModel(m.id)">Confirm Delete</app-ui-button>
                      <app-ui-button variant="ghost" size="xs" (click)="confirmDeleteId.set(null)">Cancel</app-ui-button>
                    } @else {
                      <app-ui-button variant="ghost" size="xs" [iconOnly]="true" ariaLabel="Remove custom model" (click)="confirmDeleteId.set(m.id)">
                        <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-danger-text);">delete</mat-icon>
                      </app-ui-button>
                    }
                  </div>
                </div>

                @if (m.testedLatencyMs) {
                  <span class="model-tag model-tag--success" style="width:fit-content;">
                    Reachable ({{ m.testedLatencyMs }}ms round-trip)
                  </span>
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
          <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
            <div class="models-stack">
              <div>
                <h3 class="model-title">Active Task Routing Matrix</h3>
                <span class="model-sub">Each writing intelligence feature can be independently mapped to the optimal model for speed, depth, or creative style.</span>
              </div>

              <div class="models-grid-2">
                <div class="model-card">
                  <div class="model-row-between">
                    <span class="model-title" style="color:var(--ds-accent-text);">Linguix Grammar & Clarity</span>
                    <span class="model-tag model-tag--accent">Active</span>
                  </div>
                  <p class="model-desc" style="margin-top:0;">Powers continuous spelling, typo detection, conciseness, and passive-to-active transformations.</p>
                  <div class="m3-field-group">
                    <label class="m3-field-label">Assigned Model</label>
                    <select [ngModel]="modelService.taskRoles().grammarModelId" (ngModelChange)="assignRole('grammar', $event)" class="m3-select-input">
                      <optgroup label="Curated Free Models">
                        @for (m of modelService.freeModels; track m.id) {
                          <option [value]="m.id">{{ m.name }} ({{ m.provider }})</option>
                        }
                      </optgroup>
                      @if (modelService.customModels().length > 0) {
                        <optgroup label="Custom Endpoints">
                          @for (cm of modelService.customModels(); track cm.id) {
                            <option [value]="cm.id">{{ cm.name }}</option>
                          }
                        </optgroup>
                      }
                    </select>
                  </div>
                </div>

                <div class="model-card">
                  <div class="model-row-between">
                    <span class="model-title" style="color:var(--ds-info-text);">Notion Slash (/) Drafting</span>
                    <span class="model-tag model-tag--info">Active</span>
                  </div>
                  <p class="model-desc" style="margin-top:0;">Powers inline block generation, chapter continue, dialogue expand, and scene drafting.</p>
                  <div class="m3-field-group">
                    <label class="m3-field-label">Assigned Model</label>
                    <select [ngModel]="modelService.taskRoles().draftingModelId" (ngModelChange)="assignRole('drafting', $event)" class="m3-select-input">
                      <optgroup label="Curated Free Models">
                        @for (m of modelService.freeModels; track m.id) {
                          <option [value]="m.id">{{ m.name }} ({{ m.provider }})</option>
                        }
                      </optgroup>
                      @if (modelService.customModels().length > 0) {
                        <optgroup label="Custom Endpoints">
                          @for (cm of modelService.customModels(); track cm.id) {
                            <option [value]="cm.id">{{ cm.name }}</option>
                          }
                        </optgroup>
                      }
                    </select>
                  </div>
                </div>

                <div class="model-card">
                  <div class="model-row-between">
                    <span class="model-title" style="color:var(--ds-success-text);">Register-Aware Paraphrasing</span>
                    <span class="model-tag model-tag--success">Active</span>
                  </div>
                  <p class="model-desc" style="margin-top:0;">Provides natural, human-sounding rephrasing tailored to Novels (SFW/NSFW), Academic, and Legal registers.</p>
                  <div class="m3-field-group">
                    <label class="m3-field-label">Assigned Model</label>
                    <select [ngModel]="modelService.taskRoles().paraphraseModelId" (ngModelChange)="assignRole('paraphrase', $event)" class="m3-select-input">
                      <optgroup label="Curated Free Models">
                        @for (m of modelService.freeModels; track m.id) {
                          <option [value]="m.id">{{ m.name }} ({{ m.provider }})</option>
                        }
                      </optgroup>
                      @if (modelService.customModels().length > 0) {
                        <optgroup label="Custom Endpoints">
                          @for (cm of modelService.customModels(); track cm.id) {
                            <option [value]="cm.id">{{ cm.name }}</option>
                          }
                        </optgroup>
                      }
                    </select>
                  </div>
                </div>

                <div class="model-card">
                  <div class="model-row-between">
                    <span class="model-title" style="color:var(--ds-accent-text);">Eloqui Assistant Chat</span>
                    <span class="model-tag model-tag--accent">Active</span>
                  </div>
                  <p class="model-desc" style="margin-top:0;">Powers the manuscript sidebar dialogue, context-grounded book Q&A, and plot brainstorming.</p>
                  <div class="m3-field-group">
                    <label class="m3-field-label">Assigned Model</label>
                    <select [ngModel]="modelService.taskRoles().chatModelId" (ngModelChange)="assignRole('chat', $event)" class="m3-select-input">
                      <optgroup label="Curated Free Models">
                        @for (m of modelService.freeModels; track m.id) {
                          <option [value]="m.id">{{ m.name }} ({{ m.provider }})</option>
                        }
                      </optgroup>
                      @if (modelService.customModels().length > 0) {
                        <optgroup label="Custom Endpoints">
                          @for (cm of modelService.customModels(); track cm.id) {
                            <option [value]="cm.id">{{ cm.name }}</option>
                          }
                        </optgroup>
                      }
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </app-ui-container>
        }

        @if (activeTab() === 'vault') {
          <div class="models-stack">
            <app-ui-alert-callout
              tone="warning"
              title="Zero-Cost Developer Accounts"
              description="Groq, OpenRouter, and Cerebras offer permanently free developer tiers without requiring a credit card. Keys are encrypted locally in your active account vault."
            ></app-ui-alert-callout>

            @if (vaultNotice()) {
              <app-ui-alert-callout tone="success" [compact]="true" [description]="vaultNotice()!"></app-ui-alert-callout>
            }

            <div class="model-card">
              <div class="model-row-between">
                <div>
                  <h4 class="model-title">Groq Cloud (14,400 Requests/Day Free)</h4>
                  <span class="model-sub">Unlocks Llama 3.3 70B Versatile, Llama 3.1 8B Instant, and Mixtral at 300–800 tok/s.</span>
                </div>
                <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                  <span>Get Free Key</span>
                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">open_in_new</mat-icon>
                </a>
              </div>
              <div class="model-row-between">
                <div style="flex:1 1 220px;">
                  <app-ui-input type="password" size="sm" [monospace]="true" placeholder="gsk_..." [value]="groqKeyInput()" (valueChange)="groqKeyInput.set($event)"></app-ui-input>
                </div>
                <app-ui-button variant="primary" size="sm" (click)="saveVaultKey('groq', groqKeyInput())">Save Key</app-ui-button>
              </div>
            </div>

            <div class="model-card">
              <div class="model-row-between">
                <div>
                  <h4 class="model-title">OpenRouter (Free Community Models)</h4>
                  <span class="model-sub">Unlocks DeepSeek R1 :free, Qwen 2.5 72B :free, and Hermes 3 405B :free.</span>
                </div>
                <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                  <span>Get Free Key</span>
                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">open_in_new</mat-icon>
                </a>
              </div>
              <div class="model-row-between">
                <div style="flex:1 1 220px;">
                  <app-ui-input type="password" size="sm" [monospace]="true" placeholder="sk-or-v1-..." [value]="openRouterKeyInput()" (valueChange)="openRouterKeyInput.set($event)"></app-ui-input>
                </div>
                <app-ui-button variant="primary" size="sm" (click)="saveVaultKey('openrouter', openRouterKeyInput())">Save Key</app-ui-button>
              </div>
            </div>

            <div class="model-card">
              <div class="model-row-between">
                <div>
                  <h4 class="model-title">Cerebras Wafer-Scale Cloud (Free Developer Tier)</h4>
                  <span class="model-sub">Unlocks 1,800+ tokens/sec wafer-scale inference for Llama 3.3 70B.</span>
                </div>
                <a href="https://cloud.cerebras.ai" target="_blank" rel="noopener noreferrer" class="model-ext-link">
                  <span>Get Free Key</span>
                  <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">open_in_new</mat-icon>
                </a>
              </div>
              <div class="model-row-between">
                <div style="flex:1 1 220px;">
                  <app-ui-input type="password" size="sm" [monospace]="true" placeholder="csk-..." [value]="cerebrasKeyInput()" (valueChange)="cerebrasKeyInput.set($event)"></app-ui-input>
                </div>
                <app-ui-button variant="primary" size="sm" (click)="saveVaultKey('cerebras', cerebrasKeyInput())">Save Key</app-ui-button>
              </div>
            </div>
          </div>
        }
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start>
          <span>Primary Engine: <strong>{{ modelService.getModelNameById(modelService.taskRoles().draftingModelId) }}</strong></span>
        </div>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class ModelsModalComponent {
  modelService = inject(ModelService);
  authService = inject(AuthService);
  cryptoService = inject(CryptoService);
  @Output() close = new EventEmitter<void>();

  activeTab = signal<'curated' | 'custom' | 'assignments' | 'vault'>('curated');
  selectedCategory = signal<ModelCategory | 'all'>('all');
  searchQuery = signal<string>('');
  isAddingCustom = signal<boolean>(false);
  probingId = signal<string | null>(null);
  testingCustomId = signal<string | null>(null);
  confirmDeleteId = signal<string | null>(null);
  customFormError = signal<string | null>(null);
  vaultNotice = signal<string | null>(null);

  groqKeyInput = signal<string>(this.cryptoService.getActiveKeyForProvider('groq') || '');
  openRouterKeyInput = signal<string>(this.cryptoService.getActiveKeyForProvider('openrouter') || '');
  cerebrasKeyInput = signal<string>(this.cryptoService.getActiveKeyForProvider('cerebras') || '');

  readonly hubTabs = computed<UiSegmentedTab[]>(() => [
    { id: 'curated', label: 'Curated Free', badge: this.modelService.freeModels.length },
    { id: 'custom', label: 'Custom & Local', badge: this.modelService.customModels().length },
    { id: 'assignments', label: 'Task Role Matrix' },
    { id: 'vault', label: 'Free Key Vault' }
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

  filteredModels = computed(() => {
    let list = this.modelService.freeModels;
    const cat = this.selectedCategory();
    if (cat !== 'all') {
      list = list.filter(m => m.category === cat);
    }
    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(m =>
        m.name.toLowerCase().includes(query) ||
        m.provider.toLowerCase().includes(query) ||
        m.architecture.toLowerCase().includes(query) ||
        m.description.toLowerCase().includes(query) ||
        m.capabilities.some(c => c.name.toLowerCase().includes(query))
      );
    }
    return list;
  });

  setActiveTab(tabId: string) {
    if (tabId === 'curated' || tabId === 'custom' || tabId === 'assignments' || tabId === 'vault') {
      this.activeTab.set(tabId);
    }
  }

  hasKeyForModel(m: CuratedModel): boolean {
    if (m.keyRequirement === 'none') return true;
    if (m.category === 'groq') return !!this.cryptoService.getActiveKeyForProvider('groq');
    if (m.category === 'openrouter') return !!this.cryptoService.getActiveKeyForProvider('openrouter');
    if (m.category === 'cerebras') return !!this.cryptoService.getActiveKeyForProvider('cerebras');
    if (m.category === 'gemini') return true;
    return true;
  }

  openKeyVaultForProvider() {
    this.activeTab.set('vault');
  }

  saveVaultKey(provider: 'groq' | 'openrouter' | 'cerebras', key: string) {
    if (!key.trim()) return;
    const config: ApiKeyConfig = {
      provider: provider as any,
      name: `${provider.toUpperCase()} Key`,
      key: key.trim(),
      isActive: true,
      addedAt: Date.now()
    };
    this.cryptoService.saveApiKey(config);
    this.vaultNotice.set(`${provider.toUpperCase()} key encrypted and stored in your active vault.`);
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

  async probeModel(m: CuratedModel) {
    this.probingId.set(m.id);
    await this.modelService.testModelProbe(m.id);
    this.probingId.set(null);
  }

  async testCustomModel(model: CustomModel) {
    this.testingCustomId.set(model.id);
    await this.modelService.testModelConnection(model);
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
