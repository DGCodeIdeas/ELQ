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
          <span class="truncate">{{ tab.label }}</span>
          @if (tab.badge !== undefined && tab.badge !== null && tab.badge !== '') {
            <span
              [class]="'text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded-ds-sm border ' +
                (activeId() === tab.id
                  ? 'bg-accent-soft text-accent-text border-accent-border'
                  : 'bg-surface/70 text-ink-muted border-hairline')"
            >
              {{ tab.badge }}
            </span>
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

  readonly trackClasses = computed(() => {
    const width = this.fullWidth() ? 'w-full flex' : 'inline-flex max-w-full overflow-x-auto no-scrollbar';
    return `${width} items-center gap-1 p-1 rounded-ds-lg bg-subtle border border-hairline`;
  });

  tabClasses(tab: UiSegmentedTab): string {
    const isActive = this.activeId() === tab.id;
    const flex = this.fullWidth() ? 'flex-1' : 'shrink-0';
    const pad = this.size() === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs';
    const state = isActive
      ? 'bg-surface text-ink font-semibold border-hairline shadow-ds-xs'
      : 'bg-transparent text-ink-secondary hover:text-ink hover:bg-surface/50 font-medium border-transparent';

    return [
      'ds-focus-ring inline-flex items-center justify-center gap-1.5 rounded-ds-md border whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
      flex,
      pad,
      state
    ].join(' ');
  }

  selectTab(tab: UiSegmentedTab) {
    if (!tab.disabled && tab.id !== this.activeId()) {
      this.activeIdChange.emit(tab.id);
    }
  }
}
