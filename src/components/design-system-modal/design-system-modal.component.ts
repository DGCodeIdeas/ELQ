import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AccentPresetId,
  DensityScaleId,
  DesignSystemService,
  RadiusScaleId
} from '../../services/design-system.service';
import { ThemeMode, ThemeService } from '../../services/theme.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  SelectComponent,
  TextareaComponent,
  UiButtonSize,
  UiSegmentedTab,
  UiSelectOption
} from '../ui';

@Component({
  selector: 'app-design-system-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    InputComponent,
    TextareaComponent,
    SelectComponent,
    SegmentedTabsComponent,
    AlertCalloutComponent
  ],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="md" ariaLabel="Eloqui Design System Studio" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Design System v1.0"
        title="Editorial UI Tokens & Component Playground"
        subtitle="CSS custom properties synced with Tailwind theme utilities across Light Parchment & Warm Charcoal Dark"
        tone="elevated"
        (close)="close.emit()"
      >
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-accent-soft text-accent-text border border-accent-border flex items-center justify-center"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
          </svg>
        </div>

        <div modal-header-actions class="hidden lg:block">
          <app-ui-segmented-tabs
            [tabs]="workspaceTabs"
            [activeId]="activeTab()"
            size="sm"
            (activeIdChange)="setWorkspaceTab($event)"
          ></app-ui-segmented-tabs>
        </div>
      </app-ui-modal-header>

      <!-- Mobile / Tablet Workspace Switcher -->
      <div class="lg:hidden mb-4">
        <app-ui-segmented-tabs
          [tabs]="workspaceTabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="sm"
          (activeIdChange)="setWorkspaceTab($event)"
        ></app-ui-segmented-tabs>
      </div>

      <!-- TAB 1: TOKENS & LIVE PLAYGROUND -->
      @if (activeTab() === 'tokens') {
        <div class="space-y-6">
          <!-- Live Playground Control Deck -->
          <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle" shadow="xs">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-hairline">
              <div>
                <h3 class="text-sm font-semibold text-ink">Live Theme & Token Playground</h3>
                <p class="text-xs text-ink-muted mt-0.5">
                  Adjustments update CSS variables on the root document in real time across the entire Eloqui studio.
                </p>
              </div>
              @if (designSystem.isModified()) {
                <app-ui-button variant="outline" size="xs" (click)="designSystem.resetDefaults()">
                  Reset Defaults
                </app-ui-button>
              }
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
              <!-- Theme Mode -->
              <div class="space-y-2">
                <span class="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">Color Mode</span>
                <app-ui-segmented-tabs
                  [tabs]="themeTabs"
                  [activeId]="themeService.currentTheme()"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setThemeMode($event)"
                ></app-ui-segmented-tabs>
                <p class="text-[11px] text-ink-muted">
                  Active surface: <span class="font-medium text-ink">{{ themeService.isDark() ? 'Warm Charcoal (#1a1917)' : 'Parchment (#faf8f5)' }}</span>
                </p>
              </div>

              <!-- Radius Scale -->
              <div class="space-y-2">
                <span class="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">Corner Geometry</span>
                <app-ui-segmented-tabs
                  [tabs]="radiusTabs"
                  [activeId]="designSystem.config().radiusScale"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setRadiusScale($event)"
                ></app-ui-segmented-tabs>
                <p class="text-[11px] text-ink-muted font-mono tabular-nums">
                  md: {{ designSystem.activeRadius().md }} · lg: {{ designSystem.activeRadius().lg }}
                </p>
              </div>

              <!-- Density Scale -->
              <div class="space-y-2">
                <span class="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">Interface Density</span>
                <app-ui-segmented-tabs
                  [tabs]="densityTabs"
                  [activeId]="designSystem.config().densityScale"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setDensityScale($event)"
                ></app-ui-segmented-tabs>
                <p class="text-[11px] text-ink-muted">
                  {{ designSystem.activeDensity().description }}
                </p>
              </div>
            </div>

            <!-- Accent Preset Swatches -->
            <div class="mt-5 pt-4 border-t border-hairline space-y-2.5">
              <span class="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">Editorial Accent Palette</span>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                @for (preset of designSystem.accentPresets; track preset.id) {
                  <button
                    type="button"
                    (click)="selectAccent(preset.id)"
                    [class]="'ds-focus-ring p-3 rounded-ds-md border text-left transition-all cursor-pointer flex items-start gap-2.5 ' +
                      (designSystem.config().accentPreset === preset.id
                        ? 'bg-accent-soft border-accent ring-1 ring-accent/25'
                        : 'bg-surface border-hairline hover:border-hairline-strong hover:bg-subtle/60')"
                  >
                    <span
                      class="w-4 h-4 rounded-ds-sm shrink-0 mt-0.5 border border-black/15"
                      [style.backgroundColor]="themeService.isDark() ? preset.dark.accent : preset.light.accent"
                    ></span>
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-ink flex items-center gap-1.5">
                        <span class="truncate">{{ preset.label }}</span>
                      </div>
                      <p class="text-[11px] text-ink-muted line-clamp-2 mt-0.5">{{ preset.description }}</p>
                    </div>
                  </button>
                }
              </div>
            </div>
          </app-ui-container>

          <!-- Surface & Ink Token Tables -->
          <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <app-ui-container surface="surface" padding="none" radius="lg" border="subtle" class="overflow-hidden">
              <div class="px-4 py-3 bg-elevated border-b border-hairline flex items-center justify-between">
                <h4 class="text-xs font-semibold uppercase tracking-wider text-ink">Surface & Hairline Tokens</h4>
                <span class="text-[11px] font-mono tabular-nums text-ink-muted">{{ designSystem.surfaceTokens.length }} tokens</span>
              </div>
              <div class="divide-y divide-hairline">
                @for (token of designSystem.surfaceTokens; track token.cssVar) {
                  <div class="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span
                        class="w-5 h-5 rounded-ds-sm border border-hairline-strong shrink-0"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div class="min-w-0">
                        <div class="font-medium text-ink truncate">{{ token.name }}</div>
                        <div class="text-[11px] text-ink-muted truncate">{{ token.usage }}</div>
                      </div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="font-mono text-[11px] text-accent-text">{{ token.tailwindUtility }}</div>
                      <div class="font-mono text-[10px] text-ink-muted tabular-nums">{{ token.cssVar }}</div>
                    </div>
                  </div>
                }
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="none" radius="lg" border="subtle" class="overflow-hidden">
              <div class="px-4 py-3 bg-elevated border-b border-hairline flex items-center justify-between">
                <h4 class="text-xs font-semibold uppercase tracking-wider text-ink">Ink & Semantic Status Tokens</h4>
                <span class="text-[11px] font-mono tabular-nums text-ink-muted">WCAG AA+</span>
              </div>
              <div class="divide-y divide-hairline">
                @for (token of designSystem.inkTokens; track token.cssVar) {
                  <div class="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span
                        class="w-5 h-5 rounded-ds-sm border border-hairline-strong shrink-0"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div class="min-w-0">
                        <div class="font-medium text-ink truncate">{{ token.name }}</div>
                        <div class="text-[11px] text-ink-muted truncate">{{ token.contrastNote }} · {{ token.usage }}</div>
                      </div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="font-mono text-[11px] text-accent-text">{{ token.tailwindUtility }}</div>
                      <div class="font-mono text-[10px] text-ink-muted tabular-nums">{{ themeService.isDark() ? token.darkValue : token.lightValue }}</div>
                    </div>
                  </div>
                }
                @for (token of designSystem.semanticTokens(); track token.cssVar) {
                  <div class="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span
                        class="w-5 h-5 rounded-ds-sm border border-black/15 shrink-0"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div class="min-w-0">
                        <div class="font-medium text-ink truncate">{{ token.name }}</div>
                        <div class="text-[11px] text-ink-muted truncate">{{ token.usage }}</div>
                      </div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="font-mono text-[11px] text-ink-secondary">{{ token.cssVar }}</div>
                      <div class="font-mono text-[10px] text-ink-muted tabular-nums">{{ themeService.isDark() ? token.darkValue : token.lightValue }}</div>
                    </div>
                  </div>
                }
              </div>
            </app-ui-container>
          </div>

          <!-- Exportable Token Configuration -->
          <app-ui-container surface="surface" padding="none" radius="lg" border="subtle" class="overflow-hidden">
            <div class="px-4 py-3 bg-elevated border-b border-hairline flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-3">
                <h4 class="text-xs font-semibold uppercase tracking-wider text-ink">Token Configuration Export</h4>
                <app-ui-segmented-tabs
                  [tabs]="snippetTabs"
                  [activeId]="snippetFormat()"
                  size="sm"
                  (activeIdChange)="setSnippetFormat($event)"
                ></app-ui-segmented-tabs>
              </div>
              <app-ui-button variant="secondary" size="xs" (click)="copySnippet()">
                {{ snippetCopied() ? 'Copied Snippet' : 'Copy Code' }}
              </app-ui-button>
            </div>
            <pre class="p-4 text-[11px] font-mono text-ink-secondary bg-canvas overflow-x-auto leading-relaxed select-all">{{ activeSnippet() }}</pre>
          </app-ui-container>
        </div>
      }

      <!-- TAB 2: REUSABLE COMPONENT GALLERY -->
      @if (activeTab() === 'gallery') {
        <div class="space-y-6">
          <!-- 1. Buttons Matrix -->
          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
              <div>
                <h3 class="text-sm font-semibold text-ink">Action Buttons</h3>
                <p class="text-xs text-ink-muted">Unified variants, single-line sizing, loading spinners, and keyboard focus rings.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <app-ui-segmented-tabs
                  [tabs]="buttonSizeTabs"
                  [activeId]="demoButtonSize()"
                  size="sm"
                  (activeIdChange)="setDemoButtonSize($event)"
                ></app-ui-segmented-tabs>
                <app-ui-button
                  variant="outline"
                  size="sm"
                  [active]="demoLoading()"
                  (click)="simulateLoading()"
                >
                  {{ demoLoading() ? 'Loading...' : 'Test Loading' }}
                </app-ui-button>
                <app-ui-button
                  variant="ghost"
                  size="sm"
                  [active]="demoDisabled()"
                  (click)="demoDisabled.set(!demoDisabled())"
                >
                  {{ demoDisabled() ? 'Disabled: On' : 'Disabled: Off' }}
                </app-ui-button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <app-ui-button variant="primary" [size]="demoButtonSize()" [loading]="demoLoading()" [disabled]="demoDisabled()">Primary Action</app-ui-button>
              <app-ui-button variant="secondary" [size]="demoButtonSize()" [disabled]="demoDisabled()">Secondary</app-ui-button>
              <app-ui-button variant="outline" [size]="demoButtonSize()" [disabled]="demoDisabled()">Outline</app-ui-button>
              <app-ui-button variant="subtle" [size]="demoButtonSize()" [disabled]="demoDisabled()">Subtle</app-ui-button>
              <app-ui-button variant="ghost" [size]="demoButtonSize()" [disabled]="demoDisabled()">Ghost</app-ui-button>
              <app-ui-button variant="success" [size]="demoButtonSize()" [disabled]="demoDisabled()">Verified</app-ui-button>
              <app-ui-button variant="danger" [size]="demoButtonSize()" [disabled]="demoDisabled()">Destructive</app-ui-button>
            </div>
          </app-ui-container>

          <!-- 2. Form Inputs, Select, Textarea & Validation -->
          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
              <div>
                <h3 class="text-sm font-semibold text-ink">Form Fields, Inputs, Selects & Textareas</h3>
                <p class="text-xs text-ink-muted">Two-way bound via Angular ControlValueAccessor with inline error and helper states.</p>
              </div>
              <div class="flex items-center gap-2">
                <app-ui-button variant="outline" size="xs" (click)="demoForceErrors.set(!demoForceErrors())">
                  {{ demoForceErrors() ? 'Clear Validation Errors' : 'Preview Error State' }}
                </app-ui-button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <app-ui-form-field
                label="Manuscript Title"
                forId="ds-demo-title"
                [required]="true"
                [error]="demoForceErrors() || !demoTitle.trim() ? 'A manuscript title is required before export.' : ''"
                hint="Displayed in chapter headers and exported PDFs."
              >
                <app-ui-input
                  inputId="ds-demo-title"
                  [(ngModel)]="demoTitle"
                  [showClear]="true"
                  [invalid]="demoForceErrors() || !demoTitle.trim()"
                  placeholder="Enter manuscript title..."
                ></app-ui-input>
              </app-ui-form-field>

              <app-ui-form-field
                label="Editorial Register"
                forId="ds-demo-register"
                hint="Native select dropdown styled for dark charcoal readability."
                [error]="demoForceErrors() ? 'Please confirm the target register.' : ''"
              >
                <app-ui-select
                  selectId="ds-demo-register"
                  [(ngModel)]="demoRegister"
                  [options]="registerOptions"
                  [invalid]="demoForceErrors()"
                ></app-ui-select>
              </app-ui-form-field>

              <app-ui-form-field
                label="Provider Secret Key"
                forId="ds-demo-secret"
                [optional]="true"
                metaText="AES-256 Local"
                hint="Toggle visibility or select all cleanly."
              >
                <app-ui-input
                  inputId="ds-demo-secret"
                  type="password"
                  [(ngModel)]="demoSecret"
                  [monospace]="true"
                  placeholder="sk-live-..."
                ></app-ui-input>
              </app-ui-form-field>

              <app-ui-form-field
                label="Author Synopsis"
                forId="ds-demo-synopsis"
                [error]="demoForceErrors() ? 'Synopsis exceeds recommended editorial summary tone.' : ''"
              >
                <app-ui-textarea
                  inputId="ds-demo-synopsis"
                  [(ngModel)]="demoSynopsis"
                  [rows]="2"
                  [maxLength]="160"
                  [showCount]="true"
                  [invalid]="demoForceErrors()"
                  placeholder="Write a concise summary..."
                ></app-ui-textarea>
              </app-ui-form-field>
            </div>
          </app-ui-container>

          <!-- 3. Layout Containers & Alert Callouts -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
              <div>
                <h3 class="text-sm font-semibold text-ink">Surface Containers</h3>
                <p class="text-xs text-ink-muted">Single-elevation surfaces separated by tonal steps and 1px hairlines.</p>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <app-ui-container surface="canvas" padding="sm" radius="md" border="subtle">
                  <div class="text-xs font-semibold text-ink">Canvas</div>
                  <div class="text-[11px] text-ink-muted mt-0.5">Root workspace backdrop</div>
                </app-ui-container>
                <app-ui-container surface="elevated" padding="sm" radius="md" border="subtle">
                  <div class="text-xs font-semibold text-ink">Elevated</div>
                  <div class="text-[11px] text-ink-muted mt-0.5">Cards & modal headers</div>
                </app-ui-container>
                <app-ui-container surface="subtle" padding="sm" radius="md" border="subtle">
                  <div class="text-xs font-semibold text-ink">Subtle</div>
                  <div class="text-[11px] text-ink-muted mt-0.5">Recessed wells & tracks</div>
                </app-ui-container>
                <app-ui-container surface="accent" padding="sm" radius="md" border="accent" [interactive]="true" [selected]="true">
                  <div class="text-xs font-semibold text-accent-text">Accent Selected</div>
                  <div class="text-[11px] text-ink-secondary mt-0.5">Active option container</div>
                </app-ui-container>
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h3 class="text-sm font-semibold text-ink">Alert Callouts</h3>
                  <p class="text-xs text-ink-muted">Full-perimeter 1px hairline borders with soft translucent fills.</p>
                </div>
                @if (dismissedCallout()) {
                  <app-ui-button variant="ghost" size="xs" (click)="dismissedCallout.set(false)">Restore</app-ui-button>
                }
              </div>

              <div class="space-y-2">
                <app-ui-alert-callout
                  tone="accent"
                  [compact]="true"
                  title="Editorial Accent Notice"
                  description="Synchronized across light parchment and warm charcoal modes."
                ></app-ui-alert-callout>
                <app-ui-alert-callout
                  tone="success"
                  [compact]="true"
                  title="Zero-Knowledge Vault Active"
                  description="Drafts are encrypted locally via AES-GCM-256."
                ></app-ui-alert-callout>
                @if (!dismissedCallout()) {
                  <app-ui-alert-callout
                    tone="warning"
                    [compact]="true"
                    [dismissible]="true"
                    title="Dismissible Redaction Alert"
                    description="Sensitive terms will be masked during PDF and EPUB export."
                    (dismiss)="dismissedCallout.set(true)"
                  ></app-ui-alert-callout>
                }
              </div>
            </app-ui-container>
          </div>
        </div>
      }

      <!-- TAB 3: ACCESSIBILITY & DESIGN CONSTITUTION -->
      @if (activeTab() === 'audit') {
        <div class="space-y-5">
          <app-ui-alert-callout
            tone="info"
            title="Editorial Design System Principles"
            description="Every primitive follows WCAG AA minimum contrast (4.5:1+), 40px+ interactive targets, hairline framing without decorative left stripes, and reduced-motion respect."
          ></app-ui-alert-callout>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
              <h4 class="text-xs font-semibold uppercase tracking-wider text-ink">Contrast & Legibility Targets</h4>
              <div class="space-y-2 text-xs">
                <div class="flex items-center justify-between py-1.5 border-b border-hairline">
                  <span class="text-ink-secondary">Warm Cream (#f3efe6) on Charcoal (#1a1917)</span>
                  <span class="font-mono tabular-nums font-semibold text-status-success-text">13.8 : 1 AAA</span>
                </div>
                <div class="flex items-center justify-between py-1.5 border-b border-hairline">
                  <span class="text-ink-secondary">Warm Ink (#2c2824) on Parchment (#faf8f5)</span>
                  <span class="font-mono tabular-nums font-semibold text-status-success-text">12.6 : 1 AAA</span>
                </div>
                <div class="flex items-center justify-between py-1.5 border-b border-hairline">
                  <span class="text-ink-secondary">Secondary Cream (#d6d0c4) on Elevated (#272522)</span>
                  <span class="font-mono tabular-nums font-semibold text-status-success-text">9.5 : 1 AAA</span>
                </div>
                <div class="flex items-center justify-between py-1.5">
                  <span class="text-ink-secondary">Muted Taupe (#a8a195) on Elevated (#272522)</span>
                  <span class="font-mono tabular-nums font-semibold text-status-success-text">5.8 : 1 AA</span>
                </div>
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
              <h4 class="text-xs font-semibold uppercase tracking-wider text-ink">Component Ergonomics Checklist</h4>
              <ul class="space-y-2 text-xs text-ink-secondary leading-relaxed">
                <li class="flex items-start gap-2">
                  <span class="text-status-success-text font-bold">✓</span>
                  <span>Single-line <code class="font-mono text-[11px] bg-subtle px-1 rounded-ds-sm">whitespace-nowrap</code> buttons with explicit loading & disabled states.</span>
                </li>
                <li class="flex items-start gap-2">
                  <span class="text-status-success-text font-bold">✓</span>
                  <span>Keyboard <code class="font-mono text-[11px] bg-subtle px-1 rounded-ds-sm">focus-visible</code> violet halo synced with active accent preset.</span>
                </li>
                <li class="flex items-start gap-2">
                  <span class="text-status-success-text font-bold">✓</span>
                  <span>Modal shell coordinates backdrop dismiss, Escape key handler, and sticky header/footer.</span>
                </li>
                <li class="flex items-start gap-2">
                  <span class="text-status-success-text font-bold">✓</span>
                  <span>Zero decorative capsule pills on static metadata; clean tabular-nums readouts instead.</span>
                </li>
              </ul>
            </app-ui-container>
          </div>
        </div>
      }

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start>
          <span class="font-mono text-[11px]">
            Active: {{ designSystem.activeAccent().label }} · {{ designSystem.config().radiusScale }} · {{ designSystem.config().densityScale }}
          </span>
        </div>
        <app-ui-button variant="ghost" size="sm" (click)="themeService.toggleTheme()">
          {{ themeService.isDark() ? 'Preview Light Mode' : 'Preview Dark Mode' }}
        </app-ui-button>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">
          Done
        </app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class DesignSystemModalComponent {
  designSystem = inject(DesignSystemService);
  themeService = inject(ThemeService);

  @Output() close = new EventEmitter<void>();

  readonly activeTab = signal<'tokens' | 'gallery' | 'audit'>('tokens');
  readonly snippetFormat = signal<'css' | 'tailwind'>('css');
  readonly snippetCopied = signal<boolean>(false);

  // Component gallery state
  readonly demoButtonSize = signal<UiButtonSize>('md');
  readonly demoLoading = signal<boolean>(false);
  readonly demoDisabled = signal<boolean>(false);
  readonly demoForceErrors = signal<boolean>(false);
  readonly dismissedCallout = signal<boolean>(false);

  demoTitle = 'Chronicles of the Lantern Harbor';
  demoRegister = 'literary';
  demoSecret = 'sk-eloqui-demo-9f3a21c8';
  demoSynopsis = 'A draft exploring warm editorial typography, private client-side encryption, and structured block composition.';

  readonly workspaceTabs: UiSegmentedTab[] = [
    { id: 'tokens', label: 'Tokens & Playground' },
    { id: 'gallery', label: 'Component Gallery', badge: 9 },
    { id: 'audit', label: 'Contrast & Craft' }
  ];

  readonly themeTabs: UiSegmentedTab[] = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'system', label: 'System' }
  ];

  readonly radiusTabs: UiSegmentedTab[] = [
    { id: 'sharp', label: 'Sharp' },
    { id: 'editorial', label: 'Editorial' },
    { id: 'soft', label: 'Soft' }
  ];

  readonly densityTabs: UiSegmentedTab[] = [
    { id: 'compact', label: 'Compact' },
    { id: 'comfortable', label: 'Comfortable' }
  ];

  readonly snippetTabs: UiSegmentedTab[] = [
    { id: 'css', label: 'CSS Variables' },
    { id: 'tailwind', label: 'Tailwind Config' }
  ];

  readonly buttonSizeTabs: UiSegmentedTab[] = [
    { id: 'xs', label: 'XS' },
    { id: 'sm', label: 'SM' },
    { id: 'md', label: 'MD' },
    { id: 'lg', label: 'LG' }
  ];

  readonly registerOptions: UiSelectOption[] = [
    { value: 'literary', label: 'Literary Fiction (Editorial Serif)' },
    { value: 'academic', label: 'Academic Monograph (Structured)' },
    { value: 'legal', label: 'Legal Brief (Precision)' },
    { value: 'screenplay', label: 'Screenplay (Monospace)' }
  ];

  readonly activeSnippet = computed(() =>
    this.snippetFormat() === 'css'
      ? this.designSystem.exportCssSnippet()
      : this.designSystem.exportTailwindConfigSnippet()
  );

  setWorkspaceTab(id: string) {
    if (id === 'tokens' || id === 'gallery' || id === 'audit') {
      this.activeTab.set(id);
    }
  }

  setThemeMode(mode: string) {
    if (mode === 'light' || mode === 'dark' || mode === 'system') {
      this.themeService.setTheme(mode as ThemeMode);
    }
  }

  setRadiusScale(scale: string) {
    if (scale === 'sharp' || scale === 'editorial' || scale === 'soft') {
      this.designSystem.setRadiusScale(scale as RadiusScaleId);
    }
  }

  setDensityScale(scale: string) {
    if (scale === 'compact' || scale === 'comfortable') {
      this.designSystem.setDensityScale(scale as DensityScaleId);
    }
  }

  selectAccent(id: AccentPresetId) {
    this.designSystem.setAccentPreset(id);
  }

  setSnippetFormat(fmt: string) {
    if (fmt === 'css' || fmt === 'tailwind') {
      this.snippetFormat.set(fmt);
    }
  }

  setDemoButtonSize(size: string) {
    if (size === 'xs' || size === 'sm' || size === 'md' || size === 'lg') {
      this.demoButtonSize.set(size);
    }
  }

  simulateLoading() {
    this.demoLoading.set(true);
    setTimeout(() => this.demoLoading.set(false), 1400);
  }

  async copySnippet() {
    const text = this.activeSnippet();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    this.snippetCopied.set(true);
    setTimeout(() => this.snippetCopied.set(false), 2000);
  }
}
