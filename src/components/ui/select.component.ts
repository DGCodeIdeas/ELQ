import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Output,
  ViewChild,
  computed,
  effect,
  forwardRef,
  input,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface UiSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type UiSelectSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectComponent),
      multi: true
    }
  ],
  template: `
    <div class="relative w-full">
      <select
        #nativeSelect
        [id]="selectId() || null"
        [value]="internalValue()"
        [disabled]="isDisabled()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-invalid]="invalid() ? 'true' : null"
        [class]="selectClasses()"
        (change)="onSelectChange($event)"
        (blur)="onBlur()"
      >
        @if (placeholder()) {
          <option value="" disabled [selected]="!internalValue()">{{ placeholder() }}</option>
        }
        @if (options().length > 0) {
          @for (opt of options(); track opt.value) {
            <option [value]="opt.value" [disabled]="opt.disabled" [selected]="internalValue() === opt.value">
              {{ opt.label }}
            </option>
          }
        } @else {
          <ng-content></ng-content>
        }
      </select>

      <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-ink-muted">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  `
})
export class SelectComponent implements ControlValueAccessor, AfterViewInit {
  @ViewChild('nativeSelect') nativeSelect?: ElementRef<HTMLSelectElement>;

  selectId = input<string>('');
  options = input<UiSelectOption[]>([]);
  placeholder = input<string>('');
  size = input<UiSelectSize>('md');
  invalid = input<boolean>(false);
  disabled = input<boolean>(false);
  ariaLabel = input<string>('');
  value = input<string>('');

  @Output() valueChange = new EventEmitter<string>();

  readonly internalValue = signal<string>('');
  readonly cvaDisabled = signal<boolean>(false);

  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};

  readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());

  readonly selectClasses = computed(() => {
    const sizeMap: Record<UiSelectSize, string> = {
      sm: 'h-8 pl-2.5 pr-8 text-xs',
      md: 'h-10 pl-3 pr-9 text-xs font-medium',
      lg: 'h-11 pl-3.5 pr-9 text-sm font-medium'
    };

    const borderState = this.invalid()
      ? 'border-status-danger focus:border-status-danger focus:ring-1 focus:ring-status-danger/30'
      : 'border-hairline-strong focus:border-accent focus:ring-1 focus:ring-accent/25';

    const bgState = this.isDisabled() ? 'bg-subtle opacity-60 cursor-not-allowed' : 'bg-surface cursor-pointer';

    return [
      'w-full appearance-none text-ink rounded-ds-md border outline-none transition-colors duration-150 shadow-ds-xs',
      sizeMap[this.size()],
      borderState,
      bgState
    ].join(' ');
  });

  constructor() {
    effect(() => {
      const val = this.internalValue();
      const el = this.nativeSelect?.nativeElement;
      if (el && el.value !== val) {
        el.value = val;
      }
    });
  }

  ngAfterViewInit() {
    const el = this.nativeSelect?.nativeElement;
    if (el) {
      el.value = this.internalValue();
    }
  }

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

  onSelectChange(event: Event) {
    const next = (event.target as HTMLSelectElement).value;
    this.internalValue.set(next);
    this.onChange(next);
    this.valueChange.emit(next);
  }

  onBlur() {
    this.onTouched();
  }
}
