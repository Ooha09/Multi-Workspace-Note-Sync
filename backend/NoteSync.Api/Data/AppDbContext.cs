using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using NoteSync.Api.Entities;

namespace NoteSync.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Workspace> Workspaces => Set<Workspace>();
    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();
    public DbSet<Folder> Folders => Set<Folder>();
    public DbSet<Note> Notes => Set<Note>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<NoteTag> NoteTags => Set<NoteTag>();
    public DbSet<NoteLink> NoteLinks => Set<NoteLink>();
    public DbSet<NoteMention> NoteMentions => Set<NoteMention>();
    public DbSet<NoteRevision> NoteRevisions => Set<NoteRevision>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    // MySQL DATETIME has no time zone, so mark values as UTC on the way out. Otherwise JSON
    // drops the "Z" and browsers read the timestamps as local time.
    private sealed class UtcConverter() : ValueConverter<DateTime, DateTime>(
        v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    protected override void ConfigureConventions(ModelConfigurationBuilder builder) =>
        builder.Properties<DateTime>().HaveConversion<UtcConverter>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>().HasIndex(x => x.Email).IsUnique();

        b.Entity<Workspace>().HasOne(x => x.Owner).WithMany().HasForeignKey(x => x.OwnerId)
            .OnDelete(DeleteBehavior.Restrict);

        b.Entity<WorkspaceMember>(e =>
        {
            e.HasIndex(x => new { x.WorkspaceId, x.UserId }).IsUnique();
            e.Property(x => x.Permission).HasConversion<string>().HasMaxLength(20);
        });

        b.Entity<Folder>().HasOne(x => x.ParentFolder).WithMany(x => x.Children)
            .HasForeignKey(x => x.ParentFolderId).OnDelete(DeleteBehavior.Restrict);

        b.Entity<Note>(e =>
        {
            e.Property(x => x.ContentMarkdown).HasColumnType("longtext");
            e.Property(x => x.VersionNumber).IsConcurrencyToken();
            e.HasIndex(x => x.PublicSlug).IsUnique();
            e.HasIndex(x => new { x.Title, x.ContentMarkdown }).IsFullText();
            e.HasIndex(x => new { x.WorkspaceId, x.IsDeleted, x.IsPinned, x.UpdatedAt });
            e.HasIndex(x => new { x.WorkspaceId, x.Title });
            e.HasIndex(x => new { x.IsDeleted, x.DeletedAt });
            e.HasIndex(x => x.IsFlagged);
            e.HasOne(x => x.Folder).WithMany(x => x.Notes).HasForeignKey(x => x.FolderId)
                .OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Author).WithMany().HasForeignKey(x => x.AuthorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Tag>().HasIndex(x => new { x.WorkspaceId, x.Name }).IsUnique();
        b.Entity<NoteTag>().HasKey(x => new { x.NoteId, x.TagId });

        b.Entity<NoteLink>(e =>
        {
            e.HasIndex(x => new { x.SourceNoteId, x.TargetNoteId }).IsUnique();
            e.HasOne(x => x.SourceNote).WithMany(x => x.OutgoingLinks).HasForeignKey(x => x.SourceNoteId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.TargetNote).WithMany(x => x.IncomingLinks).HasForeignKey(x => x.TargetNoteId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<NoteMention>().HasIndex(x => x.Title);

        b.Entity<NoteRevision>(e =>
        {
            e.Property(x => x.ContentSnapshot).HasColumnType("longtext");
            e.HasIndex(x => new { x.NoteId, x.VersionNumber }).IsUnique();
            e.HasOne(x => x.EditedByUser).WithMany().HasForeignKey(x => x.EditedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<AuditLog>(e =>
        {
            e.HasIndex(x => x.CreatedAt);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });
    }
}
