using NoteSync.Api.Data;
using NoteSync.Api.Entities;

namespace NoteSync.Api.Services;

public interface IAuditService
{
    /// <summary>Queues an entry. It is written by the caller's next SaveChanges, so it commits with the change it describes.</summary>
    void Add(int? userId, string action, string entityType, int? entityId, string details = "");
}

public class AuditService(AppDbContext db, TimeProvider clock) : IAuditService
{
    public void Add(int? userId, string action, string entityType, int? entityId, string details = "") =>
        db.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Details = details.Length > 500 ? details[..500] : details,
            CreatedAt = clock.GetUtcNow().UtcDateTime
        });
}
