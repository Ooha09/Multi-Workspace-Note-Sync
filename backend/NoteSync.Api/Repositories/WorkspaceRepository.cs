using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;

namespace NoteSync.Api.Repositories;

public record WorkspaceAccess(WorkspacePermission Permission, bool IsArchived);

public interface IWorkspaceRepository
{
    /// <summary>Null when the workspace does not exist or the user has no place in it.</summary>
    Task<WorkspaceAccess?> GetAccessAsync(int workspaceId, int userId);
    /// <summary>Every workspace the user owns or was invited to.</summary>
    Task<List<int>> GetAccessibleIdsAsync(int userId);
    Task<List<WorkspaceDto>> ListForUserAsync(int userId, int? workspaceId = null);
    /// <summary>
    /// Opens a transaction holding the workspace's row lock. Writers in one workspace take turns, which keeps
    /// version checks, note links and the folder tree consistent when people save at the same moment.
    /// </summary>
    Task<IDbContextTransaction> BeginExclusiveAsync(int workspaceId);
}

public class WorkspaceRepository(AppDbContext db) : IWorkspaceRepository
{
    public async Task<WorkspaceAccess?> GetAccessAsync(int workspaceId, int userId)
    {
        var row = await db.Workspaces.Where(w => w.Id == workspaceId).Select(w => new
        {
            w.OwnerId,
            w.IsArchived,
            Member = w.Members.Where(m => m.UserId == userId).Select(m => (WorkspacePermission?)m.Permission).FirstOrDefault()
        }).SingleOrDefaultAsync();
        if (row is null) return null;
        if (row.OwnerId == userId) return new WorkspaceAccess(WorkspacePermission.Owner, row.IsArchived);
        return row.Member is { } permission ? new WorkspaceAccess(permission, row.IsArchived) : null;
    }

    public Task<List<int>> GetAccessibleIdsAsync(int userId) =>
        db.Workspaces.Where(w => w.OwnerId == userId || w.Members.Any(m => m.UserId == userId)).Select(w => w.Id).ToListAsync();

    public async Task<List<WorkspaceDto>> ListForUserAsync(int userId, int? workspaceId = null)
    {
        var rows = await db.Workspaces
            .Where(w => w.OwnerId == userId || w.Members.Any(m => m.UserId == userId))
            .Where(w => workspaceId == null || w.Id == workspaceId)
            .OrderBy(w => w.Name)
            .Select(w => new
            {
                Workspace = w,
                OwnerName = w.Owner.FullName,
                Member = w.Members.Where(m => m.UserId == userId).Select(m => (WorkspacePermission?)m.Permission).FirstOrDefault(),
                NoteCount = w.Notes.Count(n => !n.IsDeleted),
                MemberCount = w.Members.Count
            }).AsNoTracking().ToListAsync();

        return rows.Select(r => new WorkspaceDto(r.Workspace.Id, r.Workspace.Name, r.Workspace.Description,
            r.Workspace.OwnerId, r.OwnerName, r.Workspace.IsArchived,
            r.Workspace.OwnerId == userId ? WorkspacePermission.Owner : r.Member!.Value,
            r.NoteCount, r.MemberCount + 1, r.Workspace.CreatedAt, r.Workspace.UpdatedAt)).ToList();
    }

    public async Task<IDbContextTransaction> BeginExclusiveAsync(int workspaceId)
    {
        var tx = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlAsync($"SELECT `Id` FROM `Workspaces` WHERE `Id` = {workspaceId} FOR UPDATE");
        return tx;
    }
}
