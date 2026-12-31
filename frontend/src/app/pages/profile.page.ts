import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { PasswordFieldComponent } from '../components/password-field.component';
import { GlideDirective } from '../components/ui';
import { AuthService } from '../core/auth.service';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { ready } from '../core/text';
import { theme, toggleTheme } from '../core/theme';

@Component({
  selector: 'app-profile-page',
  imports: [FormsModule, PasswordFieldComponent, GlideDirective],
  template: `
    <div class="page narrow">
      <div class="page-head"><div><h1>Your profile</h1><p>Signed in as {{ auth.user()?.email }}</p></div></div>
      <div class="stack">
        <form #nameForm="ngForm" class="card-box" novalidate (ngSubmit)="saveName(nameForm, $event)">
          <h2>Name</h2><p>Shown to people in your shared workspaces and in version history.</p>
          <label class="form-label" for="name">Full name</label>
          <input id="name" name="name" class="form-control" required maxlength="100" pattern=".*\\S.*" autocomplete="name" [(ngModel)]="name" />
          <p class="field-error">Enter your name.</p>
          <button type="submit" class="btn btn-main mt-3" [attr.aria-busy]="busy() === 'name'">Save name</button>
        </form>
        <section class="card-box look">
          <div><h2>Colours</h2><p>Choose what is easier on your eyes.</p></div>
          <div class="track" appGlide role="group" aria-label="Colours">
            @for (t of themes; track t.id) { <button type="button" [class.on]="theme() === t.id" [attr.aria-pressed]="theme() === t.id" (click)="theme() !== t.id && toggleTheme()">{{ t.label }}</button> }
          </div>
        </section>
        <form #passwordForm="ngForm" class="card-box" novalidate (ngSubmit)="changePassword(passwordForm, $event)">
          <h2>Password</h2><p>Use one that you do not use anywhere else.</p>
          <div class="stack">
            <app-password-field name="current" label="Current password" [(value)]="current" />
            <app-password-field name="next" label="New password" [rules]="true" [(value)]="next" />
            <div><button type="submit" class="btn" [attr.aria-busy]="busy() === 'password'">Change password</button></div>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: `.look { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; } .look h2, .look p { margin: 0; } .look p { color: var(--ink-2); font-size: .90625rem; }`,
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  private readonly dialogs = inject(DialogService);
  protected readonly theme = theme;
  protected readonly toggleTheme = toggleTheme;
  protected readonly themes = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];
  protected readonly name = signal(this.auth.user()?.fullName ?? '');
  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly busy = signal<'' | 'name' | 'password'>('');

  constructor() {
    // A cached session can outlive an admin suspension. Let the interceptor
    // handle 401, and avoid overwriting a name the user has started editing.
    const initial = this.name();
    this.auth.profile().pipe(takeUntilDestroyed()).subscribe({
      next: (user) => {
        if (this.name() === initial) this.name.set(user.fullName);
      },
      error: (e) => {
        if (e.status !== 401) this.dialogs.toast(errorMessage(e), true);
      },
    });
  }

  protected saveName(form: NgForm, event: Event): void {
    if (!ready(form, event)) return;
    this.busy.set('name');
    this.auth.updateName(this.name().trim()).subscribe({
      next: () => { this.busy.set(''); this.dialogs.toast('Name saved'); },
      error: this.fail,
    });
  }

  protected changePassword(form: NgForm, event: Event): void {
    if (!ready(form, event)) return;
    this.busy.set('password');
    this.auth.changePassword(this.current(), this.next()).subscribe({
      next: () => {
        this.busy.set('');
        form.resetForm();
        this.dialogs.toast('Password changed');
      },
      error: this.fail,
    });
  }

  private readonly fail = (e: unknown) => { this.busy.set(''); this.dialogs.toast(errorMessage(e), true); };
}
