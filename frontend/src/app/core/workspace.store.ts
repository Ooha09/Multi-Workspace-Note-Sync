import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { DialogService } from './dialog.service';
import { errorMessage } from './errors';
import { Folder, NoteDetail, Tag, Workspace } from './models';
import { NoteService } from './note.service';
import { SyncQueueService } from './sync-queue.service';
import { TagService } from './tag.service';
import { WorkspaceService, flattenFolders } from './workspace.service';

/** The open workspace with its folders and tags, shared by the menu and the pages, and the actions both offer. */
@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly api = inject(WorkspaceService);
  private readonly notes = inject(NoteService);
  private readonly tagApi = inject(TagService);
  private readonly sync = inject(SyncQueueService);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  readonly all = signal<Workspace[] | null>(null);
  readonly allError = signal('');
  readonly workspace = signal<Workspace | null>(null);
  readonly folders = signal<Folder[]>([]);
  readonly tags = signal<Tag[]>([]);
  readonly error = signal('');
  /** The folder open on the notes page. New notes go into it. */
  readonly folderId = signal<number | undefined>(undefined);
  readonly creating = signal(false);
  /** Notes were added, removed or moved by something other than a text save. */
  readonly notesChanged = new Subject<void>();

  readonly flatFolders = computed(() => flattenFolders(this.folders()));
  readonly canEdit = computed(() => !!this.workspace() && this.workspace()!.permission !== 'Viewer' && !this.workspace()!.isArchived);
  readonly isOwner = computed(() => this.workspace()?.permission === 'Owner');
  private openId: number | null = null;

  constructor() {
    const auth = inject(AuthService);
    let last = auth.userId();
    effect(() => {
      const id = auth.userId();
      if (id === last) return;
      last = id; // another account must never see this one's workspaces
      untracked(() => { this.all.set(null); this.open(null); });
    });
  }

  open(id: number | null): void {
    if (id === this.openId) return;
    this.openId = id;
    this.workspace.set(null);
    this.folders.set([]);
    this.tags.set([]);
    this.error.set('');
    this.folderId.set(undefined);
    if (id === null) return;
    this.reload();
    this.reloadFolders();
    this.reloadTags();
  }

  /** After an outage or a failed first load. */
  retry(): void {
    this.error.set('');
    this.reload();
    this.reloadFolders();
    this.reloadTags();
  }

  reload(onAvailable?: () => void): void {
    const id = this.openId;
    if (id === null) return;
    this.api.get(id).subscribe({
      next: (w) => {
        if (id !== this.openId) return;
        this.workspace.set(w);
        this.error.set('');
        onAvailable?.();
      },
      error: (e) => {
        if (id !== this.openId) return;
        if (this.workspace() && (e.status === 403 || e.status === 404)) {
          // The workspace was removed or access was revoked. Destroy the
          // open page so previously loaded snippets cannot stay on screen.
          this.open(null);
          this.all.update((items) => items?.filter((w) => w.id !== id) ?? null);
          this.dialogs.toast('This workspace is no longer available.', true);
          void this.router.navigate(['/workspaces'], { replaceUrl: true });
          return;
        }
        if (!this.workspace()) this.error.set(errorMessage(e));
        this.sync.reportIfUnreachable(e);
      },
    });
  }

  reloadFolders(): void {
    const id = this.openId;
    if (id !== null) this.api.folders(id).subscribe({ next: (f) => id === this.openId && this.folders.set(f), error: () => {} });
  }

  reloadTags(): void {
    const id = this.openId;
    if (id !== null) this.tagApi.list(id).subscribe({ next: (t) => id === this.openId && this.tags.set(t), error: () => {} });
  }

  loadAll(): void {
    this.api.list().subscribe({
      next: (all) => { this.all.set(all); this.allError.set(''); },
      error: (e) => { this.allError.set(errorMessage(e)); this.sync.reportIfUnreachable(e); },
    });
  }

  /** Makes the note at once and opens it with its title ready to be typed over. */
  newNote(title = 'Untitled note'): void {
    const id = this.openId;
    if (id === null || this.creating()) return;
    this.creating.set(true);
    this.notes.create(id, title, this.folderId() || null).subscribe({
      next: (n: NoteDetail) => {
        this.creating.set(false);
        this.touched();
        this.router.navigate(['/workspaces', id], { queryParams: { folder: this.folderId() ?? null, note: n.id }, state: { fresh: title === 'Untitled note' ? n.id : null } });
      },
      error: (e) => { this.creating.set(false); this.fail(e); },
    });
  }

  touched(): void {
    this.reload();
    this.reloadFolders();
    this.notesChanged.next();
  }

  async newFolder(parentId: number | null): Promise<void> {
    const name = await this.dialogs.prompt(parentId ? 'New folder inside' : 'New folder', 'Name', 'Create folder');
    if (name) this.run(this.api.createFolder(this.openId!, name, parentId));
  }

  async renameFolder(id: number): Promise<void> {
    const folder = this.flatFolders().find((f) => f.id === id)!;
    const name = await this.dialogs.prompt('Rename folder', 'Name', 'Rename', folder.name);
    if (name) this.run(this.api.updateFolder(id, name, folder.parentFolderId));
  }

  async moveFolder(id: number): Promise<void> {
    const folder = this.flatFolders().find((f) => f.id === id)!;
    const inside = `${folder.path} / `;
    const options = this.flatFolders().filter((f) => f.id !== id && !f.path.startsWith(inside)).map((f) => ({ value: String(f.id), label: f.path }));
    const target = await this.dialogs.choose(`Move “${folder.name}” into`, 'Folder', 'Move folder', [{ value: '', label: 'Top level' }, ...options], String(folder.parentFolderId ?? ''));
    if (target !== null) this.run(this.api.updateFolder(id, folder.name, target ? Number(target) : null));
  }

  async deleteFolder(id: number): Promise<void> {
    const folder = this.flatFolders().find((f) => f.id === id)!;
    const ok = await this.dialogs.confirm(`Delete the folder “${folder.name}”?`, 'Its notes are kept and move out of the folder. Its subfolders move up one level.', 'Delete folder', true);
    if (!ok) return;
    this.run(this.api.deleteFolder(id), () => this.router.navigate(['/workspaces', this.openId], { queryParams: { folder: null }, queryParamsHandling: 'merge' }));
  }

  private run(request: Observable<unknown>, then?: () => void): void {
    request.subscribe({ next: () => { this.touched(); then?.(); }, error: this.fail });
  }

  private readonly fail = (e: unknown) => this.dialogs.toast(errorMessage(e), true);
}
