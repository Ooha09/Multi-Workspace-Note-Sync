import { Injectable, signal } from '@angular/core';

export interface DialogOption { value: string; label: string; color?: string; }
export interface Toast { id: number; text: string; error: boolean; undo?: () => void; }
export interface DialogRequest {
  title: string;
  message?: string;
  action: string;
  danger?: boolean;
  /** For what cannot be undone: the button has to be held down. */
  hold?: boolean;
  /** Present when the dialog asks for text. */
  input?: { label: string; value: string; maxLength: number };
  /** Present when the dialog asks for a choice. */
  select?: { label: string; value: string; options: DialogOption[] };
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  readonly request = signal<DialogRequest | null>(null);
  readonly toasts = signal<Toast[]>([]);
  private settle: ((value: string | null) => void) | null = null;
  private nextToast = 1;

  async confirm(title: string, message: string, action: string, danger = false, hold = false): Promise<boolean> {
    return (await this.open({ title, message, action, danger, hold })) !== null;
  }

  prompt(title: string, label: string, action: string, value = '', maxLength = 100): Promise<string | null> {
    return this.open({ title, action, input: { label, value, maxLength } });
  }

  choose(title: string, label: string, action: string, options: DialogOption[], value: string): Promise<string | null> {
    return this.open({ title, action, select: { label, value, options } });
  }

  close(value: string | null): void {
    this.request.set(null);
    this.settle?.(value);
    this.settle = null;
  }

  /** A short message in the corner. With `undo`, it stays longer and offers to take the step back. */
  toast(text: string, error = false, undo?: () => void): void {
    const id = this.nextToast++;
    // Newer news replaces older news. Errors and anything with Undo stay until they run out.
    this.toasts.update((all) => [...all.filter((t) => t.error || t.undo).slice(-1), { id, text, error, undo }]);
    setTimeout(() => this.dismiss(id), error || undo ? 8000 : 4000);
  }

  dismiss(id: number): void {
    this.toasts.update((all) => all.filter((t) => t.id !== id));
  }

  private open(request: DialogRequest): Promise<string | null> {
    this.close(null);
    this.request.set(request);
    return new Promise((resolve) => (this.settle = resolve));
  }
}
