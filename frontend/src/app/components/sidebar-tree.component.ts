import { Component, input, output, signal } from '@angular/core';
import { Folder } from '../core/models';

/** The nested folder tree in the menu. Each level renders itself again for its children. */
@Component({
  selector: 'app-sidebar-tree',
  template: `
    <ul>
      @for (f of folders(); track f.id) {
        <li>
          <div class="line" [class.on]="selectedId() === f.id">
            <button type="button" class="folder" [attr.aria-current]="selectedId() === f.id ? 'true' : null" [title]="f.name" (click)="choose.emit(f)">
              <svg class="icon"><use href="#i-folder" /></svg><span class="truncate">{{ f.name }}</span>
              @if (f.noteCount) { <span class="num count">{{ f.noteCount }}</span> }
            </button>
            @if (f.children.length) {
              <button type="button" class="twist" [class.shut]="closed().has(f.id)" [attr.aria-expanded]="!closed().has(f.id)" [attr.aria-label]="'Folders inside ' + f.name" (click)="toggle(f.id)"><svg class="icon"><use href="#i-down" /></svg></button>
            }
          </div>
          @if (f.children.length && !closed().has(f.id)) {
            <app-sidebar-tree [folders]="f.children" [selectedId]="selectedId()" [depth]="depth() + 1" [style.padding-left]="depth() < 4 ? '.875rem' : '0'" (choose)="choose.emit($event)" />
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: block; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; } li { min-width: 0; }
    .line { display: flex; align-items: center; border-radius: 16px; color: rgb(255 255 255 / .86); font-size: .875rem; }
    .line.on { color: #101828; font-weight: 600; }
    button { border: 0; background: none; color: inherit; font: inherit; }
    .folder { position: relative; flex: 1; min-width: 0; display: flex; align-items: center; gap: .75rem; min-height: 2.5rem; padding: 0 .75rem; text-align: left; border-radius: 16px; }
    .folder .truncate { flex: 1; }
    .count { font-size: .8125rem; font-weight: 500; opacity: .8; }
    .twist { width: 2.25rem; height: 2.5rem; flex: none; display: grid; place-items: center; border-radius: 16px; }
    .twist .icon { width: 1rem; height: 1rem; } .twist.shut .icon { transform: rotate(-90deg); }
    button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; } .on button:focus-visible { outline-color: #1565c0; }
    @media (hover: hover) { .line:not(.on):hover { background: rgb(255 255 255 / .1); } }
    @media (prefers-reduced-motion: no-preference) { .twist .icon { transition: transform .18s var(--ease); } .line { transition: background-color .15s ease, color .15s ease; } }
  `,
})
export class SidebarTreeComponent {
  readonly folders = input.required<Folder[]>();
  readonly selectedId = input<number | undefined>();
  readonly depth = input(0);
  readonly choose = output<Folder>();
  protected readonly closed = signal<ReadonlySet<number>>(new Set());

  protected toggle(id: number): void {
    this.closed.update((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
