import {
  Component,
  ChangeDetectionStrategy,
  inject,
  input,
  output,
  signal,
  computed,
  ElementRef,
  ViewChild,
  HostListener
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  ModelService,
  CuratedModel,
  CustomModel,
  SMART_PRESET_OPTIONS,
  SmartPresetId,
  TaskModelConfig,
  isSmartPresetId
} from '../../services/model.service';
import { UsageTrackerService, formatTokenCount, formatCostUsd } from '../../services/usage-tracker.service';

type PickerFilterTab = 'suggested' | 'pinned' | 'free' | 'paid' | 'all';

interface PickerEntry {
  id: string;
  name: string;
  meta: string;
  rateShort: string;
  isFree: boolean;
  isReady: boolean;
  isPinned: boolean;
  tier: 'free' | 'paid' | 'local';
}

@Component({
  selector: 'app-ui-model-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatIconModule],
  styles: [`
    :host {
      display: inline-block;
      max-width: 100%;
      position: relative;
    }
    .mp-wrap {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      max-width: 100%;
      min-width: 0;
    }
    .mp-wrap--compact {
      padding: 3px 6px;
      gap: 4px;
    }
    .mp-label {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ds-text-muted);
      white-space: nowrap;
      user-select: none;
    }
    .mp-trigger {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: none;
      outline: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      min-width: 0;
      max-width: 210px;
      padding: 2px 4px;
      border-radius: var(--ds-radius-sm);
      text-align: left;
    }
    .mp-trigger:hover {
      background-color: var(--ds-bg-hover);
    }
    .mp-wrap--compact .mp-trigger {
      font-size: 0.71875rem;
      max-width: 165px;
    }
    .mp-trigger-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mp-trigger-chevron {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      color: var(--ds-text-muted);
      flex-shrink: 0;
    }
    .mp-rate-readout {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding-left: 6px;
      border-left: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      font-size: 0.6875rem;
      line-height: 1;
      color: var(--ds-text-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .mp-rate-readout--free {
      color: var(--ds-success-text);
    }
    .mp-popover {
      position: fixed;
      z-index: 1200;
      width: 348px;
      max-width: calc(100vw - 16px);
      max-height: min(470px, calc(100vh - 24px));
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-surface);
      box-shadow: var(--ds-shadow-modal);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .mp-pop-head {
      padding: 10px 12px 8px;
      background-color: var(--ds-bg-elevated);
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 0;
    }
    .mp-pop-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--ds-text-primary);
    }
    .mp-pop-close {
      border: none;
      outline: none;
      background: transparent;
      color: var(--ds-text-muted);
      cursor: pointer;
      padding: 2px;
      border-radius: var(--ds-radius-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .mp-pop-close:hover {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .mp-sync-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.6875rem;
      color: var(--ds-text-secondary);
      cursor: pointer;
      user-select: none;
    }
    .mp-presets-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      padding: 10px 12px 6px;
      flex-shrink: 0;
    }
    .mp-preset-btn {
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
      border-radius: var(--ds-radius-md);
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      text-align: left;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease;
    }
    .mp-preset-btn:hover {
      background-color: var(--ds-bg-hover);
    }
    .mp-preset-btn--active {
      border-color: var(--ds-accent);
      background-color: var(--ds-accent-soft);
    }
    .mp-preset-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 0.71875rem;
      font-weight: 700;
    }
    .mp-preset-rate {
      font-size: 0.625rem;
      color: var(--ds-text-muted);
      font-weight: 600;
    }
    .mp-preset-btn--active .mp-preset-rate {
      color: var(--ds-accent-text);
    }
    .mp-preset-desc {
      font-size: 0.65625rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mp-search-bar {
      padding: 6px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      flex-shrink: 0;
    }
    .mp-search-input-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 8px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-subtle);
    }
    .mp-search-input-wrap mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
      color: var(--ds-text-muted);
    }
    .mp-search-input {
      width: 100%;
      border: none;
      outline: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      padding: 6px 0;
    }
    .mp-filter-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .mp-filter-tab {
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 4px 8px;
      border-radius: var(--ds-radius-sm);
      cursor: pointer;
      white-space: nowrap;
    }
    .mp-filter-tab:hover {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .mp-filter-tab--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }
    .mp-list {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .mp-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      border-radius: var(--ds-radius-md);
      cursor: pointer;
      transition: background-color 120ms ease;
    }
    .mp-row:hover {
      background-color: var(--ds-bg-subtle);
    }
    .mp-row--active {
      background-color: var(--ds-accent-soft);
    }
    .mp-row-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .mp-row-name {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mp-row--active .mp-row-name {
      color: var(--ds-accent-text);
    }
    .mp-row-meta {
      font-size: 0.65625rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mp-row-rate {
      font-size: 0.65625rem;
      color: var(--ds-text-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .mp-row-rate--free {
      color: var(--ds-success-text);
    }
    .mp-pin-btn {
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      cursor: pointer;
      padding: 3px;
      border-radius: var(--ds-radius-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .mp-pin-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .mp-pin-btn--pinned {
      color: var(--ds-accent-text);
    }
    .mp-pin-btn mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
    }
    .mp-empty {
      padding: 18px 12px;
      text-align: center;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
    }
    .mp-pop-foot {
      padding: 8px 12px;
      border-top: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 0;
    }
    .mp-custom-toggle {
      border: none;
      background: transparent;
      color: var(--ds-accent-text);
      font-size: 0.71875rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 0;
      align-self: flex-start;
    }
    .mp-field {
      width: 100%;
      padding: 7px 10px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      box-sizing: border-box;
    }
    .mp-pop-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .mp-btn-apply {
      padding: 5px 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
    }
    .mp-btn-apply:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .mp-btn-cancel {
      padding: 5px 10px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
    }
    .mp-arena-warn {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px;
      font-size: 0.6875rem;
      line-height: 1.3;
      color: var(--ds-warning-text);
    }
    @media (max-width: 640px) {
      .mp-wrap {
        min-height: 44px;
        width: 100%;
        justify-content: space-between;
      }
      .mp-trigger {
        font-size: 0.875rem;
        max-width: 100%;
        flex: 1 1 auto;
        min-height: 36px;
      }
      .mp-popover {
        left: 8px !important;
        right: 8px !important;
        width: auto;
        max-width: none;
        max-height: 80dvh;
      }
      .mp-field,
      .mp-search-input {
        font-size: 16px;
      }
    }
  `],
  template: `
    <div class="mp-wrap" [class.mp-wrap--compact]="compact()">
      @if (label()) {
        <span class="mp-label">{{ label() }}</span>
      }
      <button
        #triggerBtn
        type="button"
        class="mp-trigger"
        (click)="toggleOpen($event)"
        [attr.aria-label]="ariaLabel()"
        [attr.aria-expanded]="isOpen()"
        [title]="activeTriggerTooltip()"
      >
        <span class="mp-trigger-name">{{ activeDisplayName() }}</span>
        <mat-icon fontSet="material-symbols-rounded" class="mp-trigger-chevron">
          {{ isOpen() ? 'expand_less' : 'expand_more' }}
        </mat-icon>
      </button>

      <span
        class="mp-rate-readout eloqui-mono eloqui-tabular"
        [class.mp-rate-readout--free]="activeRateSummary().isFree"
        [title]="activeTelemetryTooltip()"
      >
        {{ activeInlineTelemetry() }}
      </span>
    </div>

    @if (isArenaAutoSelected()) {
      <div class="mp-arena-warn" role="note">
        <mat-icon fontSet="material-symbols-rounded" style="font-size:13px;width:13px;height:13px;flex-shrink:0;">warning</mat-icon>
        <span>arena-auto is tuned for coding — try Smart Auto or a direct model for prose.</span>
      </div>
    }

    @if (isOpen()) {
      <div
        class="mp-popover"
        [style.top.px]="popoverTop()"
        [style.left.px]="popoverLeft()"
        (click)="$event.stopPropagation()"
        role="dialog"
        aria-label="Choose AI model or routing preset"
      >
        <div class="mp-pop-head">
          <div class="mp-pop-title-row">
            <span>Model &amp; Smart Routing</span>
            <button type="button" class="mp-pop-close" (click)="closePopover()" aria-label="Close model picker">
              <mat-icon fontSet="material-symbols-rounded" style="font-size:16px;width:16px;height:16px;">close</mat-icon>
            </button>
          </div>
          <label class="mp-sync-row">
            <span>Apply selection to all AI tools</span>
            <input
              type="checkbox"
              [ngModel]="modelService.syncAllTasks()"
              (ngModelChange)="modelService.setSyncAllTasks($event)"
            />
          </label>
        </div>

        <!-- 1-Click Smart Presets -->
        <div class="mp-presets-grid">
          @for (preset of smartPresets; track preset.id) {
            <button
              type="button"
              class="mp-preset-btn"
              [class.mp-preset-btn--active]="modelId() === preset.id"
              (click)="selectModel(preset.id)"
              [title]="preset.shortDesc"
            >
              <span class="mp-preset-top">
                <span>{{ preset.name }}</span>
                <span class="mp-preset-rate eloqui-mono">{{ preset.rateLabel }}</span>
              </span>
              <span class="mp-preset-desc">→ {{ resolvedPresetPreview(preset.id) }}</span>
            </button>
          }
        </div>

        <!-- Search & Category Filter -->
        <div class="mp-search-bar">
          <div class="mp-search-input-wrap">
            <mat-icon fontSet="material-symbols-rounded">search</mat-icon>
            <input
              #searchInput
              type="text"
              class="mp-search-input"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              placeholder="Search models, providers, or rates..."
              aria-label="Filter models"
            />
            @if (searchQuery()) {
              <button type="button" class="mp-pop-close" (click)="searchQuery.set('')" aria-label="Clear filter">
                <mat-icon fontSet="material-symbols-rounded" style="font-size:14px;width:14px;height:14px;">close</mat-icon>
              </button>
            }
          </div>

          <div class="mp-filter-tabs">
            <button type="button" class="mp-filter-tab" [class.mp-filter-tab--active]="filterTab() === 'suggested'" (click)="filterTab.set('suggested')">Suggested</button>
            <button type="button" class="mp-filter-tab" [class.mp-filter-tab--active]="filterTab() === 'pinned'" (click)="filterTab.set('pinned')">
              Pinned ({{ modelService.pinnedModelIds().length }})
            </button>
            <button type="button" class="mp-filter-tab" [class.mp-filter-tab--active]="filterTab() === 'free'" (click)="filterTab.set('free')">Free</button>
            <button type="button" class="mp-filter-tab" [class.mp-filter-tab--active]="filterTab() === 'paid'" (click)="filterTab.set('paid')">Paid</button>
            <button type="button" class="mp-filter-tab" [class.mp-filter-tab--active]="filterTab() === 'all'" (click)="filterTab.set('all')">All</button>
          </div>
        </div>

        <!-- Filtered Model List -->
        <div class="mp-list custom-scrollbar">
          @if (filteredEntries().length === 0) {
            <div class="mp-empty">
              @if (filterTab() === 'pinned') {
                Star any model below to pin your favorites for instant switching.
              } @else {
                No matching models. Try clearing the search or enter a custom ID below.
              }
            </div>
          } @else {
            @for (item of filteredEntries(); track item.id) {
              <div
                class="mp-row"
                [class.mp-row--active]="modelId() === item.id"
                (click)="selectModel(item.id)"
                role="button"
                tabindex="0"
                (keydown.enter)="selectModel(item.id)"
              >
                <div class="mp-row-main">
                  <span class="mp-row-name">{{ item.name }}</span>
                  <span class="mp-row-meta">{{ item.meta }}{{ item.isReady ? '' : ' · Key needed' }}</span>
                </div>
                <span class="mp-row-rate eloqui-mono eloqui-tabular" [class.mp-row-rate--free]="item.isFree">
                  {{ item.rateShort }}
                </span>
                <button
                  type="button"
                  class="mp-pin-btn"
                  [class.mp-pin-btn--pinned]="item.isPinned"
                  (click)="togglePin(item.id, $event)"
                  [title]="item.isPinned ? 'Unpin model' : 'Pin to favorites'"
                  [attr.aria-label]="item.isPinned ? 'Unpin model' : 'Pin to favorites'"
                >
                  <mat-icon fontSet="material-symbols-rounded">{{ item.isPinned ? 'star' : 'star_outline' }}</mat-icon>
                </button>
              </div>
            }
          }
        </div>

        <!-- Custom Model ID Entry Footer -->
        @if (showCustomToggle()) {
          <div class="mp-pop-foot">
            <button type="button" class="mp-custom-toggle" (click)="showCustomEntry.update(v => !v)">
              <mat-icon fontSet="material-symbols-rounded" style="font-size:15px;width:15px;height:15px;">
                {{ showCustomEntry() ? 'expand_less' : 'add' }}
              </mat-icon>
              <span>{{ showCustomEntry() ? 'Hide Custom ID Entry' : 'Enter Any Model ID...' }}</span>
            </button>

            @if (showCustomEntry()) {
              <select [(ngModel)]="customProvider" class="mp-field" aria-label="Model provider">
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

              <input
                type="text"
                [(ngModel)]="customModelInput"
                (keydown.enter)="applyCustomModel()"
                [placeholder]="placeholderForProvider()"
                class="mp-field eloqui-mono"
                aria-label="Custom model identifier"
              />

              <div class="mp-pop-actions">
                <button type="button" class="mp-btn-cancel" (click)="showCustomEntry.set(false)">Cancel</button>
                <button
                  type="button"
                  class="mp-btn-apply"
                  [disabled]="!customModelInput.trim()"
                  (click)="applyCustomModel()"
                >
                  Use Model
                </button>
              </div>
            }
          </div>
        }
      </div>
    }
  `
})
export class ModelPickerComponent {
  modelService = inject(ModelService);
  usageTracker = inject(UsageTrackerService);
  private elRef = inject(ElementRef<HTMLElement>);

  @ViewChild('searchInput') searchInputEl?: ElementRef<HTMLInputElement>;

  modelId = input<string>('pollinations-openai-fast');
  taskRole = input<keyof TaskModelConfig | null>(null);
  label = input<string>('Model');
  ariaLabel = input<string>('Select AI Model');
  compact = input<boolean>(false);
  showCustomToggle = input<boolean>(true);

  modelIdChange = output<string>();

  readonly smartPresets = SMART_PRESET_OPTIONS;

  isOpen = signal<boolean>(false);
  showCustomEntry = signal<boolean>(false);
  filterTab = signal<PickerFilterTab>('suggested');
  searchQuery = signal<string>('');
  popoverTop = signal<number>(64);
  popoverLeft = signal<number>(16);
  customProvider = 'auto';
  customModelInput = '';

  @HostListener('document:click', ['$event'])
  onDocumentClick(ev: MouseEvent) {
    if (!this.isOpen()) return;
    if (!this.elRef.nativeElement.contains(ev.target as Node)) {
      this.closePopover();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.isOpen()) {
      this.closePopover();
    }
  }

  readonly freeTextModels = computed(() =>
    this.modelService.freeCatalog().filter(m => m.modality === 'text')
  );

  readonly paidTextModels = computed(() =>
    this.modelService.paidCatalog().filter(m => m.modality === 'text')
  );

  readonly allPickerEntries = computed<PickerEntry[]>(() => {
    const pinnedSet = new Set(this.modelService.pinnedModelIds().map(p => p.toLowerCase()));
    const list: PickerEntry[] = [];

    for (const m of [...this.freeTextModels(), ...this.paidTextModels()]) {
      const rate = this.usageTracker.getRateSummary({
        modelId: m.id,
        tier: m.tier,
        pricingPromptPer1M: m.pricingPromptPer1M,
        pricingCompletionPer1M: m.pricingCompletionPer1M
      });
      list.push({
        id: m.id,
        name: m.name,
        meta: `${m.apiHostLabel} · ${m.creator}`,
        rateShort: rate.shortLabel,
        isFree: rate.isFree,
        isReady: this.modelService.hasKeyForModel(m),
        isPinned: pinnedSet.has(m.id.toLowerCase()),
        tier: m.apiHost === 'ollama' ? 'local' : m.tier
      });
    }

    for (const cm of this.modelService.customModels()) {
      const rate = this.usageTracker.getRateSummary({
        modelId: cm.id,
        endpointUrl: cm.endpointUrl,
        providerType: cm.providerType
      });
      list.push({
        id: cm.id,
        name: cm.name,
        meta: cm.providerType === 'ollama' ? 'Local Node' : 'Custom Model',
        rateShort: rate.shortLabel,
        isFree: rate.isFree,
        isReady: true,
        isPinned: pinnedSet.has(cm.id.toLowerCase()),
        tier: cm.providerType === 'ollama' ? 'local' : 'paid'
      });
    }

    return list;
  });

  readonly filteredEntries = computed<PickerEntry[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const tab = this.filterTab();
    const entries = this.allPickerEntries();

    let filtered = entries;
    if (tab === 'pinned') {
      filtered = entries.filter(e => e.isPinned);
    } else if (tab === 'free') {
      filtered = entries.filter(e => e.tier === 'free' || e.tier === 'local');
    } else if (tab === 'paid') {
      filtered = entries.filter(e => e.tier === 'paid');
    } else if (tab === 'suggested' && !q) {
      const pinned = entries.filter(e => e.isPinned);
      const ready = entries.filter(e => !e.isPinned && e.isReady && !e.id.includes('arena-auto')).slice(0, 12);
      filtered = [...pinned, ...ready];
      if (filtered.length === 0) {
        filtered = entries.slice(0, 10);
      }
    }

    if (q) {
      filtered = filtered.filter(
        e =>
          e.name.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          e.meta.toLowerCase().includes(q) ||
          e.rateShort.toLowerCase().includes(q)
      );
    }

    return filtered.slice(0, 80);
  });

  readonly activeDisplayName = computed(() => {
    const raw = (this.modelId() || '').trim();
    const preset = SMART_PRESET_OPTIONS.find(p => p.id === raw);
    if (preset) {
      const resolvedId = this.modelService.resolveEffectiveModelId(raw, this.taskRole() || undefined);
      const resolvedName = this.modelService.getModelNameById(resolvedId);
      return this.compact() ? preset.name : `${preset.name} (${resolvedName})`;
    }
    return this.modelService.getModelNameById(raw);
  });

  readonly activeTriggerTooltip = computed(() => {
    const raw = (this.modelId() || '').trim();
    if (isSmartPresetId(raw)) {
      const resolved = this.modelService.resolveEffectiveModelId(raw, this.taskRole() || undefined);
      return `${this.modelService.getModelNameById(raw)} -> currently routing to ${this.modelService.getModelNameById(resolved)} (${resolved})`;
    }
    return `${this.modelService.getModelNameById(raw)} (${raw})`;
  });

  readonly isArenaAutoSelected = computed(() => {
    const id = (this.modelId() || '').trim().toLowerCase();
    return id === 'arena:arena-auto' || id === 'arena-auto';
  });

  readonly effectiveActiveModelId = computed(() => {
    const raw = (this.modelId() || '').trim();
    return isSmartPresetId(raw)
      ? this.modelService.resolveEffectiveModelId(raw, this.taskRole() || undefined)
      : raw;
  });

  readonly activeRateSummary = computed(() => {
    const id = this.effectiveActiveModelId();
    const curated = this.freeTextModels().find(m => m.id === id) || this.paidTextModels().find(m => m.id === id);
    if (curated) {
      return this.usageTracker.getRateSummary({
        modelId: curated.id,
        tier: curated.tier,
        pricingPromptPer1M: curated.pricingPromptPer1M,
        pricingCompletionPer1M: curated.pricingCompletionPer1M
      });
    }
    const custom = this.modelService.customModels().find(cm => cm.id === id);
    if (custom) {
      return this.usageTracker.getRateSummary({
        modelId: custom.id,
        endpointUrl: custom.endpointUrl,
        providerType: custom.providerType
      });
    }
    return this.usageTracker.getRateSummary({ modelId: id });
  });

  readonly activeUsageAgg = computed(() =>
    this.usageTracker.getUsageForModel(this.effectiveActiveModelId())
  );

  readonly activeInlineTelemetry = computed(() => {
    const rate = this.activeRateSummary();
    const agg = this.activeUsageAgg();
    if (!agg || agg.calls === 0) {
      return rate.shortLabel;
    }
    const tokStr = `${formatTokenCount(agg.totalTokens)} tok`;
    const costStr = rate.isFree
      ? '$0.00'
      : agg.totalCostUsd > 0
        ? formatCostUsd(agg.totalCostUsd)
        : rate.shortLabel;
    return this.compact()
      ? `${tokStr} · ${costStr}`
      : `${rate.shortLabel} · ${tokStr} · ${costStr}`;
  });

  readonly activeTelemetryTooltip = computed(() => {
    const rate = this.activeRateSummary();
    const agg = this.activeUsageAgg();
    if (!agg || agg.calls === 0) {
      return `Pricing rate: ${rate.label}`;
    }
    const thinkPart = agg.reasoningTokens > 0 ? `, ${formatTokenCount(agg.reasoningTokens)} thinking` : '';
    const costPart = rate.isFree
      ? '$0.00 (Free)'
      : agg.totalCostUsd > 0
        ? formatCostUsd(agg.totalCostUsd)
        : 'Metered';
    return `${rate.label} · ${agg.calls} call(s): ${formatTokenCount(agg.promptTokens)} in + ${formatTokenCount(agg.completionTokens)} out${thinkPart} · ${costPart}`;
  });

  resolvedPresetPreview(presetId: SmartPresetId): string {
    const id = this.modelService.resolveEffectiveModelId(presetId, this.taskRole() || undefined);
    return this.modelService.getModelNameById(id);
  }

  placeholderForProvider(): string {
    switch (this.customProvider) {
      case 'arena': return 'e.g. claude-sonnet-4 or gpt-4o';
      case 'openrouter': return 'e.g. nvidia/nemotron-3.5-lightning:free';
      case 'groq': return 'e.g. openai/gpt-oss-120b';
      case 'huggingface': return 'e.g. mistralai/Mistral-Small-24B-Instruct-2501';
      case 'mistral': return 'e.g. mistral-small-latest';
      case 'cohere': return 'e.g. command-a-03-2025';
      case 'cerebras': return 'e.g. gpt-oss-120b';
      case 'together': return 'e.g. meta-llama/Llama-3.3-70B-Instruct-Turbo-Free';
      case 'pollinations': return 'e.g. deepseek or openai-fast';
      default: return 'e.g. openai/gpt-oss-120b or arena:claude-sonnet-4';
    }
  }

  private updatePopoverPosition() {
    if (typeof window === 'undefined') return;
    const rect = this.elRef.nativeElement.getBoundingClientRect();
    const popWidth = Math.min(348, window.innerWidth - 16);
    const estHeight = 420;
    const preferredLeft = rect.left + popWidth <= window.innerWidth - 8
      ? rect.left
      : rect.right - popWidth;
    const clampedLeft = Math.max(8, Math.min(preferredLeft, window.innerWidth - popWidth - 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= Math.min(estHeight, 320) || rect.top < 260
      ? Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 360))
      : Math.max(8, rect.top - estHeight - 6);
    this.popoverLeft.set(Math.round(clampedLeft));
    this.popoverTop.set(Math.round(top));
  }

  toggleOpen(ev: Event) {
    ev.stopPropagation();
    const next = !this.isOpen();
    if (next) {
      this.updatePopoverPosition();
      this.isOpen.set(true);
      setTimeout(() => this.searchInputEl?.nativeElement?.focus(), 40);
    } else {
      this.closePopover();
    }
  }

  closePopover() {
    this.isOpen.set(false);
    this.showCustomEntry.set(false);
  }

  selectModel(nextId: string) {
    if (this.modelService.syncAllTasks()) {
      this.modelService.applyModelSelection(this.taskRole() || 'chatModelId', nextId, true);
    }
    this.modelIdChange.emit(nextId);
    this.closePopover();
  }

  togglePin(id: string, ev: Event) {
    ev.stopPropagation();
    this.modelService.togglePinModel(id);
  }

  applyCustomModel() {
    const raw = this.customModelInput.trim();
    if (!raw) return;
    const normalized = this.modelService.normalizeModelIdWithProvider(this.customProvider, raw);
    this.modelService.addQuickModelById(this.customProvider, raw);
    this.customModelInput = '';
    this.showCustomEntry.set(false);
    this.selectModel(normalized);
  }
}
