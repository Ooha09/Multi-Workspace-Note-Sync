using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MySqlConnector;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;

namespace NoteSync.Tests;

/// <summary>
/// Runs the real API against a throwaway MySQL database, one per test class. Point NOTESYNC_TEST_DB at a
/// server whose user may create databases.
/// </summary>
public class ApiFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    public static readonly string TestPassword = "A1" + Guid.NewGuid().ToString("N");
    public static readonly string ChangedPassword = "B2" + Guid.NewGuid().ToString("N");
    private readonly string _connection = new MySqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("NOTESYNC_TEST_DB") ?? "Server=localhost;Port=3306;User=root;Password=;")
    {
        Database = $"notesync_test_{Guid.NewGuid():N}"
    }.ConnectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:Default", _connection);
        builder.UseSetting("Database:SeedSampleData", "false");
        builder.UseSetting("RateLimits:AuthPerMinute", "10000");
        builder.UseSetting("RateLimits:FlagPerMinute", "10000");
        builder.UseSetting("Notes:MaxRevisionsPerNote", "5");
    }

    public Task InitializeAsync()
    {
        _ = Server; // starts the app, which creates the database by running the migrations
        return Task.CompletedTask;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await WithDbAsync(db => db.Database.EnsureDeletedAsync());
        await base.DisposeAsync();
    }

    public async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> work)
    {
        await using var scope = Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>Registers a fresh user and returns a client signed in as them.</summary>
    public async Task<Api> SignUpAsync(string name = "Test User", bool admin = false)
    {
        var email = $"{Guid.NewGuid():N}@example.test";
        var anonymous = new Api(CreateClient());
        var response = await anonymous.PostAsync<AuthResponse>("auth/register", new { fullName = name, email, password = TestPassword });
        if (admin)
        {
            await WithDbAsync(db => db.Users.Where(u => u.Id == response.User.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, Roles.Admin)));
            response = await anonymous.PostAsync<AuthResponse>("auth/login", new { email, password = TestPassword });
        }
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", response.Token);
        return new Api(client) { UserId = response.User.Id, Email = email };
    }
}

/// <summary>A thin client: typed calls assert success, and <see cref="StatusAsync"/> is for expected failures.</summary>
public class Api(HttpClient http)
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    public int UserId { get; init; }
    public string Email { get; init; } = "";
    public HttpClient Http => http;

    public Task<T> GetAsync<T>(string path) => ReadAsync<T>(http.GetAsync($"/api/{path}"));
    public Task<T> PostAsync<T>(string path, object? body = null) => ReadAsync<T>(SendAsync(HttpMethod.Post, path, body));
    public Task<T> PutAsync<T>(string path, object body) => ReadAsync<T>(SendAsync(HttpMethod.Put, path, body));
    public Task<T> PatchAsync<T>(string path, object? body = null) => ReadAsync<T>(SendAsync(HttpMethod.Patch, path, body));
    public async Task DeleteAsync(string path) => Assert.Equal(HttpStatusCode.NoContent, await StatusAsync(HttpMethod.Delete, path));

    public Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null) =>
        http.SendAsync(new HttpRequestMessage(method, $"/api/{path}") { Content = body is null ? null : JsonContent.Create(body) });

    public async Task<HttpStatusCode> StatusAsync(HttpMethod method, string path, object? body = null) =>
        (await SendAsync(method, path, body)).StatusCode;

    private static async Task<T> ReadAsync<T>(Task<HttpResponseMessage> call)
    {
        var response = await call;
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {text}");
        return JsonSerializer.Deserialize<T>(text, Json)!;
    }

    public Task<WorkspaceDto> NewWorkspaceAsync(string name = "Work") => PostAsync<WorkspaceDto>("workspaces", new { name });

    public Task<NoteDetailDto> NewNoteAsync(int workspaceId, string title, string content = "", int? folderId = null, int[]? tagIds = null) =>
        PostAsync<NoteDetailDto>("notes", new { workspaceId, title, contentMarkdown = content, folderId, tagIds });

    public Task<NoteDetailDto> SaveAsync(NoteDetailDto note, string? title = null, string? content = null) =>
        PutAsync<NoteDetailDto>($"notes/{note.Id}", Edit(note, title, content));

    public static object Edit(NoteDetailDto note, string? title = null, string? content = null) => new
    {
        note.FolderId, title = title ?? note.Title, contentMarkdown = content ?? note.ContentMarkdown, note.VersionNumber
    };

    public Task<MemberDto> InviteAsync(int workspaceId, Api other, string permission) =>
        PostAsync<MemberDto>($"workspaces/{workspaceId}/members", new { email = other.Email, permission });

    public Task<PagedResult<NoteListItemDto>> SearchAsync(int workspaceId, string query = "") =>
        GetAsync<PagedResult<NoteListItemDto>>($"notes?workspaceId={workspaceId}&{query}");
}
