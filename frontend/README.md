# React + Vite

## Parent task assignment (KAN-116)

After signing in as a parent, select a child and open their tasks page.
The existing Assign a New Task card contains required title, description,
category and due-date fields. Categories load from the authenticated
`GET /api/tasks/categories` endpoint and use the shared database list.
Submission calls `POST /api/tasks` with the selected child ID and session JWT.
The server sets the initial status to Not Started; parents cannot edit it.

KAN-120 shows required-field errors beside each input, marks invalid controls
with aria-invalid and connects messages with aria-describedby. Submission
focuses the first invalid field and sends no request until details are valid.
API errors/errors maps are displayed against known form fields; editing a field
clears its error while preserving other values and outstanding field errors.

The form disables submission during category loading and saving, supports
category-load retry, preserves entered values on failure and clears after
success. Changing child/session remounts the form and cancels pending requests.
KAN-127/128 load the selected child's tasks in the existing Task List card.
Tasks are grouped by due date, include title, description, category and status,
and can be filtered by status. Loading, empty, error and retry states are
included. Successful assignment reloads the list from the server. Child/session
changes discard the previous list and cancel pending requests. The current MVP
provides parent viewing; task completion and specialist views are separate work.

Run the backend with JWT_SECRET configured and start this frontend with
`npm run dev`; the existing Vite proxy forwards `/api` to port 3000.
Verify with `npm test`, `npm run build` and `npm run lint`.

## Assigner task refresh (KAN-124)

Parent task lists and specialist lists/details refresh on window focus, on
returning to a visible tab, and every 15 seconds while visible. Hidden tabs
do not start periodic requests. Only one refresh runs at a time; requests time
out after 20 seconds, and navigation/account changes abort pending requests
and remove listeners/timers. All task reads use fetch cache: no-store.

Parent task lists open on the current week, not the earliest task's due week.
Date arrows still allow historical weeks/months, and a manually selected period
is preserved on refresh. Empty periods are distinguished from an account with
no assignments.

Background refresh keeps form drafts, selected filters and the open specialist
detail. Details are resolved from the latest task list rather than a saved task
object. Status, counts and completion timestamps update from the API response;
timestamps are interpreted as UTC and displayed in the browser's local time.
Errors clear stale task records, including an open detail after revoked access,
and expose Retry Tasks. The next visible refresh also retries automatically.

The shared lifecycle is in src/useRefreshingTasks.js; parent requests continue
through useTaskData, and specialist multi-child reads use the same lifecycle.
No new API, websocket service, or UI layout is introduced. Merge KAN-125 before
KAN-124 to include the task API's no-store response header as well.

Checks: npm test, npm run lint, npm run build. Targeted browser acceptance:
`npx playwright test task-refresh.e2e.js --workers=1`. This uses three separate
synthetic parent/specialist/child sessions and verifies status refresh, saved
completion time, preservation of a parent draft and specialist search/detail.

## Child My Tasks (KAN-122)

Log in as a child using the parent's one-time code, then choose **My Tasks**.
**My Program** returns to the existing read-only calendar. The task screen
uses `GET /api/tasks/mine` and `PATCH /api/tasks/:taskId/complete` from KAN-123;
the API derives the child identity from the authenticated account.

Tasks are shown by due date, with day selection and previous/next week controls.
Choosing **I did it!** updates the card and progress only after server success.
Saving disables completion controls to prevent duplicate requests. Failed
requests leave the task pending and allow retry. Completed cards show the
saved timestamp in the browser's local time. Weekly stars use real task counts.
Awaiting approval, AI-generated notes and Start-task actions are outside this
ticket; the note shown here is static guidance, not generated AI content.

Checks: `npm test`, `npm run lint`, `npm run build`. Browser acceptance:
`npx playwright test child-tasks.e2e.js --workers=1`. Use the synthetic E2E
server; no production records are needed. Merge KAN-123 into develop before
merging the KAN-122 PR so its API dependency is available.

## Statistics acceptance (KAN-178)

Statistics now supports the SRS Week/Month toggle for parent and linked
specialist sessions. Monthly mode uses calendar-month totals, category/status
metrics, daily dates, monthly history and previous-month changes. See
[monthly statistics](../docs/monthly-statistics.md) for its API and UI contract.

Run `npm run test:e2e:statistics` to verify weekly/category statistics through
real parent, linked-specialist and code-login child sessions. Tests include
week boundaries, rounded rates, N/A versus zero percent, child isolation and
specialist unlink/relink. The standard CI `npx playwright test` command already
includes the statistics files, including daily-chart checks. See [the acceptance matrix](../docs/statistics-acceptance.md)
for setup, deterministic fixtures and report locations.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
