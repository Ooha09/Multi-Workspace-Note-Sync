import { Component, computed, inject } from '@angular/core';
import { SyncQueueService } from '../core/sync-queue.service';
import { plural } from '../core/text';

/** Save status in the top bar. Select it to save now, reconnect, or open a conflict. */
@Component({
  selector: 'app-sync-status-badge',
  template: `
    <button type="button" class="pill" [attr.data-status]="sync.status()" [attr.data-tip]="hint()" (click)="act()">
      <span class="dot" aria-hidden="true"></span><span role="status">{{ sync.status() }}</span>
    </button>
  `,
  styles: `
    .pill { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.75rem; padding: 0 1rem; border: 0; border-radius: 99px; background: var(--surface); color: var(--ink); box-shadow: var(--card-shadow); font-size: .875rem; font-weight: 500; white-space: nowrap; }
    .dot { width: .5rem; height: .5rem; border-radius: 9px; background: var(--good); }
    [data-status='Syncing'] .dot { background: var(--blue); } [data-status='Offline'] .dot { background: var(--warn); }
    [data-status='Conflict'] .dot, [data-status='Not saved'] .dot { background: var(--danger); } [data-status='Conflict'], [data-status='Not saved'] { color: var(--danger); }
    @media (hover: hover) { .pill:hover { background: var(--well); } }
    @media (max-width: 767px) { .pill { padding: 0 .75rem; } }
  `,
})
export class SyncStatusBadgeComponent {
  protected readonly sync = inject(SyncQueueService);
  protected readonly hint = computed(() => {
    const notes = plural(this.sync.pendingCount(), 'note');
    switch (this.sync.status()) {
      case 'Synced': return 'Everything is saved';
      case 'Syncing': return `Saving ${notes}`;
      case 'Offline': return 'Try to connect now';
      case 'Conflict': return 'Compare the two versions';
      case 'Not saved': return 'Try to save again';
    }
  });

  protected act(): void {
    if (this.sync.status() === 'Conflict') this.sync.conflictDialogOpen.set(true);
    else if (this.sync.offline()) this.sync.reconnect();
    else this.sync.flushAll();
  }
}
