import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ThemeService } from './theme.service';

export type AccentPresetId = 'violet' | 'indigo' | 'sage' | 'ochre';
export type RadiusScaleId = 'sharp' | 'editorial' | 'soft';
export type DensityScaleId = 'compact' | 'comfortable';
export type MobileModalStyle = 'bottom_sheet' | 'fullscreen' | 'centered';

export interface DesignSystemConfig {
  accentPreset: AccentPresetId;
  radiusScale: RadiusScaleId;
  densityScale: DensityScaleId;
  mobileModalStyle?: MobileModalStyle;
}

export interface AccentPresetSpec {
  id: AccentPresetId;
  label: string;
  description: string;
  swatchHex: string;
  light: {
    accent: string;
    hover: string;
    fg: string;
    container: string;
    onContainer: string;
    soft: string;
    border: string;
    text: string;
    focus: string;
  };
  dark: {
    accent: string;
    hover: string;
    fg: string;
    container: string;
    onContainer: string;
    soft: string;
    border: string;
    text: string;
    focus: string;
  };
}

export interface TokenSpec {
  name: string;
  cssVar: string;
  m3Token: string;
  lightValue: string;
  darkValue: string;
  usage: string;
  contrastNote?: string;
}

const STORAGE_KEY = 'eloqui_design_system_v1';

const DEFAULT_CONFIG: DesignSystemConfig = {
  accentPreset: 'violet',
  radiusScale: 'editorial',
  densityScale: 'comfortable',
  mobileModalStyle: 'bottom_sheet'
};

export const ACCENT_PRESETS: AccentPresetSpec[] = [
  {
    id: 'violet',
    label: 'Editorial Violet',
    description: 'Signature Eloqui violet calibrated for parchment and warm charcoal.',
    swatchHex: '#7c3aed',
    light: {
      accent: '#7c3aed',
      hover: '#6d28d9',
      fg: '#ffffff',
      container: '#ede9fe',
      onContainer: '#4c1d95',
      soft: 'rgba(124, 58, 237, 0.10)',
      border: 'rgba(124, 58, 237, 0.28)',
      text: '#6d28d9',
      focus: '#7c3aed'
    },
    dark: {
      accent: '#a78bfa',
      hover: '#8b5cf6',
      fg: '#1a1917',
      container: '#4c1d95',
      onContainer: '#ede9fe',
      soft: 'rgba(167, 139, 250, 0.16)',
      border: 'rgba(167, 139, 250, 0.35)',
      text: '#c4b5fd',
      focus: '#a78bfa'
    }
  },
  {
    id: 'indigo',
    label: 'Ink Indigo',
    description: 'Deep archival fountain-pen indigo with crisp nocturnal contrast.',
    swatchHex: '#4f46e5',
    light: {
      accent: '#4f46e5',
      hover: '#4338ca',
      fg: '#ffffff',
      container: '#e0e7ff',
      onContainer: '#312e81',
      soft: 'rgba(79, 70, 229, 0.10)',
      border: 'rgba(79, 70, 229, 0.28)',
      text: '#4338ca',
      focus: '#4f46e5'
    },
    dark: {
      accent: '#818cf8',
      hover: '#6366f1',
      fg: '#1a1917',
      container: '#312e81',
      onContainer: '#e0e7ff',
      soft: 'rgba(129, 140, 248, 0.16)',
      border: 'rgba(129, 140, 248, 0.35)',
      text: '#c7d2fe',
      focus: '#818cf8'
    }
  },
  {
    id: 'sage',
    label: 'Library Sage',
    description: 'Calm botanical emerald balanced for extended manuscript drafting.',
    swatchHex: '#059669',
    light: {
      accent: '#059669',
      hover: '#047857',
      fg: '#ffffff',
      container: '#d1fae5',
      onContainer: '#064e3b',
      soft: 'rgba(5, 150, 105, 0.10)',
      border: 'rgba(5, 150, 105, 0.28)',
      text: '#065f46',
      focus: '#059669'
    },
    dark: {
      accent: '#34d399',
      hover: '#10b981',
      fg: '#1a1917',
      container: '#064e3b',
      onContainer: '#d1fae5',
      soft: 'rgba(52, 211, 153, 0.16)',
      border: 'rgba(52, 211, 153, 0.35)',
      text: '#6ee7b7',
      focus: '#34d399'
    }
  },
  {
    id: 'ochre',
    label: 'Warm Ochre',
    description: 'Bookbinding brass and amber ochre with luminous charcoal legibility.',
    swatchHex: '#b45309',
    light: {
      accent: '#b45309',
      hover: '#92400e',
      fg: '#ffffff',
      container: '#fef3c7',
      onContainer: '#78350f',
      soft: 'rgba(180, 83, 9, 0.10)',
      border: 'rgba(180, 83, 9, 0.28)',
      text: '#92400e',
      focus: '#b45309'
    },
    dark: {
      accent: '#fbbf24',
      hover: '#f59e0b',
      fg: '#1a1917',
      container: '#78350f',
      onContainer: '#fef3c7',
      soft: 'rgba(251, 191, 36, 0.16)',
      border: 'rgba(251, 191, 36, 0.35)',
      text: '#fde68a',
      focus: '#fbbf24'
    }
  }
];

const RADIUS_SCALES: Record<RadiusScaleId, { label: string; sm: string; md: string; lg: string; xl: string }> = {
  sharp: {
    label: 'Sharp (Architectural)',
    sm: '0.1875rem',
    md: '0.3125rem',
    lg: '0.4375rem',
    xl: '0.625rem'
  },
  editorial: {
    label: 'Editorial (Default)',
    sm: '0.375rem',
    md: '0.625rem',
    lg: '0.875rem',
    xl: '1.125rem'
  },
  soft: {
    label: 'Soft (Organic)',
    sm: '0.5rem',
    md: '0.875rem',
    lg: '1.25rem',
    xl: '1.5rem'
  }
};

const DENSITY_SCALES: Record<DensityScaleId, { label: string; factor: string; description: string }> = {
  compact: {
    label: 'Compact',
    factor: '0.875',
    description: 'Tighter toolbar and inspector spacing for dense editing'
  },
  comfortable: {
    label: 'Comfortable',
    factor: '1',
    description: 'Balanced editorial breathing room across dialogs and controls'
  }
};

@Injectable({
  providedIn: 'root'
})
export class DesignSystemService {
  private themeService = inject(ThemeService);

  readonly config = signal<DesignSystemConfig>(this.loadConfig());
  readonly accentPresets = ACCENT_PRESETS;
  readonly radiusScales = RADIUS_SCALES;
  readonly densityScales = DENSITY_SCALES;

  readonly activeAccent = computed(
    () => ACCENT_PRESETS.find((p) => p.id === this.config().accentPreset) || ACCENT_PRESETS[0]
  );

  readonly activeRadius = computed(() => RADIUS_SCALES[this.config().radiusScale]);
  readonly activeDensity = computed(() => DENSITY_SCALES[this.config().densityScale]);

  readonly isModified = computed(() => {
    const c = this.config();
    return (
      c.accentPreset !== DEFAULT_CONFIG.accentPreset ||
      c.radiusScale !== DEFAULT_CONFIG.radiusScale ||
      c.densityScale !== DEFAULT_CONFIG.densityScale
    );
  });

  readonly surfaceTokens: TokenSpec[] = [
    {
      name: 'Canvas',
      cssVar: '--ds-bg-canvas',
      m3Token: '--mat-sys-background',
      lightValue: '#faf8f5',
      darkValue: '#1a1917',
      usage: 'Root manuscript backdrop and app shell canvas'
    },
    {
      name: 'Surface Lowest',
      cssVar: '--ds-bg-surface',
      m3Token: '--mat-sys-surface-container-lowest',
      lightValue: '#ffffff',
      darkValue: '#1f1e1b',
      usage: 'Navigation drawers, modal sheets, and manuscript page'
    },
    {
      name: 'Surface Low',
      cssVar: '--ds-bg-elevated',
      m3Token: '--mat-sys-surface-container-low',
      lightValue: '#fcfbfa',
      darkValue: '#22211e',
      usage: 'Cards, dialog headers/footers, and floating menus'
    },
    {
      name: 'Surface Container',
      cssVar: '--ds-bg-subtle',
      m3Token: '--mat-sys-surface-container',
      lightValue: '#f3efe6',
      darkValue: '#272522',
      usage: 'Segmented tab tracks, recessed wells, and hover targets'
    },
    {
      name: 'Outline Variant',
      cssVar: '--ds-border-subtle',
      m3Token: '--mat-sys-outline-variant',
      lightValue: '#e5dfd2',
      darkValue: '#363430',
      usage: '1px structural dividers and container hairlines'
    },
    {
      name: 'Outline Strong',
      cssVar: '--ds-border-strong',
      m3Token: '--mat-sys-outline',
      lightValue: '#d6d0c4',
      darkValue: '#423f38',
      usage: 'Form field outlines and interactive button borders'
    }
  ];

  readonly inkTokens: TokenSpec[] = [
    {
      name: 'On Surface',
      cssVar: '--ds-text-primary',
      m3Token: '--mat-sys-on-surface',
      lightValue: '#2c2824',
      darkValue: '#f3efe6',
      usage: 'Headings, prose, and active control labels',
      contrastNote: '13.8:1 dark / 12.6:1 light'
    },
    {
      name: 'On Surface Variant',
      cssVar: '--ds-text-secondary',
      m3Token: '--mat-sys-on-surface-variant',
      lightValue: '#5c574e',
      darkValue: '#d6d0c4',
      usage: 'Descriptions, form labels, and navigation links',
      contrastNote: '9.5:1 dark / 6.8:1 light'
    },
    {
      name: 'Muted Ink',
      cssVar: '--ds-text-muted',
      m3Token: '--ds-text-muted',
      lightValue: '#7a7469',
      darkValue: '#a8a195',
      usage: 'Helper hints, timestamps, and metadata separators',
      contrastNote: '5.8:1 dark / 4.6:1 light'
    }
  ];

  readonly semanticTokens = computed<TokenSpec[]>(() => {
    const preset = this.activeAccent();
    return [
      {
        name: `Primary (${preset.label})`,
        cssVar: '--ds-accent',
        m3Token: '--mat-sys-primary',
        lightValue: preset.light.accent,
        darkValue: preset.dark.accent,
        usage: 'Primary M3 actions, active tabs, and focus outlines'
      },
      {
        name: 'Success',
        cssVar: '--ds-success',
        m3Token: '--ds-success',
        lightValue: '#059669',
        darkValue: '#34d399',
        usage: 'Saved vault state, active keys, verified confirmations'
      },
      {
        name: 'Warning',
        cssVar: '--ds-warning',
        m3Token: '--ds-warning',
        lightValue: '#b45309',
        darkValue: '#fbbf24',
        usage: 'Offline notices, redaction alerts, pending saves'
      },
      {
        name: 'Error',
        cssVar: '--ds-danger',
        m3Token: '--mat-sys-error',
        lightValue: '#ba1a1a',
        darkValue: '#f87171',
        usage: 'Validation errors, destructive purges, delete actions'
      },
      {
        name: 'Info',
        cssVar: '--ds-info',
        m3Token: '--ds-info',
        lightValue: '#4338ca',
        darkValue: '#818cf8',
        usage: 'Export notices, telemetry guarantees, contextual tips'
      }
    ];
  });

  constructor() {
    effect(() => {
      const cfg = this.config();
      const dark = this.themeService.isDark();
      this.applyTokensToDom(cfg, dark);
    });
  }

  setAccentPreset(accentPreset: AccentPresetId) {
    this.updateConfig({ accentPreset });
  }

  setRadiusScale(radiusScale: RadiusScaleId) {
    this.updateConfig({ radiusScale });
  }

  setDensityScale(densityScale: DensityScaleId) {
    this.updateConfig({ densityScale });
  }

  readonly mobileModalStyle = computed<MobileModalStyle>(() => this.config().mobileModalStyle || 'bottom_sheet');

  setMobileModalStyle(mobileModalStyle: MobileModalStyle) {
    this.updateConfig({ mobileModalStyle });
  }

  resetDefaults() {
    this.config.set({ ...DEFAULT_CONFIG });
    this.persistConfig(DEFAULT_CONFIG);
  }

  exportCssSnippet(): string {
    const preset = this.activeAccent();
    const radius = this.activeRadius();
    const density = this.activeDensity();

    return `/* Eloqui M3 Design System Tokens (${preset.label}, ${this.config().radiusScale} radius) */
:root {
  --mat-sys-background: #faf8f5;
  --mat-sys-surface-container-lowest: #ffffff;
  --mat-sys-surface-container-low: #fcfbfa;
  --mat-sys-surface-container: #f3efe6;
  --mat-sys-on-surface: #2c2824;
  --mat-sys-on-surface-variant: #5c574e;
  --mat-sys-outline-variant: #e5dfd2;
  --mat-sys-primary: ${preset.light.accent};
  --mat-sys-on-primary: ${preset.light.fg};
  --mat-sys-primary-container: ${preset.light.container};
  --mat-sys-on-primary-container: ${preset.light.onContainer};
  --mat-sys-corner-small: ${radius.sm};
  --mat-sys-corner-medium: ${radius.md};
  --mat-sys-corner-large: ${radius.lg};
  --mat-sys-corner-extra-large: ${radius.xl};
  --ds-density-scale: ${density.factor};
}

html.dark {
  --mat-sys-background: #1a1917;
  --mat-sys-surface-container-lowest: #1f1e1b;
  --mat-sys-surface-container-low: #22211e;
  --mat-sys-surface-container: #272522;
  --mat-sys-on-surface: #f3efe6;
  --mat-sys-on-surface-variant: #d6d0c4;
  --mat-sys-outline-variant: #363430;
  --mat-sys-primary: ${preset.dark.accent};
  --mat-sys-on-primary: ${preset.dark.fg};
  --mat-sys-primary-container: ${preset.dark.container};
  --mat-sys-on-primary-container: ${preset.dark.onContainer};
}`;
  }

  exportMaterialThemeSnippet(): string {
    const preset = this.activeAccent();
    return `// Angular Material 3 Theme SCSS Configuration (${preset.label})
@use '@angular/material' as mat;

@include mat.core();

html {
  @include mat.theme((
    color: (
      primary: mat.$violet-palette,
      theme-type: light,
    ),
    typography: (
      plain-family: ('Plus Jakarta Sans', system-ui, sans-serif),
      brand-family: ('Plus Jakarta Sans', system-ui, sans-serif),
    ),
    density: 0,
  ));
}`;
  }

  private updateConfig(partial: Partial<DesignSystemConfig>) {
    const next = { ...this.config(), ...partial };
    this.config.set(next);
    this.persistConfig(next);
  }

  private applyTokensToDom(cfg: DesignSystemConfig, isDark: boolean) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const preset = ACCENT_PRESETS.find((p) => p.id === cfg.accentPreset) || ACCENT_PRESETS[0];
    const palette = isDark ? preset.dark : preset.light;
    const radius = RADIUS_SCALES[cfg.radiusScale] || RADIUS_SCALES.editorial;
    const density = DENSITY_SCALES[cfg.densityScale] || DENSITY_SCALES.comfortable;

    // Sync Angular Material 3 System Color Tokens
    root.style.setProperty('--mat-sys-primary', palette.accent);
    root.style.setProperty('--mat-sys-on-primary', palette.fg);
    root.style.setProperty('--mat-sys-primary-container', palette.container);
    root.style.setProperty('--mat-sys-on-primary-container', palette.onContainer);
    root.style.setProperty('--mat-sys-surface-tint', palette.accent);

    // Sync Angular Material 3 Corner Geometry Tokens
    root.style.setProperty('--mat-sys-corner-small', radius.sm);
    root.style.setProperty('--mat-sys-corner-medium', radius.md);
    root.style.setProperty('--mat-sys-corner-large', radius.lg);
    root.style.setProperty('--mat-sys-corner-extra-large', radius.xl);

    // Sync Eloqui Semantic Tokens
    root.style.setProperty('--ds-accent', palette.accent);
    root.style.setProperty('--ds-accent-hover', palette.hover);
    root.style.setProperty('--ds-accent-fg', palette.fg);
    root.style.setProperty('--ds-accent-soft', palette.soft);
    root.style.setProperty('--ds-accent-border', 'transparent');
    root.style.setProperty('--ds-accent-text', palette.text);
    root.style.setProperty('--ds-border-focus', 'transparent');

    root.style.setProperty('--ds-radius-sm', radius.sm);
    root.style.setProperty('--ds-radius-md', radius.md);
    root.style.setProperty('--ds-radius-lg', radius.lg);
    root.style.setProperty('--ds-radius-xl', radius.xl);
    root.style.setProperty('--ds-density-scale', density.factor);

    // Sync Mobile Modal Presentation Style
    const modalStyle = cfg.mobileModalStyle || 'bottom_sheet';
    root.setAttribute('data-mobile-modal-style', modalStyle);
    root.classList.toggle('mobile-modal-sheet', modalStyle === 'bottom_sheet');
    root.classList.toggle('mobile-modal-fullscreen', modalStyle === 'fullscreen');
    root.classList.toggle('mobile-modal-centered', modalStyle === 'centered');
  }

  private loadConfig(): DesignSystemConfig {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_CONFIG };
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          accentPreset: ACCENT_PRESETS.some((p) => p.id === parsed.accentPreset)
            ? parsed.accentPreset
            : DEFAULT_CONFIG.accentPreset,
          radiusScale: parsed.radiusScale in RADIUS_SCALES ? parsed.radiusScale : DEFAULT_CONFIG.radiusScale,
          densityScale: parsed.densityScale in DENSITY_SCALES ? parsed.densityScale : DEFAULT_CONFIG.densityScale,
          mobileModalStyle: (parsed.mobileModalStyle === 'fullscreen' || parsed.mobileModalStyle === 'centered')
            ? parsed.mobileModalStyle
            : 'bottom_sheet'
        };
      }
    } catch {
      // Fallback cleanly to defaults
    }
    return { ...DEFAULT_CONFIG };
  }

  private persistConfig(cfg: DesignSystemConfig) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignore storage quota exceptions
    }
  }
}
