import { Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DialogService } from '../core/dialog.service';
import { Folder } from '../core/models';
import { SyncQueueService } from '../core/sync-queue.service';
import { initials } from '../core/text';
import { theme, toggleTheme } from '../core/theme';
import { WorkspaceStore } from '../core/workspace.store';
import { LogoComponent } from './logo.component';
import { SidebarTreeComponent } from './sidebar-tree.component';
import { GlideDirective, MenuComponent, OptionsComponent } from './ui';

/** The floating menu: which workspace is open, its pages and folders, and the account. A drawer on small screens. */
@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive, LogoComponent, MenuComponent, OptionsComponent, GlideDirective, SidebarTreeComponent],
  template: `
    <div class="top">
      <a class="brand" routerLink="/workspaces" aria-label="Note Sync, home" (click)="picked.emit()"><app-logo [small]="rail()" /></a>
      <button type="button" class="tool close" aria-label="Close menu" (click)="picked.emit()"><svg class="icon"><use href="#i-x" /></svg></button>
    </div>
    <button type="button" class="edge" [attr.aria-label]="rail() ? 'Show the full menu' : 'Shrink the menu'" [attr.data-tip]="rail() ? 'Show the full menu' : 'Shrink the menu'" (click)="toggleRail.emit()"><svg class="icon"><use [attr.href]="rail() ? '#i-right' : '#i-left'" /></svg></button>

    @if (store.workspace(); as w) {
      @if (!rail()) {
        <app-menu #switcher class="wide" kind="panel" align="left" width="17rem" buttonClass="switcher" [label]="'Workspace: ' + w.name + '. Change workspace'" (opened)="store.loadAll()">
          <ng-container trigger><span class="names"><small>Workspace</small><span class="truncate" [title]="w.name">{{ w.name }}</span></span><svg class="icon"><use href="#i-switch" /></svg></ng-container>
          <app-options noun="a workspace" [options]="choices()" [value]="'' + w.id" emptyText="Loading your workspaces…" (pick)="switcher.close(); go($event)" />
        </app-menu>
      }
    }

    <nav appGlide aria-label="Main">
      <a class="item" routerLink="/workspaces" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }" [attr.data-tip]="rail() ? 'Home' : null" aria-label="Home" (click)="picked.emit()"><svg class="icon"><use href="#i-home" /></svg><span>Home</span></a>
      @if (store.workspace(); as w) {
        <a class="item" [class.on]="page() === 'notes' && !store.folderId()" [routerLink]="['/workspaces', w.id]" [attr.data-tip]="rail() ? 'Notes' : null" aria-label="Notes" (click)="picked.emit()"><svg class="icon"><use href="#i-note" /></svg><span>Notes</span><span class="num count">{{ w.noteCount || '' }}</span></a>
        <a class="item" [class.on]="page() === 'map'" [routerLink]="['/workspaces', w.id, 'graph']" [attr.data-tip]="rail() ? 'Map' : null" aria-label="Map" (click)="picked.emit()"><svg class="icon"><use href="#i-map" /></svg><span>Map</span></a>
        <a class="item" [class.on]="page() === 'trash'" [routerLink]="['/workspaces', w.id, 'trash']" [attr.data-tip]="rail() ? 'Trash' : null" aria-label="Trash" (click)="picked.emit()"><svg class="icon"><use href="#i-trash" /></svg><span>Trash</span></a>
        <a class="item" [class.on]="page() === 'settings'" [routerLink]="['/workspaces', w.id, 'settings']" [attr.data-tip]="rail() ? 'Workspace settings' : null" aria-label="Workspace settings" (click)="picked.emit()"><svg class="icon"><use href="#i-settings" /></svg><span>Settings</span></a>
        @if (!rail()) {
          <div class="folders" data-guide="folders">
            <div class="heading"><h2>Folders</h2>
              @if (store.canEdit()) { <button type="button" class="tool sm" data-guide="new-folder" aria-label="New folder" data-tip="New folder" (click)="store.newFolder(null)"><svg class="icon"><use href="#i-plus" /></svg></button> }
            </div>
            @if (store.folders().length) { <app-sidebar-tree [folders]="store.folders()" [selectedId]="page() === 'notes' ? store.folderId() : undefined" (choose)="openFolder($event)" /> }
            @else { <p>{{ store.canEdit() ? 'Group notes by topic. Use + to add a folder.' : 'No folders here.' }}</p> }
          </div>
        }
      } @else {
        @if (auth.isAdmin()) { <a class="item" routerLink="/admin" routerLinkActive="on" [attr.data-tip]="rail() ? 'Admin' : null" aria-label="Admin" (click)="picked.emit()"><svg class="icon"><use href="#i-shield" /></svg><span>Admin</span></a> }
        <a class="item" routerLink="/profile" routerLinkActive="on" [attr.data-tip]="rail() ? 'Your profile' : null" aria-label="Your profile" (click)="picked.emit()"><svg class="icon"><use href="#i-user" /></svg><span>Your profile</span></a>
        @if (!rail() && active().length) {
          <div class="folders">
            <div class="heading"><h2>Workspaces</h2></div>
            @for (w of active(); track w.id) { <a class="item" [routerLink]="['/workspaces', w.id]" [title]="w.name" (click)="picked.emit()"><svg class="icon"><use href="#i-notes" /></svg><span class="truncate">{{ w.name }}</span><span class="num count">{{ w.noteCount || '' }}</span></a> }
          </div>
        }
      }
    </nav>

    <app-menu class="wide" side="up" align="left" [buttonClass]="rail() ? 'account rail' : 'account'" [label]="'Account: ' + (auth.user()?.fullName ?? '')">
      <ng-container trigger><span class="avatar">{{ initials() }}</span>@if (!rail()) { <span class="names"><span class="truncate">{{ auth.user()?.fullName }}</span><small class="truncate">{{ auth.user()?.email }}</small></span> }</ng-container>
      <a routerLink="/profile" (click)="picked.emit()"><svg class="icon"><use href="#i-user" /></svg>Your profile</a>
      @if (auth.isAdmin()) { <a routerLink="/admin" (click)="picked.emit()"><svg class="icon"><use href="#i-shield" /></svg>Admin</a> }
      <button type="button" (click)="toggleTheme()"><svg class="icon"><use [attr.href]="dark() ? '#i-sun' : '#i-moon'" /></svg>{{ dark() ? 'Light colours' : 'Dark colours' }}</button>
      <hr />
      <button type="button" (click)="signOut()"><svg class="icon"><use href="#i-logout" /></svg>Sign out</button>
    </app-menu>
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; gap: .75rem; height: 100%; padding: 1rem .75rem calc(.75rem + env(safe-area-inset-bottom)); color: #fff; background: var(--dock); }
    .top { display: flex; align-items: center; justify-content: space-between; padding: 0 .25rem; } .brand { color: #fff; text-decoration: none; border-radius: 14px; }
    .close { color: #fff; }
    .edge { display: none; }
    .wide { display: flex; }
    :host ::ng-deep :is(.switcher, .account) { display: flex; align-items: center; gap: .75rem; width: 100%; min-height: 3.5rem; padding: .5rem .75rem; border: 0; border-radius: 18px; background: rgb(255 255 255 / .1); color: #fff; text-align: left; font-size: .9375rem; font-weight: 600; }
    :host ::ng-deep .account { background: none; font-size: .90625rem; padding-inline: .5rem; } :host ::ng-deep .account.rail { justify-content: center; padding: 0; }
    :host ::ng-deep .account .avatar { background: #fff; color: #0d2c58; }
    .names { flex: 1; min-width: 0; display: grid; line-height: 1.3; } .names small { font-size: .8125rem; font-weight: 400; color: rgb(255 255 255 / .8); }
    nav { position: relative; flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; scrollbar-color: rgb(255 255 255 / .25) transparent; }
    nav ::ng-deep > .glide { border-radius: 16px; background: #fff; }
    .item { position: relative; display: flex; align-items: center; gap: .75rem; flex: none; min-height: 2.75rem; padding: 0 .75rem; border-radius: 16px; color: rgb(255 255 255 / .86); text-decoration: none; font-size: .90625rem; font-weight: 500; }
    .folders { min-width: 0; } .item { min-width: 0; } .item > span:first-of-type { flex: 1; min-width: 0; } .item.on { color: #101828; font-weight: 600; } .item.on .icon { color: #1565c0; }
    .count { font-size: .8125rem; opacity: .8; }
    .folders { margin-top: 1rem; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; align-content: start; } .folders p { margin: 0; padding: .25rem .75rem; font-size: .84375rem; color: rgb(255 255 255 / .8); }
    .heading { display: flex; align-items: center; justify-content: space-between; min-height: 2.25rem; padding-left: .75rem; } .heading h2 { margin: 0; font-size: .8125rem; font-weight: 500; letter-spacing: 0; color: rgb(255 255 255 / .8); } .heading .tool { color: #fff; }
    :host-context(.rail) .item { justify-content: center; padding: 0; } :host-context(.rail) .item > span { display: none; } :host-context(.rail) .top { justify-content: center; }
    :focus-visible, :host ::ng-deep :is(.switcher, .account):focus-visible { outline-color: #fff; outline-offset: -2px; } .item.on:focus-visible { outline-color: #1565c0; }
    @media (hover: hover) { .item:not(.on):hover, .tool:hover, :host ::ng-deep .account:hover { background: rgb(255 255 255 / .1); color: #fff; } :host ::ng-deep .switcher:hover { background: rgb(255 255 255 / .16); } .edge:hover { background: var(--main); color: var(--on-main); } }
    @media (prefers-reduced-motion: no-preference) { .item { transition: background-color .15s ease, color .15s ease; } }
    @media (min-width: 1024px) {
      .close { display: none; }
      .edge { position: absolute; z-index: 3; top: 1.5rem; right: -.875rem; display: grid; place-items: center; width: 1.875rem; height: 1.875rem; padding: 0; border: 0; border-radius: 99px; background: var(--surface); color: var(--ink); box-shadow: var(--float-shadow); }
      .edge::before { content: ''; position: absolute; inset: -.4rem; } .edge .icon { width: 1rem; height: 1rem; }
      :host { border-radius: 28px; }
    }
  `,
})
export class NavbarComponent {
  readonly page = input('');
  readonly rail = input(false);
  readonly toggleRail = output<void>();
  /** Something was chosen: a drawer should close. */
  readonly picked = output<void>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(WorkspaceStore);
  private readonly sync = inject(SyncQueueService);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);
  protected readonly dark = computed(() => theme() === 'dark');
  protected readonly toggleTheme = toggleTheme;
  protected readonly initials = computed(() => initials(this.auth.user()?.fullName));
  protected readonly choices = computed(() => (this.store.all() ?? []).map((w) => ({ value: String(w.id), label: w.isArchived ? `${w.name} (archived)` : w.name })));
  protected readonly active = computed(() => (this.store.all() ?? []).filter((w) => !w.isArchived).slice(0, 8));

  protected go(id: string): void {
    this.picked.emit();
    this.router.navigate(['/workspaces', id]);
  }

  protected openFolder(folder: Folder): void {
    this.picked.emit();
    // On a phone the list and the note take turns, so a folder shows its list.
    const keepNote = this.page() === 'notes' && innerWidth >= 768;
    this.router.navigate(['/workspaces', this.store.workspace()!.id], { queryParams: { folder: folder.id }, queryParamsHandling: keepNote ? 'merge' : '' });
  }

  protected async signOut(): Promise<void> {
    // Save first, and ask only about what could not be saved.
    if (this.sync.pendingCount()) await this.sync.flushAll();
    const count = this.sync.pendingCount();
    if (count) {
      const ok = await this.dialogs.confirm(
        'Sign out and lose edits?',
        `${count === 1 ? 'One note has' : `${count} notes have`} edits that are not saved to the server yet. Signing out removes them from this browser.`,
        'Sign out anyway', true);
      if (!ok) return;
    }
    this.sync.discardAll();
    this.auth.logout();
  }
}
