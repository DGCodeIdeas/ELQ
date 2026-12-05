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

export type UiInputSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputComponent),
      multi: true
    }
  ],
  template: `
    <div [class]="wrapperClasses()">
      <div class="shrink-0 text-ink-muted flex items-center empty:hidden">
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

      <div class="flex items-center gap-1 shrink-0">
        @if (showClear() && internalValue().length > 0 && !isDisabled() && !readonly()) {
          <button
            type="button"
            (click)="clearValue()"
            class="ds-focus-ring p-1 rounded-ds-sm text-ink-muted hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            title="Clear value"
            aria-label="Clear value"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        }

        @if (type() === 'password' && showPasswordToggle()) {
          <button
            type="button"
            (click)="togglePasswordVisibility()"
            class="ds-focus-ring p-1 rounded-ds-sm text-ink-muted hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            [title]="revealPassword() ? 'Hide secret' : 'Reveal secret'"
            [attr.aria-label]="revealPassword() ? 'Hide secret' : 'Reveal secret'"
          >
            @if (revealPassword()) {
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                <line x1="2" x2="22" y1="2" y2="22" />
              </svg>
            } @else {
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            }
          </button>
        }

        <div class="shrink-0 text-ink-muted flex items-center empty:hidden">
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

  readonly wrapperClasses = computed(() => {
    const sizeMap: Record<UiInputSize, string> = {
      sm: 'h-8 px-2.5 text-xs',
      md: 'h-10 px-3 text-xs',
      lg: 'h-11 px-3.5 text-sm'
    };

    const borderState = this.invalid()
      ? 'border-status-danger focus-within:border-status-danger focus-within:ring-1 focus-within:ring-status-danger/30'
      : 'border-hairline-strong focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/25';

    const bgState = this.isDisabled()
      ? 'bg-subtle opacity-60 cursor-not-allowed'
      : this.readonly()
        ? 'bg-subtle'
        : 'bg-surface';

    return [
      'w-full flex items-center gap-2 rounded-ds-md border transition-colors duration-150 shadow-ds-xs',
      sizeMap[this.size()],
      borderState,
      bgState
    ].join(' ');
  });

  readonly inputClasses = computed(() => {
    const mono = this.monospace() ? 'font-mono' : 'font-sans';
    const sel = this.selectAllOnFocus() ? 'select-all' : '';
    return `w-full h-full bg-transparent text-ink placeholder:text-ink-muted outline-none min-w-0 disabled:cursor-not-allowed ${mono} ${sel}`.trim();
  });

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
