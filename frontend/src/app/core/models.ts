export type Permission = 'Viewer' | 'Editor' | 'Owner';

export interface Paged<T> { items: T[]; page: number; pageSize: number; totalCount: number; }
export interface User { id: number; fullName: string; email: string; role: 'Admin' | 'User'; isActive: boolean; createdAt: string; }
export interface AuthResponse { token: string; expiresAt: string; user: User; }

export interface Workspace {
  id: number; name: string; description: string; ownerId: number; ownerName: string; isArchived: boolean;
  permission: Permission; noteCount: number; memberCount: number; createdAt: string; updatedAt: string;
}
/** `id` is null for the owner, who cannot be removed. */
export interface Member { id: number | null; userId: number; fullName: string; email: string; permission: Permission; since: string; }
export interface Folder { id: number; workspaceId: number; parentFolderId: number | null; name: string; noteCount: number; children: Folder[]; }
export interface Tag { id: number; name: string; colorHex: string; }

export interface NoteListItem {
  id: number; workspaceId: number; folderId: number | null; title: string; snippet: string; isPinned: boolean;
  isPublic: boolean; versionNumber: number; updatedAt: string; deletedAt: string | null; tags: Tag[];
}
export interface NoteRef { id: number; title: string; }
export interface NoteDetail {
  id: number; workspaceId: number; folderId: number | null; authorId: number; authorName: string; title: string;
  contentMarkdown: string; isPinned: boolean; isDeleted: boolean; isPublic: boolean; publicSlug: string | null;
  versionNumber: number; createdAt: string; updatedAt: string; tags: Tag[]; outgoingLinks: NoteRef[]; backlinks: NoteRef[];
}
export interface NoteFilter {
  folderId?: number; tagId?: number; pinned?: boolean; trash?: boolean; q?: string; updatedFrom?: string;
  page?: number; pageSize?: number;
}
export interface NoteUpdate {
  title: string; contentMarkdown: string; folderId: number | null; tagIds?: number[]; versionNumber: number;
}
export interface Revision { id: number; versionNumber: number; title: string; editedBy: string; createdAt: string; contentLength: number; }
export interface RevisionDetail { id: number; versionNumber: number; title: string; contentMarkdown: string; editedBy: string; createdAt: string; }
export interface GraphNode { id: number; title: string; folderId: number | null; linkCount: number; }
export interface Graph { nodes: GraphNode[]; edges: { source: number; target: number }[]; }
export interface PublicNote { title: string; html: string; updatedAt: string; }

export interface AuditLog { id: number; userName: string | null; action: string; entityType: string; entityId: number | null; details: string; createdAt: string; }
export interface Dashboard {
  totalUsers: number; activeUsers: number; totalWorkspaces: number; totalNotes: number; trashedNotes: number;
  publishedNotes: number; flaggedNotes: number; contentBytes: number; recentActivity: AuditLog[];
}
export interface AdminNote {
  id: number; title: string; ownerName: string; publicSlug: string | null; isFlagged: boolean; flagReason: string | null;
  flaggedAt: string | null; updatedAt: string;
}
