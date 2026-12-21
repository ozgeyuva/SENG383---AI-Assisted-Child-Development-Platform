# KAN-178 — Weekly and category statistics acceptance

These tests exercise FR-M7-01–05 using synthetic accounts and the actual
React/Vite UI, Express API and isolated in-memory SQLite E2E server. No API
response stubs, production records, migrations or new statistics table are
used. Existing Jest/Supertest and Vitest checks support the browser scenarios.

## Critical scenarios

| Scenario | Evidence |
| --- | --- |
| Owner-parent statistics screen | Select child/week; rounded rate, category counts/percentages, status overview, empty week, zero-percent week, another child, desktop/mobile layout. |
| Linked-specialist statistics screen | Same UI contract using a real specialist session and current child links; includes tasks assigned by a parent. |
| Child actions and mixed categories | Two real child UI completions and one Start; Monday/Sunday included, adjacent weeks and another child's task excluded. Parent and specialist see 2/4 = 50%, Academic 1/2 = 50%, Health 1/1 = 100%, Extracurricular 0/1 = 0%, and status counts 2/1/1. |
| Year boundary and rounding | Week 2025-12-29–2026-01-04 includes both endpoints. Health 1/8 rounds to 13%; adjacent completed tasks cannot inflate the rate. Empty categories/weeks retain N/A. |
| Negative access and revocation | Missing/bad session: 401; another parent, unlinked specialist or child role: 403 with no statistics. Foreign/nonexistent child responses match. Invalid/repeated week selections: 400. Unlink clears old specialist UI metrics; denial is not N/A; relink permits a new read. |
| Daily chart (KAN-185/186) | Parent and specialist read seven API dates. Check adjacent plotted points, gaps for no-task days, real 0% and rounded 13% points, per-day totals, empty-week navigation and responsive screenshots. |
| History and count changes (KAN-187–190) | Both roles see five chronological rates, gray history/teal selected week, an empty historical week, +3/-2/0 task-count changes, changed week/child selection and responsive screenshots. |
| Calendar-month view (KAN-191/192) | Both roles switch Week/Month, include February 29, exclude adjacent-month tasks, navigate 28/29/30/31-day months, retain the calendar anchor, render monthly panels, select children and clear revoked specialist access. |

The first two scenarios live in frontend/e2e/statistics.e2e.js. The remaining
three are in frontend/e2e/statistics-acceptance.e2e.js. Shared helpers under
frontend/e2e/helpers create fresh synthetic accounts via normal API endpoints.
Random account emails only provide isolation; task dates, counts and expected
percentages are fixed. The child-action scenario fixes the browser's Date to
the fixture week without freezing timers or changing server responses/time.
Creation/completion timestamps do not select the due week.

KAN-185 adds two role-specific daily-chart scenarios in
frontend/e2e/statistics-daily.e2e.js. KAN-189 adds two history/change scenarios in
frontend/e2e/statistics-history.e2e.js. KAN-191 adds two monthly scenarios in
frontend/e2e/statistics-monthly.e2e.js. The statistics script runs all five files.

Expected counts and rates are explicit assertions, not recomputed using the
production aggregation function. Statistics reads after the negative cases
must retain the original authorized snapshot. Browser retries are awaited by
their actual response; no fixed sleeps are used.

## Local checks

Install locked dependencies with npm ci in backend and frontend. From frontend:

```text
npx playwright install chromium
npm run test:e2e:statistics
npx playwright test --workers=1
npm run test:coverage
npm run lint
npm run build
```

From backend, run npm run test:coverage. On PowerShell systems that block npm.ps1,
use npm.cmd/npx.cmd. If browsers were installed in a custom directory, set the
existing PLAYWRIGHT_BROWSERS_PATH environment variable for the test command.

The existing Playwright config starts its own test API on port 3100 and Vite
on 5174, refuses to reuse existing servers, and runs one worker. Keep those
ports free. The E2E database is in memory and removed with the server process.
No .env changes, real credentials or manually edited database are required.

## CI and reports

.github/workflows/node.js.yml already runs all *.e2e.js files using npx
playwright test after backend/frontend coverage, lint and build jobs succeed.
Statistics files are discovered automatically, including on PRs targeting
develop. No separate duplicated statistics run is needed in the workflow.
Existing coverage gates remain at least 40% branch coverage for v0.2.

The workflow uploads backend/frontend coverage and browser HTML reports,
failure traces/screenshots and test results. Existing statistics scenarios
also capture desktop/mobile screenshots as test artifacts. Generated reports
are ignored by Git. A failure should be investigated from the original report,
not hidden by increased retries or relaxed assertions.
