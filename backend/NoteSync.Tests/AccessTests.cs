using System.Net;
using System.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;

namespace NoteSync.Tests;

public class AccessTests(ApiFixture app) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task Register_stores_a_bcrypt_hash_and_rejects_duplicates_and_weak_passwords()
    {
        var user = await app.SignUpAsync();
        var hash = await app.WithDbAsync(db => db.Users.Where(u => u.Id == user.UserId).Select(u => u.PasswordHash).SingleAsync());
        Assert.StartsWith("$2a$11$", hash);

        Assert.Equal(HttpStatusCode.Conflict, await user.StatusAsync(HttpMethod.Post, "auth/register",
            new { fullName = "Again", email = user.Email.ToUpperInvariant(), password = ApiFixture.TestPassword }));
        foreach (var password in new[] { "short1", "onlyletters", "12345678" })
            Assert.Equal(HttpStatusCode.BadRequest, await user.StatusAsync(HttpMethod.Post, "auth/register",
                new { fullName = "Weak", email = $"{Guid.NewGuid():N}@example.test", password }));
    }

    [Fact]
    public async Task Requests_without_a_valid_token_get_401()
    {
        var anonymous = new Api(app.CreateClient());
        Assert.Equal(HttpStatusCode.Unauthorized, await anonymous.StatusAsync(HttpMethod.Get, "workspaces"));
        var user = await app.SignUpAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, await user.StatusAsync(HttpMethod.Post, "auth/login", new { email = user.Email, password = "wrong" }));
        var token = user.Http.DefaultRequestHeaders.Authorization!.Parameter!;
        user.Http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token[..^4] + "AAAA");
        Assert.Equal(HttpStatusCode.Unauthorized, await user.StatusAsync(HttpMethod.Get, "auth/me"));
    }

    [Fact]
    public async Task Password_can_be_changed_only_with_the_current_one()
    {
        var user = await app.SignUpAsync();
        Assert.Equal(HttpStatusCode.BadRequest, await user.StatusAsync(HttpMethod.Put, "auth/password", new { currentPassword = "nope", newPassword = ApiFixture.ChangedPassword }));
        Assert.Equal(HttpStatusCode.NoContent, await user.StatusAsync(HttpMethod.Put, "auth/password", new { currentPassword = ApiFixture.TestPassword, newPassword = ApiFixture.ChangedPassword }));
        Assert.Equal(HttpStatusCode.Unauthorized, await user.StatusAsync(HttpMethod.Post, "auth/login", new { email = user.Email, password = ApiFixture.TestPassword }));
        Assert.Equal(HttpStatusCode.OK, await user.StatusAsync(HttpMethod.Post, "auth/login", new { email = user.Email, password = ApiFixture.ChangedPassword }));
    }

    [Fact]
    public async Task Outsiders_cannot_reach_anything_in_a_workspace()
    {
        var owner = await app.SignUpAsync();
        var outsider = await app.SignUpAsync();
        var ws = await owner.NewWorkspaceAsync();
        var note = await owner.NewNoteAsync(ws.Id, "Secret", "text");
        var folder = await owner.PostAsync<FolderDto>("folders", new { workspaceId = ws.Id, name = "F" });
        var tag = await owner.PostAsync<TagDto>("tags", new { workspaceId = ws.Id, name = "t", colorHex = "#112233" });
        var revision = (await owner.GetAsync<PagedResult<RevisionDto>>($"notes/{note.Id}/revisions")).Items[0];

        (HttpMethod, string, object?)[] calls =
        [
            (HttpMethod.Get, $"workspaces/{ws.Id}", null),
            (HttpMethod.Put, $"workspaces/{ws.Id}", new { name = "x" }),
            (HttpMethod.Patch, $"workspaces/{ws.Id}/archive", new { isArchived = true }),
            (HttpMethod.Delete, $"workspaces/{ws.Id}", null),
            (HttpMethod.Get, $"workspaces/{ws.Id}/members", null),
            (HttpMethod.Post, $"workspaces/{ws.Id}/members", new { email = outsider.Email, permission = "Editor" }),
            (HttpMethod.Get, $"workspaces/{ws.Id}/folders", null),
            (HttpMethod.Get, $"workspaces/{ws.Id}/graph", null),
            (HttpMethod.Post, "folders", new { workspaceId = ws.Id, name = "x" }),
            (HttpMethod.Put, $"folders/{folder.Id}", new { name = "x" }),
            (HttpMethod.Delete, $"folders/{folder.Id}", null),
            (HttpMethod.Get, $"tags?workspaceId={ws.Id}", null),
            (HttpMethod.Post, "tags", new { workspaceId = ws.Id, name = "x", colorHex = "#112233" }),
            (HttpMethod.Put, $"tags/{tag.Id}", new { name = "x", colorHex = "#112233" }),
            (HttpMethod.Delete, $"tags/{tag.Id}", null),
            (HttpMethod.Get, $"notes?workspaceId={ws.Id}", null),
            (HttpMethod.Post, "notes", new { workspaceId = ws.Id, title = "x" }),
            (HttpMethod.Get, $"notes/{note.Id}", null),
            (HttpMethod.Put, $"notes/{note.Id}", Api.Edit(note, "x")),
            (HttpMethod.Patch, $"notes/{note.Id}/pin", null),
            (HttpMethod.Patch, $"notes/{note.Id}/publish", null),
            (HttpMethod.Delete, $"notes/{note.Id}?permanent=true", null),
            (HttpMethod.Post, $"notes/{note.Id}/restore", null),
            (HttpMethod.Get, $"notes/{note.Id}/revisions", null),
            (HttpMethod.Get, $"notes/{note.Id}/revisions/{revision.Id}", null),
            (HttpMethod.Post, $"notes/{note.Id}/revisions/{revision.Id}/restore", null),
            (HttpMethod.Get, $"notes/{note.Id}/export?format=md", null)
        ];
        foreach (var (method, path, body) in calls)
            Assert.True(await outsider.StatusAsync(method, path, body) == HttpStatusCode.NotFound, $"{method} {path} should be 404");
    }

    [Fact]
    public async Task Viewers_read_editors_write_and_only_owners_manage()
    {
        var owner = await app.SignUpAsync();
        var editor = await app.SignUpAsync();
        var viewer = await app.SignUpAsync();
        var ws = await owner.NewWorkspaceAsync();
        await owner.InviteAsync(ws.Id, editor, "Editor");
        var viewerMember = await owner.InviteAsync(ws.Id, viewer, "Viewer");
        var note = await owner.NewNoteAsync(ws.Id, "Shared", "text");

        Assert.Equal(WorkspacePermission.Viewer, (await viewer.GetAsync<List<WorkspaceDto>>("workspaces")).Single().Permission);
        await viewer.GetAsync<NoteDetailDto>($"notes/{note.Id}");
        Assert.Equal(HttpStatusCode.OK, await viewer.StatusAsync(HttpMethod.Get, $"notes/{note.Id}/export?format=html"));
        foreach (var (method, path, body) in new (HttpMethod, string, object?)[]
                 {
                     (HttpMethod.Put, $"notes/{note.Id}", Api.Edit(note, "x")),
                     (HttpMethod.Post, "notes", new { workspaceId = ws.Id, title = "x" }),
                     (HttpMethod.Delete, $"notes/{note.Id}", null),
                     (HttpMethod.Patch, $"notes/{note.Id}/pin", null),
                     (HttpMethod.Post, "folders", new { workspaceId = ws.Id, name = "x" }),
                     (HttpMethod.Post, "tags", new { workspaceId = ws.Id, name = "x", colorHex = "#112233" })
                 })
            Assert.True(await viewer.StatusAsync(method, path, body) == HttpStatusCode.Forbidden, $"{method} {path} should be 403");

        Assert.Equal(2, (await editor.SaveAsync(note, content: "edited")).VersionNumber);
        Assert.Equal(HttpStatusCode.Forbidden, await editor.StatusAsync(HttpMethod.Patch, $"notes/{note.Id}/publish"));
        Assert.Equal(HttpStatusCode.Forbidden, await editor.StatusAsync(HttpMethod.Put, $"workspaces/{ws.Id}", new { name = "x" }));
        Assert.Equal(HttpStatusCode.Forbidden, await editor.StatusAsync(HttpMethod.Delete, $"workspaces/{ws.Id}/members/{viewerMember.Id}"));

        await viewer.DeleteAsync($"workspaces/{ws.Id}/members/{viewerMember.Id}"); // leaving is allowed
        Assert.Equal(HttpStatusCode.NotFound, await viewer.StatusAsync(HttpMethod.Get, $"notes/{note.Id}"));
    }

    [Fact]
    public async Task Invitations_are_validated()
    {
        var owner = await app.SignUpAsync();
        var other = await app.SignUpAsync();
        var path = $"workspaces/{(await owner.NewWorkspaceAsync()).Id}/members";
        Assert.Equal(HttpStatusCode.BadRequest, await owner.StatusAsync(HttpMethod.Post, path, new { email = owner.Email, permission = "Editor" }));
        Assert.Equal(HttpStatusCode.BadRequest, await owner.StatusAsync(HttpMethod.Post, path, new { email = other.Email, permission = "Owner" }));
        Assert.Equal(HttpStatusCode.BadRequest, await owner.StatusAsync(HttpMethod.Post, path, new { email = other.Email }));
        Assert.Equal(HttpStatusCode.BadRequest, await owner.StatusAsync(HttpMethod.Post, path, new { email = other.Email, permission = 3 }));
        Assert.Equal(HttpStatusCode.NotFound, await owner.StatusAsync(HttpMethod.Post, path, new { email = "nobody@example.test", permission = "Editor" }));
        Assert.Equal(HttpStatusCode.Created, await owner.StatusAsync(HttpMethod.Post, path, new { email = other.Email, permission = "Editor" }));
        Assert.Equal(HttpStatusCode.Conflict, await owner.StatusAsync(HttpMethod.Post, path, new { email = other.Email, permission = "Viewer" }));
    }

    [Fact]
    public async Task Archived_workspaces_are_read_only_until_unarchived()
    {
        var owner = await app.SignUpAsync();
        var ws = await owner.NewWorkspaceAsync();
        var note = await owner.NewNoteAsync(ws.Id, "N", "a");
        await owner.PatchAsync<WorkspaceDto>($"workspaces/{ws.Id}/archive", new { isArchived = true });
        await owner.GetAsync<NoteDetailDto>($"notes/{note.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, await owner.StatusAsync(HttpMethod.Put, $"notes/{note.Id}", Api.Edit(note, "x")));
        await owner.PatchAsync<WorkspaceDto>($"workspaces/{ws.Id}/archive", new { isArchived = false });
        await owner.SaveAsync(note, "x");
    }

    [Fact]
    public async Task Suspension_locks_a_user_out_at_once()
    {
        var admin = await app.SignUpAsync(admin: true);
        var user = await app.SignUpAsync();
        await user.GetAsync<UserDto>("auth/me");
        await admin.PatchAsync<UserDto>($"admin/users/{user.UserId}/status", new { isActive = false });
        Assert.Equal(HttpStatusCode.Unauthorized, await user.StatusAsync(HttpMethod.Get, "auth/me"));
        Assert.Equal(HttpStatusCode.Forbidden, await user.StatusAsync(HttpMethod.Post, "auth/login", new { email = user.Email, password = ApiFixture.TestPassword }));
        await admin.PatchAsync<UserDto>($"admin/users/{user.UserId}/status", new { isActive = true });
        await user.GetAsync<UserDto>("auth/me");
        Assert.Equal(HttpStatusCode.BadRequest, await admin.StatusAsync(HttpMethod.Patch, $"admin/users/{admin.UserId}/status", new { isActive = false }));
    }

    [Fact]
    public async Task Admin_endpoints_need_the_admin_role()
    {
        var user = await app.SignUpAsync();
        foreach (var path in new[] { "admin/dashboard", "admin/users", "admin/notes", "admin/audit-logs" })
            Assert.Equal(HttpStatusCode.Forbidden, await user.StatusAsync(HttpMethod.Get, path));
        var admin = await app.SignUpAsync(admin: true);
        Assert.True((await admin.GetAsync<DashboardDto>("admin/dashboard")).TotalUsers >= 2);
        Assert.Contains((await admin.GetAsync<PagedResult<UserDto>>($"admin/users?q={user.Email}")).Items, u => u.Id == user.UserId);
        Assert.NotEmpty((await admin.GetAsync<PagedResult<AuditLogDto>>("admin/audit-logs")).Items);
        var logs = await admin.GetAsync<PagedResult<AuditLogDto>>("admin/audit-logs?page=2&pageSize=1");
        Assert.Equal((2, 1), (logs.Page, logs.PageSize));
        Assert.Single(logs.Items);
        var published = await admin.GetAsync<PagedResult<AdminNoteDto>>("admin/notes?page=2&pageSize=1");
        Assert.Equal((2, 1), (published.Page, published.PageSize));
    }
}
