using System.ComponentModel.DataAnnotations;

namespace NoteSync.Api.Entities;

public static class Roles
{
    public const string Admin = "Admin";
    public const string User = "User";
}

/// <summary>Workspace-scoped permission. Ordered so that a higher value includes every lower one.</summary>
public enum WorkspacePermission
{
    Viewer = 1,
    Editor = 2,
    Owner = 3
}

public class User
{
    public int Id { get; set; }
    [MaxLength(100)] public string FullName { get; set; } = "";
    [MaxLength(150)] public string Email { get; set; } = "";
    [MaxLength(255)] public string PasswordHash { get; set; } = "";
    [MaxLength(20)] public string Role { get; set; } = Roles.User;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }
}

public class Workspace
{
    public int Id { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
    [MaxLength(300)] public string Description { get; set; } = "";
    public int OwnerId { get; set; }
    public User Owner { get; set; } = null!;
    public bool IsArchived { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public List<WorkspaceMember> Members { get; set; } = [];
    public List<Folder> Folders { get; set; } = [];
    public List<Note> Notes { get; set; } = [];
    public List<Tag> Tags { get; set; } = [];
}

/// <summary>A collaborator. The owner is stored on <see cref="Workspace.OwnerId"/> and never has a row here.</summary>
public class WorkspaceMember
{
    public int Id { get; set; }
    public int WorkspaceId { get; set; }
    public Workspace Workspace { get; set; } = null!;
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public WorkspacePermission Permission { get; set; }
    public DateTime InvitedAt { get; set; }
}

public class Folder
{
    public int Id { get; set; }
    public int WorkspaceId { get; set; }
    public Workspace Workspace { get; set; } = null!;
    public int? ParentFolderId { get; set; }
    public Folder? ParentFolder { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
    public DateTime CreatedAt { get; set; }

    public List<Folder> Children { get; set; } = [];
    public List<Note> Notes { get; set; } = [];
}

public class Note
{
    public int Id { get; set; }
    public int WorkspaceId { get; set; }
    public Workspace Workspace { get; set; } = null!;
    public int? FolderId { get; set; }
    public Folder? Folder { get; set; }
    public int AuthorId { get; set; }
    public User Author { get; set; } = null!;
    [MaxLength(200)] public string Title { get; set; } = "";
    public string ContentMarkdown { get; set; } = "";
    public bool IsPinned { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAt { get; set; }
    public bool IsPublic { get; set; }
    [MaxLength(64)] public string? PublicSlug { get; set; }

    // Not in the SRS table list: section 8 asks admins to moderate "flagged" notes, so the flag must live somewhere.
    public bool IsFlagged { get; set; }
    [MaxLength(300)] public string? FlagReason { get; set; }
    public DateTime? FlaggedAt { get; set; }

    /// <summary>Optimistic concurrency token. Goes up by one whenever the title or content changes.</summary>
    public int VersionNumber { get; set; } = 1;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public List<NoteTag> NoteTags { get; set; } = [];
    public List<NoteRevision> Revisions { get; set; } = [];
    public List<NoteMention> Mentions { get; set; } = [];
    public List<NoteLink> OutgoingLinks { get; set; } = [];
    public List<NoteLink> IncomingLinks { get; set; } = [];
}

public class Tag
{
    public int Id { get; set; }
    public int WorkspaceId { get; set; }
    public Workspace Workspace { get; set; } = null!;
    [MaxLength(50)] public string Name { get; set; } = "";
    [MaxLength(7)] public string ColorHex { get; set; } = "#6c757d";
    public List<NoteTag> NoteTags { get; set; } = [];
}

public class NoteTag
{
    public int NoteId { get; set; }
    public Note Note { get; set; } = null!;
    public int TagId { get; set; }
    public Tag Tag { get; set; } = null!;
}

public class NoteLink
{
    public int Id { get; set; }
    public int SourceNoteId { get; set; }
    public Note SourceNote { get; set; } = null!;
    public int TargetNoteId { get; set; }
    public Note TargetNote { get; set; } = null!;
    public DateTime CreatedAt { get; set; }
}

/// <summary>
/// A title a note refers to, whether or not such a note exists yet. Not in the SRS table list: it lets a new or
/// renamed note find everything that mentions it through an index, without scanning the text of every note.
/// </summary>
public class NoteMention
{
    public int Id { get; set; }
    public int NoteId { get; set; }
    public Note Note { get; set; } = null!;
    [MaxLength(200)] public string Title { get; set; } = "";
}

public class NoteRevision
{
    public int Id { get; set; }
    public int NoteId { get; set; }
    public Note Note { get; set; } = null!;
    public int EditedByUserId { get; set; }
    public User EditedByUser { get; set; } = null!;
    [MaxLength(200)] public string TitleSnapshot { get; set; } = "";
    public string ContentSnapshot { get; set; } = "";
    public int VersionNumber { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class AuditLog
{
    public int Id { get; set; }
    public int? UserId { get; set; }
    public User? User { get; set; }
    [MaxLength(100)] public string Action { get; set; } = "";
    [MaxLength(50)] public string EntityType { get; set; } = "";
    public int? EntityId { get; set; }
    [MaxLength(500)] public string Details { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}
