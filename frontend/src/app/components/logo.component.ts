import { Component, input } from '@angular/core';

/** The mark is a pair of link brackets around two lines of text: [[a note that links to another]]. */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="13" /><path d="M14.500 10H9.500v20h5M25.500 10h5v20h-5" /><path class="text" d="M16 17h8M16 23h5" /></svg>
    @if (!small()) { <span>Note Sync</span> }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: .75rem; font-size: 1.1875rem; font-weight: 600; letter-spacing: -.015em; white-space: nowrap; }
    svg { width: 2.5rem; height: 2.5rem; flex: none; fill: none; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    rect { fill: #fff; } path { stroke: #0d2c58; } .text { stroke: #1565c0; }
    :host(.dark-mark) rect { fill: #0d2c58; } :host(.dark-mark) path { stroke: #fff; } :host(.dark-mark) .text { stroke: #86b9f7; }
  `,
  host: { role: 'img', 'aria-label': 'Note Sync' },
})
export class LogoComponent { readonly small = input(false); }
