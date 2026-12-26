import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  UiSegmentedTab,
  WORKSPACE_HUB_EMBEDDED
} from '../ui';
import { ModelsModalComponent } from '../models-modal/models-modal.component';
import { ByokModalComponent } from '../byok-modal/byok-modal.component';
import { MetricsModalComponent } from '../metrics-modal/metrics-modal.component';
import { DesignSystemModalComponent } from '../design-system-modal/design-system-modal.component';
import { FontPickerModalComponent } from '../font-picker-modal/font-picker-modal.component';
import { ShortcutsModalComponent, ShortcutsModalTab } from '../shortcuts-modal/shortcuts-modal.component';
import { ExportModalComponent } from '../export-modal/export-modal.component';
import { VersionHistoryModalComponent } from '../version-history-modal/version-history-modal.component';
import { BackupModalComponent } from '../backup-modal/backup-modal.component';
import { PrivacyModalComponent } from '../privacy-modal/privacy-modal.component';
import { OfflineModalComponent } from '../offline-modal/offline-modal.component';
import { AuthModalComponent } from '../auth-modal/auth-modal.component';

export type WorkspaceHubId = 'ai-hub' | 'appearance' | 'document' | 'safety';

export type WorkspaceHubTabId =
  | 'models'
  | 'byok'
  | 'metrics'
  | 'design-system'
  | 'font'
  | 'shortcuts'
  | 'export'
  | 'history'
  | 'backup'
  | 'privacy'
  | 'offline'
  | 'auth';

export interface WorkspaceHubRequest {
  hub: WorkspaceHubId;
  tab: WorkspaceHubTabId;
  shortcutsTab?: ShortcutsModalTab;
  shortcutsCreate?: boolean;
}

interface HubMeta {
  id: WorkspaceHubId;
  eyebrow: string;
  title: string;
  subtitle: string;
  icon: string;
  shortLabel: string;
  tabs: UiSegmentedTab[];
}

const HUB_DEFINITIONS: Record<WorkspaceHubId, HubMeta> = {
  'ai-hub': {
    id: 'ai-hub',
    eyebrow: 'AI Workspace',
    title: 'AI Studio, Keys & Spend',
    subtitle: 'Manage model presets, encrypted API keys, and session spend caps',
    icon: 'hub',
    shortLabel: 'AI & Spend',
    tabs: [
      { id: 'models', label: 'Models & Routing' },
      { id: 'byok', label: 'API Keys & Vault' },
      { id: 'metrics', label: 'Tokens & Spend' }
    ]
  },
  appearance: {
    id: 'appearance',
    eyebrow: 'Studio Preferences',
    title: 'Appearance & Workspace',
    subtitle: 'Customize Material 3 tokens, typography fonts, and custom prompts',
    icon: 'palette',
    shortLabel: 'Appearance',
    tabs: [
      { id: 'design-system', label: 'Theme & Tokens' },
      { id: 'font', label: 'Typography & Fonts' },
      { id: 'shortcuts', label: 'Shortcuts & Prompts' }
    ]
  },
  document: {
    id: 'document',
    eyebrow: 'Manuscript Studio',
    title: 'Export, History & Backups',
    subtitle: 'Publish manuscripts, restore snapshots, and sync external remotes',
    icon: 'library_books',
    shortLabel: 'Manuscript',
    tabs: [
      { id: 'export', label: 'Export' },
      { id: 'history', label: 'Version History' },
      { id: 'backup', label: 'Backup & Cloud' }
    ]
  },
  safety: {
    id: 'safety',
    eyebrow: 'Trust & Storage',
    title: 'Privacy, Offline & Account',
    subtitle: 'Zero-retention telemetry, offline PWA cache, and account security',
    icon: 'shield',
    shortLabel: 'Privacy & Sync',
    tabs: [
      { id: 'privacy', label: 'Privacy & Audits' },
      { id: 'offline', label: 'Offline & PWA' },
      { id: 'auth', label: 'Account & Vault' }
    ]
  }
};

export function resolveHubForLegacyModal(
  modal: WorkspaceHubId | WorkspaceHubTabId,
  shortcutsTab?: ShortcutsModalTab,
  shortcutsCreate = false
): WorkspaceHubRequest {
  switch (modal) {
    case 'ai-hub':
    case 'models':
      return { hub: 'ai-hub', tab: 'models' };
    case 'byok':
      return { hub: 'ai-hub', tab: 'byok' };
    case 'metrics':
      return { hub: 'ai-hub', tab: 'metrics' };
    case 'appearance':
    case 'design-system':
      return { hub: 'appearance', tab: 'design-system' };
    case 'font':
      return { hub: 'appearance', tab: 'font' };
    case 'shortcuts':
      return {
        hub: 'appearance',
        tab: 'shortcuts',
        shortcutsTab: shortcutsTab || 'shortcuts',
        shortcutsCreate
      };
    case 'document':
    case 'export':
      return { hub: 'document', tab: 'export' };
    case 'history':
      return { hub: 'document', tab: 'history' };
    case 'backup':
      return { hub: 'document', tab: 'backup' };
    case 'safety':
    case 'privacy':
      return { hub: 'safety', tab: 'privacy' };
    case 'offline':
      return { hub: 'safety', tab: 'offline' };
    case 'auth':
      return { hub: 'safety', tab: 'auth' };
  }
}

@Component({
  selector: 'app-workspace-hub-stage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WORKSPACE_HUB_EMBEDDED, useValue: true }],
  imports: [
    CommonModule,
    ModelsModalComponent,
    ByokModalComponent,
    MetricsModalComponent,
    DesignSystemModalComponent,
    FontPickerModalComponent,
    ShortcutsModalComponent,
    ExportModalComponent,
    VersionHistoryModalComponent,
    BackupModalComponent,
    PrivacyModalComponent,
    OfflineModalComponent,
    AuthModalComponent
  ],
  template: `
    @switch (activeTab) {
      @case ('models') {
        <app-models-modal (close)="close.emit()"></app-models-modal>
      }
      @case ('byok') {
        <app-byok-modal (close)="close.emit()"></app-byok-modal>
      }
      @case ('metrics') {
        <app-metrics-modal
          (close)="close.emit()"
          (openProseReview)="openProseReview.emit()"
        ></app-metrics-modal>
      }
      @case ('design-system') {
        <app-design-system-modal (close)="close.emit()"></app-design-system-modal>
      }
      @case ('font') {
        <app-font-picker-modal (close)="close.emit()"></app-font-picker-modal>
      }
      @case ('shortcuts') {
        <app-shortcuts-modal
          [initialTab]="shortcutsTab"
          [openCreateOnInit]="shortcutsCreate"
          (close)="close.emit()"
        ></app-shortcuts-modal>
      }
      @case ('export') {
        <app-export-modal (close)="close.emit()"></app-export-modal>
      }
      @case ('history') {
        <app-version-history-modal (close)="close.emit()"></app-version-history-modal>
      }
      @case ('backup') {
        <app-backup-modal (close)="close.emit()"></app-backup-modal>
      }
      @case ('privacy') {
        <app-privacy-modal (close)="close.emit()"></app-privacy-modal>
      }
      @case ('offline') {
        <app-offline-modal (close)="close.emit()"></app-offline-modal>
      }
      @case ('auth') {
        <app-auth-modal
          (close)="close.emit()"
          (openBackupHub)="openBackupHub.emit()"
        ></app-auth-modal>
      }
    }
  `
})
export class WorkspaceHubStageComponent {
  @Input({ required: true }) activeTab!: WorkspaceHubTabId;
  @Input() shortcutsTab: ShortcutsModalTab = 'shortcuts';
  @Input() shortcutsCreate = false;

  @Output() close = new EventEmitter<void>();
  @Output() openProseReview = new EventEmitter<void>();
  @Output() openBackupHub = new EventEmitter<void>();
}

@Component({
  selector: 'app-workspace-hub-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatIconModule,
    ModalShellComponent,
    ModalHeaderComponent,
    SegmentedTabsComponent,
    WorkspaceHubStageComponent
  ],
  styles: [`
    .wh-nav-bar {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px 22px 12px;
      background-color: var(--ds-bg-elevated);
      border-bottom: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.08));
    }
    .wh-hub-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .wh-hub-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: var(--ds-radius-sm);
      border: 1px solid var(--ds-border-subtle, rgba(0, 0, 0, 0.1));
      background-color: transparent;
      color: var(--ds-text-muted);
      font-size: 0.71875rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
    }
    .wh-hub-btn:hover {
      color: var(--ds-text-primary);
      background-color: var(--ds-bg-surface);
    }
    .wh-hub-btn--active {
      background-color: var(--ds-accent-soft);
      color: var(--ds-accent-text);
      border-color: var(--ds-accent-border, rgba(99, 102, 241, 0.28));
    }
    .wh-hub-btn mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
    }
    @media (max-width: 640px) {
      .wh-nav-bar {
        padding: 8px 14px 10px;
      }
    }
  `],
  template: `
    <app-ui-modal-shell
      maxWidth="5xl"
      bodyPadding="none"
      [ariaLabel]="hubMeta().title"
      (close)="close.emit()"
    >
      <app-ui-modal-header
        [eyebrow]="hubMeta().eyebrow"
        [title]="hubMeta().title"
        [subtitle]="hubMeta().subtitle"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">{{ hubMeta().icon }}</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="wh-nav-bar">
        <div class="wh-hub-strip" role="navigation" aria-label="Workspace Hubs">
          @for (item of allHubs; track item.id) {
            <button
              type="button"
              class="wh-hub-btn"
              [class.wh-hub-btn--active]="activeHub() === item.id"
              (click)="switchHub(item.id)"
            >
              <mat-icon fontSet="material-symbols-rounded">{{ item.icon }}</mat-icon>
              <span>{{ item.shortLabel }}</span>
            </button>
          }
        </div>

        <app-ui-segmented-tabs
          [tabs]="hubMeta().tabs"
          [activeId]="activeTab()"
          [fullWidth]="true"
          size="sm"
          [ariaLabel]="hubMeta().title + ' tabs'"
          (activeIdChange)="switchTab($event)"
        ></app-ui-segmented-tabs>
      </div>

      <app-workspace-hub-stage
        [activeTab]="activeTab()"
        [shortcutsTab]="shortcutsTab()"
        [shortcutsCreate]="shortcutsCreate()"
        (close)="close.emit()"
        (openProseReview)="openProseReview.emit()"
        (openBackupHub)="switchHubToBackup()"
      ></app-workspace-hub-stage>
    </app-ui-modal-shell>
  `
})
export class WorkspaceHubModalComponent {
  readonly allHubs: HubMeta[] = [
    HUB_DEFINITIONS['ai-hub'],
    HUB_DEFINITIONS['appearance'],
    HUB_DEFINITIONS['document'],
    HUB_DEFINITIONS['safety']
  ];

  activeHub = signal<WorkspaceHubId>('ai-hub');
  activeTab = signal<WorkspaceHubTabId>('models');
  shortcutsTab = signal<ShortcutsModalTab>('shortcuts');
  shortcutsCreate = signal<boolean>(false);

  @Input({ required: true }) set request(req: WorkspaceHubRequest | null) {
    if (!req) return;
    this.activeHub.set(req.hub);
    this.activeTab.set(req.tab);
    this.shortcutsTab.set(req.shortcutsTab || 'shortcuts');
    this.shortcutsCreate.set(!!req.shortcutsCreate);
  }

  @Output() close = new EventEmitter<void>();
  @Output() openProseReview = new EventEmitter<void>();

  readonly hubMeta = computed(() => HUB_DEFINITIONS[this.activeHub()]);

  switchHub(hub: WorkspaceHubId) {
    if (this.activeHub() === hub) return;
    this.activeHub.set(hub);
    this.activeTab.set(HUB_DEFINITIONS[hub].tabs[0].id as WorkspaceHubTabId);
  }

  switchTab(tabId: string) {
    this.activeTab.set(tabId as WorkspaceHubTabId);
  }

  switchHubToBackup() {
    this.activeHub.set('document');
    this.activeTab.set('backup');
  }
}
