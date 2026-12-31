import { Component, inject, input, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthShellComponent } from '../components/auth-shell.component';
import { PasswordFieldComponent } from '../components/password-field.component';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/errors';
import { ready } from '../core/text';

@Component({
  selector: 'app-login-page',
  imports: [FormsModule, RouterLink, AuthShellComponent, PasswordFieldComponent],
  template: `
    <app-auth-shell>
      <h1>Sign in</h1>
      <p class="sub">Open your notes on this device.</p>
      @if (expired() && !error()) { <p class="callout" role="status"><span>You were signed out. Sign in to carry on. Edits that were not saved yet are kept in this browser.</span></p> }
      @if (error()) { <p class="callout bad" role="alert"><span>{{ error() }}</span></p> }
      <form #form="ngForm" (ngSubmit)="submit(form, $event)" novalidate>
        <div>
          <label class="form-label" for="email">Email</label>
          <input id="email" name="email" type="email" email class="form-control" required autocomplete="username" [(ngModel)]="email" />
          <p class="field-error">Enter an email address such as name&#64;example.com.</p>
        </div>
        <app-password-field name="password" [(value)]="password" />
        <button type="submit" class="btn btn-main" [attr.aria-busy]="busy()">Sign in</button>
      </form>
      <p class="other">New to Note Sync? <a routerLink="/register">Create an account</a></p>
    </app-auth-shell>
  `,
  styleUrl: './auth.css',
})
export class LoginPage {
  readonly returnUrl = input<string>();
  readonly expired = input<string>();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected submit(form: NgForm, event: Event): void {
    if (this.busy() || !ready(form, event)) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.login(this.email().trim(), this.password()).subscribe({
      next: () => {
        const url = this.returnUrl();
        this.router.navigateByUrl(url?.startsWith('/') && !url.startsWith('//') ? url : '/workspaces');
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
