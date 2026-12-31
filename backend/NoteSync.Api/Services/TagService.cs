using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;

namespace NoteSync.Api.Services;

public interface ITagService
{
    Task<List<TagDto>> ListAsync(int workspaceId, int userId);
    Task<TagDto> CreateAsync(int userId, CreateTagRequest request);
    Task<TagDto> UpdateAsync(int id, int userId, UpdateTagRequest request);
    Task DeleteAsync(int id, int userId);
}

public class TagService(AppDbContext db, IWorkspaceAuthorizationService auth) : ITagService
{
    public async Task<List<TagDto>> ListAsync(int workspaceId, int userId)
    {
        await auth.RequireAsync(workspaceId, userId, WorkspacePermission.Viewer);
        return await db.Tags.Where(t => t.WorkspaceId == workspaceId).OrderBy(t => t.Name)
            .Select(t => new TagDto(t.Id, t.Name, t.ColorHex)).ToListAsync();
    }

    public async Task<TagDto> CreateAsync(int userId, CreateTagRequest request)
    {
        await auth.RequireAsync(request.WorkspaceId, userId, WorkspacePermission.Editor);
        var tag = new Tag { WorkspaceId = request.WorkspaceId, Name = request.Name.Trim(), ColorHex = request.ColorHex };
        await EnsureNameFreeAsync(tag);
        db.Tags.Add(tag);
        await db.SaveChangesAsync();
        return new TagDto(tag.Id, tag.Name, tag.ColorHex);
    }

    public async Task<TagDto> UpdateAsync(int id, int userId, UpdateTagRequest request)
    {
        var tag = await FindForEditAsync(id, userId);
        tag.Name = request.Name.Trim();
        tag.ColorHex = request.ColorHex;
        await EnsureNameFreeAsync(tag);
        await db.SaveChangesAsync();
        return new TagDto(tag.Id, tag.Name, tag.ColorHex);
    }

    public async Task DeleteAsync(int id, int userId)
    {
        db.Tags.Remove(await FindForEditAsync(id, userId));
        await db.SaveChangesAsync();
    }

    private async Task<Tag> FindForEditAsync(int id, int userId)
    {
        var tag = await db.Tags.FindAsync(id) ?? throw AppException.NotFound("The tag");
        await auth.RequireAsync(tag.WorkspaceId, userId, WorkspacePermission.Editor);
        return tag;
    }

    private async Task EnsureNameFreeAsync(Tag tag)
    {
        if (await db.Tags.AnyAsync(t => t.WorkspaceId == tag.WorkspaceId && t.Name == tag.Name && t.Id != tag.Id))
            throw AppException.Conflict("A tag with this name already exists.");
    }
}
