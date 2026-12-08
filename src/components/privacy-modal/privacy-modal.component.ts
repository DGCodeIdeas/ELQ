import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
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
    MatIconModule,
    MatSlideToggleModule,
    ModalShellComponent,
    ModalHeaderComponent,
    ModalFooterComponent,
    ContainerComponent,
    ButtonComponent,
    InputComponent,
    AlertCalloutComponent
  ],
  styles: [`
    .priv-stack { display: flex; flex-direction: column; gap: 18px; }
    .priv-row { display: flex; align-items: flex-start; gap: 12px; }
    .priv-icon-box {
      padding: 8px;
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      color: var(--ds-success-text);
      display: inline-flex;
      flex-shrink: 0;
    }
    .priv-head-between {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .priv-eyebrow {
      margin: 0;
      font-size: 0.75rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-primary);
    }
    .priv-sub {
      margin: 3px 0 0;
      font-size: 0.78125rem;
      color: var(--ds-text-muted);
    }
    .priv-table-wrap {
      border-radius: var(--ds-radius-md);
      background-color: var(--ds-bg-surface);
      overflow: auto;
      max-height: 14rem;
    }
    .priv-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: 0.78125rem;
    }
    .priv-table thead {
      background-color: var(--ds-bg-elevated);
      font-size: 0.6875rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ds-text-muted);
    }
    .priv-table th,
    .priv-table td {
      padding: 8px 12px;
    }
    .priv-table tbody tr:nth-child(even) {
      background-color: var(--ds-bg-elevated);
    }
    .priv-table tbody tr:hover {
      background-color: var(--ds-bg-hover);
    }
    .priv-tone-accent { color: var(--ds-accent-text); }
    .priv-tone-success { color: var(--ds-success-text); }
    .priv-tone-info { color: var(--ds-info-text); }
    .priv-tone-warn { color: var(--ds-warning-text); }
    .priv-tone-danger { color: var(--ds-danger-text); }
    .priv-tone-muted { color: var(--ds-text-secondary); }
  `],
  template: `
    <app-ui-modal-shell maxWidth="4xl" bodyPadding="md" ariaLabel="Data Privacy & Sovereignty Dashboard" (close)="close.emit()">
      <app-ui-modal-header
        title="Data Privacy & Sovereignty Dashboard"
        subtitle="Monitor access logs, audit trails, and strict zero-knowledge policies"
        tone="elevated"
        (close)="close.emit()"
      >
        <div modal-icon class="m3-dialog-icon m3-dialog-icon--success">
          <mat-icon fontSet="material-symbols-rounded">shield</mat-icon>
        </div>
      </app-ui-modal-header>

      <div class="priv-stack">
        <div class="m3-grid-2">
          @for (policy of privacyService.policies; track policy.id) {
            <app-ui-container surface="elevated" padding="sm" radius="lg" border="subtle">
              <div class="priv-row">
                <div class="priv-icon-box">
                  <mat-icon fontSet="material-symbols-rounded" style="font-size:18px;width:18px;height:18px;">verified_user</mat-icon>
                </div>
                <div style="min-width:0;flex:1 1 auto;">
                  <div class="priv-head-between">
                    <h4 style="margin:0;font-size:0.8125rem;font-weight:700;color:var(--ds-text-primary);">{{ policy.title }}</h4>
                    <span class="eloqui-mono" style="font-size:0.6875rem;text-transform:uppercase;color:var(--ds-success-text);">{{ policy.status }}</span>
                  </div>
                  <p style="margin:4px 0 0;font-size:0.75rem;line-height:1.45;color:var(--ds-text-secondary);">{{ policy.description }}</p>
                </div>
              </div>
            </app-ui-container>
          }
        </div>

        <app-ui-alert-callout
          tone="success"
          title="Zero-Telemetry & Strict Local Mode"
          description="Blocks all analytical beaconing, crash reporters, and external tracking"
        >
          <div callout-actions>
            <mat-slide-toggle
              [checked]="privacyService.isZeroTelemetry()"
              (change)="toggleTelemetry($event)"
              aria-label="Enable Zero-Telemetry Strict Local Mode"
            ></mat-slide-toggle>
          </div>
        </app-ui-alert-callout>

        <app-ui-container surface="surface" padding="md" radius="lg" border="subtle">
          <div class="priv-stack" style="gap:12px;">
            <div class="priv-head-between">
              <div>
                <h3 class="priv-eyebrow">Cryptographic & Access Audit Trail</h3>
                <p class="priv-sub">Chronological records of every document access, encryption action, and AI query</p>
              </div>

              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <div style="width:180px;">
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

            <div class="priv-table-wrap">
              <table class="priv-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Category</th>
                    <th>Action</th>
                    <th>Details</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  @for (log of filteredLogs(); track log.id) {
                    <tr>
                      <td class="eloqui-mono" style="color:var(--ds-text-muted);font-size:0.71875rem;white-space:nowrap;">{{ log.timestamp | date:'shortTime' }}</td>
                      <td style="white-space:nowrap;">
                        <span
                          style="font-size:0.6875rem;font-weight:700;text-transform:uppercase;"
                          [class.priv-tone-accent]="log.category === 'document'"
                          [class.priv-tone-success]="log.category === 'encryption'"
                          [class.priv-tone-info]="log.category === 'ai_inference'"
                          [class.priv-tone-muted]="log.category === 'auth' || log.category === 'byok'"
                        >
                          {{ log.category }}
                        </span>
                      </td>
                      <td style="font-weight:600;color:var(--ds-text-primary);">{{ log.action }}</td>
                      <td style="color:var(--ds-text-secondary);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" [title]="log.details">{{ log.details }}</td>
                      <td style="white-space:nowrap;">
                        <span
                          style="font-size:0.71875rem;font-weight:600;"
                          [class.priv-tone-success]="log.status === 'encrypted' || log.status === 'allowed'"
                          [class.priv-tone-warn]="log.status === 'processed'"
                          [class.priv-tone-danger]="log.status === 'revoked'"
                        >
                          {{ log.status }}
                        </span>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" style="padding:20px;text-align:center;color:var(--ds-text-muted);">
                        No audit events recorded matching criteria.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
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

  toggleTelemetry(event: MatSlideToggleChange) {
    this.privacyService.setZeroTelemetry(event.checked);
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
