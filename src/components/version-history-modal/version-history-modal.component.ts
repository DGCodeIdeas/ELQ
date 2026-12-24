import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { HistoryService, DocumentSnapshot, DiffSegment } from '../../services/history.service';
import { BlockService } from '../../services/block.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ModalHeaderComponent,
  ModalShellComponent,
  SegmentedTabsComponent,
  UiSegmentedTab
} from '../ui';

@Component({
  selector: 'app-version-history-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    ModalShellComponent,
    ModalHeaderComponent,
    SegmentedTabsComponent,
    ButtonComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .vh-root {
      position: relative;
      display: flex;
      height: 76dvh;
      max-height: 740px;
      overflow: hidden;
    }
    @media (max-width: 820px) {
      .vh-root {
        flex-direction: column;
        height: 78dvh;
      }
    }
    .vh-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .vh-inline-form {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .vh-inline-input {
      width: 170px;
      padding: 6px 10px;
      font-size: 0.78125rem;
    }
    .vh-sidebar {
      width: 340px;
      border: none;
      background-color: var(--ds-bg-surface);
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
      overflow: hidden;
    }
    @media (max-width: 820px) {
      .vh-sidebar {
        width: 100%;
        height: 40%;
        border: none;
      }
    }
    .vh-sidebar-bar {
      padding: 10px 14px;
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
    }
    .vh-list {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .vh-item {
      padding: 12px;
      border-radius: var(--ds-radius-md);
      border: none;
      background-color: var(--ds-bg-elevated);
      cursor: pointer;
      transition: background-color 140ms ease, box-shadow 140ms ease;
    }
    .vh-item:hover {
      background-color: var(--ds-bg-subtle);
    }
    .vh-item--active {
      background-color: var(--ds-accent-soft);
      box-shadow: var(--ds-shadow-xs);
    }
    .vh-item-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .vh-item-name {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ds-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vh-item-sub {
      margin: 2px 0 0;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vh-tag {
      padding: 2px 7px;
      border-radius: var(--ds-radius-sm);
      font-size: 0.625rem;
      font-weight: 600;
      flex-shrink: 0;
    }
    .vh-tag--manual {
      background-color: var(--ds-warning-soft);
      color: var(--ds-warning-text);
    }
    .vh-tag--auto {
      background-color: var(--ds-bg-subtle);
      color: var(--ds-text-secondary);
    }
    .vh-item-foot {
      margin-top: 8px;
      padding-top: 6px;
      border: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.6875rem;
      color: var(--ds-text-muted);
    }
    .vh-delta-pos { color: var(--ds-success-text); }
    .vh-delta-neg { color: var(--ds-danger-text); }

    .vh-main {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      background-color: var(--ds-bg-canvas);
      overflow: hidden;
      min-width: 0;
    }
    .vh-inspect-bar {
      padding: 12px 18px;
      background-color: var(--ds-bg-elevated);
      border: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-shrink: 0;
    }
    .vh-content {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 18px;
    }
    .vh-empty {
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 8px;
      padding: 28px;
      color: var(--ds-text-muted);
    }
    .vh-empty mat-icon {
      font-size: 36px;
      width: 36px;
      height: 36px;
      color: var(--ds-accent-text);
    }
    .vh-prose-card {
      padding: 24px;
      border-radius: var(--ds-radius-lg);
      background-color: var(--ds-bg-surface);
      border: none;
      font-family: var(--eloqui-font-serif);
      font-size: 0.96875rem;
      line-height: 1.75;
      color: var(--ds-text-primary);
    }
    .vh-diff-add {
      background-color: var(--ds-success-soft);
      color: var(--ds-success-text);
      padding: 1px 4px;
      border-radius: var(--ds-radius-sm);
      font-weight: 500;
    }
    .vh-diff-rem {
      background-color: var(--ds-danger-soft);
      color: var(--ds-danger-text);
      text-decoration: line-through;
      padding: 1px 4px;
      border-radius: var(--ds-radius-sm);
    }
    .vh-legend {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      margin-left: 8px;
    }
    .vh-legend-swatch {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
      margin-right: 4px;
    }
    .vh-toast {
      position: absolute;
      bottom: 18px;
      right: 18px;
      padding: 10px 14px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-accent);
      color: var(--ds-accent-fg);
      font-size: 0.78125rem;
      font-weight: 600;
      box-shadow: var(--ds-shadow-card);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      z-index: 10;
    }
    .vh-btn-icon {
      font-size: 15px !important;
      width: 15px !important;
      height: 15px !important;
      line-height: 15px !important;
    }
    @media (max-width: 640px) {
      .vh-root {
        height: 82dvh;
      }
      .vh-sidebar {
        height: 36%;
      }
      .vh-inline-form {
        flex-wrap: wrap;
        width: 100%;
      }
      .vh-inline-input {
        width: 100%;
        flex: 1 1 140px;
      }
      .vh-inspect-bar {
        padding: 10px 14px;
        gap: 8px;
      }
      .vh-content {
        padding: 12px 14px;
      }
      .vh-prose-card {
        padding: 16px;
        font-size: 0.9375rem;
      }
      .vh-legend {
        margin-left: 0;
        margin-top: 4px;
      }
      .vh-toast {
        left: 14px;
        right: 14px;
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        justify-content: center;
      }
    }
  `],
  template: `
    <app-ui-modal-shell maxWidth="5xl" bodyPadding="none" ariaLabel="Version History and Snapshots" (close)="close.emit()">
      <app-ui-modal-header
        eyebrow="Snapshot Vault"
        title="Version History & Snapshots"
        [subtitle]="(blockService.currentDoc()?.title || 'Untitled Document') + ' — ' + (blockService.activeChapter()?.title || 'Chapter') + ' (' + snapshots().length + ' versions)'"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--primary">
          <mat-icon fontSet="material-symbols-rounded">history</mat-icon>
        </div>

        <div modal-header-actions class="vh-header-actions">
          @if (!showNewSnapshotInput()) {
            <app-ui-button variant="primary" size="sm" (click)="showNewSnapshotInput.set(true)">
              <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">add_a_photo</mat-icon>
              <span>Take Snapshot</span>
            </app-ui-button>
          } @else {
            <div class="vh-inline-form">
              <input
                [(ngModel)]="newSnapshotName"
                placeholder="Snapshot name..."
                class="m3-text-input vh-inline-input"
                (keydown.enter)="saveManualSnapshot()"
              />
              <app-ui-button variant="primary" size="xs" [disabled]="!newSnapshotName.trim()" (click)="saveManualSnapshot()">
                Save
              </app-ui-button>
              <app-ui-button variant="ghost" size="xs" [iconOnly]="true" ariaLabel="Cancel new snapshot" (click)="showNewSnapshotInput.set(false)">
                <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">close</mat-icon>
              </app-ui-button>
            </div>
          }
        </div>
      </app-ui-modal-header>

      <div class="vh-root">
        <!-- Left Timeline Column -->
        <div class="vh-sidebar">
          <div class="vh-sidebar-bar">
            <span style="font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;">Snapshots Timeline</span>
            <span>Newest first</span>
          </div>

          <div class="vh-list custom-scrollbar">
            @if (snapshots().length === 0) {
              <div class="vh-empty">
                <mat-icon fontSet="material-symbols-rounded">add_a_photo</mat-icon>
                <div style="font-size: 0.8125rem; font-weight: 600; color: var(--ds-text-primary);">No snapshots saved yet</div>
                <p class="m3-body-text" style="font-size: 0.75rem;">
                  Click "Take Snapshot" above to save a manual checkpoint, or write 50 words for an automatic milestone.
                </p>
              </div>
            }

            @for (s of snapshots(); track s.id) {
              <div
                (click)="selectedSnapshot.set(s)"
                class="vh-item"
                [class.vh-item--active]="selectedSnapshot()?.id === s.id"
              >
                <div class="vh-item-top">
                  <div style="min-width: 0; flex: 1 1 auto;">
                    <div class="vh-item-name">{{ s.name }}</div>
                    <p class="vh-item-sub">{{ s.chapterTitle }} · {{ formatTime(s.timestamp) }}</p>
                  </div>
                  <span [class]="'vh-tag ' + (s.type === 'manual_named' ? 'vh-tag--manual' : 'vh-tag--auto')">
                    {{ s.type === 'manual_named' ? 'Manual' : 'Milestone' }}
                  </span>
                </div>

                <div class="vh-item-foot">
                  <span class="eloqui-tabular">{{ s.wordCount }} words</span>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    @if (getWordDelta(s) !== 0) {
                      <span [class]="'eloqui-mono ' + (getWordDelta(s) > 0 ? 'vh-delta-pos' : 'vh-delta-neg')">
                        {{ getWordDelta(s) > 0 ? '+' : '' }}{{ getWordDelta(s) }}w
                      </span>
                    }
                    <button
                      type="button"
                      (click)="deleteSnapshot(s.id, $event)"
                      class="m3-icon-btn"
                      style="width: 26px; height: 26px;"
                      title="Delete snapshot"
                      aria-label="Delete snapshot"
                    >
                      <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">delete</mat-icon>
                    </button>
                  </div>
                </div>
              </div>
            }
          </div>
        </div>

        <!-- Right Diff / Preview Column -->
        <div class="vh-main">
          @if (selectedSnapshot(); as snap) {
            <div class="vh-inspect-bar">
              <div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 0.875rem; font-weight: 700; color: var(--ds-text-primary);">{{ snap.name }}</span>
                  <span class="eloqui-mono" style="font-size: 0.71875rem; color: var(--ds-text-muted);">({{ snap.wordCount }} words)</span>
                </div>
                <p class="m3-dialog-subtitle" style="margin-top: 2px;">Recorded on {{ formatFullDate(snap.timestamp) }}</p>
              </div>

              <div class="vh-header-actions">
                <app-ui-segmented-tabs
                  [tabs]="viewTabs"
                  [activeId]="viewMode()"
                  size="sm"
                  ariaLabel="Snapshot view mode"
                  (activeIdChange)="onViewModeChange($event)"
                ></app-ui-segmented-tabs>

                <app-ui-button variant="success" size="sm" (click)="restoreVersion(snap)">
                  <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">restore</mat-icon>
                  <span>Restore Version</span>
                </app-ui-button>

                <app-ui-button variant="secondary" size="sm" (click)="forkVersion(snap)">
                  <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">alt_route</mat-icon>
                  <span>Fork Copy</span>
                </app-ui-button>
              </div>
            </div>
          }

          <div class="vh-content custom-scrollbar">
            @if (!selectedSnapshot()) {
              <div class="vh-empty">
                <mat-icon fontSet="material-symbols-rounded">history</mat-icon>
                <div style="font-size: 0.9375rem; font-weight: 600; color: var(--ds-text-primary);">Select a snapshot from the timeline</div>
                <p class="m3-body-text" style="max-width: 24rem;">
                  Compare changes, review word-level additions and removals, or restore any previous point in time.
                </p>
              </div>
            }

            @if (selectedSnapshot() && viewMode() === 'diff') {
              <div style="display: flex; flex-direction: column; gap: 14px;">
                <app-ui-alert-callout tone="accent" [compact]="true">
                  <span>Comparing snapshot to current editor content:</span>
                  <span class="vh-legend">
                    <span>
                      <span class="vh-legend-swatch" style="background-color: var(--ds-success);"></span>
                      Added
                    </span>
                    <span>
                      <span class="vh-legend-swatch" style="background-color: var(--ds-danger);"></span>
                      Removed
                    </span>
                  </span>
                </app-ui-alert-callout>

                <div class="vh-prose-card">
                  @for (seg of diffSegments(); track $index) {
                    @if (seg.type === 'unchanged') {
                      <span>{{ seg.text }} </span>
                    } @else if (seg.type === 'added') {
                      <span class="vh-diff-add">{{ seg.text }} </span>
                    } @else if (seg.type === 'removed') {
                      <span class="vh-diff-rem">{{ seg.text }} </span>
                    }
                  }
                </div>
              </div>
            }

            @if (selectedSnapshot(); as snap) {
              @if (viewMode() === 'preview') {
                <div class="vh-prose-card" [innerHTML]="snap.content"></div>
              }
            }
          </div>
        </div>

        @if (toastMessage()) {
          <div class="vh-toast" role="status" aria-live="polite">
            <mat-icon fontSet="material-symbols-rounded" class="vh-btn-icon">check_circle</mat-icon>
            <span>{{ toastMessage() }}</span>
          </div>
        }
      </div>
    </app-ui-modal-shell>
  `
})
export class VersionHistoryModalComponent implements OnInit {
  historyService = inject(HistoryService);
  blockService = inject(BlockService);

  @Output() close = new EventEmitter<void>();

  readonly viewTabs: UiSegmentedTab[] = [
    { id: 'diff', label: 'Visual Diff' },
    { id: 'preview', label: 'Full Preview' }
  ];

  snapshots = computed(() => this.historyService.currentSnapshots());
  selectedSnapshot = signal<DocumentSnapshot | null>(null);
  viewMode = signal<'diff' | 'preview'>('diff');

  showNewSnapshotInput = signal(false);
  newSnapshotName = '';
  toastMessage = signal<string | null>(null);

  diffSegments = computed<DiffSegment[]>(() => {
    const snap = this.selectedSnapshot();
    if (!snap) return [];
    const current = this.blockService.activeChapterContent();
    return this.historyService.computeDiff(snap.content, current);
  });

  async ngOnInit() {
    const doc = this.blockService.currentDoc();
    if (doc) {
      const list = await this.historyService.loadSnapshots(doc.id);
      if (list.length > 0) {
        this.selectedSnapshot.set(list[0]);
      }
    }
  }

  onViewModeChange(mode: string) {
    if (mode === 'diff' || mode === 'preview') {
      this.viewMode.set(mode);
    }
  }

  async saveManualSnapshot() {
    const doc = this.blockService.currentDoc();
    const chapter = this.blockService.activeChapter();
    if (!doc || !chapter) return;

    const name = this.newSnapshotName.trim() || 'Manual Checkpoint';
    const snap = await this.historyService.createSnapshot({
      documentId: doc.id,
      chapterId: chapter.id,
      title: doc.title,
      chapterTitle: chapter.title,
      content: this.blockService.activeChapterContent(),
      type: 'manual_named',
      name
    });

    this.newSnapshotName = '';
    this.showNewSnapshotInput.set(false);
    this.selectedSnapshot.set(snap);
    this.showToast('Snapshot checkpoint saved successfully');
  }

  async restoreVersion(snapshot: DocumentSnapshot) {
    const ok = await this.blockService.restoreChapterSnapshot(snapshot);
    if (ok) {
      this.showToast(`Restored version "${snapshot.name}"`);
      setTimeout(() => {
        this.close.emit();
      }, 700);
    }
  }

  forkVersion(snapshot: DocumentSnapshot) {
    const forked = this.blockService.forkSnapshotAsDocument(snapshot);
    this.showToast(`Forked as "${forked.title}"`);
    setTimeout(() => {
      this.close.emit();
    }, 700);
  }

  async deleteSnapshot(id: string, event: Event) {
    event.stopPropagation();
    await this.historyService.deleteSnapshot(id);
    if (this.selectedSnapshot()?.id === id) {
      this.selectedSnapshot.set(this.snapshots()[0] || null);
    }
    this.showToast('Snapshot deleted');
  }

  getWordDelta(snapshot: DocumentSnapshot): number {
    const currentText = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').trim();
    const currentWords = currentText ? currentText.split(/\s+/).filter(Boolean).length : 0;
    return snapshot.wordCount - currentWords;
  }

  formatTime(timestamp: number): string {
    const diffMs = Date.now() - timestamp;
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays}d ago`;
  }

  formatFullDate(timestamp: number): string {
    const d = new Date(timestamp);
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }

  private showToast(msg: string) {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 3000);
  }
}
