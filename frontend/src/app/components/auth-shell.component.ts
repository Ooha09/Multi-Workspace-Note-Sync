import { Component } from '@angular/core';
import { LogoComponent } from './logo.component';

/** The frame of the sign-in and sign-up screens: what the app does on the left, the form on the right. */
@Component({
  selector: 'app-auth-shell',
  imports: [LogoComponent],
  template: `
    <aside>
      <app-logo />
      <div>
        <h2>Notes that link to each other and stay in sync</h2>
        <!-- A small picture of the main idea: one note names another, and that note knows about it. -->
        <div class="picture" aria-hidden="true">
          <div class="note one"><strong>Operating systems</strong><p>A ready process waits for the CPU. Who goes next is decided by <b>CPU scheduling</b>.</p></div>
          <svg viewBox="0 0 60 64"><path d="M6 2v26a16 16 0 0 0 16 16h30M44 36l9 8-9 8" /></svg>
          <div class="note two"><strong>CPU scheduling</strong><p>Round robin gives each process a short turn.</p><span><svg class="icon"><use href="#i-link" /></svg>Linked from Operating systems</span></div>
        </div>
      </div>
      <p class="foot">Edits you make offline are kept in this browser and saved when you are back.</p>
    </aside>
    <main><div class="form"><app-logo class="dark-mark small-only" /><ng-content /></div></main>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: .75rem; min-height: 100dvh; padding: .75rem; }
    aside { display: flex; flex-direction: column; justify-content: space-between; gap: 2rem; padding: clamp(1.75rem, 3.5vw, 3.5rem); border-radius: 32px; background: var(--dock); color: #fff; }
    h2 { margin: 0 0 clamp(1.5rem, 5vh, 3rem); max-width: 15ch; font-size: clamp(2rem, 3.4vw, 3.25rem); line-height: 1.06; letter-spacing: -.032em; color: #fff; }
    .picture { display: grid; max-width: 31rem; } .note { padding: 1.125rem 1.25rem; border-radius: 22px; background: #fff; color: #101828; box-shadow: 0 24px 40px -28px rgb(0 0 0 / .7); }
    .note strong { font-size: 1.0625rem; } .note p { margin: .25rem 0 0; font-size: .9375rem; color: #475467; } .note b { color: #1565c0; text-decoration: underline; text-underline-offset: .2em; }
    .one { width: 82%; } .two { width: 82%; justify-self: end; margin-top: -2.5rem; } .picture > svg { width: 3.75rem; height: 4rem; margin: 0 0 0 1.25rem; fill: none; stroke: #7db8f7; stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; }
    .note span { display: inline-flex; align-items: center; gap: .375rem; margin-top: .75rem; font-size: .84375rem; font-weight: 500; color: #1565c0; } .note .icon { width: 1rem; height: 1rem; }
    .foot { margin: 0; max-width: 44ch; font-size: .90625rem; color: rgb(255 255 255 / .85); }
    main { display: grid; place-items: center; padding: 2rem 1.25rem; border-radius: 32px; background: var(--sheet); } .form { width: 100%; max-width: 24rem; } .small-only { display: none; }
    @media (max-width: 900px) { :host { grid-template-columns: minmax(0, 1fr); padding: 0; } aside { display: none; } main { border-radius: 0; align-items: start; padding-top: 2rem; } .small-only { display: inline-flex; margin-bottom: 2.5rem; } }
  `,
})
export class AuthShellComponent {}
