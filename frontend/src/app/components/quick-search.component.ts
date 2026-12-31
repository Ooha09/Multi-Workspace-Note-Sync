import { Component, ElementRef, OnInit, computed, effect, inject, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject, catchError, debounceTime, of, startWith, switchMap } from 'rxjs';
import { NoteListItem } from '../core/models';
import { NoteService } from '../core/note.service';
import { PlainPipe, WhenPipe } from '../core/text';
import { WorkspaceStore } from '../core/workspace.store';
import { BonesComponent, GlideDirective, PullDownDirective } from './ui';

/** Ctrl+K: search titles and text, here or in every workspace, then open a note with the arrow keys and Enter. */
@Component({
  selector: 'app-quick-search',
  imports: [BonesComponent, GlideDirective, PullDownDirective, PlainPipe, WhenPipe],
  template: `
    <dialog #dialog class="instant" aria-label="Search notes" (close)="closed.emit()" (click)="outside($event)">
      <button type="button" class="handle" aria-label="Close" [appPullDown]="dialog" (pulled)="dialog.close()"></button>
      <label class="box"><svg class="icon"><use href="#i-search" /></svg>
        <input type="search" enterkeyhint="search" placeholder="Search titles and text" aria-label="Search titles and text" maxlength="200" autocomplete="off" autofocus (input)="type($event)" (keydown)="onKey($event)" />
        <button type="button" class="tool sm" aria-label="Close search" (click)="dialog.close()"><svg class="icon"><use href="#i-x" /></svg></button>
      </label>
      @if (store.workspace(); as w) {
        <div class="track" appGlide role="group" aria-label="Where to search">
          <button type="button" class="truncate" [class.on]="!everywhere()" [attr.aria-pressed]="!everywhere()" [title]="w.name" (click)="scope(false)">{{ w.name }}</button>
          <button type="button" [class.on]="everywhere()" [attr.aria-pressed]="everywhere()" (click)="scope(true)">All workspaces</button>
        </div>
      }
      <h2>{{ query() ? 'Results' : 'Last edited' }}</h2>
      <div class="results" role="listbox" aria-label="Notes">
        @if (loading()) { <app-bones [rows]="5" /> }
        @for (n of results(); track n.id; let i = $index) {
          <button type="button" role="option" [attr.aria-selected]="i === active()" [class.on]="i === active()" (click)="choose(n)" (mousemove)="active.set(i)">
            <span class="line"><strong class="truncate" [title]="n.title">{{ n.title }}</strong><time class="muted small-text">{{ n.updatedAt | when }}</time></span>
            <span class="muted small-text truncate">@if (everywhere() && names().get(n.workspaceId); as name) { {{ name }} · }{{ (n.snippet | plain) || 'Empty note' }}</span>
          </button>
        }
      </div>
      @if (message()) { <p class="muted message">{{ message() }}</p> }
    </dialog>
  `,
  styles: `
    dialog { margin-top: 10vh; width: min(40rem, calc(100vw - 2rem)); max-height: 76dvh; padding: 1rem; flex-direction: column; } dialog[open] { display: flex; }
    .box { display: flex; align-items: center; gap: .75rem; padding: 0 .375rem 0 1rem; min-height: 3.25rem; border-radius: 20px; background: var(--well); color: var(--ink-3); flex: none; }
    input { flex: 1; min-width: 0; border: 0; background: none; outline: none; color: var(--ink); font-size: 1.0625rem; } input::placeholder { color: var(--ink-3); }
    .box:focus-within { box-shadow: 0 0 0 2px var(--blue); background: var(--surface); }
    .track { margin-top: .75rem; align-self: flex-start; flex: none; } .track button:first-of-type { max-width: 14rem; }
    h2 { margin: 1rem .75rem .375rem; font-size: .84375rem; font-weight: 500; letter-spacing: 0; color: var(--ink-3); }
    .results { min-height: 0; overflow-y: auto; display: grid; gap: 2px; align-content: start; }
    .results button { display: grid; gap: .125rem; width: 100%; min-height: 3.5rem; align-content: center; text-align: left; border: 0; background: none; color: inherit; padding: .5rem .75rem; border-radius: 16px; }
    .results button.on { background: var(--well); } .line { display: flex; gap: .75rem; justify-content: space-between; min-width: 0; } .line time { flex: none; }
    .message { margin: .5rem .75rem; }
    @media (max-width: 767px) { dialog { margin: auto 0 0; width: 100%; height: 88dvh; max-height: 88dvh; padding: .5rem 1rem 1rem; } }
  `,
})
export class QuickSearchComponent implements OnInit {
  readonly closed = output<void>();
  protected readonly store = inject(WorkspaceStore);
  private readonly notes = inject(NoteService);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly asked = new Subject<void>();
  /** Results on screen are for older words until the next answer arrives. Enter waits for that answer. */
  private stale = false;
  private openFirst = false;
  protected readonly query = signal('');
  protected readonly everywhere = signal(this.store.workspace() === null);
  protected readonly results = signal<NoteListItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly message = signal('');
  protected readonly active = signal(0);
  protected readonly names = computed(() => new Map((this.store.all() ?? []).map((w) => [w.id, w.name])));

  constructor() {
    this.asked.pipe(
      debounceTime(180),
      startWith(undefined),
      switchMap(() => this.notes.search(this.everywhere() ? null : this.store.workspace()!.id, { q: this.query(), pageSize: this.query() ? 20 : 8 }).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe((r) => {
      this.loading.set(false);
      this.stale = false;
      this.results.set(r?.items ?? []);
      this.active.set(0);
      this.message.set(r === null ? 'Search needs a connection. Try again when you are back online.'
        : r.totalCount === 0 ? (this.query() ? `No note contains “${this.query()}”. Try fewer or shorter words.` : 'No notes yet. New ones show here.')
        : this.query() && r.totalCount > 20 ? `Showing 20 of ${r.totalCount.toLocaleString()}. Add a word to narrow it down.` : '');
      if (this.openFirst && r?.items.length) this.choose(r.items[0]);
      this.openFirst = false;
    });
    effect(() => { if (this.everywhere()) untracked(() => this.store.loadAll()); });
  }

  ngOnInit(): void { this.dialog().nativeElement.showModal(); }

  protected type(event: Event): void { this.query.set((event.target as HTMLInputElement).value.trim()); this.ask(); }
  private ask(): void { this.stale = true; this.openFirst = false; this.asked.next(); }
  protected scope(all: boolean): void {
    this.everywhere.set(all);
    this.ask();
    this.dialog().nativeElement.querySelector('input')!.focus(); // so typing and Enter carry on
  }
  protected outside(event: MouseEvent): void { if (event.target === this.dialog().nativeElement) this.dialog().nativeElement.close(); }

  protected onKey(event: KeyboardEvent): void {
    const count = this.results().length;
    if (event.key === 'Enter' && this.stale) { this.openFirst = true; return; }
    if (event.key === 'Enter' && count) this.choose(this.results()[this.active()]);
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count) {
      event.preventDefault();
      this.active.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      setTimeout(() => this.dialog().nativeElement.querySelector('[role=option].on')?.scrollIntoView({ block: 'nearest' }));
    }
  }

  protected choose(note: NoteListItem): void {
    this.dialog().nativeElement.close();
    this.router.navigate(['/workspaces', note.workspaceId], { queryParams: { note: note.id } });
  }
}
