import { Component, ChangeDetectionStrategy, inject, signal, computed, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AiService } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { ModelService } from '../../services/model.service';
import { copyTextSafely } from '../../utils/clipboard.util';
import { 
  DOCUMENT_TYPES, 
  PARAPHRASE_STYLES, 
  DocumentTypeDefinition, 
  ParaphraseStyleDefinition, 
  ParaphraseAlternative,
  ParaphraseResponse
} from '../../services/paraphrase.types';

interface DiffToken {
  text: string;
  type: 'same' | 'added' | 'removed';
}

@Component({
  selector: 'app-paraphrase-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <!-- Backdrop -->
      <div class="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity" (click)="close.emit()"></div>

      <!-- Main Modal Card -->
      <div class="relative w-full max-w-4xl bg-white dark:bg-[#1f1e1b] text-gray-800 dark:text-[#f3efe6] rounded-2xl shadow-2xl border border-gray-200 dark:border-[#363430] overflow-hidden flex flex-col max-h-[92vh] z-10 animate-in zoom-in-95 duration-200">
        
        <!-- Header -->
        <div class="px-5 sm:px-6 py-4 border-b border-gray-100 dark:border-[#363430] flex items-center justify-between bg-gradient-to-r from-purple-50/70 via-indigo-50/50 to-white dark:from-[#272522] dark:via-purple-950/30 dark:to-[#22211e]">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-purple-500/10">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>
                <path d="M5 3v4"/>
                <path d="M19 17v4"/>
                <path d="M3 5h4"/>
                <path d="M17 19h4"/>
              </svg>
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-base font-bold text-gray-900 dark:text-[#faf8f5] tracking-tight">AI Paraphrasing & Style Transformer</h2>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                  {{ detectedScope() }}
                </span>
                <button 
                  type="button"
                  (click)="toggleSurroundingContext()" 
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-colors flex items-center gap-1 cursor-pointer select-none"
                  [class.bg-emerald-50]="useSurroundingContext()"
                  [class.text-emerald-800]="useSurroundingContext()"
                  [class.border-emerald-200]="useSurroundingContext()"
                  [class.dark:bg-emerald-950/60]="useSurroundingContext()"
                  [class.dark:text-emerald-300]="useSurroundingContext()"
                  [class.dark:border-emerald-800]="useSurroundingContext()"
                  [class.bg-gray-100]="!useSurroundingContext()"
                  [class.text-gray-600]="!useSurroundingContext()"
                  [class.border-gray-300]="!useSurroundingContext()"
                  [class.dark:bg-[#2e2c28]]="!useSurroundingContext()"
                  [class.dark:text-[#d6d0c4]]="!useSurroundingContext()"
                  [class.dark:border-[#423f38]]="!useSurroundingContext()"
                  [title]="useSurroundingContext() ? 'Surrounding Context is ON - click to toggle OFF' : 'Surrounding Context is OFF - click to toggle ON'"
                >
                  <span class="w-1.5 h-1.5 rounded-full" [class.bg-emerald-500]="useSurroundingContext()" [class.bg-gray-400]="!useSurroundingContext()"></span>
                  <span>Context: {{ useSurroundingContext() ? 'ON' : 'OFF' }}</span>
                </button>
                @if (isMatureRegister()) {
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/70">
                    Mature 18+ Uncensored
                  </span>
                }
              </div>
              <p class="text-xs text-gray-500 dark:text-[#b5aea2]">
                {{ useSurroundingContext() ? 'Context-aware natural alternatives adapted to your exact document passage & register' : 'Standalone rewrites focused strictly on selected phrasing in isolation' }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <!-- Active Model Selector Pill -->
            <div class="hidden sm:flex items-center gap-1.5 text-xs text-gray-600 dark:text-[#d6d0c4] bg-white/90 dark:bg-[#272522] border border-purple-200/80 dark:border-[#423f38] px-2.5 py-1 rounded-xl shadow-2xs">
              <span class="w-1.5 h-1.5 rounded-full bg-teal-500"></span>
              <span class="text-[10px] uppercase font-bold text-gray-500 dark:text-[#b5aea2]">Model:</span>
              <select 
                [ngModel]="modelService.taskRoles().paraphraseModelId" 
                (ngModelChange)="onModelChange($event)"
                class="bg-transparent font-semibold text-gray-800 dark:text-[#f3efe6] outline-none cursor-pointer text-xs pr-1"
                title="Change the AI model used for this paraphrasing session"
              >
                <optgroup label="Curated Free Models" class="dark:bg-[#22211e]">
                  @for (m of modelService.freeModels; track m.id) {
                    <option [value]="m.id">{{ m.name }} ({{ m.provider }})</option>
                  }
                </optgroup>
                @if (modelService.customModels().length > 0) {
                  <optgroup label="Custom Endpoints" class="dark:bg-[#22211e]">
                    @for (cm of modelService.customModels(); track cm.id) {
                      <option [value]="cm.id">{{ cm.name }}</option>
                    }
                  </optgroup>
                }
              </select>
            </div>

            @if (hasReplaced()) {
              <button 
                (click)="onUndo()" 
                class="px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg border border-amber-200 dark:border-amber-800/70 transition-colors flex items-center gap-1 cursor-pointer"
                title="Revert replacement"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
                Undo Replacement
              </button>
            }
            <button 
              (click)="close.emit()" 
              class="p-1.5 text-gray-400 dark:text-[#b5aea2] hover:text-gray-600 dark:hover:text-[#faf8f5] rounded-lg hover:bg-gray-100 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer"
              title="Close modal (Esc)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        <!-- Body -->
        <div class="overflow-y-auto p-5 sm:p-6 space-y-5 flex-1 custom-scrollbar bg-white dark:bg-[#1a1917]">

          <!-- Controls Section: Document Type & Paraphrase Style -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50/70 dark:bg-[#22211e] p-4 rounded-xl border border-gray-200/80 dark:border-[#363430]">
            
            <!-- Document Type / Register Selector -->
            <div>
              <label class="block text-xs font-bold text-gray-700 dark:text-[#d6d0c4] mb-1.5 flex items-center justify-between">
                <span>Document Register</span>
                <span class="text-[10px] font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-1.5 py-0.2 rounded border border-purple-200 dark:border-purple-800/70">
                  {{ selectedDocDef()?.category }}
                </span>
              </label>
              
              <div class="relative">
                <select 
                  [ngModel]="currentDocType()"
                  (ngModelChange)="onDocumentTypeChange($event)"
                  class="w-full bg-white dark:bg-[#272522] border border-gray-300 dark:border-[#423f38] text-gray-900 dark:text-[#f3efe6] text-xs font-medium rounded-xl px-3 py-2 pr-8 outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all cursor-pointer shadow-2xs"
                >
                  <optgroup label="Fiction & Creative" class="dark:bg-[#22211e]">
                    @for (dt of getDocTypesByCategory('Fiction & Creative'); track dt.id) {
                      <option [value]="dt.id">{{ dt.name }}</option>
                    }
                  </optgroup>
                  
                  <optgroup label="Academic & Research" class="dark:bg-[#22211e]">
                    @for (dt of getDocTypesByCategory('Academic & Research'); track dt.id) {
                      <option [value]="dt.id">{{ dt.name }}</option>
                    }
                  </optgroup>

                  <optgroup label="Legal & Regulatory" class="dark:bg-[#22211e]">
                    @for (dt of getDocTypesByCategory('Legal & Regulatory'); track dt.id) {
                      <option [value]="dt.id">{{ dt.name }}</option>
                    }
                  </optgroup>

                  <optgroup label="Professional & Business" class="dark:bg-[#22211e]">
                    @for (dt of getDocTypesByCategory('Professional & Business'); track dt.id) {
                      <option [value]="dt.id">{{ dt.name }}</option>
                    }
                  </optgroup>

                  <optgroup label="Specialized & Media" class="dark:bg-[#22211e]">
                    @for (dt of getDocTypesByCategory('Specialized & Media'); track dt.id) {
                      <option [value]="dt.id">{{ dt.name }}</option>
                    }
                  </optgroup>
                </select>
              </div>

              <p class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-1.5 line-clamp-2 leading-relaxed">
                {{ selectedDocDef()?.description }}
              </p>
            </div>

            <!-- Paraphrase Style Selector -->
            <div>
              <label class="block text-xs font-bold text-gray-700 dark:text-[#d6d0c4] mb-1.5 flex items-center justify-between">
                <span>Paraphrase Style</span>
                <span class="text-[10px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.2 rounded border border-indigo-200 dark:border-indigo-800/70">
                  {{ selectedStyleDef()?.badge }}
                </span>
              </label>

              <select 
                [ngModel]="currentStyle()"
                (ngModelChange)="onStyleChange($event)"
                class="w-full bg-white dark:bg-[#272522] border border-gray-300 dark:border-[#423f38] text-gray-900 dark:text-[#f3efe6] text-xs font-medium rounded-xl px-3 py-2 pr-8 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all cursor-pointer shadow-2xs"
              >
                @for (style of styles; track style.id) {
                  <option [value]="style.id" class="dark:bg-[#22211e]">{{ style.name }}</option>
                }
              </select>

              <p class="text-[11px] text-gray-500 dark:text-[#b5aea2] mt-1.5 line-clamp-2 leading-relaxed">
                {{ selectedStyleDef()?.description }}
              </p>
            </div>
          </div>

          <!-- Surrounding Context Awareness Banner -->
          <div 
            class="transition-all duration-200 rounded-xl p-3 sm:p-3.5 space-y-2.5 border to-white dark:to-[#1f1e1b]"
            [class.bg-gradient-to-r]="true"
            [class.from-indigo-50]="useSurroundingContext()"
            [class.via-purple-50]="useSurroundingContext()"
            [class.border-indigo-100]="useSurroundingContext()"
            [class.dark:from-indigo-950/35]="useSurroundingContext()"
            [class.dark:via-purple-950/30]="useSurroundingContext()"
            [class.dark:border-indigo-800/70]="useSurroundingContext()"
            [class.from-slate-50]="!useSurroundingContext()"
            [class.via-gray-50]="!useSurroundingContext()"
            [class.border-gray-200]="!useSurroundingContext()"
            [class.dark:from-[#272522]]="!useSurroundingContext()"
            [class.dark:via-[#22211e]]="!useSurroundingContext()"
            [class.dark:border-[#363430]]="!useSurroundingContext()"
          >
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="flex items-center gap-2">
                @if (useSurroundingContext()) {
                  <span class="relative flex h-2.5 w-2.5">
                    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                } @else {
                  <span class="inline-flex rounded-full h-2.5 w-2.5 bg-gray-400"></span>
                }

                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs font-bold text-gray-900 dark:text-[#faf8f5]">Surrounding Context:</span>
                  @if (useSurroundingContext()) {
                    <span class="text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-emerald-200 dark:border-emerald-800/70">
                      ON &bull; Harmonized
                    </span>
                    @if (hasSurroundingContext()) {
                      <span class="hidden sm:inline text-[11px] text-gray-500 dark:text-[#b5aea2]">
                        ({{ (contextBefore.length + contextAfter.length) || surroundingContext.length }} chars document context)
                      </span>
                    }
                  } @else {
                    <span class="text-slate-700 dark:text-[#d6d0c4] bg-slate-100 dark:bg-[#2e2c28] px-2 py-0.5 rounded-full text-[10px] font-semibold border border-slate-200 dark:border-[#423f38]">
                      OFF &bull; Standalone Mode
                    </span>
                    <span class="hidden sm:inline text-[11px] text-gray-500 dark:text-[#b5aea2]">
                      (Rewriting selected snippet in isolation)
                    </span>
                  }
                </div>
              </div>

              <!-- Interactive Toggle Switch & Context Inspector Trigger -->
              <div class="flex items-center gap-3">
                @if (useSurroundingContext()) {
                  <button 
                    (click)="showContextViewer.set(!showContextViewer())"
                    class="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-indigo-200 flex items-center gap-1 cursor-pointer transition-colors"
                    title="Inspect surrounding document context captured for this rewrite"
                  >
                    <span>{{ showContextViewer() ? 'Hide Context' : 'Inspect Context' }}</span>
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" [class.rotate-180]="showContextViewer()"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="h-3.5 w-px bg-indigo-200 dark:bg-[#423f38] hidden sm:block"></div>
                }

                <!-- Context Toggle Switch Button -->
                <button 
                  type="button" 
                  (click)="toggleSurroundingContext()"
                  class="flex items-center gap-2 group cursor-pointer select-none bg-white/90 dark:bg-[#272522] hover:bg-white dark:hover:bg-[#2e2c28] px-2.5 py-1 rounded-lg border border-gray-200 dark:border-[#423f38] shadow-2xs transition-all"
                  [attr.aria-checked]="useSurroundingContext()"
                  role="switch"
                  [title]="useSurroundingContext() ? 'Turn OFF surrounding context to rewrite in isolated standalone mode' : 'Turn ON surrounding context to blend with neighboring sentences'"
                >
                  <span class="text-xs font-medium text-gray-700 dark:text-[#d6d0c4] group-hover:text-gray-900 dark:group-hover:text-[#faf8f5]">
                    {{ useSurroundingContext() ? 'Context Active' : 'Context Paused' }}
                  </span>
                  <div 
                    class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out"
                    [class.bg-purple-600]="useSurroundingContext()"
                    [class.bg-gray-300]="!useSurroundingContext()"
                    [class.dark:bg-[#363430]]="!useSurroundingContext()"
                  >
                    <span 
                      class="inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out"
                      [class.translate-x-4.5]="useSurroundingContext()"
                      [class.translate-x-1]="!useSurroundingContext()"
                    ></span>
                  </div>
                </button>
              </div>
            </div>

            <!-- Descriptive text explaining current mode -->
            @if (useSurroundingContext()) {
              <p class="text-[11px] text-gray-500 dark:text-[#b5aea2] leading-relaxed">
                Alternatives strictly conform to surrounding verb tenses, narrative voice (1st/3rd person), dialogue cadence, and preceding/following sentence flow.
              </p>
            } @else {
              <div class="flex items-center justify-between text-[11px] text-gray-500 dark:text-[#b5aea2] leading-relaxed">
                <p>
                  Rewriter focuses exclusively on the highlighted words in standalone isolation without factoring in surrounding document sentences or boundaries.
                </p>
                <button 
                  (click)="toggleSurroundingContext()" 
                  class="ml-2 text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 font-semibold underline shrink-0 cursor-pointer text-xs"
                >
                  Turn ON
                </button>
              </div>
            }

            @if (useSurroundingContext() && showContextViewer()) {
              <div class="mt-2 pt-2 border-t border-indigo-100/80 dark:border-[#363430] text-xs text-gray-700 dark:text-[#f3efe6] font-serif leading-relaxed bg-white/90 dark:bg-[#22211e] p-3 rounded-lg border border-indigo-100 dark:border-[#423f38] shadow-2xs">
                <div class="text-[10px] font-sans uppercase font-bold text-indigo-900/70 dark:text-indigo-300 mb-1.5 tracking-wider flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                  <span>Active Document Passage Snapshot:</span>
                </div>
                <div class="p-2 bg-gray-50/70 dark:bg-[#1a1917] rounded border border-gray-100 dark:border-[#363430]">
                  <span class="text-gray-500 dark:text-[#a8a195] italic">{{ contextBefore ? '…' + contextBefore.slice(-250) : '(Start of section)' }} </span>
                  <span class="bg-purple-100 dark:bg-purple-950/70 text-purple-900 dark:text-purple-200 font-semibold px-1.5 py-0.5 rounded border border-purple-300 dark:border-purple-700 mx-1 inline shadow-2xs">
                    {{ editableText() }}
                  </span>
                  <span class="text-gray-500 dark:text-[#a8a195] italic"> {{ contextAfter ? contextAfter.slice(0, 250) + '…' : '(End of section)' }}</span>
                </div>
              </div>
            }
          </div>

          <!-- Original Selected Text Box & Custom Guidance -->
          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4] uppercase tracking-wider flex items-center gap-1.5">
                <span>Selected Text</span>
                <span class="text-gray-500 dark:text-[#a8a195] font-normal">({{ textWordCount() }} words, {{ editableText().length }} chars)</span>
              </span>

              <!-- Quick action to toggle custom prompt -->
              <button 
                (click)="showCustomGuidance.set(!showCustomGuidance())"
                class="text-xs text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 21 1.9-5.7a8.5 8.5 0 1 1 3.8 3.8z"/></svg>
                <span>{{ showCustomGuidance() ? 'Hide Custom Guidance' : '+ Add Custom Direction' }}</span>
              </button>
            </div>

            <div class="relative">
              <textarea 
                [ngModel]="editableText()" 
                (ngModelChange)="editableText.set($event)"
                rows="2"
                class="w-full text-xs sm:text-sm font-serif text-gray-800 dark:text-[#f3efe6] bg-white dark:bg-[#272522] border border-gray-200 dark:border-[#423f38] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all resize-y shadow-2xs"
                placeholder="Type or select text to paraphrase..."
              ></textarea>
            </div>

            <!-- Optional Custom Instruction Field -->
            @if (showCustomGuidance()) {
              <div class="bg-purple-50/60 dark:bg-purple-950/35 p-3 rounded-xl border border-purple-100 dark:border-purple-800/70 flex items-center gap-2 animate-in fade-in duration-150">
                <div class="text-purple-600 dark:text-purple-300 shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                </div>
                <input 
                  type="text" 
                  [ngModel]="customInstruction()" 
                  (ngModelChange)="customInstruction.set($event)"
                  placeholder="Custom instruction (e.g., 'Make it more cynical', 'Adopt 1890s Victorian cadence', 'Tone down legal jargon')..."
                  class="w-full bg-white dark:bg-[#272522] border border-purple-200 dark:border-[#423f38] text-xs text-gray-800 dark:text-[#f3efe6] placeholder:text-gray-400 dark:placeholder:text-[#a8a195] rounded-lg px-2.5 py-1.5 outline-none focus:border-purple-500"
                />
              </div>
            }

            <!-- Trigger Button -->
            <div class="flex items-center justify-between pt-1">
              <div class="flex items-center gap-2">
                <!-- Diff Mode Toggle -->
                <button 
                  type="button"
                  (click)="showDiffMode.set(!showDiffMode())"
                  [class]="'px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border cursor-pointer ' + 
                    (showDiffMode() 
                      ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-300 dark:border-purple-700' 
                      : 'bg-white dark:bg-[#272522] text-gray-600 dark:text-[#d6d0c4] border-gray-200 dark:border-[#423f38] hover:bg-gray-50 dark:hover:bg-[#2e2c28]')"
                  title="Toggle visual diff highlighting changes"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>
                  <span>Diff: {{ showDiffMode() ? 'ON' : 'OFF' }}</span>
                </button>

                <!-- Quick Context Toggle Button -->
                <button 
                  type="button"
                  (click)="toggleSurroundingContext()"
                  [class]="'px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border cursor-pointer select-none ' + 
                    (useSurroundingContext() 
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' 
                      : 'bg-slate-50 dark:bg-[#272522] text-slate-700 dark:text-[#d6d0c4] border-slate-300 dark:border-[#423f38] hover:bg-slate-100 dark:hover:bg-[#2e2c28]')"
                  [title]="useSurroundingContext() ? 'Surrounding Context is ON - click to switch to Standalone mode' : 'Surrounding Context is OFF - click to switch to Context-Aware mode'"
                >
                  <span class="w-2 h-2 rounded-full" [class.bg-emerald-500]="useSurroundingContext()" [class.bg-gray-400]="!useSurroundingContext()"></span>
                  <span>Context: {{ useSurroundingContext() ? 'ON' : 'OFF' }}</span>
                </button>
              </div>

              <button 
                (click)="generateAlternatives()" 
                [disabled]="isLoading() || !editableText().trim()"
                class="px-5 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 active:scale-95 disabled:opacity-50 transition-all shadow-md shadow-purple-500/20 flex items-center gap-2 cursor-pointer"
              >
                @if (isLoading()) {
                  <svg class="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                  <span>Synthesizing Alternatives...</span>
                } @else {
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                  </svg>
                  <span>Generate Alternatives</span>
                }
              </button>
            </div>
          </div>

          <!-- Alternatives Output List -->
          <div class="space-y-3 pt-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-gray-700 dark:text-[#d6d0c4] uppercase tracking-wider">
                AI Suggested Alternatives ({{ alternatives().length }})
              </span>
              @if (lastGeneratedRegister()) {
                <span class="text-[11px] text-gray-500 dark:text-[#b5aea2]">
                  Tuned for: <strong class="text-gray-600 dark:text-[#faf8f5]">{{ lastGeneratedRegister() }}</strong>
                </span>
              }
            </div>

            @if (isLoading()) {
              <!-- Loading Skeleton -->
              <div class="space-y-3">
                @for (i of [1, 2, 3]; track i) {
                  <div class="p-4 bg-white dark:bg-[#22211e] rounded-xl border border-gray-200 dark:border-[#363430] animate-pulse space-y-2">
                    <div class="flex items-center justify-between">
                      <div class="h-4 w-28 bg-gray-200 dark:bg-[#2e2c28] rounded-full"></div>
                      <div class="h-4 w-16 bg-gray-100 dark:bg-[#272522] rounded-full"></div>
                    </div>
                    <div class="h-4 w-full bg-gray-100 dark:bg-[#272522] rounded"></div>
                    <div class="h-3 w-3/4 bg-gray-100 dark:bg-[#272522] rounded"></div>
                  </div>
                }
              </div>
            } @else if (alternatives().length === 0) {
              <div class="p-8 text-center bg-gray-50 dark:bg-[#22211e] rounded-2xl border border-dashed border-gray-200 dark:border-[#423f38] space-y-2">
                <div class="w-10 h-10 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center mx-auto text-base font-bold">
                  ✨
                </div>
                <p class="text-xs font-bold text-gray-700 dark:text-[#faf8f5]">No alternatives generated yet</p>
                <p class="text-[11px] text-gray-500 dark:text-[#b5aea2] max-w-sm mx-auto">
                  Select your desired document type and paraphrasing style above, then click <strong>Generate Alternatives</strong>.
                </p>
              </div>
            } @else {
              <!-- Cards List -->
              <div class="space-y-3">
                @for (alt of alternatives(); track alt.text) {
                  <div class="p-4 sm:p-5 bg-white dark:bg-[#22211e] rounded-2xl border border-gray-200/90 dark:border-[#363430] hover:border-purple-300 dark:hover:border-purple-600 hover:shadow-md transition-all space-y-3 group">
                    
                    <!-- Card Header: Badges and Tone -->
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                          {{ alt.label || 'Natural Flow' }}
                        </span>
                        <span class="text-xs text-gray-500 dark:text-[#b5aea2] italic">
                          {{ alt.tone }}
                        </span>
                      </div>

                      <div class="flex items-center gap-2">
                        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                          {{ alt.fitScore || 96 }}% Fit
                        </span>
                      </div>
                    </div>

                    <!-- Text Area (Normal or Diff View) -->
                    <div class="text-sm sm:text-base font-serif text-gray-900 dark:text-[#f3efe6] leading-relaxed bg-gray-50/50 dark:bg-[#272522] p-3.5 rounded-xl border border-gray-100 dark:border-[#363430]">
                      @if (showDiffMode()) {
                        <div class="diff-container leading-relaxed">
                          @for (token of getDiff(editableText(), alt.text); track $index) {
                            @if (token.type === 'added') {
                              <span class="bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 px-1 py-0.2 rounded font-medium">{{ token.text }}</span>
                            } @else if (token.type === 'removed') {
                              <span class="bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 line-through px-1 py-0.2 rounded mx-0.5">{{ token.text }}</span>
                            } @else {
                              <span>{{ token.text }}</span>
                            }
                            <span> </span>
                          }
                        </div>
                      } @else {
                        {{ alt.text }}
                      }
                    </div>

                    <!-- Explanation -->
                    @if (alt.explanation) {
                      <p class="text-xs text-gray-500 dark:text-[#b5aea2] leading-relaxed">
                        <span class="font-medium text-gray-700 dark:text-[#faf8f5]">Rationale:</span> {{ alt.explanation }}
                      </p>
                    }

                    <!-- Live Passage Flow Preview -->
                    @if (previewContextForAlt() === alt.text) {
                      <div class="p-3 bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200/90 dark:border-purple-800/70 rounded-xl text-xs sm:text-sm font-serif leading-relaxed text-gray-800 dark:text-[#f3efe6] animate-in fade-in duration-150">
                        <div class="text-[10px] font-sans uppercase font-bold text-purple-800 dark:text-purple-300 mb-1 flex items-center justify-between tracking-wider">
                          <div class="flex items-center gap-1.5">
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                            <span>Full Passage Flow Preview:</span>
                          </div>
                          @if (!useSurroundingContext()) {
                            <span class="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded text-[9px] border border-amber-200 dark:border-amber-800/70 font-sans font-semibold">
                              Generated in Standalone Mode
                            </span>
                          }
                        </div>
                        <span class="text-gray-500 dark:text-[#b5aea2]">{{ getContextExcerptBefore() }}</span>
                        <span class="bg-purple-200/90 dark:bg-purple-900/60 text-purple-950 dark:text-purple-200 font-bold px-1.5 py-0.5 rounded shadow-2xs mx-1 inline border border-purple-300 dark:border-purple-700">
                          {{ alt.text }}
                        </span>
                        <span class="text-gray-500 dark:text-[#b5aea2]">{{ getContextExcerptAfter() }}</span>
                      </div>
                    }

                    <!-- Actions -->
                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-[#363430]">
                      <div class="flex items-center gap-2">
                        <!-- Flow in Context Preview Toggle -->
                        <button 
                          (click)="toggleContextPreview(alt.text)"
                          [class]="'px-2.5 py-1 text-xs rounded-lg border transition-colors flex items-center gap-1.5 cursor-pointer ' + 
                            (previewContextForAlt() === alt.text 
                              ? 'bg-purple-100 dark:bg-purple-950/70 text-purple-900 dark:text-purple-200 border-purple-300 dark:border-purple-700 font-semibold' 
                              : 'text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-[#faf8f5] bg-white dark:bg-[#272522] hover:bg-gray-100 dark:hover:bg-[#2e2c28] border-gray-200 dark:border-[#423f38]')"
                          title="Preview how this alternative reads inside your full surrounding passage"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                          <span>{{ previewContextForAlt() === alt.text ? 'Hide Flow' : (useSurroundingContext() ? 'Flow in Context' : 'Preview in Passage') }}</span>
                        </button>

                        <!-- Copy button -->
                        <button 
                          (click)="copyAlternative(alt.text)"
                          class="px-2.5 py-1 text-xs text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-[#faf8f5] bg-white dark:bg-[#272522] hover:bg-gray-100 dark:hover:bg-[#2e2c28] rounded-lg border border-gray-200 dark:border-[#423f38] transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Copy to clipboard"
                        >
                          @if (copiedText() === alt.text) {
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="text-emerald-600 dark:text-emerald-300"><polyline points="20 6 9 17 4 12"/></svg>
                            <span class="text-emerald-700 dark:text-emerald-300 font-bold">Copied!</span>
                          } @else {
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                            <span>Copy</span>
                          }
                        </button>

                        <!-- Insert below button -->
                        <button 
                          (click)="onInsertBelow(alt.text)"
                          class="px-2.5 py-1 text-xs text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-[#faf8f5] bg-white dark:bg-[#272522] hover:bg-gray-100 dark:hover:bg-[#2e2c28] rounded-lg border border-gray-200 dark:border-[#423f38] transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Insert as comparison on a new line below selection"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                          <span>Insert Below</span>
                        </button>
                      </div>

                      <!-- Replace Selection (Primary Action) -->
                      <button 
                        (click)="onReplace(alt.text)"
                        class="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-purple-700 hover:bg-purple-800 active:scale-95 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                        title="Replace highlighted selection with this alternative"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                        <span>Replace Selection</span>
                      </button>
                    </div>

                  </div>
                }
              </div>
            }
          </div>

        </div>

        <!-- Footer -->
        <div class="px-5 sm:px-6 py-3 bg-gray-50 dark:bg-[#22211e] border-t border-gray-100 dark:border-[#363430] flex items-center justify-between text-xs text-gray-500 dark:text-[#b5aea2]">
          <div class="flex items-center gap-2">
            <span>Shortcut: <strong>Ctrl+Shift+P</strong> to paraphrase selection</span>
          </div>

          <div class="flex items-center gap-3">
            <button 
              (click)="close.emit()" 
              class="px-4 py-1.5 rounded-xl text-xs font-semibold text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-[#faf8f5] hover:bg-gray-200/80 dark:hover:bg-[#2e2c28] transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>

      </div>
    </div>
  `
})
export class ParaphraseModalComponent implements OnInit, OnChanges {
  aiService = inject(AiService);
  blockService = inject(BlockService);
  modelService = inject(ModelService);

  @Input() selectedText = '';
  @Input() surroundingContext = '';
  @Input() contextBefore = '';
  @Input() contextAfter = '';
  @Input() initialDocumentType?: string;
  @Input() initialStyle = 'natural';
  @Input() initialUseSurroundingContext?: boolean;

  @Output() close = new EventEmitter<void>();
  @Output() replace = new EventEmitter<string>();
  @Output() insertBelow = new EventEmitter<string>();
  @Output() undo = new EventEmitter<void>();

  docTypes = DOCUMENT_TYPES;
  styles = PARAPHRASE_STYLES;

  editableText = signal<string>('');
  currentDocType = signal<string>('novel_sfw');
  currentStyle = signal<string>('natural');
  customInstruction = signal<string>('');
  showCustomGuidance = signal<boolean>(false);
  showDiffMode = signal<boolean>(false);
  showContextViewer = signal<boolean>(false);
  previewContextForAlt = signal<string | null>(null);
  useSurroundingContext = signal<boolean>(true);

  isLoading = signal<boolean>(false);
  alternatives = signal<ParaphraseAlternative[]>([]);
  lastGeneratedRegister = signal<string>('');
  hasReplaced = signal<boolean>(false);
  originalReplacedText = signal<string>('');
  copiedText = signal<string | null>(null);

  selectedDocDef = computed(() => {
    return this.docTypes.find(d => d.id === this.currentDocType()) || this.docTypes[0];
  });

  selectedStyleDef = computed(() => {
    return this.styles.find(s => s.id === this.currentStyle()) || this.styles[0];
  });

  isMatureRegister = computed(() => {
    return this.currentDocType() === 'novel_nsfw';
  });

  textWordCount = computed(() => {
    const txt = this.editableText().trim();
    if (!txt) return 0;
    return txt.split(/\s+/).length;
  });

  detectedScope = computed<'Word' | 'Sentence' | 'Paragraph'>(() => {
    const count = this.textWordCount();
    if (count <= 1) return 'Word';
    if (count <= 32) return 'Sentence';
    return 'Paragraph';
  });

  hasSurroundingContext = computed(() => {
    return !!(this.contextBefore || this.contextAfter || (this.surroundingContext && this.surroundingContext !== this.selectedText));
  });

  ngOnInit() {
    this.initFromInputs();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['selectedText'] && changes['selectedText'].currentValue) {
      this.initFromInputs();
    }
  }

  private initFromInputs() {
    const raw = this.selectedText || '';
    this.editableText.set(raw);
    
    // Default document type from input or blockService
    const docType = this.initialDocumentType || this.blockService.documentType() || 'novel_sfw';
    this.currentDocType.set(docType);
    this.currentStyle.set(this.initialStyle || 'natural');

    // Load surrounding context preference
    const savedPref = typeof localStorage !== 'undefined' ? localStorage.getItem('novelist_paraphrase_use_context') : null;
    if (this.initialUseSurroundingContext !== undefined) {
      this.useSurroundingContext.set(this.initialUseSurroundingContext);
    } else if (savedPref !== null) {
      this.useSurroundingContext.set(savedPref !== 'false');
    }

    // Auto-generate if text is provided
    if (raw.trim().length > 0) {
      this.generateAlternatives();
    }
  }

  toggleSurroundingContext() {
    const newVal = !this.useSurroundingContext();
    this.useSurroundingContext.set(newVal);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('novelist_paraphrase_use_context', String(newVal));
      }
    } catch {}
    if (this.editableText().trim()) {
      this.generateAlternatives();
    }
  }

  getDocTypesByCategory(category: string): DocumentTypeDefinition[] {
    return this.docTypes.filter(d => d.category === category);
  }

  onDocumentTypeChange(type: string) {
    this.currentDocType.set(type);
    // Also sync document type with block service so the document remembers its register
    this.blockService.setDocumentType(type);
    this.generateAlternatives();
  }

  onStyleChange(style: string) {
    this.currentStyle.set(style);
    this.generateAlternatives();
  }

  onModelChange(newModelId: string) {
    this.modelService.setTaskRole('paraphraseModelId', newModelId);
    if (this.editableText().trim()) {
      this.generateAlternatives();
    }
  }

  async generateAlternatives() {
    const text = this.editableText().trim();
    if (!text) return;

    this.isLoading.set(true);
    const docDef = this.selectedDocDef();
    const contextTag = this.useSurroundingContext() ? 'Context-Aware' : 'Standalone';
    this.lastGeneratedRegister.set(docDef ? `${docDef.name} (${this.selectedStyleDef()?.name}) • ${contextTag}` : '');

    try {
      const resp = await this.aiService.paraphraseText({
        text,
        selectionType: this.detectedScope().toLowerCase() as any,
        documentType: this.currentDocType(),
        style: this.currentStyle(),
        customInstruction: this.customInstruction(),
        surroundingContext: this.useSurroundingContext() ? this.surroundingContext : undefined,
        contextBefore: this.useSurroundingContext() ? this.contextBefore : undefined,
        contextAfter: this.useSurroundingContext() ? this.contextAfter : undefined,
        useSurroundingContext: this.useSurroundingContext(),
        isDocUncensored: this.blockService.isUncensored() || this.isMatureRegister()
      });

      this.alternatives.set(resp.alternatives || []);
    } catch (err) {
      console.error('Failed to generate alternatives:', err);
    } finally {
      this.isLoading.set(false);
    }
  }

  getContextExcerptBefore(): string {
    const raw = this.contextBefore || '';
    if (!raw) return '';
    const slice = raw.slice(-120);
    return raw.length > 120 ? `…${slice}` : slice;
  }

  getContextExcerptAfter(): string {
    const raw = this.contextAfter || '';
    if (!raw) return '';
    const slice = raw.slice(0, 120);
    return raw.length > 120 ? `${slice}…` : slice;
  }

  toggleContextPreview(altText: string) {
    if (this.previewContextForAlt() === altText) {
      this.previewContextForAlt.set(null);
    } else {
      this.previewContextForAlt.set(altText);
    }
  }

  onReplace(newText: string) {
    this.originalReplacedText.set(this.editableText());
    this.hasReplaced.set(true);
    this.replace.emit(newText);
    this.editableText.set(newText);
  }

  onInsertBelow(newText: string) {
    this.insertBelow.emit(newText);
  }

  onUndo() {
    const prev = this.originalReplacedText();
    if (prev) {
      this.replace.emit(prev);
      this.editableText.set(prev);
      this.hasReplaced.set(false);
    }
    this.undo.emit();
  }

  async copyAlternative(text: string) {
    const copied = await copyTextSafely(text);
    if (copied) {
      this.copiedText.set(text);
      setTimeout(() => {
        if (this.copiedText() === text) {
          this.copiedText.set(null);
        }
      }, 2000);
    }
  }

  // Word-level diff calculation
  getDiff(original: string, modified: string): DiffToken[] {
    const origWords = original.trim().split(/\s+/);
    const modWords = modified.trim().split(/\s+/);

    const tokens: DiffToken[] = [];
    let i = 0;
    let j = 0;

    while (i < origWords.length || j < modWords.length) {
      if (i < origWords.length && j < modWords.length && origWords[i] === modWords[j]) {
        tokens.push({ text: origWords[i], type: 'same' });
        i++;
        j++;
      } else if (j < modWords.length && (!origWords.includes(modWords[j]) || (i < origWords.length && origWords.indexOf(modWords[j]) > i))) {
        tokens.push({ text: modWords[j], type: 'added' });
        j++;
      } else if (i < origWords.length) {
        tokens.push({ text: origWords[i], type: 'removed' });
        i++;
      } else {
        tokens.push({ text: modWords[j], type: 'added' });
        j++;
      }
    }

    return tokens;
  }
}
