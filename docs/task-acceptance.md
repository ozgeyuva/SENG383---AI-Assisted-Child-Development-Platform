# KAN-119 — Task acceptance and CI

This ticket verifies FR-M4-01 and the critical M4 lifecycle without changing
the assignment/completion APIs or the SRS interface.

## Acceptance coverage

| Scenario | Evidence |
| --- | --- |
| Parent assigns title, description, category and due date through the form | task-acceptance.e2e.js, parent flow |
| Linked specialist assigns through New Entry | task-acceptance.e2e.js, specialist flow |
| Required fields are validated and initial state is Not Started with no completion time | Both form flows plus the negative API scenario |
| Parent generates a code; child uses the code to log in | Both form flows use the parent and child interfaces |
| Child sees the own task and chooses I did it! | Both form flows |
| Parent/specialist sees Completed and its saved completion time | Parent list and open specialist detail, separate browser contexts |
| Reloading/reopening keeps the completed state | Both form flows sign back into the parent screen |
| Other parent/child cannot access or complete the task | Negative API and child UI scenario |
| Missing JWT and missing required fields are rejected | Negative scenario: 401 and 400 |
| Unlink revokes the existing specialist session and blocks new assignments | Negative scenario: 403; parent retains records |
| Rejected requests leave other children's records unchanged | Before/after API snapshots in the negative scenario |
| Historical tasks do not hide the current week; refresh preserves drafts/search | Existing task-refresh.e2e.js regression |
| One-time code cannot be reused | Existing child-code-login.e2e.js |

The new file is frontend/e2e/task-acceptance.e2e.js. Existing child-tasks,
task-refresh and child-code-login tests are retained and reused. Every new
acceptance flow creates unique synthetic accounts and child profiles; tests
do not depend on a shared real parent's records or manual account setup.

## Local commands (PowerShell)

From the repository root:

    npm.cmd --prefix backend ci
    npm.cmd --prefix frontend ci
    npm.cmd --prefix backend run test:coverage
    npm.cmd --prefix frontend run test:coverage
    npm.cmd --prefix frontend run lint
    npm.cmd --prefix frontend run build

Then from frontend:

    npx.cmd playwright install chromium
    npm.cmd run test:e2e:tasks

For all modules' current browser tests:

    npx.cmd playwright test

Playwright starts the synthetic backend/e2e-server.js at 127.0.0.1:3100 and
Vite at 127.0.0.1:5174. Both ports must be free; reuseExistingServer=false
prevents accidentally testing a stale server. It uses an in-memory SQLite
database, temporary uploads, mock AI and test-only JWT secrets. The real
backend/data/lumi.sqlite database is not used. No cloud AI credentials are
needed. Failed runs retain a screenshot and trace; the HTML report is in
frontend/playwright-report. Browser tests use one worker locally and in CI
because older acceptance files share seed accounts and one API process.

## CI gates

.github/workflows/node.js.yml runs on pushes and PRs targeting develop/main:

1. Backend Jest + Supertest + SQLite tests, with branch coverage reporting.
2. Frontend Vitest coverage, ESLint and Vite production build.
3. All existing Playwright acceptance flows after both unit-test jobs succeed.

Coverage is uploaded for both layers. Browser reports, screenshots and traces
are uploaded even when a browser test fails. Generated coverage/report folders
are ignored by Git and ESLint.

The branch coverage floor is 40% for each layer, matching the v0.2 minimum.
At v1.0 the floor must be raised to at least 60% and every M1–M8 module must
have an accepted E2E flow; this task does not certify unfinished modules or a
release. Vitest uses the matching @vitest/coverage-v8 development dependency;
the existing lockfile versions of application/build tools are retained.

## Branch integration

KAN-119 includes the KAN-125 and KAN-124 dependencies for local validation.
Merge those PRs into develop before merging the KAN-119 PR. This ticket does
not merge or publish any remote branch automatically.

## Validation recorded locally

- Backend: 491 tests; branch coverage 81.55%.
- Frontend: 292 tests; branch coverage 81.94%.
- Lint and production build passed.
- All 14 browser acceptance tests passed together, including the three new
  parent-form, specialist-form and negative-access scenarios.

The validation used the same synthetic API and Vite endpoints as the standard
Playwright setup, started separately to avoid Windows subprocess teardown
delays. GitHub Actions uses the checked-in Playwright webServer configuration.

Dependency note: npm audit reports 2 critical and 4 moderate advisories in
existing locked development-tool dependencies. The affected Vite, cross-spawn,
ESLint, config-array, minimatch and semver versions are unchanged by this
ticket; dependency remediation is separate from the passing test/coverage gates.

GitHub-hosted CI itself can only be confirmed after the branch is pushed and
a qualifying PR/push triggers the workflow.
