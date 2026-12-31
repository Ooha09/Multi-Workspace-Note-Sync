using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;

namespace NoteSync.Api.Services;

public interface IAdminService
{
    Task<DashboardDto> GetDashboardAsync();
    Task<PagedResult<UserDto>> ListUsersAsync(UserQuery query);
    Task<UserDto> SetUserActiveAsync(int id, bool active, int adminId);
    Task<PagedResult<AdminNoteDto>> ListPublicNotesAsync(bool flaggedOnly, PageQuery page);
    Task UnpublishNoteAsync(int id, int adminId);
    Task<PagedResult<AuditLogDto>> ListAuditLogsAsync(PageQuery page);
}

public class AdminService(AppDbContext db, IAuditService audit) : IAdminService
{
    public async Task<DashboardDto> GetDashboardAsync() => new(
        await db.Users.CountAsync(),
        await db.Users.CountAsync(u => u.IsActive),
        await db.Workspaces.CountAsync(),
        await db.Notes.CountAsync(n => !n.IsDeleted),
        await db.Notes.CountAsync(n => n.IsDeleted),
        await db.Notes.CountAsync(n => n.IsPublic),
        await db.Notes.CountAsync(n => n.IsFlagged),
        await db.Database.SqlQuery<long>($"""
            SELECT CAST((SELECT COALESCE(SUM(LENGTH(`ContentMarkdown`)), 0) FROM `Notes`)
                      + (SELECT COALESCE(SUM(LENGTH(`ContentSnapshot`)), 0) FROM `NoteRevisions`) AS SIGNED) AS `Value`
            """).SingleAsync(),
        (await ListAuditLogsAsync(new PageQuery { PageSize = 10 })).Items);

    public async Task<PagedResult<UserDto>> ListUsersAsync(UserQuery q)
    {
        var users = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q.Q))
        {
            var text = q.Q.Trim();
            users = users.Where(u => u.FullName.Contains(text) || u.Email.Contains(text));
        }
        var total = await users.CountAsync();
        var items = await users.OrderBy(u => u.Id).Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToListAsync();
        return new PagedResult<UserDto>(items.Select(AuthService.ToDto).ToList(), q.Page, q.PageSize, total);
    }

    public async Task<UserDto> SetUserActiveAsync(int id, bool active, int adminId)
    {
        if (id == adminId) throw AppException.BadRequest("You cannot change the status of your own account.");
        var user = await db.Users.FindAsync(id) ?? throw AppException.NotFound("The user");
        user.IsActive = active;
        audit.Add(adminId, active ? "UserReactivated" : "UserSuspended", nameof(User), id, user.Email);
        await db.SaveChangesAsync();
        return AuthService.ToDto(user);
    }

    public async Task<PagedResult<AdminNoteDto>> ListPublicNotesAsync(bool flaggedOnly, PageQuery page)
    {
        var query = db.Notes.Where(n => n.IsPublic && (!flaggedOnly || n.IsFlagged));
        var items = await query.OrderByDescending(n => n.IsFlagged).ThenByDescending(n => n.FlaggedAt).ThenByDescending(n => n.Id)
            .Skip((page.Page - 1) * page.PageSize).Take(page.PageSize)
            .Select(n => new AdminNoteDto(n.Id, n.Title, n.Workspace.Owner.FullName, n.PublicSlug, n.IsFlagged, n.FlagReason, n.FlaggedAt, n.UpdatedAt))
            .ToListAsync();
        return new PagedResult<AdminNoteDto>(items, page.Page, page.PageSize, await query.CountAsync());
    }

    public async Task UnpublishNoteAsync(int id, int adminId)
    {
        var title = await db.Notes.Where(n => n.Id == id && n.IsPublic).Select(n => n.Title).SingleOrDefaultAsync()
            ?? throw AppException.NotFound("The public note");
        await db.Notes.Where(n => n.Id == id).ExecuteUpdateAsync(s => s
            .SetProperty(n => n.IsPublic, false).SetProperty(n => n.PublicSlug, (string?)null)
            .SetProperty(n => n.IsFlagged, false).SetProperty(n => n.FlagReason, (string?)null)
            .SetProperty(n => n.FlaggedAt, (DateTime?)null));
        audit.Add(adminId, "NoteUnpublishedByAdmin", nameof(Note), id, title);
        await db.SaveChangesAsync();
    }

    public async Task<PagedResult<AuditLogDto>> ListAuditLogsAsync(PageQuery page)
    {
        var items = await db.AuditLogs.OrderByDescending(a => a.Id)
            .Skip((page.Page - 1) * page.PageSize).Take(page.PageSize)
            .Select(a => new AuditLogDto(a.Id, a.User == null ? null : a.User.FullName, a.Action, a.EntityType, a.EntityId, a.Details, a.CreatedAt))
            .ToListAsync();
        return new PagedResult<AuditLogDto>(items, page.Page, page.PageSize, await db.AuditLogs.CountAsync());
    }
}
