# Lumi · Software Design Document (SDD)

**Golden Trio** · SENG 383 Software Project III · Fall 2026

**Final design revision** · 30 December 2026 · [Integrated application at 38886a8](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/commit/38886a8e31632d994c835ddde73ccb61c285f221)

[Requirements](SRS.md) · [Project plan and release evidence](PMP.md) · [Backend setup](../backend/README.md)

## 1. Architecture Overview

Lumi is a local web application for coordinating a child's activities across a family and linked specialists. The React client manages navigation, forms and the selected child. Express determines what the authenticated person can read or change. SQLite holds the application records. Uploaded files live separately on disk.

```mermaid
flowchart LR
    UI["React / Vite"] -->|HTTP /api| API["Express routers"]
    API --> Auth["JWT, roles and child access"]
    Auth --> DB[("SQLite")]
    API -->|Validated operations| DB
    API -->|Authorized upload or read| Files["Local document storage"]
    API -->|Visible weekly records| AI["AI adapter"]
    AI --> Mock["Deterministic mock"]
    AI -->|Derived facts and eligible options| Gemini["Gemini"]
```

The [application entry point](../backend/src/app.js) mounts nine routers. Adult sign-in verifies a bcrypt password. Child sign-in exchanges a short-lived code for a child session. Protected requests carry a bearer token. The server resolves ownership, current links and document grants for the requested resource. Selecting a profile in the browser grants no access by itself.

The [provider factory](../backend/src/ai/providers.js) separates the live adapter from the mock used by the [E2E server](../backend/e2e-server.js). Provider credentials stay on the server. A successful browser run in mock mode verifies the application workflow. A live request is a separate integration check.

[Original architecture sketch](img/sdd-architecture.png) · [CI workflow](../.github/workflows/node.js.yml)

## 2. Module Design

Each FR range refers to the corresponding module in the SRS. The linked Playwright scenarios are examples of verification. They do not establish full coverage of every requirement.

| Module and FR range | Client entry points | Server responsibility | Browser evidence |
|---|---|---|---|
| M1 · FR-M1-01–13 | LoginForm, RegisterForm, ChildForm, ChildCodeLogin | [Authentication](../backend/src/routes/auth.js), [profiles and login codes](../backend/src/routes/children.js) | [Adult login](../frontend/e2e/login.e2e.js), [child code](../frontend/e2e/child-code-login.e2e.js), [profile](../frontend/e2e/child-profile.e2e.js) |
| M2 · FR-M2-01–05 | LinkedSpecialists, SpecialistLinkForm, SpecialistDashboard | [Manage links](../backend/src/db/childSpecialistLinks.js) and [list accessible children](../backend/src/routes/specialists.js) | [Link and unlink](../frontend/e2e/specialist-link-unlink.e2e.js) |
| M3 · FR-M3-01–06 | ChildSchedule, WeeklyCalendar, UpcomingEvents | [Create events and read weekly or upcoming activities](../backend/src/routes/event.js) | [Calendar](../frontend/e2e/calendar.e2e.js) |
| M4 · FR-M4-01–07 | TaskForm, AssignedTasks, ChildMyTasks | [Validate assignments and handle child progress](../backend/src/routes/tasks.js) | [Assignment](../frontend/e2e/task-acceptance.e2e.js), [child actions](../frontend/e2e/child-tasks.e2e.js), [refresh](../frontend/e2e/task-refresh.e2e.js) |
| M5 · FR-M5-01–06 | Observations | [Filter entries and restrict editing to the linked author](../backend/src/routes/observations.js) | [Observations](../frontend/e2e/observations.e2e.js) |
| M6 · FR-M6-01–11 | DocumentsPage, DocumentPermissions | [Validate uploads and authorize reads and sharing](../backend/src/routes/documents.js) | [Documents](../frontend/e2e/documents.e2e.js) |
| M7 · FR-M7-01–09 | StatisticsPage, CategoryCompletion, DailyCompletionChart | [Aggregate tasks by period, status and category](../backend/src/routes/statistics.js) | [Weekly](../frontend/e2e/statistics-acceptance.e2e.js), [daily](../frontend/e2e/statistics-daily.e2e.js), [history](../frontend/e2e/statistics-history.e2e.js), [monthly](../frontend/e2e/statistics-monthly.e2e.js) |
| M8 · FR-M8-01–10 | AiSummary, AiSummaryFeedback, AiSuggestionCards, AiTaskReview | [Generate scoped summaries, record feedback and dismiss suggestions](../backend/src/routes/ai.js) | [Roles and dismissal](../frontend/e2e/ai.e2e.js), [reviewed task](../frontend/e2e/ai-task-review.e2e.js) |

### Scope across modules

A parent manages owned profiles. A specialist needs a current link. A child can read their own calendar and update their own tasks. M4 limits a specialist's task list to their own assignments. M8 applies that same limit to task sources. M7 reports aggregate progress across assigners for the accessible child. An aggregate count therefore can exceed the specialist's personal task list.

## 3. Data Model

The [SQL migrations](../backend/src/db/migrations) 001–013 define 16 tables. This diagram shows logical relationships. The migration files specify column types, keys, indexes and deletion rules. The login attempt counter is independent of a child profile.

```mermaid
erDiagram
    users ||--o{ children : owns
    users ||--o| child_accounts : authenticates
    children ||--o| child_accounts : maps
    children ||--o{ child_login_codes : receives
    child_login_attempts {
        TEXT client_hash PK
        INTEGER failures
        INTEGER blocked_until
    }
    children ||--o{ child_specialist_links : has
    users ||--o{ child_specialist_links : specialist
    children ||--o{ events : schedules
    children ||--o{ tasks : receives
    users ||--o{ tasks : assigns
    task_categories ||--o{ tasks : classifies
    children ||--o{ observations : concerns
    users ||--o{ observations : writes
    children ||--o{ documents : concerns
    users ||--o{ documents : uploads
    documents ||--o| document_sharing_settings : configures
    documents ||--o{ document_specialist_permissions : grants
    users ||--o{ document_specialist_permissions : receives
    children ||--o{ ai_summaries : concerns
    users ||--o{ ai_summaries : requests
    ai_summaries ||--o| ai_feedback : receives
    users ||--o{ ai_feedback : rates
    children ||--o{ ai_suggestion_dismissals : concerns
    users ||--o{ ai_suggestion_dismissals : dismisses
```

| Record group | Invariant and design consequence |
|---|---|
| Identity | A child account maps a login identity to a profile. Issuing a new code revokes the previous active code. Only a digest is stored. |
| Tasks | The server derives `assigned_by` from the session. A repeated completion preserves the original completion timestamp. Statistics group work by due date. |
| Documents | SQLite stores metadata and sharing rules. A generated storage key locates the file under `backend/data/uploads`. A backup needs both metadata and file contents. |
| Summaries | Each stored summary records its requester, audience, child, week, text and source references in `sources_json`. Feedback belongs to the requester and summary. |
| Dismissals | The combination of user, child, Monday and suggestion ID prevents duplicate dismissals and keeps other weeks independent. |

[Original data model sketch](img/sdd-datamodel.png) · [Database initialization](../backend/src/db/database.js)

## 4. API / Interfaces

All paths below are relative to `/api`. The three authentication operations are public. Other routes require a bearer token. Request bodies use JSON except for multipart file uploads. Dates use `YYYY-MM-DD`. Weekly requests start on Monday and include Sunday.

| Method | Path | Contract |
|---|---|---|
| POST | `/auth/register` | Register a parent or specialist. |
| POST | `/auth/login` | Verify adult credentials and issue a session token. |
| POST | `/auth/child-login` | Redeem a one-time code. |
| GET, POST | `/children` | List or create profiles for the signed-in parent. |
| GET | `/children/:childId` | Read an authorized profile. |
| POST | `/children/:childId/login-code` | Owner issues a replacement code. |
| GET, POST | `/children/:childId/specialists` | Owner lists links or adds a registered specialist by email. |
| DELETE | `/children/:childId/specialists/:specialistId` | Remove the link and obsolete document grants. |
| GET | `/specialists/me/children` | List currently linked children. |
| GET | `/specialists/me/children/:childId` | Retrieve a linked profile. |
| GET | `/events` | Supply `childId` and `weekStart`. The UI renders all seven days, including empty days. |
| GET | `/events/upcoming` | Supply `childId`. The server uses Europe/Istanbul time and chronological order. |
| POST | `/events` | Authorized adult supplies `child_id`, `title`, `event_date`, `event_time` and `category`. |
| GET | `/tasks` | Filter by `childId` and apply the adult's assignment scope. |
| POST | `/tasks` | Validate child access, title, description, category and due date. |
| GET | `/tasks/assigned` | Specialist searches their own assignments using optional `search`. |
| GET | `/tasks/categories` | Return the category choices for adults. |
| GET | `/tasks/mine` | Resolve the child from the account mapping. |
| PATCH | `/tasks/:taskId/start` | Move an owned task to In Progress. A completed task returns 409. |
| PATCH | `/tasks/:taskId/complete` | Complete an owned task from Not Started or In Progress. |
| GET | `/observations` | Supply `childId` and optional `from`, `to`, `area` and `authorType`. |
| POST | `/observations` | A linked specialist creates an entry. |
| PATCH | `/observations/:id` | The linked author edits an entry and the server marks it as edited. |
| GET, POST | `/children/:childId/documents` | List visible documents by `search` and `category` or upload a file. |
| GET | `/children/:childId/documents/:documentId/view` | Check current access and serve inline content. |
| GET | `/children/:childId/documents/:documentId/download` | Check current access and serve an attachment. |
| GET, PUT | `/children/:childId/documents/:documentId/permissions` | Owner reads or updates specialist access. |
| GET | `/statistics/weekly` | Supply `childId` and `weekStart`. |
| GET | `/statistics/monthly` | Supply `childId` and `month`. Completion is the rounded percentage of completed tasks, or null for an empty period. |
| POST | `/ai/summaries` | Supply `child_id` and `week_start` to generate an adult summary. |
| POST | `/ai/summaries/:summaryId/feedback` | The requester submits a `helpful` or `incorrect` rating after source access is rechecked. |
| POST | `/ai/suggestions/dismiss` | Parent supplies `child_id`, `week_start` and `suggestion_id`. Repeating a dismissal is safe. |

## 5. Critical Flows

These three walkthroughs document cross-module behavior in the integrated implementation. Each has a separate failure path that a reviewer can exercise with synthetic data.

### 5.1 Parent issues a code and a child completes a task · M1, M3, M4, M7

```mermaid
sequenceDiagram
    actor P as Parent
    participant API as Express
    participant DB as SQLite
    actor C as Child
    P->>API: Request a login code for an owned profile
    API->>DB: Revoke the old code and store a digest with expiry
    API-->>P: Return the new one-time code
    C->>API: Submit the code
    API->>DB: Validate and consume code, resolve child account
    API-->>C: Issue child session
    C->>API: Read calendar and own tasks
    C->>API: Complete an assigned task
    API->>DB: Check ownership and record completion
    P->>API: Refresh tasks and weekly statistics
    API-->>P: Return progress for the selected period
```

The [code service](../backend/src/db/childLoginCodes.js) issues an eight-character code valid for ten minutes. A consumed, expired or replaced code cannot start a second session. Five failed attempts trigger a ten-minute block for that client. A blocked request returns 429. The calendar is read-only for children.

### 5.2 A parent changes access to a document · M2, M6

```mermaid
sequenceDiagram
    actor P as Parent
    participant API as Express
    participant DB as SQLite
    actor S as Specialist
    P->>API: Link a registered specialist
    API->>DB: Store the child and specialist pair
    P->>API: Upload a document and select permissions
    API->>DB: Record metadata and sharing settings
    S->>API: Request the document
    API->>DB: Check link and document grants
    API-->>S: Serve the authorized file
    P->>API: Unlink the specialist
    API->>DB: Remove link and stale grants
    S->>API: Reuse the previous download URL
    API->>DB: Check current access again
    API-->>S: Deny access
```

Uploads accept PDF, JPEG and PNG files up to 10 MiB. The server checks extension, media type and signature. The [access rules](../backend/src/db/documentAccess.js) allow the owner and, by default, all linked specialists. Once explicit sharing is configured, linked specialists need an individual grant or uploader status. Unlinking also removes the uploader's access through that link. Children have no document access.

### 5.3 An adult generates a summary and a parent reviews a task · M3–M6, M8

```mermaid
sequenceDiagram
    actor A as Adult
    participant API as AI route
    participant DB as SQLite
    participant AI as Provider
    participant M4 as Task route
    A->>API: Select child and Monday
    API->>DB: Check access and collect visible records
    alt No visible records
        API-->>A: Return no_records
    else Records available
        API->>AI: Request a summary for this audience
        AI-->>API: Return candidate output
        API->>DB: Recheck access and compare source records
        alt Access lost or records changed
            API-->>A: Reject stale result with 403 or 409
        else Valid result and unchanged sources
            API->>DB: Store summary and source references
            API-->>A: Show text, sources and eligible cards
            opt Parent selects Apply and confirms the reviewed draft
                A->>M4: Submit a task
                M4->>DB: Validate and save assignment
                M4-->>A: Return created task
            end
        end
    end
```

1. The [record collector](../backend/src/ai/records.js) selects events by scheduled date, tasks by due date, observations by date and visible documents by upload date. Only parents receive suggestions.
2. The [Gemini adapter](../backend/src/ai/gemini.js) builds count-based statements and supplies eligible cards. Gemini selects fact keys and up to three suggestion IDs. The server reconstructs the text from known facts. Original titles, observation notes and uploaded file contents stay out of the Gemini request. This explains why a summary can be short even when the source records contain detailed notes.
3. A provider failure, timeout or invalid response produces a 502 error with a retry path. A successful HTTP response from Gemini still needs to pass validation. Changes in [#120](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/120) address this distinction. The access and source checks in [#123](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/123) protect against changes during generation.
4. The reader reviews the linked sources and can rate the summary. Feedback is limited to the original requester with current access. The UI explains that the summary is informational and requires human review.
5. [Apply](../frontend/src/AiTaskReview.jsx) opens an editable draft. Cancel leaves tasks unchanged. Only confirmation invokes M4 ([#133](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/133)). Dismiss persists the choice for this parent, child and week. The Save control has no connected persistence action in this snapshot.

## 6. User Interface

These figures are design references from the [SRS](SRS.md). The implementation and verification links in section 2 identify the delivered behavior.

| Module | Design references | Interaction to check |
|---|---|---|
| M1 | [Registration](img/figure-01.png), [login](img/figure-02.png) | Adult credentials and child code lead to role-specific views. |
| M2 | [Linked specialists](img/figure-03.png), [my children](img/figure-04.png) | Removing a link changes the specialist's accessible profiles. |
| M3 | [Parent calendar](img/figure-05.png), [child calendar](img/figure-06.png) | Creating an event refreshes upcoming activities. Empty days remain visible. |
| M4 | [Parent tasks](img/figure-07.png), [child tasks](img/figure-08.png), [assigned tasks](img/figure-09.png), [detail](img/figure-10.png) | Child progress appears in the assigner's refreshed view. |
| M5 | [Expert inputs](img/figure-11.png), [new entry](img/figure-12.png) | The linked author can edit an observation. |
| M6 | [Documents](img/figure-13.png) | Listing, preview and download respect current sharing settings. |
| M7 | [Statistics](img/figure-14.png) | Distinguish an empty period from a period with zero completed tasks. |
| M8 | [Dashboard](img/figure-15.png), [expert inputs](img/figure-16.png) | Review sources and feedback, then test Apply, cancel and Dismiss as a parent. |

## 7. Change Log

| Date | Change | Attribution or evidence |
|---|---|---|
| 27 Oct 2026 | Initial software design document. | Golden Trio |
| 28 Oct 2026 | Added the data model. | Golden Trio |
| 31 Oct 2026 | Applied the course template and linked UI figures. | Golden Trio |
| 19 Dec 2026 | Documented Gemini integration. | [aa0a51a](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/commit/aa0a51a) |
| 30 Dec 2026 | Reconciled modules, data model, interfaces, diagrams and browser scenarios with the integrated application. | [Integration PR](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/134) |
