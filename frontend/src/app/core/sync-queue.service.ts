import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { errorMessage } from './errors';
import { NoteDetail, NoteUpdate } from './models';
import { NoteService } from './note.service';

export type SyncStatus = 'Synced' | 'Syncing' | 'Conflict' | 'Offline' | 'Not saved';
export interface Draft extends NoteUpdate { noteId: number; editedAt: number; }

const AUTOSAVE_MS = 2500;
const RETRY_MS = 15000;

/**
 * Holds every edit until the server has accepted it. An edit is written to localStorage at once, sent after a short
 * pause in typing, and dropped only after a successful save. So closing the tab, losing the connection or being
 * signed out never loses work.
 */
@Injectable({ providedIn: 'root' })
export class SyncQueueService {
  private readonly notes = inject(NoteService);
  private readonly auth = inject(AuthService);

  private readonly drafts = signal<ReadonlyMap<number, Draft>>(new Map());
  private readonly inFlight = new Map<number, Promise<void>>();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  /** Notes whose save was refused because the server has a newer version, with that version. */
  readonly conflicts = signal<ReadonlyMap<number, NoteDetail>>(new Map());
  /** Notes whose save was refused for another reason, such as lost permission. */
  readonly errors = signal<ReadonlyMap<number, string>>(new Map());
  readonly offline = signal(!navigator.onLine);
  readonly conflictDialogOpen = signal(false);
  readonly pendingCount = computed(() => this.drafts().size);
  readonly saved = new Subject<NoteDetail>();

  readonly status = computed<SyncStatus>(() => {
    if (this.conflicts().size) return 'Conflict';
    if (this.errors().size) return 'Not saved';
    if (this.offline()) return 'Offline';
    return this.drafts().size ? 'Syncing' : 'Synced';
  });

  constructor() {
    effect(() => {
      const userId = this.auth.userId();
      untracked(() => this.loadFor(userId));
    });
    addEventListener('online', () => this.reconnect());
    addEventListener('offline', () => this.offline.set(true));
    setInterval(() => this.offline() && this.reconnect(), RETRY_MS);
  }

  /** Notes that a request could not reach the server. The queue then keeps checking until it can. */
  reportIfUnreachable(error: unknown): void {
    if (error instanceof HttpErrorResponse && error.status === 0) this.offline.set(true);
  }

  reconnect(): void {
    if (!navigator.onLine || !this.auth.token) return;
    const reached = () => {
      this.offline.set(false);
      this.flushAll();
    };
    this.auth.profile().subscribe({ next: reached, error: (e: HttpErrorResponse) => e.status !== 0 && reached() });
  }

  draft(noteId: number): Draft | undefined {
    return this.drafts().get(noteId);
  }

  edit(note: NoteDetail, change: Partial<Pick<NoteUpdate, 'title' | 'contentMarkdown' | 'folderId' | 'tagIds'>>): void {
    const current = this.draft(note.id) ?? {
      noteId: note.id,
      title: note.title,
      contentMarkdown: note.contentMarkdown,
      folderId: note.folderId,
      versionNumber: note.versionNumber,
      editedAt: 0,
    };
    this.put({ ...current, ...change, editedAt: Date.now() });
    this.setError(note.id, null);
    clearTimeout(this.timers.get(note.id));
    this.timers.set(note.id, setTimeout(() => this.flush(note.id), AUTOSAVE_MS));
  }

  async flushAll(): Promise<void> {
    await Promise.all([...this.drafts().keys()].map((id) => this.flush(id)));
  }

  /** Saves a note now. Resolves once its newest text is on the server, or once saving has failed. */
  flush(noteId: number): Promise<void> {
    clearTimeout(this.timers.get(noteId));
    const running = this.inFlight.get(noteId) ?? this.send(noteId).finally(() => this.inFlight.delete(noteId));
    this.inFlight.set(noteId, running);
    return running;
  }

  private async send(noteId: number): Promise<void> {
    const sent = this.draft(noteId);
    if (!sent || this.conflicts().has(noteId) || !this.auth.token) return;
    if (!sent.title.trim()) return this.setError(noteId, 'Add a title to save this note.');

    const owner = this.auth.userId();
    const { noteId: _id, editedAt: _at, ...update } = sent;
    try {
      const saved = await firstValueFrom(this.notes.update(noteId, update));
      if (this.auth.userId() !== owner) return;
      this.accept(sent, saved);
    } catch (error) {
      if (this.auth.userId() !== owner) return;
      this.refuse(sent, error);
    }
    // Something was typed while the request was on its way: send that too.
    const latest = this.draft(noteId);
    if (latest && latest.editedAt !== sent.editedAt && !this.offline()) await this.send(noteId);
  }

  /** Settles a conflict by saving this text on top of the server's version. */
  overwrite(noteId: number, title: string, contentMarkdown: string): void {
    const server = this.conflicts().get(noteId);
    const draft = this.draft(noteId);
    if (!server || !draft) return;
    this.put({ ...draft, title, contentMarkdown, versionNumber: server.versionNumber, editedAt: Date.now() });
    this.setConflict(noteId, null);
    this.flush(noteId);
  }

  /** Settles a conflict by dropping the local text. */
  takeServer(noteId: number): void {
    const server = this.conflicts().get(noteId);
    if (!server) return;
    this.discard(noteId);
    this.saved.next(server);
  }

  discard(noteId: number): void {
    clearTimeout(this.timers.get(noteId));
    this.drafts.update((all) => without(all, noteId));
    localStorage.removeItem(this.key(noteId));
    this.setConflict(noteId, null);
    this.setError(noteId, null);
  }

  discardAll(): void {
    for (const id of [...this.drafts().keys()]) this.discard(id);
  }

  private accept(sent: Draft, saved: NoteDetail): void {
    this.offline.set(false);
    this.setError(sent.noteId, null);
    const latest = this.draft(sent.noteId);
    if (latest && latest.editedAt !== sent.editedAt) this.put({ ...latest, versionNumber: saved.versionNumber });
    else this.discard(sent.noteId);
    this.saved.next(saved);
  }

  private refuse(sent: Draft, error: unknown): void {
    const response = error instanceof HttpErrorResponse ? error : null;
    const server = response?.error?.currentNote as NoteDetail | undefined;
    if (response?.status === 0) {
      this.offline.set(true);
    } else if (response?.status === 409 && server) {
      // The save may have worked and only its answer got lost. Then the server already has this text.
      if (server.title === sent.title.trim() && server.contentMarkdown === sent.contentMarkdown) return this.accept(sent, server);
      this.setConflict(sent.noteId, server);
      this.conflictDialogOpen.set(true);
    } else if (response?.status !== 401) {
      this.setError(sent.noteId, errorMessage(error));
    }
  }

  private loadFor(userId: number | null): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.conflicts.set(new Map());
    this.errors.set(new Map());
    const found = new Map<number, Draft>();
    if (userId !== null) {
      const prefix = `notesync.draft.${userId}.`;
      for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
        try {
          const draft = JSON.parse(localStorage.getItem(key)!) as Draft;
          found.set(draft.noteId, draft);
        } catch {
          localStorage.removeItem(key);
        }
      }
    }
    this.drafts.set(found);
    this.flushAll();
  }

  private put(draft: Draft): void {
    this.drafts.update((all) => new Map(all).set(draft.noteId, draft));
    try {
      localStorage.setItem(this.key(draft.noteId), JSON.stringify(draft));
    } catch {
      // Storage is full or blocked. The draft still lives in memory and is sent as usual.
    }
  }

  private key(noteId: number): string {
    return `notesync.draft.${this.auth.userId()}.${noteId}`;
  }

  private setConflict(noteId: number, server: NoteDetail | null): void {
    this.conflicts.update((all) => (server ? new Map(all).set(noteId, server) : without(all, noteId)));
  }

  private setError(noteId: number, message: string | null): void {
    this.errors.update((all) => (message ? new Map(all).set(noteId, message) : without(all, noteId)));
  }
}

function without<T>(map: ReadonlyMap<number, T>, key: number): ReadonlyMap<number, T> {
  if (!map.has(key)) return map;
  const copy = new Map(map);
  copy.delete(key);
  return copy;
}
