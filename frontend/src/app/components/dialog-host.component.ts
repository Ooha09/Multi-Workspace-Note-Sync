import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogRequest, DialogService, Toast } from '../core/dialog.service';
import { HoldComponent, OptionsComponent, PullDownDirective } from './ui';

/** Shows the confirm, prompt and choose dialogs, and the short messages in the corner. */
@Component({
  selector: 'app-dialog-host',
  imports: [FormsModule, HoldComponent, OptionsComponent, PullDownDirective],
  template: `
    <dialog #dialog (close)="onClose()" (click)="outside($event)" aria-labelledby="dialog-title">
      <button type="button" class="handle" aria-label="Close" [appPullDown]="dialog" (pulled)="dialogs.close(null)"></button>
      @if (shown(); as r) {
        <form (ngSubmit)="submit()">
          <h2 id="dialog-title">{{ r.title }}</h2>
          @if (r.message) { <p class="message">{{ r.message }}</p> }
          @if (r.input; as input) {
            <label class="form-label mt-2" for="dialog-input">{{ input.label }}</label>
            <input id="dialog-input" name="value" class="form-control" required [maxlength]="input.maxLength" [(ngModel)]="value" autocomplete="off" enterkeyhint="done" />
          }
          @if (r.select; as select) { <app-options class="mt-3" [noun]="'a ' + select.label.toLowerCase()" [options]="select.options" [value]="value()" (pick)="value.set($event)" /> }
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" (click)="dialogs.close(null)">Cancel</button>
            @if (r.hold) { <app-hold (done)="dialogs.close('')">Hold to {{ r.action.charAt(0).toLowerCase() + r.action.slice(1) }}</app-hold> }
            @else { <button type="submit" class="btn" [class.btn-main]="!r.danger" [class.btn-risk]="r.danger" [disabled]="r.input && !value().trim()">{{ r.action }}</button> }
          </div>
        </form>
      }
    </dialog>
    <div #toasts class="toasts" popover="manual" aria-live="polite">
      @for (t of dialogs.toasts(); track t.id) {
        <div class="message-line" [class.error]="t.error">
          <span>{{ t.text }}</span>
          @if (t.undo) { <button type="button" class="undo" (click)="undo(t)">Undo</button> }
          <button type="button" class="tool sm" aria-label="Dismiss" (click)="dialogs.dismiss(t.id)"><svg class="icon"><use href="#i-x" /></svg></button>
        </div>
      }
    </div>
  `,
  styles: `
    .message { margin: 0; color: var(--ink-2); }
    .toasts { position: fixed; inset: auto 1.5rem 1.5rem auto; margin: 0; border: 0; padding: 0; background: none; color: inherit; overflow: visible; display: grid; justify-items: end; gap: .5rem; max-width: min(30rem, calc(100vw - 2rem)); }
    .message-line { display: flex; align-items: center; gap: .25rem; min-height: 3.25rem; padding: .375rem .375rem .375rem 1.125rem; border-radius: 22px; background: #101828; color: #fff; box-shadow: var(--float-shadow); font-size: .90625rem; }
    :host-context([data-bs-theme='dark']) .message-line:not(.error) { background: #27334a; }
    .message-line.error { background: #a91f2e; } .message-line > span { flex: 1; min-width: 0; overflow-wrap: anywhere; padding-block: .25rem; } .message-line .tool { color: #fff; }
    .undo { min-height: 2.25rem; padding: 0 .875rem; border: 0; border-radius: 99px; background: rgb(255 255 255 / .16); color: #fff; font-size: .875rem; font-weight: 600; }
    :focus-visible { outline-color: var(--blue); } .message-line :focus-visible { outline-color: #fff; }
    @media (hover: hover) { .undo:hover, .message-line .tool:hover { background: rgb(255 255 255 / .28); color: #fff; } }
    @media (max-width: 767px) { .toasts { inset: auto 1rem calc(5.75rem + env(safe-area-inset-bottom)); width: auto; margin: 0; max-width: none; justify-items: stretch; } }
    @media (prefers-reduced-motion: no-preference) { .message-line { transition: opacity .22s var(--ease), transform .22s var(--ease); } @starting-style { .message-line { opacity: 0; transform: translateY(10px); } } }
  `,
})
export class DialogHostComponent {
  protected readonly dialogs = inject(DialogService);
  protected readonly value = signal('');
  /** Stays filled while the dialog fades out, so it does not empty on the way. */
  protected readonly shown = signal<DialogRequest | null>(null);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly toasts = viewChild.required<ElementRef<HTMLElement>>('toasts');

  constructor() {
    effect(() => {
      this.dialogs.toasts();
      const box = this.toasts().nativeElement;
      // A dialog that opened later would cover the messages, so move them back to the top.
      if (box.matches(':popover-open') && document.querySelector('dialog:modal')) box.hidePopover();
      if (!box.matches(':popover-open')) box.showPopover();
    });
    effect(() => {
      const request = this.dialogs.request();
      const dialog = this.dialog().nativeElement;
      if (request) {
        this.shown.set(request);
        this.value.set(request.input?.value ?? request.select?.value ?? '');
        if (!dialog.open) dialog.showModal();
        setTimeout(() => { const box = dialog.querySelector<HTMLInputElement>('input'); box?.focus(); box?.select(); });
      } else if (dialog.open) {
        dialog.close();
      }
    });
  }

  /** Runs after Escape too. The event arrives late, so ignore it if another dialog has opened since. */
  protected onClose(): void { if (!this.dialog().nativeElement.open) this.dialogs.close(null); }

  protected outside(event: MouseEvent): void { if (event.target === this.dialog().nativeElement && !this.shown()?.input) this.dialogs.close(null); }

  protected undo(toast: Toast): void { this.dialogs.dismiss(toast.id); toast.undo?.(); }

  protected submit(): void {
    const request = this.dialogs.request();
    if (!request || request.hold || (request.input && !this.value().trim())) return;
    this.dialogs.close(request.input ? this.value().trim() : this.value());
  }
}
