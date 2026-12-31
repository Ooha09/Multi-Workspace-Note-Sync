import { HttpErrorResponse } from '@angular/common/http';

/** Turns any failed request into one sentence for the person using the app. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Something went wrong. Try again.';
  if (error.status === 0) return 'The server cannot be reached. Check your connection.';
  if (error.status === 429) return 'Too many attempts. Wait a minute, then try again.';
  const fields = error.error?.errors as Record<string, string[]> | undefined;
  const first = fields && Object.values(fields)[0]?.[0];
  return first ?? error.error?.detail ?? `The request failed (${error.status}).`;
}
