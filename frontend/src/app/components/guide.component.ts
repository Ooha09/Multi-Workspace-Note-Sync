import { Component, DestroyRef, ElementRef, NgZone, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { GuideService, GuideStep, JOBS, PAGES } from '../core/guides';

interface Tour { job?: string; steps: GuideStep[]; }
const GAP = 14, EDGE = 12;

/**
 * The guided tour. A page explains itself on the first visit, and a job from Help walks to the right button press by
 * press. The ring lets every press through, so the page stays usable, and pressing what it points at moves a job on.
 */
@Component({
  selector: 'app-guide',
  template: `
    <div #layer class="layer" popover="manual">
      <div #ring class="ring" aria-hidden="true" hidden></div>
      @if (step(); as s) {
        <section #card class="coach" aria-label="Guide" aria-live="polite">
          <div class="top"><span class="num">{{ label() }}</span><button type="button" class="tool sm" aria-label="Close guide" (click)="stop()"><svg class="icon"><use href="#i-x" /></svg></button></div>
          <h2>{{ s.title }}</h2>
          <p>{{ lost() && s.missing ? s.missing : inMenu() ? 'It is in the menu. Open the menu first.' : s.text }}</p>
          <div class="foot">
            @if (tour()!.job) { <span class="hint">{{ lost() ? '' : 'Press the highlighted part' }}</span> }
            @else if (at()) { <button type="button" class="btn btn-ghost" (click)="at.set(at() - 1)">Back</button> }
            @else if (tour()!.steps.length > 1) { <button type="button" class="btn btn-ghost" (click)="off()">Turn off guides</button> }
            @if (!tour()!.job || last() || (lost() && s.missing)) { <button type="button" class="btn btn-main" (click)="tour()!.job ? stop() : next()">{{ last() || tour()!.job ? 'Got it' : at() ? 'Next' : 'Show me' }}</button> }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .layer { position: fixed; inset: 0; width: auto; height: auto; margin: 0; padding: 0; border: 0; background: none; color: inherit; overflow: visible; pointer-events: none; }
    .coach { position: fixed; left: 0; top: 0; visibility: hidden; width: min(21.5rem, calc(100vw - 1.5rem)); padding: .875rem 1.125rem 1.125rem; border-radius: 26px; background: var(--surface); color: var(--ink); box-shadow: var(--float-shadow); pointer-events: auto; }
    .top, .foot { display: flex; align-items: center; justify-content: space-between; gap: .5rem; } .top { color: var(--blue); font-size: .8125rem; font-weight: 500; } .top .tool { margin-right: -.5rem; }
    h2 { margin: 0 0 .375rem; font-size: 1.125rem; letter-spacing: -.012em; } p { margin: 0 0 .875rem; color: var(--ink-2); font-size: .9375rem; line-height: 1.5; }
    .foot .btn-main { margin-left: auto; } .foot .btn-ghost { margin-left: -.75rem; } .foot { min-height: 2.75rem; } .hint { color: var(--ink-2); font-size: .875rem; font-weight: 500; }
    .ring { position: fixed; left: 0; top: 0; border-radius: 22px; box-shadow: 0 0 0 3px var(--blue), 0 0 0 4.5px rgb(255 255 255 / .75), 0 0 0 9999px var(--dim); }
  `,
})
export class GuideComponent {
  readonly page = input.required<string>();
  private readonly guides = inject(GuideService);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private readonly ring = viewChild.required<ElementRef<HTMLElement>>('ring');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  protected readonly tour = signal<Tour | null>(null);
  protected readonly at = signal(0);
  /** Nothing to point at for a while. */
  protected readonly lost = signal(false);
  /** Pointing at the menu button, because the thing itself is in the closed menu. */
  protected readonly inMenu = signal(false);
  protected readonly step = computed(() => this.tour()?.steps[this.at()]);
  protected readonly last = computed(() => this.at() + 1 >= (this.tour()?.steps.length ?? 0));
  protected readonly label = computed(() => {
    const t = this.tour()!, n = t.steps.length;
    return t.job ?? (this.at() ? `${this.at()} of ${n - 1}` : 'About this page');
  });
  /** Goes up when another part of a page is opened, so that part gets to explain itself. */
  private readonly part = signal(0);
  private target: HTMLElement | null = null;
  private frame = 0;

  constructor() {
    // Asked for in Help or in "Start here".
    effect(() => {
      const asked = this.guides.asked();
      if (!asked) return;
      untracked(() => {
        this.guides.asked.set(null);
        const job = JOBS.find((j) => j.id === asked);
        if (job) this.start({ job: job.question, steps: job.steps }); else this.explain(this.keys().at(-1)!);
      });
    });
    // First visit: wait until the page has arrived and nothing is open over it, then explain it once.
    let quiet = '';
    effect((cleanup) => {
      const page = this.page(), tour = this.tour();
      this.part();
      this.guides.anySeen();
      if (tour?.job) quiet = page;
      else if (quiet !== page) quiet = '';
      if (tour || quiet) return;
      let tries = 0;
      const timer = setInterval(() => {
        const key = this.keys().find((k) => PAGES[k] && this.guides.isNew(k));
        if (!key || ++tries > 60) return clearInterval(timer);
        if (document.hidden || document.querySelector('dialog[open], .pop') || (tries < 12 && document.querySelector('main .bones, main .bone'))) return;
        clearInterval(timer);
        this.explain(key);
      }, 350);
      cleanup(() => clearInterval(timer));
    });
    // A page guide leaves with its page. A job goes along.
    effect(() => { this.page(); untracked(() => { if (this.tour() && !this.tour()!.job) this.stop(); }); });
    effect(() => {
      const step = this.step();
      this.target = null;
      this.lost.set(false);
      this.inMenu.set(false);
      cancelAnimationFrame(this.frame);
      if (step) this.zone.runOutsideAngular(() => this.follow(step));
      else { this.ring().nativeElement.hidden = true; if (this.layer().nativeElement.matches(':popover-open')) this.layer().nativeElement.hidePopover(); }
    });

    const press = (e: Event) => {
      const on = e.target as HTMLElement;
      if (on.closest('[data-guide=tabs]')) this.zone.run(() => { if (!this.tour()?.job) this.stop(); this.part.update((n) => n + 1); });
      const step = this.step();
      if (!this.tour()?.job || !step || step.page || step.open || this.inMenu() || !this.target?.contains(on)) return;
      this.zone.run(() => this.next());
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && this.tour() && !document.querySelector('dialog[open], .pop')) this.zone.run(() => this.stop()); };
    this.zone.runOutsideAngular(() => { document.addEventListener('click', press, true); document.addEventListener('keydown', key); });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.frame);
      document.removeEventListener('click', press, true);
      document.removeEventListener('keydown', key);
      this.layer().nativeElement.remove();
    });
  }

  protected next(): void {
    // The page has had time to load: keep only the pointers that are really here.
    if (!this.tour()!.job && !this.at()) this.tour.update((t) => ({ ...t!, steps: t!.steps.filter((s) => !s.find || first(s.find)) }));
    if (this.last()) this.stop(); else this.at.update((n) => n + 1);
  }
  protected stop(): void { this.tour.set(null); }
  protected off(): void { this.guides.turnOff(); this.stop(); }

  private start(tour: Tour): void { this.at.set(0); this.tour.set(tour); }
  private explain(key: string): void {
    const guide = PAGES[key];
    if (!guide) return;
    this.guides.seen(key);
    this.start({ steps: [guide, ...(guide.steps ?? [])] });
  }
  /** The page, and the part of it that is open. */
  private keys(): string[] {
    const part = document.querySelector('[data-guide=tabs] .on')?.textContent?.trim();
    return [this.page(), `${this.page()}#${part}`].filter((k) => PAGES[k]);
  }

  /** Finds what the step points at, and keeps the ring and the card beside it while the page moves. */
  private follow(step: GuideStep): void {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const began = performance.now();
    let looked = 0, drawn = '';
    const look = (now: number): boolean => {
      if (this.tour()?.job && (step.page?.includes(this.page()) || (step.open && visible(step.open)))) { this.zone.run(() => this.next()); return false; }
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
      const menu = dialog?.hasAttribute('data-menu');
      // A form needs the whole screen.
      if (dialog && !menu) { this.zone.run(() => this.stop()); return false; }
      const layer = this.layer().nativeElement, home = menu ? dialog! : this.host;
      if (layer.parentElement !== home) home.append(layer);
      if (!layer.matches(':popover-open')) layer.showPopover();

      const real = first(step.find ?? []);
      const button = !real && step.menu ? visible('[data-guide=menu]') : null;
      const point = real ?? button;
      const lost = !!step.find && !point && now - began > 1500;
      if (lost !== this.lost() || !!button !== this.inMenu()) this.zone.run(() => { this.lost.set(lost); this.inMenu.set(!!button); });
      if (point && point !== this.target) {
        const r = point.getBoundingClientRect();
        if (r.top < 80 || r.bottom > innerHeight - 80) point.scrollIntoView({ block: r.height > innerHeight * .6 ? 'start' : 'center', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' });
      }
      this.target = point;
      return true;
    };
    const draw = (now: number) => {
      if (now - looked > 150) { looked = now; if (!look(now)) return; }
      const card = this.card()?.nativeElement;
      if (card) {
        const r = this.target?.isConnected ? this.target.getBoundingClientRect() : null;
        const to = [r?.x, r?.y, r?.width, r?.height, innerWidth, innerHeight, card.offsetHeight].join();
        if (to !== drawn) {
          // Fades in where the new step is, instead of flying there.
          if (!drawn) for (const el of [card, this.ring().nativeElement]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
          drawn = to;
          place(card, this.ring().nativeElement, r);
        }
      }
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }
}

const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0) ?? null;
function first(selectors: string[]): HTMLElement | null {
  for (const s of selectors) { const found = visible(s); if (found) return found; }
  return null;
}

/** The card sits beside what it explains and does not cover it. With nothing to point at it waits in the corner. */
function place(card: HTMLElement, ring: HTMLElement, r: DOMRect | null): void {
  const w = innerWidth, h = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, phone = w < 768;
  ring.hidden = !r;
  if (r) {
    ring.style.transform = `translate(${Math.round(r.x - 6)}px, ${Math.round(r.y - 6)}px)`;
    ring.style.width = `${Math.round(r.width + 12)}px`;
    ring.style.height = `${Math.round(r.height + 12)}px`;
  }
  const clamp = (n: number, max: number) => Math.max(EDGE, Math.min(n, max - EDGE));
  let x = phone ? (w - cw) / 2 : w - cw - 24, y = h - ch - (phone ? 92 : 24);
  if (r) {
    const across = clamp(r.x + r.width / 2 - cw / 2, w - cw), down = clamp(r.y, h - ch);
    if (r.bottom + GAP + ch < h - EDGE) [x, y] = [across, r.bottom + GAP];
    else if (r.top - GAP - ch > EDGE) [x, y] = [across, r.top - GAP - ch];
    else if (r.right + GAP + cw < w - EDGE) [x, y] = [r.right + GAP, down];
    else if (r.left - GAP - cw > EDGE) [x, y] = [r.left - GAP - cw, down];
  }
  card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  card.style.visibility = 'visible';
}
