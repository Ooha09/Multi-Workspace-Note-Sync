using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Repositories;

namespace NoteSync.Api.Services;

public record ExportFile(byte[] Content, string ContentType, string FileName);

public interface INoteService
{
    Task<PagedResult<NoteListItemDto>> SearchAsync(int userId, NoteQuery query);
    Task<NoteDetailDto> GetAsync(int id, int userId);
    Task<NoteDetailDto> CreateAsync(int userId, CreateNoteRequest request);
    Task<NoteDetailDto> UpdateAsync(int id, int userId, UpdateNoteRequest request);
    Task<NoteDetailDto> SetPinnedAsync(int id, int userId, bool? pinned);
    Task<PublishResponse> SetPublicAsync(int id, int userId, bool? isPublic);
    Task DeleteAsync(int id, int userId, bool permanent);
    Task<NoteDetailDto> RestoreFromTrashAsync(int id, int userId);
    Task<PagedResult<RevisionDto>> ListRevisionsAsync(int id, int userId, PageQuery page);
    Task<RevisionDetailDto> GetRevisionAsync(int id, int revisionId, int userId);
    Task<NoteDetailDto> RestoreRevisionAsync(int id, int revisionId, int userId);
    Task<ExportFile> ExportAsync(int id, int userId, string format);
    Task<GraphDto> GetGraphAsync(int workspaceId, int userId);
    Task<PublicNoteDto> GetPublicAsync(string slug);
    Task FlagPublicAsync(string slug, string reason);
}

public class NoteService(AppDbContext db, INoteRepository notes, IWorkspaceRepository workspaces,
    IWorkspaceAuthorizationService auth, INoteLinkService links, IMarkdownService markdown, IAuditService audit,
    IOptions<NoteOptions> options, TimeProvider clock) : INoteService
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<PagedResult<NoteListItemDto>> SearchAsync(int userId, NoteQuery query)
    {
        if (query.WorkspaceId is not { } workspaceId)
            return await notes.SearchAsync(query, await workspaces.GetAccessibleIdsAsync(userId));
        await auth.RequireAsync(workspaceId, userId, WorkspacePermission.Viewer);
        return await notes.SearchAsync(query, [workspaceId]);
    }

    public async Task<NoteDetailDto> GetAsync(int id, int userId)
    {
        await RequireAsync(id, userId, WorkspacePermission.Viewer);
        return await DetailAsync(id);
    }

    public async Task<NoteDetailDto> CreateAsync(int userId, CreateNoteRequest request)
    {
        await auth.RequireAsync(request.WorkspaceId, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(request.WorkspaceId);
        await EnsureFolderAsync(request.WorkspaceId, request.FolderId);
        var now = Now;
        var note = new Note
        {
            WorkspaceId = request.WorkspaceId,
            FolderId = request.FolderId,
            AuthorId = userId,
            Title = request.Title.Trim(),
            ContentMarkdown = request.ContentMarkdown ?? "",
            IsPinned = request.IsPinned,
            CreatedAt = now,
            UpdatedAt = now
        };
        await SetTagsAsync(note, request.TagIds);
        AddRevision(note, userId);
        db.Notes.Add(note);
        await db.SaveChangesAsync();
        await links.RefreshOutgoingAsync(note.WorkspaceId, note.Id, note.ContentMarkdown);
        await links.RelinkMentionsAsync(note.WorkspaceId, note.Title);
        await tx.CommitAsync();
        return await DetailAsync(note.Id);
    }

    public async Task<NoteDetailDto> UpdateAsync(int id, int userId, UpdateNoteRequest request)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await FindLiveAsync(id);
        if (note.VersionNumber != request.VersionNumber)
            throw new VersionConflictException(await DetailAsync(id));

        await EnsureFolderAsync(workspaceId, request.FolderId);
        note.FolderId = request.FolderId;
        note.IsPinned = request.IsPinned ?? note.IsPinned;
        await SetTagsAsync(note, request.TagIds);
        await SaveTextAsync(note, request.Title.Trim(), request.ContentMarkdown ?? "", userId);
        await tx.CommitAsync();
        return await DetailAsync(id);
    }

    public async Task<NoteDetailDto> SetPinnedAsync(int id, int userId, bool? pinned)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await FindLiveAsync(id);
        note.IsPinned = pinned ?? !note.IsPinned;
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return await DetailAsync(id);
    }

    public async Task<PublishResponse> SetPublicAsync(int id, int userId, bool? isPublic)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Owner);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await FindLiveAsync(id);
        var publish = isPublic ?? !note.IsPublic;
        if (publish != note.IsPublic)
        {
            if (publish)
            {
                note.IsPublic = true;
                note.PublicSlug = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            }
            else Unpublish(note);
            audit.Add(userId, publish ? "NotePublished" : "NoteUnpublished", nameof(Note), id, note.Title);
            await db.SaveChangesAsync();
        }
        await tx.CommitAsync();
        return new PublishResponse(note.IsPublic, note.PublicSlug);
    }

    public async Task DeleteAsync(int id, int userId, bool permanent)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await notes.FindAsync(id) ?? throw AppException.NotFound("The note");
        if (permanent)
        {
            db.Notes.Remove(note);
            audit.Add(userId, "NoteDeletedPermanently", nameof(Note), id, note.Title);
        }
        else
        {
            if (note.IsDeleted) throw AppException.BadRequest("This note is already in the trash.");
            note.IsDeleted = true;
            note.DeletedAt = Now;
            Unpublish(note); // restoring a note must not quietly make it public again
            audit.Add(userId, "NoteTrashed", nameof(Note), id, note.Title);
        }
        await db.SaveChangesAsync();
        await links.RelinkMentionsAsync(workspaceId, note.Title); // another note may share the title
        await tx.CommitAsync();
    }

    public async Task<NoteDetailDto> RestoreFromTrashAsync(int id, int userId)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await notes.FindAsync(id) ?? throw AppException.NotFound("The note");
        if (!note.IsDeleted) throw AppException.BadRequest("This note is not in the trash.");
        if (note.DeletedAt <= Now.AddDays(-options.Value.TrashRetentionDays))
            throw new AppException(StatusCodes.Status410Gone, "The recovery period for this note has expired.");
        note.IsDeleted = false;
        note.DeletedAt = null;
        audit.Add(userId, "NoteRestored", nameof(Note), id, note.Title);
        await db.SaveChangesAsync();
        await links.RefreshOutgoingAsync(workspaceId, id, note.ContentMarkdown);
        await links.RelinkMentionsAsync(workspaceId, note.Title);
        await tx.CommitAsync();
        return await DetailAsync(id);
    }

    public async Task<PagedResult<RevisionDto>> ListRevisionsAsync(int id, int userId, PageQuery page)
    {
        await RequireAsync(id, userId, WorkspacePermission.Viewer);
        var query = db.NoteRevisions.Where(r => r.NoteId == id);
        var items = await query.OrderByDescending(r => r.VersionNumber)
            .Skip((page.Page - 1) * page.PageSize).Take(page.PageSize)
            .Select(r => new RevisionDto(r.Id, r.VersionNumber, r.TitleSnapshot, r.EditedByUser.FullName, r.CreatedAt, r.ContentSnapshot.Length))
            .ToListAsync();
        return new PagedResult<RevisionDto>(items, page.Page, page.PageSize, await query.CountAsync());
    }

    public async Task<RevisionDetailDto> GetRevisionAsync(int id, int revisionId, int userId)
    {
        await RequireAsync(id, userId, WorkspacePermission.Viewer);
        return await db.NoteRevisions.Where(r => r.Id == revisionId && r.NoteId == id)
            .Select(r => new RevisionDetailDto(r.Id, r.VersionNumber, r.TitleSnapshot, r.ContentSnapshot, r.EditedByUser.FullName, r.CreatedAt))
            .SingleOrDefaultAsync() ?? throw AppException.NotFound("The revision");
    }

    /// <summary>The old text becomes a new version, so nothing in the history is lost.</summary>
    public async Task<NoteDetailDto> RestoreRevisionAsync(int id, int revisionId, int userId)
    {
        var workspaceId = await RequireAsync(id, userId, WorkspacePermission.Editor);
        await using var tx = await workspaces.BeginExclusiveAsync(workspaceId);
        var note = await FindLiveAsync(id);
        var revision = await db.NoteRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.Id == revisionId && r.NoteId == id)
            ?? throw AppException.NotFound("The revision");
        await SaveTextAsync(note, revision.TitleSnapshot, revision.ContentSnapshot, userId);
        await tx.CommitAsync();
        return await DetailAsync(id);
    }

    public async Task<ExportFile> ExportAsync(int id, int userId, string format)
    {
        await RequireAsync(id, userId, WorkspacePermission.Viewer);
        var note = await DetailAsync(id);
        var name = string.Concat(note.Title.Select(c => char.IsLetterOrDigit(c) || c is ' ' or '-' or '_' or '.' ? c : '-')).Trim(' ', '.');
        if (name.Length == 0) name = $"note-{id}";
        return format.ToLowerInvariant() switch
        {
            "md" => new ExportFile(Encoding.UTF8.GetBytes(note.ContentMarkdown), "text/markdown; charset=utf-8", $"{name}.md"),
            "html" => new ExportFile(Encoding.UTF8.GetBytes(markdown.ToHtmlDocument(note.Title, note.ContentMarkdown)),
                "text/html; charset=utf-8", $"{name}.html"),
            _ => throw AppException.BadRequest("Format must be md or html.")
        };
    }

    public async Task<GraphDto> GetGraphAsync(int workspaceId, int userId)
    {
        await auth.RequireAsync(workspaceId, userId, WorkspacePermission.Viewer);
        return await notes.GetGraphAsync(workspaceId);
    }

    public async Task<PublicNoteDto> GetPublicAsync(string slug)
    {
        var note = await PublicNotes(slug).AsNoTracking().SingleOrDefaultAsync() ?? throw AppException.NotFound("The note");
        return new PublicNoteDto(note.Title, markdown.ToSafeHtml(note.ContentMarkdown), note.UpdatedAt);
    }

    public async Task FlagPublicAsync(string slug, string reason)
    {
        var note = await PublicNotes(slug).Select(n => new { n.Id }).SingleOrDefaultAsync()
            ?? throw AppException.NotFound("The note");
        var (now, text) = (Now, reason.Trim());
        // Updated directly: reports come from outside and must never collide with someone saving the note.
        var updated = await db.Notes.Where(n => n.Id == note.Id && n.IsPublic && n.PublicSlug == slug).ExecuteUpdateAsync(s => s
            .SetProperty(n => n.IsFlagged, true).SetProperty(n => n.FlagReason, text).SetProperty(n => n.FlaggedAt, now));
        if (updated == 0) throw AppException.NotFound("The note");
        audit.Add(null, "PublicNoteFlagged", nameof(Note), note.Id, text);
        await db.SaveChangesAsync();
    }

    private IQueryable<Note> PublicNotes(string slug) =>
        db.Notes.Where(n => n.PublicSlug == slug && n.IsPublic && !n.IsDeleted);

    private static void Unpublish(Note note)
    {
        note.IsPublic = false;
        note.PublicSlug = null;
        note.IsFlagged = false;
        note.FlagReason = null;
        note.FlaggedAt = null;
    }

    /// <summary>Saves new text as the next version, or only the other pending changes when the text is the same.</summary>
    private async Task SaveTextAsync(Note note, string title, string content, int userId)
    {
        var oldTitle = note.Title;
        var (titleChanged, contentChanged) = (oldTitle != title, note.ContentMarkdown != content);
        if (titleChanged || contentChanged)
        {
            note.Title = title;
            note.ContentMarkdown = content;
            note.VersionNumber++;
            note.UpdatedAt = Now;
            AddRevision(note, userId);
        }
        await db.SaveChangesAsync();

        if (contentChanged) await links.RefreshOutgoingAsync(note.WorkspaceId, note.Id, content);
        if (titleChanged) await links.RelinkMentionsAsync(note.WorkspaceId, oldTitle, title);
        if (titleChanged || contentChanged)
        {
            var oldestDropped = note.VersionNumber - options.Value.MaxRevisionsPerNote;
            await db.NoteRevisions.Where(r => r.NoteId == note.Id && r.VersionNumber <= oldestDropped).ExecuteDeleteAsync();
        }
    }

    private static void AddRevision(Note note, int userId) => note.Revisions.Add(new NoteRevision
    {
        EditedByUserId = userId,
        TitleSnapshot = note.Title,
        ContentSnapshot = note.ContentMarkdown,
        VersionNumber = note.VersionNumber,
        CreatedAt = note.UpdatedAt
    });

    private async Task SetTagsAsync(Note note, List<int>? tagIds)
    {
        if (tagIds is null) return;
        var wanted = tagIds.Distinct().ToList();
        if (wanted.Count > 0 && await db.Tags.CountAsync(t => t.WorkspaceId == note.WorkspaceId && wanted.Contains(t.Id)) != wanted.Count)
            throw AppException.BadRequest("One of the tags is not in this workspace.");
        note.NoteTags.RemoveAll(t => !wanted.Contains(t.TagId));
        foreach (var id in wanted.Except(note.NoteTags.Select(t => t.TagId)).ToList())
            note.NoteTags.Add(new NoteTag { TagId = id });
    }

    private async Task EnsureFolderAsync(int workspaceId, int? folderId)
    {
        if (folderId is not null && !await db.Folders.AnyAsync(f => f.Id == folderId && f.WorkspaceId == workspaceId))
            throw AppException.BadRequest("The folder is not in this workspace.");
    }

    private async Task<int> RequireAsync(int noteId, int userId, WorkspacePermission minimum)
    {
        var workspaceId = await notes.GetWorkspaceIdAsync(noteId) ?? throw AppException.NotFound("The note");
        await auth.RequireAsync(workspaceId, userId, minimum);
        return workspaceId;
    }

    private async Task<Note> FindLiveAsync(int id)
    {
        var note = await notes.FindAsync(id) ?? throw AppException.NotFound("The note");
        return note.IsDeleted ? throw AppException.BadRequest("This note is in the trash. Restore it first.") : note;
    }

    private async Task<NoteDetailDto> DetailAsync(int id) =>
        await notes.GetDetailAsync(id) ?? throw AppException.NotFound("The note");
}
