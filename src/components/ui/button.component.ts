import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'subtle' | 'danger' | 'success';
export type UiButtonSize = 'xs' | 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  host: {
    '[class]': 'hostWrapperClass()'
  },
  template: `
    <button
      [type]="type()"
      [disabled]="disabled() || loading()"
      [title]="title() || ''"
      [attr.aria-label]="ariaLabel() || null"
      [attr.aria-pressed]="pressed() !== null ? pressed() : null"
      [attr.aria-busy]="loading() ? 'true' : null"
      [class]="buttonClasses()"
    >
      @if (loading()) {
        <svg
          class="animate-spin shrink-0"
          [attr.width]="spinnerSize()"
          [attr.height]="spinnerSize()"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle>
          <path
            class="opacity-85"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          ></path>
        </svg>
      }
      <ng-content></ng-content>
    </button>
  `
})
export class ButtonComponent {
  variant = input<UiButtonVariant>('secondary');
  size = input<UiButtonSize>('md');
  type = input<'button' | 'submit' | 'reset'>('button');
  disabled = input<boolean>(false);
  loading = input<boolean>(false);
  fullWidth = input<boolean>(false);
  iconOnly = input<boolean>(false);
  active = input<boolean>(false);
  pressed = input<boolean | null>(null);
  title = input<string>('');
  ariaLabel = input<string>('');
  btnClass = input<string>('');

  readonly hostWrapperClass = computed(() => {
    const base = this.fullWidth() ? 'block w-full' : 'inline-flex';
    const disabledClass = this.disabled() || this.loading() ? 'pointer-events-none' : '';
    return `${base} ${disabledClass}`.trim();
  });

  readonly spinnerSize = computed(() => {
    switch (this.size()) {
      case 'xs':
        return 12;
      case 'sm':
        return 13;
      case 'lg':
        return 16;
      default:
        return 14;
    }
  });

  readonly buttonClasses = computed(() => {
    const base =
      'ds-focus-ring inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none rounded-ds-md border transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

    const width = this.fullWidth() ? 'w-full' : '';

    const sizeMap: Record<UiButtonSize, string> = this.iconOnly()
      ? {
          xs: 'h-7 w-7 text-xs',
          sm: 'h-8 w-8 text-xs',
          md: 'h-10 w-10 text-sm',
          lg: 'h-11 w-11 text-sm'
        }
      : {
          xs: 'h-7 px-2.5 text-[11px]',
          sm: 'h-8 px-3 text-xs',
          md: 'h-10 px-4 text-xs font-semibold',
          lg: 'h-11 px-5 text-sm font-semibold'
        };

    const isActive = this.active();

    const variantMap: Record<UiButtonVariant, string> = {
      primary:
        'bg-accent hover:bg-accent-hover text-accent-fg border-transparent shadow-ds-xs',
      secondary: isActive
        ? 'bg-accent-soft text-accent-text border-accent-border shadow-ds-xs'
        : 'bg-surface hover:bg-subtle text-ink border-hairline-strong shadow-ds-xs',
      outline: isActive
        ? 'bg-accent-soft text-accent-text border-accent'
        : 'bg-transparent hover:bg-subtle text-ink border-hairline-strong',
      ghost: isActive
        ? 'bg-accent-soft text-accent-text border-transparent'
        : 'bg-transparent hover:bg-subtle text-ink-secondary hover:text-ink border-transparent',
      subtle: isActive
        ? 'bg-accent-soft text-accent-text border-accent-border'
        : 'bg-subtle hover:bg-hover text-ink border-hairline',
      danger:
        'bg-status-danger-soft hover:opacity-90 text-status-danger-text border-status-danger-border',
      success:
        'bg-status-success-soft hover:opacity-90 text-status-success-text border-status-success-border'
    };

    return [base, width, sizeMap[this.size()], variantMap[this.variant()], this.btnClass()]
      .filter(Boolean)
      .join(' ');
  });
}
