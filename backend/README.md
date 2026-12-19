# Backend

## Setup

Run these commands from the backend directory:

    npm ci

## Create the local database and demo accounts

    npm run seed

The database is created at data/lumi.sqlite.

Synthetic demo accounts:

| Role | Email | Password |
|---|---|---|
| Parent | parent@example.test | Demo1234! |
| Specialist | specialist@example.test | Demo1234! |

Passwords are stored as hashes.
Running the seed again preserves existing accounts.

KAN-118 adds `003_create_tasks.sql` to the existing migration list. Database
initialization applies it automatically, including when opening an existing
database. Existing users and child profiles are preserved.

Tasks reference `children.id` through `child_id` and `users.id` through
`assigned_by`. The shared `task_categories` table contains Academic,
Extracurricular and Health, following the SRS task mockup. Task forms and
statistics should read this same list. Required task fields are title,
description, category and due_date (YYYY-MM-DD). New tasks default to
Not Started; supported statuses are Not Started, In Progress and Completed.
The nullable completed_at field is reserved for the completion flow.

The seed also creates a synthetic task for Deniz Demo and preserves its
progress on subsequent runs. Task assignment authorization belongs in the
task API: foreign keys alone do not enforce parent ownership or specialist
linkage. This migration does not implement task routes or child login mapping.

## Tests

    npm test

Tests use isolated in-memory databases.

## Run the API

From the backend directory:

    npm start

The API runs at http://127.0.0.1:3000.
Stop it with Control + C.

## Registration

POST /api/auth/register

Required fields: first_name, last_name, email, password, role.
Public registration accepts parent and specialist roles.

Responses:
- 201: User created.
- 400: Invalid or missing fields.
- 409: Email already registered.

Passwords are hashed and excluded from responses.

## Login

POST /api/auth/login

Required fields: email, password.

Responses:
- 200: Returns a JWT and user details.
- 400: Missing or invalid field types.
- 401: Incorrect email or password.

The role comes from the stored account.
JWTs expire after one hour.
Passwords and password hashes are excluded from responses.

Create a backend/.env file containing JWT_SECRET before starting the API.
Use a randomly generated secret and keep this file out of Git.

## Protected routes

JWT authentication middleware is available at src/middleware/auth.js.

Protected requests must include:

    Authorization: Bearer <token>

The middleware verifies the HS256 signature, expiration,
user ID and role claims. Missing, invalid or expired tokens
receive HTTP 401.

Verified account information is available through:
- req.auth.userId
- req.auth.role

Role and child-access authorization will be implemented separately.

## Role authorization

src/middleware/access.js provides shared role authorization.
It runs after JWT authentication and reads the current account
role from the database.

Missing accounts receive HTTP 401.
Disallowed roles receive HTTP 403.

The children API allows parents only and preserves ownership checks.

Specialist-child access and child-account mapping are not yet implemented.

## Task assignment (KAN-117)

KAN-128 adds `GET /api/tasks?childId=1` for authenticated parents and specialists.
It returns `{ "tasks": [...] }` ordered by due_date then id. Parents receive all
tasks for their own child. Specialists receive only tasks they assigned to the
selected child and must have a current link to that child. A permitted query
with no matching tasks returns an empty array. Missing or invalid childId
returns 400. Missing or invalid authentication returns 401. Inaccessible
children and accounts with the child role receive 403.

KAN-116 adds authenticated `GET /api/tasks/categories`, returning
`{ "categories": ["Academic", "Extracurricular", "Health"] }` from the shared
task_categories table. Parents and specialists can read the shared categories.

POST /api/tasks

Requires a parent or specialist JWT in the Authorization header. Parents can
assign tasks to their own children. Specialists can assign tasks to children
with a current link in `child_specialist_links`.

Example JSON request:

```json
{
  "child_id": 1,
  "title": "Read for 15 minutes",
  "description": "Read a book of your choice.",
  "category": "Academic",
  "due_date": "2026-11-08"
}
```

All five fields are required. child_id must be a positive integer identifying
a child accessible to the assigner. Text fields are trimmed. Category
must exist in task_categories; due_date must be a valid YYYY-MM-DD calendar
date. No future-only restriction is imposed on due dates.

The server derives assigned_by from the authenticated account, uses the
database default Not Started and leaves completed_at null. Client-supplied
IDs, assigner, status and timestamps cannot override these values.

Responses:
- 201: Returns `{ "task": { ... } }` containing the saved task.
- 400: Invalid or missing fields; includes error and field. KAN-121 also returns
  an errors map for all missing, blank or non-text task details in one response.
- 401: Missing, invalid or expired token, or a deleted account.
- 403: Child account, nonexistent child or a child outside the assigner's access.

Rejected requests do not create tasks. The API rechecks the stored account
role and child ownership or specialist linkage on every request. Task listing and completion are
separate work items.

## Assigner task status (KAN-125)

Reuse `GET /api/tasks?childId=<id>` with the existing parent/specialist JWT.
Every response includes the current persisted `status` and `completed_at`
(null until completion). No new status endpoint or database table is required.
Task list responses use `Cache-Control: no-store` so clients do not retain
child records or stale status responses in HTTP caches.

The owning parent sees every task for that child. A currently linked specialist
sees only tasks they assigned. After the child completes a task, the same
authorized session can read its new status and original completion timestamp.
Unlinking the specialist revokes subsequent reads, including requests carrying
an old ETag. Stored roles and account existence are rechecked on every request.

Run `npm test -- --runTestsByPath tests/tasks.assigner-status.test.js` from
backend. These API tests create assignments, complete them through the child
endpoint, reread using the original assigner session, and exercise unlink and
unauthorized access. Automatic UI refresh is covered separately by KAN-124.

## Child task API (KAN-123)

Both endpoints require a valid JWT and a current stored Child role. The server
derives the child profile from users/child_accounts on every request; request
body, query parameters and client-supplied JWT childId values cannot override
that mapping. Accounts without a child mapping cannot access these endpoints.

- `GET /api/tasks/mine`: returns 200 with `{ tasks }`, containing only that
  child's tasks from all assigners, ordered by due date then ID. An empty list
  is valid. No child ID parameter is required.
- `PATCH /api/tasks/:taskId/complete`: returns 200 with `{ task }`. No request
  body is required. The server sets Completed and completed_at through the
  shared KAN-126 completeTaskForChild helper. It accepts completion from Not
  Started or In Progress and preserves the first timestamp on repeated requests.
  Mapping lookup and update run in one SQLite immediate transaction.
- Invalid task IDs return 400. A missing, invalid or expired JWT, or deleted
  account, returns 401. Parent/specialist roles, unmapped children, and tasks
  belonging to another child return 403. A nonexistent task returns the same
  403 response as another child's task, without disclosing its existence.

Parent/specialist task assignment and listing remain unchanged. Their existing
GET response already includes the saved completion status/time. Start-task
transitions (KAN-130), the child UI (KAN-122) and automatic assigner refresh
(KAN-124) are separate tasks.

Run `npm test -- --runTestsByPath tests/tasks.child.test.js
tests/tasks.database.test.js tests/tasks.routes.test.js` as one command from
backend, or run `npm test` for the full backend suite. Tests use synthetic
in-memory databases.
## Child code login (SRS FR-M1-10–13)

The parent selects a child, opens **Access Permission**, and uses **Generate
child login code** in the child-account card. The child chooses **Child log in**
on the login screen and enters the eight-character code. No child email or
password is required. Child task completion remains a separate M4 feature.

- `POST /api/children/:childId/login-code`: owner-parent JWT required.
  Returns 201 with `{ code, expiresAt }`; inaccessible profiles return 403.
- `POST /api/auth/child-login`: accepts `{ code }`; returns the existing
  `{ token, user }` session contract with Child role and childId. Invalid,
  expired, replaced and used codes all return the same 401 message.
- Codes expire after ten minutes. Generating a new code revokes the previous
  unused code. Redemption, account linking and code consumption are atomic.
  Existing child accounts are reused; otherwise an internal account with a
  random, undisclosed password and reserved .invalid email is created to reuse
  the current users/child_accounts/JWT authorization model.
- Only an HMAC digest is stored, keyed by JWT_SECRET; raw codes are returned
  once to the parent with Cache-Control: no-store. Codes are not logged.
  Changing JWT_SECRET also invalidates outstanding codes.
- Five consecutive failed code attempts block the client IP for ten minutes.
  A successful login resets the counter. Persistent SQLite counters survive
  application restarts. A 429 includes Retry-After in seconds.
- Client identity uses Express req.ip with the existing default trust-proxy
  setting (false), so arbitrary X-Forwarded-For cannot bypass the limit.
  A future reverse-proxy deployment must explicitly configure its trusted proxy
  addresses before relying on per-client limits.

Migration 011 adds code and attempt storage through createDatabase. The normal
server startup applies it; do not manually edit an existing database. Public
child registration remains disabled and parent/specialist login is unchanged.

Checks: backend `npm test`; frontend `npm test`, `npm run lint`,
`npm run build`; browser acceptance:
`npx playwright test child-code-login.e2e.js --workers=1` from frontend.

## Child task API (KAN-123)

Both endpoints require a valid JWT and a current stored Child role. The server
derives the child profile from users/child_accounts on every request; request
body, query parameters and client-supplied JWT childId values cannot override
that mapping. Accounts without a child mapping cannot access these endpoints.

- `GET /api/tasks/mine`: returns 200 with `{ tasks }`, containing only that
  child's tasks from all assigners, ordered by due date then ID. An empty list
  is valid. No child ID parameter is required.
- `PATCH /api/tasks/:taskId/complete`: returns 200 with `{ task }`. No request
  body is required. The server sets Completed and completed_at through the
  shared KAN-126 completeTaskForChild helper. It accepts completion from Not
  Started or In Progress and preserves the first timestamp on repeated requests.
  Mapping lookup and update run in one SQLite immediate transaction.
- Invalid task IDs return 400. A missing, invalid or expired JWT, or deleted
  account, returns 401. Parent/specialist roles, unmapped children, and tasks
  belonging to another child return 403. A nonexistent task returns the same
  403 response as another child's task, without disclosing its existence.

Parent/specialist task assignment and listing remain unchanged. Their existing
GET response already includes the saved completion status/time. Start-task
transitions (KAN-130), the child UI (KAN-122) and automatic assigner refresh
(KAN-124) are separate tasks. Child-code login remains its own feature branch
until merged into develop.

Run `npm test -- --runTestsByPath tests/tasks.child.test.js
tests/tasks.database.test.js tests/tasks.routes.test.js` as one command from
backend, or run `npm test` for the full backend suite. Tests use synthetic
in-memory databases.
## AI Summary Integration (KAN-196)

Lumi supports Google Gemini and a deterministic mock provider
for weekly AI-generated summaries.

### Mock mode

Mock mode is enabled by default and requires no API credentials.

    AI_PROVIDER=mock

### Gemini mode

Add the following environment variables to backend/.env
and replace the placeholder values.

    AI_PROVIDER=gemini
    GEMINI_API_KEY=your_api_key
    GEMINI_MODEL=your_supported_gemini_model

Restart the backend after changing the configuration.

### Privacy and safety

- Only authorized records are processed.
- Gemini receives aggregated activity counts.
- Personal identifiers and raw observation texts are excluded.
- Generated facts are validated against available records.
- AI-generated summaries require human review.
- API credentials must never be committed to GitHub.

### Testing

Run npm test from the backend directory.
Gemini integration tests use simulated API responses.
