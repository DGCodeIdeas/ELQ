import { Component, ChangeDetectionStrategy, inject, input, output, signal, computed, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ModelService, CuratedModel, CustomModel } from '../../services/model.service';
import { UsageTrackerService, formatTokenCount, formatCostUsd } from '../../services/usage-tracker.service';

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
      border: none;
      outline: none;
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
    .mp-select {
      border: none;
      outline: none;
      background: transparent;
      color: var(--ds-text-primary);
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      min-width: 0;
      max-width: 210px;
      text-overflow: ellipsis;
    }
    .mp-wrap--compact .mp-select {
      font-size: 0.71875rem;
      max-width: 160px;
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
    .mp-any-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px 7px;
      border-radius: var(--ds-radius-sm);
      border: none;
      outline: none;
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-size: 0.6875rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background-color 140ms ease;
    }
    .mp-any-btn:hover {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
    }
    .mp-popover {
      position: fixed;
      z-index: 1000;
      width: 290px;
      max-width: calc(100vw - 16px);
      padding: 12px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-surface);
      box-shadow: var(--ds-shadow-modal);
      border: none;
      outline: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mp-pop-head {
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
    .mp-pop-hint {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      line-height: 1.35;
    }
    .mp-pop-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      margin-top: 2px;
    }
    .mp-btn-apply {
      padding: 6px 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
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
      padding: 6px 10px;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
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
      .mp-select {
        font-size: 16px;
        max-width: 100%;
        flex: 1 1 auto;
        min-height: 40px;
      }
      .mp-any-btn {
        min-height: 40px;
        padding: 0 12px;
      }
      .mp-popover {
        left: 12px !important;
        right: 12px !important;
        width: auto;
        max-width: none;
        padding: 16px;
        padding-bottom: max(16px, env(safe-area-inset-bottom));
      }
      .mp-pop-close {
        min-width: 44px;
        min-height: 44px;
      }
      .mp-field {
        font-size: 16px;
        min-height: 44px;
      }
      .mp-btn-apply,
      .mp-btn-cancel {
        min-height: 44px;
        padding: 0 16px;
      }
    }
  `],
  template: `
    <div class="mp-wrap" [class.mp-wrap--compact]="compact()">
      @if (label()) {
        <span class="mp-label">{{ label() }}</span>
      }
      <select
        #selectEl
        [ngModel]="modelId()"
        (ngModelChange)="onSelectChange($event)"
        class="mp-select"
        [attr.aria-label]="ariaLabel()"
        title="Choose an AI model (Free No Key, Live Free, Live Paid BYOK, or Custom)"
      >
        @if (!isKnownModelId()) {
          <option [value]="modelId()">{{ modelId() }} · {{ activeRateSummary().shortLabel }}</option>
        }
        @for (group of freeGroupedOptions(); track group.key) {
          <optgroup [label]="'Free · ' + group.label">
            @for (m of group.items; track m.id) {
              <option [value]="m.id">{{ m.name }} · {{ modelService.groupingMode() === 'creator' ? m.apiHostLabel : m.creator }} · {{ optionRateShort(m) }}</option>
            }
          </optgroup>
        }
        @for (group of paidGroupedOptions(); track group.key) {
          <optgroup [label]="'Live Paid BYOK · ' + group.label">
            @for (m of group.items; track m.id) {
              <option [value]="m.id">{{ m.name }} · {{ modelService.groupingMode() === 'creator' ? m.apiHostLabel : m.creator }} · {{ optionRateShort(m) }}</option>
            }
          </optgroup>
        }
        @if (modelService.customModels().length > 0) {
          <optgroup label="Local &amp; Custom">
            @for (cm of modelService.customModels(); track cm.id) {
              <option [value]="cm.id">{{ cm.name }} · {{ customRateShort(cm) }}</option>
            }
          </optgroup>
        }
        @if (showCustomToggle()) {
          <option value="__add_any_model__">+ Enter Any Model ID...</option>
        }
      </select>

      <span
        class="mp-rate-readout eloqui-mono eloqui-tabular"
        [class.mp-rate-readout--free]="activeRateSummary().isFree"
        [title]="activeTelemetryTooltip()"
      >
        {{ activeInlineTelemetry() }}
      </span>

      @if (showCustomToggle()) {
        <button
          type="button"
          class="mp-any-btn"
          (click)="toggleCustomEntry($event)"
          title="Enter any arbitrary cloud or local model ID"
          aria-label="Enter any model ID"
        >
          <mat-icon fontSet="material-symbols-rounded" style="font-size:13px;width:13px;height:13px;">tune</mat-icon>
          @if (!compact()) {
            <span>Any ID</span>
          }
        </button>
      }
    </div>

    @if (isArenaAutoSelected()) {
      <div class="mp-arena-warn" role="note">
        <mat-icon fontSet="material-symbols-rounded" style="font-size:13px;width:13px;height:13px;flex-shrink:0;">warning</mat-icon>
        <span>arena-auto is tuned for coding — consider a direct model for writing.</span>
      </div>
    }

    @if (showCustomPopover()) {
      <div
        class="mp-popover"
        [style.top.px]="popoverTop()"
        [style.left.px]="popoverLeft()"
        (click)="$event.stopPropagation()"
      >
        <div class="mp-pop-head">
          <span>Use Any Model ID</span>
          <button type="button" class="mp-pop-close" (click)="showCustomPopover.set(false)" aria-label="Close custom model entry">
            <mat-icon fontSet="material-symbols-rounded" style="font-size:16px;width:16px;height:16px;">close</mat-icon>
          </button>
        </div>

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

        <div class="mp-pop-hint">
          Saved automatically to your Custom Models list for quick switching across tools.
        </div>

        <div class="mp-pop-actions">
          <button type="button" class="mp-btn-cancel" (click)="showCustomPopover.set(false)">Cancel</button>
          <button
            type="button"
            class="mp-btn-apply"
            [disabled]="!customModelInput.trim()"
            (click)="applyCustomModel()"
          >
            Use Model
          </button>
        </div>
      </div>
    }
  `
})
export class ModelPickerComponent {
  modelService = inject(ModelService);
  usageTracker = inject(UsageTrackerService);
  private elRef = inject(ElementRef<HTMLElement>);

  @ViewChild('selectEl') selectEl?: ElementRef<HTMLSelectElement>;

  modelId = input<string>('pollinations-openai-fast');
  label = input<string>('Model');
  ariaLabel = input<string>('Select AI Model');
  compact = input<boolean>(false);
  showCustomToggle = input<boolean>(true);

  modelIdChange = output<string>();

  showCustomPopover = signal<boolean>(false);
  popoverTop = signal<number>(64);
  popoverLeft = signal<number>(16);
  customProvider = 'auto';
  customModelInput = '';

  readonly freeTextModels = computed(() =>
    this.modelService.freeCatalog().filter(m => m.modality === 'text')
  );

  readonly paidTextModels = computed(() =>
    this.modelService.paidCatalog().filter(m => m.modality === 'text')
  );

  readonly freeGroupedOptions = computed(() =>
    this.modelService.groupModelsBy(this.freeTextModels(), this.modelService.groupingMode())
  );

  readonly paidGroupedOptions = computed(() =>
    this.modelService.groupModelsBy(this.paidTextModels(), this.modelService.groupingMode())
  );

  readonly isKnownModelId = computed(() => {
    const id = (this.modelId() || '').trim();
    if (!id) return true;
    return (
      this.freeTextModels().some(m => m.id === id) ||
      this.paidTextModels().some(m => m.id === id) ||
      this.modelService.customModels().some(cm => cm.id === id)
    );
  });

  readonly isArenaAutoSelected = computed(() => {
    const id = (this.modelId() || '').trim().toLowerCase();
    return id === 'arena:arena-auto' || id === 'arena-auto';
  });

  readonly activeRateSummary = computed(() => {
    const id = (this.modelId() || '').trim();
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
    this.usageTracker.getUsageForModel(this.modelId())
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

  optionRateShort(m: CuratedModel): string {
    return this.usageTracker.getRateSummary({
      modelId: m.id,
      tier: m.tier,
      pricingPromptPer1M: m.pricingPromptPer1M,
      pricingCompletionPer1M: m.pricingCompletionPer1M
    }).shortLabel;
  }

  customRateShort(cm: CustomModel): string {
    return this.usageTracker.getRateSummary({
      modelId: cm.id,
      endpointUrl: cm.endpointUrl,
      providerType: cm.providerType
    }).shortLabel;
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
    const popWidth = Math.min(290, window.innerWidth - 16);
    const estHeight = 220;
    const preferredLeft = rect.left + popWidth <= window.innerWidth - 8
      ? rect.left
      : rect.right - popWidth;
    const clampedLeft = Math.max(8, Math.min(preferredLeft, window.innerWidth - popWidth - 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= estHeight + 12 || rect.top < estHeight + 12
      ? Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - estHeight - 8))
      : Math.max(8, rect.top - estHeight - 6);
    this.popoverLeft.set(Math.round(clampedLeft));
    this.popoverTop.set(Math.round(top));
  }

  onSelectChange(nextId: string) {
    if (nextId === '__add_any_model__') {
      if (this.selectEl?.nativeElement) {
        this.selectEl.nativeElement.value = this.modelId();
      }
      this.updatePopoverPosition();
      this.showCustomPopover.set(true);
      return;
    }
    this.showCustomPopover.set(false);
    this.modelIdChange.emit(nextId);
  }

  toggleCustomEntry(ev: Event) {
    ev.stopPropagation();
    const next = !this.showCustomPopover();
    if (next) {
      this.updatePopoverPosition();
    }
    this.showCustomPopover.set(next);
  }

  applyCustomModel() {
    const raw = this.customModelInput.trim();
    if (!raw) return;
    const normalized = this.modelService.normalizeModelIdWithProvider(this.customProvider, raw);
    this.modelService.addQuickModelById(this.customProvider, raw);
    this.customModelInput = '';
    this.showCustomPopover.set(false);
    this.modelIdChange.emit(normalized);
  }
}
