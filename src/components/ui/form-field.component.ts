import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-ui-form-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  styles: [`
    .m3-ff-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .m3-ff-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .m3-ff-label {
      font-size: 0.78125rem;
      font-weight: 600;
      color: var(--ds-text-secondary);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      user-select: none;
    }
    .m3-ff-req {
      color: var(--ds-danger-text);
    }
    .m3-ff-opt {
      font-size: 0.6875rem;
      font-weight: 400;
      color: var(--ds-text-muted);
    }
    .m3-ff-meta-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .m3-ff-meta {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      font-family: var(--eloqui-font-mono);
      font-variant-numeric: tabular-nums;
    }
    .m3-ff-error {
      margin: 0;
      font-size: 0.71875rem;
      color: var(--ds-danger-text);
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .m3-ff-error mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
      line-height: 14px;
      flex-shrink: 0;
    }
    .m3-ff-hint {
      margin: 0;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      line-height: 1.4;
    }
  `],
  template: `
    <div class="m3-ff-wrap">
      @if (label() || optional() || metaText()) {
        <div class="m3-ff-header">
          @if (label()) {
            <label [attr.for]="forId() || null" class="m3-ff-label">
              <span>{{ label() }}</span>
              @if (required()) {
                <span class="m3-ff-req" aria-hidden="true">*</span>
              }
              @if (optional()) {
                <span class="m3-ff-opt">(Optional)</span>
              }
            </label>
          }
          <div class="m3-ff-meta-group">
            @if (metaText()) {
              <span class="m3-ff-meta">{{ metaText() }}</span>
            }
            <ng-content select="[labelAction]"></ng-content>
          </div>
        </div>
      }

      <ng-content></ng-content>

      @if (error()) {
        <p class="m3-ff-error" role="alert">
          <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">error_outline</mat-icon>
          <span>{{ error() }}</span>
        </p>
      } @else if (hint()) {
        <p class="m3-ff-hint">{{ hint() }}</p>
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
