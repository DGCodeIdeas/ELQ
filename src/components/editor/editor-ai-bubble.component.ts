import { Component, ChangeDetectionStrategy, inject, signal, input, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AiService, Suggestion } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';

export type AssistTab = 'grammar' | 'style' | 'prompt';
export type StylePreset = 'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue';

@Component({
  selector: 'app-editor-ai-bubble',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div 
      class="fixed z-50 animate-fade-in-up bg-[#ffffff] dark:bg-[#272522] text-gray-900 dark:text-[#f3efe6] rounded-2xl shadow-2xl border border-gray-200/90 dark:border-[#363430] w-[340px] sm:w-[420px] max-w-[95vw] overflow-hidden backdrop-blur-xl"
      [style.top.px]="top()"
      [style.left.px]="adjustedLeft()">
      
      <!-- Top Drag / Header Bar -->
      <div class="px-3.5 py-2.5 bg-gradient-to-r from-purple-500/10 via-amber-500/5 to-transparent border-b border-gray-100 dark:border-[#363430] flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="flex h-6 w-6 rounded-lg bg-purple-600 text-white items-center justify-center text-xs shadow-xs font-semibold">✨</span>
          <span class="text-xs font-semibold tracking-wide uppercase text-purple-700 dark:text-purple-300">AI Content Assist</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span *ngIf="selectedWordCount() > 0" class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-gray-100 dark:bg-[#2e2c28] text-gray-500 dark:text-[#d6d0c4]">
            {{ selectedWordCount() }} words
          </span>
          <button 
            (click)="close.emit()" 
            class="h-6 w-6 rounded-lg flex items-center justify-center text-gray-500 dark:text-[#b5aea2] hover:text-gray-800 dark:hover:text-[#faf8f5] hover:bg-gray-100 dark:hover:bg-[#363430] transition-colors cursor-pointer"
            title="Close">
            ✕
          </button>
        </div>
      </div>

      <!-- Tab Switcher -->
      <div class="grid grid-cols-3 gap-1 p-1.5 bg-gray-50/80 dark:bg-[#22211e] border-b border-gray-100 dark:border-[#363430] text-xs">
        <button 
          (click)="activeTab.set('grammar')"
          [class]="activeTab() === 'grammar' 
            ? 'bg-white dark:bg-[#272522] text-purple-700 dark:text-purple-300 font-semibold shadow-xs ring-1 ring-purple-500/20' 
            : 'text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-white'"
          class="py-1.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1">
          <span>🔍</span>
          <span>Grammar</span>
        </button>

        <button 
          (click)="activeTab.set('style')"
          [class]="activeTab() === 'style' 
            ? 'bg-white dark:bg-[#272522] text-purple-700 dark:text-purple-300 font-semibold shadow-xs ring-1 ring-purple-500/20' 
            : 'text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-white'"
          class="py-1.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1">
          <span>🎨</span>
          <span>Style</span>
        </button>

        <button 
          (click)="activeTab.set('prompt')"
          [class]="activeTab() === 'prompt' 
            ? 'bg-white dark:bg-[#272522] text-purple-700 dark:text-purple-300 font-semibold shadow-xs ring-1 ring-purple-500/20' 
            : 'text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-white'"
          class="py-1.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1">
          <span>⚡</span>
          <span>Generate</span>
        </button>
      </div>

      <!-- Tab 1: Grammar & Proofreading -->
      <div *ngIf="activeTab() === 'grammar'" class="p-3.5 space-y-3">
        <div class="flex items-center justify-between text-xs text-gray-500 dark:text-[#d6d0c4]">
          <span>Proofreads for spelling, typos, punctuation, and clarity.</span>
          <button 
            (click)="runGrammarCheck()"
            [disabled]="isLoading()"
            class="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center gap-1.5">
            <span *ngIf="isLoading()" class="animate-spin text-xs">⏳</span>
            <span>{{ isLoading() ? 'Checking...' : 'Check Text' }}</span>
          </button>
        </div>

        <!-- Result Box -->
        <div *ngIf="grammarResult()" class="space-y-2 mt-2">
          <div class="p-2.5 rounded-xl bg-gray-50 dark:bg-[#22211e] border border-gray-100 dark:border-[#363430] text-xs max-h-48 overflow-y-auto leading-relaxed">
            <p class="font-medium text-gray-800 dark:text-[#f3efe6]">{{ grammarResult() }}</p>
          </div>

          <!-- Suggestions Breakdown -->
          <div *ngIf="grammarSuggestions().length > 0" class="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            <div *ngFor="let s of grammarSuggestions()" class="p-2 rounded-lg bg-purple-50/60 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-800/50 text-[11px] flex items-start justify-between gap-2">
              <div>
                <span class="line-through text-red-500 dark:text-red-300 mr-1.5">{{ s.original }}</span>
                <span class="font-semibold text-emerald-600 dark:text-emerald-300">→ {{ s.suggestion }}</span>
                <p class="text-[10px] text-gray-500 dark:text-[#d6d0c4] mt-0.5">{{ s.explanation }}</p>
              </div>
              <span class="px-1.5 py-0.5 rounded text-[9px] bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-200 dark:border dark:border-purple-800/50 shrink-0">{{ s.type }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 2: Style Polishing -->
      <div *ngIf="activeTab() === 'style'" class="p-3.5 space-y-3">
        <div class="space-y-1.5">
          <label class="text-[11px] font-semibold text-gray-600 dark:text-[#d6d0c4] uppercase tracking-wider">Style Register</label>
          <div class="grid grid-cols-3 gap-1.5 text-xs">
            <button 
              *ngFor="let preset of stylePresets"
              (click)="selectedPreset.set(preset.id)"
              [class]="selectedPreset() === preset.id 
                ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300 font-semibold' 
                : 'bg-gray-50 dark:bg-[#22211e] border-gray-200 dark:border-[#363430] text-gray-700 dark:text-[#d6d0c4] hover:bg-gray-100 dark:hover:bg-[#2e2c28]'"
              class="px-2 py-1.5 rounded-xl border text-center transition-all cursor-pointer">
              {{ preset.label }}
            </button>
          </div>
        </div>

        <button 
          (click)="runStylePolish()"
          [disabled]="isLoading()"
          class="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
          <span *ngIf="isLoading()" class="animate-spin text-xs">⏳</span>
          <span>{{ isLoading() ? 'Polishing...' : 'Polish Prose (' + selectedPreset() + ')' }}</span>
        </button>

        <!-- Style Result -->
        <div *ngIf="styleResult()" class="space-y-1.5 mt-2">
          <div class="p-2.5 rounded-xl bg-gray-50 dark:bg-[#22211e] border border-gray-100 dark:border-[#363430] text-xs max-h-48 overflow-y-auto leading-relaxed">
            <p class="font-medium text-gray-800 dark:text-[#f3efe6]">{{ styleResult() }}</p>
          </div>
          <p *ngIf="styleExplanation()" class="text-[11px] text-gray-500 dark:text-[#d6d0c4] italic px-1">
            "{{ styleExplanation() }}"
          </p>
        </div>
      </div>

      <!-- Tab 3: Generative Drafting & Prompts -->
      <div *ngIf="activeTab() === 'prompt'" class="p-3.5 space-y-3">
        <div class="space-y-1.5">
          <label class="text-[11px] font-semibold text-gray-600 dark:text-[#d6d0c4] uppercase tracking-wider">Prompt Instruction</label>
          <textarea 
            [(ngModel)]="promptInput" 
            placeholder="e.g. Continue the scene with high tension, describe the setting in rich detail..."
            rows="2"
            class="w-full px-2.5 py-2 rounded-xl border border-gray-200 dark:border-[#363430] bg-gray-50/50 dark:bg-[#22211e] text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder-gray-400 dark:placeholder-[#a8a195] resize-none"></textarea>
        </div>

        <!-- Quick prompt chips -->
        <div class="flex flex-wrap gap-1">
          <button 
            *ngFor="let chip of quickPrompts"
            (click)="promptInput = chip"
            class="px-2 py-0.5 rounded-full text-[10px] bg-gray-100 dark:bg-[#2e2c28] hover:bg-purple-100 dark:hover:bg-purple-950/50 text-gray-600 dark:text-[#d6d0c4] transition-colors cursor-pointer">
            + {{ chip }}
          </button>
        </div>

        <button 
          (click)="runGenerate()"
          [disabled]="isLoading() || (!promptInput.trim() && !text())"
          class="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5">
          <span *ngIf="isLoading()" class="animate-spin text-xs">⏳</span>
          <span>{{ isLoading() ? 'Generating...' : 'Generate Prose' }}</span>
        </button>

        <!-- Generate Result -->
        <div *ngIf="generateResult()" class="space-y-1.5 mt-2">
          <div class="p-2.5 rounded-xl bg-gray-50 dark:bg-[#22211e] border border-gray-100 dark:border-[#363430] text-xs max-h-48 overflow-y-auto leading-relaxed">
            <p class="font-medium text-gray-800 dark:text-[#f3efe6]">{{ generateResult() }}</p>
          </div>
        </div>
      </div>

      <!-- Action Footer (shown when any result is available) -->
      <div *ngIf="currentOutput()" class="p-2.5 bg-gray-50/90 dark:bg-[#22211e] border-t border-gray-100 dark:border-[#363430] flex items-center justify-between gap-1.5">
        <button 
          (click)="copyToClipboard()"
          class="px-2.5 py-1.5 rounded-xl text-xs text-gray-600 dark:text-[#d6d0c4] hover:bg-gray-200/70 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer flex items-center gap-1">
          <span>📋</span>
          <span>{{ copied() ? 'Copied!' : 'Copy' }}</span>
        </button>

        <div class="flex items-center gap-1.5">
          <button 
            (click)="insertBelow()"
            class="px-2.5 py-1.5 rounded-xl text-xs text-purple-700 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-transparent dark:border-purple-800/50 font-medium transition-colors cursor-pointer">
            Insert Below
          </button>
          <button 
            (click)="applyReplacement()"
            class="px-3.5 py-1.5 rounded-xl text-xs bg-purple-600 hover:bg-purple-700 text-white font-semibold transition-all shadow-xs cursor-pointer flex items-center gap-1">
            <span>✓</span>
            <span>Apply to Editor</span>
          </button>
        </div>
      </div>

    </div>
  `
})
export class EditorAiBubbleComponent {
  aiService = inject(AiService);
  blockService = inject(BlockService);

  text = input<string>('');
  contextBefore = input<string>('');
  contextAfter = input<string>('');
  top = input<number>(100);
  left = input<number>(100);

  close = output<void>();
  applyText = output<string>();
  insertBelowText = output<string>();

  activeTab = signal<AssistTab>('grammar');
  isLoading = signal<boolean>(false);
  copied = signal<boolean>(false);

  // Results
  grammarResult = signal<string>('');
  grammarSuggestions = signal<Suggestion[]>([]);
  styleResult = signal<string>('');
  styleExplanation = signal<string>('');
  generateResult = signal<string>('');

  selectedPreset = signal<StylePreset>('vivid');
  promptInput = '';

  stylePresets = [
    { id: 'vivid' as StylePreset, label: '✨ Vivid' },
    { id: 'concise' as StylePreset, label: '✂️ Concise' },
    { id: 'dramatic' as StylePreset, label: '🔥 Dramatic' },
    { id: 'poetic' as StylePreset, label: '🌸 Poetic' },
    { id: 'academic' as StylePreset, label: '🎓 Academic' },
    { id: 'dialogue' as StylePreset, label: '💬 Dialogue' },
  ];

  quickPrompts = [
    'Continue with suspense',
    'Add sensory imagery',
    'Show internal conflict',
    'Tighten pacing',
    'Expand dialogue'
  ];

  selectedWordCount = computed(() => {
    const t = this.text().trim();
    return t ? t.split(/\s+/).filter(Boolean).length : 0;
  });

  adjustedLeft = computed(() => {
    const l = this.left();
    const maxWidth = 420;
    if (typeof window !== 'undefined') {
      const screenWidth = window.innerWidth;
      if (l + maxWidth > screenWidth - 20) {
        return Math.max(10, screenWidth - maxWidth - 20);
      }
    }
    return Math.max(10, l);
  });

  currentOutput = computed(() => {
    const tab = this.activeTab();
    if (tab === 'grammar') return this.grammarResult();
    if (tab === 'style') return this.styleResult();
    return this.generateResult();
  });

  async runGrammarCheck() {
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'grammar',
        text: this.text() || this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(0, 1000),
        contextBefore: this.contextBefore(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.grammarResult.set(res.correctedText || '');
      this.grammarSuggestions.set(res.suggestions || []);
    } finally {
      this.isLoading.set(false);
    }
  }

  async runStylePolish() {
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'style',
        text: this.text() || this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(0, 1000),
        stylePreset: this.selectedPreset(),
        contextBefore: this.contextBefore(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.styleResult.set(res.styledText || '');
      this.styleExplanation.set(res.explanation || '');
    } finally {
      this.isLoading.set(false);
    }
  }

  async runGenerate() {
    this.isLoading.set(true);
    try {
      const res = await this.aiService.contentAssist({
        action: 'generate',
        text: this.text(),
        prompt: this.promptInput || 'Continue the scene with compelling narrative momentum',
        contextBefore: this.contextBefore() || this.text(),
        contextAfter: this.contextAfter(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.generateResult.set(res.generatedText || '');
    } finally {
      this.isLoading.set(false);
    }
  }

  applyReplacement() {
    const output = this.currentOutput();
    if (output) {
      this.applyText.emit(output);
      this.close.emit();
    }
  }

  insertBelow() {
    const output = this.currentOutput();
    if (output) {
      this.insertBelowText.emit(output);
      this.close.emit();
    }
  }

  copyToClipboard() {
    const output = this.currentOutput();
    if (output && typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(output);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    }
  }
}
