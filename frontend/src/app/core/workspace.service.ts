import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { Folder, Graph, Member, Permission, Workspace } from './models';

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/workspaces`;
  private readonly foldersUrl = `${environment.apiUrl}/folders`;

  list() { return this.http.get<Workspace[]>(this.url); }
  get(id: number) { return this.http.get<Workspace>(`${this.url}/${id}`); }
  create(name: string, description: string) { return this.http.post<Workspace>(this.url, { name, description }); }
  update(id: number, name: string, description: string) { return this.http.put<Workspace>(`${this.url}/${id}`, { name, description }); }
  setArchived(id: number, isArchived: boolean) { return this.http.patch<Workspace>(`${this.url}/${id}/archive`, { isArchived }); }
  delete(id: number) { return this.http.delete<void>(`${this.url}/${id}`); }

  members(id: number) { return this.http.get<Member[]>(`${this.url}/${id}/members`); }
  invite(id: number, email: string, permission: Permission) { return this.http.post<Member>(`${this.url}/${id}/members`, { email, permission }); }
  setPermission(id: number, memberId: number, permission: Permission) { return this.http.put<Member>(`${this.url}/${id}/members/${memberId}`, { permission }); }
  removeMember(id: number, memberId: number) { return this.http.delete<void>(`${this.url}/${id}/members/${memberId}`); }

  graph(id: number) { return this.http.get<Graph>(`${this.url}/${id}/graph`); }

  folders(id: number) { return this.http.get<Folder[]>(`${this.url}/${id}/folders`); }
  createFolder(workspaceId: number, name: string, parentFolderId: number | null) { return this.http.post<Folder>(this.foldersUrl, { workspaceId, name, parentFolderId }); }
  updateFolder(id: number, name: string, parentFolderId: number | null) { return this.http.put<Folder>(`${this.foldersUrl}/${id}`, { name, parentFolderId }); }
  deleteFolder(id: number) { return this.http.delete<void>(`${this.foldersUrl}/${id}`); }
}

export interface FlatFolder { id: number; parentFolderId: number | null; name: string; path: string; }

/** The tree as a list with full paths, for select boxes. */
export function flattenFolders(folders: Folder[], prefix = ''): FlatFolder[] {
  return folders.flatMap((f) => {
    const path = prefix + f.name;
    return [{ id: f.id, parentFolderId: f.parentFolderId, name: f.name, path }, ...flattenFolders(f.children, `${path} / `)];
  });
}
