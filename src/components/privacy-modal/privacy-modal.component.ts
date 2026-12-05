import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PrivacyService } from '../../services/privacy.service';
import { CryptoService } from '../../services/crypto.service';
import {
  AlertCalloutComponent,
  ButtonComponent,
  ContainerComponent,
  InputComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ModalShellComponent
} from '../ui';

@Component({
  selector: 'app-privacy-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    InputComponent,
    AlertCalloutComponent
  ],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Data Privacy & Sovereignty Dashboard" (close)="close.emit()">
      <app-ui-modal-header
        title="Data Privacy & Sovereignty Dashboard"
        subtitle="Monitor access logs, audit trails, and strict zero-knowledge policies"
        tone="elevated"
        (close)="close.emit()"
      >
        <div
          modal-icon
          class="w-10 h-10 rounded-ds-lg bg-status-success-soft text-status-success-text border border-status-success-border flex items-center justify-center"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
        </div>
      </app-ui-modal-header>

      <div class="space-y-6">
        <!-- Guarantee Badges Grid -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          @for (policy of privacyService.policies; track policy.id) {
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
              <div class="flex items-start gap-3">
                <div class="p-2 rounded-ds-md bg-surface border border-hairline text-status-success-text shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </div>
                <div class="min-w-0">
                  <div class="flex items-center justify-between gap-2">
                    <h4 class="text-xs font-bold text-ink truncate">{{ policy.title }}</h4>
                    <span class="text-[10px] font-mono uppercase text-status-success-text shrink-0">
                      {{ policy.status }}
                    </span>
                  </div>
                  <p class="text-[11px] text-ink-secondary mt-1 leading-relaxed">{{ policy.description }}</p>
                </div>
              </div>
            </app-ui-container>
          }
        </div>

        <!-- Strict Telemetry Control -->
        <app-ui-alert-callout
          tone="success"
          title="Zero-Telemetry & Strict Local Mode"
          description="Blocks all analytical beaconing, crash reporters, and external tracking"
        >
          <div callout-actions>
            <label class="flex items-center gap-2 cursor-pointer text-xs font-medium text-ink">
              <input
                type="checkbox"
                [checked]="privacyService.isZeroTelemetry()"
                (change)="toggleTelemetry($event)"
                class="sr-only peer"
              />
              <div class="w-9 h-5 bg-subtle border border-hairline-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-hairline-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-status-success relative"></div>
            </label>
          </div>
        </app-ui-alert-callout>

        <!-- Real-time Audit Trail -->
        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle" class="space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-ink">Cryptographic & Access Audit Trail</h3>
              <p class="text-xs text-ink-muted">Chronological records of every document access, encryption action, and AI query</p>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
              <div class="w-44">
                <app-ui-input
                  size="sm"
                  [value]="searchQuery()"
                  (valueChange)="searchQuery.set($event)"
                  [showClear]="true"
                  placeholder="Filter audit events..."
                  ariaLabel="Filter audit events"
                ></app-ui-input>
              </div>
              <app-ui-button variant="secondary" size="sm" title="Export JSON audit log" (click)="exportLogs()">
                Export
              </app-ui-button>
              @if (!confirmingPurge()) {
                <app-ui-button variant="danger" size="sm" title="Purge logs" (click)="confirmingPurge.set(true)">
                  Purge
                </app-ui-button>
              } @else {
                <app-ui-button variant="danger" size="sm" (click)="clearLogs()">Confirm</app-ui-button>
                <app-ui-button variant="ghost" size="sm" (click)="confirmingPurge.set(false)">Cancel</app-ui-button>
              }
            </div>
          </div>

          <!-- Audit Log Table -->
          <div class="border border-hairline rounded-ds-md overflow-hidden max-h-56 overflow-y-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-elevated text-[10px] font-semibold uppercase text-ink-muted border-b border-hairline">
                <tr>
                  <th class="py-2 px-3">Timestamp</th>
                  <th class="py-2 px-3">Category</th>
                  <th class="py-2 px-3">Action</th>
                  <th class="py-2 px-3">Details</th>
                  <th class="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-hairline font-mono text-[11px] bg-surface">
                @for (log of filteredLogs(); track log.id) {
                  <tr class="hover:bg-elevated transition-colors">
                    <td class="py-2 px-3 text-ink-muted text-[10px] tabular-nums whitespace-nowrap">{{ log.timestamp | date:'shortTime' }}</td>
                    <td class="py-2 px-3 whitespace-nowrap">
                      <span
                        class="text-[10px] font-sans font-semibold uppercase tracking-wide"
                        [class.text-accent-text]="log.category === 'document'"
                        [class.text-status-success-text]="log.category === 'encryption'"
                        [class.text-status-info-text]="log.category === 'ai_inference'"
                        [class.text-ink-secondary]="log.category === 'auth' || log.category === 'byok'"
                      >
                        {{ log.category }}
                      </span>
                    </td>
                    <td class="py-2 px-3 font-sans font-medium text-ink">{{ log.action }}</td>
                    <td class="py-2 px-3 text-ink-secondary font-sans truncate max-w-xs" [title]="log.details">{{ log.details }}</td>
                    <td class="py-2 px-3 whitespace-nowrap">
                      <span
                        class="text-[10px] font-sans font-medium"
                        [class.text-status-success-text]="log.status === 'encrypted' || log.status === 'allowed'"
                        [class.text-status-warning-text]="log.status === 'processed'"
                        [class.text-status-danger-text]="log.status === 'revoked'"
                      >
                        {{ log.status }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="py-5 text-center text-xs text-ink-muted font-sans">
                      No audit events recorded matching criteria.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-ui-container>
      </div>

      <app-ui-modal-footer align="end" tone="elevated">
        <app-ui-button variant="primary" size="md" (click)="close.emit()">Done</app-ui-button>
      </app-ui-modal-footer>
    </app-ui-modal-shell>
  `
})
export class PrivacyModalComponent {
  privacyService = inject(PrivacyService);
  cryptoService = inject(CryptoService);
  @Output() close = new EventEmitter<void>();

  searchQuery = signal<string>('');
  confirmingPurge = signal<boolean>(false);

  filteredLogs = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const all = this.privacyService.auditLogs();
    if (!q) return all;
    return all.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q)
    );
  });

  toggleTelemetry(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.privacyService.setZeroTelemetry(checked);
  }

  exportLogs() {
    const data = this.privacyService.exportAuditLogsJson();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eloqui-audit-trail-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  clearLogs() {
    this.privacyService.clearAuditLogs();
    this.confirmingPurge.set(false);
  }
}
