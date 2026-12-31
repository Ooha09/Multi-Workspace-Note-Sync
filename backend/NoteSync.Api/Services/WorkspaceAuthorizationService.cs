using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Repositories;

namespace NoteSync.Api.Services;

public interface IWorkspaceAuthorizationService
{
    /// <summary>
    /// Checks that the user holds at least <paramref name="minimum"/> in the workspace and returns what they hold.
    /// People outside the workspace get 404, so they cannot learn that it exists.
    /// </summary>
    Task<WorkspacePermission> RequireAsync(int workspaceId, int userId, WorkspacePermission minimum, bool allowArchived = false);
}

public class WorkspaceAuthorizationService(IWorkspaceRepository workspaces) : IWorkspaceAuthorizationService
{
    public async Task<WorkspacePermission> RequireAsync(int workspaceId, int userId, WorkspacePermission minimum, bool allowArchived = false)
    {
        var access = await workspaces.GetAccessAsync(workspaceId, userId) ?? throw AppException.NotFound("The workspace");
        if (access.Permission < minimum)
            throw AppException.Forbidden($"This needs {minimum} permission in the workspace.");
        if (access.IsArchived && minimum > WorkspacePermission.Viewer && !allowArchived)
            throw AppException.Forbidden("This workspace is archived and read-only. Unarchive it to make changes.");
        return access.Permission;
    }
}
