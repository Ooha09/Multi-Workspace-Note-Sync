using System.Net;
using NoteSync.Api.DTOs;

namespace NoteSync.Tests;

/// <summary>Folders, tags, search, wiki-links and the graph.</summary>
public class OrganizationTests(ApiFixture app) : IClassFixture<ApiFixture>
{
    private async Task<(Api Api, int Ws)> StartAsync()
    {
        var api = await app.SignUpAsync();
        return (api, (await api.NewWorkspaceAsync()).Id);
    }

    private static Task<FolderDto> FolderAsync(Api api, int ws, string name, int? parent = null) =>
        api.PostAsync<FolderDto>("folders", new { workspaceId = ws, name, parentFolderId = parent });

    [Fact]
    public async Task Folders_nest_move_and_refuse_cycles()
    {
        var (api, ws) = await StartAsync();
        var a = await FolderAsync(api, ws, "A");
        var b = await FolderAsync(api, ws, "B", a.Id);
        var c = await FolderAsync(api, ws, "C", b.Id);
        var tree = await api.GetAsync<List<FolderDto>>($"workspaces/{ws}/folders");
        Assert.Equal("C", tree.Single().Children.Single().Children.Single().Name);

        foreach (var parent in new[] { a.Id, b.Id, c.Id })
            Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Put, $"folders/{a.Id}", new { name = "A", parentFolderId = parent }));
        await api.PutAsync<FolderDto>($"folders/{c.Id}", new { name = "C2", parentFolderId = (int?)null });
        tree = await api.GetAsync<List<FolderDto>>($"workspaces/{ws}/folders");
        Assert.Equal(["A", "C2"], tree.Select(f => f.Name));
    }

    [Fact]
    public async Task Deleting_a_folder_keeps_its_notes_and_subfolders()
    {
        var (api, ws) = await StartAsync();
        var top = await FolderAsync(api, ws, "Top");
        var middle = await FolderAsync(api, ws, "Middle", top.Id);
        var bottom = await FolderAsync(api, ws, "Bottom", middle.Id);
        var inMiddle = await api.NewNoteAsync(ws, "M", folderId: middle.Id);
        var inBottom = await api.NewNoteAsync(ws, "B", folderId: bottom.Id);
        await api.DeleteAsync($"folders/{middle.Id}");
        Assert.Null((await api.GetAsync<NoteDetailDto>($"notes/{inMiddle.Id}")).FolderId);
        Assert.Equal(bottom.Id, (await api.GetAsync<NoteDetailDto>($"notes/{inBottom.Id}")).FolderId);
        Assert.Equal("Bottom", (await api.GetAsync<List<FolderDto>>($"workspaces/{ws}/folders")).Single().Children.Single().Name);
    }

    [Fact]
    public async Task Folders_and_tags_from_another_workspace_are_rejected()
    {
        var (api, ws) = await StartAsync();
        var other = (await api.NewWorkspaceAsync("Other")).Id;
        var folder = await FolderAsync(api, other, "F");
        var tag = await api.PostAsync<TagDto>("tags", new { workspaceId = other, name = "t", colorHex = "#112233" });
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Post, "notes", new { workspaceId = ws, title = "x", folderId = folder.Id }));
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Post, "notes", new { workspaceId = ws, title = "x", tagIds = new[] { tag.Id } }));
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Post, "folders", new { workspaceId = ws, name = "x", parentFolderId = folder.Id }));
    }

    [Fact]
    public async Task A_workspace_with_nested_content_can_be_deleted()
    {
        var (api, ws) = await StartAsync();
        var a = await FolderAsync(api, ws, "A");
        var b = await FolderAsync(api, ws, "B", a.Id);
        var tag = await api.PostAsync<TagDto>("tags", new { workspaceId = ws, name = "t", colorHex = "#112233" });
        await api.NewNoteAsync(ws, "One", "[[Two]]", b.Id, [tag.Id]);
        await api.NewNoteAsync(ws, "Two", "[[One]]", a.Id);
        await api.DeleteAsync($"workspaces/{ws}");
        Assert.Empty(await api.GetAsync<List<WorkspaceDto>>("workspaces"));
    }

    [Fact]
    public async Task Tags_can_be_assigned_replaced_and_deleted()
    {
        var (api, ws) = await StartAsync();
        Task<TagDto> Tag(string name) => api.PostAsync<TagDto>("tags", new { workspaceId = ws, name, colorHex = "#112233" });
        var (red, blue) = (await Tag("red"), await Tag("blue"));
        Assert.Equal(HttpStatusCode.Conflict, await api.StatusAsync(HttpMethod.Post, "tags", new { workspaceId = ws, name = "RED", colorHex = "#112233" }));
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Post, "tags", new { workspaceId = ws, name = "x", colorHex = "red" }));

        var note = await api.NewNoteAsync(ws, "N", tagIds: [red.Id]);
        Assert.Equal([note.Id], (await api.SearchAsync(ws, $"tagId={red.Id}")).Items.Select(n => n.Id));
        note = await api.PutAsync<NoteDetailDto>($"notes/{note.Id}", new { title = "N", contentMarkdown = "", tagIds = new[] { blue.Id }, versionNumber = 1 });
        Assert.Equal(["blue"], note.Tags.Select(t => t.Name));
        await api.DeleteAsync($"tags/{blue.Id}");
        Assert.Empty((await api.GetAsync<NoteDetailDto>($"notes/{note.Id}")).Tags);
    }

    [Theory]
    [InlineData("kubernetes", "Deploy")]
    [InlineData("kube", "Deploy")]              // prefix
    [InlineData("KUBERNETES cluster", "Deploy")] // all words must match
    [InlineData("kubernetes banana", "")]
    [InlineData("C#", "Languages")]             // symbols
    [InlineData("Go", "Languages")]             // shorter than the full-text minimum
    [InlineData("the", "Deploy")]               // stopword
    [InlineData("languages", "Languages")]      // title
    [InlineData("+-*\"()~<>@", "")]             // operators must not break the query
    [InlineData("100%", "Percent")]             // LIKE wildcards are literal
    [InlineData("snake_case", "Percent")]
    public async Task Search_finds_the_right_notes(string query, string expected)
    {
        var (api, ws) = await StartAsync();
        await api.NewNoteAsync(ws, "Deploy", "Roll out to the kubernetes cluster");
        await api.NewNoteAsync(ws, "Languages", "C# and Go");
        await api.NewNoteAsync(ws, "Percent", "100% of snake_case");
        await api.NewNoteAsync(ws, "Decoy", "1000 snakeXcase");
        var found = (await api.SearchAsync(ws, $"q={Uri.EscapeDataString(query)}")).Items.Select(n => n.Title);
        Assert.Equal(expected.Length == 0 ? [] : [expected], found);
    }

    [Fact]
    public async Task Search_puts_a_matching_title_above_a_pinned_note_that_only_mentions_it()
    {
        var (api, ws) = await StartAsync();
        await api.NewNoteAsync(ws, "TCP handshake", "SYN, SYN-ACK, ACK");
        var plan = await api.NewNoteAsync(ws, "Revision plan", "Read [[TCP handshake]]");
        await api.PatchAsync<NoteDetailDto>($"notes/{plan.Id}/pin");
        Assert.Equal(["TCP handshake", "Revision plan"], (await api.SearchAsync(ws, "q=handshake")).Items.Select(n => n.Title));
        Assert.Equal(["Revision plan", "TCP handshake"], (await api.SearchAsync(ws)).Items.Select(n => n.Title));
    }

    [Fact]
    public async Task Search_without_a_workspace_covers_only_the_ones_you_can_open()
    {
        var me = await app.SignUpAsync();
        var other = await app.SignUpAsync();
        var mine = await me.NewWorkspaceAsync("Mine");
        var shared = await other.NewWorkspaceAsync("Shared");
        var secret = await other.NewWorkspaceAsync("Secret");
        await other.InviteAsync(shared.Id, me, "Viewer");
        var first = await me.NewNoteAsync(mine.Id, "First", "walrus");
        await me.PatchAsync<NoteDetailDto>($"notes/{first.Id}/pin");
        await other.NewNoteAsync(secret.Id, "Hidden", "walrus");
        await other.NewNoteAsync(shared.Id, "Second", "walrus");

        // Newest first, even though the older note is pinned in its own workspace.
        var all = await me.GetAsync<PagedResult<NoteListItemDto>>("notes");
        Assert.Equal(["Second", "First"], all.Items.Select(n => n.Title));
        Assert.Equal([shared.Id, mine.Id], all.Items.Select(n => n.WorkspaceId));
        Assert.Equal(2, (await me.GetAsync<PagedResult<NoteListItemDto>>("notes?q=walrus")).TotalCount);
        var nobody = await app.SignUpAsync();
        Assert.Equal(0, (await nobody.GetAsync<PagedResult<NoteListItemDto>>("notes?q=walrus")).TotalCount);
    }

    [Fact]
    public async Task Lists_filter_and_page()
    {
        var (api, ws) = await StartAsync();
        var folder = await FolderAsync(api, ws, "F");
        for (var i = 1; i <= 5; i++) await api.NewNoteAsync(ws, $"N{i}", folderId: i <= 2 ? folder.Id : null);
        var page = await api.SearchAsync(ws, "page=2&pageSize=2");
        Assert.Equal((5, 2), (page.TotalCount, page.Items.Count));
        Assert.Equal(["N3", "N2"], page.Items.Select(n => n.Title));
        Assert.Equal(2, (await api.SearchAsync(ws, $"folderId={folder.Id}")).TotalCount);
        Assert.Equal(3, (await api.SearchAsync(ws, "folderId=0")).TotalCount);
        Assert.Equal(0, (await api.SearchAsync(ws, "pinned=true")).TotalCount);
        var tomorrow = Uri.EscapeDataString(DateTime.UtcNow.AddDays(1).ToString("O"));
        Assert.Equal(0, (await api.SearchAsync(ws, $"updatedFrom={tomorrow}")).TotalCount);
        Assert.Equal(5, (await api.SearchAsync(ws, $"updatedTo={tomorrow}")).TotalCount);
        Assert.Equal(HttpStatusCode.BadRequest, await api.StatusAsync(HttpMethod.Get, $"notes?workspaceId={ws}&pageSize=500"));
    }

    [Fact]
    public async Task Wiki_links_ignore_case_and_code_and_stay_in_the_workspace()
    {
        var (api, ws) = await StartAsync();
        var other = (await api.NewWorkspaceAsync("Other")).Id;
        await api.NewNoteAsync(other, "Elsewhere");
        var one = await api.NewNoteAsync(ws, "One");
        var two = await api.NewNoteAsync(ws, "Two (draft)");
        var code = await api.NewNoteAsync(ws, "Code");
        var source = await api.NewNoteAsync(ws, "Source", "[[ONE]] [[one]] [[ Two (draft) | second ]] [[Elsewhere]] [[Source]] `[[Code]]`\n\n```\n[[Code]]\n```");
        Assert.Equal([one.Id, two.Id], source.OutgoingLinks.Select(l => l.Id));
        Assert.Empty((await api.GetAsync<NoteDetailDto>($"notes/{code.Id}")).Backlinks);

        var graph = await api.GetAsync<GraphDto>($"workspaces/{ws}/graph");
        Assert.Equal((4, 2), (graph.Nodes.Count, graph.Edges.Count));
        Assert.Equal(2, graph.Nodes.Single(n => n.Id == source.Id).LinkCount);

        source = await api.SaveAsync(source, content: "[[Two (draft)]]");
        Assert.Equal([two.Id], source.OutgoingLinks.Select(l => l.Id));
    }

    [Fact]
    public async Task Links_connect_when_the_target_appears_later_is_renamed_or_is_trashed()
    {
        var (api, ws) = await StartAsync();
        var source = await api.NewNoteAsync(ws, "Source", "[[Later]]");
        async Task<int[]> Outgoing() => (await api.GetAsync<NoteDetailDto>($"notes/{source.Id}")).OutgoingLinks.Select(l => l.Id).ToArray();
        Assert.Empty(await Outgoing());

        var later = await api.NewNoteAsync(ws, "Later");
        Assert.Equal([later.Id], await Outgoing());
        var duplicate = await api.NewNoteAsync(ws, "Later");
        Assert.Equal([later.Id], await Outgoing()); // the oldest wins

        await api.SaveAsync(later, "Renamed");
        Assert.Equal([duplicate.Id], await Outgoing());
        await api.DeleteAsync($"notes/{duplicate.Id}");
        Assert.Empty(await Outgoing());
        await api.PostAsync<NoteDetailDto>($"notes/{duplicate.Id}/restore");
        Assert.Equal([duplicate.Id], await Outgoing());
    }
}
