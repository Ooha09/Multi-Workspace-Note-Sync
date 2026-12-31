import { Component, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BonesComponent } from '../components/ui';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { NoteListItem } from '../core/models';
import { NoteService } from '../core/note.service';
import { plural } from '../core/text';
import { WorkspaceStore } from '../core/workspace.store';

const KEEP_DAYS = 30;
const PAGE_SIZE = 25;

@Component({
  selector: 'app-trash-page',
  imports: [BonesComponent, RouterLink],
  template: `
    <div class="page narrow">
      <div class="page-head"><div><h1>Trash</h1><p>Deleted notes wait here for {{ keep }} days, so you can bring them back.</p></div></div>
      @if (total() === null) { <app-bones /> }
      @else if (!notes().length) {
        <div class="empty card-box"><h2>The trash is empty</h2><p>Notes you move to the trash show here.</p><a class="btn" [routerLink]="['/workspaces', workspaceId()]">Back to Notes</a></div>
      } @else {
        <ul class="rows">
          @for (n of notes(); track n.id) {
            <li class="row-strip">
              <span class="grow"><strong class="truncate d-block" [title]="n.title">{{ n.title }}</strong><span class="muted small-text">{{ left(n) }}</span></span>
              @if (store.canEdit()) {
                <button type="button" class="btn btn-sm btn-risk-quiet" (click)="deleteForever(n)">Delete now</button>
                @if (daysLeft(n) > 0) {
                  <button type="button" class="btn btn-sm raised" data-guide="restore" (click)="restore(n)">Restore</button>
                }
              }
            </li>
          }
        </ul>
        @if (notes().length < total()!) { <button type="button" class="btn w-100 mt-2" (click)="load(page + 1)">Show more ({{ total()! - notes().length }} left)</button> }
      }
    </div>
  `,
  styles: `
    .raised { --bs-btn-bg: var(--surface); }
    @media (max-width: 767px) { .row-strip { flex-wrap: wrap; padding: .875rem; } .grow { flex-basis: 100%; } .btn { flex: 1; } }
  `,
})
export class TrashPage {
  readonly workspaceId = input.required({ transform: numberAttribute });
  protected readonly store = inject(WorkspaceStore);
  private readonly noteService = inject(NoteService);
  private readonly dialogs = inject(DialogService);
  protected readonly notes = signal<NoteListItem[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly keep = KEEP_DAYS;
  protected page = 1;

  constructor() {
    effect(() => {
      this.workspaceId();
      untracked(() => this.load(1));
    });
  }

  protected load(page: number): void {
    this.noteService.search(this.workspaceId(), { trash: true, page, pageSize: PAGE_SIZE }).subscribe({
      next: (r) => {
        this.page = page;
        this.notes.update((old) => (page === 1 ? r.items : [...old, ...r.items.filter((n) => !old.some((o) => o.id === n.id))]));
        this.total.set(r.totalCount);
        if (r.totalCount - this.notes().length === 1 && r.items.length) this.load(page + 1);
      },
      error: this.fail,
    });
  }

  protected daysLeft(note: NoteListItem): number {
    return Math.ceil((new Date(note.deletedAt!).getTime() - Date.now()) / 86_400_000 + KEEP_DAYS);
  }

  protected left(note: NoteListItem): string {
    const days = this.daysLeft(note);
    return days > 0 ? `Deleted for good in ${plural(days, 'day')}` : 'Recovery period expired';
  }

  protected restore(note: NoteListItem): void {
    this.drop(note);
    this.noteService.restoreFromTrash(note.id).subscribe({
      next: () => { this.dialogs.toast(`“${note.title}” is back in Notes`, false, () => this.undoRestore(note)); this.store.touched(); },
      error: (e) => { this.load(1); this.fail(e); },
    });
  }

  private undoRestore(note: NoteListItem): void {
    this.noteService.moveToTrash(note.id).subscribe({ next: () => { this.load(1); this.store.touched(); }, error: this.fail });
  }

  protected async deleteForever(note: NoteListItem): Promise<void> {
    if (!(await this.dialogs.confirm(`Delete “${note.title}” for good?`, 'The note and its version history are removed. This cannot be undone.', 'Delete', true, true))) return;
    this.noteService.deleteForever(note.id).subscribe({ next: () => this.drop(note), error: this.fail });
  }

  private drop(note: NoteListItem): void {
    this.notes.update((all) => all.filter((n) => n.id !== note.id));
    this.total.update((n) => (n ?? 1) - 1);
  }

  private readonly fail = (e: unknown) => this.dialogs.toast(errorMessage(e), true);
}
