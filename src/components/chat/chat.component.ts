import { Component, ChangeDetectionStrategy, inject, signal, computed, effect, ViewChild, ElementRef, AfterViewChecked, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AiService, Suggestion } from '../../services/ai.service';
import { BlockService } from '../../services/block.service';
import { RagService } from '../../services/rag.service';
import { marked } from 'marked';

@Component({
  selector: 'app-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  styles: [`
    :host {
      display: block;
      height: 100%;
      overflow: hidden;
    }
    .scrollbar-hide::-webkit-scrollbar {
        display: none;
    }
    .scrollbar-hide {
        -ms-overflow-style: none;
        scrollbar-width: none;
    }
    ::ng-deep .chat-markdown h1 { font-size: 1.5em; font-weight: 700; margin-top: 1em; margin-bottom: 0.5em; letter-spacing: -0.025em; }
    ::ng-deep .chat-markdown h2 { font-size: 1.25em; font-weight: 600; margin-top: 0.8em; margin-bottom: 0.4em; letter-spacing: -0.015em; }
    ::ng-deep .chat-markdown p { margin-bottom: 1em; line-height: 1.75; color: #374151; }
    ::ng-deep .chat-markdown ul, ::ng-deep .chat-markdown ol { margin-bottom: 1em; padding-left: 1.25em; }
    ::ng-deep .chat-markdown li { margin-bottom: 0.25em; }
    :host-context(.dark) ::ng-deep .chat-markdown p,
    :host-context(.dark) ::ng-deep .chat-markdown li { color: #f3efe6; }
    :host-context(.dark) ::ng-deep .chat-markdown h1,
    :host-context(.dark) ::ng-deep .chat-markdown h2,
    :host-context(.dark) ::ng-deep .chat-markdown h3,
    :host-context(.dark) ::ng-deep .chat-markdown strong { color: #faf8f5; }
    :host-context(.dark) ::ng-deep .chat-markdown a { color: #c4b5fd; }
    :host-context(.dark) ::ng-deep .chat-markdown blockquote { color: #d6d0c4; border-left-color: #423f38; }
    :host-context(.dark) ::ng-deep .chat-markdown code { color: #f3efe6; background-color: #272522; padding: 0.125rem 0.375rem; border-radius: 0.25rem; }
    :host-context(.dark) ::ng-deep .chat-markdown pre { background-color: #272522; color: #f3efe6; border: 1px solid #363430; }
  `],
  template: `
    <div class="h-full flex flex-col bg-white dark:bg-[#1f1e1b] text-gray-900 dark:text-[#f3efe6] font-sans w-full relative">
      
      @if (blockService.isLoading()) {
         <!-- Skeleton -->
         <div class="animate-pulse flex flex-col h-full bg-white dark:bg-[#1f1e1b] p-6 gap-4">
             <div class="h-8 bg-gray-100 dark:bg-[#272522] rounded w-1/3"></div>
             <div class="h-32 bg-gray-100 dark:bg-[#272522] rounded w-full"></div>
         </div>
      } @else {
      <!-- Header -->
      <div class="px-5 py-3 border-b border-gray-100 dark:border-[#363430] bg-white/95 dark:bg-[#1f1e1b]/95 backdrop-blur-sm shrink-0 z-20 flex flex-col gap-2.5">
        <div class="flex justify-between items-center">
           <div class="flex items-center gap-2">
              <button (click)="toggleHistory()" class="p-2 -ml-2 text-gray-400 dark:text-[#a8a195] hover:text-gray-900 dark:hover:text-[#f3efe6] hover:bg-gray-50 dark:hover:bg-[#272522] rounded-xl transition-colors relative cursor-pointer" title="History">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/></svg>
              </button>
              <div class="flex items-center gap-1.5">
                <div class="w-5 h-5 rounded-lg bg-purple-600 text-white text-[10px] font-bold flex items-center justify-center shadow-2xs">E</div>
                <h3 class="font-bold text-gray-900 dark:text-[#f3efe6] tracking-tight text-sm">Eloqui Assistant</h3>
              </div>
           </div>

           <!-- Action buttons: New Chat + Collapse Sidebar -->
           <div class="flex items-center gap-1">
             <button (click)="newChat()" class="p-1.5 text-gray-400 dark:text-[#a8a195] hover:text-purple-600 dark:hover:text-purple-400 hover:bg-gray-50 dark:hover:bg-[#272522] rounded-xl transition-colors cursor-pointer" title="New Chat">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
             </button>
             <button (click)="closeChat.emit()" class="p-1.5 -mr-1 text-gray-400 dark:text-[#a8a195] hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#272522] rounded-xl transition-colors cursor-pointer" title="Collapse AI Sidebar">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/><path d="m8 9 3 3-3 3"/></svg>
             </button>
           </div>
        </div>
        
        <!-- Mode Tabs -->
        <div class="flex gap-2 border-b border-transparent pb-1 overflow-x-auto no-scrollbar text-xs">
          <!-- Content Studio tab -->
          <button 
            (click)="setMode('assist')" 
            [class]="mode() === 'assist' 
              ? 'bg-purple-600 text-white font-semibold shadow-xs' 
              : 'text-purple-700 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/50'"
            class="px-2.5 py-1 rounded-xl transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer">
            <span>✨</span>
            <span>Content Studio</span>
          </button>

          <button 
            (click)="setMode('chapter')" 
            [class]="mode() === 'chapter' ? 'border-gray-900 dark:border-[#f3efe6] text-gray-900 dark:text-[#f3efe6] font-semibold' : 'border-transparent text-gray-500 dark:text-[#b5aea2] hover:text-gray-700 dark:hover:text-[#f3efe6]'"
            class="px-2 py-1 pb-1.5 border-b-2 transition-all whitespace-nowrap cursor-pointer">
            Chapter
          </button>
          
          <button 
            (click)="setMode('book')" 
            [class]="mode() === 'book' ? 'border-purple-600 text-purple-600 dark:border-purple-300 dark:text-purple-300 font-semibold' : 'border-transparent text-gray-500 dark:text-[#b5aea2] hover:text-gray-700 dark:hover:text-[#f3efe6]'"
            class="px-2 py-1 pb-1.5 border-b-2 transition-all flex items-center gap-1 whitespace-nowrap cursor-pointer">
            Deep Book
          </button>

          <button 
            (click)="setMode('uncensored')" 
            [class]="mode() === 'uncensored' ? 'border-amber-600 text-amber-700 dark:border-amber-300 dark:text-amber-300 font-semibold' : 'border-transparent text-gray-500 dark:text-[#b5aea2] hover:text-gray-700 dark:hover:text-[#f3efe6]'"
            class="px-2 py-1 pb-1.5 border-b-2 transition-all whitespace-nowrap cursor-pointer">
            Unfiltered
          </button>

          <button 
            (click)="setMode('dictionary')" 
            [class]="mode() === 'dictionary' ? 'border-gray-900 dark:border-[#f3efe6] text-gray-900 dark:text-[#f3efe6] font-semibold' : 'border-transparent text-gray-400 dark:text-[#a8a195] hover:text-gray-600 dark:hover:text-[#d6d0c4]'"
            class="px-2 py-1 pb-1.5 border-b-2 transition-all whitespace-nowrap cursor-pointer">
            Dictionary
          </button>

          <button 
            (click)="setMode('search')" 
            [class]="mode() === 'search' ? 'border-gray-900 dark:border-[#f3efe6] text-gray-900 dark:text-[#f3efe6] font-semibold' : 'border-transparent text-gray-400 dark:text-[#a8a195] hover:text-gray-600 dark:hover:text-[#d6d0c4]'"
            class="px-2 py-1 pb-1.5 border-b-2 transition-all whitespace-nowrap cursor-pointer">
            Web
          </button>
        </div>
      </div>
      
      <!-- History List Overlay -->
      @if (showHistory()) {
        <div class="absolute inset-x-0 top-[96px] bottom-0 bg-white/98 dark:bg-[#1f1e1b]/98 backdrop-blur z-30 flex flex-col animate-in slide-in-from-top-2 fade-in duration-200 border-t border-gray-100 dark:border-[#363430]">
           <div class="flex-1 overflow-y-auto">
             <div class="px-5 py-3 text-[11px] font-bold text-gray-400 dark:text-[#a8a195] uppercase tracking-wider sticky top-0 bg-white dark:bg-[#1f1e1b] z-10">
               Recent Conversations
             </div>
             @for (session of blockService.sessions(); track session.id) {
               <div class="group flex items-center border-b border-gray-50 dark:border-[#2e2c28] last:border-0 hover:bg-gray-50 dark:hover:bg-[#272522] pr-4">
                 <button 
                   (click)="selectSession(session.id)"
                   [class]="'flex-1 text-left px-5 py-3 text-xs transition-colors ' + 
                   (session.id === blockService.activeSessionId() ? 'text-gray-900 dark:text-[#f3efe6] font-medium bg-gray-50/50 dark:bg-[#272522]/50' : 'text-gray-600 dark:text-[#d6d0c4]')">
                   <div class="truncate font-medium">{{ session.title }}</div>
                   <div class="text-[10px] text-gray-400 dark:text-[#a8a195] mt-0.5 flex items-center gap-1">
                      {{ session.timestamp | date:'MMM d, h:mm a' }}
                   </div>
                 </button>
                 <button (click)="deleteSession(session.id, $event)" class="p-1.5 text-gray-300 dark:text-[#a8a195] hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer" title="Delete Chat">
                   ✕
                 </button>
               </div>
             }
           </div>
           <div class="p-3 border-t border-gray-100 dark:border-[#363430] bg-gray-50 dark:bg-[#272522]" (click)="toggleHistory()">
              <button class="w-full py-1.5 text-center text-xs font-medium text-gray-500 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-white cursor-pointer">Close History</button>
           </div>
        </div>
      }

      <!-- VIEW 1: CONTENT ASSIST STUDIO PANEL -->
      @if (mode() === 'assist') {
        <div class="flex-1 overflow-y-auto p-4 space-y-4">
          <!-- Proofread & Quality Audit Card -->
          <div class="p-4 rounded-2xl bg-gray-50/80 dark:bg-[#272522] border border-gray-200/80 dark:border-[#363430] space-y-2.5 shadow-2xs">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="text-base">🔍</span>
                <h4 class="text-xs font-bold uppercase tracking-wider text-gray-900 dark:text-[#f3efe6]">Proofread & Grammar</h4>
              </div>
              <button 
                (click)="runChapterProofread()"
                [disabled]="isStudioLoading()"
                class="px-2.5 py-1 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center gap-1">
                <span>{{ isStudioLoading() ? 'Auditing...' : 'Audit Chapter' }}</span>
              </button>
            </div>
            <p class="text-[11px] text-gray-500 dark:text-[#d6d0c4]">
              Scan current chapter for spelling errors, awkward syntax, punctuation, and clarity.
            </p>

            @if (proofreadResult()) {
              <div class="space-y-2 pt-2 border-t border-gray-200/60 dark:border-[#363430]">
                <div class="p-2.5 rounded-xl bg-white dark:bg-[#22211e] border border-gray-200 dark:border-[#363430] text-xs max-h-36 overflow-y-auto leading-relaxed">
                  <p class="font-medium text-gray-800 dark:text-[#f3efe6]">{{ proofreadResult() }}</p>
                </div>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-[10px] text-emerald-600 dark:text-emerald-300 font-medium">✓ Ready to apply</span>
                  <button 
                    (click)="applyCorrectedChapter()"
                    class="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-all shadow-xs cursor-pointer">
                    Apply to Chapter
                  </button>
                </div>
              </div>
            }
          </div>

          <!-- Style Polisher Card -->
          <div class="p-4 rounded-2xl bg-gray-50/80 dark:bg-[#272522] border border-gray-200/80 dark:border-[#363430] space-y-2.5 shadow-2xs">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="text-base">🎨</span>
                <h4 class="text-xs font-bold uppercase tracking-wider text-gray-900 dark:text-[#f3efe6]">Style Polishing</h4>
              </div>
              <button 
                (click)="runChapterStylePolish()"
                [disabled]="isStudioLoading()"
                class="px-2.5 py-1 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer">
                <span>{{ isStudioLoading() ? 'Polishing...' : 'Polish Chapter' }}</span>
              </button>
            </div>

            <!-- Register Selector -->
            <div class="grid grid-cols-3 gap-1 text-[11px]">
              @for (preset of studioPresets; track preset.id) {
                <button 
                  (click)="selectedStudioPreset.set(preset.id)"
                  [class]="selectedStudioPreset() === preset.id 
                    ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300 font-semibold' 
                    : 'bg-white dark:bg-[#22211e] border-gray-200 dark:border-[#363430] text-gray-700 dark:text-[#d6d0c4]'"
                  class="py-1 rounded-xl border text-center transition-all cursor-pointer">
                  {{ preset.label }}
                </button>
              }
            </div>

            @if (stylePolishResult()) {
              <div class="space-y-2 pt-2 border-t border-gray-200/60 dark:border-[#363430]">
                <div class="p-2.5 rounded-xl bg-white dark:bg-[#22211e] border border-gray-200 dark:border-[#363430] text-xs max-h-36 overflow-y-auto leading-relaxed">
                  <p class="font-medium text-gray-800 dark:text-[#f3efe6]">{{ stylePolishResult() }}</p>
                </div>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-[10px] text-gray-500 dark:text-[#d6d0c4] italic">{{ stylePolishExplanation() }}</span>
                  <button 
                    (click)="applyStyledChapter()"
                    class="px-3 py-1 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs transition-all shadow-xs cursor-pointer">
                    Apply to Chapter
                  </button>
                </div>
              </div>
            }
          </div>

          <!-- Generative Scene Drafting Studio Card -->
          <div class="p-4 rounded-2xl bg-gray-50/80 dark:bg-[#272522] border border-gray-200/80 dark:border-[#363430] space-y-2.5 shadow-2xs">
            <div class="flex items-center gap-2">
              <span class="text-base">⚡</span>
              <h4 class="text-xs font-bold uppercase tracking-wider text-gray-900 dark:text-[#f3efe6]">Scene Continuation & Prompts</h4>
            </div>
            
            <textarea 
              [(ngModel)]="studioPrompt"
              placeholder="e.g. Continue with intense confrontation between protagonist and mentor..."
              rows="2"
              class="w-full px-2.5 py-2 rounded-xl border border-gray-200 dark:border-[#363430] bg-white dark:bg-[#22211e] text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500 text-gray-900 dark:text-[#f3efe6] placeholder-gray-400 dark:placeholder-[#a8a195] resize-none"></textarea>

            <button 
              (click)="runStudioDraft()"
              [disabled]="isStudioLoading() || !studioPrompt.trim()"
              class="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer">
              {{ isStudioLoading() ? 'Drafting Scene...' : 'Draft Next Passage' }}
            </button>

            @if (studioDraftResult()) {
              <div class="space-y-2 pt-2 border-t border-gray-200/60 dark:border-[#363430]">
                <div class="p-2.5 rounded-xl bg-white dark:bg-[#22211e] border border-gray-200 dark:border-[#363430] text-xs max-h-40 overflow-y-auto leading-relaxed">
                  <p class="font-serif text-gray-800 dark:text-[#f3efe6]">{{ studioDraftResult() }}</p>
                </div>
                <div class="flex items-center justify-end gap-2 text-xs">
                  <button 
                    (click)="insertStudioDraft()"
                    class="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-all shadow-xs cursor-pointer">
                    Insert at End of Chapter
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      } @else {
        <!-- VIEW 2: STANDARD CHAT MESSAGES AREA -->
        <div #scrollContainer class="flex-1 overflow-y-auto p-0 scroll-smooth space-y-0 relative">
          <!-- RAG Progress Indicator -->
          @if (ragService.isIndexing()) {
               <div class="absolute top-0 inset-x-0 bg-purple-50 dark:bg-purple-950/40 border-b border-purple-100 dark:border-purple-800/40 p-2 text-center text-[10px] font-bold text-purple-700 dark:text-purple-300 tracking-wide z-10 flex items-center justify-center gap-2">
                   <svg class="animate-spin h-3 w-3 text-purple-600 dark:text-purple-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                   Indexing Book for Deep Mode... {{ ragService.progress() }}%
               </div>
          }

          @if (mode() !== 'search') {
            <div class="flex justify-center my-4 opacity-0 hover:opacity-100 transition-opacity">
              <div class="text-[10px] text-gray-400 dark:text-[#a8a195] flex items-center gap-1.5 px-3 py-1 bg-gray-50 dark:bg-[#272522] rounded-full border border-gray-100 dark:border-[#363430]">
                 @if (mode() === 'book') {
                   Deep Analysis (RAG Enabled)
                 } @else if (mode() === 'dictionary') {
                   Dictionary Lookup
                 } @else if (mode() === 'uncensored') {
                   Unfiltered Mode (Objective & Direct)
                 } @else {
                   Active Chapter Context
                 }
              </div>
            </div>
          }
          
          @if (messages().length <= 1) {
               <div class="flex flex-col gap-2.5 px-6 mt-6 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-md mx-auto">
                   <div class="text-[10px] font-semibold text-gray-400 dark:text-[#a8a195] uppercase tracking-wider mb-1 text-center">
                      @if (mode() === 'book') { Deep Mode Actions } 
                      @else if (mode() === 'dictionary') { Quick Lookups } 
                      @else if (mode() === 'uncensored') { Unfiltered Actions }
                      @else { Quick Actions }
                   </div>
                   
                   @if (mode() === 'book') {
                      <button (click)="setInput('Summarize the entire plot arc across all chapters.'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-purple-300 dark:hover:border-purple-600 transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-purple-50/30 dark:bg-purple-950/30 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-purple-700 dark:group-hover:text-purple-300 text-gray-800 dark:text-[#f3efe6]">Analyze Full Plot</span>
                          <span class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Trace the arc across the whole book.</span>
                      </button>
                      <button (click)="setInput('List all characters and their development.'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-purple-300 dark:hover:border-purple-600 transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-purple-50/30 dark:bg-purple-950/30 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-purple-700 dark:group-hover:text-purple-300 text-gray-800 dark:text-[#f3efe6]">Character Audit</span>
                      </button>
                   } @else if (mode() === 'dictionary') {
                       <button (click)="setInput('Serendipity'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-gray-300 dark:hover:border-[#423f38] transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-gray-50/50 dark:bg-[#272522]/60 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-gray-900 dark:group-hover:text-white text-gray-800 dark:text-[#f3efe6]">Define "Serendipity"</span>
                      </button>
                   } @else if (mode() === 'uncensored') {
                      <button (click)="setInput('Draft an objective, tension-filled confrontation scene between characters.'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-amber-300 dark:hover:border-amber-600 transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-amber-50/30 dark:bg-amber-950/30 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-amber-900 dark:group-hover:text-amber-300 text-gray-800 dark:text-[#f3efe6]">Unfiltered Scene Draft</span>
                          <span class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Direct narrative execution with zero lecturing.</span>
                      </button>
                   } @else {
                      <button (click)="setInput('Summarize this chapter.'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-gray-300 dark:hover:border-[#423f38] transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-gray-50/50 dark:bg-[#272522]/60 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-gray-900 dark:group-hover:text-white text-gray-800 dark:text-[#f3efe6]">Summarize Chapter</span>
                          <span class="text-[11px] text-gray-500 dark:text-[#b5aea2]">Get a quick overview.</span>
                      </button>
                      <button (click)="setInput('Check for tone inconsistencies in this chapter.'); sendMessage()" class="text-left p-3 rounded-xl border border-gray-100 dark:border-[#363430] hover:border-gray-300 dark:hover:border-[#423f38] transition-all text-xs text-gray-600 dark:text-[#d6d0c4] bg-gray-50/50 dark:bg-[#272522]/60 group cursor-pointer">
                          <span class="font-medium block mb-0.5 group-hover:text-gray-900 dark:group-hover:text-white text-gray-800 dark:text-[#f3efe6]">Critique Tone</span>
                      </button>
                   }
               </div>
          }

          @for (msg of messages(); track $index) {
            @if (msg.role === 'user' || msg.text.length > 0) {
              <div [class]="'flex flex-col group/msg transition-all ' + (msg.role === 'user' ? 'items-end px-5 mb-6 mt-4' : 'w-full mb-2')">
                  <div [class]="'text-xs leading-relaxed overflow-hidden ' + 
                  (msg.role === 'user' 
                      ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-900 dark:text-purple-100 dark:border dark:border-purple-800/50 font-medium rounded-2xl rounded-br-sm px-4 py-2.5 max-w-[85%]' 
                      : 'bg-transparent text-gray-800 dark:text-[#f3efe6] w-full px-6 py-2 relative')">
                  @if (msg.role === 'model') {
                      <div class="flex items-center gap-2 mb-3 select-none">
                          <div class="w-4 h-4 rounded-full bg-gray-200 dark:bg-[#2e2c28] flex items-center justify-center">
                              <span class="text-[9px]">✍️</span>
                          </div>
                          <span class="text-[10px] font-semibold tracking-wider uppercase text-gray-500 dark:text-[#b5aea2]">Eloqui</span>
                      </div>
                  }
                  
                  <div class="chat-markdown prose prose-sm dark:prose-invert max-w-none break-words text-xs text-gray-800 dark:text-[#f3efe6]" [innerHTML]="renderMarkdown(msg.text)"></div>

                  @if (msg.role === 'model') {
                     <div class="flex items-center gap-2 mt-3 pt-2 border-t border-gray-100 dark:border-[#2e2c28] opacity-90 group-hover/msg:opacity-100 transition-opacity">
                         <button (click)="insertText(msg.text, $index)" class="flex items-center gap-1 text-[11px] font-medium text-gray-600 dark:text-[#d6d0c4] hover:text-purple-600 dark:hover:text-purple-300 bg-gray-50 dark:bg-[#272522] hover:bg-purple-50 dark:hover:bg-purple-950/40 px-2 py-1 rounded-lg border border-gray-100 dark:border-[#363430] transition-all cursor-pointer">
                             <span>{{ actionFeedback()?.index === $index && actionFeedback()?.type === 'insert' ? '✓ Inserted' : 'Insert' }}</span>
                         </button>
                         <button (click)="copyText(msg.text, $index)" class="flex items-center gap-1 text-[11px] font-medium text-gray-600 dark:text-[#d6d0c4] hover:text-gray-900 dark:hover:text-white bg-gray-50 dark:bg-[#272522] px-2 py-1 rounded-lg border border-gray-100 dark:border-[#363430] transition-all cursor-pointer">
                             <span>{{ actionFeedback()?.index === $index && actionFeedback()?.type === 'copy' ? '✓ Copied' : 'Copy' }}</span>
                         </button>
                     </div>
                  }
                </div>
              </div>
            }
          }

          @if (isLoading() && messages()[messages().length - 1]?.role === 'user') {
               <div class="px-6 py-4 flex items-center gap-3 text-xs text-gray-500 dark:text-[#b5aea2] animate-pulse">
                   <div class="w-4 h-4 rounded-full bg-purple-600/20 text-purple-600 dark:text-purple-300 flex items-center justify-center text-[10px]">✨</div>
                   <span>Thinking...</span>
               </div>
          }
        </div>

        <!-- Chat Input Bar -->
        <div class="p-3 border-t border-gray-100 dark:border-[#363430] bg-white dark:bg-[#1f1e1b] shrink-0">
          <div class="relative flex items-center">
            <textarea
              #inputBox
              [value]="input()"
              (input)="input.set(inputBox.value)"
              (keydown.enter)="onEnter($event)"
              rows="2"
              [placeholder]="getPlaceholder()"
              class="w-full bg-gray-50 dark:bg-[#272522] border border-gray-200 dark:border-[#363430] rounded-2xl pl-3 pr-10 py-2.5 text-xs text-gray-900 dark:text-[#f3efe6] focus:outline-hidden focus:ring-1 focus:ring-purple-500 placeholder-gray-400 dark:placeholder-[#a8a195] transition-all resize-none max-h-32 leading-relaxed"
            ></textarea>
            <button 
              (click)="sendMessage()"
              [disabled]="!input().trim() || isLoading()"
              class="absolute right-2.5 bottom-2.5 p-1.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 transition-all disabled:opacity-20 cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
            </button>
          </div>
        </div>
      }
      }
    </div>
  `
})
export class ChatComponent implements AfterViewChecked {
  private aiService = inject(AiService);
  blockService = inject(BlockService);
  ragService = inject(RagService);

  @Output() closeChat = new EventEmitter<void>();

  @ViewChild('scrollContainer') scrollContainer!: ElementRef;
  @ViewChild('inputBox') inputBox!: ElementRef<HTMLTextAreaElement>;

  messages = computed(() => {
     return this.blockService.activeSession()?.messages || [];
  });
  
  input = signal('');
  isLoading = signal(false);
  mode = signal<'chapter' | 'book' | 'assist' | 'dictionary' | 'search' | 'uncensored'>('chapter');
  showHistory = signal(false);
  
  actionFeedback = signal<{index: number, type: 'copy' | 'insert'} | null>(null);

  // Content Studio state
  isStudioLoading = signal(false);
  selectedStudioPreset = signal<'vivid' | 'concise' | 'dramatic' | 'poetic' | 'academic' | 'dialogue'>('vivid');
  studioPrompt = '';
  proofreadResult = signal<string>('');
  stylePolishResult = signal<string>('');
  stylePolishExplanation = signal<string>('');
  studioDraftResult = signal<string>('');

  studioPresets = [
    { id: 'vivid' as const, label: '✨ Vivid' },
    { id: 'concise' as const, label: '✂️ Concise' },
    { id: 'dramatic' as const, label: '🔥 Dramatic' },
    { id: 'poetic' as const, label: '🌸 Poetic' },
    { id: 'academic' as const, label: '🎓 Academic' },
    { id: 'dialogue' as const, label: '💬 Dialogue' }
  ];

  constructor() {
    effect(() => {
       const id = this.blockService.activeSessionId();
       this.showHistory.set(false);
    });
  }

  isBookTooLarge() {
      return this.blockService.chapters().length > 50; 
  }

  ngAfterViewChecked() {
     this.scrollToBottom();
  }

  scrollToBottom() {
      if (this.scrollContainer && this.isLoading()) {
          const el = this.scrollContainer.nativeElement;
          el.scrollTop = el.scrollHeight;
      }
  }

  toggleHistory() {
      this.showHistory.update(v => !v);
  }

  newChat() {
      this.blockService.createChatSession();
      this.showHistory.set(false);
      setTimeout(() => {
          if (this.inputBox) this.inputBox.nativeElement.focus();
      });
  }

  selectSession(id: string) {
      this.blockService.selectChatSession(id);
      this.toggleHistory();
  }
  
  deleteSession(id: string, e: Event) {
      e.stopPropagation();
      this.blockService.deleteChatSession(id);
  }

  setMode(m: 'chapter' | 'book' | 'assist' | 'dictionary' | 'search' | 'uncensored') {
    this.mode.set(m);
  }
  
  setInput(text: string) {
      this.input.set(text);
      if (this.inputBox) this.inputBox.nativeElement.focus();
  }

  getPlaceholder() {
    switch(this.mode()) {
      case 'chapter': return 'Ask about this chapter...';
      case 'book': return 'Ask about the entire book...';
      case 'dictionary': return 'Type a word to define...';
      case 'search': return 'Search the web...';
      case 'uncensored': return 'Direct, unfiltered prompt or question...';
      default: return 'Type your prompt...';
    }
  }

  onEnter(e: KeyboardEvent) {
    if (!e.shiftKey) {
      e.preventDefault();
      this.sendMessage();
    }
  }

  // --- Content Studio Actions ---
  async runChapterProofread() {
    this.isStudioLoading.set(true);
    try {
      const plain = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(0, 1500);
      const res = await this.aiService.contentAssist({
        action: 'grammar',
        text: plain,
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.proofreadResult.set(res.correctedText || '');
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyCorrectedChapter() {
    const corrected = this.proofreadResult();
    if (corrected) {
      const formatted = `<p>${corrected.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
      this.blockService.updateActiveChapterContent(formatted);
      this.proofreadResult.set('');
    }
  }

  async runChapterStylePolish() {
    this.isStudioLoading.set(true);
    try {
      const plain = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(0, 1500);
      const res = await this.aiService.contentAssist({
        action: 'style',
        text: plain,
        stylePreset: this.selectedStudioPreset(),
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.stylePolishResult.set(res.styledText || '');
      this.stylePolishExplanation.set(res.explanation || '');
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  applyStyledChapter() {
    const styled = this.stylePolishResult();
    if (styled) {
      const formatted = `<p>${styled.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
      this.blockService.updateActiveChapterContent(formatted);
      this.stylePolishResult.set('');
    }
  }

  async runStudioDraft() {
    this.isStudioLoading.set(true);
    try {
      const current = this.blockService.activeChapterContent().replace(/<[^>]*>/g, ' ').slice(-800);
      const res = await this.aiService.contentAssist({
        action: 'generate',
        prompt: this.studioPrompt,
        contextBefore: current,
        documentTitle: this.blockService.currentDoc()?.title,
        isUncensored: this.blockService.isUncensored()
      });
      this.studioDraftResult.set(res.generatedText || '');
    } finally {
      this.isStudioLoading.set(false);
    }
  }

  insertStudioDraft() {
    const draft = this.studioDraftResult();
    if (draft) {
      const formatted = `<p>${draft.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
      const existing = this.blockService.activeChapterContent();
      this.blockService.updateActiveChapterContent(existing + formatted);
      this.studioDraftResult.set('');
      this.studioPrompt = '';
    }
  }

  // --- Standard Chat Actions ---
  async sendMessage() {
    const userMsg = this.input().trim();
    if (!userMsg || this.isLoading()) return;

    const currentMessages = [...this.messages()];
    
    this.blockService.updateActiveSessionMessages([...currentMessages, {role: 'user', text: userMsg}]);

    this.input.set('');
    this.isLoading.set(true);
    
    setTimeout(() => {
         if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
    });

    try {
      let docContext = '';
      
      if (this.mode() === 'dictionary') {
         const response = await this.aiService.generateText(userMsg, '', 'dictionary');
         this.blockService.updateActiveSessionMessages([...this.messages(), {role: 'model', text: response}]);
      } else if (this.mode() === 'search') {
         const response = await this.aiService.generateText(userMsg, '', 'search');
         this.blockService.updateActiveSessionMessages([...this.messages(), {role: 'model', text: response}]);
      } else {
         if (this.mode() === 'book') {
            if (this.isBookTooLarge() || this.ragService.isReady()) {
                const retrieved = await this.ragService.retrieve(userMsg);
                docContext = retrieved || "No relevant context found in book.";
            } else {
                const raw = this.blockService.entireBookContent();
                docContext = raw.replace(/<[^>]*>/g, '\n').replace(/\n\s*\n/g, '\n');
            }
         } else {
            const raw = this.blockService.activeChapterContent();
            docContext = raw.replace(/<[^>]*>/g, '\n').replace(/\n\s*\n/g, '\n');
         }

         const history = currentMessages.map(m => ({
           role: m.role,
           parts: [{text: m.text}]
         }));
         
         this.blockService.updateActiveSessionMessages([...this.messages(), {role: 'model', text: ''}]);
         
         let aiMode: 'doc' | 'think' | 'uncensored' | 'unfiltered' = 'doc';
         if (this.mode() === 'book') aiMode = 'think';
         if (this.mode() === 'uncensored' || this.blockService.isUnfiltered()) aiMode = 'unfiltered';
         
         const stream = this.aiService.chatStream(
            history, 
            userMsg, 
            docContext, 
            aiMode,
            this.blockService.isUnfiltered()
         );

         let lastUpdateTime = 0;
         for await (const chunk of stream) {
            const msgs = [...this.messages()];
            const last = msgs[msgs.length - 1];
            if (last.role === 'model') {
                last.text += chunk;
                const now = Date.now();
                if (now - lastUpdateTime > 60) {
                    lastUpdateTime = now;
                    this.blockService.updateActiveSessionMessages(msgs);
                }
            }
         }
         this.blockService.updateActiveSessionMessages(this.messages());
      }
    } catch (e) {
      this.blockService.updateActiveSessionMessages([...this.messages(), {role: 'model', text: 'Sorry, I encountered an error connecting to the AI.'}]);
    } finally {
      this.isLoading.set(false);
      setTimeout(() => {
         if (this.scrollContainer) this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
         if (this.inputBox) this.inputBox.nativeElement.focus();
      }, 100);
    }
  }

  insertText(text: string, index: number) {
    const content = this.blockService.activeChapterContent();
    this.blockService.updateActiveChapterContent(content + `<p>${text}</p>`);
    
    this.actionFeedback.set({index, type: 'insert'});
    setTimeout(() => this.actionFeedback.set(null), 2000);
  }

  copyText(text: string, index: number) {
      navigator.clipboard.writeText(text).then(() => {
          this.actionFeedback.set({index, type: 'copy'});
          setTimeout(() => this.actionFeedback.set(null), 2000);
      });
  }

  renderMarkdown(text: string): string {
    try {
      return marked.parse(text, { async: false }) as string;
    } catch (e) {
      return text;
    }
  }
}