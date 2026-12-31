import { DatePipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { NoteDetail } from '../core/models';

/** What links here, what this note links to, and a few facts about it. */
@Component({
  selector: 'app-backlinks-panel',
  imports: [DatePipe],
  template: `
    @for (g of groups(); track g.title) {
      <section>
        <h3>{{ g.title }}</h3>
        @for (n of g.notes; track n.id) {
          <button type="button" class="pop-item" [title]="n.title" (click)="open.emit(n.id)"><svg class="icon"><use href="#i-note" /></svg><span class="truncate">{{ n.title }}</span></button>
        } @empty { <p class="muted small-text">{{ g.empty }}</p> }
      </section>
    }
    <section>
      <h3>About this note</h3>
      <dl class="small-text">
        <dt>Written by</dt><dd>{{ note().authorName }}</dd>
        <dt>Version</dt><dd class="num">{{ note().versionNumber }}</dd>
        <dt>Created</dt><dd class="num">{{ note().createdAt | date: 'd MMM y, HH:mm' }}</dd>
        <dt>Last saved</dt><dd class="num">{{ note().updatedAt | date: 'd MMM y, HH:mm' }}</dd>
      </dl>
    </section>
  `,
  styles: `
    :host { display: grid; gap: 1.5rem; } h3 { margin: 0 0 .375rem; }
    .pop-item { background: var(--well); margin-bottom: .25rem; font-weight: 500; } .pop-item .icon { color: var(--blue); }
    @media (hover: hover) { .pop-item:hover { background: var(--well-2); } }
    p { margin: 0; overflow-wrap: anywhere; } dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .375rem 1rem; margin: 0; }
    dt { font-weight: 400; color: var(--ink-3); } dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
  `,
})
export class BacklinksPanelComponent {
  readonly note = input.required<NoteDetail>();
  readonly open = output<number>();
  protected readonly groups = computed(() => [
    { title: 'Notes that link here', notes: this.note().backlinks, empty: `None yet. Type [[${this.note().title}]] in another note to link it here.` },
    { title: 'This note links to', notes: this.note().outgoingLinks, empty: 'None yet. Type [[ in the text and choose a note.' },
  ]);
}
