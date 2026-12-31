using System.ComponentModel.DataAnnotations;
using NoteSync.Api.Entities;

namespace NoteSync.Api.DTOs;

// ---------- Shared ----------
public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);

public class PageQuery
{
    [Range(1, 1_000_000)] public int Page { get; set; } = 1;
    [Range(1, 100)] public int PageSize { get; set; } = 25;
}

// ---------- Auth ----------
public static class PasswordRules
{
    public const string Pattern = @"^(?=.*[A-Za-z])(?=.*\d).{8,72}$";
    public const string Message = "Password must be 8 to 72 characters and contain a letter and a digit.";
}

public record RegisterRequest(
    [Required, StringLength(100, MinimumLength = 1)] string FullName,
    [Required, EmailAddress, StringLength(150)] string Email,
    [Required, RegularExpression(PasswordRules.Pattern, ErrorMessage = PasswordRules.Message)] string Password);

public record LoginRequest([Required] string Email, [Required] string Password);

public record UpdateProfileRequest([Required, StringLength(100, MinimumLength = 1)] string FullName);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, RegularExpression(PasswordRules.Pattern, ErrorMessage = PasswordRules.Message)] string NewPassword);

public record UserDto(int Id, string FullName, string Email, string Role, bool IsActive, DateTime CreatedAt);
public record AuthResponse(string Token, DateTime ExpiresAt, UserDto User);

// ---------- Workspaces ----------
public record WorkspaceRequest(
    [Required, StringLength(100, MinimumLength = 1)] string Name,
    [StringLength(300)] string? Description);

public record ArchiveRequest(bool IsArchived);

public record WorkspaceDto(int Id, string Name, string Description, int OwnerId, string OwnerName, bool IsArchived,
    WorkspacePermission Permission, int NoteCount, int MemberCount, DateTime CreatedAt, DateTime UpdatedAt);

public record InviteMemberRequest(
    [Required, EmailAddress] string Email,
    [Required] WorkspacePermission Permission);

public record ChangePermissionRequest([Required] WorkspacePermission Permission);

/// <summary><c>Id</c> is the membership id; it is null for the owner, who has no membership row.</summary>
public record MemberDto(int? Id, int UserId, string FullName, string Email, WorkspacePermission Permission, DateTime Since);

// ---------- Folders ----------
public record CreateFolderRequest(
    [Range(1, int.MaxValue)] int WorkspaceId,
    int? ParentFolderId,
    [Required, StringLength(100, MinimumLength = 1)] string Name);

public record UpdateFolderRequest(int? ParentFolderId, [Required, StringLength(100, MinimumLength = 1)] string Name);

public record FolderDto(int Id, int WorkspaceId, int? ParentFolderId, string Name, int NoteCount, List<FolderDto> Children);

// ---------- Tags ----------
public record CreateTagRequest(
    [Range(1, int.MaxValue)] int WorkspaceId,
    [Required, StringLength(50, MinimumLength = 1)] string Name,
    [Required, RegularExpression("^#[0-9A-Fa-f]{6}$", ErrorMessage = "Color must look like #1A2B3C.")] string ColorHex);

public record UpdateTagRequest(
    [Required, StringLength(50, MinimumLength = 1)] string Name,
    [Required, RegularExpression("^#[0-9A-Fa-f]{6}$", ErrorMessage = "Color must look like #1A2B3C.")] string ColorHex);

public record TagDto(int Id, string Name, string ColorHex);

// ---------- Notes ----------
public class NoteQuery : PageQuery
{
    /// <summary>Leave out to search every workspace you own or were invited to, newest first.</summary>
    [Range(1, int.MaxValue)] public int? WorkspaceId { get; set; }
    /// <summary>A folder id, or 0 for notes that are not in any folder.</summary>
    public int? FolderId { get; set; }
    public int? TagId { get; set; }
    public bool? Pinned { get; set; }
    public bool Trash { get; set; }
    [StringLength(200)] public string? Q { get; set; }
    public DateTime? UpdatedFrom { get; set; }
    public DateTime? UpdatedTo { get; set; }
}

public record CreateNoteRequest(
    [Range(1, int.MaxValue)] int WorkspaceId,
    int? FolderId,
    [Required, StringLength(200, MinimumLength = 1)] string Title,
    [StringLength(1_000_000)] string? ContentMarkdown,
    bool IsPinned,
    List<int>? TagIds);

/// <summary>
/// <c>VersionNumber</c> is the version the client started editing from. A null <c>TagIds</c> or
/// <c>IsPinned</c> leaves that value alone; a null <c>FolderId</c> moves the note to the workspace root.
/// </summary>
public record UpdateNoteRequest(
    int? FolderId,
    [Required, StringLength(200, MinimumLength = 1)] string Title,
    [StringLength(1_000_000)] string? ContentMarkdown,
    bool? IsPinned,
    List<int>? TagIds,
    [Range(1, int.MaxValue)] int VersionNumber);

public record PinRequest(bool IsPinned);
public record PublishRequest(bool IsPublic);
public record PublishResponse(bool IsPublic, string? PublicSlug);

public record NoteListItemDto(int Id, int WorkspaceId, int? FolderId, string Title, string Snippet, bool IsPinned,
    bool IsPublic, int VersionNumber, DateTime UpdatedAt, DateTime? DeletedAt, IReadOnlyList<TagDto> Tags);

public record NoteRefDto(int Id, string Title);

public record NoteDetailDto(int Id, int WorkspaceId, int? FolderId, int AuthorId, string AuthorName, string Title,
    string ContentMarkdown, bool IsPinned, bool IsDeleted, bool IsPublic, string? PublicSlug, int VersionNumber,
    DateTime CreatedAt, DateTime UpdatedAt, IReadOnlyList<TagDto> Tags, IReadOnlyList<NoteRefDto> OutgoingLinks,
    IReadOnlyList<NoteRefDto> Backlinks);

public record RevisionDto(int Id, int VersionNumber, string Title, string EditedBy, DateTime CreatedAt, int ContentLength);
public record RevisionDetailDto(int Id, int VersionNumber, string Title, string ContentMarkdown, string EditedBy, DateTime CreatedAt);

public record GraphNodeDto(int Id, string Title, int? FolderId, int LinkCount);
public record GraphEdgeDto(int Source, int Target);
public record GraphDto(IReadOnlyList<GraphNodeDto> Nodes, IReadOnlyList<GraphEdgeDto> Edges);

public record PublicNoteDto(string Title, string Html, DateTime UpdatedAt);
public record FlagRequest([Required, StringLength(300, MinimumLength = 3)] string Reason);

// ---------- Admin ----------
public class UserQuery : PageQuery
{
    [StringLength(150)] public string? Q { get; set; }
}

public record UserStatusRequest(bool IsActive);
public record AdminNoteDto(int Id, string Title, string OwnerName, string? PublicSlug, bool IsFlagged, string? FlagReason,
    DateTime? FlaggedAt, DateTime UpdatedAt);
public record AuditLogDto(int Id, string? UserName, string Action, string EntityType, int? EntityId, string Details, DateTime CreatedAt);
public record DashboardDto(int TotalUsers, int ActiveUsers, int TotalWorkspaces, int TotalNotes, int TrashedNotes,
    int PublishedNotes, int FlaggedNotes, long ContentBytes, IReadOnlyList<AuditLogDto> RecentActivity);
