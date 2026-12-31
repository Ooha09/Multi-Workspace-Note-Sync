import { Component, HostListener, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConflictResolutionModalComponent } from './components/conflict-resolution-modal.component';
import { DialogHostComponent } from './components/dialog-host.component';
import { TipsComponent } from './components/ui';
import { SyncQueueService } from './core/sync-queue.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ConflictResolutionModalComponent, DialogHostComponent, TipsComponent],
  template: `<router-outlet /><app-conflict-resolution-modal /><app-dialog-host /><app-tips />`,
})
export class App {
  private readonly sync = inject(SyncQueueService);

  /** Ctrl+S means "save now" everywhere, instead of the browser's "save page". */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.sync.flushAll();
    }
  }
}
