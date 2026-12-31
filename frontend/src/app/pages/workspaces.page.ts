import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { GuideService } from '../core/guides';
import { NoteListItem } from '../core/models';
import { NoteService } from '../core/note.service';
import { PlainPipe, WhenPipe, plural, ready } from '../core/text';
import { WorkspaceService } from '../core/workspace.service';
import { WorkspaceStore } from '../core/workspace.store';
import { BonesComponent, CountComponent, DrawerComponent, GlideDirective } from '../components/ui';

const WEEK_ROWS = 3;

/** Home: the last note, this week, first steps, and every workspace. */
@Component({
  selector: 'app-workspaces-page',
  imports: [FormsModule, RouterLink, DrawerComponent, BonesComponent, CountComponent, GlideDirective, WhenPipe, PlainPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Home</h1>
        <button type="button" class="btn" [class.btn-main]="!last()" data-guide="new-workspace" (click)="creating.set(true)"><svg class="icon"><use href="#i-plus" /></svg>New workspace</button>
      </div>
      @if (store.allError() && !store.all()) {
        <div class="empty card-box"><h2>Your workspaces could not be loaded</h2><p>{{ store.allError() }}</p><button type="button" class="btn btn-main" (click)="load()">Try again</button></div>
      } @else if (!store.all() || !recent()) {
        <div class="grid" role="status" aria-label="Loading"><div class="lead-card ghost bones"><span class="bone line w40"></span><span class="bone big"></span><span class="bone line w75"></span></div><div class="card-box"><app-bones [rows]="4" /></div></div>
      } @else {
        <div class="grid arrive">
          @if (last(); as n) {
            <section class="lead-card" aria-label="Your last note">
              <p class="kicker">Last edited {{ n.updatedAt | when }} in {{ nameOf(n) }}</p>
              <h2>{{ n.title }}</h2>
              <p class="text">{{ (n.snippet | plain) || 'This note is empty so far.' }}</p>
              <a class="btn open" [routerLink]="['/workspaces', n.workspaceId]" [queryParams]="{ note: n.id }">Continue writing<svg class="icon"><use href="#i-arrow-right" /></svg></a>
              <dl class="facts">
                <div><dt>Edited this week</dt><dd><app-count [value]="weekTotal()" /></dd></div>
                <div><dt>All notes</dt><dd><app-count [value]="noteTotal()" /></dd></div>
                <div><dt>Workspaces</dt><dd><app-count [value]="store.all()!.length" /></dd></div>
              </dl>
            </section>
            <section class="card-box week" aria-labelledby="week">
              <h2 id="week">This week</h2>
              <p>Notes by the day they were last edited</p>
              <div class="days" appGlide role="group" aria-label="Day">
                @for (d of week(); track d.key) {
                  <button type="button" [class.on]="d.key === day()" [class.today]="$last" [attr.aria-pressed]="d.key === day()" [attr.aria-label]="d.full + ', ' + d.notes.length + ' notes'" (click)="picked.set(d.key)"><span>{{ d.name }}</span><b class="num">{{ d.date }}</b><i [class.some]="d.notes.length"></i></button>
                }
              </div>
              <ul class="rows">
                @for (n of dayNotes().slice(0, rows); track n.id) {
                  <li><a class="row-strip" [routerLink]="['/workspaces', n.workspaceId]" [queryParams]="{ note: n.id }"><span class="grow"><strong class="truncate d-block" [title]="n.title">{{ n.title }}</strong><span class="muted small-text truncate d-block">{{ nameOf(n) }}</span></span><time class="muted small-text">{{ n.updatedAt | when }}</time></a></li>
                } @empty { <li class="quiet muted">Nothing was edited on this day.</li> }
              </ul>
              @if (dayNotes().length > rows) { <p class="muted small-text more">And {{ dayNotes().length - rows }} more. Use Search notes to find them.</p> }
            </section>
          }
          @if (startOpen()) {
            <section class="card-box start" aria-labelledby="start">
              <div class="start-head"><h2 id="start">Start here</h2><span class="num muted small-text">{{ doneCount() }} of {{ steps().length }} done</span></div>
              <ol>
                @for (s of steps(); track s.title) {
                  <li [class.done]="s.done"><span class="tick" aria-hidden="true">@if (s.done) { <svg class="icon"><use href="#i-check" /></svg> }</span>
                    <span class="grow"><strong>{{ s.title }}</strong><span class="muted small-text d-block">{{ s.text }}</span></span>
                    @if (!s.done && (doneCount() || s === nextStep())) { <button type="button" class="btn btn-sm raised" [attr.aria-label]="'Show me: ' + s.title" (click)="guides.show(s.job)">Show me</button> }
                  </li>
                }
              </ol>
              @if (last()) { <button type="button" class="btn btn-sm btn-ghost hide" (click)="guides.hideStart()">Hide this list</button> }
            </section>
          }
        </div>
        <div data-guide="workspaces">
          @for (group of groups(); track group.title) {
            <h2 class="group">{{ group.title }}</h2>
            <ul class="cards">
              @for (w of group.items; track w.id) {
                <li><a class="card-box ws" [routerLink]="['/workspaces', w.id]">
                  <strong class="truncate" [title]="w.name">{{ w.name }}</strong>
                  <span class="desc">{{ w.description || (w.permission === 'Owner' ? 'No description yet' : 'Shared by ' + w.ownerName) }}</span>
                  <span class="foot"><span class="num"><svg class="icon"><use href="#i-note" /></svg>{{ count(w.noteCount) }}</span><span class="truncate"><svg class="icon"><use [attr.href]="w.memberCount > 1 ? '#i-users' : '#i-user'" /></svg>{{ who(w) }}</span></span>
                </a></li>
              }
            </ul>
          }
        </div>
      }
    </div>
    @if (creating()) {
      <app-drawer #drawer heading="New workspace" (closed)="creating.set(false)">
        <p class="muted">A workspace is like a notebook. Keep one for each subject, project or team.</p>
        <form #form="ngForm" class="stack" novalidate (ngSubmit)="create(form, $event)">
          <div>
            <label class="form-label" for="name">Name</label>
            <input id="name" name="name" class="form-control" required maxlength="100" pattern=".*\\S.*" placeholder="Academics" autocomplete="off" [(ngModel)]="name" />
            <p class="field-error">Give the workspace a name.</p>
          </div>
          <div>
            <label class="form-label" for="description">What is it for? <span class="optional">(optional)</span></label>
            <input id="description" name="description" class="form-control" maxlength="300" placeholder="Lecture notes and revision" autocomplete="off" [(ngModel)]="description" />
          </div>
          <button type="submit" class="btn btn-main" [attr.aria-busy]="busy()">Create workspace</button>
        </form>
      </app-drawer>
    }
  `,
  styles: `
    .grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 1.25rem; align-items: stretch; }
    .lead-card { display: flex; flex-direction: column; align-items: flex-start; min-height: 100%; } .kicker { margin: 0; font-size: .875rem; color: rgb(255 255 255 / .92); overflow-wrap: anywhere; }
    .lead-card h2 { margin: .75rem 0 .5rem; font-size: clamp(1.75rem, 1.2rem + 1.7vw, 2.5rem); line-height: 1.12; letter-spacing: -.028em; color: #fff; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; padding-bottom: .08em; }
    .text { margin: 0 0 1.5rem; max-width: 52ch; color: rgb(255 255 255 / .92); display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; font-size: 1.0625rem; }
    .open { --bs-btn-bg: #fff; --bs-btn-color: #101828; --bs-btn-hover-bg: #e7eef8; --bs-btn-hover-color: #101828; --bs-btn-active-bg: #e7eef8; --bs-btn-active-color: #101828; }
    .facts { width: 100%; margin-top: auto; padding-top: 1.75rem; background: none; } .facts > div { padding-block: .75rem; }
    .ghost { gap: 1rem; min-height: 20rem; } .ghost .bone { background: rgb(255 255 255 / .22); } .ghost .big { width: 70%; height: 2.5rem; } .w40 { width: 40%; } .w75 { width: 75%; }
    .days { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .25rem; margin-bottom: .75rem; } .days ::ng-deep > .glide { border-radius: 18px; background: var(--main); }
    .days button { position: relative; display: grid; justify-items: center; gap: .125rem; padding: .625rem 0 .5rem; border: 0; border-radius: 18px; background: none; color: var(--ink-3); font-size: .8125rem; }
    .days b { font-size: 1.0625rem; color: var(--ink); } .days i { width: .3125rem; height: .3125rem; border-radius: 9px; } .days i.some { background: var(--blue); }
    .days .today:not(.on) { background: var(--well); } .days .on, .days .on b { color: var(--on-main); } .days .on i.some { background: currentColor; }
    ol .raised { --bs-btn-bg: var(--surface); }
    a.row-strip { color: inherit; text-decoration: none; padding-right: 1rem; } .quiet { padding: .75rem 0; font-size: .90625rem; } .more { margin: .75rem 0 0; }
    .start { grid-column: 1 / -1; } .start-head { display: flex; justify-content: space-between; align-items: baseline; } .start h2 { margin: 0 0 .75rem; }
    ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(12.5rem, 1fr)); gap: .5rem; }
    ol li { display: flex; flex-wrap: wrap; align-items: flex-start; align-content: flex-start; gap: .75rem; padding: 1rem; border-radius: 20px; background: var(--well); } .grow { flex: 1; min-width: 0; }
    .tick { display: grid; place-items: center; align-self: flex-start; width: 1.5rem; height: 1.5rem; border-radius: 9px; box-shadow: inset 0 0 0 1.5px var(--ink-3); } .done .tick { box-shadow: none; color: var(--good); } .done strong { color: var(--ink-2); font-weight: 500; } ol .grow { flex-basis: 7rem; } ol .btn { width: 100%; background: var(--surface); } ol .btn-main { background: var(--main); }
    .hide { margin: .75rem 0 -.5rem -.75rem; }
    .group { margin: 2rem 0 .75rem; } .cards { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr)); gap: 1rem; } .cards li { min-width: 0; }
    .ws { display: flex; flex-direction: column; gap: .25rem; height: 100%; padding: 1.25rem; color: inherit; text-decoration: none; } .ws strong { font-size: 1.0625rem; letter-spacing: -.01em; }
    .desc { color: var(--ink-2); font-size: .90625rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .foot { display: flex; gap: 1rem; margin-top: auto; padding-top: 1rem; font-size: .84375rem; color: var(--ink-3); } .foot span { display: inline-flex; align-items: center; gap: .375rem; white-space: nowrap; } .foot .icon { width: 1rem; height: 1rem; }
    @media (hover: hover) { .ws:hover { box-shadow: 0 0 0 1px color-mix(in srgb, var(--blue) 40%, transparent), 0 18px 32px -22px rgb(16 24 40 / .4); } .days button:not(.on):hover { background: var(--well); } }
    @media (prefers-reduced-motion: no-preference) { .ws { transition: box-shadow .15s ease, transform .15s var(--ease); } .ws:active { transform: scale(.99); } }
    @media (max-width: 1180px) { .grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 767px) { .page-head { align-items: center; } .facts { grid-template-columns: repeat(3, minmax(0, 1fr)); } .facts > div { padding: .625rem .5rem .625rem .625rem; } .facts dt { font-size: .75rem; min-height: 2.25em; } }
    @media (max-width: 359px) { .facts > div { padding-inline: .5rem .25rem; } .facts dt { font-size: .6875rem; } }
  `,
})
export class WorkspacesPage {
  protected readonly store = inject(WorkspaceStore);
  protected readonly guides = inject(GuideService);
  private readonly workspaces = inject(WorkspaceService);
  private readonly notes = inject(NoteService);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);
  private readonly drawer = viewChild<DrawerComponent>('drawer');

  protected readonly recent = signal<NoteListItem[] | null>(null);
  private readonly weekNotes = signal<NoteListItem[]>([]);
  protected readonly weekTotal = signal(0);
  protected readonly noteTotal = signal(0);
  protected readonly creating = signal(false);
  protected readonly busy = signal(false);
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly picked = signal('');
  protected readonly rows = WEEK_ROWS;

  protected readonly last = computed(() => this.recent()?.[0]);
  private readonly names = computed(() => new Map((this.store.all() ?? []).map((w) => [w.id, w.name])));
  protected readonly week = computed(() => Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    const key = date.toDateString();
    return {
      key, date: date.getDate(),
      name: date.toLocaleDateString('en-GB', { weekday: 'short' }),
      full: date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
      notes: this.weekNotes().filter((n) => new Date(n.updatedAt).toDateString() === key),
    };
  }));
  /** Opens on the newest day that has something in it. */
  protected readonly day = computed(() => this.picked() || ([...this.week()].reverse().find((d) => d.notes.length) ?? this.week()[6]).key);
  protected readonly dayNotes = computed(() => this.week().find((d) => d.key === this.day())?.notes ?? []);
  protected readonly groups = computed(() => {
    const all = this.store.all() ?? [];
    return [
      { title: 'Your workspaces', items: all.filter((w) => w.permission === 'Owner' && !w.isArchived) },
      { title: 'Shared with you', items: all.filter((w) => w.permission !== 'Owner' && !w.isArchived) },
      { title: 'Archived', items: all.filter((w) => w.isArchived) },
    ].filter((g) => g.items.length);
  });

  // ---------- Start here ----------
  protected readonly steps = computed(() => {
    const own = (this.store.all() ?? []).filter((w) => w.permission === 'Owner' && !w.isArchived);
    return [
      { title: 'Create a workspace', text: 'One for each subject or project', job: 'workspace', done: own.length > 0 },
      { title: 'Write a note', text: 'It saves by itself', job: 'write', done: own.some((w) => w.noteCount > 0) },
      { title: 'Link two notes', text: 'Type [[ and pick a note', job: 'link', done: this.guides.linked() },
      { title: 'Invite someone', text: 'To read or to edit', job: 'invite', done: own.some((w) => w.memberCount > 1) },
    ];
  });
  protected readonly doneCount = computed(() => this.steps().filter((s) => s.done).length);
  protected readonly nextStep = computed(() => this.steps().find((s) => !s.done));
  protected readonly startOpen = computed(() => !this.guides.startHidden() && this.doneCount() < this.steps().length);

  constructor() { this.load(); }

  protected load(): void {
    this.store.loadAll();
    const weekStart = new Date(new Date().setHours(0, 0, 0, 0) - 6 * 86_400_000).toISOString();
    this.notes.search(null, { pageSize: 1 }).subscribe({
      next: (r) => { this.noteTotal.set(r.totalCount); this.recent.set(r.items); },
      error: () => this.recent.set([]),
    });
    this.notes.search(null, { updatedFrom: weekStart, pageSize: 100 }).subscribe({
      next: (r) => { this.weekNotes.set(r.items); this.weekTotal.set(r.totalCount); },
      error: () => {},
    });
  }

  protected nameOf(note: NoteListItem): string { return this.names().get(note.workspaceId) ?? 'a workspace'; }
  protected count(notes: number): string { return plural(notes, 'note'); }
  protected who(w: { memberCount: number; permission: string }): string {
    if (w.permission !== 'Owner') return w.permission === 'Editor' ? 'You can edit' : 'You can read';
    return w.memberCount > 1 ? `Shared with ${w.memberCount - 1}` : 'Only you';
  }

  protected create(form: NgForm, event: Event): void {
    if (!ready(form, event)) return;
    this.busy.set(true);
    this.workspaces.create(this.name().trim(), this.description().trim()).subscribe({
      next: (w) => { this.drawer()?.close(); this.router.navigate(['/workspaces', w.id]); },
      error: (e) => { this.busy.set(false); this.dialogs.toast(errorMessage(e), true); },
    });
  }
}
