# NoteSync SRS review

The README feature table maps FR-01 through FR-23 to the application. This review distinguishes code coverage from runtime verification.

| Requirements | Evidence |
|---|---|
| FR-01 to FR-04, FR-18 and FR-19 | AccessTests and OrganizationTests exercise registration, sign-in, permissions, membership, archive restrictions and folder hierarchy. |
| FR-05 to FR-11 and FR-17 | NoteTests and OrganizationTests exercise note operations, tags, filters, full-text search, workspace isolation, wiki links, backlinks and graph data. Chrome rendered headings, lists, links, tables and fenced code. |
| FR-12 to FR-16 | NoteTests exercise snapshots, restore, revision limits and competing saves. Chrome recovered an offline draft on reconnection and kept the selected text after an HTTP 409 conflict. |
| FR-20 to FR-23 | Tests cover publishing, sanitization, reporting, unpublishing, trash, exports and admin access. The dashboard includes storage and audit data. |

## Changes

- Restore now returns HTTP 410 when the recovery period expires, including the interval before hourly cleanup. The retention test covers both a 31-day and a 29-day deletion.
- Reporting a public note now checks the same slug during the database update so a replaced public link cannot inherit a stale report.
- The walkthrough now uses the seeded Viewer account. The revision description and test runtime instructions were corrected.


- Corrected query binding for revision history, public notes and audit logs. The original parameter name conflicted with the page query field. Added tests for all three endpoints.
- Hid Restore when the 30-day deadline has passed and cleanup has yet to run.

## MySQL 8 and browser verification

The Angular production build and .NET build succeeded. All 39 integration tests passed on ASP.NET Core 8.0.34 and Oracle MySQL Community Server 8.4.8. EF migrations and startup seeding ran on an isolated database. A separate import of database/schema.sql and database/seed.sql produced 4 accounts, 8 notes and 10 links. Swagger displayed 44 operations and its authorization control.

| SRS | Local Chrome checks |
|---|---|
| FR-01–02 | Registered, signed in, changed profile name and password, signed out, checked protected routes. |
| FR-03–04 | Created, renamed, archived, reactivated and deleted a workspace. Created a nested folder, renamed, moved and deleted folders. Checked a note’s folder after reload. |
| FR-05–08 | Created, edited, pinned and tagged notes, checked live preview, combined date and tag filters and checked pinned results. |
| FR-09–11 | Saved wiki links, checked inbound and outbound lists, zoomed the graph and opened a node. |
| FR-12–16 | Selected and restored a previous version. Saved conflicting edits in separate sessions and chose Keep mine. Simulated offline editing, reconnected and reloaded to verify persistence. |
| FR-17–19 | Used Ctrl+K, searched notes, invited and removed a collaborator. Checked editor saves, viewer export and denied access to another workspace. |
| FR-20–23 | Opened a public link anonymously, reported it, removed it through admin and confirmed HTTP 404. Restored and permanently deleted test notes. Checked expired trash, Markdown and HTML downloads, account search, suspension, reactivation and audit pagination. |

The editor had no horizontal document overflow at [768px](docs/public/tablet.png) and [1280px](docs/public/desktop.png). The browser checks used headless Chrome and a local same-origin proxy for the production build. They cover the listed paths. Other browsers, physical devices, all alternative conflict choices and distributed load were not tested.

## Performance on the corrected build

One sequential client made localhost HTTP requests against the .NET 8 Debug build. There were 10,000 stored notes at baseline, with one temporary note created and removed per cycle. Most notes had about 500 characters. The search term cloudsync occurred in about 10% of generated notes. Five warm-up cycles preceded 50 measured cycles. The p95 is the 48th sorted time, including reading the response body. All values are milliseconds.

| Operation | Median | p95 | Max | SRS limit |
|---|---:|---:|---:|---:|
| List workspaces | 11.3 | 13.8 | 14.6 | 250 |
| List notes | 15.9 | 19.2 | 24.0 | 250 |
| Create | 26.3 | 35.1 | 39.4 | 250 |
| Read | 13.3 | 17.7 | 18.9 | 250 |
| Update | 28.0 | 39.8 | 44.3 | 250 |
| Trash | 18.0 | 23.5 | 26.8 | 250 |
| Permanent delete | 19.4 | 25.3 | 70.0 | 250 |
| Workspace search | 30.0 | 33.7 | 38.5 | 400 |
| All accessible workspaces | 29.7 | 33.4 | 48.5 | 400 |

These measurements supersede the earlier sample figures in the README for this machine. Network latency, note sizes, indexing and concurrent users can affect deployment results.

## Follow-up Chrome verification with separate accounts

Chrome 159 ran against the production frontend and a disposable MySQL 8.4.8 database. No personal notes were used.

- Editor created and saved a note, folder and tag. Viewer could read, search and export both formats. Neither role could publish, manage members or access the admin dashboard.
- The offline edit stayed in browser storage until reconnection. An independent owner session saw the synchronized text. A concurrent owner edit triggered HTTP 409, and the merged revision survived reload.
- Admin metrics, account search, suspension, reactivation, activity logs, publication reports and takedown were exercised. The revoked public URL returned 404.
- Profile now requests the current account on entry so a suspended session receives 401 and returns to sign-in. Chrome confirmed reactivation allowed a fresh login.
- Permission changes propagate during the visible workspace refresh or when returning to the tab. Chrome verified promotion, downgrade, removal and blocked re-entry. An open revoked workspace now closes instead of leaving stale snippets in the sidebar. A missing note triggers an access check before the UI assumes it was deleted.

These are online refresh checks. A disconnected device cannot discover server-side access changes until it reconnects.
