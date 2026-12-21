import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild, computed, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { DesignSystemService } from '../../services/design-system.service';

export type UiModalHeaderTone = 'default' | 'elevated' | 'subtle' | 'accent';
export type UiModalMaxWidth = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | '5xl';
export type UiModalBodyPadding = 'none' | 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-ui-modal-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, MatButtonModule],
  styles: [`
    .m3-ui-mh {
      padding: 16px 22px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-shrink: 0;
      border-bottom: none;
    }
    .m3-ui-mh--default { background-color: var(--ds-bg-surface); }
    .m3-ui-mh--elevated { background-color: var(--ds-bg-elevated); }
    .m3-ui-mh--subtle { background-color: var(--ds-bg-subtle); }
    .m3-ui-mh--accent {
      background-color: var(--ds-accent-soft);
    }
    .m3-ui-mh-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .m3-ui-mh-icon {
      flex-shrink: 0;
    }
    .m3-ui-mh-icon:empty {
      display: none;
    }
    .m3-ui-mh-text {
      min-width: 0;
    }
    .m3-ui-mh-eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ds-accent-text);
      margin-bottom: 2px;
    }
    .m3-ui-mh-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.3;
      color: var(--ds-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .m3-ui-mh-subtitle {
      margin: 2px 0 0;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .m3-ui-mh-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
  `],
  template: `
    <div [class]="headerClasses()">
      <div class="m3-ui-mh-left">
        <div class="m3-ui-mh-icon">
          <ng-content select="[modal-icon]"></ng-content>
        </div>
        <div class="m3-ui-mh-text">
          @if (eyebrow()) {
            <span class="m3-ui-mh-eyebrow">{{ eyebrow() }}</span>
          }
          @if (title()) {
            <h2 class="m3-ui-mh-title">{{ title() }}</h2>
          }
          @if (subtitle()) {
            <p class="m3-ui-mh-subtitle">{{ subtitle() }}</p>
          }
          <ng-content></ng-content>
        </div>
      </div>

      <div class="m3-ui-mh-actions">
        <ng-content select="[modal-header-actions]"></ng-content>
        @if (showClose()) {
          <button
            mat-icon-button
            type="button"
            (click)="close.emit()"
            title="Close modal (Esc)"
            aria-label="Close modal"
          >
            <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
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

  readonly headerClasses = computed(() => `m3-ui-mh m3-ui-mh--${this.tone()}`);
}

@Component({
  selector: 'app-ui-modal-footer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  styles: [`
    .m3-ui-mf {
      padding: 14px 22px;
      border-top: none;
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
      flex-wrap: wrap;
    }
    .m3-ui-mf--between { justify-content: space-between; }
    .m3-ui-mf--end { justify-content: flex-end; }
    .m3-ui-mf--start { justify-content: flex-start; }

    .m3-ui-mf--elevated { background-color: var(--ds-bg-elevated); }
    .m3-ui-mf--surface { background-color: var(--ds-bg-surface); }
    .m3-ui-mf--subtle { background-color: var(--ds-bg-subtle); }

    .m3-ui-mf-start {
      font-size: 0.75rem;
      color: var(--ds-text-muted);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .m3-ui-mf-start:empty {
      display: none;
    }
    .m3-ui-mf-end {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }
    @media (max-width: 640px) {
      .m3-ui-mf {
        flex-direction: column;
        align-items: stretch;
        padding-bottom: max(14px, env(safe-area-inset-bottom));
      }
      .m3-ui-mf-end {
        justify-content: flex-end;
      }
    }
  `],
  template: `
    <div [class]="footerClasses()">
      <div class="m3-ui-mf-start">
        <ng-content select="[footer-start]"></ng-content>
      </div>
      <div class="m3-ui-mf-end">
        <ng-content></ng-content>
      </div>
    </div>
  `
})
export class ModalFooterComponent {
  align = input<'between' | 'end' | 'start'>('between');
  tone = input<'elevated' | 'surface' | 'subtle'>('elevated');

  readonly footerClasses = computed(
    () => `m3-ui-mf m3-ui-mf--${this.align()} m3-ui-mf--${this.tone()}`
  );
}

@Component({
  selector: 'app-ui-modal-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  host: {
    '(document:keydown.escape)': 'onEscape($event)'
  },
  styles: [`
    .m3-ui-ms-root {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
    }
    .m3-ui-ms-backdrop {
      position: fixed;
      inset: 0;
      background-color: rgba(20, 19, 17, 0.56);
      -webkit-backdrop-filter: blur(4px);
      backdrop-filter: blur(4px);
    }
    .m3-ui-ms-dialog {
      position: relative;
      z-index: 1;
      width: 100%;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      border-radius: var(--ds-radius-xl);
      box-shadow: var(--ds-shadow-modal);
      border: none;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      max-height: 92dvh;
    }
    .m3-ui-ms-handle {
      display: none;
    }
    .m3-ui-ms-w-sm { max-width: 24rem; }
    .m3-ui-ms-w-md { max-width: 28rem; }
    .m3-ui-ms-w-lg { max-width: 34rem; }
    .m3-ui-ms-w-xl { max-width: 40rem; }
    .m3-ui-ms-w-2xl { max-width: 46rem; }
    .m3-ui-ms-w-4xl { max-width: 58rem; }
    .m3-ui-ms-w-5xl { max-width: 66rem; }

    .m3-ui-ms-body {
      overflow-y: auto;
      flex: 1 1 auto;
      background-color: var(--ds-bg-surface);
    }
    .m3-ui-ms-pad-none { padding: 0; }
    .m3-ui-ms-pad-sm { padding: 16px; }
    .m3-ui-ms-pad-md { padding: 20px 22px; }
    .m3-ui-ms-pad-lg { padding: 24px 28px; }

    @media (max-width: 640px) {
      /* Bottom Sheet Mode (Default) */
      .m3-ui-ms-root--bottom_sheet {
        align-items: flex-end;
        padding: 0;
      }
      .m3-ui-ms-dialog--bottom_sheet {
        border-radius: var(--ds-radius-xl) var(--ds-radius-xl) 0 0;
        border-bottom: none;
        border-left: none;
        border-right: none;
        max-height: 88dvh;
        max-width: 100% !important;
        width: 100%;
        animation: m3SlideUp 200ms cubic-bezier(0.16, 1, 0.3, 1);
      }
      .m3-ui-ms-handle--bottom_sheet {
        display: block;
        width: 40px;
        height: 5px;
        border-radius: 999px;
        background-color: var(--ds-text-muted);
        margin: 10px auto 4px;
        cursor: pointer;
        opacity: 0.36;
        flex-shrink: 0;
      }

      /* Fullscreen Mode */
      .m3-ui-ms-root--fullscreen {
        align-items: stretch;
        padding: 0;
      }
      .m3-ui-ms-dialog--fullscreen {
        border-radius: 0;
        border: none;
        height: 100dvh;
        max-height: 100dvh;
        max-width: 100vw !important;
        width: 100vw;
        animation: m3FadeIn 160ms ease-out;
      }

      /* Centered Dialog Mode */
      .m3-ui-ms-root--centered {
        align-items: center;
        justify-content: center;
        padding: 12px;
      }
      .m3-ui-ms-dialog--centered {
        border-radius: var(--ds-radius-lg);
        max-height: 86dvh;
        max-width: 100% !important;
        width: 100%;
      }
    }

    @keyframes m3SlideUp {
      from { transform: translateY(36px); opacity: 0.88; }
      to { transform: translateY(0); opacity: 1; }
    }
    @keyframes m3FadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
  `],
  template: `
    <div
      #modalRoot
      [class]="rootClasses()"
      [style.zIndex]="resolvedZIndex()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="ariaLabel() || null"
    >
      <div class="m3-ui-ms-backdrop" (click)="onBackdropClick()"></div>

      <div [class]="dialogClasses()">
        <div
          [class]="handleClasses()"
          (click)="close.emit()"
          title="Dismiss sheet"
          aria-label="Dismiss sheet"
        ></div>

        <ng-content select="app-ui-modal-header, [modal-header]"></ng-content>

        <div [class]="bodyClasses()">
          <ng-content></ng-content>
        </div>

        <ng-content select="app-ui-modal-footer, [modal-footer]"></ng-content>
      </div>
    </div>
  `
})
export class ModalShellComponent implements AfterViewInit, OnDestroy {
  designSystemService = inject(DesignSystemService, { optional: true });

  @ViewChild('modalRoot') modalRootEl?: ElementRef<HTMLDivElement>;

  maxWidth = input<UiModalMaxWidth>('lg');
  bodyPadding = input<UiModalBodyPadding>('md');
  closeOnBackdrop = input<boolean>(true);
  closeOnEscape = input<boolean>(true);
  zIndexClass = input<string>('z-[100]');
  ariaLabel = input<string>('');
  bodyClass = input<string>('');

  @Output() close = new EventEmitter<void>();

  readonly mobileStyle = computed(() => this.designSystemService?.mobileModalStyle() || 'bottom_sheet');

  readonly resolvedZIndex = computed(() => {
    const raw = this.zIndexClass() || '';
    const match = raw.match(/\d+/);
    return match ? Number(match[0]) : 100;
  });

  readonly rootClasses = computed(() => `m3-ui-ms-root m3-ui-ms-root--${this.mobileStyle()}`);

  readonly dialogClasses = computed(() =>
    `m3-ui-ms-dialog m3-ui-ms-w-${this.maxWidth()} m3-ui-ms-dialog--${this.mobileStyle()}`
  );

  readonly handleClasses = computed(() =>
    `m3-ui-ms-handle m3-ui-ms-handle--${this.mobileStyle()}`
  );

  readonly bodyClasses = computed(() =>
    ['m3-ui-ms-body', 'custom-scrollbar', `m3-ui-ms-pad-${this.bodyPadding()}`, this.bodyClass()]
      .filter(Boolean)
      .join(' ')
  );

  ngAfterViewInit() {
    if (typeof document !== 'undefined' && this.modalRootEl?.nativeElement) {
      const el = this.modalRootEl.nativeElement;
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
    }
  }

  ngOnDestroy() {
    if (this.modalRootEl?.nativeElement?.parentElement === document.body) {
      this.modalRootEl.nativeElement.remove();
    }
  }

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
