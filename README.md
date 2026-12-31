# Note Sync

Note Sync is a multi-workspace Markdown notes app. It covers Project 1, "Multi-Workspace Note Sync", in the
[.NET projects SRS](https://github.com/ashokm0603/.Net-Projects-Software-Requirements-Specification/blob/main/01_Multi-Workspace_Note_Sync.md).
You can keep notes in separate workspaces and connect them with `[[wiki links]]`. They sync between devices.
When two devices change the same note, the app shows both versions instead of quietly keeping only one.

| Part | Technology |
|---|---|
| Frontend | Angular 20 (standalone components, signals), Bootstrap 5.3 with a custom theme (DM Sans font), marked + DOMPurify |
| API | ASP.NET Core 8 Web API, layered: controllers → services → repositories → EF Core |
| Database | MySQL 8 through EF Core 8 and Pomelo, InnoDB full-text index for search |
| Security | JWT bearer tokens, BCrypt password hashes, role and per-workspace permission checks, sanitized HTML |
| Docs | Swagger UI with a JWT "Authorize" button |

## Demo

[![Watch the NoteSync demo. The editor shows Markdown beside a live preview.](docs/public/editor.png)](https://raw.githubusercontent.com/Ooha09/Multi-Workspace-Note-Sync/main/docs/public/demo.mp4)

**[Watch the demo (1:40)](https://raw.githubusercontent.com/Ooha09/Multi-Workspace-Note-Sync/main/docs/public/demo.mp4)** · [Follow the written walkthrough](#demo-walkthrough)

See how to link notes, edit offline, and resolve conflicting changes when you reconnect.

## Contents

- [How it works](#how-it-works)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Sample accounts](#sample-accounts)
- [Database scripts](#database-scripts)
- [Features](#features)
- [Look and layout](#look-and-layout)
- [How syncing and conflicts work](#how-syncing-and-conflicts-work)
- [API](#api)
- [Decisions where the SRS leaves a gap](#decisions-where-the-srs-leaves-a-gap)
- [Tests and measured speed](#tests-and-measured-speed)
- [Demo walkthrough](#demo-walkthrough)
- [Project layout](#project-layout)

## How it works

**Why it exists.** Notes for different subjects, projects and teams get mixed up, and when two devices edit the same
note, many apps keep only the last one. Note Sync keeps each topic in its own workspace, connects related notes, and
never throws away an edit without asking.

**What happens when you type:**

1. The browser keeps your text as a draft straight away, so a crash or a lost connection does not lose it.
2. About 2.5 seconds after you stop, the app sends the note to the API with the version number you started from.
3. The API checks who you are and whether you may edit this workspace.
4. If the version number still matches, MySQL stores the note, an entry in its history and its `[[links]]`. The badge
   says *Synced*.
5. If someone saved first, the API answers `409` with their text. The app shows both, and you choose or merge.

```
Angular app (browser)  →  ASP.NET Core API  →  MySQL
 screens, drafts           sign-in, permissions,    notes, versions,
 and saving                versions, search         links, people
```

## Run it locally

**1. Download and install these three:**

| What | Which version | Where |
|---|---|---|
| .NET SDK | 8 or newer (the **SDK**, not only the Runtime) | https://dotnet.microsoft.com/download |
| Node.js | 22.12 or newer, 24 or 26 | https://nodejs.org |
| MySQL Community Server | 8.0 or 8.4, port 3306. Remember the root password you choose. | https://dev.mysql.com/downloads/mysql/ |

**2. Unzip the project**, for example to `C:\NoteSync`. Do not run it from inside
the zip, and keep the folder path short: very long paths fail on Windows.

**3. Start it.** On Windows, double-click `start-windows.bat` and type your MySQL root password. The first start needs
the internet and takes a few minutes. It creates the database and the sample notes by itself. Open http://localhost:4200 in your browser when Angular is ready.

On a Mac or Linux, or to start the two parts by hand, use two terminals:

```bash
# Terminal 1: the server. Put your MySQL root password after Password=
cd backend/NoteSync.Api
export ConnectionStrings__Default="Server=127.0.0.1;Port=3306;Database=notesync;User=root;Password=YOUR_PASSWORD;"
dotnet run                      # http://localhost:5080, Swagger at http://localhost:5080/swagger

# Terminal 2: the screens
cd frontend
npm ci
npm start                       # http://localhost:4200
```

In Windows PowerShell, the second line is `$env:ConnectionStrings__Default="Server=...;Password=YOUR_PASSWORD;"`.

**4. Open http://localhost:4200** and sign in with one of the [sample accounts](#sample-accounts). To stop, close both
windows, or press `Ctrl+C` in both terminals.

| Problem | What to do |
|---|---|
| "Access denied for user 'root'" | The MySQL password is wrong. Start again and type the right one. |
| "Unable to connect to any of the specified MySQL hosts" | MySQL is not running. On Windows, open **Services** and start the service whose name begins with **MySQL**. |
| Windows says it protected your PC | Choose **More info**, then **Run anyway**. It appears because the file came from the internet. |
| "Port 4200 is already in use" | Another copy is open. Close its window first. |

> .NET 8 is the version the SRS asks for. Microsoft's support for .NET 8 ended on 10 November 2026, so it no longer
> gets security fixes. Moving to .NET 10 (LTS) means changing `TargetFramework` and the EF Core/Pomelo package versions.

## Configuration

The API reads `backend/NoteSync.Api/appsettings.json`. In development, `appsettings.Development.json` overrides it.
Any value can also come from an environment variable, using `__` for each level, for example
`ConnectionStrings__Default` or `Jwt__Key`.

| Setting | Development value | What it does |
|---|---|---|
| `ConnectionStrings:Default` | `Server=localhost;Port=3306;Database=notesync;User=root;Password=;` | MySQL connection |
| `Jwt:Key` | generated per local OS user | Signs tokens. **Must be set, at least 32 bytes, outside development.** |
| `Jwt:ExpiryMinutes` | `60` | Token lifetime. When it ends the user signs in again; unsaved edits stay in the browser. |
| `Cors:Origins` | `["http://localhost:4200"]` | Origins allowed to call the API |
| `Database:MigrateOnStartup` | `true` | Applies EF Core migrations at start-up |
| `Database:SeedSampleData` | `true` | Adds the sample data when the database has no users |
| `Notes:TrashRetentionDays` | `30` | Days before trashed notes are deleted for good |
| `Notes:MaxRevisionsPerNote` | `200` | Oldest versions beyond this are dropped |
| `RateLimits:AuthPerMinute` / `FlagPerMinute` | `20` / `5` | Per-IP limits for sign-in/sign-up and for public reports |

In production (`appsettings.json`) migrations and seeding are off and `Jwt:Key` is empty. The API will not start
until you give it a key, for example:

```bash
export ConnectionStrings__Default="Server=db;Port=3306;Database=notesync;User=notesync;Password=..."
export Jwt__Key="$(openssl rand -base64 48)"
export Cors__Origins__0="https://notes.example.com"
```

The frontend's API address is in `frontend/src/environments/`: `http://localhost:5080/api` in development, `/api` in
a production build (`npm run build`), which expects the API at the same origin behind a reverse proxy.

## Sample accounts

On first development startup the API generates a private signing key and four random passwords under your OS user profile. Open `%LOCALAPPDATA%\NoteSync\development.json` on Windows or the path shown by the API on other platforms. Use the matching `Demo:Admin`, `Demo:Owner`, `Demo:Editor` or `Demo:Viewer` value. Never share this file. These accounts are created only for an empty database. Existing users keep their current email and password. Keep seeding disabled in production.

| Email | Role | What to try |
|---|---|---|
| `admin@notesync.test` | Admin | `/admin`: totals, users, public and reported notes, audit log |
| `owner@notesync.test` | User | Owns "Academics" and "Final Year Project" |
| `editor@notesync.test` | User | Editor in "Final Year Project" |
| `viewer@notesync.test` | User | Viewer in "Final Year Project" (read-only) |

## Database scripts

| File | What it is |
|---|---|
| `backend/NoteSync.Api/Migrations/` | EF Core migrations. The API applies them at start-up in development. |
| `database/schema.sql` | The same migrations as one idempotent SQL script (`dotnet ef migrations script --idempotent`) |
| `database/seed.sql` | Template for sample users, workspaces, folders, notes, tags, links and versions, as `INSERT`s |

To build the database by hand instead of letting the API do it:

```bash
mysql -u root -p -e "CREATE DATABASE notesync CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
mysql -u root -p notesync < database/schema.sql
(cd backend/NoteSync.Api && dotnet run -- --prepare-seed)
mysql -u root -p notesync < database/seed.local.sql
```

Both scripts were loaded into an empty MySQL 8.0 database to check them. The result matched what the API seeds by
itself, and the full-text index answered queries.

## Features

All 23 functional requirements of the SRS are implemented. FR numbers follow the SRS.

| Area | What you can do |
|---|---|
| Accounts (FR-01, 02) | Register, sign in, change your name and password. Passwords need 8+ characters with a letter and a digit. |
| Workspaces (FR-03, 18, 19) | Create, rename, archive (read-only) and delete. Invite registered users as Editor or Viewer, change or remove them, or leave. |
| Folders (FR-04) | Nested folders: create, rename, move and delete. Deleting a folder moves its notes to the root and its subfolders up one level. |
| Notes (FR-05, 06) | Markdown editor with Write, Both (side by side) and Preview modes, autosave, `Ctrl+S`, pinning, GitHub-style tables, task lists and code blocks |
| Tags and filters (FR-07, 08) | Coloured tags per workspace. Filter by folder, tag, pinned and "edited in the last 24 h / 7 / 30 days". |
| Links (FR-09, 10, 11) | Type `[[` and pick a note. `[[Note title]]` links open the note. A missing title offers to create it. A **Links** panel shows backlinks, and the **Map** page draws every link. |
| History (FR-12, 13) | Changing the title or Markdown creates a version. Compare a saved version with the current text and restore it. |
| Sync (FR-14, 15, 16) | Version check on every save, 409 conflicts with a side-by-side choice, status badge, offline drafts in `localStorage` |
| Search (FR-17) | `Ctrl+K` anywhere. Searches titles and text in one workspace or in all you can open. Matching titles come first. |
| Sharing (FR-20) | Publish a note at `/public/:slug`. Visitors can read it without an account and report it. |
| Trash (FR-21) | Trashed notes can be restored for 30 days, then they are deleted automatically (hourly job). |
| Export (FR-22) | Download any note as `.md` or as a standalone `.html` file |
| Admin (FR-23) | Totals, suspend/reactivate users, review reported notes and unpublish them, audit log of sign-ins and sensitive actions |

## Look and layout

One menu serves the whole app. On a computer it is the blue panel on the left, which folds to icons. On a phone it
becomes a bar at the bottom. The app starts in your system's light or dark setting; change it in the account menu
(your name, bottom left) or in **Your profile**.

- **Home** opens your last note, shows which notes were edited each day this week, and lists your workspaces.
- **Notes** shows the list, the open note, and its links. Less common actions are under **⋯** next to the title.
- **Guided tour.** Each page explains itself on the first visit, with a card beside the button it talks about. The **?**
  button also answers questions such as "How do I share one note with a link?" and shows you where to press, one step
  at a time. **Start here** on Home uses the same steps.
- **Undo** follows actions such as moving a note to the trash, removing a tag, or restoring a version.

Layouts were checked at 1440, 1280, 1100, 820, 768, 390 and 320 px, in light and dark, and with very long names.

| Home | Knowledge graph |
|---|---|
| ![Home](docs/public/home.png) | ![Graph](docs/public/graph.png) |
| ![Tablet editor](docs/public/tablet.png) | ![Admin overview](docs/public/admin.png) |

## How syncing and conflicts work

1. Each note has a `VersionNumber`. The editor keeps the version it started from.
2. Edits are saved 2.5 seconds after you stop typing, or at once with `Ctrl+S`. Until the server confirms a save,
   the text is also kept in `localStorage`, so it survives a closed tab, a reload or a lost connection.
3. A save sends the version it started from. The API locks the workspace's row (`SELECT … FOR UPDATE`), so saves to
   one workspace run one at a time, and compares versions:
   - **Same version:** the text is saved, the version goes up by one, and the old text becomes a revision.
   - **Different version:** someone saved first. The API answers `409 Conflict` with the current note.
4. On a 409 the app shows both texts side by side, line by line, and keeps yours. You can **keep mine** (save yours on
   top), **take theirs**, **merge by hand** (edit a text with both versions' lines), or **decide later**. Nothing
   is lost without you choosing it, even if you reload the page first.
5. When the server cannot be reached, the badge says **Offline** and drafts wait. The app checks every 15 seconds,
   and when the server answers it sends the drafts and reloads what had failed to load.
6. Signing out first tries to save. If something still cannot be saved, it warns you before removing it from the
   browser.

The badge shows **Synced**, **Syncing**, **Conflict**, **Offline** or **Not saved** (for example, after losing edit
permission).

## API

Swagger at `/swagger` documents every endpoint and request shape. Click **Authorize** and paste the token from
`POST /api/auth/login`. All routes except register, login and public notes need a token.

| Group | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET`/`PUT /api/auth/me`, `PUT /api/auth/password` |
| Workspaces | `GET`/`POST /api/workspaces`, `GET`/`PUT`/`DELETE /api/workspaces/{id}`, `PATCH /api/workspaces/{id}/archive`, `GET /api/workspaces/{id}/folders`, `GET /api/workspaces/{id}/graph` |
| Members | `GET`/`POST /api/workspaces/{id}/members`, `PUT`/`DELETE /api/workspaces/{id}/members/{memberId}` |
| Folders | `POST /api/folders`, `PUT`/`DELETE /api/folders/{id}` |
| Tags | `GET /api/tags?workspaceId=`, `POST /api/tags`, `PUT`/`DELETE /api/tags/{id}` |
| Notes | `GET /api/notes?workspaceId=&folderId=&tagId=&pinned=&trash=&q=&updatedFrom=&updatedTo=&page=&pageSize=`, `POST /api/notes`, `GET`/`PUT`/`DELETE /api/notes/{id}`, `PATCH /api/notes/{id}/pin`, `PATCH /api/notes/{id}/publish`, `POST /api/notes/{id}/restore`, `GET /api/notes/{id}/export?format=md\|html` |
| Versions | `GET /api/notes/{id}/revisions`, `GET /api/notes/{id}/revisions/{revId}`, `POST /api/notes/{id}/revisions/{revId}/restore` |
| Public | `GET /api/public/notes/{slug}`, `POST /api/public/notes/{slug}/flag` |
| Admin | `GET /api/admin/dashboard`, `GET /api/admin/users`, `PATCH /api/admin/users/{id}/status`, `GET /api/admin/notes`, `PATCH /api/admin/notes/{id}/unpublish`, `GET /api/admin/audit-logs` |

`DELETE /api/notes/{id}` moves a note to the trash. Adding `?permanent=true` deletes a note that is already in the
trash. Errors use RFC 7807 problem details: `400` validation, `401` no or expired token, `403` not allowed in this
workspace, `404` not found (also for workspaces you are not a member of), `409` version conflict, `410` expired trash recovery period, `429` too many
requests.

## Decisions where the SRS leaves a gap

The SRS does not settle these points. The app does the following:

- **Permissions.** Owner: everything. Editor: notes, folders and tags. Viewer: read and export only. Only the owner
  manages members, publishes, archives or deletes the workspace. Members can leave. An archived workspace is read-only
  for everyone until the owner unarchives it.
- **Privacy.** Someone who is not a member gets `404` rather than `403`, so they cannot tell that a workspace exists.
- **Invitations** add a person who already has an account at once. Nobody is sent an email.
- **Duplicate titles** are allowed. A `[[link]]` goes to the oldest note with that title.
- **Links are kept up to date.** A link to a missing note starts working when a note with that title is created,
  renamed or restored. Renaming a note does not rewrite link text in other notes; those links become "missing".
  Links inside code are ignored.
- **Public notes** show links to other notes as plain text, because those notes may be private. Trashing a note
  unpublishes it.
- **Reports.** Anyone can report a public note. Admins see reported notes first and can unpublish them. The three
  columns for this (`IsFlagged`, `FlagReason`, `FlaggedAt` on `Notes`) are an addition to the SRS data model.
- **Search speed.** An extra `NoteMentions` table stores the titles each note links to, so creating or renaming a note
  does not scan every note's text. It is not in the SRS data model.
- **Suspended users** are refused from their next request, not only at their next sign-in.
- **Limits.** Titles up to 200 characters, note text up to 1,000,000 characters, 200 versions per note.
- **Extra endpoints** beyond the SRS list: `GET /api/workspaces/{id}`, workspace archive, member permission change,
  tag rename/delete, profile and password change, single-version read, admin notes and audit log.

## Tests and measured speed

See the [MySQL 8.4.8 and Chrome verification report](SRS-Review.md) for the latest measurements on the corrected build.

Install the ASP.NET Core 8 runtime for the integration tests, even if you build with a newer SDK. Check with `dotnet --list-runtimes`. Running the .NET 8 test host on .NET 10 can cause a PipeWriter error.

```bash
cd backend
NOTESYNC_TEST_DB="Server=127.0.0.1;Port=3306;User=root;Password=;" dotnet test
```

The 39 integration tests start the real API against a throw-away MySQL database. They cover authentication,
permissions per role, suspension, version conflicts (including many saves at once), revisions, links and backlinks,
folders, tags, trash and its 30-day cleanup, search, publishing and export. The last run passed 39 out of 39.

Speed was measured on a laptop with **10,008 notes** in two workspaces, with the API and MySQL on the same machine:

| Request | p95 | SRS target |
|---|---|---|
| List workspaces / list notes / open a note | 10 / 10 / 7 ms | < 250 ms |
| Create / save / rename a note | 19 / 16 / 18 ms | < 250 ms |
| Search in one workspace | 48 ms | < 400 ms |
| Search in all workspaces | 71 ms | < 400 ms |
| Link map of a workspace | 42 ms | (no target) |

The frontend was tested by scripts that click through the real app in Chrome: sign-up and sign-in, autosave, `Ctrl+S`,
`Ctrl+K`, `[[` suggestions, backlinks, tags, folders, filters, going offline and back, a conflict merged by hand,
version restore and undo, every guided tour, sharing and reporting, trash, map, settings, Viewer read-only mode, admin, and phone and
tablet sizes. Script tags and event handlers in notes did not run. These scripts are not part of the project.

## Demo walkthrough

Use the generated local credentials from the sample accounts section.

1. Sign in as `owner@notesync.test` and open **Academics**.
2. Open **Revision plan** and type. The badge goes *Syncing → Synced*. Select a link in the preview, then select
   **Links** to see which notes link here.
3. Type `[[Exam timetable]]`, select it in the preview, and create the note.
4. Press `Ctrl+K` and search for `handshake`.
5. Make a conflict. Open the same note in a private window, signed in as the owner. Save a change there, then change the
   same note in the first window. Choose **Merge by hand**.
6. Open **⋯ → Version history** and restore an older version. Open **Map**.
7. Choose **⋯ → Share a public link** and open the link in a private window.
8. Sign in as `viewer@notesync.test` (Viewer) and open **Final Year Project**. Its notes are read-only.
9. Sign in as `admin@notesync.test` and open **Admin**.

## Project layout

```
backend/
  NoteSync.sln
  NoteSync.Api/
    Controllers/       HTTP endpoints, thin
    Services/          business rules, permission checks, wiki-link parsing, revisions
    Repositories/      EF Core queries (search, workspace access, row locks)
    Entities/          EF entities;  Data/  DbContext and sample data
    DTOs/              request and response shapes with validation
    Infrastructure/    errors → problem details, current user, options
    Migrations/
  NoteSync.Tests/      integration tests against MySQL
frontend/
  src/app/core/        services, models, sync queue, Markdown rendering, diff
  src/app/components/  editor, app shell and menu, page guides, links panel, history drawer, conflict dialog, search
  src/app/pages/       one file per route
database/              schema.sql, seed.sql
start-windows.bat      starts everything on Windows
docs/                  screenshots of synthetic accounts
```
