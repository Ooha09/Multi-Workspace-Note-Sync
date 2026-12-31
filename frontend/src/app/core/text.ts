import { Pipe, PipeTransform } from '@angular/core';
import { NgForm } from '@angular/forms';

/** The first words of a note without its Markdown marks, for lists. */
export function plain(markdown: string): string {
  return markdown
    .replace(/```\w*|`/g, '')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+(\[[ xX]\]\s*)?/gm, '')
    .replace(/^\s*\|.*$/gm, '') // tables do not read well on one line
    .replace(/^\s*[-*_=]{3,}\s*$/gm, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[|\]\]|\*\*|__|~~/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\W)[*_](\S[^*_]*\S)[*_](?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function initials(name: string | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const parts = words.filter((w, i) => i === 0 || !/^(jr|sr|ii|iii|iv)\.?$/i.test(w));
  const first = (word: string) => [...word][0] ?? '';
  return ((parts[0] ? first(parts[0]) : '') + (parts.length > 1 ? first(parts[parts.length - 1]) : '')).toUpperCase() || '?';
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const dayYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "10:42" today, "Yesterday", then "12 Dec", with the year once it is another one. */
export function when(value: string | Date): string {
  const date = new Date(value);
  const now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return time.format(date);
  if (days === 1) return 'Yesterday';
  return (date.getFullYear() === now.getFullYear() ? day : dayYear).format(date);
}

@Pipe({ name: 'when' })
export class WhenPipe implements PipeTransform {
  transform(value: string): string { return when(value); }
}

@Pipe({ name: 'plain' })
export class PlainPipe implements PipeTransform {
  transform(value: string): string { return plain(value); }
}

/** On submit: shows what is wrong and moves to the first field that needs attention. True when the form can be sent. */
export function ready(form: NgForm, event: Event): boolean {
  if (form.valid) return true;
  form.control.markAllAsTouched();
  setTimeout(() => (event.target as HTMLElement).querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid')?.focus());
  return false;
}
