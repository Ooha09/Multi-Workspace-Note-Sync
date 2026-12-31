import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthResponse, User } from './models';

const SESSION_KEY = 'notesync.session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly url = `${environment.apiUrl}/auth`;
  private readonly session = signal<AuthResponse | null>(readSession());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly userId = computed(() => this.session()?.user.id ?? null);
  readonly isAdmin = computed(() => this.user()?.role === 'Admin');

  get token(): string | null {
    const session = this.session();
    return session && new Date(session.expiresAt) > new Date() ? session.token : null;
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.url}/login`, { email, password }).pipe(tap((r) => this.store(r)));
  }

  register(fullName: string, email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.url}/register`, { fullName, email, password }).pipe(tap((r) => this.store(r)));
  }

  /** Reads the profile. Also the cheapest way to ask whether the server can be reached. */
  profile(): Observable<User> {
    return this.http.get<User>(`${this.url}/me`);
  }

  updateName(fullName: string): Observable<User> {
    return this.http.put<User>(`${this.url}/me`, { fullName }).pipe(tap((user) => this.store({ ...this.session()!, user })));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.put<void>(`${this.url}/password`, { currentPassword, newPassword });
  }

  /** The session ended by itself. Unsynced drafts stay in this browser and are sent after the next sign-in. */
  expire(): void {
    if (!this.session()) return;
    this.store(null);
    this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url, expired: 1 } });
  }

  logout(): void {
    this.store(null);
    this.router.navigate(['/login']);
  }

  private store(session: AuthResponse | null): void {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
    this.session.set(session);
  }
}

function readSession(): AuthResponse | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthResponse | null;
    return session && new Date(session.expiresAt) > new Date() ? session : null;
  } catch {
    return null;
  }
}
