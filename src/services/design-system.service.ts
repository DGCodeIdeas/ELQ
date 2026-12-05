import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ThemeService } from './theme.service';

export type AccentPresetId = 'violet' | 'indigo' | 'sage' | 'ochre';
export type RadiusScaleId = 'sharp' | 'editorial' | 'soft';
export type DensityScaleId = 'compact' | 'comfortable';

export interface DesignSystemConfig {
  accentPreset: AccentPresetId;
  radiusScale: RadiusScaleId;
  densityScale: DensityScaleId;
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
    soft: string;
    border: string;
    text: string;
    focus: string;
  };
  dark: {
    accent: string;
    hover: string;
    fg: string;
    soft: string;
    border: string;
    text: string;
    focus: string;
  };
}

export interface TokenSpec {
  name: string;
  cssVar: string;
  tailwindUtility: string;
  lightValue: string;
  darkValue: string;
  usage: string;
  contrastNote?: string;
}

const STORAGE_KEY = 'eloqui_design_system_v1';

const DEFAULT_CONFIG: DesignSystemConfig = {
  accentPreset: 'violet',
  radiusScale: 'editorial',
  densityScale: 'comfortable'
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
      soft: 'rgba(124, 58, 237, 0.10)',
      border: 'rgba(124, 58, 237, 0.28)',
      text: '#6d28d9',
      focus: '#7c3aed'
    },
    dark: {
      accent: '#8b5cf6',
      hover: '#7c3aed',
      fg: '#faf8f5',
      soft: 'rgba(139, 92, 246, 0.16)',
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
      soft: 'rgba(79, 70, 229, 0.10)',
      border: 'rgba(79, 70, 229, 0.28)',
      text: '#4338ca',
      focus: '#4f46e5'
    },
    dark: {
      accent: '#6366f1',
      hover: '#4f46e5',
      fg: '#faf8f5',
      soft: 'rgba(99, 102, 241, 0.16)',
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
      soft: 'rgba(5, 150, 105, 0.10)',
      border: 'rgba(5, 150, 105, 0.28)',
      text: '#065f46',
      focus: '#059669'
    },
    dark: {
      accent: '#10b981',
      hover: '#059669',
      fg: '#1a1917',
      soft: 'rgba(16, 185, 129, 0.16)',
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
      soft: 'rgba(180, 83, 9, 0.10)',
      border: 'rgba(180, 83, 9, 0.28)',
      text: '#92400e',
      focus: '#b45309'
    },
    dark: {
      accent: '#f59e0b',
      hover: '#d97706',
      fg: '#1a1917',
      soft: 'rgba(245, 158, 11, 0.16)',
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
      tailwindUtility: 'bg-canvas',
      lightValue: '#faf8f5',
      darkValue: '#1a1917',
      usage: 'Root manuscript backdrop and app shell canvas'
    },
    {
      name: 'Surface',
      cssVar: '--ds-bg-surface',
      tailwindUtility: 'bg-surface',
      lightValue: '#ffffff',
      darkValue: '#1f1e1b',
      usage: 'Sidebars, modal frames, and primary panels'
    },
    {
      name: 'Elevated',
      cssVar: '--ds-bg-elevated',
      tailwindUtility: 'bg-elevated',
      lightValue: '#fcfbfa',
      darkValue: '#272522',
      usage: 'Cards, modal headers/footers, and floating menus'
    },
    {
      name: 'Subtle',
      cssVar: '--ds-bg-subtle',
      tailwindUtility: 'bg-subtle',
      lightValue: '#f3efe6',
      darkValue: '#2e2c28',
      usage: 'Segmented tab tracks, inactive controls, hover surfaces'
    },
    {
      name: 'Hairline',
      cssVar: '--ds-border-subtle',
      tailwindUtility: 'border-hairline',
      lightValue: '#e5dfd2',
      darkValue: '#363430',
      usage: '1px structural dividers and container borders'
    },
    {
      name: 'Hairline Strong',
      cssVar: '--ds-border-strong',
      tailwindUtility: 'border-hairline-strong',
      lightValue: '#d6d0c4',
      darkValue: '#423f38',
      usage: 'Form input outlines and interactive button borders'
    }
  ];

  readonly inkTokens: TokenSpec[] = [
    {
      name: 'Ink Primary',
      cssVar: '--ds-text-primary',
      tailwindUtility: 'text-ink',
      lightValue: '#2c2824',
      darkValue: '#f3efe6',
      usage: 'Headings, prose, and active control labels',
      contrastNote: '13.8:1 dark / 12.6:1 light'
    },
    {
      name: 'Ink Secondary',
      cssVar: '--ds-text-secondary',
      tailwindUtility: 'text-ink-secondary',
      lightValue: '#5c574e',
      darkValue: '#d6d0c4',
      usage: 'Descriptions, form labels, and navigation links',
      contrastNote: '9.5:1 dark / 6.8:1 light'
    },
    {
      name: 'Ink Muted',
      cssVar: '--ds-text-muted',
      tailwindUtility: 'text-ink-muted',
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
        name: `Accent (${preset.label})`,
        cssVar: '--ds-accent',
        tailwindUtility: 'bg-accent / text-accent-text',
        lightValue: preset.light.accent,
        darkValue: preset.dark.accent,
        usage: 'Primary CTAs, active tabs, and focus outlines'
      },
      {
        name: 'Success',
        cssVar: '--ds-success',
        tailwindUtility: 'bg-status-success-soft / text-status-success-text',
        lightValue: '#059669',
        darkValue: '#34d399',
        usage: 'Saved vault state, active keys, verified confirmations'
      },
      {
        name: 'Warning',
        cssVar: '--ds-warning',
        tailwindUtility: 'bg-status-warning-soft / text-status-warning-text',
        lightValue: '#d97706',
        darkValue: '#fbbf24',
        usage: 'Offline indicators, redaction notices, pending saves'
      },
      {
        name: 'Danger',
        cssVar: '--ds-danger',
        tailwindUtility: 'bg-status-danger-soft / text-status-danger-text',
        lightValue: '#dc2626',
        darkValue: '#f87171',
        usage: 'Validation errors, destructive purges, delete actions'
      },
      {
        name: 'Info',
        cssVar: '--ds-info',
        tailwindUtility: 'bg-status-info-soft / text-status-info-text',
        lightValue: '#4f46e5',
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

  resetDefaults() {
    this.config.set({ ...DEFAULT_CONFIG });
    this.persistConfig(DEFAULT_CONFIG);
  }

  exportCssSnippet(): string {
    const preset = this.activeAccent();
    const radius = this.activeRadius();
    const density = this.activeDensity();

    return `/* Eloqui Design System Tokens (${preset.label}, ${this.config().radiusScale} radius) */
:root {
  --ds-bg-canvas: #faf8f5;
  --ds-bg-surface: #ffffff;
  --ds-bg-elevated: #fcfbfa;
  --ds-bg-subtle: #f3efe6;
  --ds-text-primary: #2c2824;
  --ds-text-secondary: #5c574e;
  --ds-text-muted: #7a7469;
  --ds-border-subtle: #e5dfd2;
  --ds-border-strong: #d6d0c4;
  --ds-accent: ${preset.light.accent};
  --ds-accent-hover: ${preset.light.hover};
  --ds-accent-text: ${preset.light.text};
  --ds-radius-sm: ${radius.sm};
  --ds-radius-md: ${radius.md};
  --ds-radius-lg: ${radius.lg};
  --ds-radius-xl: ${radius.xl};
  --ds-density-scale: ${density.factor};
}

.dark {
  --ds-bg-canvas: #1a1917;
  --ds-bg-surface: #1f1e1b;
  --ds-bg-elevated: #272522;
  --ds-bg-subtle: #2e2c28;
  --ds-text-primary: #f3efe6;
  --ds-text-secondary: #d6d0c4;
  --ds-text-muted: #a8a195;
  --ds-border-subtle: #363430;
  --ds-border-strong: #423f38;
  --ds-accent: ${preset.dark.accent};
  --ds-accent-hover: ${preset.dark.hover};
  --ds-accent-text: ${preset.dark.text};
}`;
  }

  exportTailwindConfigSnippet(): string {
    return `// Synced Tailwind Theme Extension
theme: {
  extend: {
    colors: {
      canvas: 'var(--ds-bg-canvas)',
      surface: 'var(--ds-bg-surface)',
      elevated: 'var(--ds-bg-elevated)',
      subtle: 'var(--ds-bg-subtle)',
      ink: {
        DEFAULT: 'var(--ds-text-primary)',
        secondary: 'var(--ds-text-secondary)',
        muted: 'var(--ds-text-muted)',
      },
      hairline: {
        DEFAULT: 'var(--ds-border-subtle)',
        strong: 'var(--ds-border-strong)',
      },
      accent: {
        DEFAULT: 'var(--ds-accent)',
        hover: 'var(--ds-accent-hover)',
        fg: 'var(--ds-accent-fg)',
        soft: 'var(--ds-accent-soft)',
        border: 'var(--ds-accent-border)',
        text: 'var(--ds-accent-text)',
      }
    },
    borderRadius: {
      'ds-sm': 'var(--ds-radius-sm)',
      'ds-md': 'var(--ds-radius-md)',
      'ds-lg': 'var(--ds-radius-lg)',
      'ds-xl': 'var(--ds-radius-xl)',
    }
  }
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

    root.style.setProperty('--ds-accent', palette.accent);
    root.style.setProperty('--ds-accent-hover', palette.hover);
    root.style.setProperty('--ds-accent-fg', palette.fg);
    root.style.setProperty('--ds-accent-soft', palette.soft);
    root.style.setProperty('--ds-accent-border', palette.border);
    root.style.setProperty('--ds-accent-text', palette.text);
    root.style.setProperty('--ds-border-focus', palette.focus);

    root.style.setProperty('--ds-radius-sm', radius.sm);
    root.style.setProperty('--ds-radius-md', radius.md);
    root.style.setProperty('--ds-radius-lg', radius.lg);
    root.style.setProperty('--ds-radius-xl', radius.xl);
    root.style.setProperty('--ds-density-scale', density.factor);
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
          densityScale: parsed.densityScale in DENSITY_SCALES ? parsed.densityScale : DEFAULT_CONFIG.densityScale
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
