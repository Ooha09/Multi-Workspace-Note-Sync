import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal } from '@angular/core';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { LogoComponent } from '../components/logo.component';
import { DialogService } from '../core/dialog.service';
import { errorMessage } from '../core/errors';
import { sanitize } from '../core/markdown';
import { PublicNote } from '../core/models';
import { NoteService } from '../core/note.service';

@Component({
  selector: 'app-public-note-page',
  imports: [DatePipe, RouterLink, LogoComponent],
  template: `
    <main>
      <header><a routerLink="/" aria-label="Note Sync"><app-logo class="dark-mark" /></a></header>
      <div class="paper">
        @if (note(); as n) {
          <h1>{{ n.title }}</h1>
          <p class="muted">Last edited {{ n.updatedAt | date: 'd MMMM y' }}</p>
          <article class="prose" [innerHTML]="html()"></article>
        } @else if (error()) {
          <div class="empty"><h1>This note is not available</h1><p>The link may be wrong, or the owner may have stopped sharing the note.</p></div>
        } @else { <div class="bones ghost" role="status" aria-label="Opening the note"><span class="bone big"></span><span class="bone line"></span><span class="bone line"></span><span class="bone line short"></span></div> }
      </div>
      @if (note()) { <footer><span class="muted">Shared with Note Sync</span><button type="button" class="btn btn-sm btn-ghost" (click)="report()">Report this note</button></footer> }
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100dvh; background: var(--backdrop); } main { max-width: 50rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; } header { padding: 0 .5rem 1.25rem; } header a { color: var(--ink); text-decoration: none; }
    .paper { padding: clamp(1.5rem, 5vw, 3.5rem); border-radius: 32px; background: var(--surface); box-shadow: var(--card-shadow); } .paper > h1 { margin: 0; overflow-wrap: anywhere; } .paper > p { margin: .75rem 0 2rem; }
    .ghost { display: grid; gap: 1rem; } .big { height: 2.25rem; width: 60%; } .short { width: 45%; }
    footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; padding: 1rem .5rem; font-size: .875rem; }
  `,
})
export class PublicNotePage {
  readonly slug = input.required<string>();
  private readonly notes = inject(NoteService);
  private readonly dialogs = inject(DialogService);
  protected readonly note = signal<PublicNote | null>(null);
  protected readonly html = signal<SafeHtml>('');
  protected readonly error = signal(false);

  constructor() {
    const trusted = inject(DomSanitizer);
    const tab = inject(Title);
    effect(() => {
      this.notes.getPublic(this.slug()).subscribe({
        next: (n) => {
          this.note.set(n);
          this.html.set(trusted.bypassSecurityTrustHtml(sanitize(n.html)));
          tab.setTitle(n.title);
        },
        error: () => this.error.set(true),
      });
    });
  }

  protected async report(): Promise<void> {
    const reason = await this.dialogs.prompt('Report this note', 'What is wrong with it?', 'Send report', '', 300);
    if (!reason) return;
    this.notes.flagPublic(this.slug(), reason).subscribe({
      next: () => this.dialogs.toast('Report sent. An admin will look at it.'),
      error: (e) => this.dialogs.toast(errorMessage(e), true),
    });
  }
}
