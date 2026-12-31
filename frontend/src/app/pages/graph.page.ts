import { Component, DestroyRef, ElementRef, computed, effect, inject, input, numberAttribute, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/errors';
import { Graph } from '../core/models';
import { plural } from '../core/text';
import { WorkspaceService } from '../core/workspace.service';

interface Dot { id: number; title: string; links: number; r: number; x: number; y: number; }
interface Box { x: number; y: number; w: number; h: number; }
interface Layout { dots: Dot[]; lines: { a: Dot; b: Dot }[]; box: Box; hidden: number; }

const MAX_DOTS = 400;

/** Every note as a dot and every [[link]] as a line. Drag to move, wheel or pinch to zoom. */
@Component({
  selector: 'app-graph-page',
  imports: [RouterLink],
  template: `
    @if (error()) { <div class="empty"><h1>The map cannot be shown</h1><p>{{ error() }}</p><button type="button" class="btn" (click)="load()">Try again</button></div> }
    @else if (!layout()) { <div class="bones ghost" role="status" aria-label="Drawing the map">@for (d of ghosts; track $index) { <span class="bone" [style.left.%]="d[0]" [style.top.%]="d[1]" [style.width.rem]="d[2]" [style.height.rem]="d[2]"></span> }</div> }
    @else if (layout(); as l) {
      <div class="caption"><h1>Map</h1><p>{{ about() }}</p></div>
      @if (l.dots.length) {
        <svg #svg [attr.viewBox]="view().x + ' ' + view().y + ' ' + view().w + ' ' + view().h" [class.moving]="moving()" role="group" aria-label="Notes and the links between them"
          (wheel)="onWheel($event)" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)">
          @for (line of l.lines; track $index) {
            <line [attr.x1]="line.a.x" [attr.y1]="line.a.y" [attr.x2]="line.b.x" [attr.y2]="line.b.y" [class.lit]="focus() === line.a.id || focus() === line.b.id" />
          }
          @for (d of l.dots; track d.id) {
            <g tabindex="0" role="link" [attr.aria-label]="d.title + ', ' + links(d.links)" [class.dim]="near() && !near()!.has(d.id)" [attr.transform]="'translate(' + d.x + ',' + d.y + ')'"
              (click)="open(d.id)" (keydown.enter)="open(d.id)" (mouseenter)="focus.set(d.id)" (mouseleave)="focus.set(null)" (focus)="focus.set(d.id)" (blur)="focus.set(null)">
              <circle class="reach" [attr.r]="d.r + 10" /><circle [attr.r]="d.r" [class.alone]="!d.links" [class.at]="focus() === d.id" />
              @if (l.dots.length <= 60 || d.links > 3 || near()?.has(d.id)) { <text [attr.y]="d.r + 15 * unit()" [attr.font-size]="12.5 * unit()" [attr.stroke-width]="4 * unit()" text-anchor="middle">{{ focus() === d.id ? d.title : short(d.title) }}</text> }
            </g>
          }
        </svg>
        <div class="zoom" data-guide="zoom" role="group" aria-label="Zoom">
          <button type="button" class="tool" aria-label="Zoom in" data-tip="Zoom in" (click)="zoom(.75)"><svg class="icon"><use href="#i-plus" /></svg></button>
          <button type="button" class="tool" aria-label="Zoom out" data-tip="Zoom out" (click)="zoom(1.33)"><svg class="icon"><use href="#i-minus" /></svg></button>
          <button type="button" class="tool" aria-label="Show everything" data-tip="Show everything" (click)="fit()"><svg class="icon"><use href="#i-fit" /></svg></button>
        </div>
      } @else { <div class="empty"><h2>Your notes will show here</h2><p>Write a few notes and link them by typing [[ in the text. Each link becomes a line on this map.</p><a class="btn btn-main" [routerLink]="['/workspaces', workspaceId()]">Open Notes</a></div> }
    }
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; height: 100%; overflow: hidden; }
    .caption { position: absolute; z-index: 1; top: .75rem; left: 2rem; max-width: min(34rem, calc(100% - 4rem)); pointer-events: none; } h1 { margin: 0; } .caption p { margin: .5rem 0 0; color: var(--ink-2); }
    svg:not(.icon) { flex: 1; min-height: 0; width: 100%; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; } svg.moving { cursor: grabbing; }
    line { stroke: var(--ink-3); stroke-opacity: .35; stroke-width: 1.25; } line.lit { stroke: var(--blue); stroke-opacity: 1; stroke-width: 2; }
    g { cursor: pointer; outline: none; } g.dim { opacity: .2; } .reach { fill: transparent; }
    circle { fill: #1565c0; } :host-context([data-bs-theme='dark']) circle:not(.reach) { fill: var(--blue); } circle.alone, :host-context([data-bs-theme='dark']) circle.alone { fill: var(--sheet); stroke: var(--ink-3); stroke-width: 1.5; }
    circle.at { stroke: var(--ink); stroke-width: 2.5; }
    text { fill: var(--ink); font-weight: 500; paint-order: stroke; stroke: var(--sheet); }
    .zoom { position: absolute; right: 1.25rem; bottom: 1.25rem; display: flex; padding: .25rem; border-radius: 99px; background: var(--surface); box-shadow: var(--float-shadow); }
    .empty { margin: auto; } .ghost { position: relative; flex: 1; } .ghost .bone { position: absolute; border-radius: 99px; }
    @media (prefers-reduced-motion: no-preference) { g { transition: opacity .15s ease; } }
    @media (max-width: 767px) { .caption { left: 1.25rem; } }
  `,
})
export class GraphPage {
  readonly workspaceId = input.required({ transform: numberAttribute });
  private readonly workspaces = inject(WorkspaceService);
  private readonly router = inject(Router);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');
  protected readonly layout = signal<Layout | null>(null);
  protected readonly view = signal<Box>({ x: 0, y: 0, w: 1, h: 1 });
  protected readonly error = signal('');
  protected readonly focus = signal<number | null>(null);
  protected readonly moving = signal(false);
  protected readonly ghosts = [[22, 38, 1.5], [36, 62, 2.25], [48, 34, 3], [58, 58, 1.75], [70, 40, 2.25], [66, 76, 1.25], [30, 80, 1.25]];
  /** The focused note and its direct neighbours. */
  protected readonly near = computed(() => {
    const id = this.focus();
    if (id === null) return null;
    return new Set([id, ...(this.layout()?.lines ?? []).filter((l) => l.a.id === id || l.b.id === id).flatMap((l) => [l.a.id, l.b.id])]);
  });
  protected readonly about = computed(() => {
    const l = this.layout();
    if (!l?.dots.length) return '';
    const start = `${plural(l.dots.length + l.hidden, 'note')} and ${plural(l.lines.length, 'connection')} between them.`;
    return l.hidden ? `${start} The ${l.dots.length} most linked ones are shown.` : `${start} Select a dot to open its note.`;
  });
  /** The room the picture has on screen, in pixels. */
  private readonly frame = signal({ w: 1000, h: 600 });
  /** Map units per pixel, so names stay the same size on every screen and at every zoom. */
  protected readonly unit = computed(() => Math.min(2, Math.max(this.view().w / this.frame().w, this.view().h / this.frame().h)));
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private travelled = 0;

  constructor() {
    const size = new ResizeObserver(([e]) => this.frame.set({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }));
    size.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => size.disconnect());
    effect(() => {
      this.workspaceId();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.layout.set(null);
    this.error.set('');
    this.workspaces.graph(this.workspaceId()).subscribe({ next: (g) => { this.layout.set(arrange(g)); this.fit(); }, error: (e) => this.error.set(errorMessage(e)) });
  }

  protected links(count: number): string { return plural(count, 'link'); }

  protected open(noteId: number): void {
    if (this.travelled > 6) return; // the end of a drag, not a click
    this.router.navigate(['/workspaces', this.workspaceId()], { queryParams: { note: noteId } });
  }

  // ---------- Moving around ----------
  protected fit(): void { this.view.set(this.layout()!.box); }

  /** Zooms round a point given as fractions of the picture, the centre by default. */
  protected zoom(by: number, fx = 0.5, fy = 0.5): void {
    const full = this.layout()!.box;
    const v = this.view();
    const w = Math.max(full.w / 12, Math.min(full.w * 1.6, v.w * by));
    const k = w / v.w;
    this.view.set({ x: v.x + v.w * (1 - k) * fx, y: v.y + v.h * (1 - k) * fy, w, h: v.h * k });
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    const box = this.svg()!.nativeElement.getBoundingClientRect();
    this.zoom(Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.004), (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }

  protected down(event: PointerEvent): void {
    if (!this.fingers.size) this.travelled = 0;
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  protected move(event: PointerEvent): void {
    const from = this.fingers.get(event.pointerId);
    if (!from) return;
    const to = { x: event.clientX, y: event.clientY };
    const box = this.svg()!.nativeElement.getBoundingClientRect();
    const v = this.view();
    const scale = Math.max(v.w / box.width, v.h / box.height); // the picture keeps its shape inside the frame
    this.travelled += Math.hypot(to.x - from.x, to.y - from.y);
    if (this.travelled > 6 && !this.moving()) { this.moving.set(true); this.svg()!.nativeElement.setPointerCapture(event.pointerId); }
    const other = [...this.fingers].find(([id]) => id !== event.pointerId)?.[1];
    this.fingers.set(event.pointerId, to);
    if (other) {
      const [was, is] = [Math.hypot(from.x - other.x, from.y - other.y), Math.hypot(to.x - other.x, to.y - other.y)];
      if (is > 1) this.zoom(was / is, ((to.x + other.x) / 2 - box.left) / box.width, ((to.y + other.y) / 2 - box.top) / box.height);
    } else if (this.moving()) this.view.set({ ...v, x: v.x - (to.x - from.x) * scale, y: v.y - (to.y - from.y) * scale });
  }

  protected up(event: PointerEvent): void {
    this.fingers.delete(event.pointerId);
    if (!this.fingers.size) this.moving.set(false);
  }

  protected short(title: string): string {
    return title.length > 28 ? `${title.slice(0, 27)}…` : title;
  }
}

/** A small force layout: notes push each other away, links pull them together, and a weak pull keeps it centred. */
function arrange(graph: Graph): Layout {
  const nodes = [...graph.nodes].sort((a, b) => b.linkCount - a.linkCount).slice(0, MAX_DOTS);
  const dots: Dot[] = nodes.map((n, i) => ({
    id: n.id, title: n.title, links: n.linkCount, r: 6 + Math.min(14, 3 * Math.sqrt(n.linkCount)),
    // A spiral start gives the same picture every time.
    x: 26 * Math.sqrt(i) * Math.cos(i * 2.4), y: 26 * Math.sqrt(i) * Math.sin(i * 2.4),
  }));
  const byId = new Map(dots.map((d) => [d.id, d]));
  // Two notes that link to each other are one line on the map.
  const pairs = new Set<string>();
  const lines = graph.edges.flatMap((e) => {
    const [a, b] = [byId.get(e.source), byId.get(e.target)];
    const key = `${Math.min(e.source, e.target)}-${Math.max(e.source, e.target)}`;
    if (!a || !b || a === b || pairs.has(key)) return [];
    pairs.add(key);
    return [{ a, b }];
  });

  const rounds = 260;
  for (let round = 0; round < rounds; round++) {
    const step = 24 * (1 - round / rounds);
    const push = new Map(dots.map((d) => [d, { x: -d.x * 0.045, y: -d.y * 0.06 }]));
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const [a, b] = [dots[i], dots[j]];
        const [dx, dy] = [a.x - b.x || 0.1, a.y - b.y || 0.1];
        // Labels are wide, so dots need more room sideways than up and down.
        const force = 30000 / ((dx * dx) / 3 + dy * dy);
        const distance = Math.hypot(dx, dy);
        const [fx, fy] = [(dx / distance) * force, (dy / distance) * force];
        const [pa, pb] = [push.get(a)!, push.get(b)!];
        pa.x += fx; pa.y += fy; pb.x -= fx; pb.y -= fy;
      }
    }
    for (const { a, b } of lines) {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const pull = (Math.hypot(dx, dy) - 160) * 0.0012;
      const [pa, pb] = [push.get(a)!, push.get(b)!];
      pa.x += dx * pull; pa.y += dy * pull; pb.x -= dx * pull; pb.y -= dy * pull;
    }
    for (const d of dots) {
      const p = push.get(d)!;
      const size = Math.hypot(p.x, p.y) || 1;
      d.x += (p.x / size) * Math.min(size, step);
      d.y += (p.y / size) * Math.min(size, step);
    }
  }
  const xs = dots.map((d) => d.x);
  const ys = dots.map((d) => d.y);
  // Keep a minimum size, so that a handful of notes is not blown up to fill the screen.
  const width = Math.max(Math.min(720, innerWidth), Math.max(...xs) - Math.min(...xs) + 150);
  const height = Math.max(440, Math.max(...ys) - Math.min(...ys) + 120);
  const box = dots.length
    ? { x: (Math.max(...xs) + Math.min(...xs) - width) / 2, y: (Math.max(...ys) + Math.min(...ys) - height) / 2, w: width, h: height }
    : { x: 0, y: 0, w: 1, h: 1 };
  return { dots, lines, box, hidden: graph.nodes.length - dots.length };
}
