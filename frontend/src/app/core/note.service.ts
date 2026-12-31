import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { NoteDetail, NoteFilter, NoteListItem, NoteUpdate, Paged, PublicNote, Revision, RevisionDetail } from './models';

@Injectable({ providedIn: 'root' })
export class NoteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/notes`;
  private readonly publicUrl = `${environment.apiUrl}/public/notes`;

  /** Pass null to look in every workspace the person can open, newest first. */
  search(workspaceId: number | null, filter: NoteFilter = {}) {
    let params = new HttpParams();
    if (workspaceId !== null) params = params.set('workspaceId', workspaceId);
    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined && value !== '') params = params.set(key, value);
    }
    return this.http.get<Paged<NoteListItem>>(this.url, { params });
  }

  get(id: number) { return this.http.get<NoteDetail>(`${this.url}/${id}`); }
  create(workspaceId: number, title: string, folderId: number | null, contentMarkdown = '') {
    return this.http.post<NoteDetail>(this.url, { workspaceId, title, folderId, contentMarkdown });
  }
  update(id: number, update: NoteUpdate) { return this.http.put<NoteDetail>(`${this.url}/${id}`, update); }
  setPinned(id: number, isPinned: boolean) { return this.http.patch<NoteDetail>(`${this.url}/${id}/pin`, { isPinned }); }
  setPublic(id: number, isPublic: boolean) {
    return this.http.patch<{ isPublic: boolean; publicSlug: string | null }>(`${this.url}/${id}/publish`, { isPublic });
  }
  moveToTrash(id: number) { return this.http.delete<void>(`${this.url}/${id}`); }
  deleteForever(id: number) { return this.http.delete<void>(`${this.url}/${id}`, { params: { permanent: true } }); }
  restoreFromTrash(id: number) { return this.http.post<NoteDetail>(`${this.url}/${id}/restore`, null); }

  revisions(id: number, page = 1) { return this.http.get<Paged<Revision>>(`${this.url}/${id}/revisions`, { params: { page, pageSize: 50 } }); }
  revision(id: number, revisionId: number) { return this.http.get<RevisionDetail>(`${this.url}/${id}/revisions/${revisionId}`); }
  restoreRevision(id: number, revisionId: number) { return this.http.post<NoteDetail>(`${this.url}/${id}/revisions/${revisionId}/restore`, null); }

  export(id: number, format: 'md' | 'html') { return this.http.get(`${this.url}/${id}/export`, { params: { format }, responseType: 'blob' }); }

  getPublic(slug: string) { return this.http.get<PublicNote>(`${this.publicUrl}/${encodeURIComponent(slug)}`); }
  flagPublic(slug: string, reason: string) { return this.http.post<void>(`${this.publicUrl}/${encodeURIComponent(slug)}/flag`, { reason }); }
}
