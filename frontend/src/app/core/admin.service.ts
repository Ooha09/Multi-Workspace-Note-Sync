import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { AdminNote, AuditLog, Dashboard, Paged, User } from './models';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin`;

  dashboard() { return this.http.get<Dashboard>(`${this.url}/dashboard`); }
  users(q: string, page: number) { return this.http.get<Paged<User>>(`${this.url}/users`, { params: { q, page } }); }
  setActive(id: number, isActive: boolean) { return this.http.patch<User>(`${this.url}/users/${id}/status`, { isActive }); }
  publicNotes(flaggedOnly: boolean, page: number) { return this.http.get<Paged<AdminNote>>(`${this.url}/notes`, { params: { flaggedOnly, page } }); }
  unpublish(id: number) { return this.http.patch<void>(`${this.url}/notes/${id}/unpublish`, null); }
  auditLogs(page: number) { return this.http.get<Paged<AuditLog>>(`${this.url}/audit-logs`, { params: { page } }); }
}
