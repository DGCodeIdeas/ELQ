import { Component, ChangeDetectionStrategy, inject, ViewChild, ElementRef, signal, computed, OnInit, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BlockService } from './services/block.service';
import { Chapter } from './services/storage.service';
import { ImportService } from './services/import.service';
import { AuthService } from './services/auth.service';
import { CryptoService } from './services/crypto.service';
import { ModelService } from './services/model.service';
import { PrivacyService } from './services/privacy.service';
import { ThemeService } from './services/theme.service';
import { DesignSystemService } from './services/design-system.service';
import { EditorComponent } from './components/editor/editor.component';
import { ChatComponent } from './components/chat/chat.component';
import { MetricsModalComponent } from './components/metrics-modal/metrics-modal.component';
import { ModelsModalComponent } from './components/models-modal/models-modal.component';
import { ByokModalComponent } from './components/byok-modal/byok-modal.component';
import { PrivacyModalComponent } from './components/privacy-modal/privacy-modal.component';
import { AuthModalComponent } from './components/auth-modal/auth-modal.component';
import { ExportModalComponent } from './components/export-modal/export-modal.component';
import { BackupModalComponent } from './components/backup-modal/backup-modal.component';
import { FontPickerModalComponent } from './components/font-picker-modal/font-picker-modal.component';
import { OfflineModalComponent } from './components/offline-modal/offline-modal.component';
import { VersionHistoryModalComponent } from './components/version-history-modal/version-history-modal.component';
import { DesignSystemModalComponent } from './components/design-system-modal/design-system-modal.component';
import { DeleteChaptersModalComponent } from './components/delete-chapters-modal/delete-chapters-modal.component';
import { PwaOverlayComponent } from './components/pwa-overlay/pwa-overlay.component';
import {
  ButtonComponent,
  ContainerComponent,
  SegmentedTabsComponent,
  SelectComponent,
  UiSegmentedTab,
  UiSelectOption
} from './components/ui';
import { BackupService } from './services/backup.service';
import { FontService } from './services/font.service';
import { OfflineService } from './services/offline.service';
import { StorageProviderService } from './services/storage-provider.service';

declare global {
  interface Window {
    launchQueue?: {
      setConsumer(
        callback: (launchParams: { files?: Array<{ getFile(): Promise<File> }> }) => void
      ): void;
    };
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    EditorComponent,
    ChatComponent,
    MetricsModalComponent,
    ModelsModalComponent,
    ByokModalComponent,
    PrivacyModalComponent,
    AuthModalComponent,
    ExportModalComponent,
    BackupModalComponent,
    FontPickerModalComponent,
    OfflineModalComponent,
    VersionHistoryModalComponent,
    DesignSystemModalComponent,
    DeleteChaptersModalComponent,
    PwaOverlayComponent,
    ButtonComponent,
    ContainerComponent,
    SegmentedTabsComponent,
    SelectComponent
  ],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'handleKeyboardShortcuts($event)'
  }
})
export class AppComponent implements OnInit {
  blockService = inject(BlockService);
  importService = inject(ImportService);
  authService = inject(AuthService);
  cryptoService = inject(CryptoService);
  modelService = inject(ModelService);
  privacyService = inject(PrivacyService);
  themeService = inject(ThemeService);
  designSystemService = inject(DesignSystemService);
  backupService = inject(BackupService);
  fontService = inject(FontService);
  offlineService = inject(OfflineService);
  storageProvider = inject(StorageProviderService);

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;
  @ViewChild(EditorComponent) editorComponent!: EditorComponent;
  
  showLeftSidebar = signal(true);
  showRightSidebar = signal(true);
  showMobileMenu = signal(false);
  showMobileChat = signal(false);
  showToolsMenu = signal(false);
  isFocusMode = signal(false);
  isLoadingSample = signal(false);
  isDraggingFile = signal(false);
  private fileDragDepth = 0;
  importStatusMessage = signal<string | null>(null);

  // Modal Control Signals
  showMetricsModal = signal(false);
  showModelsModal = signal(false);
  showByokModal = signal(false);
  showPrivacyModal = signal(false);
  showAuthModal = signal(false);
  showExportModal = signal(false);
  showBackupModal = signal(false);
  showFontModal = signal(false);
  showOfflineModal = signal(false);
  showHistoryModal = signal(false);
  showDesignSystemModal = signal(false);

  // Chapter Selection & Deletion State
  isChapterSelectMode = signal(false);
  selectedChapterIds = signal<Set<string>>(new Set());
  lastSelectedChapterIndex = signal<number | null>(null);
  chaptersPendingDelete = signal<Chapter[] | null>(null);

  // Pending PWA launch params / files queued until local IndexedDB finishes loading
  private pendingLaunchAction: string | null = null;
  private pendingSharePayload: { title: string; text: string; url: string } | null = null;
  private pendingLaunchFiles: File[] = [];
  private launchParamsConsumed = false;

  constructor() {
    effect(() => {
      if (!this.blockService.localLoaded() || this.launchParamsConsumed) return;
      this.launchParamsConsumed = true;
      void this.flushPendingPwaLaunch();
    });
  }

  ngOnInit() {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const shareTitle = params.get('share_title')?.trim() || '';
    const shareText = params.get('share_text')?.trim() || '';
    const shareUrl = params.get('share_url')?.trim() || '';

    if (action) {
      this.pendingLaunchAction = action;
    }

    if (shareTitle || shareText || shareUrl) {
      this.pendingSharePayload = { title: shareTitle, text: shareText, url: shareUrl };
    }

    if (action || shareTitle || shareText || shareUrl) {
      try {
        window.history.replaceState({}, '', window.location.pathname || '/');
      } catch {}
    }

    if (this.blockService.localLoaded() && !this.launchParamsConsumed) {
      this.launchParamsConsumed = true;
      void this.flushPendingPwaLaunch();
    }

    if (window.launchQueue?.setConsumer) {
      window.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams?.files || launchParams.files.length === 0) return;
        const files: File[] = [];
        for (const handle of launchParams.files) {
          try {
            files.push(await handle.getFile());
          } catch (err) {
            console.warn('Failed reading launched file handle:', err);
          }
        }
        if (files.length === 0) return;

        if (this.blockService.localLoaded()) {
          await this.importLaunchedFiles(files);
        } else {
          this.pendingLaunchFiles.push(...files);
        }
      });
    }
  }

  private async flushPendingPwaLaunch() {
    if (this.pendingLaunchFiles.length > 0) {
      const files = [...this.pendingLaunchFiles];
      this.pendingLaunchFiles = [];
      await this.importLaunchedFiles(files);
    }

    if (this.pendingSharePayload) {
      const payload = this.pendingSharePayload;
      this.pendingSharePayload = null;
      await this.createDocumentFromShare(payload);
    }

    if (this.pendingLaunchAction) {
      const action = this.pendingLaunchAction;
      this.pendingLaunchAction = null;
      if (action === 'new') {
        await this.blockService.createNewDocument();
        this.showToast('Started a fresh draft from shortcut.');
      } else if (action === 'import') {
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          this.showMobileMenu.set(true);
        }
        this.showToast('Choose Import or drop a .md, .txt, or .epub file.');
      } else if (action === 'offline') {
        this.openModal('offline');
      }
    }
  }

  private async createDocumentFromShare(payload: { title: string; text: string; url: string }) {
    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const title = payload.title || 'Shared Clip';
    const blocks: string[] = [`<h1>${escapeHtml(title)}</h1>`];

    if (payload.text) {
      const paragraphs = payload.text
        .split(/\n+/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => `<p>${escapeHtml(line)}</p>`);
      blocks.push(...paragraphs);
    }

    if (payload.url) {
      const safeUrl = escapeHtml(payload.url);
      blocks.push(`<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a></p>`);
    }

    const chapter: Chapter = {
      id: crypto.randomUUID(),
      title,
      content: blocks.join(''),
      lastModified: Date.now()
    };

    await this.blockService.createDocumentFromImport(title, [chapter]);
    this.showToast(`Saved shared note "${title}".`);
  }

  private async importLaunchedFiles(files: File[]) {
    for (const file of files) {
      try {
        this.importStatusMessage.set(`Opening ${file.name}...`);
        const result = await this.importService.importFile(file);
        await this.blockService.createDocumentFromImport(result.title, result.chapters);
        this.showToast(`Opened "${result.title}".`);
      } catch (err) {
        console.warn('File handler import failed:', err);
        this.showToast(`Could not open ${file.name}. Supported: .md, .txt, .epub.`);
      }
    }
  }

  private showToast(message: string, durationMs = 4000) {
    this.importStatusMessage.set(message);
    setTimeout(() => {
      if (this.importStatusMessage() === message) {
        this.importStatusMessage.set(null);
      }
    }, durationMs);
  }

  readonly validSelectedChapterIds = computed(() => {
    const valid = new Set(this.blockService.chapters().map(c => c.id));
    const filtered = new Set<string>();
    for (const id of this.selectedChapterIds()) {
      if (valid.has(id)) filtered.add(id);
    }
    return filtered;
  });

  readonly selectedChapterCount = computed(() => this.validSelectedChapterIds().size);
  readonly areAllChaptersSelected = computed(() => {
    const chapters = this.blockService.chapters();
    return chapters.length > 0 && this.selectedChapterCount() === chapters.length;
  });

  readonly processingModeTabs: UiSegmentedTab[] = [
    { id: 'filtered', label: 'Filtered' },
    { id: 'unfiltered', label: 'Unfiltered' }
  ];

  readonly redactionStyleOptions: UiSelectOption[] = [
    { value: 'spoiler', label: 'Spoiler (Hover/tap reveal)' },
    { value: 'blackbar', label: 'Black Bar (Masked)' },
    { value: 'blur', label: 'Gaussian Blur' },
    { value: 'asterisks', label: 'Asterisks (***)' },
    { value: 'redact_pill', label: '[REDACTED] Pill' }
  ];

  setProcessingModeTab(mode: string) {
    if (mode === 'filtered' || mode === 'unfiltered') {
      this.blockService.setProcessingMode(mode);
    }
  }

  toggleToolsMenu() {
    this.showToolsMenu.update(v => !v);
  }

  closeToolsMenu() {
    this.showToolsMenu.set(false);
  }

  openModal(modal: 'metrics' | 'models' | 'byok' | 'privacy' | 'auth' | 'export' | 'backup' | 'font' | 'offline' | 'history' | 'design-system') {
    this.showToolsMenu.set(false);
    this.showMobileMenu.set(false);
    if (modal === 'metrics') this.showMetricsModal.set(true);
    if (modal === 'models') this.showModelsModal.set(true);
    if (modal === 'byok') this.showByokModal.set(true);
    if (modal === 'privacy') this.showPrivacyModal.set(true);
    if (modal === 'auth') this.showAuthModal.set(true);
    if (modal === 'export') this.showExportModal.set(true);
    if (modal === 'backup') this.showBackupModal.set(true);
    if (modal === 'font') this.showFontModal.set(true);
    if (modal === 'offline') this.showOfflineModal.set(true);
    if (modal === 'history') this.showHistoryModal.set(true);
    if (modal === 'design-system') this.showDesignSystemModal.set(true);
  }

  undo() {
    if (this.editorComponent) {
      this.editorComponent.undo();
      return;
    }
    document.execCommand('undo');
  }

  redo() {
    if (this.editorComponent) {
      this.editorComponent.redo();
      return;
    }
    document.execCommand('redo');
  }

  openInlineAi() {
    if (this.editorComponent) {
      this.editorComponent.openAiBubble();
    }
  }

  toggleLeftSidebar() {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      this.showMobileMenu.update(v => !v);
      if (this.showMobileMenu()) {
        this.showMobileChat.set(false);
        this.showToolsMenu.set(false);
      }
    } else {
      this.showLeftSidebar.update(v => !v);
    }
  }

  toggleRightSidebar() {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      this.showMobileChat.update(v => !v);
      if (this.showMobileChat()) {
        this.showMobileMenu.set(false);
        this.showToolsMenu.set(false);
      }
    } else {
      this.showRightSidebar.update(v => !v);
    }
  }

  handleKeyboardShortcuts(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (this.chaptersPendingDelete()) {
        this.chaptersPendingDelete.set(null);
        return;
      }
      if (this.showDesignSystemModal()) {
        this.showDesignSystemModal.set(false);
        return;
      }
      if (this.showFontModal()) {
        this.showFontModal.set(false);
        return;
      }
      if (this.showOfflineModal()) {
        this.showOfflineModal.set(false);
        return;
      }
      if (this.showHistoryModal()) {
        this.showHistoryModal.set(false);
        return;
      }
      if (this.showBackupModal()) {
        this.showBackupModal.set(false);
        return;
      }
      if (this.showExportModal()) {
        this.showExportModal.set(false);
        return;
      }
      if (this.showToolsMenu()) {
        this.showToolsMenu.set(false);
        return;
      }
      if (this.isChapterSelectMode()) {
        this.exitChapterSelectMode();
        return;
      }
      if (this.showMobileMenu()) {
        this.showMobileMenu.set(false);
        return;
      }
      if (this.showMobileChat()) {
        this.showMobileChat.set(false);
        return;
      }
      if (this.isFocusMode()) {
        this.isFocusMode.set(false);
        return;
      }
    }
    // Ctrl+Shift+H or Cmd+Shift+H opens Version History
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'h' || event.key === 'H')) {
      event.preventDefault();
      this.openModal('history');
      return;
    }
    // Ctrl+Shift+F or Cmd+Shift+F opens Font Studio
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'f' || event.key === 'F')) {
      event.preventDefault();
      this.openModal('font');
      return;
    }
    // Ctrl+Shift+O or Cmd+Shift+O opens Offline & PWA Studio
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'o' || event.key === 'O')) {
      event.preventDefault();
      this.openModal('offline');
      return;
    }
    // Ctrl+Shift+Z or Cmd+Shift+Z toggles Focus / Zen Mode
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'z' || event.key === 'Z')) {
      event.preventDefault();
      this.toggleFocusMode();
      return;
    }
    // Ctrl+Shift+B or Cmd+Shift+B opens Backup Hub
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'b' || event.key === 'B')) {
      event.preventDefault();
      this.openModal('backup');
      return;
    }
    // Ctrl+E or Cmd+E opens Export Manuscript Dialog
    if ((event.ctrlKey || event.metaKey) && (event.key === 'e' || event.key === 'E')) {
      event.preventDefault();
      this.openModal('export');
    }
    // Ctrl+\ or Cmd+\ toggles Left Sidebar (Library/Chapters)
    if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
      event.preventDefault();
      this.toggleLeftSidebar();
    }
    // Ctrl+J or Cmd+J toggles Right Sidebar (AI Assistant)
    if ((event.ctrlKey || event.metaKey) && (event.key === 'j' || event.key === 'J')) {
      event.preventDefault();
      this.toggleRightSidebar();
    }
    // Ctrl+Shift+D or Cmd+Shift+D toggles Dark / Light Mode
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'd' || event.key === 'D')) {
      event.preventDefault();
      this.themeService.toggleTheme();
    }
    // Ctrl+Shift+Y or Cmd+Shift+Y opens Design System & Token Playground
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'y' || event.key === 'Y')) {
      event.preventDefault();
      this.openModal('design-system');
    }
  }

  triggerImport() {
    this.fileInput.nativeElement.click();
    this.showMobileMenu.set(false);
  }

  async handleImport(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      try {
        await this.importMultipleFiles(files);
      } finally {
        input.value = '';
      }
    }
  }

  handleDragEnter(event: DragEvent) {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      this.fileDragDepth++;
      this.isDraggingFile.set(true);
    }
  }

  handleDragOver(event: DragEvent) {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    }
  }

  handleDragLeave(event: DragEvent) {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      this.fileDragDepth = Math.max(0, this.fileDragDepth - 1);
      if (this.fileDragDepth === 0) {
        this.isDraggingFile.set(false);
      }
    }
  }

  async loadSampleEpub() {
    this.isLoadingSample.set(true);
    this.importStatusMessage.set('Loading sample AO3 EPUB...');
    try {
      const resp = await fetch('/sample.epub');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const file = new File([blob], 'Isekaied to Save the Empire’s Financial Situation.epub', { type: 'application/epub+zip' });
      const result = await this.importService.importFile(file);
      await this.blockService.createDocumentFromImport(result.title, result.chapters);
      this.importStatusMessage.set('Loaded sample AO3 book with metadata & chapters!');
      setTimeout(() => this.importStatusMessage.set(null), 4000);
    } catch (e) {
      console.error('Failed to load sample epub', e);
      this.importStatusMessage.set('Could not load sample EPUB from server.');
      setTimeout(() => this.importStatusMessage.set(null), 4000);
    } finally {
      this.isLoadingSample.set(false);
      this.showMobileMenu.set(false);
    }
  }

  async handleDrop(event: DragEvent) {
    event.preventDefault();
    this.fileDragDepth = 0;
    this.isDraggingFile.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      await this.importMultipleFiles(Array.from(files));
    }
  }

  private async importMultipleFiles(files: File[]) {
    let importedCount = 0;
    let lastTitle = '';
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (!(lower.endsWith('.epub') || lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.markdown'))) {
        continue;
      }
      try {
        this.importStatusMessage.set(`Importing ${file.name}...`);
        const result = await this.importService.importFile(file);
        await this.blockService.createDocumentFromImport(result.title, result.chapters);
        importedCount++;
        lastTitle = result.title;
      } catch (err) {
        console.error('Import error', err);
      }
    }

    if (importedCount === 1) {
      this.showToast(`Successfully imported "${lastTitle}"!`);
    } else if (importedCount > 1) {
      this.showToast(`Imported ${importedCount} manuscripts into your library.`);
    } else if (files.length > 0) {
      this.showToast('Unsupported file format. Supported: .md, .markdown, .txt, .epub.', 5000);
    }
  }

  selectDocument(id: string) {
    this.exitChapterSelectMode();
    this.blockService.selectDocument(id);
    this.showMobileMenu.set(false);
  }
  
  selectChapter(id: string) {
    this.blockService.selectChapter(id);
    this.showMobileMenu.set(false);
  }

  createNewDoc() {
    this.exitChapterSelectMode();
    this.blockService.createNewDocument();
    this.showMobileMenu.set(false);
  }

  deleteDoc(id: string, event: Event) {
    event.stopPropagation();
    this.exitChapterSelectMode();
    this.blockService.deleteDocument(id);
  }

  isChapterSelected(id: string): boolean {
    return this.validSelectedChapterIds().has(id);
  }

  toggleChapterSelectMode() {
    if (this.isChapterSelectMode()) {
      this.exitChapterSelectMode();
    } else {
      this.isChapterSelectMode.set(true);
      this.selectedChapterIds.set(new Set());
      this.lastSelectedChapterIndex.set(null);
    }
  }

  exitChapterSelectMode() {
    this.isChapterSelectMode.set(false);
    this.selectedChapterIds.set(new Set());
    this.lastSelectedChapterIndex.set(null);
  }

  toggleChapterSelection(id: string, index: number, event?: MouseEvent) {
    const chapters = this.blockService.chapters();
    const next = new Set(this.validSelectedChapterIds());
    const lastIdx = this.lastSelectedChapterIndex();

    if (event?.shiftKey && lastIdx !== null && lastIdx >= 0 && lastIdx < chapters.length) {
      const start = Math.min(lastIdx, index);
      const end = Math.max(lastIdx, index);
      const shouldSelect = !next.has(id);
      for (let i = start; i <= end; i++) {
        if (shouldSelect) {
          next.add(chapters[i].id);
        } else {
          next.delete(chapters[i].id);
        }
      }
    } else {
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
    }

    this.selectedChapterIds.set(next);
    this.lastSelectedChapterIndex.set(index);
  }

  toggleSelectAllChapters() {
    const chapters = this.blockService.chapters();
    if (this.areAllChaptersSelected()) {
      this.selectedChapterIds.set(new Set());
      this.lastSelectedChapterIndex.set(null);
    } else {
      this.selectedChapterIds.set(new Set(chapters.map(c => c.id)));
      this.lastSelectedChapterIndex.set(chapters.length > 0 ? chapters.length - 1 : null);
    }
  }

  requestDeleteChapter(chapter: Chapter, event: Event) {
    event.stopPropagation();
    this.chaptersPendingDelete.set([chapter]);
  }

  requestDeleteSelectedChapters() {
    const selectedIds = this.validSelectedChapterIds();
    const targets = this.blockService.chapters().filter(c => selectedIds.has(c.id));
    if (targets.length === 0) return;
    this.chaptersPendingDelete.set(targets);
  }

  confirmDeleteChapters() {
    const pending = this.chaptersPendingDelete();
    if (!pending || pending.length === 0) return;

    const result = this.blockService.deleteChapters(pending.map(c => c.id));
    this.chaptersPendingDelete.set(null);
    this.exitChapterSelectMode();

    if (result.deletedCount > 0) {
      const msg = result.resetToBlank
        ? `Removed ${result.deletedCount} chapter${result.deletedCount === 1 ? '' : 's'} and created a fresh Chapter 1.`
        : `Deleted ${result.deletedCount} chapter${result.deletedCount === 1 ? '' : 's'}.`;
      this.importStatusMessage.set(msg);
      setTimeout(() => this.importStatusMessage.set(null), 3500);
    }
  }

  cancelDeleteChapters() {
    this.chaptersPendingDelete.set(null);
  }

  handleFocusMode(active: boolean) {
    this.isFocusMode.set(active);
  }

  toggleFocusMode() {
    this.isFocusMode.update(v => !v);
  }
}
