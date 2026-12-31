import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DialogService } from '../core/dialog.service';
import { diffLines } from '../core/diff';
import { errorMessage } from '../core/errors';
import { NoteDetail, Revision, RevisionDetail } from '../core/models';
import { NoteService } from '../core/note.service';
import { SyncQueueService } from '../core/sync-queue.service';
import { WhenPipe } from '../core/text';
import { BonesComponent, DrawerComponent } from './ui';

/** Every saved version. Choosing one compares it with the current text, and it can be brought back. */
@Component({
  selector: 'app-revision-history-drawer',
  imports: [WhenPipe, DrawerComponent, BonesComponent],
  template: `
    <app-drawer #drawer heading="Version history" (closed)="closed.emit()">
      @if (selected(); as s) {
        <button type="button" class="btn btn-sm mb-3" (click)="selected.set(null)"><svg class="icon"><use href="#i-left" /></svg>All versions</button>
        <h3>{{ isCurrent() ? 'This is the current text' : 'What changed since version ' + s.versionNumber }}</h3>
        <p class="muted small-text">Saved by {{ s.editedBy }}, {{ s.createdAt | when }}@if (s.title !== note().title) { . The title was “{{ s.title }}” }</p>
        @if (!isCurrent()) { <p class="small-text key"><span class="removed">- only in version {{ s.versionNumber }}</span><span class="added">+ added since</span></p> }
        <div class="diff">@for (line of diff(); track $index) {<div [class]="line.kind">{{ line.text }}</div>}</div>
        @if (canEdit() && !isCurrent()) { <div class="foot"><button type="button" class="btn btn-main w-100" [attr.aria-busy]="busy()" (click)="restore(s, drawer)">Restore version {{ s.versionNumber }}</button></div> }
      } @else {
        <p class="muted small-text">Select a version to see what changed. Restoring one makes a new version, so nothing is lost.</p>
        @if (!revisions().length) { <app-bones /> }
        <ul class="rows">
          @for (r of revisions(); track r.id) {
            <li><button type="button" class="row-strip" (click)="select(r)">
              <span class="grow"><strong class="num">Version {{ r.versionNumber }}</strong>@if (r.versionNumber === note().versionNumber) { <span class="muted"> · current</span> }<span class="muted small-text truncate d-block">{{ r.editedBy }}</span></span>
              <time class="muted small-text">{{ r.createdAt | when }}</time><svg class="icon muted"><use href="#i-right" /></svg>
            </button></li>
          }
        </ul>
        @if (revisions().length < total()) { <button type="button" class="btn w-100 mt-2" (click)="load(page + 1)">Show older versions ({{ total() - revisions().length }})</button> }
      }
    </app-drawer>
  `,
  styles: `
    h3 { margin: 0; font-size: 1.0625rem; } button.row-strip { width: 100%; border: 0; color: inherit; text-align: left; padding-right: 1rem; }
    .key { display: flex; gap: .5rem; } .key span { padding: .125rem .625rem; border-radius: 99px; } .key .added { background: var(--added); } .key .removed { background: var(--removed); }
    .foot { position: sticky; bottom: -1.5rem; margin: 0 -.25rem; padding: 1rem .25rem 1.5rem; background: linear-gradient(transparent, var(--surface) 35%); }
    @media (hover: hover) { button.row-strip:hover { background: var(--well-2); } }
  `,
})
export class RevisionHistoryDrawerComponent {
  readonly note = input.required<NoteDetail>();
  readonly canEdit = input(false);
  readonly closed = output<void>();
  private readonly notes = inject(NoteService);
  private readonly dialogs = inject(DialogService);
  private readonly sync = inject(SyncQueueService);

  protected readonly revisions = signal<Revision[]>([]);
  protected readonly total = signal(0);
  protected readonly selected = signal<RevisionDetail | null>(null);
  protected readonly busy = signal(false);
  protected page = 1;
  protected readonly isCurrent = computed(() => this.selected()?.versionNumber === this.note().versionNumber);
  protected readonly diff = computed(() => diffLines(this.selected()?.contentMarkdown ?? '', this.note().contentMarkdown));
  private readonly key = computed(() => `${this.note().id}:${this.note().versionNumber}`);

  constructor() {
    effect(() => {
      this.key(); // reload when another note opens or a new version is saved
      untracked(() => this.load(1));
    });
  }

  protected load(page: number): void {
    this.notes.revisions(this.note().id, page).subscribe({
      next: (r) => {
        this.page = page;
        this.total.set(r.totalCount);
        this.revisions.update((old) => (page === 1 ? r.items : [...old, ...r.items]));
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  protected select(revision: Revision): void {
    this.notes.revision(this.note().id, revision.id).subscribe({
      next: (r) => this.selected.set(r),
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  protected async restore(revision: RevisionDetail, drawer: DrawerComponent): Promise<void> {
    this.busy.set(true);
    await this.sync.flush(this.note().id);
    this.busy.set(false);
    if (this.sync.draft(this.note().id)) return this.dialogs.toast('Your newest edits are not saved yet. Save them before restoring.', true);
    const before = this.revisions().find((r) => r.versionNumber === this.note().versionNumber);
    this.bringBack(this.note().id, revision, `Version ${revision.versionNumber} restored`, before);
    drawer.close();
  }

  /** Undo can come after this drawer is gone, so the result goes through the sync service, which every page listens to. */
  private async bringBack(noteId: number, revision: { id: number }, text: string, undoTo?: { id: number }): Promise<void> {
    await this.sync.flush(noteId);
    this.notes.restoreRevision(noteId, revision.id).subscribe({
      next: (note) => {
        this.sync.saved.next(note);
        this.dialogs.toast(text, false, undoTo && (() => this.bringBack(noteId, undoTo, 'Your text is back')));
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }
}
