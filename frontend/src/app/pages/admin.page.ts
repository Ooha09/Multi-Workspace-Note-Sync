import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { BonesComponent, CountComponent, GlideDirective } from '../components/ui';
import { AdminService } from '../core/admin.service';
import { AuthService } from '../core/auth.service';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { AdminNote, AuditLog, Dashboard, Paged, User } from '../core/models';
import { WhenPipe, plural } from '../core/text';

type Tab = 'overview' | 'users' | 'notes' | 'logs';

@Component({
  selector: 'app-admin-page',
  imports: [DatePipe, DecimalPipe, WhenPipe, GlideDirective, BonesComponent, CountComponent],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Admin</h1>
        <div class="track" appGlide data-guide="tabs" role="group" aria-label="Part">
          @for (t of tabs; track t.id) { <button type="button" [class.on]="tab() === t.id" [attr.aria-pressed]="tab() === t.id" (click)="open(t.id)">{{ t.label }}</button> }
        </div>
      </div>

      @if (tab() === 'overview') {
        @if (stats(); as s) {
          <div class="top arrive">
            <section class="lead-card">
              <p class="kicker">Notes on the platform</p>
              <p class="value"><app-count [value]="s.totalNotes" /></p>
              <dl class="facts">
                <div><dt>Accounts</dt><dd>{{ s.totalUsers | number }}</dd><small>{{ s.totalUsers - s.activeUsers || 'None' }} suspended</small></div>
                <div><dt>Workspaces</dt><dd>{{ s.totalWorkspaces | number }}</dd></div>
                <div><dt>In the trash</dt><dd>{{ s.trashedNotes | number }}</dd></div>
                <div><dt>Text stored</dt><dd>{{ size(s.contentBytes) }}</dd><small>With history</small></div>
              </dl>
            </section>
            <section class="card-box check">
              <h2>{{ s.flaggedNotes ? 'What to do next' : 'Nothing to check' }}</h2>
              <p>{{ s.flaggedNotes ? reports(s.flaggedNotes) + ' and waiting for you.' : 'No public note is reported right now.' }}</p>
              <button type="button" class="btn" [class.btn-main]="s.flaggedNotes" (click)="openReported(s.flaggedNotes > 0)">{{ s.flaggedNotes ? 'See reported notes' : 'See public notes' }}</button>
              @if (s.publishedNotes) { <span class="muted small-text">{{ s.publishedNotes === 1 ? '1 note is public' : (s.publishedNotes | number) + ' notes are public' }}</span> }
            </section>
          </div>
          <h2 class="recent">Recent activity</h2>
        } @else { <app-bones [rows]="2" height="12rem" /> }
      }
      @if (tab() === 'users') {
        <label class="search" data-guide="accounts"><svg class="icon"><use href="#i-search" /></svg><input type="search" class="form-control" placeholder="Search by name or email" aria-label="Search accounts" autocomplete="off" (input)="search($event)" /></label>
        @if (users()) {
          <table class="strips">
            <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th>Status</th><th></th></tr></thead>
            <tbody>@for (u of users()?.items; track u.id) {
              <tr><td><strong>{{ u.fullName }}</strong><span class="muted small-text d-block">{{ u.email }}</span></td><td data-label="Role">{{ u.role }}</td><td data-label="Joined" class="nowrap">{{ u.createdAt | date: 'd MMM y' }}</td>
                <td data-label="Status"><span class="status" [class.off]="!u.isActive">{{ u.isActive ? 'Active' : 'Suspended' }}</span></td>
                <td class="end">@if (u.id !== auth.userId()) { <button type="button" class="btn btn-sm" [class.btn-risk-quiet]="u.isActive" (click)="toggleUser(u)">{{ u.isActive ? 'Suspend' : 'Reactivate' }}</button> }</td></tr>
            }</tbody>
          </table>
          @if (!users()?.items?.length) { <div class="empty"><h2>No account matches</h2><p>Try part of the name or of the email address.</p></div> }
        } @else { <app-bones [rows]="8" height="4rem" /> }
      }
      @if (tab() === 'notes') {
        <div class="track mb-3" appGlide data-guide="which" role="group" aria-label="Which public notes">
          @for (f of [false, true]; track f) { <button type="button" [class.on]="flaggedOnly() === f" [attr.aria-pressed]="flaggedOnly() === f" (click)="flaggedOnly.set(f); load(1)">{{ f ? 'Reported' : 'All public notes' }}</button> }
        </div>
        @if (notes()) {
          <table class="strips">
            <thead><tr><th>Note</th><th>Owner</th><th>Report</th><th></th></tr></thead>
            <tbody>@for (n of notes()?.items; track n.id) {
              <tr><td><a [href]="'/public/' + n.publicSlug" target="_blank" rel="noopener">{{ n.title }}</a></td><td data-label="Owner">{{ n.ownerName }}</td>
                <td data-label="Report">@if (n.isFlagged) { <span><span class="text-risk">{{ n.flagReason }}</span><span class="muted small-text d-block text-nowrap">{{ n.flaggedAt! | when }}</span></span> } @else { <span class="muted">None</span> }</td>
                <td class="end"><button type="button" class="btn btn-sm btn-risk-quiet" (click)="unpublish(n)">Stop sharing</button></td></tr>
            }</tbody>
          </table>
          @if (!notes()?.items?.length) { <div class="empty"><h2>{{ flaggedOnly() ? 'No reported notes' : 'No public notes' }}</h2><p>{{ flaggedOnly() ? 'When someone reports a public note, it shows here.' : 'Notes that people share with a public link show here.' }}</p></div> }
        } @else { <app-bones [rows]="5" height="4rem" /> }
      }
      @if (tab() === 'logs' && !logs()) { <app-bones [rows]="10" height="3rem" /> }
      @if (shownLogs().length) {
        <table class="strips log">
          <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Details</th></tr></thead>
          <tbody>@for (l of shownLogs(); track l.id) {
            <tr><td class="nowrap" [title]="l.createdAt | date: 'd MMM y, HH:mm:ss'">{{ l.createdAt | when }}</td><td data-label="Who">{{ l.userName ?? 'Visitor' }}</td><td data-label="What">{{ words(l.action) }}</td><td data-label="Details" class="muted">{{ l.details || (l.action.startsWith('Login') ? '' : l.entityType + ' ' + (l.entityId ?? '')) }}</td></tr>
          }</tbody>
        </table>
      }
      @if (paging(); as p) {
        @if (p.totalCount > p.pageSize) {
          <nav class="pages" aria-label="Pages">
            <button type="button" class="tool raised" aria-label="Previous page" data-tip="Previous page" [disabled]="p.page === 1" (click)="load(p.page - 1)"><svg class="icon"><use href="#i-left" /></svg></button>
            <span class="num">Page {{ p.page }} of {{ lastPage() }}</span>
            <button type="button" class="tool raised" aria-label="Next page" data-tip="Next page" [disabled]="p.page >= lastPage()" (click)="load(p.page + 1)"><svg class="icon"><use href="#i-right" /></svg></button>
          </nav>
        }
      }
    </div>
  `,
  styles: `
    .top { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr); gap: 1.25rem; } .kicker { margin: 0; } .value { margin: .25rem 0 1.5rem; font-size: clamp(2.625rem, 5.4vw, 3.875rem); font-weight: 600; line-height: 1.05; letter-spacing: -.035em; }
    .check { display: flex; flex-direction: column; align-items: flex-start; gap: .75rem; } .check > h2, .check > p { margin: 0; } .check .small-text { margin-top: auto; }
    .recent { margin: 2rem 0 .5rem; } .strips { table-layout: auto; } .log td { padding-block: .75rem; }
    .search { position: relative; display: block; max-width: 26rem; margin-bottom: .75rem; } .search .icon { position: absolute; left: 1rem; top: .8rem; color: var(--ink-3); z-index: 1; } .search .form-control { padding-left: 2.75rem; }
    .pages { display: flex; align-items: center; justify-content: center; gap: 1rem; margin-top: 1.5rem; } .tool:disabled { opacity: .4; }
    @media (max-width: 900px) { .top { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 767px) { .page-head .track { width: 100%; overflow-x: auto; scrollbar-width: none; } .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
})
export class AdminPage {
  protected readonly auth = inject(AuthService);
  private readonly admin = inject(AdminService);
  private readonly dialogs = inject(DialogService);
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' }, { id: 'users', label: 'Users' }, { id: 'notes', label: 'Public notes' }, { id: 'logs', label: 'Audit log' },
  ];
  protected readonly tab = signal<Tab>('overview');
  protected readonly stats = signal<Dashboard | null>(null);
  protected readonly users = signal<Paged<User> | null>(null);
  protected readonly notes = signal<Paged<AdminNote> | null>(null);
  protected readonly logs = signal<Paged<AuditLog> | null>(null);
  protected readonly flaggedOnly = signal(false);
  protected readonly shownLogs = computed(() => (this.tab() === 'overview' ? this.stats()?.recentActivity : this.logs()?.items) ?? []);
  protected readonly paging = computed<Paged<unknown> | null>(() => ({ overview: null, users: this.users(), notes: this.notes(), logs: this.logs() })[this.tab()]);
  protected readonly lastPage = computed(() => Math.ceil((this.paging()?.totalCount ?? 0) / (this.paging()?.pageSize ?? 1)));
  private query = '';
  private typing?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load(1);
  }

  protected open(tab: Tab): void {
    this.tab.set(tab);
    this.query = '';
    this.load(1);
  }

  protected openReported(reported: boolean): void {
    this.flaggedOnly.set(reported);
    this.open('notes');
  }

  protected reports(count: number): string { return `${plural(count, 'public note')} ${count === 1 ? 'is' : 'are'} reported`; }

  protected load(page: number): void {
    switch (this.tab()) {
      case 'overview': return this.run(this.admin.dashboard(), (r) => this.stats.set(r));
      case 'users': return this.run(this.admin.users(this.query, page), (r) => this.users.set(r));
      case 'notes': return this.run(this.admin.publicNotes(this.flaggedOnly(), page), (r) => this.notes.set(r));
      case 'logs': return this.run(this.admin.auditLogs(page), (r) => this.logs.set(r));
    }
  }

  protected search(event: Event): void {
    this.query = (event.target as HTMLInputElement).value;
    clearTimeout(this.typing);
    this.typing = setTimeout(() => this.load(1), 250);
  }

  protected async toggleUser(user: User): Promise<void> {
    if (user.isActive && !(await this.dialogs.confirm(`Suspend ${user.fullName}?`, 'They are signed out everywhere and cannot sign in until you reactivate them.', 'Suspend', true))) return;
    this.setActive(user, !user.isActive);
  }

  private setActive(user: User, isActive: boolean): void {
    this.run(this.admin.setActive(user.id, isActive), () => {
      this.load(this.users()?.page ?? 1);
      this.dialogs.toast(isActive ? `${user.fullName} can sign in again` : `${user.fullName} is suspended`, false, () => this.setActive(user, !isActive));
    });
  }

  protected async unpublish(note: AdminNote): Promise<void> {
    if (!(await this.dialogs.confirm(`Stop sharing “${note.title}”?`, 'The public link stops working. The owner keeps the note.', 'Stop sharing', true))) return;
    this.run(this.admin.unpublish(note.id), () => { this.load(1); this.dialogs.toast('The public link no longer works'); });
  }

  protected size(bytes: number): string {
    const power = Math.min(3, Math.floor(Math.log2(Math.max(bytes, 1)) / 10));
    return `${(bytes / 1024 ** power).toFixed(power ? 1 : 0)} ${['B', 'KB', 'MB', 'GB'][power]}`;
  }

  /** "NotePublished" reads better as "Note published". */
  protected words(action: string): string {
    if (action === 'LoginSucceeded') return 'Signed in';
    if (action === 'LoginFailed') return 'Could not sign in';
    return action.replace(/(?!^)([A-Z])/g, (c) => ` ${c.toLowerCase()}`);
  }

  private run<T>(request: Observable<T>, done: (value: T) => void): void {
    request.subscribe({ next: done, error: (e) => this.dialogs.toast(errorMessage(e), true) });
  }
}
