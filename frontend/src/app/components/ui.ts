import { AfterViewInit, Component, DestroyRef, Directive, ElementRef, HostListener, NgZone, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { DialogOption } from '../core/dialog.service';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Slides one highlight to whichever child has the class "on". */
@Directive({ selector: '[appGlide]' })
export class GlideDirective implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const mark = document.createElement('span');
      mark.className = 'glide';
      mark.style.opacity = '0';
      this.host.prepend(mark);
      const place = () => {
        const on = this.host.querySelector<HTMLElement>('.on');
        if (!on || !on.offsetWidth) { mark.style.opacity = '0'; return; }
        let [x, y] = [0, 0];
        for (let el: HTMLElement | null = on; el && el !== this.host; el = el.offsetParent as HTMLElement | null) { x += el.offsetLeft; y += el.offsetTop; }
        const jump = mark.style.opacity === '0';
        if (jump) mark.style.transition = 'none';
        mark.style.width = `${on.offsetWidth}px`;
        mark.style.height = `${on.offsetHeight}px`;
        mark.style.transform = `translate(${x}px, ${y}px)`;
        mark.style.opacity = '1';
        if (jump) { void mark.offsetWidth; mark.style.transition = ''; }
      };
      const changes = new MutationObserver(place);
      changes.observe(this.host, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      const sizes = new ResizeObserver(place);
      sizes.observe(this.host);
      document.fonts?.ready.then(place);
      place();
      this.destroy.onDestroy(() => { changes.disconnect(); sizes.disconnect(); });
    });
  }
}

/** Counts up to a number once, when it first appears. */
@Component({ selector: 'app-count', template: `{{ shown() }}`, host: { class: 'num' } })
export class CountComponent {
  readonly value = input.required<number>();
  protected readonly shown = signal('');

  constructor() {
    let from = 0;
    effect((cleanup) => {
      const to = this.value();
      const start = performance.now();
      let frame = 0;
      const step = (now: number) => {
        const t = calm() || document.hidden ? 1 : Math.min(1, (now - start) / 450);
        this.shown.set(Math.round(from + (to - from) * (1 - (1 - t) ** 3)).toLocaleString());
        if (t < 1) frame = requestAnimationFrame(step);
        else from = to;
      };
      step(start);
      cleanup(() => cancelAnimationFrame(frame));
    });
  }
}

/** A button that has to be held for a second, for things that cannot be undone. */
@Component({
  selector: 'app-hold',
  template: `
    <button type="button" class="btn btn-risk" [class.holding]="holding()" (pointerdown)="start($event)" (pointerup)="stop()" (pointerleave)="stop()" (pointercancel)="stop()"
      (keydown)="onKey($event)" (keyup)="stop()" (blur)="stop()" (click)="onClick($event)" (contextmenu)="$event.preventDefault()">
      <span class="fill" aria-hidden="true"></span><span class="text"><ng-content /></span>
    </button>
  `,
  styles: `
    :host { display: inline-flex; } .btn { flex: 1; user-select: none; -webkit-user-select: none; touch-action: none; }
    .fill { position: absolute; inset: 0; background: #7d1420; clip-path: inset(0 100% 0 0); transition: clip-path .2s ease-out; }
    .holding .fill { clip-path: inset(0); transition: clip-path 1s linear; }
    .text { position: relative; }
  `,
})
export class HoldComponent {
  readonly done = output<void>();
  protected readonly holding = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() { inject(DestroyRef).onDestroy(() => clearTimeout(this.timer)); }

  protected start(event: PointerEvent): void { if (event.button === 0) this.begin(); }
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) this.begin();
  }
  /** Screen readers press buttons without a pointer or a key, and cannot hold them. */
  protected onClick(event: MouseEvent): void { if (event.detail === 0 && !this.holding()) this.done.emit(); }
  protected stop(): void { clearTimeout(this.timer); this.holding.set(false); }
  private begin(): void {
    this.holding.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.stop(); this.done.emit(); }, 1000);
  }
}

/** Shows the label of an icon-only button (data-tip) when it is pointed at or reached with the keyboard. */
@Component({
  selector: 'app-tips',
  template: `<div #tip class="tip" popover="manual" role="tooltip"></div>`,
  styles: `
    .tip { position: fixed; inset: auto; margin: 0; padding: .375rem .7rem; border: 0; border-radius: 12px; background: #101828; color: #fff; font-size: .8125rem; font-weight: 500; pointer-events: none; white-space: nowrap; }
    :host-context([data-bs-theme='dark']) .tip { background: #f2f5f9; color: #101828; }
  `,
})
export class TipsComponent {
  private readonly tip = viewChild.required<ElementRef<HTMLElement>>('tip');

  constructor() {
    const zone = inject(NgZone);
    const destroy = inject(DestroyRef);
    let timer = 0;
    let lastHidden = 0;
    let current: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      if (this.tip().nativeElement.matches(':popover-open')) { this.tip().nativeElement.hidePopover(); lastHidden = Date.now(); }
      current = null;
    };
    const show = (on: HTMLElement) => {
      const tip = this.tip().nativeElement;
      if (!on.isConnected || !on.dataset['tip']) return;
      tip.textContent = on.dataset['tip'];
      if (!tip.matches(':popover-open')) tip.showPopover();
      const [a, b] = [on.getBoundingClientRect(), tip.getBoundingClientRect()];
      tip.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2))}px`;
      tip.style.top = `${a.bottom + b.height + 14 > innerHeight ? a.top - b.height - 8 : a.bottom + 8}px`;
    };
    const over = (event: Event) => {
      const on = (event.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
      if (on === current) return;
      hide();
      if (!on || (event instanceof PointerEvent && event.pointerType !== 'mouse') || (event.type === 'focusin' && !on.matches(':focus-visible'))) return;
      current = on;
      // The first tip waits. Moving along a row of buttons then shows the next ones at once.
      timer = window.setTimeout(() => show(on), Date.now() - lastHidden < 400 ? 0 : 400);
    };
    zone.runOutsideAngular(() => {
      const events: [string, (e: Event) => void][] = [['pointerover', over], ['focusin', over], ['focusout', hide], ['pointerdown', hide], ['keydown', hide], ['wheel', hide]];
      for (const [name, run] of events) document.addEventListener(name, run, { passive: true });
      destroy.onDestroy(() => { for (const [name, run] of events) document.removeEventListener(name, run); });
    });
  }
}

/** Lets a sheet be pulled down by its handle on phones. A quick flick is enough. */
@Directive({ selector: '[appPullDown]' })
export class PullDownDirective {
  readonly appPullDown = input.required<HTMLElement>();
  readonly pulled = output<void>();
  private from = 0;
  private at = 0;
  private active = false;

  @HostListener('pointerdown', ['$event']) protected down(e: PointerEvent): void {
    this.active = true; this.from = e.clientY; this.at = e.timeStamp;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.appPullDown().style.transition = 'none';
  }
  @HostListener('pointermove', ['$event']) protected move(e: PointerEvent): void {
    if (this.active) this.appPullDown().style.transform = `translateY(${Math.max(0, e.clientY - this.from)}px)`;
  }
  @HostListener('pointerup', ['$event']) @HostListener('pointercancel', ['$event']) protected up(e: PointerEvent): void {
    if (!this.active) return;
    this.active = false;
    const moved = e.clientY - this.from;
    const sheet = this.appPullDown();
    sheet.style.transition = '';
    if (moved > 120 || (moved > 20 && moved / (e.timeStamp - this.at) > 0.5)) { this.pulled.emit(); setTimeout(() => (sheet.style.transform = ''), 220); }
    else sheet.style.transform = '';
  }
}

/** Details beside the page: from the right on a computer, from the bottom on a phone. Escape and a click outside close it. */
@Component({
  selector: 'app-drawer',
  imports: [PullDownDirective],
  template: `
    <dialog #dialog class="side" [attr.aria-label]="heading()" (close)="left()" (click)="outside($event)">
      <button type="button" class="handle" aria-label="Close" [appPullDown]="dialog" (pulled)="dialog.close()"></button>
      <div class="side-head"><h2>{{ heading() }}</h2><button type="button" class="tool" aria-label="Close" data-tip="Close" (click)="dialog.close()"><svg class="icon"><use href="#i-x" /></svg></button></div>
      <div class="side-body"><ng-content /></div>
    </dialog>
  `,
})
export class DrawerComponent implements AfterViewInit {
  readonly heading = input.required<string>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  ngAfterViewInit(): void { this.dialog().nativeElement.showModal(); }
  close(): void { this.dialog().nativeElement.close(); }
  protected outside(event: MouseEvent): void { if (event.target === this.dialog().nativeElement) this.close(); }
  /** Lets it slide out before the page takes it away. */
  protected left(): void { setTimeout(() => this.closed.emit(), 200); }
}

/** A list to choose from. Past 15 entries it gets a box to type in. */
@Component({
  selector: 'app-options',
  template: `
    @if (options().length > 15) {
      <input type="search" class="form-control" [placeholder]="'Find ' + noun()" [attr.aria-label]="'Find ' + noun()" autocomplete="off" (input)="query.set(text($event))" (keydown.enter)="first($event)" (keydown.arrowdown)="step($event, 1)" />
    }
    <div class="list" role="listbox" [attr.aria-label]="noun()" (keydown.arrowdown)="step($event, 1)" (keydown.arrowup)="step($event, -1)">
      @for (o of shown(); track o.value) {
        <button type="button" role="option" class="pop-item" [attr.aria-selected]="o.value === value()" [title]="o.label" (click)="pick.emit(o.value)">
          @if (o.color) { <i class="dot" [style.background]="o.color"></i> }
          <span class="truncate">{{ o.label }}</span>
          @if (o.value === value()) { <svg class="icon"><use href="#i-check" /></svg> }
        </button>
      } @empty { <p class="muted small-text none">{{ query() ? 'Nothing matches “' + query() + '”.' : emptyText() }}</p> }
    </div>
    @if (createLabel()) { <hr /><button type="button" class="pop-item" (click)="create.emit()"><svg class="icon"><use href="#i-plus" /></svg>{{ createLabel() }}</button> }
  `,
  styles: `
    :host { display: block; } input { margin-bottom: .375rem; } .list { max-height: min(18rem, 40vh); overflow-y: auto; }
    .truncate { flex: 1; } .dot { width: .625rem; height: .625rem; border-radius: 9px; flex: none; } .none { margin: 0; padding: .625rem .75rem; }
  `,
})
export class OptionsComponent {
  readonly options = input.required<DialogOption[]>();
  readonly value = input<string | null>(null);
  readonly noun = input('an option');
  readonly emptyText = input('Nothing here yet.');
  readonly createLabel = input('');
  readonly pick = output<string>();
  readonly create = output<void>();
  protected readonly query = signal('');
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.options().filter((o) => o.label.toLowerCase().includes(q)) : this.options();
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected text(event: Event): string { return (event.target as HTMLInputElement).value; }
  protected first(event: Event): void { event.preventDefault(); const [o] = this.shown(); if (o) this.pick.emit(o.value); }
  protected step(event: Event, by: number): void {
    event.preventDefault();
    const all = [...this.host.querySelectorAll<HTMLElement>('[role=option]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  }
}

/**
 * A button that opens a small panel growing out of it. As a "menu" it closes when an item is chosen; as a "panel" it
 * stays open for typing and picking. Both close on Escape or on a click anywhere else.
 */
@Component({
  selector: 'app-menu',
  template: `
    <button #button type="button" [class]="buttonClass()" [disabled]="disabled()" [attr.aria-haspopup]="kind() === 'menu' ? 'menu' : 'dialog'" [attr.aria-expanded]="open()" [attr.aria-label]="label() || null" [attr.data-tip]="open() ? null : tip() ? label() : null" (click)="toggle()">
      <ng-content select="[trigger]" />
    </button>
    @if (open()) {
      <div #pop class="pop" [class.menu-pop]="kind() === 'menu'" [class.right]="align() === 'right'" [class.up]="up()" [style.width]="width() || null" (click)="onPick($event)" (keydown)="onKey($event)"><ng-content /></div>
    }
  `,
  styles: `:host { position: relative; display: inline-flex; min-width: 0; }`,
})
export class MenuComponent {
  readonly label = input('');
  /** Set for icon-only buttons, so pointing at them shows the label. */
  readonly tip = input(false);
  readonly kind = input<'menu' | 'panel'>('menu');
  readonly buttonClass = input('btn btn-sm');
  readonly align = input<'left' | 'right'>('right');
  readonly side = input<'down' | 'up'>('down');
  readonly width = input('');
  readonly disabled = input(false);
  readonly opened = output<void>();
  readonly open = signal(false);
  protected readonly up = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLElement>>('button');
  private readonly pop = viewChild<ElementRef<HTMLElement>>('pop');

  constructor() {
    effect(() => {
      const pop = this.pop()?.nativeElement;
      if (!pop) return;
      // Keep it inside the window: move sideways, or open upwards when there is no room below.
      const box = this.host.nativeElement.getBoundingClientRect();
      const left = this.align() === 'right' ? box.right - pop.offsetWidth : box.left;
      const shift = Math.max(8 - left, Math.min(0, innerWidth - 8 - (left + pop.offsetWidth)));
      if (shift) pop.style.marginInline = this.align() === 'right' ? `0 ${-shift}px` : `${shift}px 0`;
      if (box.bottom + pop.offsetHeight + 16 > innerHeight && box.top > pop.offsetHeight + 16) this.up.set(true);
      if (this.kind() === 'panel') pop.querySelector<HTMLElement>('input')?.focus();
    });
  }

  toggle(): void { this.open() ? this.close() : this.show(); }
  show(): void { this.up.set(this.side() === 'up'); this.open.set(true); this.opened.emit(); }
  close(focus = false): void { this.open.set(false); if (focus) this.button().nativeElement.focus(); }

  @HostListener('document:pointerdown', ['$event'])
  protected onOutside(event: Event): void { if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close(); }

  @HostListener('keydown.escape', ['$event'])
  protected onEscape(event: Event): void { if (this.open()) { event.stopPropagation(); event.preventDefault(); this.close(true); } }

  protected onPick(event: MouseEvent): void { if (this.kind() === 'menu' && (event.target as HTMLElement).closest('button, a')) this.close(); }

  protected onKey(event: KeyboardEvent): void {
    if (this.kind() !== 'menu' || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const all = [...this.pop()!.nativeElement.querySelectorAll<HTMLElement>('button, a')];
    all[(all.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  }

  @HostListener('keydown.arrowdown', ['$event'])
  protected onArrow(event: Event): void {
    if (this.kind() !== 'menu' || event.defaultPrevented || !this.open()) return;
    event.preventDefault();
    this.pop()?.nativeElement.querySelector<HTMLElement>('button, a')?.focus();
  }
}

/** Grey shapes in the shape of a list, shown while it loads. */
@Component({
  selector: 'app-bones',
  template: `@for (r of rowList(); track r) { <span class="bone strip" [style.height]="height()"></span> }`,
  styles: `:host { display: grid; gap: .375rem; } .strip { border-radius: 18px; background: var(--well); margin: 0; }`,
  host: { class: 'bones', role: 'status', 'aria-label': 'Loading' },
})
export class BonesComponent {
  readonly rows = input(4);
  readonly height = input('3.75rem');
  protected readonly rowList = computed(() => Array.from({ length: this.rows() }, (_, i) => i));
}
