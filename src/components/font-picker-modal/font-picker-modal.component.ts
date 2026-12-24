import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { FontService, FontProvider, FontCategory, FontItem } from '../../services/font.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  FormFieldComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  UiSegmentedTab
} from '../ui';

@Component({
  selector: 'app-font-picker-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    SegmentedTabsComponent,
    ContainerComponent,
    ButtonComponent,
    FormFieldComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .fp-nav-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 22px;
      border: none;
      background-color: var(--ds-bg-elevated);
    }
    .fp-active-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.75rem;
      color: var(--ds-text-muted);
    }
    .fp-active-name {
      padding: 3px 9px;
      border-radius: var(--ds-radius-sm);
      background-color: var(--ds-accent-soft);
      border: none;
      color: var(--ds-accent-text);
      font-weight: 600;
      max-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fp-stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .fp-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .fp-search-wrap {
      position: relative;
      flex: 1 1 260px;
      min-width: 0;
    }
    .fp-search-icon {
      position: absolute;
      left: 11px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 16px !important;
      width: 16px !important;
      height: 16px !important;
      line-height: 16px !important;
      color: var(--ds-text-muted);
      pointer-events: none;
    }
    .fp-search-input {
      width: 100%;
      padding: 8px 96px 8px 34px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-primary);
      font-size: 0.8125rem;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .fp-search-input::placeholder {
      color: var(--ds-text-muted);
    }
    .fp-search-input:focus {
      outline: none;
      background-color: var(--ds-bg-elevated);
      box-shadow: var(--ds-shadow-xs);
    }
    .fp-search-fetch {
      position: absolute;
      right: 5px;
      top: 50%;
      transform: translateY(-50%);
    }
    .fp-chip-strip {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 2px;
    }
    .fp-filter-btn {
      height: 32px;
      padding: 0 11px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
      font-size: 0.75rem;
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .fp-filter-btn:hover {
      background-color: var(--ds-bg-hover);
      color: var(--ds-text-primary);
    }
    .fp-filter-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .fp-remote-bar {
      padding: 12px 14px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-accent-soft);
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.75rem;
    }
    .fp-remote-info {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--ds-accent-text);
      font-weight: 600;
    }
    .fp-remote-sub {
      color: var(--ds-text-secondary);
      font-weight: 400;
    }
    .fp-remote-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .fp-font-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 760px) {
      .fp-font-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .fp-font-card {
      padding: 14px;
      border-radius: var(--ds-radius-lg);
      border: none;
      background-color: var(--ds-bg-elevated);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .fp-font-card:hover {
      box-shadow: var(--ds-shadow-xs);
    }
    .fp-font-card--active {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .fp-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .fp-card-identity {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .fp-font-name {
      font-size: 0.9375rem;
      font-weight: 700;
      color: var(--ds-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fp-tag {
      padding: 2px 6px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.625rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .fp-tag--google { background-color: var(--ds-danger-soft); color: var(--ds-danger-text); }
    .fp-tag--bunny { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .fp-tag--fontshare { background-color: var(--ds-info-soft); color: var(--ds-info-text); }
    .fp-tag--fontsource { background-color: var(--ds-warning-soft); color: var(--ds-warning-text); }
    .fp-tag--system { background-color: var(--ds-bg-subtle); color: var(--ds-text-secondary); }
    .fp-tag--custom { background-color: var(--ds-accent-soft); color: var(--ds-accent-text); }

    .fp-cat-label {
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      text-transform: capitalize;
    }
    .fp-status-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.625rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .fp-status-chip--offline { background-color: var(--ds-success-soft); color: var(--ds-success-text); }
    .fp-status-chip--temp { background-color: var(--ds-info-soft); color: var(--ds-info-text); }
    .fp-status-chip--system { background-color: var(--ds-bg-subtle); color: var(--ds-text-secondary); }
    .fp-status-text { font-size: 0.625rem; color: var(--ds-text-muted); }

    .fp-card-desc {
      margin: 4px 0 8px;
      font-size: 0.71875rem;
      color: var(--ds-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fp-sample-box {
      padding: 10px 12px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      border: none;
      color: var(--ds-text-primary);
      font-size: 0.875rem;
      line-height: 1.55;
      user-select: text;
    }
    .fp-card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 8px;
      border: none;
      flex-wrap: wrap;
    }
    .fp-btn-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .fp-tuner-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 680px) {
      .fp-tuner-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .fp-slider-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 8px 0;
    }
    .fp-range {
      flex: 1 1 auto;
      accent-color: var(--ds-accent);
      cursor: pointer;
    }
    .fp-preset-links {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding-top: 4px;
    }
    .fp-preset-link {
      border: none;
      background: transparent;
      color: var(--ds-text-secondary);
      font-size: 0.71875rem;
      cursor: pointer;
      padding: 2px 4px;
    }
    .fp-preset-link:hover {
      color: var(--ds-accent-text);
    }
    @media (max-width: 640px) {
      .fp-preset-links {
        flex-wrap: wrap;
        gap: 6px;
      }
      .fp-preset-link {
        min-height: 40px;
        padding: 6px 10px;
        font-size: 0.78125rem;
      }
      .fp-card-head {
        flex-wrap: wrap;
      }
      .fp-btn-group {
        width: 100%;
        flex-wrap: wrap;
      }
    }
    .fp-sandbox-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .fp-bundle-card {
      padding: 14px 16px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-accent-soft);
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .fp-bundle-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .fp-offline-row {
      padding: 12px 14px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .fp-btn-icon {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      line-height: 15px !important;
    }
    .fp-custom-wrap {
      max-width: 34rem;
      margin-inline: auto;
      width: 100%;
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="none" ariaLabel="Typography and Font Studio" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Multi-Source & Offline"
        title="Typography & Font Studio"
        subtitle="Google Fonts, Bunny, Fontshare, Fontsource & permanent offline font storage"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary eloqui-display" style="font-size: 1.125rem; font-weight: 700;">
          Aa
        </div>
      </app-ui-modal-header>

      <div class="fp-nav-bar">
        <app-ui-segmented-tabs
          [tabs]="tabItems()"
          [activeId]="activeTab()"
          size="sm"
          ariaLabel="Typography Studio Sections"
          (activeIdChange)="onTabChange($event)"
        ></app-ui-segmented-tabs>

        <div class="fp-active-pill">
          <span>Active:</span>
          <span class="fp-active-name">{{ fontService.activeBodyFont().name }}</span>
        </div>
      </div>

      <div class="m3-dialog-body custom-scrollbar">
        <!-- ================= TAB 1: FONT CATALOG ================= -->
        @if (activeTab() === 'catalog') {
          <div class="fp-stack">
            <div class="fp-toolbar">
              <div class="fp-search-wrap">
                <mat-icon fontSet="material-symbols-rounded" class="fp-search-icon">search</mat-icon>
                <input
                  type="text"
                  [value]="fontService.searchQuery()"
                  (input)="fontService.searchQuery.set($any($event.target).value)"
                  placeholder="Search by font name (e.g. Spectral, Caveat, Roboto, Oswald)..."
                  class="fp-search-input"
                />
                @if (fontService.searchQuery().trim().length > 2) {
                  <div class="fp-search-fetch">
                    <app-ui-button variant="primary" size="xs" (click)="loadSearchedFontFromRemote()">
                      Fetch Font
                    </app-ui-button>
                  </div>
                }
              </div>

              <div class="fp-chip-strip no-scrollbar">
                @for (prov of providers; track prov.id) {
                  <button
                    type="button"
                    (click)="fontService.selectedProviderFilter.set(prov.id)"
                    class="ds-focus-ring fp-filter-btn"
                    [class.fp-filter-btn--active]="fontService.selectedProviderFilter() === prov.id"
                  >
                    {{ prov.label }}
                  </button>
                }
              </div>
            </div>

            <div class="fp-remote-bar">
              <div class="fp-remote-info">
                <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">cloud_download</mat-icon>
                <span>Remote Registries:</span>
                <span class="fp-remote-sub">Google Fonts, Bunny Fonts, Fontshare &amp; Fontsource</span>
              </div>

              <div class="fp-remote-actions">
                <app-ui-button
                  variant="primary"
                  size="xs"
                  title="Load more fonts from the active remote site into your local catalog"
                  (click)="triggerRemoteFetch(fontService.selectedProviderFilter())"
                >
                  <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">download</mat-icon>
                  <span>Load Remote List</span>
                </app-ui-button>

                <app-ui-button
                  variant="secondary"
                  size="xs"
                  title="Scan fonts installed directly on your Mac, Windows, or Linux system"
                  (click)="fontService.queryLocalSystemFonts()"
                >
                  <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">desktop_windows</mat-icon>
                  <span>Scan OS Fonts</span>
                </app-ui-button>
              </div>
            </div>

            @if (fontService.remoteFetchStatus()) {
              <app-ui-alert-callout tone="success" [compact]="true" [description]="fontService.remoteFetchStatus() || ''"></app-ui-alert-callout>
            }

            @if (fontService.isDownloading()) {
              <app-ui-alert-callout tone="accent" [compact]="true" [hasCustomIcon]="true" [description]="fontService.downloadProgress() || 'Downloading font assets...'">
                <mat-spinner callout-icon diameter="16" strokeWidth="2.5"></mat-spinner>
              </app-ui-alert-callout>
            }

            @if (fontService.downloadError()) {
              <app-ui-alert-callout
                tone="danger"
                [compact]="true"
                title="Offline Font Download Failed"
                [description]="fontService.downloadError()!"
              >
                <div callout-actions>
                  <app-ui-button variant="ghost" size="xs" (click)="fontService.clearDownloadError()">
                    Dismiss
                  </app-ui-button>
                </div>
              </app-ui-alert-callout>
            }

            <div class="fp-chip-strip no-scrollbar">
              <span class="m3-section-label" style="margin: 0 4px 0 0;">Style:</span>
              @for (cat of categories; track cat.id) {
                <button
                  type="button"
                  (click)="fontService.selectedCategoryFilter.set(cat.id)"
                  class="ds-focus-ring fp-filter-btn"
                  [class.fp-filter-btn--active]="fontService.selectedCategoryFilter() === cat.id"
                >
                  {{ cat.label }}
                </button>
              }
            </div>

            <div class="fp-font-grid">
              @for (font of fontService.filteredFonts(); track font.id) {
                <div
                  class="fp-font-card"
                  [class.fp-font-card--active]="font.id === fontService.settings().bodyFontId"
                >
                  <div>
                    <div class="fp-card-head">
                      <div class="fp-card-identity">
                        <span class="fp-font-name" [style.fontFamily]="font.family">{{ font.name }}</span>
                        <span [class]="'fp-tag ' + getProviderBadgeClass(font.provider)">{{ font.provider }}</span>
                        <span class="fp-cat-label">{{ font.category }}</span>
                      </div>

                      <div>
                        @if (font.provider === 'system') {
                          <span class="fp-status-chip fp-status-chip--system">System (0 KB)</span>
                        } @else if (font.isOffline) {
                          <span class="fp-status-chip fp-status-chip--offline" title="Stored in IndexedDB for offline writing">
                            <mat-icon fontSet="material-symbols-rounded" style="font-size: 12px; width: 12px; height: 12px; line-height: 12px;">check</mat-icon>
                            <span>Offline ({{ (font.offlineSize || 0) / 1024 | number:'1.0-0' }} KB)</span>
                          </span>
                        } @else if (font.isTempCached) {
                          <span class="fp-status-chip fp-status-chip--temp" title="Cached in browser session memory">Temp Cached</span>
                        } @else {
                          <span class="fp-status-text">Remote CDN</span>
                        }
                      </div>
                    </div>

                    <p class="fp-card-desc">{{ font.description }}</p>

                    <div class="fp-sample-box" [style.fontFamily]="font.family">
                      {{ font.sampleText || 'The quiet lantern flickered against the damp stone of the harbor.' }}
                    </div>
                  </div>

                  <div class="fp-card-foot">
                    <div class="fp-btn-group">
                      <app-ui-button
                        [variant]="font.id === fontService.settings().bodyFontId ? 'primary' : 'secondary'"
                        size="xs"
                        (click)="fontService.setBodyFont(font)"
                      >
                        {{ font.id === fontService.settings().bodyFontId ? 'Body Active' : 'Use as Body' }}
                      </app-ui-button>

                      <app-ui-button
                        [variant]="font.id === fontService.settings().headingFontId ? 'primary' : 'ghost'"
                        size="xs"
                        (click)="fontService.setHeadingFont(font)"
                      >
                        {{ font.id === fontService.settings().headingFontId ? 'Headings Active' : 'Heading' }}
                      </app-ui-button>
                    </div>

                    @if (font.provider !== 'system') {
                      <div class="fp-btn-group">
                        @if (!font.isOffline && !font.isTempCached) {
                          <app-ui-button
                            variant="outline"
                            size="xs"
                            title="Temporarily cache stylesheet in browser session"
                            (click)="fontService.saveFontTemporaryCache(font)"
                          >
                            Temp Cache
                          </app-ui-button>
                        }

                        @if (font.isOffline) {
                          <app-ui-button
                            variant="danger"
                            size="xs"
                            [iconOnly]="true"
                            ariaLabel="Delete from offline storage"
                            title="Delete from offline storage"
                            (click)="fontService.removeFontOffline(font.id)"
                          >
                            <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">delete</mat-icon>
                          </app-ui-button>
                        } @else {
                          <app-ui-button
                            variant="subtle"
                            size="xs"
                            [loading]="fontService.downloadingFontId() === font.id"
                            [disabled]="fontService.isDownloading()"
                            title="Download WOFF2 font files to IndexedDB for offline writing"
                            (click)="downloadFontOffline(font)"
                          >
                            @if (fontService.downloadingFontId() !== font.id) {
                              <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">download</mat-icon>
                            }
                            <span>{{ fontService.downloadingFontId() === font.id ? 'Downloading...' : 'Download Offline' }}</span>
                          </app-ui-button>
                        }
                      </div>
                    }
                  </div>
                </div>
              }
            </div>

            @if (fontService.filteredFonts().length === 0) {
              <app-ui-container surface="elevated" padding="lg" radius="lg" border="subtle">
                <div style="text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px;">
                  <p class="m3-body-text">No fonts match "{{ fontService.searchQuery() }}" in the current catalog filter.</p>
                  <app-ui-button variant="primary" size="sm" (click)="loadSearchedFontFromRemote()">
                    Query &amp; Add "{{ fontService.searchQuery() }}" from Google Fonts
                  </app-ui-button>
                </div>
              </app-ui-container>
            }
          </div>
        }

        <!-- ================= TAB 2: TYPOGRAPHY TUNER ================= -->
        @if (activeTab() === 'tuner') {
          <div class="fp-stack">
            <div class="fp-tuner-grid">
              <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <span class="m3-field-label">Editor Font Size</span>
                  <span class="eloqui-mono" style="font-size: 0.78125rem; font-weight: 700; color: var(--ds-accent-text);">
                    {{ fontService.settings().fontSize }}px
                  </span>
                </div>
                <div class="fp-slider-row">
                  <span class="eloqui-mono" style="font-size: 0.75rem; color: var(--ds-text-muted);">14</span>
                  <input
                    type="range"
                    min="14"
                    max="24"
                    step="1"
                    [value]="fontService.settings().fontSize"
                    (input)="fontService.setFontSize(+$any($event.target).value)"
                    class="fp-range"
                    aria-label="Editor font size"
                  />
                  <span class="eloqui-mono" style="font-size: 0.75rem; color: var(--ds-text-muted);">24</span>
                </div>
                <div class="fp-preset-links">
                  <button type="button" (click)="fontService.setFontSize(15)" class="fp-preset-link">Compact (15px)</button>
                  <button type="button" (click)="fontService.setFontSize(17)" class="fp-preset-link" style="font-weight: 600;">Standard (17px)</button>
                  <button type="button" (click)="fontService.setFontSize(20)" class="fp-preset-link">Spacious (20px)</button>
                </div>
              </app-ui-container>

              <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <span class="m3-field-label">Line Height (Leading)</span>
                  <span class="eloqui-mono" style="font-size: 0.78125rem; font-weight: 700; color: var(--ds-accent-text);">
                    {{ fontService.settings().lineHeight }}
                  </span>
                </div>
                <div class="fp-slider-row">
                  <span class="eloqui-mono" style="font-size: 0.75rem; color: var(--ds-text-muted);">1.4</span>
                  <input
                    type="range"
                    min="1.4"
                    max="2.3"
                    step="0.05"
                    [value]="fontService.settings().lineHeight"
                    (input)="fontService.setLineHeight(+$any($event.target).value)"
                    class="fp-range"
                    aria-label="Line height"
                  />
                  <span class="eloqui-mono" style="font-size: 0.75rem; color: var(--ds-text-muted);">2.3</span>
                </div>
                <div class="fp-preset-links">
                  <button type="button" (click)="fontService.setLineHeight(1.5)" class="fp-preset-link">Tight (1.5)</button>
                  <button type="button" (click)="fontService.setLineHeight(1.75)" class="fp-preset-link" style="font-weight: 600;">Literary (1.75)</button>
                  <button type="button" (click)="fontService.setLineHeight(2.0)" class="fp-preset-link">Double (2.0)</button>
                </div>
              </app-ui-container>
            </div>

            <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
              <div class="fp-sandbox-head">
                <span class="m3-section-label" style="margin: 0;">Live Reading Sandbox</span>
                <span style="font-size: 0.75rem; color: var(--ds-text-secondary);">
                  Body: <strong style="color: var(--ds-accent-text);">{{ fontService.activeBodyFont().name }}</strong> ·
                  Heading: <strong style="color: var(--ds-info-text);">{{ fontService.activeHeadingFont().name }}</strong>
                </span>
              </div>

              <h3
                style="margin: 0 0 10px; font-size: 1.375rem; font-weight: 700; color: var(--ds-text-primary);"
                [style.fontFamily]="fontService.activeHeadingFontFamily()"
              >
                Chapter VII: The Obsidian Scriptorium
              </h3>
              <p
                style="margin: 0; color: var(--ds-text-primary);"
                [style.fontFamily]="fontService.activeFontFamily()"
                [style.fontSize]="fontService.activeFontSize()"
                [style.lineHeight]="fontService.activeLineHeight()"
              >
                The ancient parchment felt cool beneath her fingertips. Across the high vault of the reading hall, rain tapped gently against leaded glass, casting ripples of shadow over rows of vellum folios. Every word written in solitude became a sovereign sanctuary against the clamor of the outside world.
              </p>
            </app-ui-container>
          </div>
        }

        <!-- ================= TAB 3: OFFLINE STORAGE ================= -->
        @if (activeTab() === 'offline') {
          <div class="fp-stack">
            <app-ui-container surface="elevated" padding="md" radius="lg" border="subtle">
              <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;">
                <div>
                  <div class="m3-field-label">Permanent Offline Font Storage</div>
                  <p class="m3-body-text" style="font-size: 0.75rem;">
                    Fonts stored locally in IndexedDB remain available offline without external CDN requests.
                  </p>
                </div>
                <span class="fp-active-name eloqui-mono">
                  {{ (fontService.totalOfflineStorageBytes() / 1024) | number:'1.0-1' }} KB used
                </span>
              </div>
            </app-ui-container>

            <div class="fp-bundle-card">
              <div class="fp-bundle-left">
                <div class="m3-dialog-icon m3-dialog-icon--primary">
                  <mat-icon fontSet="material-symbols-rounded">bolt</mat-icon>
                </div>
                <div>
                  <div style="font-size: 0.8125rem; font-weight: 600; color: var(--ds-text-primary);">Top Literary Fonts Offline Bundle</div>
                  <div style="font-size: 0.75rem; color: var(--ds-text-secondary);">Save Merriweather, EB Garamond, Lora, and Alegreya for offline use in one click</div>
                </div>
              </div>
              <app-ui-button
                variant="primary"
                size="sm"
                [loading]="fontService.isDownloading()"
                [disabled]="fontService.isDownloading()"
                (click)="downloadTopLiterarySuite()"
              >
                {{ fontService.isDownloading() ? 'Downloading...' : 'Download Offline Suite' }}
              </app-ui-button>
            </div>

            @if (fontService.isDownloading()) {
              <app-ui-alert-callout tone="accent" [compact]="true" [hasCustomIcon]="true" [description]="fontService.downloadProgress() || 'Downloading font assets...'">
                <mat-spinner callout-icon diameter="16" strokeWidth="2.5"></mat-spinner>
              </app-ui-alert-callout>
            }

            @if (fontService.downloadError()) {
              <app-ui-alert-callout
                tone="danger"
                [compact]="true"
                title="Offline Font Download Failed"
                [description]="fontService.downloadError()!"
              >
                <div callout-actions>
                  <app-ui-button variant="ghost" size="xs" (click)="fontService.clearDownloadError()">
                    Dismiss
                  </app-ui-button>
                </div>
              </app-ui-alert-callout>
            }

            <div class="fp-stack" style="gap: 8px;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <span class="m3-section-label" style="margin: 0;">Saved Offline Fonts ({{ fontService.offlineFontsList().length }})</span>
                @if (fontService.tempCachedFontsList().length > 0) {
                  <app-ui-button variant="ghost" size="xs" (click)="fontService.clearAllTemporaryCaches()">
                    Clear {{ fontService.tempCachedFontsList().length }} temp caches
                  </app-ui-button>
                }
              </div>

              @for (font of fontService.offlineFontsList(); track font.id) {
                <div class="fp-offline-row">
                  <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                    <mat-icon fontSet="material-symbols-rounded" style="color: var(--ds-success-text); font-size: 18px; width: 18px; height: 18px;">offline_pin</mat-icon>
                    <div>
                      <span style="font-weight: 600; color: var(--ds-text-primary);" [style.fontFamily]="font.family">{{ font.name }}</span>
                      <span class="eloqui-mono" style="font-size: 0.6875rem; color: var(--ds-text-muted); margin-left: 8px;">
                        {{ (font.offlineSize || 0) / 1024 | number:'1.0-1' }} KB stored
                      </span>
                    </div>
                  </div>
                  <div class="fp-btn-group">
                    <app-ui-button variant="secondary" size="xs" (click)="fontService.setBodyFont(font)">
                      Apply
                    </app-ui-button>
                    <app-ui-button
                      variant="danger"
                      size="xs"
                      [iconOnly]="true"
                      ariaLabel="Remove offline copy"
                      title="Remove offline copy"
                      (click)="fontService.removeFontOffline(font.id)"
                    >
                      <mat-icon fontSet="material-symbols-rounded" class="fp-btn-icon">delete</mat-icon>
                    </app-ui-button>
                  </div>
                </div>
              }

              @if (fontService.offlineFontsList().length === 0) {
                <app-ui-container surface="elevated" padding="lg" radius="lg" border="subtle">
                  <p class="m3-body-text" style="text-align: center;">
                    No fonts downloaded for offline use yet. Click "Download Offline" on any font card in the catalog.
                  </p>
                </app-ui-container>
              }
            </div>
          </div>
        }

        <!-- ================= TAB 4: ADD CUSTOM FONT ================= -->
        @if (activeTab() === 'custom') {
          <div class="fp-custom-wrap">
            <app-ui-container surface="elevated" padding="lg" radius="lg" border="subtle">
              <div class="fp-stack">
                <div>
                  <h3 class="m3-dialog-title">Add External Web Font</h3>
                  <p class="m3-dialog-subtitle">
                    Input any CSS link from Google Fonts, Bunny Fonts, Typekit, Adobe Fonts, or a direct font CSS URL.
                  </p>
                </div>

                <app-ui-form-field label="Font Name" forId="customFontNameInput">
                  <input
                    id="customFontNameInput"
                    type="text"
                    [value]="customFontName()"
                    (input)="customFontName.set($any($event.target).value)"
                    placeholder="e.g. Spectral or Vollkorn"
                    class="m3-text-input"
                  />
                </app-ui-form-field>

                <app-ui-form-field label="CSS or Google Fonts URL" forId="customFontUrlInput">
                  <input
                    id="customFontUrlInput"
                    type="url"
                    [value]="customFontUrl()"
                    (input)="customFontUrl.set($any($event.target).value)"
                    placeholder="https://fonts.googleapis.com/css2?family=Spectral..."
                    class="m3-text-input m3-mono-input"
                  />
                </app-ui-form-field>

                <app-ui-form-field label="Category" forId="customFontCategorySelect">
                  <select
                    id="customFontCategorySelect"
                    [value]="customFontCategory()"
                    (change)="customFontCategory.set($any($event.target).value)"
                    class="m3-select-input"
                  >
                    <option value="serif">Serif (Literary, Book)</option>
                    <option value="sans-serif">Sans-Serif (Modern, Clean)</option>
                    <option value="monospace">Monospace (Code, Typewriter)</option>
                    <option value="display">Display (Headlines, Titles)</option>
                    <option value="handwriting">Handwriting (Journal, Script)</option>
                  </select>
                </app-ui-form-field>

                <div style="display: flex; justify-content: flex-end;">
                  <app-ui-button
                    variant="primary"
                    size="md"
                    [disabled]="!customFontName().trim() || !customFontUrl().trim()"
                    (click)="submitCustomFont()"
                  >
                    Add and Apply Font
                  </app-ui-button>
                </div>
              </div>
            </app-ui-container>
          </div>
        }
      </div>

      <app-ui-modal-footer align="between" tone="elevated">
        <span footer-start>Typography applies immediately to the active reading canvas</span>
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class FontPickerModalComponent {
  fontService = inject(FontService);

  @Output() close = new EventEmitter<void>();

  activeTab = signal<'catalog' | 'tuner' | 'offline' | 'custom'>('catalog');

  customFontName = signal<string>('');
  customFontUrl = signal<string>('');
  customFontCategory = signal<FontCategory>('serif');

  readonly tabItems = computed<UiSegmentedTab[]>(() => [
    { id: 'catalog', label: 'Font Catalog', badge: this.fontService.fonts().length },
    { id: 'tuner', label: 'Typography Tuner' },
    { id: 'offline', label: 'Offline Fonts', badge: this.fontService.offlineFontsList().length },
    { id: 'custom', label: 'Add Custom Font' }
  ]);

  readonly providers = [
    { id: 'all', label: 'All Providers' },
    { id: 'google', label: 'Google Fonts' },
    { id: 'bunny', label: 'Bunny (GDPR)' },
    { id: 'fontshare', label: 'Fontshare' },
    { id: 'fontsource', label: 'Fontsource' },
    { id: 'system', label: 'System Safe' }
  ];

  readonly categories = [
    { id: 'all', label: 'All Styles' },
    { id: 'serif', label: 'Serif (Novels)' },
    { id: 'sans-serif', label: 'Sans-Serif (Clean)' },
    { id: 'monospace', label: 'Monospace (Draft)' },
    { id: 'display', label: 'Display (Titles)' },
    { id: 'handwriting', label: 'Handwriting' }
  ];

  onTabChange(tabId: string) {
    if (tabId === 'catalog' || tabId === 'tuner' || tabId === 'offline' || tabId === 'custom') {
      this.activeTab.set(tabId);
    }
  }

  getProviderBadgeClass(provider: FontProvider): string {
    switch (provider) {
      case 'google':
        return 'fp-tag--google';
      case 'bunny':
        return 'fp-tag--bunny';
      case 'fontshare':
        return 'fp-tag--fontshare';
      case 'fontsource':
        return 'fp-tag--fontsource';
      case 'system':
        return 'fp-tag--system';
      default:
        return 'fp-tag--custom';
    }
  }

  triggerRemoteFetch(providerId: string) {
    const prov = providerId === 'all' ? 'google' : (providerId as FontProvider);
    this.fontService.loadRemoteListFromProvider(prov);
  }

  loadSearchedFontFromRemote() {
    const query = this.fontService.searchQuery().trim();
    if (!query) return;
    const added = this.fontService.loadGoogleFontByName(query);
    this.fontService.setBodyFont(added);
  }

  async downloadFontOffline(font: FontItem) {
    try {
      await this.fontService.saveFontOffline(font);
    } catch {
      // Error surfaced cleanly via fontService.downloadError signal
    }
  }

  async downloadTopLiterarySuite() {
    const topIds = ['merriweather', 'eb-garamond', 'lora', 'bunny-alegreya', 'fontshare-satoshi'];
    for (const id of topIds) {
      const font = this.fontService.fonts().find((f) => f.id === id);
      if (font && !font.isOffline) {
        try {
          await this.fontService.saveFontOffline(font);
        } catch (e) {
          console.warn('Error downloading font suite item', id, e);
        }
      }
    }
  }

  submitCustomFont() {
    if (!this.customFontName().trim() || !this.customFontUrl().trim()) return;
    this.fontService.addCustomFont(
      this.customFontName().trim(),
      this.customFontUrl().trim(),
      this.customFontCategory()
    );
    this.customFontName.set('');
    this.customFontUrl.set('');
    this.activeTab.set('catalog');
  }
}
