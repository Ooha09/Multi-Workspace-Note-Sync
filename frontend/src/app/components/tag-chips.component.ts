import { Component, computed, input, output } from '@angular/core';
import { Tag } from '../core/models';
import { MenuComponent, OptionsComponent } from './ui';

/** Tags on a note. When editable, also removes tags, adds existing ones and offers to make a new one. */
@Component({
  selector: 'app-tag-chips',
  imports: [MenuComponent, OptionsComponent],
  template: `
    @for (t of tags(); track t.id) {
      <span class="chip"><i [style.background]="t.colorHex"></i><span class="truncate" [title]="t.name">{{ t.name }}</span>
        @if (editable()) { <button type="button" [attr.aria-label]="'Remove tag ' + t.name" [attr.data-tip]="'Remove tag'" (click)="remove.emit(t)"><svg class="icon"><use href="#i-x" /></svg></button> }
      </span>
    }
    @if (editable()) {
      <app-menu #menu kind="panel" align="left" buttonClass="btn btn-sm btn-ghost" label="Add a tag">
        <ng-container trigger><svg class="icon"><use href="#i-tag" /></svg>Add tag</ng-container>
        <app-options noun="a tag" [options]="options()" [emptyText]="all().length ? 'This note has every tag.' : 'No tags yet.'" createLabel="New tag" (pick)="menu.close(true); choose($event)" (create)="menu.close(); create.emit()" />
      </app-menu>
    }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; gap: .375rem; align-items: center; min-width: 0; }
    .chip { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.25rem; max-width: 14rem; padding: 0 .75rem; border-radius: 99px; background: var(--well); font-size: .84375rem; font-weight: 500; }
    .chip:has(button) { padding-right: .25rem; } i { flex: none; width: .5rem; height: .5rem; border-radius: 9px; }
    .chip button { position: relative; display: grid; place-items: center; width: 1.75rem; height: 1.75rem; flex: none; padding: 0; border: 0; border-radius: 99px; background: none; color: var(--ink-3); }
    .chip button::before { content: ''; position: absolute; inset: -.5rem -.25rem; } .chip .icon { width: .875rem; height: .875rem; }
    @media (hover: hover) { .chip button:hover { background: var(--well-2); color: var(--ink); } }
  `,
})
export class TagChipsComponent {
  readonly tags = input.required<Tag[]>();
  readonly all = input<Tag[]>([]);
  readonly editable = input(false);
  readonly add = output<Tag>();
  readonly remove = output<Tag>();
  readonly create = output<void>();
  protected readonly options = computed(() =>
    this.all().filter((t) => !this.tags().some((own) => own.id === t.id)).map((t) => ({ value: String(t.id), label: t.name, color: t.colorHex })));

  protected choose(id: string): void {
    const tag = this.all().find((t) => t.id === Number(id));
    if (tag) this.add.emit(tag);
  }
}
