# KAN-130 — Child task status transitions

The existing Express task router, JWT/role middleware, child_accounts mapping
and SQLite tasks table are reused. No new status values or migration is needed.

## API contract

PATCH /api/tasks/:taskId/start requires the current Child role and an own task.
No body is required. The server derives the child ID from the authenticated
account; body fields cannot choose another child, assigner, status or timestamp.

| Current state | Start action | Complete action |
| --- | --- | --- |
| Not Started | 200 → In Progress | 200 → Completed |
| In Progress | 200, unchanged | 200 → Completed |
| Completed | 409, unchanged | 200, original completion time preserved |

Direct Not Started → Completed remains valid because FR-M4-03 is Must while
the optional Start step is introduced by FR-M4-06 (Should). Completing does
not require an artificial Start request first.

Start returns { task } with status In Progress and completed_at null.
Completion continues through PATCH /api/tasks/:taskId/complete and the KAN-126
helper, setting the completion time once. Reverse transitions and reopening a
completed task are not exposed.

## Access and atomicity

- Missing/invalid/expired tokens or deleted accounts: 401.
- Parent/specialist roles or a child without a profile mapping: 403.
- Another child's task or a nonexistent task: identical 403 response, even
  when the foreign task is already Completed.
- Invalid/non-positive/unsafe-integer task ID: 400.
- An owned Completed task submitted to Start: 409.

The owner/status lookup and conditional start update run in one immediate
SQLite transaction. The DB helper also limits its UPDATE to Not Started or
In Progress, so a completed task cannot be changed even when called directly.
Concurrent start/complete requests cannot regress the final Completed state.
After a successful Start, existing authorized parent/specialist/child GET
responses expose In Progress. UI refresh remains KAN-124.

## Verification and UI scope

From backend:

    npm.cmd test -- --runTestsByPath tests/tasks.transitions.test.js
    npm.cmd run test:coverage

The tests cover a real one-time-code login session, the full status chain,
retries, protected timestamps, invalid IDs, authentication and ownership
failures, role/mapping changes, concurrent requests and an atomic-write failure.

This ticket implements the backend contract. KAN-129 will add the child's
Start task button and its loading/error handling to the existing SRS screen.
Until then, the current I did it! button still completes a task directly.
