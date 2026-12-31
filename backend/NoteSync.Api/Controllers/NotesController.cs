using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;
using NoteSync.Api.DTOs;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Services;

namespace NoteSync.Api.Controllers;

[ApiController, Authorize, Route("api/notes"), Produces("application/json")]
public class NotesController(INoteService notes) : ControllerBase
{
    private int UserId => User.GetUserId();

    /// <summary>
    /// List or search notes, in one workspace or (without <c>workspaceId</c>) in all of yours.
    /// Every filter is optional and they combine.
    /// </summary>
    [HttpGet]
    public Task<PagedResult<NoteListItemDto>> Search([FromQuery] NoteQuery query) => notes.SearchAsync(UserId, query);

    /// <summary>A note with its tags, outgoing links and backlinks.</summary>
    [HttpGet("{id:int}")]
    public Task<NoteDetailDto> Get(int id) => notes.GetAsync(id, UserId);

    [HttpPost]
    [ProducesResponseType<NoteDetailDto>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create(CreateNoteRequest request)
    {
        var created = await notes.CreateAsync(UserId, request);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    /// <summary>
    /// Save a note. Send the version you started from; if the server has a newer one the answer is
    /// 409 Conflict, with the server's copy in <c>currentNote</c>.
    /// </summary>
    [HttpPut("{id:int}")]
    [ProducesResponseType<NoteDetailDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public Task<NoteDetailDto> Update(int id, UpdateNoteRequest request) => notes.UpdateAsync(id, UserId, request);

    /// <summary>Pin or unpin. With no body, flips the current state.</summary>
    [HttpPatch("{id:int}/pin")]
    public Task<NoteDetailDto> Pin(int id, [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] PinRequest? request) =>
        notes.SetPinnedAsync(id, UserId, request?.IsPinned);

    /// <summary>Publish or unpublish a read-only page. With no body, flips the current state. Owner only.</summary>
    [HttpPatch("{id:int}/publish")]
    public Task<PublishResponse> Publish(int id, [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] PublishRequest? request) =>
        notes.SetPublicAsync(id, UserId, request?.IsPublic);

    /// <summary>Move a note to the trash, or delete it for good with <c>permanent=true</c>.</summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(int id, [FromQuery] bool permanent = false)
    {
        await notes.DeleteAsync(id, UserId, permanent);
        return NoContent();
    }

    [HttpPost("{id:int}/restore")]
    public Task<NoteDetailDto> Restore(int id) => notes.RestoreFromTrashAsync(id, UserId);

    [HttpGet("{id:int}/revisions")]
    public Task<PagedResult<RevisionDto>> Revisions(int id, [FromQuery] PageQuery paging) => notes.ListRevisionsAsync(id, UserId, paging);

    [HttpGet("{id:int}/revisions/{revId:int}")]
    public Task<RevisionDetailDto> Revision(int id, int revId) => notes.GetRevisionAsync(id, revId, UserId);

    /// <summary>Make an earlier revision the current text. It is saved as a new version.</summary>
    [HttpPost("{id:int}/revisions/{revId:int}/restore")]
    public Task<NoteDetailDto> RestoreRevision(int id, int revId) => notes.RestoreRevisionAsync(id, revId, UserId);

    /// <summary>Download a note as <c>md</c> or <c>html</c>.</summary>
    [HttpGet("{id:int}/export")]
    [Produces("text/markdown", "text/html")]
    public async Task<IActionResult> Export(int id, [FromQuery] string format = "md")
    {
        var file = await notes.ExportAsync(id, UserId, format);
        return File(file.Content, file.ContentType, file.FileName);
    }
}

[ApiController, AllowAnonymous, Route("api/public/notes"), Produces("application/json")]
public class PublicNotesController(INoteService notes) : ControllerBase
{
    /// <summary>A published note, as sanitized HTML.</summary>
    [HttpGet("{slug}")]
    public Task<PublicNoteDto> Get(string slug) => notes.GetPublicAsync(slug);

    /// <summary>Report a published note to the admins.</summary>
    [HttpPost("{slug}/flag"), EnableRateLimiting("flag")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Flag(string slug, FlagRequest request)
    {
        await notes.FlagPublicAsync(slug, request.Reason);
        return NoContent();
    }
}
