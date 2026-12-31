import { Component, ElementRef, HostListener, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, fromEvent, interval, map, merge, startWith } from 'rxjs';
import { GuideService, JOBS, PAGES } from '../core/guides';
import { AuthService } from '../core/auth.service';
import { SyncQueueService } from '../core/sync-queue.service';
import { WorkspaceStore } from '../core/workspace.store';
import { GuideComponent } from './guide.component';
import { NavbarComponent } from './navbar.component';
import { QuickSearchComponent } from './quick-search.component';
import { SyncStatusBadgeComponent } from './sync-status-badge.component';
import { MenuComponent } from './ui';

const RAIL_KEY = 'notesync.rail';
const WIDE = matchMedia('(min-width: 1024px)');

/** The frame round every signed-in page: the menu, the top bar, search, help, and the tab bar on phones. */
@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterOutlet, NavbarComponent, SyncStatusBadgeComponent, QuickSearchComponent, GuideComponent, MenuComponent],
  template: `
    @if (wide()) { <app-navbar [class.rail]="rail()" [page]="place().page" [rail]="rail()" (toggleRail)="toggleRail()" /> }
    @else { <dialog #drawer class="drawer" data-menu aria-label="Menu" (click)="outside($event)"><app-navbar [page]="place().page" (picked)="drawer.close()" /></dialog> }

    <div class="sheet">
      <header>
        @if (!wide()) { <button type="button" class="tool raised menu" data-guide="menu" aria-label="Open menu" (click)="openMenu()"><svg class="icon"><use href="#i-menu" /></svg></button> }
        <strong class="where truncate">{{ store.workspace()?.name ?? 'Note Sync' }}</strong>
        <button type="button" class="find" data-guide="search" aria-label="Search notes" (click)="searching.set(true)"><svg class="icon"><use href="#i-search" /></svg><span>Search notes</span><kbd>Ctrl K</kbd></button>
        <span class="end">
          <app-sync-status-badge data-guide="sync" />
          <app-menu #help kind="panel" label="Help" [tip]="true" buttonClass="tool raised" width="22rem" data-guide="help">
            <svg trigger class="icon"><use href="#i-help" /></svg>
            <div class="help">
              @if (about(); as a) {
                <div class="about"><h2>{{ a.title }}</h2><p>{{ a.text }}</p><button type="button" class="btn btn-main" (click)="help.close(); guides.show('page')">Show me this page</button></div>
              }
              @for (j of jobs(); track j.id) { <button type="button" class="pop-item" (click)="help.close(); guides.show(j.id)"><span>{{ j.question }}</span><svg class="icon"><use href="#i-right" /></svg></button> }
              @if (guides.anySeen()) { <button type="button" class="pop-item again" (click)="help.close(); guides.again()">{{ guides.off() ? 'Turn page guides on' : 'Show all page guides again' }}</button> }
            </div>
          </app-menu>
          @if (place().page === 'notes' && store.canEdit()) {
            <button type="button" class="btn btn-main new" data-guide="new" [attr.aria-busy]="store.creating()" (click)="store.newNote()"><svg class="icon"><use href="#i-plus" /></svg>New note</button>
          }
        </span>
      </header>
      <main #main>
        @if (store.error()) {
          <div class="empty"><h1>This workspace cannot be opened</h1><p>{{ store.error() }}</p>
            <div class="d-flex gap-2"><button type="button" class="btn" (click)="store.retry()">Try again</button><a class="btn btn-main" routerLink="/workspaces">Go to Home</a></div></div>
        }
        <div class="outlet" [hidden]="store.error()"><router-outlet /></div>
      </main>
      <nav class="tabs" aria-label="Quick menu">
        <a routerLink="/workspaces" [class.on]="place().page === 'home'"><svg class="icon"><use href="#i-home" /></svg>Home</a>
        @if (store.workspace(); as w) {
          <a [routerLink]="['/workspaces', w.id]" [class.on]="place().page === 'notes'"><svg class="icon"><use href="#i-note" /></svg>Notes</a>
          @if (store.canEdit()) { <button type="button" class="plus" data-guide="new" aria-label="New note" (click)="store.newNote()"><svg class="icon"><use href="#i-plus" /></svg></button> }
          <a [routerLink]="['/workspaces', w.id, 'graph']" [class.on]="place().page === 'map'"><svg class="icon"><use href="#i-map" /></svg>Map</a>
        } @else {
          <button type="button" (click)="searching.set(true)"><svg class="icon"><use href="#i-search" /></svg>Search</button>
          <a routerLink="/profile" [class.on]="place().page === 'profile'"><svg class="icon"><use href="#i-user" /></svg>Profile</a>
        }
        <button type="button" data-guide="menu" (click)="openMenu()"><svg class="icon"><use href="#i-menu" /></svg>Menu</button>
      </nav>
    </div>
    @if (searching()) { <app-quick-search (closed)="searching.set(false)" /> }
    <app-guide [page]="place().page" />
  `,
  styles: `
    :host { display: flex; gap: .75rem; height: 100dvh; padding: .75rem; }
    app-navbar { flex: none; width: 15.5rem; } app-navbar.rail { width: 4.75rem; }
    dialog app-navbar { width: 100%; } app-guide, app-quick-search { position: absolute; }
    .sheet { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--sheet); border-radius: 32px; overflow: clip; box-shadow: 0 0 0 1px var(--line); }
    header { display: flex; align-items: center; gap: .75rem; flex: none; padding: .875rem 1.25rem .75rem; }
    .find { display: flex; align-items: center; gap: .625rem; flex: 0 1 24rem; min-width: 0; min-height: 2.75rem; padding: 0 .75rem 0 1rem; border: 0; border-radius: 99px; background: var(--well); color: var(--ink-3); font-size: .90625rem; text-align: left; }
    .find span { flex: 1; } .find kbd { background: var(--surface); }
    .end { display: flex; align-items: center; gap: .5rem; margin-left: auto; }
    .help { max-height: min(36rem, calc(100dvh - 7rem)); overflow-y: auto; } .help .pop-item { justify-content: space-between; padding-block: .5rem; line-height: 1.35; } .help .pop-item .icon { width: 1rem; color: var(--ink-3); } .help .again { color: var(--blue); }
    .about { padding: 1rem; margin-bottom: .375rem; border-radius: 16px; background: var(--well); } .about h2 { margin: 0 0 .25rem; font-size: 1rem; } .about p { margin: 0 0 .75rem; color: var(--ink-2); font-size: .90625rem; }
    .where, .tabs { display: none; }
    main { flex: 1; min-height: 0; overflow-y: auto; } .outlet { height: 100%; } .outlet[hidden] { display: none; }
    @media (hover: hover) { .find:hover { background: var(--well-2); } }
    @media (max-width: 1023px) { :host { padding: 0; } .sheet { border-radius: 0; } header { padding: .75rem 1rem; } .find kbd { display: none; } }
    @media (max-width: 767px) {
      .menu, .new { display: none; }
      .where { display: block; flex: 1; font-size: 1.0625rem; letter-spacing: -.01em; } .find { flex: none; width: 2.75rem; padding: 0; justify-content: center; background: var(--surface); color: var(--ink); box-shadow: var(--card-shadow); } .find span { display: none; }
      header { gap: .5rem; padding: calc(.625rem + env(safe-area-inset-top)) 1rem .5rem; } .end { margin: 0; }
      .tabs { display: flex; align-items: center; justify-content: space-around; flex: none; padding: .375rem .5rem calc(.375rem + env(safe-area-inset-bottom)); background: var(--surface); box-shadow: 0 -1px 0 var(--line); }
      .tabs > * { display: grid; justify-items: center; align-content: center; gap: .125rem; flex: 1; min-height: 3.25rem; border: 0; border-radius: 16px; background: none; color: var(--ink-2); font-size: .75rem; font-weight: 500; text-decoration: none; }
      .tabs > .on { color: var(--ink); font-weight: 600; } .tabs > .on .icon { color: var(--blue); } .tabs .icon { width: 1.375rem; height: 1.375rem; }
      .tabs > .plus { flex: none; width: 3.25rem; height: 3.25rem; border-radius: 99px; background: var(--main); color: var(--on-main); }
      /* The keyboard needs the room while someone writes. */
      :host:has(textarea:focus) .tabs { display: none; }
    }
  `,
})
export class ShellComponent {
  protected readonly store = inject(WorkspaceStore);
  protected readonly guides = inject(GuideService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  protected readonly searching = signal(false);
  protected readonly rail = signal(localStorage.getItem(RAIL_KEY) === '1');
  protected readonly wide = toSignal(fromEvent<MediaQueryListEvent>(WIDE, 'change').pipe(map((e) => e.matches)), { initialValue: WIDE.matches });
  private readonly moved = this.router.events.pipe(filter((e) => e instanceof NavigationEnd));
  protected readonly place = toSignal(this.moved.pipe(map(() => this.read()), startWith(this.read())), { requireSync: true });

  protected readonly about = computed(() => PAGES[this.place().page]);
  /** Only what this person may do in the workspace that is open. */
  protected readonly jobs = computed(() => JOBS.filter((j) => {
    if (j.needs === 'admin') return this.auth.isAdmin();
    if (!j.needs || !this.store.workspace()) return true;
    return this.store.canEdit() && (j.needs === 'edit' || this.store.isOwner());
  }));

  constructor() {
    const sync = inject(SyncQueueService);
    // The notes page already refreshes permissions on its own timer.
    merge(interval(15000), fromEvent(document, 'visibilitychange')).pipe(takeUntilDestroyed()).subscribe((event) => {
      if (document.visibilityState !== 'visible' || sync.offline() || !this.store.workspace()) return;
      if (typeof event !== 'number' || this.place().page !== 'notes') this.store.reload();
    });
    effect(() => {
      const id = this.place().workspaceId;
      untracked(() => this.store.open(id));
    });
    effect(() => {
      // Back online: load whatever could not be loaded before.
      if (!sync.offline()) untracked(() => this.store.error() && this.store.retry());
    });
    sync.saved.pipe(takeUntilDestroyed()).subscribe((note) => { if (note.outgoingLinks.length) this.guides.markLinked(); });
    let path = '';
    this.moved.pipe(takeUntilDestroyed()).subscribe(() => {
      const next = this.router.url.split('?')[0];
      if (next !== path) this.main().nativeElement.scrollTop = 0;
      path = next;
    });
  }

  private read(): { page: string; workspaceId: number | null } {
    const child = this.route.snapshot.firstChild;
    return { page: child?.data['page'] ?? '', workspaceId: Number(child?.params['workspaceId']) || null };
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!document.querySelector('dialog[open]')) this.searching.set(true);
    }
  }

  protected openMenu(): void { this.drawer()?.nativeElement.showModal(); if (!this.store.workspace() && !this.store.all()) this.store.loadAll(); }
  protected outside(event: MouseEvent): void { if (event.target === event.currentTarget) this.drawer()?.nativeElement.close(); }
  protected toggleRail(): void {
    this.rail.update((r) => !r);
    localStorage.setItem(RAIL_KEY, this.rail() ? '1' : '0');
  }
}
