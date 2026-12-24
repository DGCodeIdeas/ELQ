import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

export type UiButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'subtle' | 'danger' | 'success';
export type UiButtonSize = 'xs' | 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatProgressSpinnerModule],
  host: {
    '[class.ui-btn-host-block]': 'fullWidth()',
    '[class.ui-btn-host-inline]': '!fullWidth()',
    '[class.ui-btn-host-disabled]': 'disabled() || loading()'
  },
  styles: [`
    :host.ui-btn-host-block {
      display: block;
      width: 100%;
    }
    :host.ui-btn-host-inline {
      display: inline-flex;
    }
    :host.ui-btn-host-disabled {
      pointer-events: none;
    }

    .m3-ui-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-family: var(--eloqui-font-ui);
      font-weight: 600;
      white-space: nowrap;
      user-select: none;
      border-radius: var(--ds-radius-md);
      border: none;
      outline: none;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
      text-decoration: none;
    }

    .m3-ui-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .m3-ui-btn--full {
      width: 100%;
    }

    /* Sizes */
    .m3-ui-btn--xs { height: 28px; padding: 0 10px; font-size: 0.6875rem; font-weight: 500; }
    .m3-ui-btn--sm { height: 34px; padding: 0 12px; font-size: 0.75rem; font-weight: 500; }
    .m3-ui-btn--md { height: 40px; padding: 0 16px; font-size: 0.8125rem; }
    .m3-ui-btn--lg { height: 44px; padding: 0 20px; font-size: 0.875rem; }

    .m3-ui-btn--icon-xs { height: 28px; width: 28px; padding: 0; font-size: 0.75rem; }
    .m3-ui-btn--icon-sm { height: 34px; width: 34px; padding: 0; font-size: 0.75rem; }
    .m3-ui-btn--icon-md { height: 40px; width: 40px; padding: 0; font-size: 0.875rem; }
    .m3-ui-btn--icon-lg { height: 44px; width: 44px; padding: 0; font-size: 0.875rem; }

    /* M3 Variants (Borderless Tonal Surfaces) */
    .m3-ui-btn--primary {
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-ui-btn--primary:hover:not(:disabled) {
      background-color: var(--ds-accent-hover);
    }

    .m3-ui-btn--secondary {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-ui-btn--secondary:hover:not(:disabled) {
      background-color: var(--ds-bg-hover);
    }
    .m3-ui-btn--secondary.m3-ui-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }

    .m3-ui-btn--outline {
      background-color: var(--ds-bg-elevated);
      color: var(--ds-text-primary);
    }
    .m3-ui-btn--outline:hover:not(:disabled) {
      background-color: var(--ds-bg-subtle);
    }
    .m3-ui-btn--outline.m3-ui-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }

    .m3-ui-btn--ghost {
      background-color: transparent;
      color: var(--ds-text-secondary);
    }
    .m3-ui-btn--ghost:hover:not(:disabled) {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .m3-ui-btn--ghost.m3-ui-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }

    .m3-ui-btn--subtle {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
    }
    .m3-ui-btn--subtle:hover:not(:disabled) {
      background-color: var(--ds-bg-hover);
    }
    .m3-ui-btn--subtle.m3-ui-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
    }

    .m3-ui-btn--danger {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
    }
    .m3-ui-btn--danger:hover:not(:disabled) {
      filter: brightness(0.96);
    }

    .m3-ui-btn--success {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
    }
    .m3-ui-btn--success:hover:not(:disabled) {
      filter: brightness(0.96);
    }

    @media (max-width: 640px) {
      .m3-ui-btn--sm,
      .m3-ui-btn--md,
      .m3-ui-btn--lg {
        min-height: 44px;
      }
      .m3-ui-btn--xs {
        min-height: 38px;
        padding: 0 12px;
      }
      .m3-ui-btn--icon-sm,
      .m3-ui-btn--icon-md,
      .m3-ui-btn--icon-lg {
        min-width: 44px;
        min-height: 44px;
      }
      .m3-ui-btn--icon-xs {
        min-width: 38px;
        min-height: 38px;
      }
    }
  `],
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
        <mat-spinner [diameter]="spinnerSize()" strokeWidth="2.5"></mat-spinner>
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

  readonly spinnerSize = computed(() => {
    switch (this.size()) {
      case 'xs':
        return 12;
      case 'sm':
        return 14;
      case 'lg':
        return 18;
      default:
        return 15;
    }
  });

  readonly buttonClasses = computed(() => {
    const sizeCls = this.iconOnly()
      ? `m3-ui-btn--icon-${this.size()}`
      : `m3-ui-btn--${this.size()}`;
    return [
      'ds-focus-ring',
      'm3-ui-btn',
      sizeCls,
      `m3-ui-btn--${this.variant()}`,
      this.fullWidth() ? 'm3-ui-btn--full' : '',
      this.active() ? 'm3-ui-btn--active' : '',
      this.btnClass()
    ]
      .filter(Boolean)
      .join(' ');
  });
}
