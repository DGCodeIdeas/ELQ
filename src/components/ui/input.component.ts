import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Output,
  computed,
  forwardRef,
  input,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

export type UiInputSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputComponent),
      multi: true
    }
  ],
  styles: [`
    .m3-in-wrap {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      transition: box-shadow 140ms ease, background-color 140ms ease;
    }
    .m3-in-wrap:focus-within {
      background-color: var(--ds-bg-elevated);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-in-wrap--invalid {
      background-color: var(--ds-danger-soft);
    }
    .m3-in-wrap--invalid:focus-within {
      background-color: var(--ds-danger-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-in-wrap--readonly {
      background-color: var(--ds-bg-subtle);
    }
    .m3-in-wrap--disabled {
      background-color: var(--ds-bg-subtle);
      opacity: 0.6;
      cursor: not-allowed;
    }
    .m3-in-sm { height: 34px; padding: 0 10px; font-size: 0.75rem; }
    .m3-in-md { height: 40px; padding: 0 12px; font-size: 0.8125rem; }
    .m3-in-lg { height: 44px; padding: 0 14px; font-size: 0.875rem; }

    .m3-in-slot {
      flex-shrink: 0;
      color: var(--ds-text-muted);
      display: flex;
      align-items: center;
    }
    .m3-in-slot:empty {
      display: none;
    }
    .m3-in-field {
      width: 100%;
      height: 100%;
      min-width: 0;
      background: transparent;
      border: none;
      outline: none;
      color: var(--ds-text-primary);
      font-family: var(--eloqui-font-ui);
    }
    .m3-in-field::placeholder {
      color: var(--ds-text-muted);
    }
    .m3-in-field:disabled {
      cursor: not-allowed;
    }
    .m3-in-field--mono {
      font-family: var(--eloqui-font-mono);
    }
    .m3-in-field--select-all {
      user-select: all;
    }
    .m3-in-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .m3-in-action-btn {
      padding: 4px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .m3-in-action-btn:hover {
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-subtle);
    }
    .m3-in-action-btn mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      line-height: 16px;
    }
    @media (max-width: 640px) {
      .m3-in-sm,
      .m3-in-md,
      .m3-in-lg {
        min-height: 44px;
        height: 44px;
      }
      .m3-in-field {
        font-size: 16px;
      }
      .m3-in-action-btn {
        min-width: 36px;
        min-height: 36px;
      }
    }
  `],
  template: `
    <div [class]="wrapperClasses()">
      <div class="m3-in-slot">
        <ng-content select="[prefix]"></ng-content>
      </div>

      <input
        [id]="inputId() || null"
        [type]="resolvedType()"
        [value]="internalValue()"
        [placeholder]="placeholder()"
        [disabled]="isDisabled()"
        [readOnly]="readonly()"
        [autocomplete]="autocomplete()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-invalid]="invalid() ? 'true' : null"
        [class]="inputClasses()"
        (input)="onInput($event)"
        (focus)="onFocus($event)"
        (blur)="onBlur()"
      />

      <div class="m3-in-actions">
        @if (showClear() && internalValue().length > 0 && !isDisabled() && !readonly()) {
          <button
            type="button"
            (click)="clearValue()"
            class="ds-focus-ring m3-in-action-btn"
            title="Clear value"
            aria-label="Clear value"
          >
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
          </button>
        }

        @if (type() === 'password' && showPasswordToggle()) {
          <button
            type="button"
            (click)="togglePasswordVisibility()"
            class="ds-focus-ring m3-in-action-btn"
            [title]="revealPassword() ? 'Hide secret' : 'Reveal secret'"
            [attr.aria-label]="revealPassword() ? 'Hide secret' : 'Reveal secret'"
          >
            <mat-icon fontSet="material-symbols-rounded">
              {{ revealPassword() ? 'visibility_off' : 'visibility' }}
            </mat-icon>
          </button>
        }

        <div class="m3-in-slot">
          <ng-content select="[suffix]"></ng-content>
        </div>
      </div>
    </div>
  `
})
export class InputComponent implements ControlValueAccessor {
  inputId = input<string>('');
  type = input<'text' | 'email' | 'password' | 'search' | 'url' | 'number'>('text');
  placeholder = input<string>('');
  size = input<UiInputSize>('md');
  monospace = input<boolean>(false);
  invalid = input<boolean>(false);
  disabled = input<boolean>(false);
  readonly = input<boolean>(false);
  selectAllOnFocus = input<boolean>(false);
  showClear = input<boolean>(false);
  showPasswordToggle = input<boolean>(true);
  autocomplete = input<string>('off');
  ariaLabel = input<string>('');
  value = input<string>('');

  @Output() valueChange = new EventEmitter<string>();

  readonly internalValue = signal<string>('');
  readonly cvaDisabled = signal<boolean>(false);
  readonly revealPassword = signal<boolean>(false);

  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};

  readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());

  readonly resolvedType = computed(() => {
    if (this.type() === 'password' && this.revealPassword()) {
      return 'text';
    }
    return this.type();
  });

  readonly wrapperClasses = computed(() =>
    [
      'm3-in-wrap',
      `m3-in-${this.size()}`,
      this.invalid() ? 'm3-in-wrap--invalid' : '',
      this.isDisabled() ? 'm3-in-wrap--disabled' : this.readonly() ? 'm3-in-wrap--readonly' : ''
    ]
      .filter(Boolean)
      .join(' ')
  );

  readonly inputClasses = computed(() =>
    [
      'm3-in-field',
      this.monospace() ? 'm3-in-field--mono' : '',
      this.selectAllOnFocus() ? 'm3-in-field--select-all' : ''
    ]
      .filter(Boolean)
      .join(' ')
  );

  ngOnChanges() {
    const v = this.value();
    if (v !== undefined && v !== this.internalValue()) {
      this.internalValue.set(v);
    }
  }

  writeValue(val: string | null): void {
    this.internalValue.set(val ?? '');
  }

  registerOnChange(fn: (val: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled.set(isDisabled);
  }

  onInput(event: Event) {
    const next = (event.target as HTMLInputElement).value;
    this.internalValue.set(next);
    this.onChange(next);
    this.valueChange.emit(next);
  }

  onFocus(event: FocusEvent) {
    if (this.selectAllOnFocus()) {
      (event.target as HTMLInputElement).select();
    }
  }

  onBlur() {
    this.onTouched();
  }

  clearValue() {
    this.internalValue.set('');
    this.onChange('');
    this.valueChange.emit('');
  }

  togglePasswordVisibility() {
    this.revealPassword.update((v) => !v);
  }
}
