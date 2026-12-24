import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface UiSegmentedTab {
  id: string;
  label: string;
  badge?: string | number;
  disabled?: boolean;
  title?: string;
}

@Component({
  selector: 'app-ui-segmented-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  styles: [`
    .m3-seg-track {
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-subtle);
      border: none;
    }
    .m3-seg-track--full {
      display: flex;
      width: 100%;
    }
    .m3-seg-track--inline {
      display: inline-flex;
      max-width: 100%;
      overflow-x: auto;
    }
    .m3-seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border-radius: var(--ds-radius-md);
      border: none;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
      background-color: transparent;
      color: var(--ds-text-secondary);
      font-weight: 500;
    }
    .m3-seg-btn:hover:not(:disabled):not(.m3-seg-btn--active) {
      color: var(--ds-text-primary);
      background-color: rgba(255, 255, 255, 0.45);
    }
    :host-context(.dark) .m3-seg-btn:hover:not(:disabled):not(.m3-seg-btn--active) {
      background-color: rgba(255, 255, 255, 0.06);
    }
    .m3-seg-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .m3-seg-btn--full { flex: 1 1 0%; min-width: 0; }
    .m3-seg-btn--shrink { flex-shrink: 0; }
    .m3-seg-btn--sm { height: 30px; padding: 0 8px; font-size: 0.71875rem; }
    .m3-seg-btn--md { height: 34px; padding: 0 12px; font-size: 0.78125rem; }
    .m3-seg-btn--active {
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      font-weight: 600;
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-seg-label {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .m3-seg-count {
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      font-size: 0.65625rem;
      color: var(--ds-text-muted);
    }
    .m3-seg-btn--active .m3-seg-count {
      color: var(--ds-accent-text);
    }
    @media (max-width: 900px) {
      .m3-seg-track--full,
      .m3-seg-track--inline {
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scroll-snap-type: x proximity;
        scrollbar-width: none;
      }
      .m3-seg-track--full::-webkit-scrollbar,
      .m3-seg-track--inline::-webkit-scrollbar {
        display: none;
      }
      .m3-seg-btn {
        scroll-snap-align: start;
      }
    }
    @media (max-width: 640px) {
      .m3-seg-btn--full {
        flex: 1 0 auto;
      }
      .m3-seg-btn--md,
      .m3-seg-btn--sm {
        min-height: 44px;
        padding: 0 14px;
      }
    }
  `],
  template: `
    <div
      [class]="trackClasses()"
      role="tablist"
      [attr.aria-label]="ariaLabel() || 'View switcher'"
    >
      @for (tab of tabs(); track tab.id) {
        <button
          type="button"
          role="tab"
          [disabled]="tab.disabled"
          [title]="tab.title || ''"
          [attr.aria-selected]="activeId() === tab.id"
          (click)="selectTab(tab)"
          [class]="tabClasses(tab)"
        >
          <span class="m3-seg-label">{{ tab.label }}</span>
          @if (tab.badge !== undefined && tab.badge !== null && tab.badge !== '') {
            <span class="m3-seg-count">({{ tab.badge }})</span>
          }
        </button>
      }
    </div>
  `
})
export class SegmentedTabsComponent {
  tabs = input.required<UiSegmentedTab[]>();
  activeId = input.required<string>();
  size = input<'sm' | 'md'>('md');
  fullWidth = input<boolean>(false);
  ariaLabel = input<string>('');

  @Output() activeIdChange = new EventEmitter<string>();

  readonly trackClasses = computed(() =>
    this.fullWidth()
      ? 'm3-seg-track m3-seg-track--full'
      : 'm3-seg-track m3-seg-track--inline no-scrollbar'
  );

  tabClasses(tab: UiSegmentedTab): string {
    const isActive = this.activeId() === tab.id;
    return [
      'ds-focus-ring',
      'm3-seg-btn',
      this.fullWidth() ? 'm3-seg-btn--full' : 'm3-seg-btn--shrink',
      `m3-seg-btn--${this.size()}`,
      isActive ? 'm3-seg-btn--active' : ''
    ]
      .filter(Boolean)
      .join(' ');
  }

  selectTab(tab: UiSegmentedTab) {
    if (!tab.disabled && tab.id !== this.activeId()) {
      this.activeIdChange.emit(tab.id);
    }
  }
}
