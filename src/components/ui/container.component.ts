import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiContainerSurface = 'canvas' | 'surface' | 'elevated' | 'subtle' | 'accent';
export type UiContainerPadding = 'none' | 'xs' | 'sm' | 'md' | 'lg';
export type UiContainerRadius = 'sm' | 'md' | 'lg' | 'xl';
export type UiContainerBorder = 'none' | 'subtle' | 'strong' | 'accent' | 'dashed';
export type UiContainerShadow = 'none' | 'xs' | 'card';
export type UiContainerMaxWidth = 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'prose';

@Component({
  selector: 'app-ui-container',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  host: {
    style: 'display: block;'
  },
  styles: [`
    .m3-cont {
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .m3-cont-surf--canvas { background-color: var(--ds-bg-canvas); color: var(--ds-text-primary); }
    .m3-cont-surf--surface { background-color: var(--ds-bg-surface); color: var(--ds-text-primary); }
    .m3-cont-surf--elevated { background-color: var(--ds-bg-elevated); color: var(--ds-text-primary); }
    .m3-cont-surf--subtle { background-color: var(--ds-bg-subtle); color: var(--ds-text-primary); }
    .m3-cont-surf--accent { background-color: var(--ds-accent-soft); color: var(--ds-text-primary); }

    .m3-cont-pad--none { padding: 0; }
    .m3-cont-pad--xs { padding: 10px; }
    .m3-cont-pad--sm { padding: 14px; }
    .m3-cont-pad--md { padding: 18px; }
    .m3-cont-pad--lg { padding: 24px; }

    .m3-cont-rad--sm { border-radius: var(--ds-radius-sm); }
    .m3-cont-rad--md { border-radius: var(--ds-radius-md); }
    .m3-cont-rad--lg { border-radius: var(--ds-radius-lg); }
    .m3-cont-rad--xl { border-radius: var(--ds-radius-xl); }

    .m3-cont-bdr--none,
    .m3-cont-bdr--subtle,
    .m3-cont-bdr--strong,
    .m3-cont-bdr--accent,
    .m3-cont-bdr--dashed { border: none; }

    .m3-cont-sh--none { box-shadow: none; }
    .m3-cont-sh--xs { box-shadow: var(--ds-shadow-xs); }
    .m3-cont-sh--card { box-shadow: var(--ds-shadow-card); }

    .m3-cont-w--none { width: 100%; }
    .m3-cont-w--sm { width: 100%; max-width: 28rem; margin-inline: auto; }
    .m3-cont-w--md { width: 100%; max-width: 42rem; margin-inline: auto; }
    .m3-cont-w--lg { width: 100%; max-width: 56rem; margin-inline: auto; }
    .m3-cont-w--xl { width: 100%; max-width: 72rem; margin-inline: auto; }
    .m3-cont-w--prose { width: 100%; max-width: 48rem; margin-inline: auto; }

    .m3-cont--interactive {
      cursor: pointer;
    }
    .m3-cont--interactive:hover {
      background-color: var(--ds-bg-hover);
    }
    .m3-cont--selected {
      border: none;
      background-color: var(--ds-accent-soft);
    }
  `],
  template: `
    <div [class]="containerClasses()">
      <ng-content></ng-content>
    </div>
  `
})
export class ContainerComponent {
  surface = input<UiContainerSurface>('surface');
  padding = input<UiContainerPadding>('md');
  radius = input<UiContainerRadius>('lg');
  border = input<UiContainerBorder>('subtle');
  shadow = input<UiContainerShadow>('none');
  maxWidth = input<UiContainerMaxWidth>('none');
  interactive = input<boolean>(false);
  selected = input<boolean>(false);
  containerClass = input<string>('');

  readonly containerClasses = computed(() =>
    [
      'm3-cont',
      `m3-cont-surf--${this.surface()}`,
      `m3-cont-pad--${this.padding()}`,
      `m3-cont-rad--${this.radius()}`,
      this.selected() ? 'm3-cont--selected' : `m3-cont-bdr--${this.border()}`,
      `m3-cont-sh--${this.shadow()}`,
      `m3-cont-w--${this.maxWidth()}`,
      this.interactive() ? 'm3-cont--interactive' : '',
      this.containerClass()
    ]
      .filter(Boolean)
      .join(' ')
  );
}
