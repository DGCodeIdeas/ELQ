import { Component, ChangeDetectionStrategy, inject, Output, EventEmitter, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  BackupService,
  BackupMethod,
  RemoteType,
  RemoteConfig,
  RemoteBackupFile,
  BackupInspectionResult
} from '../../services/backup.service';
import { BlockService } from '../../services/block.service';
import { AuthService } from '../../services/auth.service';

interface QuickTemplate {
  type: RemoteType;
  label: string;
  subtitle: string;
  badge: string;
  presetKey?: string;
}

interface DriveConfirmPrompt {
  action: 'overwrite' | 'delete';
  remoteId: string;
  remoteName: string;
  filename: string;
  folderName?: string;
  fileId?: string;
}

@Component({
  selector: 'app-backup-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4">
      <!-- Backdrop -->
      <div class="fixed inset-0 bg-black/55 backdrop-blur-xs transition-opacity" (click)="close.emit()"></div>

      <!-- Modal Card -->
      <div class="relative w-full max-w-4xl bg-white dark:bg-[#1f1e1b] text-gray-800 dark:text-[#f3efe6] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200">

        <!-- Header -->
        <div class="px-5 py-4 border-b border-gray-100 dark:border-[#363430] flex items-center justify-between bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 dark:from-[#22211e] dark:via-[#2b2338] dark:to-[#22211e] text-white shrink-0">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center border border-purple-400/30 shadow-inner">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-base font-bold text-[#faf8f5] tracking-tight">Sovereign Backup &amp; Cloud Hub</h2>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-500/30 text-purple-200 border border-purple-400/30">
                  Google Drive &bull; OneDrive &bull; Dropbox &bull; MEGA &bull; S3 &bull; WebDAV
                </span>
              </div>
              <p class="text-xs text-purple-200/90 dark:text-[#d6d0c4]">Encrypted vault snapshots, cloud drives, S3/R2/B2 buckets, WebDAV NAS, GitHub, and custom HTTP/REST storage</p>
            </div>
          </div>

          <button
            (click)="close.emit()"
            class="p-2 text-white/75 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
            title="Close modal (Esc)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <!-- Navigation Tabs -->
        <div class="px-4 sm:px-6 pt-3 pb-2 border-b border-gray-200 dark:border-[#363430] bg-gray-50/70 dark:bg-[#22211e] flex items-center gap-2 overflow-x-auto custom-scrollbar shrink-0">
          <button
            (click)="activeTab.set('backup')"
            [class]="'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer border ' +
              (activeTab() === 'backup'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m19 11-7-7-7 7"/><path d="M12 4v16"/></svg>
            <span>Run Backup</span>
          </button>

          <button
            (click)="activeTab.set('remotes')"
            [class]="'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer border ' +
              (activeTab() === 'remotes'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
            <span>Remotes ({{ backupService.remotes().length }})</span>
          </button>

          <button
            (click)="activeTab.set('schedule')"
            [class]="'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer border ' +
              (activeTab() === 'schedule'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>Auto Schedule</span>
            @if (backupService.autoSettings().enabled) {
              <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            }
          </button>

          <button
            (click)="activeTab.set('restore')"
            [class]="'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer border ' +
              (activeTab() === 'restore'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            <span>Restore &amp; Cloud Browse</span>
          </button>

          <button
            (click)="activeTab.set('logs')"
            [class]="'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer border ' +
              (activeTab() === 'logs'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4] border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28]')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <span>Audit Logs ({{ backupService.backupLogs().length }})</span>
          </button>
        </div>

        <!-- Body Area -->
        <div class="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1 bg-[#fcfcfb] dark:bg-[#1a1917] custom-scrollbar">

          <!-- ================= TAB 1: RUN BACKUP ================= -->
          @if (activeTab() === 'backup') {
            <div class="space-y-6 animate-in fade-in duration-150">

              <!-- 1. Choose Backup Method -->
              <div>
                <label class="block text-xs font-bold text-gray-700 dark:text-[#d6d0c4] uppercase tracking-wider mb-2.5">
                  1. Select Backup Method
                </label>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">

                  <!-- Encrypted Vault -->
                  <div
                    (click)="selectedMethod.set('encrypted_vault')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'encrypted_vault'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-xs">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-transparent dark:border-emerald-800/60">AES-256</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Full Encrypted Vault</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Zero-knowledge PBKDF2 container. Encrypts all manuscripts, goals, chats, and configurations.</div>
                    </div>
                  </div>

                  <!-- Plain JSON Vault -->
                  <div
                    (click)="selectedMethod.set('json_vault')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'json_vault'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-xs">
                        JSON
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-transparent dark:border-blue-800/60">Standard</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Structured JSON Vault</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Portable JSON archive with full database schema, manifests, and timestamps.</div>
                    </div>
                  </div>

                  <!-- Multi-Folder Markdown ZIP -->
                  <div
                    (click)="selectedMethod.set('zip_bundle')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'zip_bundle'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold text-xs">
                        ZIP
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-transparent dark:border-amber-800/60">Markdown</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Manuscript Tree ZIP</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Hierarchical directory zip with chapter Markdown files, analytics CSV, and chat logs.</div>
                    </div>
                  </div>

                  <!-- Incremental Delta -->
                  <div
                    (click)="selectedMethod.set('incremental')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'incremental'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs">
                        &Delta;
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-transparent dark:border-indigo-800/60">Fast Delta</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Incremental Delta</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Backs up only documents and chapters modified since the last successful backup.</div>
                    </div>
                  </div>

                  <!-- Active Document Only -->
                  <div
                    (click)="selectedMethod.set('active_doc')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'active_doc'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold text-xs">
                        DOC
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-transparent dark:border-teal-800/60">Isolated</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Current Document Only</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Quick standalone snapshot of "{{ blockService.docTitle() || 'Active Document' }}".</div>
                    </div>
                  </div>

                  <!-- Disaster HTML Dump -->
                  <div
                    (click)="selectedMethod.set('disaster_html')"
                    [class]="'p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ' +
                      (selectedMethod() === 'disaster_html'
                        ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                        : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <div class="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center font-bold text-xs">
                        HTML
                      </div>
                      <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-transparent dark:border-rose-800/60">Offline</span>
                    </div>
                    <div>
                      <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Disaster Recovery Reader</div>
                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5">Self-contained offline HTML reader viewable in any browser without extra software.</div>
                    </div>
                  </div>

                </div>
              </div>

              <!-- 2. Choose Remote Destination -->
              <div>
                <div class="flex items-center justify-between mb-2.5 gap-2">
                  <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4] uppercase tracking-wider">
                    2. Select Remote Target
                  </label>
                  <button
                    (click)="activeTab.set('remotes')"
                    class="text-xs text-purple-700 dark:text-purple-300 font-semibold hover:underline cursor-pointer"
                  >
                    + Add Cloud / Custom Provider
                  </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  @for (remote of backupService.remotes(); track remote.id) {
                    <div
                      (click)="selectedRemoteId.set(remote.id)"
                      [class]="'p-3 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer ' +
                        (selectedRemoteId() === remote.id
                          ? 'border-purple-600 dark:border-purple-400 bg-purple-50/70 dark:bg-purple-950/45 shadow-xs ring-2 ring-purple-600/20 dark:ring-purple-500/25'
                          : 'border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-gray-300 dark:hover:border-[#423f38]')"
                    >
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-8 h-8 rounded-lg bg-gray-100 dark:bg-[#272522] text-gray-700 dark:text-[#f3efe6] flex items-center justify-center shrink-0">
                          @if (remote.type === 'download') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                          } @else if (remote.type === 'google_drive' || remote.type === 'onedrive' || remote.type === 'dropbox' || remote.type === 'pcloud' || remote.type === 'box') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
                          } @else if (remote.type === 'mega') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                          } @else if (remote.type === 'github') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>
                          } @else if (remote.type === 's3') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
                          } @else if (remote.type === 'webdav') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg>
                          } @else if (remote.type === 'webhook' || remote.type === 'custom_http') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                          } @else {
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
                          }
                        </div>
                        <div class="min-w-0">
                          <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] truncate flex items-center gap-1.5">
                            <span>{{ remote.name }}</span>
                            @if (remote.isDefault) {
                              <span class="text-[9px] font-bold px-1 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">Default</span>
                            }
                          </div>
                          <div class="text-[10px] text-gray-500 dark:text-[#b5aea2] truncate">
                            {{ backupService.getRemoteLabel(remote.type) }}
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center gap-1.5 shrink-0">
                        @if (!backupService.hasActiveAuth(remote)) {
                          <span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">Auth needed</span>
                        } @else if (remote.lastStatus === 'success') {
                          <span class="w-2 h-2 rounded-full bg-emerald-500" title="Last sync succeeded"></span>
                        } @else if (remote.lastStatus === 'failed') {
                          <span class="w-2 h-2 rounded-full bg-red-500" title="Last sync failed"></span>
                        } @else {
                          <span class="w-2 h-2 rounded-full bg-emerald-500/70" title="Session ready"></span>
                        }
                      </div>
                    </div>
                  }
                </div>
              </div>

              <!-- Quick Session Auth Prompt when Selected Remote Needs Session Connect -->
              @if (getSelectedRemote(); as selRemote) {
                @if (!backupService.hasActiveAuth(selRemote)) {
                  <div class="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div class="text-xs text-amber-900 dark:text-amber-200">
                      <span class="font-bold block">Session connection required for {{ selRemote.name }}</span>
                      <span class="text-[11px] opacity-90">Credentials for Google Drive, OneDrive, Dropbox, MEGA, pCloud, and Box stay strictly in active browser memory.</span>
                    </div>

                    @if (selRemote.type === 'google_drive') {
                      <button
                        type="button"
                        (click)="connectGoogleDriveSession()"
                        [disabled]="authService.isSigningIn()"
                        class="px-4 py-2 rounded-full bg-white hover:bg-[#f8faff] text-[#1f1f1f] border border-[#747775] dark:bg-[#131314] dark:hover:bg-[#1f1f21] dark:text-[#e3e3e3] dark:border-[#8e918f] text-xs font-medium flex items-center gap-2.5 shadow-2xs shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="16" height="16" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                        </svg>
                        <span>{{ authService.isSigningIn() ? 'Connecting...' : 'Sign in with Google' }}</span>
                      </button>
                    } @else if (selRemote.type === 'onedrive' || selRemote.type === 'dropbox') {
                      <div class="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          (click)="connectOAuthForRemote(selRemote)"
                          [disabled]="oauthConnectingId() === selRemote.id"
                          class="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {{ oauthConnectingId() === selRemote.id ? 'Connecting...' : 'Connect via OAuth' }}
                        </button>
                        <button
                          type="button"
                          (click)="openEditRemoteModal(selRemote)"
                          class="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-semibold hover:bg-amber-100/60 dark:hover:bg-amber-900/40 cursor-pointer"
                        >
                          Configure Token
                        </button>
                      </div>
                    } @else {
                      <button
                        type="button"
                        (click)="openEditRemoteModal(selRemote)"
                        class="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Configure Credentials
                      </button>
                    }
                  </div>
                }
              }

              <!-- Google Drive Custom Snapshot Filename Option -->
              @if (getSelectedRemote()?.type === 'google_drive') {
                <div class="p-3.5 bg-gray-50 dark:bg-[#22211e] rounded-xl border border-gray-200 dark:border-[#363430] space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <label class="text-xs font-bold text-gray-800 dark:text-[#faf8f5]">
                      Google Drive Target Filename (Optional)
                    </label>
                    <span class="text-[10px] text-gray-500 dark:text-[#b5aea2]">Leave blank for a unique timestamped snapshot</span>
                  </div>
                  <input
                    type="text"
                    [value]="customRemoteFilename()"
                    (input)="customRemoteFilename.set($any($event.target).value)"
                    placeholder="e.g. eloqui-latest.eloqui-vault.json (prompts before overwriting)"
                    class="w-full px-3 py-2 text-xs bg-white dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] font-mono"
                  />
                </div>
              }

              <!-- 3. Optional Encryption Passphrase -->
              @if (selectedMethod() === 'encrypted_vault') {
                <div class="p-3.5 bg-gray-50 dark:bg-[#22211e] rounded-xl border border-gray-200 dark:border-[#363430] space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <label class="text-xs font-bold text-gray-800 dark:text-[#faf8f5] flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Vault Encryption Passphrase (Optional)
                    </label>
                    <span class="text-[10px] text-gray-500 dark:text-[#b5aea2] font-medium">Leave blank to use default master vault key</span>
                  </div>
                  <input
                    type="password"
                    [value]="customPassword()"
                    (input)="customPassword.set($any($event.target).value)"
                    placeholder="Enter custom passphrase for this snapshot..."
                    class="w-full px-3 py-2 text-xs bg-white dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] font-mono"
                  />
                  <p class="text-[10px] text-gray-500 dark:text-[#b5aea2] leading-relaxed">
                    Uses PBKDF2 with 100,000 iterations + SHA-256 + AES-GCM 256. Without this passphrase, data cannot be decrypted.
                  </p>
                </div>
              }

              <!-- Execute Action Banner -->
              <div class="p-4 bg-purple-50/70 dark:bg-purple-950/35 rounded-2xl border border-purple-200 dark:border-purple-800/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  </div>
                  <div>
                    <div class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">
                      Ready to execute backup
                    </div>
                    <div class="text-[11px] text-gray-600 dark:text-[#d6d0c4]">
                      {{ backupService.getMethodLabel(selectedMethod()) }} &rarr; {{ getSelectedRemote()?.name || 'Selected Remote' }}
                    </div>
                  </div>
                </div>

                <button
                  (click)="runBackupNow()"
                  [disabled]="backupService.isBackingUp()"
                  class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  @if (backupService.isBackingUp()) {
                    <span class="animate-spin text-white">⚙</span>
                    <span>{{ backupService.backupProgressMessage() || 'Backing up...' }}</span>
                  } @else {
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m19 11-7-7-7 7"/><path d="M12 4v16"/></svg>
                    <span>Execute Backup Now</span>
                  }
                </button>
              </div>

              @if (statusMessage()) {
                <div [class]="'p-3 rounded-xl text-xs font-medium flex items-center gap-2 animate-in fade-in duration-150 ' +
                  (statusIsError() ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800/70' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70')">
                  <span>{{ statusMessage() }}</span>
                </div>
              }

            </div>
          }

          <!-- ================= TAB 2: REMOTES MANAGER ================= -->
          @if (activeTab() === 'remotes') {
            <div class="space-y-6 animate-in fade-in duration-150">

              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">Quick-Add Cloud &amp; Custom Storage Providers</h3>
                  <p class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Connect personal cloud drives, encrypted vaults, S3 object buckets, WebDAV servers, or any custom REST endpoint</p>
                </div>
                <button
                  (click)="openAddRemoteModal()"
                  class="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  <span>Custom Remote</span>
                </button>
              </div>

              <!-- Quick-Add Provider Catalog -->
              <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                @for (tpl of quickTemplates; track tpl.label) {
                  <button
                    type="button"
                    (click)="openAddRemoteWithTemplate(tpl)"
                    class="p-3 rounded-xl border border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] hover:border-purple-500 dark:hover:border-purple-400 hover:bg-purple-50/40 dark:hover:bg-purple-950/25 text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5"
                  >
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] truncate">{{ tpl.label }}</span>
                      <span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 shrink-0">{{ tpl.badge }}</span>
                    </div>
                    <span class="text-[10px] text-gray-500 dark:text-[#b5aea2] line-clamp-2">{{ tpl.subtitle }}</span>
                  </button>
                }
              </div>

              @if (remotesNotice()) {
                <div [class]="'p-3 rounded-xl text-xs font-medium border ' +
                  (remotesNoticeIsError() ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/70' : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70')">
                  {{ remotesNotice() }}
                </div>
              }

              <!-- Configured Remotes List -->
              <div class="space-y-3">
                <h4 class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4] uppercase tracking-wider">Configured Destinations</h4>

                @for (remote of backupService.remotes(); track remote.id) {
                  <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] shadow-2xs space-y-3">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold shrink-0">
                          @if (remote.type === 'download') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                          } @else if (remote.type === 'google_drive' || remote.type === 'onedrive' || remote.type === 'dropbox' || remote.type === 'pcloud' || remote.type === 'box') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
                          } @else if (remote.type === 'mega') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                          } @else if (remote.type === 'github') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>
                          } @else if (remote.type === 's3') {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
                          } @else {
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                          }
                        </div>
                        <div class="min-w-0">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">{{ remote.name }}</span>
                            <span class="text-[9px] uppercase px-1.5 py-0.2 rounded font-bold bg-gray-100 dark:bg-[#272522] text-gray-700 dark:text-[#d6d0c4]">
                              {{ remote.type }}
                            </span>
                            @if (remote.isDefault) {
                              <span class="text-[9px] uppercase px-1.5 py-0.2 rounded font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
                                Default Target
                              </span>
                            }
                            @if (remote.type === 'google_drive' || remote.type === 'onedrive' || remote.type === 'dropbox' || remote.type === 'mega' || remote.type === 'pcloud' || remote.type === 'box') {
                              @if (backupService.hasActiveAuth(remote)) {
                                <span class="text-[9px] uppercase px-1.5 py-0.2 rounded font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                  Session Connected
                                </span>
                              } @else {
                                <span class="text-[9px] uppercase px-1.5 py-0.2 rounded font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                  Needs Session Auth
                                </span>
                              }
                            }
                          </div>
                          <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-0.5 truncate">
                            @if (remote.type === 'google_drive') {
                              Folder: /{{ remote.googleDrive?.folderName || 'Eloqui Backups' }}
                            } @else if (remote.type === 'onedrive') {
                              Folder: /{{ remote.onedrive?.folderPath || 'Eloqui Backups' }}
                            } @else if (remote.type === 'dropbox') {
                              Path: {{ remote.dropbox?.folderPath || '/Eloqui Backups' }}
                            } @else if (remote.type === 'mega') {
                              Account: {{ remote.mega?.email || 'Not configured' }} &bull; Folder: /{{ remote.mega?.folderName || 'Eloqui Backups' }}
                            } @else if (remote.type === 'pcloud') {
                              Region: {{ (remote.pcloud?.region || 'us').toUpperCase() }} &bull; Path: {{ remote.pcloud?.folderPath || '/Eloqui Backups' }}
                            } @else if (remote.type === 'box') {
                              Box Folder ID: {{ remote.box?.folderId || '0' }}
                            } @else if (remote.type === 'github') {
                              Repository: {{ remote.github?.owner }}/{{ remote.github?.repo }} (Branch: {{ remote.github?.branch || 'main' }})
                            } @else if (remote.type === 's3') {
                              Bucket: {{ remote.s3?.bucket }} (Region: {{ remote.s3?.region || 'us-east-1' }})
                            } @else if (remote.type === 'webdav') {
                              URL: {{ remote.webdav?.serverUrl || 'Not configured' }}
                            } @else if (remote.type === 'custom_http') {
                              {{ remote.customHttp?.method || 'PUT' }} {{ remote.customHttp?.endpointUrl || 'Not configured' }}
                            } @else if (remote.type === 'webhook') {
                              URL: {{ remote.webhook?.endpointUrl || 'Not configured' }}
                            } @else {
                              Standard local storage target
                            }
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center gap-2 shrink-0 flex-wrap">
                        @if (remote.type === 'google_drive') {
                          <button
                            type="button"
                            (click)="connectGoogleDriveSession()"
                            [disabled]="authService.isSigningIn()"
                            class="px-3 py-1.5 rounded-full bg-white hover:bg-[#f8faff] text-[#1f1f1f] border border-[#747775] dark:bg-[#131314] dark:hover:bg-[#1f1f21] dark:text-[#e3e3e3] dark:border-[#8e918f] text-[11px] font-medium flex items-center gap-2 cursor-pointer"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="13" height="13" aria-hidden="true">
                              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                            </svg>
                            <span>{{ backupService.hasActiveAuth(remote) ? 'Reconnect' : 'Sign in with Google' }}</span>
                          </button>
                        } @else if (remote.type === 'onedrive' || remote.type === 'dropbox') {
                          <button
                            type="button"
                            (click)="connectOAuthForRemote(remote)"
                            [disabled]="oauthConnectingId() === remote.id"
                            class="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {{ oauthConnectingId() === remote.id ? 'Connecting...' : (backupService.hasActiveAuth(remote) ? 'Reconnect OAuth' : 'Connect OAuth') }}
                          </button>
                        }

                        <!-- Test Connection Button -->
                        <button
                          (click)="testRemoteConnection(remote)"
                          [disabled]="isTestingRemote() === remote.id"
                          class="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-[#363430] hover:bg-gray-100 dark:hover:bg-[#2e2c28] text-xs font-semibold text-gray-700 dark:text-[#f3efe6] flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Test remote connectivity"
                        >
                          @if (isTestingRemote() === remote.id) {
                            <span class="animate-spin text-purple-600 dark:text-purple-300">⚙</span>
                            <span>Testing...</span>
                          } @else {
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                            <span>Test</span>
                          }
                        </button>

                        <!-- Edit Button -->
                        <button
                          (click)="openEditRemoteModal(remote)"
                          class="p-1.5 text-gray-500 hover:text-gray-900 dark:text-[#b5aea2] dark:hover:text-[#faf8f5] rounded-lg hover:bg-gray-100 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer"
                          title="Edit settings"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                        </button>

                        @if (!remote.isDefault) {
                          <button
                            (click)="backupService.setDefaultRemote(remote.id)"
                            class="px-2 py-1 text-[11px] text-gray-500 hover:text-purple-600 dark:text-[#b5aea2] dark:hover:text-purple-300 font-semibold cursor-pointer"
                            title="Make default target"
                          >
                            Set Default
                          </button>
                        }

                        @if (remote.type !== 'download') {
                          <button
                            (click)="backupService.deleteRemote(remote.id)"
                            class="p-1.5 text-gray-400 dark:text-[#b5aea2] hover:text-red-600 dark:hover:text-red-300 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            title="Delete remote"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                          </button>
                        }
                      </div>
                    </div>

                    @if (remoteTestResults()[remote.id]) {
                      <div [class]="'p-2.5 rounded-xl text-xs font-medium ' +
                        (remoteTestResults()[remote.id].ok
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
                          : 'bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800/70')">
                        {{ remoteTestResults()[remote.id].message }}
                      </div>
                    }
                  </div>
                }
              </div>

            </div>
          }

          <!-- ================= TAB 3: AUTO SCHEDULE ================= -->
          @if (activeTab() === 'schedule') {
            <div class="space-y-6 animate-in fade-in duration-150">

              <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] shadow-2xs space-y-4">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h3 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">Automated Background Backups</h3>
                    <p class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Silently backup manuscripts at specified intervals or on document saves</p>
                  </div>
                  <label class="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      [checked]="autoScheduleEnabled()"
                      (change)="autoScheduleEnabled.set($any($event.target).checked)"
                      class="sr-only peer"
                    />
                    <div class="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-[#363430] peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-[#423f38] peer-checked:bg-purple-600"></div>
                  </label>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100 dark:border-[#363430]">

                  <!-- Interval -->
                  <div class="space-y-1.5">
                    <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Backup Frequency</label>
                    <select
                      [value]="autoInterval()"
                      (change)="autoInterval.set(+$any($event.target).value)"
                      class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 font-medium text-gray-800 dark:text-[#f3efe6]"
                    >
                      <option [value]="10" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Every 10 Minutes</option>
                      <option [value]="30" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Every 30 Minutes (Recommended)</option>
                      <option [value]="60" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Every 1 Hour</option>
                      <option [value]="120" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Every 2 Hours</option>
                      <option [value]="-1" class="dark:bg-[#22211e] dark:text-[#f3efe6]">On Every Document Save</option>
                    </select>
                  </div>

                  <!-- Method -->
                  <div class="space-y-1.5">
                    <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Preferred Backup Method</label>
                    <select
                      [value]="autoMethod()"
                      (change)="autoMethod.set($any($event.target).value)"
                      class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 font-medium text-gray-800 dark:text-[#f3efe6]"
                    >
                      <option value="encrypted_vault" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Full Encrypted Vault (AES-256)</option>
                      <option value="json_vault" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Structured JSON Vault</option>
                      <option value="zip_bundle" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Markdown Tree ZIP</option>
                      <option value="incremental" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Incremental Delta</option>
                    </select>
                  </div>

                  <!-- Remote Target -->
                  <div class="space-y-1.5">
                    <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Target Remote</label>
                    <select
                      [value]="autoRemoteId()"
                      (change)="autoRemoteId.set($any($event.target).value)"
                      class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 font-medium text-gray-800 dark:text-[#f3efe6]"
                    >
                      @for (remote of backupService.remotes(); track remote.id) {
                        <option [value]="remote.id" class="dark:bg-[#22211e] dark:text-[#f3efe6]">{{ remote.name }} ({{ remote.type }})</option>
                      }
                    </select>
                  </div>

                  <!-- Retention Max -->
                  <div class="space-y-1.5">
                    <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Retention Limit</label>
                    <select
                      [value]="autoRetention()"
                      (change)="autoRetention.set(+$any($event.target).value)"
                      class="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 font-medium text-gray-800 dark:text-[#f3efe6]"
                    >
                      <option [value]="10" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Keep last 10 snapshots</option>
                      <option [value]="25" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Keep last 25 snapshots</option>
                      <option [value]="50" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Keep last 50 snapshots</option>
                      <option [value]="100" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Keep last 100 snapshots</option>
                    </select>
                  </div>

                </div>

                @if (scheduleNotice()) {
                  <div class="p-2.5 rounded-xl text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                    {{ scheduleNotice() }}
                  </div>
                }

                <div class="pt-2 flex justify-end">
                  <button
                    (click)="saveAutoBackupSchedule()"
                    class="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    Save Auto Schedule Settings
                  </button>
                </div>
              </div>

            </div>
          }

          <!-- ================= TAB 4: RESTORE & CLOUD BROWSE ================= -->
          @if (activeTab() === 'restore') {
            <div class="space-y-6 animate-in fade-in duration-150">

              <!-- Cloud Drive Snapshot Browser -->
              <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">Browse Cloud Backups</h3>
                    <p class="text-[11px] text-gray-500 dark:text-[#b5aea2]">List and restore saved snapshots from Google Drive, OneDrive, Dropbox, or MEGA</p>
                  </div>
                  <div class="flex items-center gap-2">
                    <select
                      [value]="browseRemoteId()"
                      (change)="browseRemoteId.set($any($event.target).value)"
                      class="px-2.5 py-1.5 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-800 dark:text-[#f3efe6]"
                    >
                      @if (browsableRemotes().length === 0) {
                        <option value="">No browsable cloud remotes added</option>
                      }
                      @for (r of browsableRemotes(); track r.id) {
                        <option [value]="r.id">{{ r.name }} ({{ r.type }})</option>
                      }
                    </select>
                    <button
                      type="button"
                      (click)="loadCloudFiles()"
                      [disabled]="isLoadingRemoteFiles() || browsableRemotes().length === 0"
                      class="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {{ isLoadingRemoteFiles() ? 'Loading...' : 'Fetch Backups' }}
                    </button>
                  </div>
                </div>

                @if (cloudFilesError()) {
                  <div class="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70 text-xs">
                    {{ cloudFilesError() }}
                  </div>
                }

                @if (remoteFiles().length > 0) {
                  <div class="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    @for (file of remoteFiles(); track file.id) {
                      <div class="p-2.5 rounded-xl bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] flex items-center justify-between gap-2 text-xs">
                        <div class="min-w-0">
                          <div class="font-bold text-gray-900 dark:text-[#faf8f5] truncate">{{ file.name }}</div>
                          <div class="text-[10px] text-gray-500 dark:text-[#b5aea2]">
                            {{ (file.size / 1024).toFixed(1) }} KB
                            @if (file.modifiedTime) {
                              &bull; {{ file.modifiedTime | date:'short' }}
                            }
                          </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            (click)="downloadAndInspectRemoteFile(file)"
                            [disabled]="downloadingFileId() === file.id"
                            class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            {{ downloadingFileId() === file.id ? 'Loading...' : 'Inspect' }}
                          </button>
                          @if (selectedBrowseRemote()?.type === 'google_drive') {
                            <button
                              type="button"
                              (click)="promptGoogleDriveDelete(file)"
                              class="px-2 py-1 rounded-lg border border-red-200 dark:border-red-800/70 text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 font-semibold text-[11px] cursor-pointer"
                            >
                              Delete
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- Local File Drop / Upload -->
              <div class="p-5 bg-white dark:bg-[#22211e] rounded-2xl border-2 border-dashed border-gray-300 dark:border-[#423f38] text-center space-y-3">
                <div class="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center mx-auto">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                </div>
                <div>
                  <h3 class="text-sm font-bold text-gray-900 dark:text-[#faf8f5]">Or Select Local Backup Archive</h3>
                  <p class="text-xs text-gray-500 dark:text-[#b5aea2] mt-1">Supports .eloqui-backup.enc, .eloqui-vault.json, and .zip manuscripts</p>
                </div>
                <div>
                  <button
                    (click)="fileInput.click()"
                    class="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    Browse Backup File
                  </button>
                  <input #fileInput type="file" accept=".enc,.json,.zip" class="hidden" (change)="handleFileSelect($event)" />
                </div>
              </div>

              @if (restoreNotice()) {
                <div [class]="'p-3 rounded-xl text-xs font-medium border ' +
                  (restoreNoticeIsError() ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/70' : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70')">
                  {{ restoreNotice() }}
                </div>
              }

              <!-- Inspection Preview Card -->
              @if (inspectionResult()) {
                <div class="p-4 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200 dark:border-[#363430] space-y-4 animate-in fade-in">

                  <div class="flex items-center justify-between border-b border-gray-100 dark:border-[#363430] pb-3">
                    <div class="flex items-center gap-2.5">
                      <span [class]="'w-3 h-3 rounded-full ' + (inspectionResult()?.valid ? 'bg-emerald-500' : 'bg-red-500')"></span>
                      <h4 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">
                        Archive Inspection: {{ inspectionResult()?.format | uppercase }}
                      </h4>
                    </div>
                    <span class="text-[11px] text-gray-500 dark:text-[#b5aea2] font-mono">
                      {{ inspectionResult()?.dateStr }}
                    </span>
                  </div>

                  @if (inspectionResult()?.requiresPassword) {
                    <div class="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-2">
                      <div class="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                        Encrypted Archive — Password Required
                      </div>
                      <div class="flex gap-2">
                        <input
                          type="password"
                          [value]="restorePassword()"
                          (input)="restorePassword.set($any($event.target).value)"
                          placeholder="Enter vault decryption password..."
                          class="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#272522] border border-amber-300 dark:border-amber-700/70 rounded-lg outline-none text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] font-mono"
                        />
                        <button
                          (click)="retryInspectionWithPassword()"
                          class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Unlock
                        </button>
                      </div>
                    </div>
                  }

                  @if (inspectionResult()?.valid && !inspectionResult()?.requiresPassword) {
                    <div class="grid grid-cols-3 gap-3 text-center">
                      <div class="p-2.5 bg-gray-50 dark:bg-[#272522] border border-transparent dark:border-[#363430] rounded-xl">
                        <div class="text-base font-bold text-purple-700 dark:text-purple-300">{{ inspectionResult()?.docCount }}</div>
                        <div class="text-[10px] text-gray-500 dark:text-[#b5aea2] uppercase font-bold">Documents</div>
                      </div>
                      <div class="p-2.5 bg-gray-50 dark:bg-[#272522] border border-transparent dark:border-[#363430] rounded-xl">
                        <div class="text-base font-bold text-purple-700 dark:text-purple-300">{{ inspectionResult()?.chapterCount }}</div>
                        <div class="text-[10px] text-gray-500 dark:text-[#b5aea2] uppercase font-bold">Chapters</div>
                      </div>
                      <div class="p-2.5 bg-gray-50 dark:bg-[#272522] border border-transparent dark:border-[#363430] rounded-xl">
                        <div class="text-base font-bold text-purple-700 dark:text-purple-300">{{ inspectionResult()?.totalWords | number }}</div>
                        <div class="text-[10px] text-gray-500 dark:text-[#b5aea2] uppercase font-bold">Words</div>
                      </div>
                    </div>

                    <div class="space-y-1">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-[#b5aea2]">Included Manuscripts:</span>
                      <div class="flex flex-wrap gap-1.5">
                        @for (title of inspectionResult()?.docTitles; track title) {
                          <span class="px-2 py-0.5 rounded-lg text-xs bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-transparent dark:border-purple-800/60 font-medium">
                            {{ title }}
                          </span>
                        }
                      </div>
                    </div>

                    <div class="pt-3 border-t border-gray-100 dark:border-[#363430] flex flex-col sm:flex-row items-center justify-between gap-3">
                      <div class="flex items-center gap-2">
                        <label class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4]">Restore Mode:</label>
                        <select
                          [value]="restoreMode()"
                          (change)="restoreMode.set($any($event.target).value)"
                          class="px-2.5 py-1 text-xs bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-lg outline-none focus:border-purple-500 font-medium text-gray-800 dark:text-[#f3efe6]"
                        >
                          <option value="merge" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Merge &amp; Update (Safe - Keeps local work)</option>
                          <option value="replace" class="dark:bg-[#22211e] dark:text-[#f3efe6]">Clean Replace (Overwrites entire vault)</option>
                        </select>
                      </div>

                      <button
                        (click)="executeRestoreAction()"
                        [disabled]="isRestoring()"
                        class="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        @if (isRestoring()) {
                          <span class="animate-spin text-white">⚙</span>
                          <span>Restoring Vault...</span>
                        } @else {
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                          <span>Confirm &amp; Restore Manuscripts</span>
                        }
                      </button>
                    </div>
                  }

                  @if (inspectionResult()?.error) {
                    <div class="p-3 bg-red-50 dark:bg-red-950/60 rounded-xl text-xs text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70">
                      {{ inspectionResult()?.error }}
                    </div>
                  }

                </div>
              }

            </div>
          }

          <!-- ================= TAB 5: AUDIT LOGS ================= -->
          @if (activeTab() === 'logs') {
            <div class="space-y-4 animate-in fade-in duration-150">

              <div class="flex items-center justify-between gap-2">
                <div>
                  <h3 class="text-xs font-bold text-gray-900 dark:text-[#faf8f5] uppercase tracking-wider">Remote Backup History</h3>
                  <p class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Complete audit log of snapshots, dispatches, and verification checksums</p>
                </div>
                @if (backupService.backupLogs().length > 0) {
                  <button
                    (click)="backupService.clearLogs()"
                    class="px-2.5 py-1 text-xs text-gray-500 hover:text-red-600 dark:text-[#b5aea2] dark:hover:text-red-300 font-medium cursor-pointer"
                  >
                    Clear History
                  </button>
                }
              </div>

              @if (backupService.backupLogs().length === 0) {
                <div class="p-8 text-center text-xs text-gray-500 dark:text-[#b5aea2]">
                  No backup operations recorded yet. Execute your first backup above!
                </div>
              } @else {
                <div class="space-y-2">
                  @for (log of backupService.backupLogs(); track log.id) {
                    <div class="p-3 bg-white dark:bg-[#22211e] rounded-xl border border-gray-200 dark:border-[#363430] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <span [class]="'w-2 h-2 rounded-full shrink-0 ' + (log.status === 'success' ? 'bg-emerald-500' : 'bg-red-500')"></span>
                        <div class="min-w-0">
                          <div class="font-bold text-gray-900 dark:text-[#faf8f5] truncate flex items-center gap-1.5">
                            <span>{{ log.filename }}</span>
                            <span class="text-[9px] uppercase px-1 py-0.2 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-bold">
                              {{ log.method }}
                            </span>
                          </div>
                          <div class="text-[10px] text-gray-500 dark:text-[#b5aea2]">
                            Target: {{ log.remoteName }} ({{ log.remoteType }}) &bull; {{ log.docCount }} docs, {{ log.chapterCount }} ch &bull; {{ (log.sizeBytes / 1024).toFixed(1) }} KB
                          </div>
                        </div>
                      </div>

                      <div class="text-[11px] text-gray-500 dark:text-[#b5aea2] font-mono shrink-0">
                        {{ log.timestamp | date:'short' }}
                        @if (log.remoteUrl) {
                          <a [href]="log.remoteUrl" target="_blank" rel="noopener noreferrer" class="ml-2 text-purple-600 dark:text-purple-300 hover:underline">View &rarr;</a>
                        }
                      </div>
                    </div>
                  }
                </div>
              }

            </div>
          }

        </div>

      </div>
    </div>

    <!-- Sub-Modal: Explicit Confirmation for Google Drive Overwrite / Delete -->
    @if (driveConfirmPrompt(); as prompt) {
      <div class="fixed inset-0 z-[120] flex items-center justify-center p-4">
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs" (click)="cancelDriveConfirm()"></div>
        <div class="relative w-full max-w-md bg-white dark:bg-[#1f1e1b] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] p-5 space-y-4 text-gray-800 dark:text-[#f3efe6] animate-in fade-in zoom-in-95 duration-150">
          <div class="flex items-start gap-3">
            <div [class]="'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ' + (prompt.action === 'delete' ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300')">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <div class="space-y-1">
              <h3 class="text-sm font-bold text-gray-900 dark:text-[#faf8f5]">
                {{ prompt.action === 'delete' ? 'Delete file from Google Drive?' : 'Overwrite existing file in Google Drive?' }}
              </h3>
              <p class="text-xs text-gray-600 dark:text-[#d6d0c4] leading-relaxed">
                @if (prompt.action === 'delete') {
                  This will remove <strong class="font-mono text-gray-900 dark:text-white">{{ prompt.filename }}</strong> from your Google Drive folder (<span class="font-medium">{{ prompt.folderName || 'Eloqui Backups' }}</span>).
                } @else {
                  A file named <strong class="font-mono text-gray-900 dark:text-white">{{ prompt.filename }}</strong> already exists inside <span class="font-medium">{{ prompt.folderName || 'Eloqui Backups' }}</span> on Google Drive. Confirming will replace its contents.
                }
              </p>
            </div>
          </div>

          <div class="pt-3 border-t border-gray-100 dark:border-[#363430] flex items-center justify-end gap-2">
            <button
              type="button"
              (click)="cancelDriveConfirm()"
              class="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-[#363430] text-xs font-semibold hover:bg-gray-100 dark:hover:bg-[#2e2c28] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              (click)="confirmDriveAction()"
              [class]="'px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ' + (prompt.action === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700')"
            >
              {{ prompt.action === 'delete' ? 'Delete File' : 'Overwrite File' }}
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Sub-Modal: Add / Edit Remote Target -->
    @if (editingRemote()) {
      <div class="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4">
        <div class="fixed inset-0 bg-black/55 backdrop-blur-2xs" (click)="closeEditRemoteModal()"></div>
        <div class="relative w-full max-w-xl bg-white dark:bg-[#1f1e1b] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] p-5 space-y-4 text-gray-800 dark:text-[#f3efe6] max-h-[90vh] overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-150">

          <div class="flex items-center justify-between border-b border-gray-100 dark:border-[#363430] pb-3">
            <h3 class="text-sm font-bold text-gray-900 dark:text-[#faf8f5]">
              {{ editingRemote()?.id ? 'Configure Remote Target' : 'Add Cloud or Custom Remote' }}
            </h3>
            <button (click)="closeEditRemoteModal()" class="p-1 rounded-lg text-gray-400 dark:text-[#b5aea2] hover:text-gray-600 dark:hover:text-[#faf8f5] hover:bg-gray-100 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <div class="space-y-3 text-xs">
            <!-- Remote Name -->
            <div class="space-y-1">
              <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Remote Display Name</label>
              <input
                type="text"
                [value]="editingName()"
                (input)="editingName.set($any($event.target).value)"
                placeholder="e.g. My Google Drive Vault"
                class="w-full px-3 py-2 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195]"
              />
            </div>

            <!-- Remote Type -->
            <div class="space-y-1">
              <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Storage Provider Type</label>
              <select
                [value]="editingType()"
                (change)="editingType.set($any($event.target).value)"
                class="w-full px-3 py-2 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 font-medium text-gray-900 dark:text-[#f3efe6]"
              >
                <option value="google_drive" class="dark:bg-[#22211e]">Google Drive</option>
                <option value="onedrive" class="dark:bg-[#22211e]" disabled>Microsoft OneDrive (Ignored for now)</option>
                <option value="dropbox" class="dark:bg-[#22211e]">Dropbox</option>
                <option value="mega" class="dark:bg-[#22211e]">MEGA Cloud (Encrypted Storage)</option>
                <option value="pcloud" class="dark:bg-[#22211e]">pCloud (US / EU)</option>
                <option value="box" class="dark:bg-[#22211e]">Box Cloud Storage</option>
                <option value="s3" class="dark:bg-[#22211e]">S3-Compatible (AWS S3 / Cloudflare R2 / Backblaze B2 / MinIO / Wasabi)</option>
                <option value="webdav" class="dark:bg-[#22211e]">WebDAV (Nextcloud / ownCloud / Koofr / Yandex / NAS)</option>
                <option value="github" class="dark:bg-[#22211e]">GitHub Repository / Gist</option>
                <option value="custom_http" class="dark:bg-[#22211e]">Custom HTTP / REST Storage API</option>
                <option value="webhook" class="dark:bg-[#22211e]">Custom Webhook / Automation</option>
                <option value="local_dir" class="dark:bg-[#22211e]">Local Directory (Native Folder Sync)</option>
              </select>
            </div>

            <!-- Google Drive -->
            @if (editingType() === 'google_drive') {
              <div class="space-y-3 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Google Drive Folder Name</label>
                  <input
                    type="text"
                    [value]="editingGdFolder()"
                    (input)="editingGdFolder.set($any($event.target).value)"
                    placeholder="Eloqui Backups"
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                  />
                </div>

                <div class="p-3 rounded-xl bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span class="font-bold block text-gray-900 dark:text-[#faf8f5]">
                      {{ authService.hasDriveToken() ? 'Google Drive Session Connected' : 'Connect Google Account' }}
                    </span>
                    <span class="text-[11px] text-gray-500 dark:text-[#b5aea2]">
                      Uses Drive app-created file scope in active memory only.
                    </span>
                  </div>
                  <button
                    type="button"
                    (click)="connectGoogleDriveSession()"
                    [disabled]="authService.isSigningIn()"
                    class="px-4 py-2 rounded-full bg-white hover:bg-[#f8faff] text-[#1f1f1f] border border-[#747775] dark:bg-[#131314] dark:hover:bg-[#1f1f21] dark:text-[#e3e3e3] dark:border-[#8e918f] text-xs font-medium flex items-center gap-2.5 shadow-2xs shrink-0 cursor-pointer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="16" height="16" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                    </svg>
                    <span>{{ authService.hasDriveToken() ? 'Reconnect Google Drive' : 'Sign in with Google' }}</span>
                  </button>
                </div>
              </div>
            }

            <!-- OneDrive & Dropbox -->
            @if (editingType() === 'onedrive' || editingType() === 'dropbox') {
              <div class="space-y-3 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Remote Folder Path</label>
                    <input
                      type="text"
                      [value]="editingCloudFolder()"
                      (input)="editingCloudFolder.set($any($event.target).value)"
                      [placeholder]="editingType() === 'dropbox' ? '/Eloqui Backups' : 'Eloqui Backups'"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">
                      {{ editingType() === 'dropbox' ? 'Dropbox App Key (Optional)' : 'Azure App Client ID (Optional)' }}
                    </label>
                    <input
                      type="text"
                      [value]="editingOAuthClientId()"
                      (input)="editingOAuthClientId.set($any($event.target).value)"
                      placeholder="Uses server env if blank"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Session Access Token (Optional Direct Token)</label>
                  <input
                    type="password"
                    [value]="editingSessionToken()"
                    (input)="editingSessionToken.set($any($event.target).value)"
                    placeholder="Paste token directly or use OAuth popup below (memory-only)"
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>

                <div class="p-3 rounded-xl bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-gray-800 dark:text-[#faf8f5]">OAuth Redirect Callback URLs</span>
                    @if (editingRemote()?.id) {
                      <button
                        type="button"
                        (click)="connectOAuthFromModal()"
                        class="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Connect via Popup
                      </button>
                    }
                  </div>
                  <div class="space-y-1 text-[10px] font-mono text-gray-600 dark:text-[#b5aea2] break-all">
                    <div>Dev: {{ devCallbackUrl }}</div>
                    <div>Prod: {{ prodCallbackUrl }}</div>
                  </div>
                </div>
              </div>
            }

            <!-- MEGA -->
            @if (editingType() === 'mega') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">MEGA Account Email</label>
                    <input
                      type="email"
                      [value]="editingMegaEmail()"
                      (input)="editingMegaEmail.set($any($event.target).value)"
                      placeholder="you@example.com"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Target Folder</label>
                    <input
                      type="text"
                      [value]="editingCloudFolder()"
                      (input)="editingCloudFolder.set($any($event.target).value)"
                      placeholder="Eloqui Backups"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">MEGA Password (Session Memory Only)</label>
                  <input
                    type="password"
                    [value]="editingMegaPassword()"
                    (input)="editingMegaPassword.set($any($event.target).value)"
                    placeholder="Never saved to browser storage"
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                  />
                </div>
              </div>
            }

            <!-- pCloud -->
            @if (editingType() === 'pcloud') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Data Region</label>
                    <select
                      [value]="editingPCloudRegion()"
                      (change)="editingPCloudRegion.set($any($event.target).value)"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    >
                      <option value="us">United States (api.pcloud.com)</option>
                      <option value="eu">Europe (eapi.pcloud.com)</option>
                    </select>
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Folder Path</label>
                    <input
                      type="text"
                      [value]="editingCloudFolder()"
                      (input)="editingCloudFolder.set($any($event.target).value)"
                      placeholder="/Eloqui Backups"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">pCloud Access Token (Session Only)</label>
                  <input
                    type="password"
                    [value]="editingSessionToken()"
                    (input)="editingSessionToken.set($any($event.target).value)"
                    placeholder="Bearer token..."
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
              </div>
            }

            <!-- Box -->
            @if (editingType() === 'box') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Box Folder ID (0 = Root)</label>
                  <input
                    type="text"
                    [value]="editingBoxFolderId()"
                    (input)="editingBoxFolderId.set($any($event.target).value)"
                    placeholder="0"
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Box Developer / Access Token (Session Only)</label>
                  <input
                    type="password"
                    [value]="editingSessionToken()"
                    (input)="editingSessionToken.set($any($event.target).value)"
                    placeholder="Access token..."
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
              </div>
            }

            <!-- GitHub -->
            @if (editingType() === 'github') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">GitHub Personal Access Token (PAT)</label>
                  <input
                    type="password"
                    [value]="editingGhToken()"
                    (input)="editingGhToken.set($any($event.target).value)"
                    placeholder="ghp_xxxxxxxxxxxx"
                    class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Repo Owner / User</label>
                    <input
                      type="text"
                      [value]="editingGhOwner()"
                      (input)="editingGhOwner.set($any($event.target).value)"
                      placeholder="e.g. octocat"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Repository Name</label>
                    <input
                      type="text"
                      [value]="editingGhRepo()"
                      (input)="editingGhRepo.set($any($event.target).value)"
                      placeholder="e.g. writing-backups"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Branch</label>
                    <input
                      type="text"
                      [value]="editingGhBranch()"
                      (input)="editingGhBranch.set($any($event.target).value)"
                      placeholder="main"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Directory Path</label>
                    <input
                      type="text"
                      [value]="editingGhPath()"
                      (input)="editingGhPath.set($any($event.target).value)"
                      placeholder="backups"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
              </div>
            }

            <!-- S3 -->
            @if (editingType() === 's3') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="flex flex-wrap gap-1.5">
                  @for (preset of s3Presets; track preset.id) {
                    <button
                      type="button"
                      (click)="applyS3Preset(preset.id)"
                      class="px-2 py-1 rounded-lg text-[10px] font-bold bg-gray-100 dark:bg-[#272522] hover:bg-purple-100 dark:hover:bg-purple-950/50 text-gray-700 dark:text-[#d6d0c4] cursor-pointer"
                    >
                      {{ preset.label }}
                    </button>
                  }
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">S3 Endpoint (Optional for AWS S3)</label>
                  <input
                    type="text"
                    [value]="editingS3Endpoint()"
                    (input)="editingS3Endpoint.set($any($event.target).value)"
                    placeholder="https://<account_id>.r2.cloudflarestorage.com"
                    class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Bucket Name</label>
                    <input
                      type="text"
                      [value]="editingS3Bucket()"
                      (input)="editingS3Bucket.set($any($event.target).value)"
                      placeholder="my-manuscripts-bucket"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Region</label>
                    <input
                      type="text"
                      [value]="editingS3Region()"
                      (input)="editingS3Region.set($any($event.target).value)"
                      placeholder="us-east-1 or auto"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Access Key ID</label>
                    <input
                      type="text"
                      [value]="editingS3KeyId()"
                      (input)="editingS3KeyId.set($any($event.target).value)"
                      placeholder="AKIA..."
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Secret Access Key</label>
                    <input
                      type="password"
                      [value]="editingS3Secret()"
                      (input)="editingS3Secret.set($any($event.target).value)"
                      placeholder="••••••••••••"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                    />
                  </div>
                </div>
              </div>
            }

            <!-- WebDAV -->
            @if (editingType() === 'webdav') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="flex flex-wrap gap-1.5">
                  @for (preset of webdavPresets; track preset.id) {
                    <button
                      type="button"
                      (click)="applyWebDavPreset(preset.id)"
                      class="px-2 py-1 rounded-lg text-[10px] font-bold bg-gray-100 dark:bg-[#272522] hover:bg-purple-100 dark:hover:bg-purple-950/50 text-gray-700 dark:text-[#d6d0c4] cursor-pointer"
                    >
                      {{ preset.label }}
                    </button>
                  }
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">WebDAV Server URL</label>
                  <input
                    type="text"
                    [value]="editingDavUrl()"
                    (input)="editingDavUrl.set($any($event.target).value)"
                    placeholder="https://cloud.example.com/remote.php/dav/files/user/"
                    class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Username</label>
                    <input
                      type="text"
                      [value]="editingDavUser()"
                      (input)="editingDavUser.set($any($event.target).value)"
                      placeholder="user"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Password / App Token</label>
                    <input
                      type="password"
                      [value]="editingDavPass()"
                      (input)="editingDavPass.set($any($event.target).value)"
                      placeholder="••••••••••••"
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    />
                  </div>
                </div>
              </div>
            }

            <!-- Custom HTTP / REST -->
            @if (editingType() === 'custom_http') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div class="grid grid-cols-3 gap-2">
                  <div class="col-span-2">
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">REST Endpoint URL (supports &#123;filename&#125;)</label>
                    <input
                      type="text"
                      [value]="editingHttpUrl()"
                      (input)="editingHttpUrl.set($any($event.target).value)"
                      placeholder="https://storage.example.com/vault/{filename}"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                    />
                  </div>
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">HTTP Method</label>
                    <select
                      [value]="editingHttpMethod()"
                      (change)="editingHttpMethod.set($any($event.target).value)"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    >
                      <option value="PUT">PUT</option>
                      <option value="POST">POST</option>
                    </select>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Authentication Mode</label>
                    <select
                      [value]="editingHttpAuthType()"
                      (change)="editingHttpAuthType.set($any($event.target).value)"
                      class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                    >
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">HTTP Basic Auth</option>
                      <option value="header">Custom Header (e.g. X-API-Key)</option>
                      <option value="none">None</option>
                    </select>
                  </div>

                  @if (editingHttpAuthType() === 'header') {
                    <div>
                      <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Header Name</label>
                      <input
                        type="text"
                        [value]="editingHttpHeaderName()"
                        (input)="editingHttpHeaderName.set($any($event.target).value)"
                        placeholder="X-API-Key"
                        class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                      />
                    </div>
                  }
                </div>

                @if (editingHttpAuthType() === 'bearer' || editingHttpAuthType() === 'header') {
                  <div>
                    <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Token / API Key</label>
                    <input
                      type="password"
                      [value]="editingHttpToken()"
                      (input)="editingHttpToken.set($any($event.target).value)"
                      placeholder="Secret token..."
                      class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                    />
                  </div>
                } @else if (editingHttpAuthType() === 'basic') {
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Username</label>
                      <input
                        type="text"
                        [value]="editingHttpUsername()"
                        (input)="editingHttpUsername.set($any($event.target).value)"
                        class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                      />
                    </div>
                    <div>
                      <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Password</label>
                      <input
                        type="password"
                        [value]="editingHttpPassword()"
                        (input)="editingHttpPassword.set($any($event.target).value)"
                        class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6]"
                      />
                    </div>
                  </div>
                }

                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Extra Headers JSON (Optional)</label>
                  <input
                    type="text"
                    [value]="editingHttpExtraHeaders()"
                    (input)="editingHttpExtraHeaders.set($any($event.target).value)"
                    placeholder='{"X-Vault-Region": "eu-west"}'
                    class="w-full px-3 py-1.5 mt-1 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
              </div>
            }

            <!-- Webhook -->
            @if (editingType() === 'webhook') {
              <div class="space-y-2 pt-2 border-t border-gray-100 dark:border-[#363430]">
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">Webhook Endpoint URL</label>
                  <input
                    type="text"
                    [value]="editingWhUrl()"
                    (input)="editingWhUrl.set($any($event.target).value)"
                    placeholder="https://webhook.site/xxx"
                    class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
                <div>
                  <label class="font-bold text-gray-700 dark:text-[#d6d0c4]">HMAC Secret (Optional)</label>
                  <input
                    type="password"
                    [value]="editingWhSecret()"
                    (input)="editingWhSecret.set($any($event.target).value)"
                    placeholder="Secret for X-Eloqui-Signature header"
                    class="w-full px-3 py-1.5 bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-xl outline-none focus:border-purple-500 text-gray-900 dark:text-[#f3efe6] font-mono"
                  />
                </div>
              </div>
            }

            <!-- Local Directory -->
            @if (editingType() === 'local_dir') {
              <div class="p-3 bg-purple-50/60 dark:bg-purple-950/35 rounded-xl border border-purple-200 dark:border-purple-800/60 space-y-2">
                <p class="text-xs text-purple-900 dark:text-purple-200 leading-relaxed">
                  Local Folder Sync uses the native File System Access API to write snapshots directly into a chosen folder on your drive.
                </p>
                @if (supportsDirectoryPicker) {
                  <button
                    (click)="pickLocalFolder()"
                    class="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-xs cursor-pointer"
                  >
                    Select Folder On Disk...
                  </button>
                } @else {
                  <div class="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-900 dark:text-amber-200">
                    Direct folder handles are not supported in Firefox or mobile browsers. Please use <span class="font-semibold">Browser Direct Download</span>, <span class="font-semibold">Google Drive</span>, <span class="font-semibold">Dropbox</span>, <span class="font-semibold">MEGA</span>, or <span class="font-semibold">WebDAV</span> instead.
                  </div>
                }
              </div>
            }

            @if (editFormError()) {
              <div class="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70 text-xs">
                {{ editFormError() }}
              </div>
            }

          </div>

          <div class="pt-3 border-t border-gray-100 dark:border-[#363430] flex items-center justify-end gap-2">
            <button
              (click)="closeEditRemoteModal()"
              class="px-3 py-1.5 rounded-xl border border-gray-200 dark:border-[#363430] text-xs font-semibold text-gray-700 dark:text-[#d6d0c4] hover:bg-gray-100 dark:hover:bg-[#2e2c28] cursor-pointer"
            >
              Cancel
            </button>
            <button
              (click)="saveEditingRemote()"
              class="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              Save Remote
            </button>
          </div>

        </div>
      </div>
    }
  `
})
export class BackupModalComponent implements OnInit {
  backupService = inject(BackupService);
  blockService = inject(BlockService);
  authService = inject(AuthService);

  @Output() close = new EventEmitter<void>();

  readonly devCallbackUrl = 'https://ais-dev-jszcsw2x4wyozelsz73fjg-383998559762.europe-west2.run.app/auth/callback';
  readonly prodCallbackUrl = 'https://ais-pre-jszcsw2x4wyozelsz73fjg-383998559762.europe-west2.run.app/auth/callback';
  readonly supportsDirectoryPicker = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  activeTab = signal<'backup' | 'remotes' | 'schedule' | 'restore' | 'logs'>('backup');

  // Tab 1 state
  selectedMethod = signal<BackupMethod>('encrypted_vault');
  selectedRemoteId = signal<string>('remote-browser-download');
  customPassword = signal<string>('');
  customRemoteFilename = signal<string>('');
  statusMessage = signal<string | null>(null);
  statusIsError = signal<boolean>(false);

  // Explicit confirmation prompt for Google Drive overwrite/delete
  driveConfirmPrompt = signal<DriveConfirmPrompt | null>(null);

  // Tab 2 Remotes state
  remotesNotice = signal<string | null>(null);
  remotesNoticeIsError = signal<boolean>(false);
  oauthConnectingId = signal<string | null>(null);

  editingRemote = signal<RemoteConfig | null>(null);
  editingName = signal<string>('');
  editingType = signal<RemoteType>('google_drive');
  editFormError = signal<string | null>(null);

  // Cloud Drives shared & OAuth fields (access tokens kept strictly in memory via BackupService.sessionCredentials)
  editingGdFolder = signal<string>('Eloqui Backups');
  editingCloudFolder = signal<string>('Eloqui Backups');
  editingOAuthClientId = signal<string>('');
  editingSessionToken = signal<string>('');
  editingMegaEmail = signal<string>('');
  editingMegaPassword = signal<string>('');
  editingPCloudRegion = signal<'us' | 'eu'>('us');
  editingBoxFolderId = signal<string>('0');

  // Custom HTTP fields
  editingHttpUrl = signal<string>('');
  editingHttpMethod = signal<'PUT' | 'POST'>('PUT');
  editingHttpAuthType = signal<'none' | 'bearer' | 'basic' | 'header'>('bearer');
  editingHttpHeaderName = signal<string>('X-API-Key');
  editingHttpToken = signal<string>('');
  editingHttpUsername = signal<string>('');
  editingHttpPassword = signal<string>('');
  editingHttpExtraHeaders = signal<string>('');

  // GitHub fields
  editingGhToken = signal<string>('');
  editingGhOwner = signal<string>('');
  editingGhRepo = signal<string>('eloqui-backups');
  editingGhBranch = signal<string>('main');
  editingGhPath = signal<string>('backups');

  // S3 fields
  editingS3Endpoint = signal<string>('');
  editingS3Region = signal<string>('us-east-1');
  editingS3Bucket = signal<string>('');
  editingS3KeyId = signal<string>('');
  editingS3Secret = signal<string>('');

  // WebDAV fields
  editingDavUrl = signal<string>('');
  editingDavUser = signal<string>('');
  editingDavPass = signal<string>('');

  // Webhook fields
  editingWhUrl = signal<string>('');
  editingWhSecret = signal<string>('');

  isTestingRemote = signal<string | null>(null);
  remoteTestResults = signal<Record<string, { ok: boolean; message: string }>>({});

  // Tab 3 Schedule state
  autoScheduleEnabled = signal<boolean>(false);
  autoInterval = signal<number>(30);
  autoMethod = signal<BackupMethod>('encrypted_vault');
  autoRemoteId = signal<string>('remote-browser-download');
  autoRetention = signal<number>(50);
  scheduleNotice = signal<string | null>(null);

  // Tab 4 Restore & Cloud Browser state
  browseRemoteId = signal<string>('');
  remoteFiles = signal<RemoteBackupFile[]>([]);
  isLoadingRemoteFiles = signal<boolean>(false);
  downloadingFileId = signal<string | null>(null);
  cloudFilesError = signal<string | null>(null);

  selectedRestoreFile = signal<File | null>(null);
  selectedCloudRestoreFile = signal<RemoteBackupFile | null>(null);
  inspectionResult = signal<BackupInspectionResult | null>(null);
  restorePassword = signal<string>('');
  restoreMode = signal<'merge' | 'replace'>('merge');
  isRestoring = signal<boolean>(false);
  restoreNotice = signal<string | null>(null);
  restoreNoticeIsError = signal<boolean>(false);

  readonly browsableRemotes = computed(() =>
    this.backupService.remotes().filter(r =>
      r.type === 'google_drive' || r.type === 'dropbox' || r.type === 'mega'
    )
  );

  readonly selectedBrowseRemote = computed(() =>
    this.backupService.remotes().find(r => r.id === this.browseRemoteId()) || null
  );

  readonly quickTemplates: QuickTemplate[] = [
    { type: 'google_drive', label: 'Google Drive', subtitle: 'Official Google OAuth + Drive folder sync', badge: 'Drive v3' },
    { type: 'dropbox', label: 'Dropbox', subtitle: 'OAuth 2.0 PKCE or session folder sync', badge: 'Dropbox' },
    { type: 'mega', label: 'MEGA Cloud', subtitle: 'End-to-end encrypted MEGA storage', badge: 'E2EE' },
    { type: 'pcloud', label: 'pCloud', subtitle: 'US & EU encrypted cloud vault API', badge: 'US / EU' },
    { type: 'box', label: 'Box Cloud', subtitle: 'Box folder sync via REST upload', badge: 'Box' },
    { type: 's3', label: 'Cloudflare R2', subtitle: 'Zero-egress S3-compatible object bucket', badge: 'S3 Preset', presetKey: 'r2' },
    { type: 's3', label: 'Backblaze B2 / AWS', subtitle: 'S3 v4 signed vault storage', badge: 'S3 Preset', presetKey: 'b2' },
    { type: 'webdav', label: 'Nextcloud / Koofr / NAS', subtitle: 'Self-hosted or hosted WebDAV', badge: 'WebDAV', presetKey: 'nextcloud' },
    { type: 'github', label: 'GitHub Repo', subtitle: 'Versioned commits in private repo', badge: 'Git' },
    { type: 'custom_http', label: 'Custom HTTP / REST', subtitle: 'Any PUT/POST endpoint with custom auth', badge: 'REST API' },
    { type: 'local_dir', label: 'Local Disk Folder', subtitle: 'Native File System folder sync', badge: 'Local' }
  ];

  readonly s3Presets = [
    { id: 'aws', label: 'AWS S3' },
    { id: 'r2', label: 'Cloudflare R2' },
    { id: 'b2', label: 'Backblaze B2' },
    { id: 'do', label: 'DO Spaces' },
    { id: 'wasabi', label: 'Wasabi' },
    { id: 'gcs', label: 'GCS Interop' },
    { id: 'minio', label: 'MinIO' }
  ];

  readonly webdavPresets = [
    { id: 'nextcloud', label: 'Nextcloud' },
    { id: 'owncloud', label: 'ownCloud' },
    { id: 'koofr', label: 'Koofr' },
    { id: 'yandex', label: 'Yandex Disk' },
    { id: 'synology', label: 'Synology NAS' }
  ];

  ngOnInit() {
    const def = this.backupService.remotes().find(r => r.isDefault);
    if (def) this.selectedRemoteId.set(def.id);

    const browsable = this.browsableRemotes();
    if (browsable.length > 0) {
      this.browseRemoteId.set(browsable[0].id);
    }

    const autoCfg = this.backupService.autoSettings();
    this.autoScheduleEnabled.set(autoCfg.enabled);
    this.autoInterval.set(autoCfg.intervalMinutes);
    this.autoMethod.set(autoCfg.preferredMethod);
    this.autoRemoteId.set(autoCfg.targetRemoteId);
    this.autoRetention.set(autoCfg.retentionMaxLogs);
  }

  getSelectedRemote(): RemoteConfig | undefined {
    return this.backupService.remotes().find(r => r.id === this.selectedRemoteId());
  }

  async connectGoogleDriveSession() {
    this.statusMessage.set(null);
    this.remotesNotice.set(null);
    const token = await this.authService.connectGoogleDrive();
    if (token) {
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set('Google Drive connected for this active browser session.');
    } else if (this.authService.authError()) {
      this.remotesNoticeIsError.set(true);
      this.remotesNotice.set(this.authService.authError()!);
    }
  }

  async connectOAuthForRemote(remote: RemoteConfig) {
    if (remote.type !== 'dropbox' && remote.type !== 'onedrive') return;
    this.oauthConnectingId.set(remote.id);
    this.remotesNotice.set(null);
    try {
      const clientId = remote.type === 'dropbox' ? remote.dropbox?.clientId : remote.onedrive?.clientId;
      await this.backupService.connectOAuthRemote(remote.id, remote.type, clientId);
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set(`${remote.name} connected for this active browser session.`);
    } catch (e: any) {
      this.remotesNoticeIsError.set(true);
      this.remotesNotice.set(e?.message || 'OAuth connection failed.');
    } finally {
      this.oauthConnectingId.set(null);
    }
  }

  async connectOAuthFromModal() {
    const cur = this.editingRemote();
    const type = this.editingType();
    if (!cur?.id || (type !== 'dropbox' && type !== 'onedrive')) return;
    this.editFormError.set(null);
    try {
      const token = await this.backupService.connectOAuthRemote(cur.id, type, this.editingOAuthClientId());
      this.editingSessionToken.set(token);
      this.remotesNoticeIsError.set(false);
      this.remotesNotice.set(`Connected ${this.editingName()} via OAuth.`);
    } catch (e: any) {
      this.editFormError.set(e?.message || 'OAuth connection failed.');
    }
  }

  async runBackupNow() {
    this.statusMessage.set(null);
    const remote = this.getSelectedRemote();
    if (!remote) return;

    const customName = this.customRemoteFilename().trim();

    // Check if Google Drive upload would overwrite an existing file and require explicit confirmation
    if (remote.type === 'google_drive' && customName) {
      try {
        const existingFiles = await this.backupService.listRemoteFiles(remote.id);
        const match = existingFiles.find(f => f.name.toLowerCase() === customName.toLowerCase());
        if (match) {
          this.driveConfirmPrompt.set({
            action: 'overwrite',
            remoteId: remote.id,
            remoteName: remote.name,
            filename: customName,
            folderName: remote.googleDrive?.folderName || 'Eloqui Backups',
            fileId: match.id
          });
          return;
        }
      } catch {
        // Proceed cleanly to backup attempt which surfaces exact connection errors if unauthenticated
      }
    }

    await this.performExecuteBackup(remote.id, customName || undefined, false);
  }

  private async performExecuteBackup(remoteId: string, customFilename?: string, overwriteExisting = false) {
    try {
      const res = await this.backupService.executeBackup(
        this.selectedMethod(),
        remoteId,
        this.customPassword(),
        { customFilename, overwriteExisting }
      );
      this.statusIsError.set(false);
      this.statusMessage.set(`Successfully created and dispatched backup "${res.filename}" to ${res.remoteName}!`);
      setTimeout(() => this.statusMessage.set(null), 6000);
    } catch (e: any) {
      this.statusIsError.set(true);
      this.statusMessage.set(`Backup failed: ${e.message || 'Unknown error'}`);
    }
  }

  promptGoogleDriveDelete(file: RemoteBackupFile) {
    const remote = this.selectedBrowseRemote();
    if (!remote || remote.type !== 'google_drive') return;
    this.driveConfirmPrompt.set({
      action: 'delete',
      remoteId: remote.id,
      remoteName: remote.name,
      filename: file.name,
      folderName: remote.googleDrive?.folderName || 'Eloqui Backups',
      fileId: file.id
    });
  }

  cancelDriveConfirm() {
    this.driveConfirmPrompt.set(null);
  }

  async confirmDriveAction() {
    const prompt = this.driveConfirmPrompt();
    if (!prompt) return;
    this.driveConfirmPrompt.set(null);

    if (prompt.action === 'overwrite') {
      await this.performExecuteBackup(prompt.remoteId, prompt.filename, true);
    } else if (prompt.action === 'delete' && prompt.fileId) {
      this.cloudFilesError.set(null);
      try {
        await this.backupService.deleteGoogleDriveFile(prompt.remoteId, prompt.fileId);
        this.remoteFiles.update(list => list.filter(f => f.id !== prompt.fileId));
        this.restoreNoticeIsError.set(false);
        this.restoreNotice.set(`Deleted "${prompt.filename}" from Google Drive.`);
      } catch (e: any) {
        this.cloudFilesError.set(e?.message || 'Failed to delete file from Google Drive.');
      }
    }
  }

  async testRemoteConnection(remote: RemoteConfig) {
    this.isTestingRemote.set(remote.id);
    try {
      const res = await this.backupService.testConnection(remote);
      this.remoteTestResults.update(all => ({
        ...all,
        [remote.id]: { ok: res.ok, message: res.message }
      }));
    } finally {
      this.isTestingRemote.set(null);
    }
  }

  private resetEditorFields() {
    this.editFormError.set(null);
    this.editingGdFolder.set('Eloqui Backups');
    this.editingCloudFolder.set('Eloqui Backups');
    this.editingOAuthClientId.set('');
    this.editingSessionToken.set('');
    this.editingMegaEmail.set('');
    this.editingMegaPassword.set('');
    this.editingPCloudRegion.set('us');
    this.editingBoxFolderId.set('0');
    this.editingHttpUrl.set('');
    this.editingHttpMethod.set('PUT');
    this.editingHttpAuthType.set('bearer');
    this.editingHttpHeaderName.set('X-API-Key');
    this.editingHttpToken.set('');
    this.editingHttpUsername.set('');
    this.editingHttpPassword.set('');
    this.editingHttpExtraHeaders.set('');
    this.editingGhToken.set('');
    this.editingGhOwner.set('');
    this.editingGhRepo.set('eloqui-backups');
    this.editingGhBranch.set('main');
    this.editingGhPath.set('backups');
    this.editingS3Endpoint.set('');
    this.editingS3Region.set('us-east-1');
    this.editingS3Bucket.set('');
    this.editingS3KeyId.set('');
    this.editingS3Secret.set('');
    this.editingDavUrl.set('');
    this.editingDavUser.set('');
    this.editingDavPass.set('');
    this.editingWhUrl.set('');
    this.editingWhSecret.set('');
  }

  openAddRemoteModal() {
    this.resetEditorFields();
    this.editingRemote.set({
      id: '',
      name: 'Google Drive Vault',
      type: 'google_drive',
      isDefault: false,
      createdAt: Date.now()
    });
    this.editingName.set('Google Drive Vault');
    this.editingType.set('google_drive');
  }

  openAddRemoteWithTemplate(tpl: QuickTemplate) {
    this.resetEditorFields();
    this.editingRemote.set({
      id: '',
      name: tpl.label,
      type: tpl.type,
      isDefault: false,
      createdAt: Date.now()
    });
    this.editingName.set(tpl.label);
    this.editingType.set(tpl.type);

    if (tpl.type === 'dropbox' || tpl.type === 'pcloud') {
      this.editingCloudFolder.set('/Eloqui Backups');
    }
    if (tpl.type === 's3' && tpl.presetKey) {
      this.applyS3Preset(tpl.presetKey);
    }
    if (tpl.type === 'webdav' && tpl.presetKey) {
      this.applyWebDavPreset(tpl.presetKey);
    }
  }

  applyS3Preset(presetId: string) {
    if (presetId === 'aws') {
      this.editingS3Endpoint.set('');
      this.editingS3Region.set('us-east-1');
    } else if (presetId === 'r2') {
      this.editingS3Endpoint.set('https://<account_id>.r2.cloudflarestorage.com');
      this.editingS3Region.set('auto');
    } else if (presetId === 'b2') {
      this.editingS3Endpoint.set('https://s3.us-west-004.backblazeb2.com');
      this.editingS3Region.set('us-west-004');
    } else if (presetId === 'do') {
      this.editingS3Endpoint.set('https://nyc3.digitaloceanspaces.com');
      this.editingS3Region.set('nyc3');
    } else if (presetId === 'wasabi') {
      this.editingS3Endpoint.set('https://s3.wasabisys.com');
      this.editingS3Region.set('us-east-1');
    } else if (presetId === 'gcs') {
      this.editingS3Endpoint.set('https://storage.googleapis.com');
      this.editingS3Region.set('auto');
    } else if (presetId === 'minio') {
      this.editingS3Endpoint.set('https://minio.example.com');
      this.editingS3Region.set('us-east-1');
    }
  }

  applyWebDavPreset(presetId: string) {
    if (presetId === 'nextcloud') {
      this.editingDavUrl.set('https://cloud.example.com/remote.php/dav/files/USERNAME');
    } else if (presetId === 'owncloud') {
      this.editingDavUrl.set('https://owncloud.example.com/remote.php/webdav');
    } else if (presetId === 'koofr') {
      this.editingDavUrl.set('https://app.koofr.net/dav/Koofr');
    } else if (presetId === 'yandex') {
      this.editingDavUrl.set('https://webdav.yandex.com');
    } else if (presetId === 'synology') {
      this.editingDavUrl.set('https://nas.example.com:5006');
    }
  }

  openEditRemoteModal(remote: RemoteConfig) {
    this.resetEditorFields();
    this.editingRemote.set(remote);
    this.editingName.set(remote.name);
    this.editingType.set(remote.type);

    if (remote.googleDrive) {
      this.editingGdFolder.set(remote.googleDrive.folderName || 'Eloqui Backups');
    }
    if (remote.onedrive) {
      this.editingCloudFolder.set(remote.onedrive.folderPath || 'Eloqui Backups');
      this.editingOAuthClientId.set(remote.onedrive.clientId || '');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.dropbox) {
      this.editingCloudFolder.set(remote.dropbox.folderPath || '/Eloqui Backups');
      this.editingOAuthClientId.set(remote.dropbox.clientId || '');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.mega) {
      this.editingMegaEmail.set(remote.mega.email || '');
      this.editingCloudFolder.set(remote.mega.folderName || 'Eloqui Backups');
      this.editingMegaPassword.set(this.backupService.getEffectiveMegaPassword(remote) || '');
    }
    if (remote.pcloud) {
      this.editingPCloudRegion.set(remote.pcloud.region || 'us');
      this.editingCloudFolder.set(remote.pcloud.folderPath || '/Eloqui Backups');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.box) {
      this.editingBoxFolderId.set(remote.box.folderId || '0');
      this.editingSessionToken.set(this.backupService.getEffectiveToken(remote) || '');
    }
    if (remote.customHttp) {
      this.editingHttpUrl.set(remote.customHttp.endpointUrl || '');
      this.editingHttpMethod.set(remote.customHttp.method || 'PUT');
      this.editingHttpAuthType.set(remote.customHttp.authType || 'bearer');
      this.editingHttpHeaderName.set(remote.customHttp.customHeaderName || 'X-API-Key');
      this.editingHttpToken.set(remote.customHttp.authToken || '');
      this.editingHttpUsername.set(remote.customHttp.username || '');
      this.editingHttpPassword.set(remote.customHttp.password || '');
      if (remote.customHttp.customHeaders && Object.keys(remote.customHttp.customHeaders).length > 0) {
        this.editingHttpExtraHeaders.set(JSON.stringify(remote.customHttp.customHeaders));
      }
    }
    if (remote.github) {
      this.editingGhToken.set(remote.github.token || '');
      this.editingGhOwner.set(remote.github.owner || '');
      this.editingGhRepo.set(remote.github.repo || '');
      this.editingGhBranch.set(remote.github.branch || 'main');
      this.editingGhPath.set(remote.github.path || 'backups');
    }
    if (remote.s3) {
      this.editingS3Endpoint.set(remote.s3.endpoint || '');
      this.editingS3Region.set(remote.s3.region || 'us-east-1');
      this.editingS3Bucket.set(remote.s3.bucket || '');
      this.editingS3KeyId.set(remote.s3.accessKeyId || '');
      this.editingS3Secret.set(remote.s3.secretAccessKey || '');
    }
    if (remote.webdav) {
      this.editingDavUrl.set(remote.webdav.serverUrl || '');
      this.editingDavUser.set(remote.webdav.username || '');
      this.editingDavPass.set(remote.webdav.password || '');
    }
    if (remote.webhook) {
      this.editingWhUrl.set(remote.webhook.endpointUrl || '');
      this.editingWhSecret.set(remote.webhook.secret || '');
    }
  }

  closeEditRemoteModal() {
    this.editingRemote.set(null);
    this.editFormError.set(null);
  }

  async pickLocalFolder() {
    try {
      const id = await this.backupService.selectLocalDirectory();
      if (id) {
        this.closeEditRemoteModal();
      }
    } catch (e: any) {
      this.editFormError.set(e?.message || 'Unable to select local directory.');
    }
  }

  saveEditingRemote() {
    const cur = this.editingRemote();
    if (!cur) return;
    this.editFormError.set(null);

    const id = cur.id || `remote-${Date.now()}`;
    const name = this.editingName().trim() || 'Custom Remote';
    const type = this.editingType();

    const newRemote: RemoteConfig = {
      id,
      name,
      type,
      isDefault: cur.isDefault || false,
      createdAt: cur.createdAt || Date.now()
    };

    if (type === 'google_drive') {
      newRemote.googleDrive = {
        folderName: this.editingGdFolder().trim() || 'Eloqui Backups'
      };
    } else if (type === 'onedrive') {
      newRemote.onedrive = {
        folderPath: this.editingCloudFolder().trim() || 'Eloqui Backups',
        ...(this.editingOAuthClientId().trim() ? { clientId: this.editingOAuthClientId().trim() } : {})
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'dropbox') {
      newRemote.dropbox = {
        folderPath: this.editingCloudFolder().trim() || '/Eloqui Backups',
        ...(this.editingOAuthClientId().trim() ? { clientId: this.editingOAuthClientId().trim() } : {})
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'mega') {
      newRemote.mega = {
        email: this.editingMegaEmail().trim(),
        folderName: this.editingCloudFolder().trim() || 'Eloqui Backups'
      };
      if (this.editingMegaPassword().trim()) {
        this.backupService.setSessionCredential(id, { password: this.editingMegaPassword() });
      }
    } else if (type === 'pcloud') {
      newRemote.pcloud = {
        region: this.editingPCloudRegion(),
        folderPath: this.editingCloudFolder().trim() || '/Eloqui Backups'
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'box') {
      newRemote.box = {
        folderId: this.editingBoxFolderId().trim() || '0'
      };
      if (this.editingSessionToken().trim()) {
        this.backupService.setSessionCredential(id, { accessToken: this.editingSessionToken().trim() });
      }
    } else if (type === 'custom_http') {
      let extraHeaders: Record<string, string> | undefined;
      const rawExtra = this.editingHttpExtraHeaders().trim();
      if (rawExtra) {
        try {
          const parsed = JSON.parse(rawExtra);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            extraHeaders = parsed;
          } else {
            this.editFormError.set('Extra headers must be a JSON object, e.g. {"X-Region": "eu"}');
            return;
          }
        } catch {
          this.editFormError.set('Extra headers must be valid JSON.');
          return;
        }
      }
      newRemote.customHttp = {
        endpointUrl: this.editingHttpUrl().trim(),
        method: this.editingHttpMethod(),
        authType: this.editingHttpAuthType(),
        authToken: this.editingHttpToken().trim(),
        username: this.editingHttpUsername().trim(),
        password: this.editingHttpPassword(),
        customHeaderName: this.editingHttpHeaderName().trim(),
        customHeaders: extraHeaders
      };
    } else if (type === 'github') {
      newRemote.github = {
        token: this.editingGhToken().trim(),
        owner: this.editingGhOwner().trim(),
        repo: this.editingGhRepo().trim(),
        branch: this.editingGhBranch().trim() || 'main',
        path: this.editingGhPath().trim() || 'backups',
        isGist: false
      };
    } else if (type === 's3') {
      newRemote.s3 = {
        endpoint: this.editingS3Endpoint().trim(),
        region: this.editingS3Region().trim() || 'us-east-1',
        bucket: this.editingS3Bucket().trim(),
        accessKeyId: this.editingS3KeyId().trim(),
        secretAccessKey: this.editingS3Secret().trim(),
        prefix: 'backups'
      };
    } else if (type === 'webdav') {
      newRemote.webdav = {
        serverUrl: this.editingDavUrl().trim(),
        username: this.editingDavUser().trim(),
        password: this.editingDavPass().trim(),
        path: 'Backups'
      };
    } else if (type === 'webhook') {
      newRemote.webhook = {
        endpointUrl: this.editingWhUrl().trim(),
        method: 'POST',
        secret: this.editingWhSecret().trim()
      };
    }

    this.backupService.addOrUpdateRemote(newRemote);
    if (!this.browseRemoteId() && (type === 'google_drive' || type === 'onedrive' || type === 'dropbox' || type === 'mega')) {
      this.browseRemoteId.set(id);
    }
    this.closeEditRemoteModal();
  }

  saveAutoBackupSchedule() {
    this.backupService.saveAutoSettings({
      enabled: this.autoScheduleEnabled(),
      intervalMinutes: this.autoInterval(),
      preferredMethod: this.autoMethod(),
      targetRemoteId: this.autoRemoteId(),
      retentionMaxLogs: this.autoRetention(),
      includeChatHistory: true,
      includeAnalytics: true
    });
    this.scheduleNotice.set('Auto backup schedule updated.');
    setTimeout(() => this.scheduleNotice.set(null), 4000);
  }

  async loadCloudFiles() {
    const id = this.browseRemoteId();
    if (!id) return;
    this.isLoadingRemoteFiles.set(true);
    this.cloudFilesError.set(null);
    try {
      const files = await this.backupService.listRemoteFiles(id);
      this.remoteFiles.set(files);
      if (files.length === 0) {
        this.cloudFilesError.set('No backup files found in this folder yet.');
      }
    } catch (e: any) {
      this.cloudFilesError.set(e?.message || 'Unable to list remote backups.');
    } finally {
      this.isLoadingRemoteFiles.set(false);
    }
  }

  async downloadAndInspectRemoteFile(file: RemoteBackupFile) {
    const id = this.browseRemoteId();
    if (!id) return;
    this.downloadingFileId.set(file.id);
    this.cloudFilesError.set(null);
    this.restoreNotice.set(null);
    this.selectedRestoreFile.set(null);
    this.selectedCloudRestoreFile.set(file);
    try {
      const result = await this.backupService.inspectRemoteBackupFile(id, file, this.restorePassword());
      this.inspectionResult.set(result);
    } catch (e: any) {
      this.cloudFilesError.set(e?.message || 'Failed to download backup file.');
    } finally {
      this.downloadingFileId.set(null);
    }
  }

  async handleFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.selectedCloudRestoreFile.set(null);
      this.selectedRestoreFile.set(file);
      this.restoreNotice.set(null);
      const res = await this.backupService.inspectBackupFile(file);
      this.inspectionResult.set(res);
    }
  }

  async retryInspectionWithPassword() {
    const file = this.selectedRestoreFile();
    if (file) {
      const res = await this.backupService.inspectBackupFile(file, this.restorePassword());
      this.inspectionResult.set(res);
      return;
    }
    const cloudFile = this.selectedCloudRestoreFile();
    const id = this.browseRemoteId();
    if (cloudFile && id) {
      this.cloudFilesError.set(null);
      try {
        const res = await this.backupService.inspectRemoteBackupFile(id, cloudFile, this.restorePassword());
        this.inspectionResult.set(res);
      } catch (e: any) {
        this.cloudFilesError.set(e?.message || 'Unable to decrypt cloud backup file.');
      }
    }
  }

  async executeRestoreAction() {
    const res = this.inspectionResult();
    if (!res || !res.valid) return;

    this.isRestoring.set(true);
    this.restoreNotice.set(null);
    try {
      const restoredCount = await this.backupService.restoreVault(res, this.restoreMode());
      this.restoreNoticeIsError.set(false);
      this.restoreNotice.set(`Successfully restored ${restoredCount} document${restoredCount === 1 ? '' : 's'} into your vault.`);
    } catch (e: any) {
      this.restoreNoticeIsError.set(true);
      this.restoreNotice.set(`Restore failed: ${e.message}`);
    } finally {
      this.isRestoring.set(false);
    }
  }
}
