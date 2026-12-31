import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subscription, fromEvent, interval, map } from 'rxjs';
import { BacklinksPanelComponent } from '../components/backlinks-panel.component';
import { MarkdownEditorComponent } from '../components/markdown-editor.component';
import { RevisionHistoryDrawerComponent } from '../components/revision-history-drawer.component';
import { BonesComponent, DrawerComponent, GlideDirective, MenuComponent, OptionsComponent } from '../components/ui';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { GuideService } from '../core/guides';
import { NoteDetail, NoteFilter, NoteListItem } from '../core/models';
import { NoteService } from '../core/note.service';
import { SyncQueueService } from '../core/sync-queue.service';
import { PlainPipe, WhenPipe } from '../core/text';
import { WorkspaceService } from '../core/workspace.service';
import { WorkspaceStore } from '../core/workspace.store';

const PAGE_SIZE = 25;
const REFRESH_MS = 15000;
const LINKS_KEY = 'notesync.links';
const ROOMY = matchMedia('(min-width: 1400px)');
type Show = 'all' | 'pinned' | 'loose';

/** The list of notes beside the open one. The URL holds the place: ?folder=id&note=id. */
@Component({
  selector: 'app-workspace-page',
  imports: [MenuComponent, OptionsComponent, DrawerComponent, BonesComponent, GlideDirective, MarkdownEditorComponent, BacklinksPanelComponent, RevisionHistoryDrawerComponent, WhenPipe, PlainPipe],
  templateUrl: './workspace.page.html',
  styleUrl: './workspace.page.css',
})
export class WorkspacePage {
  readonly workspaceId = input.required({ transform: numberAttribute });
  readonly noteId = input<number | undefined, string | undefined>(undefined, { alias: 'note', transform: (v) => (v ? Number(v) : undefined) });
  /** 0 means "in no folder". */
  readonly folderId = input<number | undefined, string | undefined>(undefined, { alias: 'folder', transform: (v) => (v ? Number(v) : undefined) });

  protected readonly store = inject(WorkspaceStore);
  private readonly workspaces = inject(WorkspaceService);
  private readonly notes = inject(NoteService);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);
  private readonly sync = inject(SyncQueueService);
  private readonly guides = inject(GuideService);

  protected readonly list = signal<NoteListItem[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly note = signal<NoteDetail | null>(null);
  protected readonly noteError = signal('');
  protected readonly fresh = signal<number | null>(null);
  protected readonly showHistory = signal(false);
  private readonly roomy = toSignal(fromEvent<MediaQueryListEvent>(ROOMY, 'change').pipe(map((e) => e.matches)), { initialValue: ROOMY.matches });
  protected readonly showLinks = signal(ROOMY.matches && localStorage.getItem(LINKS_KEY) === '1');
  protected readonly inlineLinks = computed(() => this.showLinks() && this.roomy() && !!this.note());

  // ---------- Filters ----------
  protected readonly pinned = signal(false);
  protected readonly days = signal(0);
  protected readonly tagId = signal<number | undefined>(undefined);
  protected readonly shows: { id: Show; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'pinned', label: 'Pinned' }, { id: 'loose', label: 'No folder' }];
  protected readonly ages = [{ days: 0, label: 'Any time' }, { days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }];
  protected readonly show = computed<Show>(() => (this.pinned() ? 'pinned' : this.folderId() === 0 ? 'loose' : 'all'));
  protected readonly tagOptions = computed(() => this.store.tags().map((t) => ({ value: String(t.id), label: t.name, color: t.colorHex })));
  protected readonly folder = computed(() => this.store.flatFolders().find((f) => f.id === this.folderId()));
  protected readonly listTitle = computed(() => this.folder()?.name ?? 'All notes');
  protected readonly active = computed(() => {
    const on: { label: string; clear: () => void }[] = [];
    const age = this.ages.find((a) => a.days && a.days === this.days());
    const tag = this.store.tags().find((t) => t.id === this.tagId());
    if (this.pinned()) on.push({ label: 'Pinned', clear: () => this.pinned.set(false) });
    if (this.folderId() === 0) on.push({ label: 'No folder', clear: () => this.place(undefined) });
    if (age) on.push({ label: age.days === 1 ? 'Edited today' : `Edited in ${age.label}`, clear: () => this.days.set(0) });
    if (tag) on.push({ label: tag.name, clear: () => this.tagId.set(undefined) });
    return on;
  });
  private readonly filter = computed<NoteFilter>(() => ({
    folderId: this.folderId(),
    pinned: this.pinned() || undefined,
    tagId: this.tagId(),
    // "Today" starts at midnight, not 24 hours ago.
    updatedFrom: this.days() ? new Date(new Date().setHours(0, 0, 0, 0) - (this.days() - 1) * 86_400_000).toISOString() : undefined,
  }));
  private listRequest?: Subscription;
  private noteRequest?: Subscription;

  constructor() {
    effect(() => {
      this.workspaceId();
      untracked(() => this.clearFilters());
    });
    effect(() => {
      const folder = this.folderId();
      untracked(() => this.store.folderId.set(folder));
    });
    effect(() => {
      this.workspaceId();
      this.filter();
      untracked(() => {
        this.total.set(null);
        this.list.set([]);
        this.loadList();
      });
    });
    effect(() => {
      const id = this.noteId();
      this.workspaceId();
      untracked(() => this.openNote(id));
    });
    effect(() => {
      // Back online: load whatever could not be loaded before.
      if (this.sync.offline()) return;
      untracked(() => {
        if (this.total() === null) this.loadList();
        if (this.noteError()) this.openNote(this.noteId());
      });
    });
    this.sync.saved.pipe(takeUntilDestroyed()).subscribe((saved) => {
      if (saved.id === this.note()?.id) this.note.set(saved);
      if (saved.workspaceId === this.workspaceId()) this.refreshLists();
    });
    this.store.notesChanged.pipe(takeUntilDestroyed()).subscribe(() => this.refreshList());
    // Pick up changes made on other devices and by other people.
    interval(REFRESH_MS).pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.visibilityState === 'visible' && !this.sync.offline()) this.refresh();
    });
    inject(DestroyRef).onDestroy(() => {
      this.store.folderId.set(undefined);
      this.sync.flushAll();
    });
  }

  // ---------- Loading ----------
  /** Reloads as many notes as are showing now, so the list does not jump. */
  private loadList(showing = PAGE_SIZE): void {
    this.listRequest?.unsubscribe();
    this.listRequest = this.notes.search(this.workspaceId(), { ...this.filter(), pageSize: Math.min(showing, 100) }).subscribe({
      next: (r) => {
        this.list.set(r.items);
        this.total.set(r.totalCount);
        if (r.totalCount - r.items.length === 1) this.loadMore(); // never hide a single note behind a button
        this.openFirst();
      },
      error: (e) => this.sync.reportIfUnreachable(e),
    });
  }

  protected loadMore(): void {
    const page = Math.floor(this.list().length / PAGE_SIZE) + 1;
    this.listRequest?.unsubscribe();
    this.loadingMore.set(true);
    this.listRequest = this.notes.search(this.workspaceId(), { ...this.filter(), page, pageSize: PAGE_SIZE }).subscribe({
      next: (r) => {
        const seen = new Set(this.list().map((n) => n.id));
        const added = r.items.filter((n) => !seen.has(n.id));
        this.list.update((old) => [...old, ...added]);
        this.total.set(r.totalCount);
        this.loadingMore.set(false);
        if (added.length && r.totalCount - this.list().length === 1) this.loadMore();
      },
      error: (e) => { this.loadingMore.set(false); this.dialogs.toast(errorMessage(e), true); },
    });
  }

  /** With room for both, the newest note opens by itself instead of leaving an empty half. */
  private openFirst(): void {
    const [first] = this.list();
    if (first && this.noteId() === undefined && innerWidth >= 768) this.go(first.id, true);
  }

  private refreshList(): void {
    // Past 100 notes a refresh would shorten the list, so leave a long one alone.
    if (this.list().length <= 100) this.loadList(Math.max(this.list().length, PAGE_SIZE));
  }

  private refreshLists(): void {
    this.refreshList();
    this.store.reloadFolders();
    this.store.reload();
  }

  private refresh(): void {
    this.refreshLists();
    this.store.reloadTags();
    const open = this.note();
    if (!open || this.sync.draft(open.id)) return;
    this.notes.get(open.id).subscribe({
      next: (fresh) => {
        if (this.note()?.id !== fresh.id || this.sync.draft(fresh.id)) return;
        if (fresh.isDeleted) this.closeRemovedNote();
        else this.note.set(fresh);
      },
      error: (e: HttpErrorResponse) => {
        // Both deleted notes and revoked memberships return 404. Confirm
        // access before navigating within a potentially closed workspace.
        if (e.status !== 404 || this.store.workspace()?.id !== open.workspaceId) return;
        this.store.reload(() => {
          if (this.note()?.id === open.id && !this.sync.draft(open.id)) this.closeRemovedNote();
        });
      },
    });
  }

  private closeRemovedNote(): void {
    if (this.store.workspace()?.id !== this.workspaceId()) return;
    const removed = this.note()?.id;
    this.list.update((items) => items.filter((item) => item.id !== removed));
    this.dialogs.toast('This note was removed by someone else.', true);
    this.go(undefined);
  }

  private openNote(id: number | undefined): void {
    const previous = this.note();
    if (previous && previous.id !== id) this.sync.flush(previous.id);
    this.noteRequest?.unsubscribe();
    this.noteError.set('');
    this.showHistory.set(false);
    this.fresh.set(history.state?.fresh ?? null);
    if (id === undefined) {
      this.note.set(null);
      return this.openFirst();
    }
    if (previous?.id !== id) this.note.set(null);
    this.noteRequest = this.notes.get(id).subscribe({
      next: (n) => {
        if (n.workspaceId !== this.workspaceId()) return this.go(undefined);
        if (n.isDeleted) this.noteError.set('It is in the trash. You can restore it from there.');
        else this.note.set(n);
        if (n.outgoingLinks.length && this.store.canEdit()) this.guides.markLinked();
      },
      error: (e) => {
        this.noteError.set(errorMessage(e));
        this.sync.reportIfUnreachable(e);
      },
    });
  }

  // ---------- Actions ----------
  protected go(noteId: number | undefined, replaceUrl = false): void {
    this.router.navigate(['/workspaces', this.workspaceId()], { queryParams: { folder: this.folderId() ?? null, note: noteId ?? null }, replaceUrl });
  }

  private place(folderId: number | undefined): void {
    this.router.navigate(['/workspaces', this.workspaceId()], { queryParams: { folder: folderId ?? null }, queryParamsHandling: 'merge' });
  }

  /** What is being typed shows in the list at once, before it is saved. */
  protected titleOf(note: NoteListItem): string {
    return (this.sync.draft(note.id)?.title ?? note.title).trim() || 'No title yet';
  }

  protected setShow(show: Show): void {
    this.pinned.set(show === 'pinned');
    if (show === 'loose') this.place(0);
    else if (this.folderId() === 0) this.place(undefined);
  }

  protected toggleTag(id: number): void { this.tagId.update((old) => (old === id ? undefined : id)); }

  protected clearFilters(): void {
    this.pinned.set(false);
    this.days.set(0);
    this.tagId.set(undefined);
    if (this.folderId() === 0) this.place(undefined);
  }

  protected toggleLinks(): void {
    this.showLinks.update((on) => !on);
    if (this.roomy()) localStorage.setItem(LINKS_KEY, this.showLinks() ? '1' : '0');
  }

  /** Follows a wiki-link from the preview, which may be newer than the links the server knows about. */
  protected openTitle(title: string): void {
    const same = (t: string) => t.toLowerCase() === title.toLowerCase();
    const known = this.note()?.outgoingLinks.find((l) => same(l.title));
    if (known) return this.go(known.id);
    this.workspaces.graph(this.workspaceId()).subscribe({
      next: async (graph) => {
        const found = graph.nodes.find((n) => same(n.title));
        if (found) this.go(found.id);
        else if (!this.store.canEdit()) this.dialogs.toast(`There is no note called “${title}” yet.`);
        else if (await this.dialogs.confirm(`Create “${title}”?`, 'No note has this title yet.', 'Create note')) this.store.newNote(title);
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  /** Saves first, so that Undo brings back the newest text too. */
  protected async trash(): Promise<void> {
    const note = this.note()!;
    await this.sync.flush(note.id);
    if (this.sync.draft(note.id)) return this.dialogs.toast('Your newest edits are not saved yet. Save or discard them before moving the note to the trash.', true);
    this.notes.moveToTrash(note.id).subscribe({
      next: () => {
        this.list.update((all) => all.filter((n) => n.id !== note.id));
        this.store.touched();
        if (this.noteId() === note.id) this.go(undefined);
        this.dialogs.toast(`“${note.title}” moved to trash`, false, () => this.bringBack(note));
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  private bringBack(note: NoteDetail): void {
    this.notes.restoreFromTrash(note.id).subscribe({
      next: () => {
        this.store.touched();
        if (note.isPublic) this.dialogs.toast('The note is back. Its public link stays off until you share it again.');
        this.router.navigate(['/workspaces', note.workspaceId], { queryParams: { note: note.id } });
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  /** Saves first, so that the newest edit is part of the history and a restore cannot cross paths with it. */
  protected async openHistory(): Promise<void> {
    const id = this.note()!.id;
    await this.sync.flush(id);
    if (this.note()?.id === id) this.showHistory.set(true);
  }

  protected onNoteChanged(note: NoteDetail): void {
    this.showNote(note);
    this.refreshLists();
  }

  protected showNote(note: NoteDetail): void {
    if (this.note()?.id === note.id) this.note.set(note);
    this.list.update((all) => all.map((n) => (n.id === note.id ? { ...n, isPinned: note.isPinned, isPublic: note.isPublic } : n)));
  }
}
