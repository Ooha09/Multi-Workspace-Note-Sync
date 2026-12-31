using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NoteSync.Api.Data;
using NoteSync.Api.Infrastructure;

namespace NoteSync.Api.Services;

/// <summary>Permanently deletes notes that have been in the trash for longer than the retention period.</summary>
public class TrashCleanupService(IServiceScopeFactory scopes, IOptions<NoteOptions> options, TimeProvider clock,
    ILogger<TrashCleanupService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do
        {
            try
            {
                await PurgeAsync(stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Trash cleanup failed. It will run again in an hour.");
            }
        } while (await timer.WaitForNextTickAsync(stop));
    }

    public async Task<int> PurgeAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var cutoff = clock.GetUtcNow().UtcDateTime.AddDays(-options.Value.TrashRetentionDays);
        var deleted = await db.Notes.Where(n => n.IsDeleted && n.DeletedAt <= cutoff).ExecuteDeleteAsync(ct);
        if (deleted > 0) logger.LogInformation("Permanently deleted {Count} expired notes from the trash", deleted);
        return deleted;
    }
}
