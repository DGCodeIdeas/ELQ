import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiModalHeaderTone = 'default' | 'elevated' | 'subtle' | 'accent';
export type UiModalMaxWidth = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | '5xl';
export type UiModalBodyPadding = 'none' | 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-modal-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div [class]="headerClasses()">
      <div class="flex items-center gap-3 min-w-0">
        <div class="shrink-0 empty:hidden">
          <ng-content select="[modal-icon]"></ng-content>
        </div>
        <div class="min-w-0">
          @if (eyebrow()) {
            <span class="block text-[10px] font-bold uppercase tracking-wider text-accent-text mb-0.5">
              {{ eyebrow() }}
            </span>
          }
          @if (title()) {
            <h2 class="text-base font-semibold text-ink tracking-tight truncate">{{ title() }}</h2>
          }
          @if (subtitle()) {
            <p class="text-xs text-ink-muted truncate mt-0.5">{{ subtitle() }}</p>
          }
          <ng-content></ng-content>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <ng-content select="[modal-header-actions]"></ng-content>
        @if (showClose()) {
          <button
            type="button"
            (click)="close.emit()"
            class="ds-focus-ring h-9 w-9 inline-flex items-center justify-center text-ink-muted hover:text-ink rounded-ds-md hover:bg-subtle transition-colors cursor-pointer"
            title="Close modal (Esc)"
            aria-label="Close modal"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        }
      </div>
    </div>
  `
})
export class ModalHeaderComponent {
  title = input<string>('');
  subtitle = input<string>('');
  eyebrow = input<string>('');
  tone = input<UiModalHeaderTone>('elevated');
  showClose = input<boolean>(true);

  @Output() close = new EventEmitter<void>();

  readonly headerClasses = computed(() => {
    const toneMap: Record<UiModalHeaderTone, string> = {
      default: 'bg-surface border-b border-hairline',
      elevated: 'bg-elevated border-b border-hairline',
      subtle: 'bg-subtle border-b border-hairline',
      accent: 'bg-accent-soft border-b border-accent-border'
    };

    return `px-5 sm:px-6 py-4 flex items-center justify-between gap-4 shrink-0 ${toneMap[this.tone()]}`;
  });
}

@Component({
  selector: 'app-ui-modal-footer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div [class]="footerClasses()">
      <div class="text-xs text-ink-muted flex items-center gap-2 empty:hidden">
        <ng-content select="[footer-start]"></ng-content>
      </div>
      <div class="flex items-center gap-2 justify-end flex-wrap">
        <ng-content></ng-content>
      </div>
    </div>
  `
})
export class ModalFooterComponent {
  align = input<'between' | 'end' | 'start'>('between');
  tone = input<'elevated' | 'surface' | 'subtle'>('elevated');

  readonly footerClasses = computed(() => {
    const alignMap = {
      between: 'justify-between',
      end: 'justify-end',
      start: 'justify-start'
    };
    const toneMap = {
      elevated: 'bg-elevated',
      surface: 'bg-surface',
      subtle: 'bg-subtle'
    };

    return `px-5 sm:px-6 py-3.5 border-t border-hairline flex flex-col sm:flex-row sm:items-center gap-3 shrink-0 ${alignMap[this.align()]} ${toneMap[this.tone()]}`;
  });
}

@Component({
  selector: 'app-ui-modal-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  host: {
    '(document:keydown.escape)': 'onEscape($event)'
  },
  template: `
    <div
      [class]="'fixed inset-0 flex items-center justify-center p-3 sm:p-4 ' + zIndexClass()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="ariaLabel() || null"
    >
      <!-- Backdrop -->
      <div
        class="fixed inset-0 bg-black/55 backdrop-blur-xs transition-opacity"
        (click)="onBackdropClick()"
      ></div>

      <!-- Dialog Frame -->
      <div [class]="dialogClasses()">
        <ng-content select="app-ui-modal-header, [modal-header]"></ng-content>

        <div [class]="bodyClasses()">
          <ng-content></ng-content>
        </div>

        <ng-content select="app-ui-modal-footer, [modal-footer]"></ng-content>
      </div>
    </div>
  `
})
export class ModalShellComponent {
  maxWidth = input<UiModalMaxWidth>('lg');
  bodyPadding = input<UiModalBodyPadding>('md');
  closeOnBackdrop = input<boolean>(true);
  closeOnEscape = input<boolean>(true);
  zIndexClass = input<string>('z-[100]');
  ariaLabel = input<string>('');
  bodyClass = input<string>('');

  @Output() close = new EventEmitter<void>();

  readonly dialogClasses = computed(() => {
    const widthMap: Record<UiModalMaxWidth, string> = {
      sm: 'max-w-sm',
      md: 'max-w-md',
      lg: 'max-w-lg',
      xl: 'max-w-xl',
      '2xl': 'max-w-2xl',
      '4xl': 'max-w-4xl',
      '5xl': 'max-w-5xl'
    };

    return [
      'relative w-full bg-surface text-ink rounded-ds-xl shadow-ds-modal border border-hairline overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200',
      widthMap[this.maxWidth()]
    ].join(' ');
  });

  readonly bodyClasses = computed(() => {
    const padMap: Record<UiModalBodyPadding, string> = {
      none: 'p-0',
      sm: 'p-4',
      md: 'p-5 sm:p-6',
      lg: 'p-6 sm:p-7'
    };

    return `overflow-y-auto flex-1 bg-canvas/40 ${padMap[this.bodyPadding()]} ${this.bodyClass()}`.trim();
  });

  onBackdropClick() {
    if (this.closeOnBackdrop()) {
      this.close.emit();
    }
  }

  onEscape(event: Event) {
    if (this.closeOnEscape()) {
      event.stopPropagation();
      this.close.emit();
    }
  }
}
