import { Component, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthShellComponent } from '../components/auth-shell.component';
import { PasswordFieldComponent } from '../components/password-field.component';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/errors';
import { ready } from '../core/text';

@Component({
  selector: 'app-register-page',
  imports: [FormsModule, RouterLink, AuthShellComponent, PasswordFieldComponent],
  template: `
    <app-auth-shell>
      <h1>Create your account</h1>
      <p class="sub">Then make your first workspace and start writing.</p>
      @if (error()) { <p class="callout bad" role="alert"><span>{{ error() }}</span></p> }
      <form #form="ngForm" (ngSubmit)="submit(form, $event)" novalidate>
        <div>
          <label class="form-label" for="name">Your name</label>
          <input id="name" name="name" class="form-control" required maxlength="100" pattern=".*\\S.*" autocomplete="name" [(ngModel)]="name" />
          <p class="field-error">Enter your name. People you share notes with see it.</p>
        </div>
        <div>
          <label class="form-label" for="email">Email</label>
          <input id="email" name="email" type="email" email class="form-control" required maxlength="150" autocomplete="username" [(ngModel)]="email" />
          <p class="field-error">Enter an email address such as name&#64;example.com.</p>
        </div>
        <app-password-field name="password" [rules]="true" [(value)]="password" />
        <button type="submit" class="btn btn-main" [attr.aria-busy]="busy()">Create account</button>
      </form>
      <p class="other">Already have an account? <a routerLink="/login">Sign in</a></p>
    </app-auth-shell>
  `,
  styleUrl: './auth.css',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected submit(form: NgForm, event: Event): void {
    if (this.busy() || !ready(form, event)) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.register(this.name().trim(), this.email().trim(), this.password()).subscribe({
      next: () => this.router.navigateByUrl('/workspaces'),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
