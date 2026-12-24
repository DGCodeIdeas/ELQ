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

@Component({
  selector: 'app-ui-textarea',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TextareaComponent),
      multi: true
    }
  ],
  styles: [`
    .m3-ta-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .m3-ta-field {
      width: 100%;
      padding: 9px 12px;
      font-size: 0.8125rem;
      line-height: 1.55;
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-subtle);
      border: none;
      border-radius: var(--ds-radius-md);
      outline: none;
      font-family: var(--eloqui-font-ui);
      transition: box-shadow 140ms ease, background-color 140ms ease;
    }
    .m3-ta-field::placeholder {
      color: var(--ds-text-muted);
    }
    .m3-ta-field:focus {
      background-color: var(--ds-bg-elevated);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-ta-field--invalid {
      background-color: var(--ds-danger-soft);
    }
    .m3-ta-field--invalid:focus {
      background-color: var(--ds-danger-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .m3-ta-field:disabled {
      background-color: var(--ds-bg-subtle);
      opacity: 0.6;
      cursor: not-allowed;
    }
    .m3-ta-field--mono {
      font-family: var(--eloqui-font-mono);
    }
    .m3-ta-field--resize-none { resize: none; }
    .m3-ta-field--resize-vertical { resize: vertical; }
    .m3-ta-count {
      display: flex;
      justify-content: flex-end;
      font-size: 0.6875rem;
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--ds-text-muted);
    }
    .m3-ta-count--max {
      color: var(--ds-danger-text);
    }
    @media (max-width: 640px) {
      .m3-ta-field {
        font-size: 16px;
        padding: 12px;
      }
    }
  `],
  template: `
    <div class="m3-ta-wrap">
      <textarea
        [id]="inputId() || null"
        [rows]="rows()"
        [value]="internalValue()"
        [placeholder]="placeholder()"
        [disabled]="isDisabled()"
        [readOnly]="readonly()"
        [attr.maxlength]="maxLength() ?? null"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-invalid]="invalid() ? 'true' : null"
        [class]="textareaClasses()"
        (input)="onInput($event)"
        (blur)="onBlur()"
      ></textarea>

      @if (showCount()) {
        <div class="m3-ta-count">
          @if (maxLength()) {
            <span [class.m3-ta-count--max]="internalValue().length >= (maxLength() || 0)">
              {{ internalValue().length }} / {{ maxLength() }}
            </span>
          } @else {
            <span>{{ internalValue().length }} chars</span>
          }
        </div>
      }
    </div>
  `
})
export class TextareaComponent implements ControlValueAccessor {
  inputId = input<string>('');
  placeholder = input<string>('');
  rows = input<number>(3);
  maxLength = input<number | null>(null);
  showCount = input<boolean>(false);
  monospace = input<boolean>(false);
  invalid = input<boolean>(false);
  disabled = input<boolean>(false);
  readonly = input<boolean>(false);
  resize = input<'none' | 'vertical'>('vertical');
  ariaLabel = input<string>('');
  value = input<string>('');

  @Output() valueChange = new EventEmitter<string>();

  readonly internalValue = signal<string>('');
  readonly cvaDisabled = signal<boolean>(false);

  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};

  readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());

  readonly textareaClasses = computed(() =>
    [
      'm3-ta-field',
      this.invalid() ? 'm3-ta-field--invalid' : '',
      this.monospace() ? 'm3-ta-field--mono' : '',
      `m3-ta-field--resize-${this.resize()}`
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
    const next = (event.target as HTMLTextAreaElement).value;
    this.internalValue.set(next);
    this.onChange(next);
    this.valueChange.emit(next);
  }

  onBlur() {
    this.onTouched();
  }
}
