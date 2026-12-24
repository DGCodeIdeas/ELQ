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
import { MatIconModule } from '@angular/material/icon';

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
  imports: [CommonModule, MatIconModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectComponent),
      multi: true
    }
  ],
  styles: [`
    .m3-sel-wrap {
      position: relative;
      width: 100%;
    }
    .m3-sel-native {
      width: 100%;
      appearance: none;
      -webkit-appearance: none;
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-subtle);
      border: none;
      border-radius: var(--ds-radius-md);
      outline: none;
      cursor: pointer;
      transition: box-shadow 140ms ease, background-color 140ms ease;
    }
    .m3-sel-native:focus {
      background-color: var(--ds-bg-elevated);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-sel-native--invalid {
      background-color: var(--ds-danger-soft);
    }
    .m3-sel-native--invalid:focus {
      background-color: var(--ds-danger-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-sel-native:disabled {
      background-color: var(--ds-bg-subtle);
      opacity: 0.6;
      cursor: not-allowed;
    }
    .m3-sel-sm { height: 34px; padding: 0 32px 0 10px; font-size: 0.75rem; }
    .m3-sel-md { height: 40px; padding: 0 36px 0 12px; font-size: 0.8125rem; font-weight: 500; }
    .m3-sel-lg { height: 44px; padding: 0 36px 0 14px; font-size: 0.875rem; font-weight: 500; }
    .m3-sel-chevron {
      pointer-events: none;
      position: absolute;
      top: 0;
      bottom: 0;
      right: 8px;
      display: flex;
      align-items: center;
      color: var(--ds-text-muted);
    }
    @media (max-width: 640px) {
      .m3-sel-sm,
      .m3-sel-md,
      .m3-sel-lg {
        height: 44px;
        min-height: 44px;
        font-size: 16px;
      }
    }
  `],
  template: `
    <div class="m3-sel-wrap">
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

      <div class="m3-sel-chevron" aria-hidden="true">
        <mat-icon fontSet="material-symbols-rounded">expand_more</mat-icon>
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

  readonly selectClasses = computed(() =>
    ['m3-sel-native', `m3-sel-${this.size()}`, this.invalid() ? 'm3-sel-native--invalid' : '']
      .filter(Boolean)
      .join(' ')
  );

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
