using Microsoft.EntityFrameworkCore;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Services;

namespace NoteSync.Api.Data;

/// <summary>Sample data for local development. Does nothing once any user exists.</summary>
public class DbSeeder(AppDbContext db, IWorkspaceService workspaces, IFolderService folders, ITagService tags,
    INoteService notes, TimeProvider clock, IConfiguration config)
{
    public async Task SeedAsync()
    {
        if (await db.Users.AnyAsync()) return;

        var admin = await AddUserAsync("Demo Admin", "admin@notesync.test", "Admin", Roles.Admin);
        var owner = await AddUserAsync("Demo Owner", "owner@notesync.test", "Owner", Roles.User);
        var editor = await AddUserAsync("Demo Editor", "editor@notesync.test", "Editor", Roles.User);
        var viewer = await AddUserAsync("Demo Viewer", "viewer@notesync.test", "Viewer", Roles.User);

        var academics = await workspaces.CreateAsync(owner.Id, new("Academics", "Lecture notes and exam revision"));
        var project = await workspaces.CreateAsync(owner.Id, new("Final Year Project", "Shared planning for the team"));
        var personal = await workspaces.CreateAsync(editor.Id, new("Personal", "Recipes, reading and plans"));
        await workspaces.CreateAsync(admin.Id, new("Admin Notes", "Runbooks"));
        await workspaces.InviteAsync(project.Id, owner.Id, new(editor.Email, WorkspacePermission.Editor));
        await workspaces.InviteAsync(project.Id, owner.Id, new(viewer.Email, WorkspacePermission.Viewer));

        var databases = await folders.CreateAsync(owner.Id, new(academics.Id, null, "Databases"));
        var indexing = await folders.CreateAsync(owner.Id, new(academics.Id, databases.Id, "Indexing"));
        var networks = await folders.CreateAsync(owner.Id, new(academics.Id, null, "Networks"));
        var exam = await tags.CreateAsync(owner.Id, new(academics.Id, "exam", "#B3402E"));
        var sql = await tags.CreateAsync(owner.Id, new(academics.Id, "sql", "#1F6F5C"));

        await notes.CreateAsync(owner.Id, new(academics.Id, null, "Revision plan", """
            Two weeks to go. Start with the topics that carry the most marks.

            - [x] Read through [[Normalization]]
            - [ ] Practise [[B-tree indexes]] with `EXPLAIN`
            - [ ] Redraw the [[TCP handshake]] from memory

            > Anything I cannot explain in two sentences goes back on this list.
            """, true, [exam.Id]));
        await notes.CreateAsync(owner.Id, new(academics.Id, databases.Id, "Normalization", """
            Normal forms remove duplicated facts, so that an update happens in one place.

            | Form | Rule |
            |---|---|
            | 1NF | Every column holds a single value |
            | 2NF | No column depends on part of a composite key |
            | 3NF | No column depends on another non-key column |

            Joins get more common after this, which is where [[B-tree indexes]] help.
            """, false, [exam.Id, sql.Id]));
        await notes.CreateAsync(owner.Id, new(academics.Id, indexing.Id, "B-tree indexes", """
            InnoDB stores each index as a B+ tree. Lookups cost `O(log n)` page reads.

            ```sql
            CREATE INDEX ix_notes_updated ON Notes (WorkspaceId, UpdatedAt);
            EXPLAIN SELECT Id FROM Notes WHERE WorkspaceId = 1 ORDER BY UpdatedAt DESC;
            ```

            A composite index only helps when the query uses its leftmost columns. See [[Normalization]] for why
            there are so many joins in the first place.
            """, false, [sql.Id]));
        await notes.CreateAsync(owner.Id, new(academics.Id, networks.Id, "TCP handshake", """
            1. Client sends `SYN`
            2. Server answers `SYN-ACK`
            3. Client sends `ACK`, and data can flow

            Add this to the [[Revision plan|plan]] once the diagram is done.
            """, false, [exam.Id]));

        var docs = await folders.CreateAsync(owner.Id, new(project.Id, null, "Documents"));
        var decision = await tags.CreateAsync(owner.Id, new(project.Id, "decision", "#7A5BA8"));
        await notes.CreateAsync(owner.Id, new(project.Id, null, "Project home", """
            ## Start here

            - [[API design]]: endpoints and status codes
            - [[Sync conflicts]]: what happens when two people edit one note
            - [[Demo script]]: not written yet, so this link has nowhere to go
            """, true, []));
        await notes.CreateAsync(owner.Id, new(project.Id, docs.Id, "API design", """
            REST over JSON, with a JWT in the `Authorization` header.

            Errors use *ProblemDetails*. A stale save returns `409`, described in [[Sync conflicts]].
            """, false, []));
        var conflicts = await notes.CreateAsync(editor.Id, new(project.Id, docs.Id, "Sync conflicts", """
            Every note has a version number. A save must name the version it started from.
            """, false, [decision.Id]));
        await notes.UpdateAsync(conflicts.Id, editor.Id, new(docs.Id, "Sync conflicts", """
            Every note has a version number. A save must name the version it started from.

            If the server has moved on, the app shows both copies and lets you **keep yours**, **take theirs**, or
            **merge by hand**. Nothing is overwritten silently.

            Back to [[Project home]].
            """, null, null, conflicts.VersionNumber));

        await notes.CreateAsync(editor.Id, new(personal.Id, null, "Reading list", """
            - *Designing Data-Intensive Applications*
            - *The Design of Everyday Things*
            """, false, []));
    }

    private async Task<User> AddUserAsync(string name, string email, string demoRole, string role)
    {
        var user = new User
        {
            FullName = name,
            Email = email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(config[$"Demo:{demoRole}"] ?? throw new InvalidOperationException("Missing demo password."), AuthService.WorkFactor),
            Role = role,
            CreatedAt = clock.GetUtcNow().UtcDateTime
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }
}
