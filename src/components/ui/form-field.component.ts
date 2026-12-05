import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-ui-form-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col gap-1.5 w-full">
      @if (label() || optional() || metaText()) {
        <div class="flex items-center justify-between gap-2">
          @if (label()) {
            <label
              [attr.for]="forId() || null"
              class="text-xs font-semibold text-ink-secondary flex items-center gap-1 select-none"
            >
              <span>{{ label() }}</span>
              @if (required()) {
                <span class="text-status-danger-text" aria-hidden="true">*</span>
              }
              @if (optional()) {
                <span class="text-[11px] font-normal text-ink-muted">(Optional)</span>
              }
            </label>
          }
          <div class="flex items-center gap-2 shrink-0">
            @if (metaText()) {
              <span class="text-[11px] text-ink-muted font-mono tabular-nums">{{ metaText() }}</span>
            }
            <ng-content select="[labelAction]"></ng-content>
          </div>
        </div>
      }

      <ng-content></ng-content>

      @if (error()) {
        <p class="text-[11px] text-status-danger-text font-medium flex items-center gap-1.5" role="alert">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="shrink-0"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{{ error() }}</span>
        </p>
      } @else if (hint()) {
        <p class="text-[11px] text-ink-muted leading-snug">{{ hint() }}</p>
      }
    </div>
  `
})
export class FormFieldComponent {
  label = input<string>('');
  forId = input<string>('');
  hint = input<string>('');
  error = input<string>('');
  metaText = input<string>('');
  required = input<boolean>(false);
  optional = input<boolean>(false);
}
