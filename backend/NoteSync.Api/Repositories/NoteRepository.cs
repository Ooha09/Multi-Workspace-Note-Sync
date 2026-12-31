using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;

namespace NoteSync.Api.Repositories;

public interface INoteRepository
{
    Task<int?> GetWorkspaceIdAsync(int noteId);
    Task<Note?> FindAsync(int noteId);
    /// <summary>Searches only the given workspaces. The caller has checked that the user may read them.</summary>
    Task<PagedResult<NoteListItemDto>> SearchAsync(NoteQuery query, IReadOnlyCollection<int> workspaceIds);
    Task<NoteDetailDto?> GetDetailAsync(int noteId);
    Task<GraphDto> GetGraphAsync(int workspaceId);
}

public class NoteRepository(AppDbContext db) : INoteRepository
{
    public Task<int?> GetWorkspaceIdAsync(int noteId) =>
        db.Notes.Where(n => n.Id == noteId).Select(n => (int?)n.WorkspaceId).SingleOrDefaultAsync();

    public Task<Note?> FindAsync(int noteId) =>
        db.Notes.Include(n => n.NoteTags).SingleOrDefaultAsync(n => n.Id == noteId);

    public async Task<PagedResult<NoteListItemDto>> SearchAsync(NoteQuery q, IReadOnlyCollection<int> workspaceIds)
    {
        // Pins belong to one workspace, so a list across several is simply newest first. A search puts matching titles on top.
        var pinnedFirst = q.WorkspaceId is not null;
        var titleFirst = string.IsNullOrWhiteSpace(q.Q) ? null : q.Q.Trim();
        var notes = db.Notes.AsNoTracking().Where(n => workspaceIds.Contains(n.WorkspaceId) && n.IsDeleted == q.Trash);
        if (q.FolderId is { } folderId)
            notes = folderId == 0 ? notes.Where(n => n.FolderId == null) : notes.Where(n => n.FolderId == folderId);
        if (q.TagId is { } tagId) notes = notes.Where(n => n.NoteTags.Any(t => t.TagId == tagId));
        if (q.Pinned is { } pinned) notes = notes.Where(n => n.IsPinned == pinned);
        if (q.UpdatedFrom is { } from) notes = notes.Where(n => n.UpdatedAt >= from.ToUniversalTime());
        if (q.UpdatedTo is { } to) notes = notes.Where(n => n.UpdatedAt < to.ToUniversalTime());
        notes = ApplyKeywords(notes, q.Q, out var scansText);

        int total;
        if (scansText)
        {
            // Reading the text of every note is the slow part, so do it once and page over the ids.
            var ids = await Ordered(notes, pinnedFirst, titleFirst).Select(n => n.Id).ToListAsync();
            total = ids.Count;
            var pageIds = ids.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToList();
            notes = Ordered(db.Notes.AsNoTracking().Where(n => pageIds.Contains(n.Id)), pinnedFirst, titleFirst);
        }
        else
        {
            total = await notes.CountAsync();
            notes = Ordered(notes, pinnedFirst, titleFirst).Skip((q.Page - 1) * q.PageSize).Take(q.PageSize);
        }

        var items = await notes
            .Select(n => new NoteListItemDto(n.Id, n.WorkspaceId, n.FolderId, n.Title,
                n.ContentMarkdown.Substring(0, 160), n.IsPinned, n.IsPublic, n.VersionNumber, n.UpdatedAt, n.DeletedAt,
                n.NoteTags.OrderBy(t => t.Tag.Name).Select(t => new TagDto(t.TagId, t.Tag.Name, t.Tag.ColorHex)).ToList()))
            .ToListAsync();
        return new PagedResult<NoteListItemDto>(items, q.Page, q.PageSize, total);
    }

    private static IOrderedQueryable<Note> Ordered(IQueryable<Note> notes, bool pinnedFirst, string? titleFirst) =>
        (titleFirst is not null ? notes.OrderByDescending(n => n.Title.Contains(titleFirst)).ThenByDescending(n => n.UpdatedAt)
            : pinnedFirst ? notes.OrderByDescending(n => n.IsPinned).ThenByDescending(n => n.UpdatedAt) : notes.OrderByDescending(n => n.UpdatedAt))
        .ThenByDescending(n => n.Id);

    // InnoDB's default full-text stopwords. A required stopword would match nothing, so those go through LIKE.
    private static readonly HashSet<string> Stopwords = new(StringComparer.OrdinalIgnoreCase)
    {
        "about", "are", "com", "for", "from", "how", "that", "the", "this", "was", "what", "when", "where", "who",
        "will", "with", "und", "www"
    };

    /// <summary>
    /// Every word must match. Ordinary words use the full-text index with prefix matching. Words it cannot
    /// handle (too short, stopwords, or with symbols, such as "C#") fall back to LIKE.
    /// </summary>
    private static IQueryable<Note> ApplyKeywords(IQueryable<Note> notes, string? text, out bool scansText)
    {
        var words = (text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase).Take(10).ToList();
        var indexed = words.Where(w => w.Length >= 3 && w.All(char.IsAsciiLetterOrDigit) && !Stopwords.Contains(w)).ToList();
        if (indexed.Count > 0)
        {
            var match = string.Join(' ', indexed.Select(w => $"+{w}*"));
            notes = notes.Where(n => EF.Functions.IsMatch(new[] { n.Title, n.ContentMarkdown }, match, MySqlMatchSearchMode.Boolean));
        }
        var others = words.Except(indexed).ToList();
        scansText = others.Count > 0 && indexed.Count == 0;
        foreach (var word in others)
            notes = notes.Where(n => n.Title.Contains(word) || n.ContentMarkdown.Contains(word));
        return notes;
    }

    public async Task<NoteDetailDto?> GetDetailAsync(int noteId)
    {
        var note = await db.Notes.AsNoTracking().Include(n => n.Author).Include(n => n.NoteTags).ThenInclude(t => t.Tag)
            .SingleOrDefaultAsync(n => n.Id == noteId);
        if (note is null) return null;

        var outgoing = await db.NoteLinks.Where(l => l.SourceNoteId == noteId && !l.TargetNote.IsDeleted)
            .OrderBy(l => l.TargetNote.Title).Select(l => new NoteRefDto(l.TargetNoteId, l.TargetNote.Title)).ToListAsync();
        var backlinks = await db.NoteLinks.Where(l => l.TargetNoteId == noteId && !l.SourceNote.IsDeleted)
            .OrderBy(l => l.SourceNote.Title).Select(l => new NoteRefDto(l.SourceNoteId, l.SourceNote.Title)).ToListAsync();

        return new NoteDetailDto(note.Id, note.WorkspaceId, note.FolderId, note.AuthorId, note.Author.FullName, note.Title,
            note.ContentMarkdown, note.IsPinned, note.IsDeleted, note.IsPublic, note.PublicSlug, note.VersionNumber,
            note.CreatedAt, note.UpdatedAt,
            note.NoteTags.OrderBy(t => t.Tag.Name).Select(t => new TagDto(t.TagId, t.Tag.Name, t.Tag.ColorHex)).ToList(),
            outgoing, backlinks);
    }

    public async Task<GraphDto> GetGraphAsync(int workspaceId)
    {
        var notes = await db.Notes.Where(n => n.WorkspaceId == workspaceId && !n.IsDeleted)
            .OrderBy(n => n.Id).Select(n => new { n.Id, n.Title, n.FolderId }).ToListAsync();
        var edges = await db.NoteLinks
            .Where(l => l.SourceNote.WorkspaceId == workspaceId && !l.SourceNote.IsDeleted && !l.TargetNote.IsDeleted)
            .Select(l => new GraphEdgeDto(l.SourceNoteId, l.TargetNoteId)).ToListAsync();
        var degree = edges.SelectMany(e => new[] { e.Source, e.Target }).CountBy();
        return new GraphDto(
            notes.Select(n => new GraphNodeDto(n.Id, n.Title, n.FolderId, degree.GetValueOrDefault(n.Id))).ToList(), edges);
    }
}

internal static class CountingExtensions
{
    public static Dictionary<int, int> CountBy(this IEnumerable<int> source) =>
        source.GroupBy(x => x).ToDictionary(g => g.Key, g => g.Count());
}
