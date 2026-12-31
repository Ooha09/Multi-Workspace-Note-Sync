import { Component, computed, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { BonesComponent, GlideDirective, MenuComponent } from '../components/ui';
import { AuthService } from '../core/auth.service';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { Member, Permission, Tag } from '../core/models';
import { TagService } from '../core/tag.service';
import { initials, plural, ready } from '../core/text';
import { WorkspaceService } from '../core/workspace.service';
import { WorkspaceStore } from '../core/workspace.store';

@Component({
  selector: 'app-settings-page',
  imports: [FormsModule, MenuComponent, GlideDirective, BonesComponent],
  template: `
    <div class="page narrow">
      <div class="page-head"><h1>Settings</h1></div>
      @if (store.workspace(); as w) {
        <div class="stack">
          @if (store.isOwner()) {
            <form #form="ngForm" class="card-box" novalidate (ngSubmit)="save(form, $event)">
              <h2>Details</h2><p>Everyone in the workspace sees these.</p>
              <div class="stack">
                <div>
                  <label class="form-label" for="name">Name</label>
                  <input id="name" name="name" class="form-control" required maxlength="100" pattern=".*\\S.*" autocomplete="off" [(ngModel)]="name" [disabled]="w.isArchived" />
                  <p class="field-error">Give the workspace a name.</p>
                </div>
                <div>
                  <label class="form-label" for="description">What is it for? <span class="optional">(optional)</span></label>
                  <input id="description" name="description" class="form-control" maxlength="300" autocomplete="off" [(ngModel)]="description" [disabled]="w.isArchived" />
                </div>
                @if (!w.isArchived) { <div><button type="submit" class="btn btn-main" [attr.aria-busy]="busy() === 'save'">Save details</button></div> }
              </div>
            </form>
          }
          <section class="card-box" data-guide="people">
            <h2>People</h2><p>Editors can change notes. Viewers can only read them.</p>
            @if (!members()) { <app-bones [rows]="w.memberCount || 1" /> }
            <ul class="rows">
              @for (m of members(); track m.userId) {
                <li class="row-strip person">
                  <span class="avatar" aria-hidden="true">{{ initials(m.fullName) }}</span>
                  <span class="grow"><strong class="truncate d-block" [title]="m.fullName">{{ m.fullName }}{{ m.userId === auth.userId() ? ' (you)' : '' }}</strong><span class="muted small-text email">{{ m.email }}</span></span>
                  @if (m.id && ((store.isOwner() && !w.isArchived) || m.userId === auth.userId())) {
                    <app-menu [label]="m.permission + '. Change access for ' + m.fullName" buttonClass="btn btn-sm raised">
                      <ng-container trigger>{{ m.permission }}<svg class="icon"><use href="#i-down" /></svg></ng-container>
                      @if (store.isOwner()) {
                        @for (p of permissions; track p.id) { <button type="button" (click)="setPermission(m, p.id)"><svg class="icon"><use [attr.href]="p.id === m.permission ? '#i-check' : '#i-' + p.icon" /></svg>{{ p.label }}</button> }
                        <hr />
                      }
                      <button type="button" class="text-risk" (click)="remove(m)"><svg class="icon"><use href="#i-logout" /></svg>{{ m.userId === auth.userId() ? 'Leave workspace' : 'Remove from workspace' }}</button>
                    </app-menu>
                  } @else { <span class="muted small-text role">{{ m.permission }}</span> }
                </li>
              }
            </ul>
            @if (store.isOwner() && !w.isArchived) {
              <form #inviteForm="ngForm" class="invite" novalidate (ngSubmit)="invite(inviteForm, $event)">
                <div class="grow"><label class="form-label" for="invite">Invite by email</label>
                  <input id="invite" name="invite" type="email" email required class="form-control" autocomplete="off" placeholder="name@example.com" [(ngModel)]="inviteEmail" />
                  <p class="field-error">Enter an email address such as name&#64;example.com.</p><p class="field-note">They need a Note Sync account first.</p></div>
                <div class="track" appGlide role="group" aria-label="What they can do">
                  @for (p of permissions; track p.id) { <button type="button" [class.on]="invitePermission() === p.id" [attr.aria-pressed]="invitePermission() === p.id" (click)="invitePermission.set(p.id)">{{ p.id }}</button> }
                </div>
                <button type="submit" class="btn" [attr.aria-busy]="busy() === 'invite'">Invite</button>
              </form>
            }
          </section>
          <section class="card-box">
            <h2>Tags</h2><p>{{ store.tags().length ? 'Mark notes across folders. Select a colour to change it.' : 'Tags mark notes across folders. Add the first one from any note with Add tag.' }}</p>
            <ul class="rows">
              @for (t of store.tags(); track t.id) {
                <li class="row-strip">
                  <input type="color" [attr.aria-label]="'Colour of ' + t.name" [value]="t.colorHex" [disabled]="!store.canEdit()" (change)="updateTag(t, { colorHex: value($event) })" />
                  <strong class="grow truncate" [title]="t.name">{{ t.name }}</strong>
                  @if (store.canEdit()) {
                    <app-menu [label]="'Change the tag ' + t.name" buttonClass="tool">
                      <svg trigger class="icon"><use href="#i-more" /></svg>
                      <button type="button" (click)="renameTag(t)"><svg class="icon"><use href="#i-pen" /></svg>Rename tag</button><hr />
                      <button type="button" class="text-risk" (click)="deleteTag(t)"><svg class="icon"><use href="#i-trash" /></svg>Delete tag</button>
                    </app-menu>
                  }
                </li>
              }
            </ul>
          </section>
          @if (store.isOwner()) {
            <section class="card-box">
              <h2>{{ w.isArchived ? 'This workspace is archived' : 'Archive or delete' }}</h2>
              <p>{{ w.isArchived ? 'Everyone can still read it. Bring it back to make changes.' : 'Archiving keeps everything readable but stops changes. Deleting removes it and all its notes for everyone.' }}</p>
              <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn" (click)="archive(!w.isArchived)">{{ w.isArchived ? 'Bring it back' : 'Archive workspace' }}</button>
                <button type="button" class="btn btn-risk-quiet" (click)="deleteWorkspace()">Delete workspace</button>
              </div>
            </section>
          }
        </div>
      } @else { <app-bones [rows]="3" height="12rem" /> }
    </div>
  `,
  styles: `
    .raised { --bs-btn-bg: var(--surface); } .role { padding-right: .75rem; } .email { overflow-wrap: anywhere; }
    .invite { display: flex; flex-wrap: wrap; align-items: flex-start; gap: .75rem; margin-top: 1.25rem; } .invite .grow { flex: 1 1 15rem; } .invite .track { margin-top: 1.8125rem; } .invite > .btn { margin-top: 1.8125rem; }
    input[type='color'] { width: 2.25rem; height: 2.25rem; padding: 0; border: 0; background: none; border-radius: 99px; flex: none; } input[type='color']::-webkit-color-swatch-wrapper { padding: .5rem; } input[type='color']::-webkit-color-swatch { border: 0; border-radius: 99px; } input[type='color']::-moz-color-swatch { border: 0; border-radius: 99px; }
    @media (max-width: 767px) { .invite .track, .invite > .btn { margin-top: 0; } .invite > .btn { flex: 1; } }
  `,
})
export class SettingsPage {
  readonly workspaceId = input.required({ transform: numberAttribute });
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(WorkspaceStore);
  private readonly workspaces = inject(WorkspaceService);
  private readonly tagService = inject(TagService);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly permissions: { id: Permission; label: string; icon: string }[] = [
    { id: 'Editor', label: 'Editor, can change notes', icon: 'pen' },
    { id: 'Viewer', label: 'Viewer, can only read', icon: 'note' },
  ];
  protected readonly members = signal<Member[] | null>(null);
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly inviteEmail = signal('');
  protected readonly invitePermission = signal<Permission>('Editor');
  protected readonly busy = signal<'' | 'save' | 'invite'>('');
  protected readonly initials = initials;

  constructor() {
    effect(() => {
      this.workspaceId();
      untracked(() => { this.members.set(null); this.loadMembers(); });
    });
    // Fill the form when a workspace opens, not on every refresh, so typing is never overwritten.
    const id = computed(() => this.store.workspace()?.id);
    effect(() => {
      id();
      const w = untracked(() => this.store.workspace());
      if (w) { this.name.set(w.name); this.description.set(w.description); }
    });
  }

  private loadMembers(): void {
    this.workspaces.members(this.workspaceId()).subscribe({ next: (m) => this.members.set(m), error: () => this.members.set([]) });
  }

  private run<T>(request: Observable<T>, done: (value: T) => void, failed?: () => void): void {
    request.subscribe({
      next: (value) => { this.busy.set(''); done(value); },
      error: (e) => { this.busy.set(''); this.dialogs.toast(errorMessage(e), true); failed?.(); },
    });
  }

  protected value(event: Event): string { return (event.target as HTMLInputElement).value; }

  protected save(form: NgForm, event: Event): void {
    if (!ready(form, event)) return;
    this.busy.set('save');
    this.run(this.workspaces.update(this.workspaceId(), this.name().trim(), this.description().trim()), (w) => {
      this.store.workspace.set(w);
      this.dialogs.toast('Details saved');
    });
  }

  protected invite(form: NgForm, event: Event): void {
    if (!ready(form, event)) return;
    this.busy.set('invite');
    this.run(this.workspaces.invite(this.workspaceId(), this.inviteEmail().trim(), this.invitePermission()), (m) => {
      form.resetForm();
      this.loadMembers();
      this.store.reload();
      this.dialogs.toast(`${m.fullName} can now open this workspace`);
    });
  }

  protected setPermission(member: Member, permission: Permission): void {
    if (member.permission === permission) return;
    const show = (p: Permission) => this.members.update((all) => all!.map((m) => (m.userId === member.userId ? { ...m, permission: p } : m)));
    show(permission);
    this.run(this.workspaces.setPermission(this.workspaceId(), member.id!, permission),
      () => this.dialogs.toast(`${member.fullName} can now ${permission === 'Editor' ? 'change notes' : 'only read notes'}`), () => show(member.permission));
  }

  protected async remove(member: Member): Promise<void> {
    const leaving = member.userId === this.auth.userId();
    const ok = leaving
      ? await this.dialogs.confirm(`Leave “${this.store.workspace()!.name}”?`, 'You lose access to its notes until the owner invites you again.', 'Leave workspace', true)
      : await this.dialogs.confirm(`Remove ${member.fullName}?`, 'They lose access at once. Notes they wrote stay here.', 'Remove', true);
    if (!ok) return;
    this.run(this.workspaces.removeMember(this.workspaceId(), member.id!), () => {
      if (leaving) return void this.router.navigate(['/workspaces']);
      this.members.update((all) => all!.filter((m) => m.userId !== member.userId));
      this.store.reload();
      this.dialogs.toast(`${member.fullName} was removed`);
    });
  }

  protected updateTag(tag: Tag, change: Partial<Tag>): void {
    this.store.tags.update((all) => all.map((t) => (t.id === tag.id ? { ...t, ...change } : t)));
    this.run(this.tagService.update({ ...tag, ...change }), () => this.store.reloadTags(), () => this.store.reloadTags());
  }

  protected async renameTag(tag: Tag): Promise<void> {
    const name = await this.dialogs.prompt('Rename tag', 'Name', 'Rename', tag.name, 50);
    if (name) this.updateTag(tag, { name });
  }

  protected async deleteTag(tag: Tag): Promise<void> {
    if (await this.dialogs.confirm(`Delete the tag “${tag.name}”?`, 'It is removed from every note. The notes stay.', 'Delete tag', true)) this.run(this.tagService.delete(tag.id), () => this.store.reloadTags());
  }

  protected archive(archived: boolean): void {
    this.run(this.workspaces.setArchived(this.workspaceId(), archived), (w) => {
      this.store.workspace.set(w);
      this.dialogs.toast(archived ? 'Workspace archived' : 'The workspace is active again', false, () => this.archive(!archived));
    });
  }

  protected async deleteWorkspace(): Promise<void> {
    const w = this.store.workspace()!;
    const ok = await this.dialogs.confirm(`Delete “${w.name}”?`, `Its ${plural(w.noteCount, 'note')}, their history and the trash are removed for everyone. This cannot be undone.`, 'Delete workspace', true, true);
    if (ok) this.run(this.workspaces.delete(w.id), () => { this.router.navigate(['/workspaces']); this.dialogs.toast(`“${w.name}” was deleted`); });
  }
}
