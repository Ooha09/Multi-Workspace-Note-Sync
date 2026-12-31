import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { diffLines } from '../core/diff';
import { SyncQueueService } from '../core/sync-queue.service';
import { PullDownDirective } from './ui';

/** Opens when a save is refused because someone else saved first. Nothing is lost until a choice is made. */
@Component({
  selector: 'app-conflict-resolution-modal',
  imports: [FormsModule, PullDownDirective],
  template: `
    <dialog #dialog (close)="onClose()" aria-labelledby="conflict-title">
      <button type="button" class="handle" aria-label="Decide later" [appPullDown]="dialog" (pulled)="dialog.close()"></button>
      @if (conflict(); as c) {
        <h2 id="conflict-title">“{{ c.server.title }}” was changed somewhere else</h2>
        <p class="lead-in">Version {{ c.server.versionNumber }} was saved while you were editing version {{ c.mine.versionNumber }}. Your text is still here, so choose what to keep.</p>
        @if (merging()) {
          <p class="small-text muted">This starts with every line from both versions. Remove what you do not need.</p>
          <label class="form-label" for="merge-title">Title</label>
          <input id="merge-title" class="form-control mb-3" maxlength="200" [(ngModel)]="title" />
          <label class="form-label" for="merge-text">Text</label>
          <textarea id="merge-text" class="form-control" rows="12" spellcheck="false" [(ngModel)]="text"></textarea>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" (click)="merging.set(false)">Back</button>
            <button type="button" class="btn btn-main" [disabled]="!title().trim()" (click)="sync.overwrite(c.id, title(), text())">Save merged note</button>
          </div>
        } @else {
          @if (c.mine.title !== c.server.title) { <p class="small-text">Your title: “{{ c.mine.title }}”. Their title: “{{ c.server.title }}”.</p> }
          <p class="small-text key"><span class="removed">- only in theirs</span><span class="added">+ only in yours</span></p>
          <div class="diff">@for (line of diff(); track $index) {<div [class]="line.kind">{{ line.text }}</div>}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost later" (click)="sync.conflictDialogOpen.set(false)">Decide later</button>
            <button type="button" class="btn" (click)="sync.takeServer(c.id)">Take theirs</button>
            <button type="button" class="btn" (click)="startMerge()">Merge by hand</button>
            <button type="button" class="btn btn-main" (click)="sync.overwrite(c.id, c.mine.title, c.mine.contentMarkdown)">Keep mine</button>
          </div>
        }
      }
    </dialog>
  `,
  styles: `
    dialog { width: min(48rem, calc(100vw - 2rem)); } .lead-in { color: var(--ink-2); }
    .diff { max-height: 42vh; overflow-y: auto; } textarea { padding-block: .75rem; line-height: 1.6; }
    .key { display: flex; gap: .5rem; margin-bottom: .5rem; } .key span { padding: .125rem .625rem; border-radius: 99px; } .key .added { background: var(--added); } .key .removed { background: var(--removed); }
    @media (min-width: 768px) { .later { margin-right: auto; } } @media (max-width: 767px) { dialog { width: 100%; } }
  `,
})
export class ConflictResolutionModalComponent {
  protected readonly sync = inject(SyncQueueService);
  protected readonly merging = signal(false);
  protected readonly title = signal('');
  protected readonly text = signal('');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** The first unsettled conflict. Others follow once it is settled. */
  protected readonly conflict = computed(() => {
    const [entry] = this.sync.conflicts();
    const mine = entry && this.sync.draft(entry[0]);
    return mine ? { id: entry[0], server: entry[1], mine } : null;
  });
  private readonly conflictId = computed(() => this.conflict()?.id);
  protected readonly diff = computed(() => {
    const c = this.conflict();
    return c ? diffLines(c.server.contentMarkdown, c.mine.contentMarkdown) : [];
  });

  constructor() {
    effect(() => {
      const show = this.sync.conflictDialogOpen() && this.conflict() !== null;
      const dialog = this.dialog().nativeElement;
      if (show && !dialog.open) dialog.showModal();
      if (!show && dialog.open) dialog.close();
    });
    effect(() => {
      this.conflictId(); // never carry half-merged text over to another note
      this.merging.set(false);
    });
  }

  protected startMerge(): void {
    const c = this.conflict()!;
    this.title.set(c.mine.title);
    // Every line of both versions, in order. Lines that differ sit next to each other, ready to be trimmed.
    this.text.set(this.diff().map((line) => line.text).join('\n'));
    this.merging.set(true);
  }

  protected onClose(): void {
    if (!this.dialog().nativeElement.open) this.sync.conflictDialogOpen.set(false);
  }
}
