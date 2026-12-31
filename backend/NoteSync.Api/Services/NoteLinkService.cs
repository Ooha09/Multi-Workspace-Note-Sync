using Microsoft.EntityFrameworkCore;
using NoteSync.Api.Data;
using NoteSync.Api.Entities;

namespace NoteSync.Api.Services;

public interface INoteLinkService
{
    /// <summary>Rebuilds the links that start at one note from its current text.</summary>
    Task RefreshOutgoingAsync(int workspaceId, int noteId, string markdown);
    /// <summary>
    /// Rebuilds the links of every note that mentions one of these titles. Call it after a title starts or stops
    /// existing (create, rename, trash, restore), so links written before their target existed still connect.
    /// </summary>
    Task RelinkMentionsAsync(int workspaceId, params string[] titles);
}

/// <summary>Both methods save, and expect to run inside the workspace's exclusive transaction.</summary>
public class NoteLinkService(AppDbContext db, IMarkdownService markdown, TimeProvider clock) : INoteLinkService
{
    public async Task RefreshOutgoingAsync(int workspaceId, int noteId, string content)
    {
        var titles = markdown.ExtractLinkTitles(content);
        var stored = await db.NoteMentions.Where(m => m.NoteId == noteId).ToListAsync();
        db.NoteMentions.RemoveRange(stored.Where(m => !titles.Contains(m.Title)));
        db.NoteMentions.AddRange(titles.Except(stored.Select(m => m.Title)).Select(t => new NoteMention { NoteId = noteId, Title = t }));
        await db.SaveChangesAsync();
        await ResolveAsync(workspaceId, [noteId]);
    }

    public async Task RelinkMentionsAsync(int workspaceId, params string[] titles)
    {
        var mentioning = await db.NoteMentions
            .Where(m => titles.Contains(m.Title) && m.Note.WorkspaceId == workspaceId && !m.Note.IsDeleted)
            .Select(m => m.NoteId).Distinct().ToListAsync();
        if (mentioning.Count > 0) await ResolveAsync(workspaceId, mentioning);
    }

    /// <summary>Makes the stored links of these notes match the titles they mention.</summary>
    private async Task ResolveAsync(int workspaceId, List<int> noteIds)
    {
        var mentions = await db.NoteMentions.Where(m => noteIds.Contains(m.NoteId))
            .Select(m => new { m.NoteId, m.Title }).ToListAsync();
        var titles = mentions.Select(m => m.Title).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        // Titles need not be unique, so the oldest note with the title wins.
        var targets = titles.Count == 0 ? [] : (await db.Notes
                .Where(n => n.WorkspaceId == workspaceId && !n.IsDeleted && titles.Contains(n.Title))
                .Select(n => new { n.Id, n.Title }).ToListAsync())
            .GroupBy(n => n.Title, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Min(n => n.Id), StringComparer.OrdinalIgnoreCase);

        var wanted = mentions.Where(m => targets.ContainsKey(m.Title))
            .Select(m => (Source: m.NoteId, Target: targets[m.Title])).Where(l => l.Source != l.Target).ToHashSet();
        var existing = await db.NoteLinks.Where(l => noteIds.Contains(l.SourceNoteId)).ToListAsync();
        db.NoteLinks.RemoveRange(existing.Where(l => !wanted.Contains((l.SourceNoteId, l.TargetNoteId))));
        wanted.ExceptWith(existing.Select(l => (l.SourceNoteId, l.TargetNoteId)));
        var now = clock.GetUtcNow().UtcDateTime;
        db.NoteLinks.AddRange(wanted.Select(l => new NoteLink { SourceNoteId = l.Source, TargetNoteId = l.Target, CreatedAt = now }));
        await db.SaveChangesAsync();
    }
}
