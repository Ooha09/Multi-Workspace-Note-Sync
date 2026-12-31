import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { Tag } from './models';

@Injectable({ providedIn: 'root' })
export class TagService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/tags`;

  list(workspaceId: number) { return this.http.get<Tag[]>(this.url, { params: { workspaceId } }); }
  create(workspaceId: number, name: string, colorHex: string) { return this.http.post<Tag>(this.url, { workspaceId, name, colorHex }); }
  update(tag: Tag) { return this.http.put<Tag>(`${this.url}/${tag.id}`, { name: tag.name, colorHex: tag.colorHex }); }
  delete(id: number) { return this.http.delete<void>(`${this.url}/${id}`); }
}
