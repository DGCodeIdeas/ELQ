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
    class: 'block'
  },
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

  readonly containerClasses = computed(() => {
    const surfaceMap: Record<UiContainerSurface, string> = {
      canvas: 'bg-canvas text-ink',
      surface: 'bg-surface text-ink',
      elevated: 'bg-elevated text-ink',
      subtle: 'bg-subtle text-ink',
      accent: 'bg-accent-soft text-ink'
    };

    const padMap: Record<UiContainerPadding, string> = {
      none: 'p-0',
      xs: 'p-2.5',
      sm: 'p-3.5',
      md: 'p-4 sm:p-5',
      lg: 'p-6'
    };

    const radiusMap: Record<UiContainerRadius, string> = {
      sm: 'rounded-ds-sm',
      md: 'rounded-ds-md',
      lg: 'rounded-ds-lg',
      xl: 'rounded-ds-xl'
    };

    const borderMap: Record<UiContainerBorder, string> = {
      none: 'border-0',
      subtle: 'border border-hairline',
      strong: 'border border-hairline-strong',
      accent: 'border border-accent-border',
      dashed: 'border border-dashed border-hairline-strong'
    };

    const shadowMap: Record<UiContainerShadow, string> = {
      none: '',
      xs: 'shadow-ds-xs',
      card: 'shadow-ds-card'
    };

    const widthMap: Record<UiContainerMaxWidth, string> = {
      none: 'w-full',
      sm: 'w-full max-w-md mx-auto',
      md: 'w-full max-w-2xl mx-auto',
      lg: 'w-full max-w-4xl mx-auto',
      xl: 'w-full max-w-6xl mx-auto',
      prose: 'w-full max-w-3xl mx-auto'
    };

    const interactiveClass = this.interactive()
      ? 'transition-colors duration-150 hover:bg-hover/60 hover:border-hairline-strong cursor-pointer'
      : 'transition-colors duration-150';

    const selectedClass = this.selected()
      ? 'border-accent bg-accent-soft/70 ring-1 ring-accent/25'
      : '';

    return [
      surfaceMap[this.surface()],
      padMap[this.padding()],
      radiusMap[this.radius()],
      this.selected() ? '' : borderMap[this.border()],
      shadowMap[this.shadow()],
      widthMap[this.maxWidth()],
      interactiveClass,
      selectedClass,
      this.containerClass()
    ]
      .filter(Boolean)
      .join(' ');
  });
}
