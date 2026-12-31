using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NoteSync.Api.DTOs;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Services;

namespace NoteSync.Api.Controllers;

[ApiController, Authorize, Route("api/workspaces"), Produces("application/json")]
public class WorkspacesController(IWorkspaceService workspaces, IFolderService folders, INoteService notes) : ControllerBase
{
    private int UserId => User.GetUserId();

    /// <summary>Workspaces the user owns or has been invited to.</summary>
    [HttpGet]
    public Task<List<WorkspaceDto>> List() => workspaces.ListAsync(UserId);

    [HttpGet("{id:int}")]
    public Task<WorkspaceDto> Get(int id) => workspaces.GetAsync(id, UserId);

    [HttpPost]
    [ProducesResponseType<WorkspaceDto>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create(WorkspaceRequest request)
    {
        var created = await workspaces.CreateAsync(UserId, request);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    /// <summary>Rename a workspace or change its description. Owner only.</summary>
    [HttpPut("{id:int}")]
    public Task<WorkspaceDto> Update(int id, WorkspaceRequest request) => workspaces.UpdateAsync(id, UserId, request);

    /// <summary>Archive (read-only) or unarchive a workspace. Owner only.</summary>
    [HttpPatch("{id:int}/archive")]
    public Task<WorkspaceDto> Archive(int id, ArchiveRequest request) => workspaces.SetArchivedAsync(id, UserId, request.IsArchived);

    /// <summary>Permanently delete a workspace with everything in it. Owner only.</summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(int id)
    {
        await workspaces.DeleteAsync(id, UserId);
        return NoContent();
    }

    [HttpGet("{id:int}/members")]
    public Task<List<MemberDto>> Members(int id) => workspaces.ListMembersAsync(id, UserId);

    /// <summary>Invite a registered user by email as Editor or Viewer. Owner only.</summary>
    [HttpPost("{id:int}/members")]
    [ProducesResponseType<MemberDto>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Invite(int id, InviteMemberRequest request) =>
        CreatedAtAction(nameof(Members), new { id }, await workspaces.InviteAsync(id, UserId, request));

    [HttpPut("{id:int}/members/{memberId:int}")]
    public Task<MemberDto> ChangePermission(int id, int memberId, ChangePermissionRequest request) =>
        workspaces.ChangePermissionAsync(id, memberId, UserId, request.Permission);

    /// <summary>Remove a collaborator. Members may also remove themselves.</summary>
    [HttpDelete("{id:int}/members/{memberId:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveMember(int id, int memberId)
    {
        await workspaces.RemoveMemberAsync(id, memberId, UserId);
        return NoContent();
    }

    /// <summary>The nested folder tree.</summary>
    [HttpGet("{id:int}/folders")]
    public Task<List<FolderDto>> Folders(int id) => folders.GetTreeAsync(id, UserId);

    /// <summary>The knowledge graph: notes as nodes, wiki-links as edges.</summary>
    [HttpGet("{id:int}/graph")]
    public Task<GraphDto> Graph(int id) => notes.GetGraphAsync(id, UserId);
}
