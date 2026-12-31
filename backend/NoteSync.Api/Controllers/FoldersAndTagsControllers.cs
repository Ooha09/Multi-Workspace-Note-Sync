using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NoteSync.Api.DTOs;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Services;

namespace NoteSync.Api.Controllers;

[ApiController, Authorize, Route("api/folders"), Produces("application/json")]
public class FoldersController(IFolderService folders) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType<FolderDto>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create(CreateFolderRequest request) =>
        StatusCode(StatusCodes.Status201Created, await folders.CreateAsync(User.GetUserId(), request));

    /// <summary>Rename or move a folder. A null parent moves it to the top level.</summary>
    [HttpPut("{id:int}")]
    public Task<FolderDto> Update(int id, UpdateFolderRequest request) => folders.UpdateAsync(id, User.GetUserId(), request);

    /// <summary>Delete a folder. Its notes move to the workspace root and its subfolders move up one level.</summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(int id)
    {
        await folders.DeleteAsync(id, User.GetUserId());
        return NoContent();
    }
}

[ApiController, Authorize, Route("api/tags"), Produces("application/json")]
public class TagsController(ITagService tags) : ControllerBase
{
    [HttpGet]
    public Task<List<TagDto>> List([FromQuery, Range(1, int.MaxValue)] int workspaceId) => tags.ListAsync(workspaceId, User.GetUserId());

    [HttpPost]
    [ProducesResponseType<TagDto>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create(CreateTagRequest request) =>
        StatusCode(StatusCodes.Status201Created, await tags.CreateAsync(User.GetUserId(), request));

    [HttpPut("{id:int}")]
    public Task<TagDto> Update(int id, UpdateTagRequest request) => tags.UpdateAsync(id, User.GetUserId(), request);

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(int id)
    {
        await tags.DeleteAsync(id, User.GetUserId());
        return NoContent();
    }
}
