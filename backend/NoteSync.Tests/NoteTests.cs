using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NoteSync.Api.DTOs;
using NoteSync.Api.Services;

namespace NoteSync.Tests;

public class NoteTests(ApiFixture app) : IClassFixture<ApiFixture>
{
    private async Task<(Api Api, int Ws)> StartAsync()
    {
        var api = await app.SignUpAsync();
        return (api, (await api.NewWorkspaceAsync()).Id);
    }

    [Fact]
    public async Task Stale_save_gets_409_with_the_server_copy_and_changes_nothing()
    {
        var (api, ws) = await StartAsync();
        var opened = await api.NewNoteAsync(ws, "Plan", "v1");
        await api.SaveAsync(opened, content: "from laptop");

        var response = await api.SendAsync(HttpMethod.Put, $"notes/{opened.Id}", Api.Edit(opened, content: "from phone"));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType!.MediaType);
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("currentNote").Deserialize<NoteDetailDto>(Api.Json)!;
        Assert.Equal(("from laptop", 2), (body.ContentMarkdown, body.VersionNumber));
        Assert.Equal("from laptop", (await api.GetAsync<NoteDetailDto>($"notes/{opened.Id}")).ContentMarkdown);

        var overwritten = await api.SaveAsync(body, content: "from phone");
        Assert.Equal(("from phone", 3), (overwritten.ContentMarkdown, overwritten.VersionNumber));
    }

    [Fact]
    public async Task When_many_save_at_once_exactly_one_wins()
    {
        var (api, ws) = await StartAsync();
        var note = await api.NewNoteAsync(ws, "Race", "start");
        var results = await Task.WhenAll(Enumerable.Range(0, 12).Select(i =>
            api.StatusAsync(HttpMethod.Put, $"notes/{note.Id}", Api.Edit(note, content: $"writer {i}"))));
        Assert.Equal(1, results.Count(r => r == HttpStatusCode.OK));
        Assert.Equal(11, results.Count(r => r == HttpStatusCode.Conflict));
        Assert.Equal(2, (await api.GetAsync<NoteDetailDto>($"notes/{note.Id}")).VersionNumber);
    }

    [Fact]
    public async Task Revisions_are_made_only_for_text_changes_can_be_restored_and_are_capped()
    {
        var (api, ws) = await StartAsync();
        var note = await api.NewNoteAsync(ws, "Note", "one");
        note = await api.SaveAsync(note); // nothing changed
        Assert.True((await api.PatchAsync<NoteDetailDto>($"notes/{note.Id}/pin")).IsPinned);
        Assert.Equal(1, note.VersionNumber);

        note = await api.SaveAsync(note, "Renamed", "two");
        var history = await api.GetAsync<PagedResult<RevisionDto>>($"notes/{note.Id}/revisions");
        Assert.Equal([2, 1], history.Items.Select(r => r.VersionNumber));
        var older = await api.GetAsync<PagedResult<RevisionDto>>($"notes/{note.Id}/revisions?page=2&pageSize=1");
        Assert.Equal(1, Assert.Single(older.Items).VersionNumber);
        Assert.Equal("one", (await api.GetAsync<RevisionDetailDto>($"notes/{note.Id}/revisions/{history.Items[1].Id}")).ContentMarkdown);

        note = await api.PostAsync<NoteDetailDto>($"notes/{note.Id}/revisions/{history.Items[1].Id}/restore");
        Assert.Equal(("Note", "one", 3), (note.Title, note.ContentMarkdown, note.VersionNumber));

        for (var i = 0; i < 4; i++) note = await api.SaveAsync(note, content: $"more {i}");
        history = await api.GetAsync<PagedResult<RevisionDto>>($"notes/{note.Id}/revisions");
        Assert.Equal([7, 6, 5, 4, 3], history.Items.Select(r => r.VersionNumber)); // the test host keeps 5
    }

    [Fact]
    public async Task Revisions_of_another_note_cannot_be_used()
    {
        var (api, ws) = await StartAsync();
        var a = await api.NewNoteAsync(ws, "A", "a");
        var b = await api.NewNoteAsync(ws, "B", "b");
        var revision = (await api.GetAsync<PagedResult<RevisionDto>>($"notes/{b.Id}/revisions")).Items[0];
        Assert.Equal(HttpStatusCode.NotFound, await api.StatusAsync(HttpMethod.Post, $"notes/{a.Id}/revisions/{revision.Id}/restore"));
    }

    [Fact]
    public async Task Trash_hides_a_note_and_restore_brings_it_back()
    {
        var (api, ws) = await StartAsync();
        var target = await api.NewNoteAsync(ws, "Target", "pineapple");
        var source = await api.NewNoteAsync(ws, "Source", "see [[target]]");
        await api.DeleteAsync($"notes/{source.Id}");

        Assert.Empty((await api.GetAsync<NoteDetailDto>($"notes/{target.Id}")).Backlinks);
        Assert.Equal([target.Id], (await api.SearchAsync(ws)).Items.Select(n => n.Id));
        Assert.Equal([source.Id], (await api.SearchAsync(ws, "trash=true")).Items.Select(n => n.Id));
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Put, $"notes/{source.Id}", Api.Edit(source, "x")));

        await api.PostAsync<NoteDetailDto>($"notes/{source.Id}/restore");
        Assert.Equal([source.Id], (await api.GetAsync<NoteDetailDto>($"notes/{target.Id}")).Backlinks.Select(b => b.Id));
        await api.DeleteAsync($"notes/{source.Id}?permanent=true");
        Assert.Equal(HttpStatusCode.NotFound, await api.StatusAsync(HttpMethod.Get, $"notes/{source.Id}"));
    }

    [Fact]
    public async Task Cleanup_deletes_only_notes_trashed_over_30_days_ago()
    {
        var (api, ws) = await StartAsync();
        var old = await api.NewNoteAsync(ws, "Old");
        var recent = await api.NewNoteAsync(ws, "Recent");
        await api.DeleteAsync($"notes/{old.Id}");
        await api.DeleteAsync($"notes/{recent.Id}");
        await app.WithDbAsync(db => db.Notes.Where(n => n.Id == old.Id).ExecuteUpdateAsync(s => s.SetProperty(n => n.DeletedAt, DateTime.UtcNow.AddDays(-31))));
        await app.WithDbAsync(db => db.Notes.Where(n => n.Id == recent.Id).ExecuteUpdateAsync(s => s.SetProperty(n => n.DeletedAt, DateTime.UtcNow.AddDays(-29))));
        Assert.Equal(HttpStatusCode.Gone, await api.StatusAsync(HttpMethod.Post, $"notes/{old.Id}/restore"));
        await app.Services.GetRequiredService<TrashCleanupService>().PurgeAsync();
        Assert.Equal([recent.Id], (await api.SearchAsync(ws, "trash=true")).Items.Select(n => n.Id));
        await api.PostAsync<NoteDetailDto>($"notes/{recent.Id}/restore");
    }

    [Fact]
    public async Task Public_page_is_sanitized_reportable_and_goes_away_when_unpublished()
    {
        var (api, ws) = await StartAsync();
        var anonymous = new Api(app.CreateClient());
        var note = await api.NewNoteAsync(ws, "Public", """
            # Hi
            <script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">a</a>
            [b](javascript:alert(1)) <iframe src="https://example.com"></iframe> <div style="position:fixed">c</div>

            | A | B |
            |---|---|
            | 1 | [[Private note|label]] |
            """);
        var slug = (await api.PatchAsync<PublishResponse>($"notes/{note.Id}/publish", new { isPublic = true })).PublicSlug!;
        var page = await anonymous.GetAsync<PublicNoteDto>($"public/notes/{slug}");
        Assert.Contains("<table>", page.Html);
        Assert.Contains("label", page.Html);
        foreach (var bad in new[] { "<script", "onerror", "javascript:", "<iframe", "style=", "Private note" })
            Assert.DoesNotContain(bad, page.Html, StringComparison.OrdinalIgnoreCase);

        var admin = await app.SignUpAsync(admin: true);
        Assert.Equal(HttpStatusCode.NoContent, await anonymous.StatusAsync(HttpMethod.Post, $"public/notes/{slug}/flag", new { reason = "Spam" }));
        var flagged = await admin.GetAsync<PagedResult<AdminNoteDto>>("admin/notes?flaggedOnly=true");
        Assert.Equal("Spam", flagged.Items.Single(n => n.Id == note.Id).FlagReason);
        Assert.Equal(HttpStatusCode.NoContent, await admin.StatusAsync(HttpMethod.Patch, $"admin/notes/{note.Id}/unpublish"));
        Assert.Equal(HttpStatusCode.NotFound, await anonymous.StatusAsync(HttpMethod.Get, $"public/notes/{slug}"));

        slug = (await api.PatchAsync<PublishResponse>($"notes/{note.Id}/publish")).PublicSlug!;
        await api.DeleteAsync($"notes/{note.Id}");
        Assert.Equal(HttpStatusCode.NotFound, await anonymous.StatusAsync(HttpMethod.Get, $"public/notes/{slug}"));
        Assert.False((await api.PostAsync<NoteDetailDto>($"notes/{note.Id}/restore")).IsPublic);
    }

    [Fact]
    public async Task Export_returns_named_files()
    {
        var (api, ws) = await StartAsync();
        var note = await api.NewNoteAsync(ws, "Week 1: <intro>", "**bold** <script>x</script>");
        var md = await api.SendAsync(HttpMethod.Get, $"notes/{note.Id}/export?format=md");
        Assert.Equal("**bold** <script>x</script>", await md.Content.ReadAsStringAsync());
        Assert.Equal("Week 1- -intro-.md", md.Content.Headers.ContentDisposition!.FileNameStar);
        var html = await (await api.SendAsync(HttpMethod.Get, $"notes/{note.Id}/export?format=html")).Content.ReadAsStringAsync();
        Assert.Contains("<strong>bold</strong>", html);
        Assert.Contains("<h1>Week 1: &lt;intro&gt;</h1>", html);
        Assert.DoesNotContain("<script", html);
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Get, $"notes/{note.Id}/export?format=pdf"));
    }

    [Fact]
    public async Task Timestamps_are_sent_as_utc()
    {
        var (api, ws) = await StartAsync();
        var note = await api.NewNoteAsync(ws, "Time");
        var json = JsonDocument.Parse(await api.Http.GetStringAsync($"/api/notes/{note.Id}")).RootElement;
        Assert.EndsWith("Z", json.GetProperty("updatedAt").GetString());
    }
}
