import { Component, input, model, signal } from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';

/** A password box with a Show button. With `rules`, it also checks the length and the mix of characters. */
@Component({
  selector: 'app-password-field',
  imports: [FormsModule],
  viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
  template: `
    <label class="form-label" [attr.for]="name()">{{ label() }}</label>
    <div class="password">
      <input [id]="name()" [name]="name()" [type]="show() ? 'text' : 'password'" class="form-control" required [pattern]="rules() ? pattern : ''" [autocomplete]="rules() ? 'new-password' : 'current-password'" [(ngModel)]="value" />
      <button type="button" class="btn btn-sm btn-ghost" [attr.aria-pressed]="show()" [attr.aria-label]="(show() ? 'Hide ' : 'Show ') + label().toLowerCase()" (click)="show.set(!show())">{{ show() ? 'Hide' : 'Show' }}</button>
    </div>
    @if (rules()) { <p class="field-note">At least 8 characters, with a letter and a number.</p> }
    <p class="field-error">{{ rules() ? 'Use at least 8 characters, with a letter and a number.' : 'Enter your password.' }}</p>
  `,
  styles: `:host { display: block; } .password { position: relative; } .form-control { padding-right: 4.75rem; } .btn { position: absolute; right: .25rem; top: .25rem; width: 4rem; --bs-btn-color: var(--ink-2); }`,
})
export class PasswordFieldComponent {
  readonly name = input.required<string>();
  readonly label = input('Password');
  readonly rules = input(false);
  readonly value = model('');
  protected readonly show = signal(false);
  protected readonly pattern = '(?=.*[A-Za-z])(?=.*\\d).{8,72}';
}
