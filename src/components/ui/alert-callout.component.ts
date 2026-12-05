import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiAlertTone = 'info' | 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

@Component({
  selector: 'app-ui-alert-callout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div [class]="bannerClasses()" role="status">
      <div [class]="'shrink-0 mt-0.5 ' + iconColorClass()">
        <ng-content select="[callout-icon]"></ng-content>
        @if (!hasCustomIcon()) {
          @switch (tone()) {
            @case ('success') {
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            }
            @case ('warning') {
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            }
            @case ('danger') {
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            }
            @default {
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
            }
          }
        }
      </div>

      <div class="flex-1 min-w-0 space-y-1">
        @if (title()) {
          <div class="text-xs font-semibold text-ink leading-snug">{{ title() }}</div>
        }
        @if (description()) {
          <p [class]="'text-xs leading-relaxed ' + textToneClass()">{{ description() }}</p>
        }
        <div class="text-xs leading-relaxed empty:hidden">
          <ng-content></ng-content>
        </div>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <ng-content select="[callout-actions]"></ng-content>
        @if (dismissible()) {
          <button
            type="button"
            (click)="dismiss.emit()"
            class="ds-focus-ring p-1 rounded-ds-sm text-ink-muted hover:text-ink hover:bg-surface/60 transition-colors cursor-pointer"
            title="Dismiss notice"
            aria-label="Dismiss notice"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        }
      </div>
    </div>
  `
})
export class AlertCalloutComponent {
  tone = input<UiAlertTone>('info');
  title = input<string>('');
  description = input<string>('');
  dismissible = input<boolean>(false);
  compact = input<boolean>(false);
  hasCustomIcon = input<boolean>(false);

  @Output() dismiss = new EventEmitter<void>();

  readonly bannerClasses = computed(() => {
    const pad = this.compact() ? 'px-3 py-2.5' : 'p-3.5 sm:p-4';
    const toneMap: Record<UiAlertTone, string> = {
      info: 'bg-status-info-soft border-status-info-border',
      success: 'bg-status-success-soft border-status-success-border',
      warning: 'bg-status-warning-soft border-status-warning-border',
      danger: 'bg-status-danger-soft border-status-danger-border',
      accent: 'bg-accent-soft border-accent-border',
      neutral: 'bg-elevated border-hairline'
    };

    return `w-full rounded-ds-lg border flex items-start gap-3 ${pad} ${toneMap[this.tone()]}`;
  });

  readonly iconColorClass = computed(() => {
    switch (this.tone()) {
      case 'success':
        return 'text-status-success-text';
      case 'warning':
        return 'text-status-warning-text';
      case 'danger':
        return 'text-status-danger-text';
      case 'accent':
        return 'text-accent-text';
      case 'neutral':
        return 'text-ink-secondary';
      default:
        return 'text-status-info-text';
    }
  });

  readonly textToneClass = computed(() => {
    switch (this.tone()) {
      case 'success':
        return 'text-status-success-text';
      case 'warning':
        return 'text-status-warning-text';
      case 'danger':
        return 'text-status-danger-text';
      case 'accent':
        return 'text-accent-text';
      case 'neutral':
        return 'text-ink-secondary';
      default:
        return 'text-status-info-text';
    }
  });
}
