using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Repositories;

namespace NoteSync.Api.Services;

public interface IFolderService
{
    Task<List<FolderDto>> GetTreeAsync(int workspaceId, int userId);
    Task<FolderDto> CreateAsync(int userId, CreateFolderRequest request);
    Task<FolderDto> UpdateAsync(int id, int userId, UpdateFolderRequest request);
    Task DeleteAsync(int id, int userId);
}

public class FolderService(AppDbContext db, IWorkspaceRepository workspaces, IWorkspaceAuthorizationService auth,
    TimeProvider clock) : IFolderService
{
    public async Task<List<FolderDto>> GetTreeAsync(int workspaceId, int userId)
    {
        await auth.RequireAsync(workspaceId, userId, WorkspacePermission.Viewer);
        var rows = await db.Folders.Where(f => f.WorkspaceId == workspaceId).OrderBy(f => f.Name)
            .Select(f => new { f.Id, f.ParentFolderId, f.Name, NoteCount = f.Notes.Count(n => !n.IsDeleted) }).ToListAsync();
        var folders = rows.Select(f => new FolderDto(f.Id, workspaceId, f.ParentFolderId, f.Name, f.NoteCount, [])).ToList();
        var byId = folders.ToDictionary(f => f.Id);
        foreach (var folder in folders)
            if (folder.ParentFolderId is { } parentId) byId[parentId].Children.Add(folder);
        return folders.Where(f => f.ParentFolderId is null).ToList();
    }

    public async Task<FolderDto> CreateAsync(int userId, CreateFolderRequest request)
    {
        await auth.RequireAsync(request.WorkspaceId, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(request.WorkspaceId);
        await EnsureParentAsync(request.WorkspaceId, request.ParentFolderId);
        var folder = new Folder
        {
            WorkspaceId = request.WorkspaceId,
            ParentFolderId = request.ParentFolderId,
            Name = request.Name.Trim(),
            CreatedAt = clock.GetUtcNow().UtcDateTime
        };
        db.Folders.Add(folder);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return await ToDtoAsync(folder);
    }

    public async Task<FolderDto> UpdateAsync(int id, int userId, UpdateFolderRequest request)
    {
        var workspaceId = await RequireEditorAsync(id, userId);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var folder = await FindAsync(id);
        await EnsureParentAsync(workspaceId, request.ParentFolderId);
        await EnsureNotInsideItselfAsync(folder, request.ParentFolderId);
        folder.ParentFolderId = request.ParentFolderId;
        folder.Name = request.Name.Trim();
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return await ToDtoAsync(folder);
    }

    /// <summary>Notes in the folder move to the workspace root. Subfolders move up one level and keep their notes.</summary>
    public async Task DeleteAsync(int id, int userId)
    {
        var workspaceId = await RequireEditorAsync(id, userId);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var folder = await FindAsync(id);
        var parentId = folder.ParentFolderId;
        await db.Folders.Where(f => f.ParentFolderId == id).ExecuteUpdateAsync(s => s.SetProperty(f => f.ParentFolderId, parentId));
        await db.Notes.Where(n => n.FolderId == id).ExecuteUpdateAsync(s => s.SetProperty(n => n.FolderId, (int?)null));
        db.Folders.Remove(folder);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
    }

    private async Task<int> RequireEditorAsync(int folderId, int userId)
    {
        var workspaceId = await db.Folders.Where(f => f.Id == folderId).Select(f => (int?)f.WorkspaceId).SingleOrDefaultAsync()
            ?? throw AppException.NotFound("The folder");
        await auth.RequireAsync(workspaceId, userId, WorkspacePermission.Editor);
        return workspaceId;
    }

    private async Task EnsureParentAsync(int workspaceId, int? parentId)
    {
        if (parentId is not null && !await db.Folders.AnyAsync(f => f.Id == parentId && f.WorkspaceId == workspaceId))
            throw AppException.BadRequest("The parent folder is not in this workspace.");
    }

    private async Task EnsureNotInsideItselfAsync(Folder folder, int? newParentId)
    {
        if (newParentId is null) return;
        var parents = await db.Folders.Where(f => f.WorkspaceId == folder.WorkspaceId)
            .Select(f => new { f.Id, f.ParentFolderId }).ToDictionaryAsync(f => f.Id, f => f.ParentFolderId);
        for (var current = newParentId; current is { } id; current = parents[id])
            if (id == folder.Id) throw AppException.BadRequest("A folder cannot be moved inside itself.");
    }

    private async Task<Folder> FindAsync(int id) =>
        await db.Folders.FindAsync(id) ?? throw AppException.NotFound("The folder");

    private async Task<FolderDto> ToDtoAsync(Folder f) => new(f.Id, f.WorkspaceId, f.ParentFolderId, f.Name,
        await db.Notes.CountAsync(n => n.FolderId == f.Id && !n.IsDeleted), []);
}
