import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

export type UiAlertTone = 'info' | 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

@Component({
  selector: 'app-ui-alert-callout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  styles: [`
    .m3-ac-wrap {
      width: 100%;
      border-radius: var(--ds-radius-lg);
      border: none;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
    }
    .m3-ac-wrap--compact {
      padding: 10px 12px;
    }
    .m3-ac-wrap--info { background-color: var(--ds-info-soft); color: var(--ds-info-text); }
    .m3-ac-wrap--success { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .m3-ac-wrap--warning { background-color: var(--ds-warning-soft); color: var(--ds-warning-text); }
    .m3-ac-wrap--danger { background-color: var(--ds-danger-soft); color: var(--ds-danger-text); }
    .m3-ac-wrap--accent { background-color: var(--ds-accent-soft); color: var(--ds-accent-text); }
    .m3-ac-wrap--neutral { background-color: var(--ds-bg-elevated); color: var(--ds-text-secondary); }

    .m3-ac-icon {
      flex-shrink: 0;
      margin-top: 1px;
    }
    .m3-ac-icon mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      line-height: 18px;
    }
    .m3-ac-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .m3-ac-title {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      line-height: 1.35;
    }
    .m3-ac-desc {
      margin: 0;
      font-size: 0.78125rem;
      line-height: 1.5;
    }
    .m3-ac-slot {
      font-size: 0.78125rem;
      line-height: 1.5;
    }
    .m3-ac-slot:empty {
      display: none;
    }
    .m3-ac-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .m3-ac-dismiss {
      padding: 4px;
      border-radius: var(--ds-radius-sm);
      border: none;
      background: transparent;
      color: var(--ds-text-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .m3-ac-dismiss:hover {
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-surface);
    }
    .m3-ac-dismiss mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      line-height: 16px;
    }
  `],
  template: `
    <div [class]="bannerClasses()" role="status">
      <div class="m3-ac-icon">
        <ng-content select="[callout-icon]"></ng-content>
        @if (!hasCustomIcon()) {
          <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">{{ iconName() }}</mat-icon>
        }
      </div>

      <div class="m3-ac-body">
        @if (title()) {
          <div class="m3-ac-title">{{ title() }}</div>
        }
        @if (description()) {
          <p class="m3-ac-desc">{{ description() }}</p>
        }
        <div class="m3-ac-slot">
          <ng-content></ng-content>
        </div>
      </div>

      <div class="m3-ac-actions">
        <ng-content select="[callout-actions]"></ng-content>
        @if (dismissible()) {
          <button
            type="button"
            (click)="dismiss.emit()"
            class="ds-focus-ring m3-ac-dismiss"
            title="Dismiss notice"
            aria-label="Dismiss notice"
          >
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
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

  readonly bannerClasses = computed(() =>
    ['m3-ac-wrap', `m3-ac-wrap--${this.tone()}`, this.compact() ? 'm3-ac-wrap--compact' : '']
      .filter(Boolean)
      .join(' ')
  );

  readonly iconName = computed(() => {
    switch (this.tone()) {
      case 'success':
        return 'check_circle';
      case 'warning':
        return 'warning';
      case 'danger':
        return 'cancel';
      default:
        return 'info';
    }
  });
}
