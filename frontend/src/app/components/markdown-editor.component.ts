import { Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { renderMarkdown } from '../core/markdown';
import { NoteDetail, Tag } from '../core/models';
import { NoteService } from '../core/note.service';
import { SyncQueueService } from '../core/sync-queue.service';
import { TagService } from '../core/tag.service';
import { FlatFolder } from '../core/workspace.service';
import { TagChipsComponent } from './tag-chips.component';
import { GlideDirective, MenuComponent, OptionsComponent } from './ui';
import { caretSpot, openLink } from './wiki-suggest';

type View = 'write' | 'split' | 'read';
type Format = 'heading' | 'bold' | 'list' | 'checklist' | 'code' | 'link';
const VIEW_KEY = 'notesync.view';

/** Title, tags, Markdown text and live preview. Every edit goes through the sync queue, which does the saving. */
@Component({
  selector: 'app-markdown-editor',
  imports: [TagChipsComponent, MenuComponent, OptionsComponent, GlideDirective],
  template: `
    <div class="head">
      <div class="title-row">
        <button type="button" class="tool raised back" aria-label="Back to the list" (click)="back.emit()"><svg class="icon"><use href="#i-left" /></svg></button>
        <textarea #heading class="title" rows="1" aria-label="Title" maxlength="200" placeholder="Give this note a title" enterkeyhint="next" [value]="title()" [title]="title()" [readOnly]="!canEdit()" (input)="edit({ title: oneLine($event) })" (keydown.enter)="toText($event)"></textarea>
        <div class="actions">
          @if (canEdit()) {
            <div class="track" appGlide role="group" aria-label="Show">
              @for (v of views(); track v.id) { <button type="button" [class.on]="activeView() === v.id" [attr.aria-pressed]="activeView() === v.id" [attr.data-tip]="v.hint" (click)="setView(v.id)">{{ v.label }}</button> }
            </div>
          }
          <button type="button" class="btn links" data-guide="links" [class.on]="linksOpen()" [attr.aria-pressed]="linksOpen()" [attr.aria-label]="'Links, ' + (note().backlinks.length + note().outgoingLinks.length)" data-tip="Notes linked to and from this one" (click)="toggleLinks.emit()">
            <svg class="icon"><use href="#i-link" /></svg><span class="word">Links</span><span class="num">{{ note().backlinks.length + note().outgoingLinks.length }}</span>
          </button>
          <app-menu data-guide="more" label="More actions" [tip]="true" buttonClass="tool more">
            <svg trigger class="icon"><use href="#i-more" /></svg>
            @if (canEdit()) { <button type="button" (click)="togglePin()"><svg class="icon"><use href="#i-pin" /></svg>{{ note().isPinned ? 'Unpin' : 'Pin to the top of the list' }}</button> }
            <button type="button" data-guide="history" (click)="history.emit()"><svg class="icon"><use href="#i-history" /></svg>Version history</button>
            @if (isOwner()) { <button type="button" data-guide="share" (click)="publish()"><svg class="icon"><use href="#i-globe" /></svg>{{ note().isPublic ? 'Stop sharing publicly' : 'Share a public link' }}</button> }
            <hr />
            <button type="button" (click)="download('md')"><svg class="icon"><use href="#i-download" /></svg>Download as Markdown (.md)</button>
            <button type="button" (click)="download('html')"><svg class="icon"><use href="#i-download" /></svg>Download as web page (.html)</button>
            @if (canEdit()) {
              <hr />
              <button type="button" class="text-risk" (click)="trash.emit()"><svg class="icon"><use href="#i-trash" /></svg>Move to trash</button>
            }
          </app-menu>
        </div>
      </div>
      <div class="meta">
        @if (canEdit()) {
          <app-menu #folder kind="panel" align="left" buttonClass="btn btn-sm folder" [label]="'Folder: ' + folderName() + '. Change folder'">
            <ng-container trigger><svg class="icon"><use href="#i-folder" /></svg><span class="truncate">{{ folderName() }}</span></ng-container>
            <app-options noun="a folder" [options]="folderOptions()" [value]="'' + (folderId() ?? '')" (pick)="folder.close(true); edit({ folderId: $event ? +$event : null })" />
          </app-menu>
        }
        <app-tag-chips [tags]="tags()" [all]="allTags()" [editable]="canEdit()" (add)="addTag($event)" (remove)="removeTag($event)" (create)="createTag()" />
        @if (note().isPinned) { <span class="flag"><svg class="icon"><use href="#i-pin" /></svg>Pinned</span> }
        @if (!canEdit()) { <span class="flag"><svg class="icon"><use href="#i-note" /></svg>You can read this note, not change it</span> }
      </div>
      @if (note().isPublic) {
        <div class="callout">
          <svg class="icon"><use href="#i-globe" /></svg>
          <span class="truncate">Anyone with <a [href]="publicUrl()" target="_blank" rel="noopener" [title]="publicUrl()">this link</a> can read the note</span>
          <button type="button" class="btn btn-sm raised" (click)="copyLink()"><svg class="icon"><use href="#i-copy" /></svg>Copy link</button>
        </div>
      }
      @if (error(); as message) {
        <div class="callout bad" role="alert">
          <span>Not saved. {{ message }}</span>
          <button type="button" class="btn btn-sm raised" (click)="sync.flush(note().id)">Try again</button>
          <button type="button" class="btn btn-sm btn-risk-quiet" (click)="discard()">Discard my edits</button>
        </div>
      }
      @if (activeView() !== 'read') {
        <div class="format" role="toolbar" aria-label="Format">
          @for (f of formats; track f.id) { <button type="button" class="tool" [attr.aria-label]="f.label" [attr.data-tip]="f.tip" (mousedown)="$event.preventDefault()" (click)="format(f.id)"><svg class="icon"><use [attr.href]="'#i-' + f.icon" /></svg></button> }
          <button type="button" class="btn btn-sm btn-ghost" data-guide="link-note" data-tip="Or type [[ in the text" (mousedown)="$event.preventDefault()" (click)="format('link')"><svg class="icon"><use href="#i-link" /></svg>Link a note</button>
        </div>
      }
    </div>
    <div class="body" [attr.data-view]="activeView()">
      @if (activeView() !== 'read') {
        <div class="pane">
          <textarea #area aria-label="Note text in Markdown" placeholder="Start writing. Type [[ to link another note." [value]="content()" (input)="onType($event)" (keydown)="onKey($event)" (click)="suggest()" (blur)="link.set(null)" (scroll)="link.set(null)"
            [attr.aria-expanded]="link() ? true : null" aria-autocomplete="list"></textarea>
          @if (link(); as l) {
            <div class="suggest pop menu-pop" role="listbox" aria-label="Notes to link to" [style.left.px]="l.left" [style.top.px]="l.top">
              @for (t of matches(); track t; let i = $index) {
                <button type="button" role="option" tabindex="-1" [class.at]="i === at()" [attr.aria-selected]="i === at()" (mousedown)="$event.preventDefault()" (click)="insertLink(t)"><svg class="icon"><use [attr.href]="i < found().length ? '#i-note' : '#i-plus'" /></svg><span class="truncate" [title]="t">{{ i < found().length ? t : 'Link to “' + t + '”, a new note' }}</span></button>
              } @empty { <p class="muted small-text">Type the name of a note</p> }
            </div>
          }
        </div>
      }
      @if (activeView() !== 'write') {
        <div class="prose" [innerHTML]="html()" (click)="onPreviewClick($event)"></div>
        @if (!content().trim()) { <p class="muted nothing">{{ activeView() === 'read' ? 'This note is empty.' : 'The formatted note shows here as you write.' }}</p> }
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; container-type: inline-size; }
    .head { display: grid; gap: .625rem; padding: .5rem 1.5rem .5rem; }
    .title-row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: .5rem 1rem; min-width: 0; }
    .back { display: none; }
    .title { flex: 1 1 16rem; min-width: 0; border: 0; background: none; color: inherit; font-size: 1.75rem; font-weight: 600; line-height: 1.25; letter-spacing: -.025em; padding: .25rem 0; border-radius: 8px; resize: none; field-sizing: content; max-height: 8.5em; overflow-y: auto; padding-bottom: .35rem; }
    .title:focus-visible { outline: none; } .title::placeholder { color: var(--ink-3); }
    .actions { display: flex; align-items: center; gap: .375rem; flex: none; margin-left: auto; }
    .links { --bs-btn-padding-x: 1rem; } .links .num { opacity: .75; }
    .meta { display: flex; flex-wrap: wrap; gap: .375rem .5rem; align-items: center; } :host ::ng-deep .folder { max-width: 15rem; }
    .flag { display: inline-flex; align-items: center; gap: .375rem; min-height: 2.25rem; padding: 0 .5rem; font-size: .84375rem; color: var(--ink-2); } .flag .icon { width: 1rem; height: 1rem; }
    .raised { --bs-btn-bg: var(--surface); }
    .format { display: flex; align-items: center; gap: .125rem; margin-left: -.625rem; }
    .body { flex: 1; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); padding: 0 .75rem .75rem; gap: .75rem; }
    .body[data-view='split'] { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .pane { position: relative; min-width: 0; min-height: 0; }
    .pane textarea { width: 100%; height: 100%; border: 0; resize: none; background: none; color: inherit; padding: .75rem .75rem 3rem; font-size: 1rem; line-height: 1.75; tab-size: 2; border-radius: 22px; }
    .pane textarea::placeholder { color: var(--ink-3); } .pane textarea:focus-visible { outline: none; }
    .prose { grid-column: -2; grid-row: 1; padding: .75rem .75rem 3rem; overflow-y: auto; min-width: 0; }
    [data-view='split'] .prose { padding: 1.25rem 1.5rem 3rem; background: var(--surface); border-radius: 26px; box-shadow: inset 0 0 0 1px var(--line); }
    .nothing { grid-column: -2; grid-row: 1; margin: 0; padding: 1.25rem 1.5rem; pointer-events: none; } [data-view='read'] .nothing { padding: .75rem; }
    .suggest { width: 18rem; max-width: calc(100% - 1rem); } .suggest .at { background: var(--well); } .suggest p { margin: 0; padding: .625rem .75rem; }
    @container (max-width: 620px) { .actions { margin-left: 0; } }
    @media (max-width: 767px) {
      .actions { margin-left: auto !important; } .back { display: inline-grid; } .head { padding: .25rem 1rem .25rem; } .title-row { gap: .5rem; } .title { flex: 1 1 100%; order: 3; font-size: 1.5rem !important; } .word { display: none; }
      .body { padding: 0 .25rem; } .format { overflow-x: auto; scrollbar-width: none; margin-right: -1rem; } .format .btn { padding-inline: .5rem; }
    }
  `,
})
export class MarkdownEditorComponent {
  readonly note = input.required<NoteDetail>();
  readonly folders = input<FlatFolder[]>([]);
  readonly allTags = input<Tag[]>([]);
  readonly canEdit = input(false);
  readonly isOwner = input(false);
  readonly linksOpen = input(false);
  /** A note that was just made: its title is ready to be typed over. */
  readonly fresh = input(false);
  readonly back = output<void>();
  readonly toggleLinks = output<void>();
  /** The note changed through something other than a text save. */
  readonly changed = output<NoteDetail>();
  /** The same, but not confirmed by the server yet. */
  readonly shown = output<NoteDetail>();
  readonly tagCreated = output<Tag>();
  readonly history = output<void>();
  readonly trash = output<void>();
  readonly openTitle = output<string>();

  protected readonly sync = inject(SyncQueueService);
  private readonly notes = inject(NoteService);
  private readonly tagService = inject(TagService);
  private readonly dialogs = inject(DialogService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');

  private readonly heading = viewChild.required<ElementRef<HTMLTextAreaElement>>('heading');
  private readonly width = signal(1000);

  protected readonly views = computed(() => {
    const all: { id: View; label: string; hint: string }[] = [
      { id: 'write', label: 'Write', hint: 'Only the text' },
      { id: 'split', label: 'Both', hint: 'Text and preview side by side' },
      { id: 'read', label: 'Preview', hint: 'Only the formatted note' },
    ];
    return this.roomForBoth() ? all : all.filter((v) => v.id !== 'split');
  });
  protected readonly formats: { id: Format; icon: string; label: string; tip: string }[] = [
    { id: 'heading', icon: 'heading', label: 'Heading', tip: 'Heading  ##' },
    { id: 'bold', icon: 'bold', label: 'Bold', tip: 'Bold  Ctrl B' },
    { id: 'list', icon: 'list', label: 'List', tip: 'List  -' },
    { id: 'checklist', icon: 'checklist', label: 'Checklist', tip: 'Checklist  - [ ]' },
    { id: 'code', icon: 'code', label: 'Code', tip: 'Code  `' },
  ];
  private readonly roomForBoth = computed(() => this.width() >= 640);
  protected readonly view = signal<View>((localStorage.getItem(VIEW_KEY) as View) ?? 'split');
  protected readonly activeView = computed<View>(() => (!this.canEdit() ? 'read' : this.view() === 'split' && !this.roomForBoth() ? 'write' : this.view()));

  // Suggestions while a [[link is being typed.
  protected readonly link = signal<{ from: number; query: string; left: number; top: number } | null>(null);
  protected readonly found = signal<string[]>([]);
  protected readonly at = signal(0);
  protected readonly matches = computed(() => {
    const query = this.link()?.query.trim() ?? '';
    const known = this.found();
    return query && !known.some((t) => t.toLowerCase() === query.toLowerCase()) ? [...known, query] : known;
  });
  private readonly wanted = new Subject<string>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const size = new ResizeObserver(([entry]) => this.width.set(entry.contentRect.width));
    size.observe(host);
    inject(DestroyRef).onDestroy(() => size.disconnect());
    this.wanted.pipe(
      debounceTime(120),
      switchMap((q) => this.notes.search(this.note().workspaceId, { q: q.trim(), pageSize: 20 }).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe((r) => {
      const query = (this.link()?.query ?? '').trim().toLowerCase();
      const titles = [...new Set((r?.items ?? []).filter((n) => n.id !== this.note().id && !/[[\]|]/.test(n.title)).map((n) => n.title))];
      // The server also finds words inside notes. For a link only the names count.
      this.found.set(titles.filter((t) => t.toLowerCase().includes(query)).slice(0, 6));
      this.at.set(0);
    });
    const id = computed(() => this.note().id);
    effect(() => { id(); untracked(() => this.link.set(null)); });
    effect(() => {
      id();
      if (this.fresh()) setTimeout(() => { const box = this.heading().nativeElement; box.focus(); box.select(); });
    });
  }

  // What is on screen: the unsaved draft if there is one, otherwise the server's copy.
  private readonly draft = computed(() => this.sync.draft(this.note().id));
  protected readonly title = computed(() => this.draft()?.title ?? this.note().title);
  protected readonly content = computed(() => this.draft()?.contentMarkdown ?? this.note().contentMarkdown);
  protected readonly folderId = computed(() => (this.draft() ? this.draft()!.folderId : this.note().folderId));
  protected readonly tags = computed(() => {
    const ids = this.draft()?.tagIds;
    return ids ? this.allTags().filter((t) => ids.includes(t.id)) : this.note().tags;
  });
  protected readonly error = computed(() => this.sync.errors().get(this.note().id));
  protected readonly folderOptions = computed(() => [{ value: '', label: 'No folder' }, ...this.folders().map((f) => ({ value: String(f.id), label: f.path }))]);
  protected readonly folderName = computed(() => this.folders().find((f) => f.id === this.folderId())?.name ?? 'No folder');
  protected readonly publicUrl = computed(() => `${location.origin}/public/${this.note().publicSlug}`);
  protected readonly html = computed(() =>
    // renderMarkdown has already removed everything unsafe. Angular's own pass would also strip data-title.
    this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(this.content(), this.note().outgoingLinks.map((l) => l.title))));

  /** Titles are one line. A pasted line break becomes a space. */
  protected oneLine(event: Event): string {
    const box = event.target as HTMLTextAreaElement;
    if (/[\r\n]/.test(box.value)) box.value = box.value.replace(/\s*[\r\n]+\s*/g, ' ');
    return box.value;
  }

  protected toText(event: Event): void {
    event.preventDefault();
    this.area()?.nativeElement.focus();
  }

  protected edit(change: Parameters<SyncQueueService['edit']>[1]): void {
    if (this.canEdit()) this.sync.edit(this.note(), change);
  }

  protected setView(view: View): void {
    this.view.set(view);
    localStorage.setItem(VIEW_KEY, view);
  }

  protected setTags(tags: Tag[]): void {
    this.edit({ tagIds: tags.map((t) => t.id) });
  }

  protected addTag(tag: Tag): void {
    this.setTags([...this.tags(), tag]);
  }

  protected removeTag(tag: Tag): void {
    const { id } = this.note();
    this.setTags(this.tags().filter((t) => t.id !== tag.id));
    this.dialogs.toast(`Tag “${tag.name}” removed`, false, () => this.note().id === id && this.addTag(tag));
  }

  protected async discard(): Promise<void> {
    if (await this.dialogs.confirm('Discard your edits?', 'The note goes back to the last saved version. Your unsaved text is lost.', 'Discard my edits', true)) this.sync.discard(this.note().id);
  }

  protected async createTag(): Promise<void> {
    const name = await this.dialogs.prompt('New tag', 'Name', 'Create tag', '', 50);
    if (!name) return;
    const colors = ['#1565C0', '#0E8A6D', '#B86E00', '#7A5BC4', '#C2416B', '#3F7D2C'];
    this.tagService.create(this.note().workspaceId, name, colors[this.allTags().length % colors.length]).subscribe({
      next: (tag) => {
        this.tagCreated.emit(tag);
        this.addTag(tag);
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  protected togglePin(): void {
    const before = this.note();
    this.shown.emit({ ...before, isPinned: !before.isPinned }); // shown at once, corrected if the server refuses
    this.notes.setPinned(before.id, !before.isPinned).subscribe({
      next: (note) => this.changed.emit(note),
      error: (e) => { this.shown.emit(before); this.dialogs.toast(errorMessage(e), true); },
    });
  }

  protected async publish(): Promise<void> {
    const note = this.note();
    const publishing = !note.isPublic;
    const ok = publishing
      ? await this.dialogs.confirm('Share a public link?', 'Anyone with the link can read this note, including later edits. You can stop sharing at any time.', 'Share link')
      : await this.dialogs.confirm('Stop sharing publicly?', 'The current link stops working. Sharing again makes a new link.', 'Stop sharing', true);
    if (!ok) return;
    this.notes.setPublic(note.id, publishing).subscribe({
      next: (result) => {
        this.changed.emit({ ...this.note(), ...result });
        this.dialogs.toast(publishing ? 'The note is public now. Copy its link above the text.' : 'The public link no longer works');
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  protected copyLink(): void {
    navigator.clipboard.writeText(this.publicUrl()).then(
      () => this.dialogs.toast('Link copied'),
      () => this.dialogs.toast('The browser blocked copying. Select the link and copy it by hand.', true));
  }

  /** The server exports what it has saved, so send any pending edit first. */
  protected async download(format: 'md' | 'html'): Promise<void> {
    const { id } = this.note();
    await this.sync.flush(id);
    if (this.sync.draft(id)) this.dialogs.toast('Exporting the last saved version. Your newest edits are not saved yet.', true);
    this.notes.export(id, format).subscribe({
      next: (blob) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${this.note().title.replace(/[\\/:*?"<>|]/g, '-')}.${format}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      },
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }

  // ---------- Writing ----------
  protected onType(event: Event): void {
    this.edit({ contentMarkdown: (event.target as HTMLTextAreaElement).value });
    this.suggest();
  }

  /** Shows matching notes under the caret while a [[link is being typed. */
  protected suggest(): void {
    const area = this.area()!.nativeElement;
    const open = area.selectionStart === area.selectionEnd ? openLink(area.value, area.selectionStart) : null;
    if (!open) return this.link.set(null);
    const spot = caretSpot(area, open.from);
    const below = spot.top + spot.line + 8;
    this.link.set({
      ...open,
      left: Math.max(8, Math.min(spot.left, area.clientWidth - 296)),
      top: below + 260 > area.clientHeight && spot.top > 280 ? spot.top - 268 : below,
    });
    this.wanted.next(open.query);
  }

  protected insertLink(title: string): void {
    const area = this.area()!.nativeElement;
    const open = this.link()!;
    const end = area.selectionStart + (area.value.startsWith(']]', area.selectionStart) ? 2 : 0);
    this.replace(open.from, end, `[[${title}]]`);
    this.link.set(null);
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.link() ? this.matches().length : 0;
    if (this.link() && event.key === 'Escape') { event.preventDefault(); return this.link.set(null); }
    if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      return this.at.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
    }
    if (count && (event.key === 'Enter' || event.key === 'Tab') && !event.isComposing) { event.preventDefault(); return this.insertLink(this.matches()[this.at()]); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') { event.preventDefault(); return this.format('bold'); }
    if (event.key === 'Tab') this.indent(event);
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) this.continueList(event);
  }

  protected format(kind: Format): void {
    const area = this.area()!.nativeElement;
    const [start, end] = [area.selectionStart, area.selectionEnd];
    const chosen = area.value.slice(start, end);
    if (kind === 'link') {
      this.replace(start, end, `[[${chosen}`);
      return this.suggest();
    }
    if (kind === 'bold' || (kind === 'code' && !chosen.includes('\n'))) {
      const mark = kind === 'bold' ? '**' : '`';
      this.replace(start, end, mark + chosen + mark);
      return area.setSelectionRange(start + mark.length, end + mark.length);
    }
    if (kind === 'code') return this.replace(start, end, `\`\`\`\n${chosen}\n\`\`\``);
    const from = area.value.lastIndexOf('\n', start - 1) + 1;
    const to = area.value.indexOf('\n', end) < 0 ? area.value.length : area.value.indexOf('\n', end);
    const prefix = { heading: '## ', list: '- ', checklist: '- [ ] ' }[kind];
    const lines = area.value.slice(from, to).split('\n');
    // The same button takes the mark away again.
    const on = lines.every((l) => l.startsWith(prefix) && (kind !== 'list' || !l.startsWith('- [')));
    this.replace(from, to, lines.map((l) => (on ? l.slice(prefix.length) : prefix + l.replace(/^(#{1,6} |- \[[ xX]\] |[-*+] )/, ''))).join('\n'));
  }

  /** Changes the text the way typing would, so Ctrl+Z still works and the input event saves it. */
  private replace(from: number, to: number, text: string): void {
    const area = this.area()!.nativeElement;
    area.focus();
    area.setSelectionRange(from, to);
    if (document.execCommand('insertText', false, text)) return;
    area.setRangeText(text, from, to, 'end');
    this.edit({ contentMarkdown: area.value });
  }

  /** Enter in a list starts the next item. Enter on an empty item ends the list. */
  private continueList(event: Event): void {
    const area = this.area()!.nativeElement;
    const caret = area.selectionStart;
    const from = area.value.lastIndexOf('\n', caret - 1) + 1;
    const match = /^(\s*)([-*+]|\d+\.)( \[[ xX]\])? (.*)$/.exec(area.value.slice(from, caret));
    if (!match || caret !== area.selectionEnd) return;
    event.preventDefault();
    if (!match[4].trim()) return this.replace(from, caret, '');
    const mark = /\d/.test(match[2]) ? `${parseInt(match[2], 10) + 1}.` : match[2];
    this.replace(caret, caret, `\n${match[1]}${mark}${match[3] ? ' [ ]' : ''} `);
  }

  /** Tab indents a list item. On any other line it moves focus as usual, so keyboard users are not trapped. */
  private indent(event: KeyboardEvent): void {
    const area = this.area()!.nativeElement;
    const lineStart = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
    const line = area.value.slice(lineStart);
    if (!/^\s*([-*+]|\d+\.)\s/.test(line) || (event.shiftKey && !line.startsWith('  '))) return;
    event.preventDefault();
    const caret = area.selectionStart + (event.shiftKey ? -2 : 2);
    this.replace(lineStart, lineStart + (event.shiftKey ? 2 : 0), event.shiftKey ? '' : '  ');
    area.setSelectionRange(Math.max(caret, lineStart), Math.max(caret, lineStart));
  }

  protected onPreviewClick(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest('a');
    if (!link) return;
    const title = link.dataset['title'];
    if (title !== undefined || link.getAttribute('href')?.startsWith('#')) event.preventDefault();
    if (title) this.openTitle.emit(title);
  }
}
