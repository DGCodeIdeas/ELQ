import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import {
  AccentPresetId,
  DensityScaleId,
  DesignSystemService,
  MobileModalStyle,
  RadiusScaleId
} from '../../services/design-system.service';
import { ThemeMode, ThemeService } from '../../services/theme.service';
import { copyTextSafely } from '../../utils/clipboard.util';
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
    MatIconModule,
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
  styles: [`
    .ds-modal-stack {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .ds-mobile-tabs {
      margin-bottom: 16px;
    }
    .ds-desktop-tabs {
      display: none;
    }
    @media (min-width: 1024px) {
      .ds-mobile-tabs { display: none; }
      .ds-desktop-tabs { display: block; }
    }
    .ds-deck-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      margin-bottom: 16px;
      border: none;
    }
    .ds-h3 {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--ds-text-primary);
    }
    .ds-sub {
      margin: 3px 0 0;
      font-size: 0.78125rem;
      color: var(--ds-text-muted);
      line-height: 1.45;
    }
    .ds-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 18px;
    }
    .ds-grid-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .ds-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 900px) {
      .ds-grid-3,
      .ds-grid-4 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .ds-grid-2 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 560px) {
      .ds-grid-3,
      .ds-grid-4 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .ds-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .ds-label-upper {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ds-text-secondary);
    }
    .ds-hint {
      margin: 0;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      line-height: 1.4;
    }
    .ds-accent-section {
      margin-top: 18px;
      padding-top: 16px;
      border: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ds-preset-card {
      padding: 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-surface);
      color: var(--ds-text-primary);
      text-align: left;
      cursor: pointer;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .ds-preset-card:hover {
      background-color: var(--ds-bg-subtle);
    }
    .ds-preset-card--selected {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .ds-swatch {
      width: 16px;
      height: 16px;
      border-radius: var(--ds-radius-sm);
      border: none;
      box-shadow: var(--ds-shadow-xs);
      flex-shrink: 0;
      margin-top: 2px;
    }
    .ds-swatch-lg {
      width: 20px;
      height: 20px;
      border-radius: var(--ds-radius-sm);
      border: none;
      box-shadow: var(--ds-shadow-xs);
      flex-shrink: 0;
    }
    .ds-panel-head {
      padding: 12px 16px;
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .ds-token-row {
      padding: 10px 16px;
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 0.78125rem;
    }
    .ds-token-row:nth-child(even) {
      background-color: var(--ds-bg-elevated);
    }
    .ds-code-pre {
      margin: 0;
      padding: 16px;
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      line-height: 1.55;
      color: var(--ds-text-secondary);
      background-color: var(--ds-bg-canvas);
      overflow-x: auto;
      user-select: all;
    }
    .ds-matrix-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .ds-audit-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border: none;
      border-radius: var(--ds-radius-sm);
      font-size: 0.78125rem;
    }
    .ds-audit-row:nth-child(odd) {
      background-color: var(--ds-bg-elevated);
    }
    .ds-checklist {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 0.78125rem;
      color: var(--ds-text-secondary);
      line-height: 1.5;
    }
    .ds-checklist li {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .ds-inline-code {
      font-family: var(--eloqui-font-mono);
      font-size: 0.71875rem;
      background-color: var(--ds-bg-subtle);
      padding: 1px 5px;
      border-radius: var(--ds-radius-sm);
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="md" ariaLabel="Eloqui Material Design 3 Studio" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Material Design 3"
        title="Editorial UI Tokens & Component Playground"
        subtitle="Angular Material M3 system tokens synced in real time across Warm Parchment Light & Warm Charcoal Dark"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">palette</mat-icon>
        </div>

        <div modal-header-actions class="ds-desktop-tabs">
          <app-ui-segmented-tabs
            [tabs]="workspaceTabs"
            [activeId]="activeTab()"
            size="sm"
            (activeIdChange)="setWorkspaceTab($event)"
          ></app-ui-segmented-tabs>
        </div>
      </app-ui-modal-header>

      <div class="ds-mobile-tabs">
        <app-ui-segmented-tabs
          [tabs]="workspaceTabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="sm"
          (activeIdChange)="setWorkspaceTab($event)"
        ></app-ui-segmented-tabs>
      </div>

      @if (activeTab() === 'tokens') {
        <div class="ds-modal-stack">
          <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle" shadow="xs">
            <div class="ds-deck-head">
              <div>
                <h3 class="ds-h3">Live M3 Theme & Token Playground</h3>
                <p class="ds-sub">
                  Adjustments update --mat-sys-* and --ds-* CSS variables on the root document in real time across the entire Eloqui studio.
                </p>
              </div>
              @if (designSystem.isModified()) {
                <app-ui-button variant="outline" size="xs" (click)="designSystem.resetDefaults()">
                  Reset Defaults
                </app-ui-button>
              }
            </div>

            <div class="ds-grid-4">
              <div class="ds-col">
                <span class="ds-label-upper">Color Mode</span>
                <app-ui-segmented-tabs
                  [tabs]="themeTabs"
                  [activeId]="themeService.currentTheme()"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setThemeMode($event)"
                ></app-ui-segmented-tabs>
                <p class="ds-hint">
                  Active surface: <strong>{{ themeService.isDark() ? 'Warm Charcoal (#1a1917)' : 'Parchment (#faf8f5)' }}</strong>
                </p>
              </div>

              <div class="ds-col">
                <span class="ds-label-upper">Corner Geometry</span>
                <app-ui-segmented-tabs
                  [tabs]="radiusTabs"
                  [activeId]="designSystem.config().radiusScale"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setRadiusScale($event)"
                ></app-ui-segmented-tabs>
                <p class="ds-hint eloqui-mono">
                  md: {{ designSystem.activeRadius().md }} · lg: {{ designSystem.activeRadius().lg }}
                </p>
              </div>

              <div class="ds-col">
                <span class="ds-label-upper">Interface Density</span>
                <app-ui-segmented-tabs
                  [tabs]="densityTabs"
                  [activeId]="designSystem.config().densityScale"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setDensityScale($event)"
                ></app-ui-segmented-tabs>
                <p class="ds-hint">
                  {{ designSystem.activeDensity().description }}
                </p>
              </div>

              <div class="ds-col">
                <span class="ds-label-upper">Mobile Dialog Layout</span>
                <app-ui-segmented-tabs
                  [tabs]="mobileModalTabs"
                  [activeId]="designSystem.mobileModalStyle()"
                  [fullWidth]="true"
                  size="sm"
                  (activeIdChange)="setMobileModalStyle($event)"
                ></app-ui-segmented-tabs>
                <p class="ds-hint">
                  {{ designSystem.mobileModalStyle() === 'bottom_sheet' ? 'Thumb-friendly bottom sheet with drag handle' : (designSystem.mobileModalStyle() === 'fullscreen' ? 'Edge-to-edge distraction-free view' : 'Compact centered floating dialog') }}
                </p>
              </div>
            </div>

            <div class="ds-accent-section">
              <span class="ds-label-upper">Material 3 Editorial Accent Palette</span>
              <div class="ds-grid-4">
                @for (preset of designSystem.accentPresets; track preset.id) {
                  <button
                    type="button"
                    (click)="selectAccent(preset.id)"
                    class="ds-preset-card ds-focus-ring"
                    [class.ds-preset-card--selected]="designSystem.config().accentPreset === preset.id"
                  >
                    <span
                      class="ds-swatch"
                      [style.backgroundColor]="themeService.isDark() ? preset.dark.accent : preset.light.accent"
                    ></span>
                    <div style="min-width:0;">
                      <div style="font-size:0.78125rem;font-weight:600;color:var(--ds-text-primary);">{{ preset.label }}</div>
                      <p class="ds-hint" style="margin-top:2px;">{{ preset.description }}</p>
                    </div>
                  </button>
                }
              </div>
            </div>
          </app-ui-container>

          <div class="ds-grid-2">
            <app-ui-container surface="surface" padding="none" radius="lg" border="subtle">
              <div class="ds-panel-head">
                <span class="ds-label-upper">M3 Surface & Outline Tokens</span>
                <span class="eloqui-mono" style="font-size:0.71875rem;color:var(--ds-text-muted);">{{ designSystem.surfaceTokens.length }} tokens</span>
              </div>
              <div>
                @for (token of designSystem.surfaceTokens; track token.cssVar) {
                  <div class="ds-token-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      <span
                        class="ds-swatch-lg"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div style="min-width:0;">
                        <div style="font-weight:600;color:var(--ds-text-primary);">{{ token.name }}</div>
                        <div style="font-size:0.71875rem;color:var(--ds-text-muted);">{{ token.usage }}</div>
                      </div>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                      <div class="eloqui-mono" style="font-size:0.71875rem;color:var(--ds-accent-text);">{{ token.m3Token }}</div>
                      <div class="eloqui-mono" style="font-size:0.6875rem;color:var(--ds-text-muted);">{{ token.cssVar }}</div>
                    </div>
                  </div>
                }
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="none" radius="lg" border="subtle">
              <div class="ds-panel-head">
                <span class="ds-label-upper">Ink & Semantic Status Tokens</span>
                <span class="eloqui-mono" style="font-size:0.71875rem;color:var(--ds-text-muted);">WCAG AA+</span>
              </div>
              <div>
                @for (token of designSystem.inkTokens; track token.cssVar) {
                  <div class="ds-token-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      <span
                        class="ds-swatch-lg"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div style="min-width:0;">
                        <div style="font-weight:600;color:var(--ds-text-primary);">{{ token.name }}</div>
                        <div style="font-size:0.71875rem;color:var(--ds-text-muted);">{{ token.contrastNote }} · {{ token.usage }}</div>
                      </div>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                      <div class="eloqui-mono" style="font-size:0.71875rem;color:var(--ds-accent-text);">{{ token.m3Token }}</div>
                      <div class="eloqui-mono" style="font-size:0.6875rem;color:var(--ds-text-muted);">{{ themeService.isDark() ? token.darkValue : token.lightValue }}</div>
                    </div>
                  </div>
                }
                @for (token of designSystem.semanticTokens(); track token.cssVar) {
                  <div class="ds-token-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      <span
                        class="ds-swatch-lg"
                        [style.backgroundColor]="themeService.isDark() ? token.darkValue : token.lightValue"
                      ></span>
                      <div style="min-width:0;">
                        <div style="font-weight:600;color:var(--ds-text-primary);">{{ token.name }}</div>
                        <div style="font-size:0.71875rem;color:var(--ds-text-muted);">{{ token.usage }}</div>
                      </div>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                      <div class="eloqui-mono" style="font-size:0.71875rem;color:var(--ds-text-secondary);">{{ token.m3Token }}</div>
                      <div class="eloqui-mono" style="font-size:0.6875rem;color:var(--ds-text-muted);">{{ themeService.isDark() ? token.darkValue : token.lightValue }}</div>
                    </div>
                  </div>
                }
              </div>
            </app-ui-container>
          </div>

          <app-ui-container surface="surface" padding="none" radius="lg" border="subtle">
            <div class="ds-panel-head">
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                <span class="ds-label-upper">Material 3 Configuration Export</span>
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
            <pre class="ds-code-pre">{{ activeSnippet() }}</pre>
          </app-ui-container>
        </div>
      }

      @if (activeTab() === 'gallery') {
        <div class="ds-modal-stack">
          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
            <div class="ds-deck-head">
              <div>
                <h3 class="ds-h3">Action Buttons</h3>
                <p class="ds-sub">Unified M3 variants, single-line sizing, loading spinners, and keyboard focus rings.</p>
              </div>
              <div class="ds-matrix-row">
                <app-ui-segmented-tabs
                  [tabs]="buttonSizeTabs"
                  [activeId]="demoButtonSize()"
                  size="sm"
                  (activeIdChange)="setDemoButtonSize($event)"
                ></app-ui-segmented-tabs>
                <app-ui-button variant="outline" size="sm" [active]="demoLoading()" (click)="simulateLoading()">
                  {{ demoLoading() ? 'Loading...' : 'Test Loading' }}
                </app-ui-button>
                <app-ui-button variant="ghost" size="sm" [active]="demoDisabled()" (click)="demoDisabled.set(!demoDisabled())">
                  {{ demoDisabled() ? 'Disabled: On' : 'Disabled: Off' }}
                </app-ui-button>
              </div>
            </div>

            <div class="ds-matrix-row">
              <app-ui-button variant="primary" [size]="demoButtonSize()" [loading]="demoLoading()" [disabled]="demoDisabled()">Primary Action</app-ui-button>
              <app-ui-button variant="secondary" [size]="demoButtonSize()" [disabled]="demoDisabled()">Secondary</app-ui-button>
              <app-ui-button variant="outline" [size]="demoButtonSize()" [disabled]="demoDisabled()">Outline</app-ui-button>
              <app-ui-button variant="subtle" [size]="demoButtonSize()" [disabled]="demoDisabled()">Subtle</app-ui-button>
              <app-ui-button variant="ghost" [size]="demoButtonSize()" [disabled]="demoDisabled()">Ghost</app-ui-button>
              <app-ui-button variant="success" [size]="demoButtonSize()" [disabled]="demoDisabled()">Verified</app-ui-button>
              <app-ui-button variant="danger" [size]="demoButtonSize()" [disabled]="demoDisabled()">Destructive</app-ui-button>
            </div>
          </app-ui-container>

          <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
            <div class="ds-deck-head">
              <div>
                <h3 class="ds-h3">Form Fields, Inputs, Selects & Textareas</h3>
                <p class="ds-sub">Two-way bound via Angular ControlValueAccessor with inline error and helper states.</p>
              </div>
              <app-ui-button variant="outline" size="xs" (click)="demoForceErrors.set(!demoForceErrors())">
                {{ demoForceErrors() ? 'Clear Validation Errors' : 'Preview Error State' }}
              </app-ui-button>
            </div>

            <div class="ds-grid-2">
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

          <div class="ds-grid-2">
            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
              <div style="margin-bottom:12px;">
                <h3 class="ds-h3">Surface Containers</h3>
                <p class="ds-sub">Single-elevation M3 surfaces separated by tonal steps and 1px hairlines.</p>
              </div>
              <div class="ds-grid-2">
                <app-ui-container surface="canvas" padding="sm" radius="md" border="subtle">
                  <div style="font-size:0.78125rem;font-weight:600;color:var(--ds-text-primary);">Canvas</div>
                  <div class="ds-hint">Root workspace backdrop</div>
                </app-ui-container>
                <app-ui-container surface="elevated" padding="sm" radius="md" border="subtle">
                  <div style="font-size:0.78125rem;font-weight:600;color:var(--ds-text-primary);">Elevated</div>
                  <div class="ds-hint">Cards & modal headers</div>
                </app-ui-container>
                <app-ui-container surface="subtle" padding="sm" radius="md" border="subtle">
                  <div style="font-size:0.78125rem;font-weight:600;color:var(--ds-text-primary);">Subtle</div>
                  <div class="ds-hint">Recessed wells & tracks</div>
                </app-ui-container>
                <app-ui-container surface="accent" padding="sm" radius="md" border="accent" [interactive]="true" [selected]="true">
                  <div style="font-size:0.78125rem;font-weight:600;color:var(--ds-accent-text);">Accent Selected</div>
                  <div class="ds-hint">Active option container</div>
                </app-ui-container>
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
              <div class="ds-deck-head" style="margin-bottom:12px;padding-bottom:10px;">
                <div>
                  <h3 class="ds-h3">Alert Callouts</h3>
                  <p class="ds-sub">Full-perimeter 1px hairline borders with soft translucent fills.</p>
                </div>
                @if (dismissedCallout()) {
                  <app-ui-button variant="ghost" size="xs" (click)="dismissedCallout.set(false)">Restore</app-ui-button>
                }
              </div>

              <div class="ds-col">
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

      @if (activeTab() === 'audit') {
        <div class="ds-modal-stack">
          <app-ui-alert-callout
            tone="info"
            title="Material Design 3 Editorial Principles"
            description="Every primitive follows WCAG AA minimum contrast (4.5:1+), 40px+ interactive targets, hairline framing without decorative left stripes, and reduced-motion respect."
          ></app-ui-alert-callout>

          <div class="ds-grid-2">
            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
              <span class="ds-label-upper" style="margin-bottom:10px;">Contrast & Legibility Targets</span>
              <div>
                <div class="ds-audit-row">
                  <span style="color:var(--ds-text-secondary);">Warm Cream (#f3efe6) on Charcoal (#1a1917)</span>
                  <span class="eloqui-mono" style="font-weight:700;color:var(--ds-success-text);">13.8 : 1 AAA</span>
                </div>
                <div class="ds-audit-row">
                  <span style="color:var(--ds-text-secondary);">Warm Ink (#2c2824) on Parchment (#faf8f5)</span>
                  <span class="eloqui-mono" style="font-weight:700;color:var(--ds-success-text);">12.6 : 1 AAA</span>
                </div>
                <div class="ds-audit-row">
                  <span style="color:var(--ds-text-secondary);">Secondary Cream (#d6d0c4) on Elevated (#272522)</span>
                  <span class="eloqui-mono" style="font-weight:700;color:var(--ds-success-text);">9.5 : 1 AAA</span>
                </div>
                <div class="ds-audit-row">
                  <span style="color:var(--ds-text-secondary);">Muted Taupe (#a8a195) on Elevated (#272522)</span>
                  <span class="eloqui-mono" style="font-weight:700;color:var(--ds-success-text);">5.8 : 1 AA</span>
                </div>
              </div>
            </app-ui-container>

            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
              <span class="ds-label-upper" style="margin-bottom:10px;">Component Ergonomics Checklist</span>
              <ul class="ds-checklist">
                <li>
                  <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-success-text);font-size:16px;width:16px;height:16px;">check_circle</mat-icon>
                  <span>Single-line <code class="ds-inline-code">whitespace-nowrap</code> buttons with explicit loading & disabled states.</span>
                </li>
                <li>
                  <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-success-text);font-size:16px;width:16px;height:16px;">check_circle</mat-icon>
                  <span>Keyboard <code class="ds-inline-code">focus-visible</code> halo synced with active Material 3 accent preset.</span>
                </li>
                <li>
                  <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-success-text);font-size:16px;width:16px;height:16px;">check_circle</mat-icon>
                  <span>Modal shell coordinates backdrop dismiss, Escape key handler, and sticky header/footer.</span>
                </li>
                <li>
                  <mat-icon fontSet="material-symbols-rounded" style="color:var(--ds-success-text);font-size:16px;width:16px;height:16px;">check_circle</mat-icon>
                  <span>Zero decorative capsule pills on static metadata; clean tabular-nums readouts instead.</span>
                </li>
              </ul>
            </app-ui-container>
          </div>
        </div>
      }

      <app-ui-modal-footer align="between" tone="elevated">
        <div footer-start>
          <span class="eloqui-mono" style="font-size:0.71875rem;">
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
  readonly snippetFormat = signal<'css' | 'm3'>('css');
  readonly snippetCopied = signal<boolean>(false);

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

  readonly mobileModalTabs: UiSegmentedTab[] = [
    { id: 'bottom_sheet', label: 'Sheet' },
    { id: 'fullscreen', label: 'Full' },
    { id: 'centered', label: 'Center' }
  ];

  readonly snippetTabs: UiSegmentedTab[] = [
    { id: 'css', label: 'CSS Variables' },
    { id: 'm3', label: 'Material 3 Config' }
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
      : this.designSystem.exportMaterialThemeSnippet()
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

  setMobileModalStyle(style: string) {
    if (style === 'bottom_sheet' || style === 'fullscreen' || style === 'centered') {
      this.designSystem.setMobileModalStyle(style as MobileModalStyle);
    }
  }

  selectAccent(id: AccentPresetId) {
    this.designSystem.setAccentPreset(id);
  }

  setSnippetFormat(fmt: string) {
    if (fmt === 'css' || fmt === 'm3') {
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
    const copied = await copyTextSafely(text);
    if (copied) {
      this.snippetCopied.set(true);
      setTimeout(() => this.snippetCopied.set(false), 2000);
    }
  }
}
