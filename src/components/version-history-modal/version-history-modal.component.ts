import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HistoryService, DocumentSnapshot, DiffSegment } from '../../services/history.service';
import { BlockService } from '../../services/block.service';

@Component({
  selector: 'app-version-history-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div 
        class="bg-[#faf8f5] dark:bg-[#1a1917] text-gray-900 dark:text-[#f3efe6] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] w-full max-w-5xl h-[88vh] max-h-[820px] flex flex-col overflow-hidden">
        
        <!-- Modal Header -->
        <div class="px-5 py-3.5 bg-white dark:bg-[#22211e] border-b border-gray-200 dark:border-[#363430] flex items-center justify-between shrink-0">
          <div class="flex items-center gap-3">
            <div class="h-9 w-9 rounded-xl bg-purple-600/15 text-purple-600 dark:text-purple-300 flex items-center justify-center text-lg shadow-2xs font-bold">
              ⏱️
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-sm sm:text-base font-bold tracking-tight">Version History & Snapshots</h2>
                <span class="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-100 dark:bg-[#2e2c28] text-purple-700 dark:text-purple-300">
                  {{ snapshots().length }} versions
                </span>
              </div>
              <p class="text-xs text-gray-500 dark:text-[#d6d0c4] truncate max-w-xs sm:max-w-md">
                {{ blockService.currentDoc()?.title || 'Untitled Document' }} — {{ blockService.activeChapter()?.title || 'Chapter' }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <!-- Take Manual Snapshot Form Trigger -->
            <button 
              *ngIf="!showNewSnapshotInput()" 
              (click)="showNewSnapshotInput.set(true)"
              class="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs flex items-center gap-1.5 cursor-pointer">
              <span>📸</span>
              <span class="hidden sm:inline">Take Snapshot</span>
            </button>

            <!-- New Snapshot Inline Input -->
            <div *ngIf="showNewSnapshotInput()" class="flex items-center gap-1.5 animate-fade-in">
              <input 
                [(ngModel)]="newSnapshotName"
                placeholder="Snapshot name..."
                class="px-2.5 py-1.5 rounded-xl text-xs border border-gray-300 dark:border-[#363430] bg-white dark:bg-[#272522] text-gray-900 dark:text-[#f3efe6] focus:outline-hidden focus:ring-2 focus:ring-purple-500 w-36 sm:w-48"
                (keydown.enter)="saveManualSnapshot()"
              />
              <button 
                (click)="saveManualSnapshot()"
                [disabled]="!newSnapshotName.trim()"
                class="px-2.5 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer">
                Save
              </button>
              <button 
                (click)="showNewSnapshotInput.set(false)"
                class="px-2 py-1.5 rounded-xl bg-gray-100 dark:bg-[#2e2c28] text-gray-600 dark:text-[#d6d0c4] text-xs hover:bg-gray-200 dark:hover:bg-[#363430] cursor-pointer">
                ✕
              </button>
            </div>

            <!-- Close Button -->
            <button 
              (click)="close.emit()"
              class="h-8 w-8 rounded-xl flex items-center justify-center text-gray-400 dark:text-[#b5aea2] hover:text-gray-700 dark:hover:text-[#faf8f5] hover:bg-gray-100 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer"
              title="Close (Esc)">
              ✕
            </button>
          </div>
        </div>

        <!-- Main Body: Two Columns (Timeline on left, Diff/Preview on right) -->
        <div class="flex-1 flex flex-col md:flex-row overflow-hidden">
          
          <!-- Left Column: Timeline List -->
          <div class="w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-gray-200 dark:border-[#363430] bg-white dark:bg-[#1f1e1b] flex flex-col shrink-0 overflow-hidden">
            <div class="p-3 bg-gray-50/70 dark:bg-[#22211e] border-b border-gray-100 dark:border-[#363430] flex items-center justify-between text-xs text-gray-500 dark:text-[#d6d0c4]">
              <span class="font-semibold uppercase tracking-wider text-[10px]">Snapshots Timeline</span>
              <span>Sorted newest first</span>
            </div>

            <div class="flex-1 overflow-y-auto p-2 space-y-1.5">
              <div *ngIf="snapshots().length === 0" class="p-8 text-center text-xs text-gray-400 dark:text-[#a8a195] space-y-2">
                <p class="text-2xl">📸</p>
                <p class="font-medium text-gray-600 dark:text-[#d6d0c4]">No snapshots saved yet</p>
                <p>Click "Take Snapshot" above to save your first manual checkpoint, or write 50 words to create an automatic milestone.</p>
              </div>

              <div 
                *ngFor="let s of snapshots()" 
                (click)="selectedSnapshot.set(s)"
                [class]="selectedSnapshot()?.id === s.id 
                  ? 'bg-purple-50 dark:bg-[#272522] border-purple-500/60 dark:border-purple-500/60 ring-1 ring-purple-500/20' 
                  : 'bg-white dark:bg-[#22211e] border-gray-100 dark:border-[#2e2c28] hover:border-gray-300 dark:hover:border-[#363430]'"
                class="p-3 rounded-xl border transition-all cursor-pointer relative group text-xs">
                
                <div class="flex items-start justify-between gap-1.5">
                  <div class="space-y-0.5 flex-1 min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="font-semibold text-gray-900 dark:text-[#f3efe6] truncate">{{ s.name }}</span>
                    </div>
                    <p class="text-[11px] text-gray-500 dark:text-[#d6d0c4] truncate">
                      {{ s.chapterTitle }} • {{ formatTime(s.timestamp) }}
                    </p>
                  </div>

                  <span 
                    [class]="s.type === 'manual_named' 
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300/40' 
                      : 'bg-gray-100 dark:bg-[#2e2c28] text-gray-600 dark:text-[#a8a195] border-gray-200 dark:border-[#363430]'"
                    class="text-[9px] px-1.5 py-0.5 rounded-full font-medium border shrink-0">
                    {{ s.type === 'manual_named' ? 'Manual' : 'Milestone' }}
                  </span>
                </div>

                <div class="mt-2 flex items-center justify-between text-[11px] text-gray-500 dark:text-[#a8a195] pt-1.5 border-t border-gray-100 dark:border-[#2e2c28]">
                  <span>{{ s.wordCount }} words</span>
                  <div class="flex items-center gap-1.5">
                    <span *ngIf="getWordDelta(s) !== 0" 
                      [class]="getWordDelta(s) > 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-500 dark:text-red-300'"
                      class="font-mono text-[10px]">
                      {{ getWordDelta(s) > 0 ? '+' : '' }}{{ getWordDelta(s) }}w
                    </span>
                    <button 
                      (click)="deleteSnapshot(s.id, $event)"
                      class="opacity-0 group-hover:opacity-100 hover:text-red-500 dark:hover:text-red-300 p-0.5 rounded transition-opacity"
                      title="Delete snapshot">
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Column: Diff / Preview & Actions -->
          <div class="flex-1 flex flex-col bg-gray-50/40 dark:bg-[#1a1917] overflow-hidden">
            
            <!-- Snapshot Inspection Header -->
            <div *ngIf="selectedSnapshot() as snap" class="px-5 py-3 bg-white dark:bg-[#22211e] border-b border-gray-200 dark:border-[#363430] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div class="space-y-0.5">
                <div class="flex items-center gap-2">
                  <h3 class="text-sm font-bold text-gray-900 dark:text-[#f3efe6]">{{ snap.name }}</h3>
                  <span class="text-[11px] font-mono text-gray-500 dark:text-[#d6d0c4]">({{ snap.wordCount }} words)</span>
                </div>
                <p class="text-xs text-gray-500 dark:text-[#a8a195]">
                  Recorded on {{ formatFullDate(snap.timestamp) }}
                </p>
              </div>

              <!-- View Mode Switcher -->
              <div class="flex items-center gap-2">
                <div class="flex p-0.5 rounded-xl bg-gray-100 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] text-xs">
                  <button 
                    (click)="viewMode.set('diff')"
                    [class]="viewMode() === 'diff' ? 'bg-white dark:bg-[#2e2c28] text-purple-700 dark:text-purple-300 font-semibold shadow-xs' : 'text-gray-500 dark:text-[#a8a195]'"
                    class="px-2.5 py-1 rounded-lg transition-all cursor-pointer">
                    Visual Diff
                  </button>
                  <button 
                    (click)="viewMode.set('preview')"
                    [class]="viewMode() === 'preview' ? 'bg-white dark:bg-[#2e2c28] text-purple-700 dark:text-purple-300 font-semibold shadow-xs' : 'text-gray-500 dark:text-[#a8a195]'"
                    class="px-2.5 py-1 rounded-lg transition-all cursor-pointer">
                    Full Preview
                  </button>
                </div>

                <!-- Restore Button -->
                <button 
                  (click)="restoreVersion(snap)"
                  class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-all shadow-xs flex items-center gap-1.5 cursor-pointer">
                  <span>↩️</span>
                  <span>Restore Version</span>
                </button>

                <!-- Fork Button -->
                <button 
                  (click)="forkVersion(snap)"
                  class="px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-[#2e2c28] hover:bg-gray-200 dark:hover:bg-[#363430] text-gray-800 dark:text-[#f3efe6] font-medium text-xs transition-colors cursor-pointer flex items-center gap-1">
                  <span>🌿</span>
                  <span>Fork Copy</span>
                </button>
              </div>
            </div>

            <!-- Content Area -->
            <div class="flex-1 overflow-y-auto p-4 sm:p-6">
              
              <!-- Empty Selection State -->
              <div *ngIf="!selectedSnapshot()" class="h-full flex flex-col items-center justify-center text-center p-8 text-gray-400 dark:text-[#a8a195] space-y-2">
                <span class="text-4xl">⏱️</span>
                <p class="text-sm font-medium text-gray-600 dark:text-[#d6d0c4]">Select a snapshot from the timeline</p>
                <p class="text-xs max-w-sm">Compare changes, see word-level additions/deletions, and restore any previous point in time.</p>
              </div>

              <!-- Mode 1: Visual Diff View -->
              <div *ngIf="selectedSnapshot() && viewMode() === 'diff'" class="space-y-4">
                <div class="flex items-center gap-3 text-xs p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-800/70 text-purple-900 dark:text-purple-200">
                  <span>💡 Comparing snapshot to current editor content:</span>
                  <span class="flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                    <span class="inline-block w-2.5 h-2.5 rounded bg-emerald-500/30 border border-emerald-500"></span> Added
                  </span>
                  <span class="flex items-center gap-1 text-red-600 dark:text-red-300 font-medium">
                    <span class="inline-block w-2.5 h-2.5 rounded bg-red-500/30 border border-red-500"></span> Removed
                  </span>
                </div>

                <div class="p-6 rounded-2xl bg-white dark:bg-[#22211e] border border-gray-200 dark:border-[#363430] font-serif text-sm sm:text-base leading-relaxed text-gray-800 dark:text-[#f3efe6] shadow-xs">
                  <ng-container *ngFor="let seg of diffSegments()">
                    <span *ngIf="seg.type === 'unchanged'">{{ seg.text }} </span>
                    <span *ngIf="seg.type === 'added'" class="bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 px-1 py-0.5 rounded font-medium">{{ seg.text }} </span>
                    <span *ngIf="seg.type === 'removed'" class="bg-red-500/20 text-red-800 dark:text-red-300 line-through px-1 py-0.5 rounded">{{ seg.text }} </span>
                  </ng-container>
                </div>
              </div>

              <!-- Mode 2: Full Preview View -->
              <div *ngIf="selectedSnapshot() as snap" [class.hidden]="viewMode() !== 'preview'" class="space-y-4">
                <div class="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#22211e] border border-gray-200 dark:border-[#363430] font-serif text-sm sm:text-base leading-relaxed text-gray-800 dark:text-[#f3efe6] shadow-xs"
                  [innerHTML]="snap.content">
                </div>
              </div>

            </div>

          </div>

        </div>

        <!-- Notification Toast -->
        <div *ngIf="toastMessage()" class="absolute bottom-6 right-6 px-4 py-2.5 rounded-xl bg-purple-700 text-white text-xs font-semibold shadow-xl animate-fade-in flex items-center gap-2">
          <span>✓</span>
          <span>{{ toastMessage() }}</span>
        </div>

      </div>
    </div>
  `
})
export class VersionHistoryModalComponent implements OnInit {
  historyService = inject(HistoryService);
  blockService = inject(BlockService);

  @Output() close = new EventEmitter<void>();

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
