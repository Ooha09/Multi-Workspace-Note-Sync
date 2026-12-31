import { signal } from '@angular/core';

export type Theme = 'light' | 'dark';
const KEY = 'notesync.theme';
const system = matchMedia('(prefers-color-scheme: dark)');

/** The colour mode on screen. It follows the system until the person picks one. */
export const theme = signal<Theme>(pick());

function pick(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : system.matches ? 'dark' : 'light';
}

function apply(): void {
  // Bootstrap switches its colours with this attribute.
  document.documentElement.dataset['bsTheme'] = theme();
}

export function startTheme(): void {
  apply();
  system.addEventListener('change', () => {
    if (!localStorage.getItem(KEY)) {
      theme.set(pick());
      apply();
    }
  });
}

export function toggleTheme(): void {
  theme.set(theme() === 'dark' ? 'light' : 'dark');
  localStorage.setItem(KEY, theme());
  apply();
}
