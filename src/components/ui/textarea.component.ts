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
  template: `
    <div class="w-full space-y-1">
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
        <div class="flex justify-end text-[11px] font-mono tabular-nums text-ink-muted">
          @if (maxLength()) {
            <span [class.text-status-danger-text]="internalValue().length >= (maxLength() || 0)">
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

  readonly textareaClasses = computed(() => {
    const borderState = this.invalid()
      ? 'border-status-danger focus:border-status-danger focus:ring-1 focus:ring-status-danger/30'
      : 'border-hairline-strong focus:border-accent focus:ring-1 focus:ring-accent/25';

    const bgState = this.isDisabled() ? 'bg-subtle opacity-60 cursor-not-allowed' : 'bg-surface';
    const font = this.monospace() ? 'font-mono' : 'font-sans';
    const resizeClass = this.resize() === 'none' ? 'resize-none' : 'resize-y';

    return [
      'w-full px-3 py-2 text-xs text-ink placeholder:text-ink-muted rounded-ds-md border outline-none transition-colors duration-150 shadow-ds-xs leading-relaxed',
      borderState,
      bgState,
      font,
      resizeClass
    ].join(' ');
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
    const next = (event.target as HTMLTextAreaElement).value;
    this.internalValue.set(next);
    this.onChange(next);
    this.valueChange.emit(next);
  }

  onBlur() {
    this.onTouched();
  }
}
