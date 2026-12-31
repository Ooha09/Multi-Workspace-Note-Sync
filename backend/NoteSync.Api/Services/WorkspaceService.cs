using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Repositories;

namespace NoteSync.Api.Services;

public interface IWorkspaceService
{
    Task<List<WorkspaceDto>> ListAsync(int userId);
    Task<WorkspaceDto> GetAsync(int id, int userId);
    Task<WorkspaceDto> CreateAsync(int userId, WorkspaceRequest request);
    Task<WorkspaceDto> UpdateAsync(int id, int userId, WorkspaceRequest request);
    Task<WorkspaceDto> SetArchivedAsync(int id, int userId, bool archived);
    Task DeleteAsync(int id, int userId);
    Task<List<MemberDto>> ListMembersAsync(int id, int userId);
    Task<MemberDto> InviteAsync(int id, int userId, InviteMemberRequest request);
    Task<MemberDto> ChangePermissionAsync(int id, int memberId, int userId, WorkspacePermission permission);
    Task RemoveMemberAsync(int id, int memberId, int userId);
}

public class WorkspaceService(AppDbContext db, IWorkspaceRepository workspaces, IWorkspaceAuthorizationService auth,
    IAuditService audit, TimeProvider clock) : IWorkspaceService
{
    public Task<List<WorkspaceDto>> ListAsync(int userId) => workspaces.ListForUserAsync(userId);

    public async Task<WorkspaceDto> GetAsync(int id, int userId) =>
        (await workspaces.ListForUserAsync(userId, id)).SingleOrDefault() ?? throw AppException.NotFound("The workspace");

    public async Task<WorkspaceDto> CreateAsync(int userId, WorkspaceRequest request)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var workspace = new Workspace
        {
            Name = request.Name.Trim(),
            Description = request.Description?.Trim() ?? "",
            OwnerId = userId,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Workspaces.Add(workspace);
        await db.SaveChangesAsync();
        return await GetAsync(workspace.Id, userId);
    }

    public async Task<WorkspaceDto> UpdateAsync(int id, int userId, WorkspaceRequest request)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Owner);
        var workspace = await FindAsync(id);
        workspace.Name = request.Name.Trim();
        workspace.Description = request.Description?.Trim() ?? "";
        workspace.UpdatedAt = clock.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync();
        return await GetAsync(id, userId);
    }

    public async Task<WorkspaceDto> SetArchivedAsync(int id, int userId, bool archived)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Owner, allowArchived: true);
        var workspace = await FindAsync(id);
        workspace.IsArchived = archived;
        workspace.UpdatedAt = clock.GetUtcNow().UtcDateTime;
        audit.Add(userId, archived ? "WorkspaceArchived" : "WorkspaceUnarchived", nameof(Workspace), id, workspace.Name);
        await db.SaveChangesAsync();
        return await GetAsync(id, userId);
    }

    public async Task DeleteAsync(int id, int userId)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Owner, allowArchived: true);
        await using var tx = await workspaces.BeginExclusiveAsync(id);
        var workspace = await FindAsync(id);
        // Folders point at each other, and MySQL will not cascade through a restricted self-reference. Flatten first.
        await db.Folders.Where(f => f.WorkspaceId == id).ExecuteUpdateAsync(s => s.SetProperty(f => f.ParentFolderId, (int?)null));
        db.Workspaces.Remove(workspace);
        audit.Add(userId, "WorkspaceDeleted", nameof(Workspace), id, workspace.Name);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
    }

    public async Task<List<MemberDto>> ListMembersAsync(int id, int userId)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Viewer);
        var owner = await db.Workspaces.Where(w => w.Id == id)
            .Select(w => new MemberDto(null, w.OwnerId, w.Owner.FullName, w.Owner.Email, WorkspacePermission.Owner, w.CreatedAt))
            .SingleAsync();
        var members = await db.WorkspaceMembers.Where(m => m.WorkspaceId == id).OrderBy(m => m.User.FullName)
            .Select(m => new MemberDto(m.Id, m.UserId, m.User.FullName, m.User.Email, m.Permission, m.InvitedAt)).ToListAsync();
        return [owner, .. members];
    }

    public async Task<MemberDto> InviteAsync(int id, int userId, InviteMemberRequest request)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Owner);
        EnsureAssignable(request.Permission);
        var email = AuthService.NormalizeEmail(request.Email);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email && u.IsActive)
            ?? throw new AppException(StatusCodes.Status404NotFound, "No account uses that email. Ask them to create one, then invite them again.");
        if (user.Id == userId) throw AppException.BadRequest("You already own this workspace.");
        if (await db.WorkspaceMembers.AnyAsync(m => m.WorkspaceId == id && m.UserId == user.Id))
            throw AppException.Conflict("That person is already a member.");

        var member = new WorkspaceMember
        {
            WorkspaceId = id, UserId = user.Id, Permission = request.Permission, InvitedAt = clock.GetUtcNow().UtcDateTime
        };
        db.WorkspaceMembers.Add(member);
        audit.Add(userId, "MemberInvited", nameof(Workspace), id, $"{user.Email} as {request.Permission}");
        await db.SaveChangesAsync();
        return ToDto(member, user);
    }

    public async Task<MemberDto> ChangePermissionAsync(int id, int memberId, int userId, WorkspacePermission permission)
    {
        await auth.RequireAsync(id, userId, WorkspacePermission.Owner);
        EnsureAssignable(permission);
        var member = await FindMemberAsync(id, memberId) ?? throw AppException.NotFound("The member");
        member.Permission = permission;
        audit.Add(userId, "MemberPermissionChanged", nameof(Workspace), id, $"{member.User.Email} to {permission}");
        await db.SaveChangesAsync();
        return ToDto(member, member.User);
    }

    /// <summary>Owners can remove anyone; a member can remove themselves to leave.</summary>
    public async Task RemoveMemberAsync(int id, int memberId, int userId)
    {
        var permission = await auth.RequireAsync(id, userId, WorkspacePermission.Viewer);
        var member = await FindMemberAsync(id, memberId);
        if (permission != WorkspacePermission.Owner && member?.UserId != userId)
            throw AppException.Forbidden("Only the owner can remove other members.");
        if (member is null) throw AppException.NotFound("The member");
        db.WorkspaceMembers.Remove(member);
        audit.Add(userId, "MemberRemoved", nameof(Workspace), id, member.User.Email);
        await db.SaveChangesAsync();
    }

    private static void EnsureAssignable(WorkspacePermission permission)
    {
        if (permission is not (WorkspacePermission.Editor or WorkspacePermission.Viewer))
            throw AppException.BadRequest("Permission must be Editor or Viewer.");
    }

    private static MemberDto ToDto(WorkspaceMember m, User u) => new(m.Id, u.Id, u.FullName, u.Email, m.Permission, m.InvitedAt);

    private async Task<Workspace> FindAsync(int id) =>
        await db.Workspaces.FindAsync(id) ?? throw AppException.NotFound("The workspace");

    private Task<WorkspaceMember?> FindMemberAsync(int id, int memberId) =>
        db.WorkspaceMembers.Include(m => m.User).SingleOrDefaultAsync(m => m.Id == memberId && m.WorkspaceId == id);
}
