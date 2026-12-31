using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Services;

namespace NoteSync.Api.Controllers;

[ApiController, Authorize(Roles = Roles.Admin), Route("api/admin"), Produces("application/json")]
public class AdminController(IAdminService admin) : ControllerBase
{
    [HttpGet("dashboard")]
    public Task<DashboardDto> Dashboard() => admin.GetDashboardAsync();

    [HttpGet("users")]
    public Task<PagedResult<UserDto>> Users([FromQuery] UserQuery query) => admin.ListUsersAsync(query);

    /// <summary>Suspend or reactivate an account. Suspension takes effect on the user's next request.</summary>
    [HttpPatch("users/{id:int}/status")]
    public Task<UserDto> SetStatus(int id, UserStatusRequest request) => admin.SetUserActiveAsync(id, request.IsActive, User.GetUserId());

    /// <summary>Published notes, reported ones first.</summary>
    [HttpGet("notes")]
    public Task<PagedResult<AdminNoteDto>> PublicNotes([FromQuery] PageQuery paging, [FromQuery] bool flaggedOnly = false) =>
        admin.ListPublicNotesAsync(flaggedOnly, paging);

    [HttpPatch("notes/{id:int}/unpublish")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Unpublish(int id)
    {
        await admin.UnpublishNoteAsync(id, User.GetUserId());
        return NoContent();
    }

    [HttpGet("audit-logs")]
    public Task<PagedResult<AuditLogDto>> AuditLogs([FromQuery] PageQuery paging) => admin.ListAuditLogsAsync(paging);
}
