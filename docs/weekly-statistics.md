# M7 weekly statistics API

KAN-174 introduces GET /api/statistics/weekly?childId=1&weekStart=2026-12-14.
Use the existing Bearer JWT. The shared middleware reads the current account
role; only an owner parent or currently linked specialist may access a child.
Child accounts are rejected. An inaccessible or nonexistent child returns the
same 403 response. Unlinking and changes to ownership/roles apply on the next
request. Client-supplied identity or role fields cannot grant access.

childId must be a positive safe integer. weekStart is required and must be a
real Monday in YYYY-MM-DD format. The week includes Monday through Sunday,
using date-only UTC arithmetic without local-time/DST conversions. Calendar
years are 0001–9999 and the entire week must fit this range. Invalid or repeated
parameters return 400 with a field name; missing/invalid/expired sessions and
missing accounts return 401. Disallowed stored roles return 403.

The response is { statistics: { childId, weekStart, weekEnd, totalTasks,
completedTasks, completionRate } }. weekEnd is the inclusive Sunday. Responses use no-store.
Authorization and the protected read run in one SQLite transaction.

M7 describes statistics for an accessible child, across all of that child's
assigners. This differs from M4's specialist Assigned Tasks list, which contains
only that specialist's assignments. Statistics do not disclose task bodies.

No migration, new statistics table, new dependency or environment variable is
needed. Restart the backend normally with npm.cmd start from backend after
updating. The statistics UI is KAN-173/175 and is not introduced here.

Verification from backend:

    npm.cmd test -- --runTestsByPath tests/statistics.access.test.js

KAN-177 adds the internal getWeeklyTaskCounts database helper. It binds child
and inclusive date-range values, counts all due tasks and those currently
Completed, and returns numeric zero counts for an empty week. It reads tasks
directly and reuses idx_tasks_child_due_date; no new indexes or stored derived
values are introduced. Creation and completion timestamps do not choose the
week. Callers must authorize the child and validate the range first.

    npm.cmd test -- --runTestsByPath tests/statistics.database.test.js

KAN-176 connects the aggregate to the protected read in the same transaction.
completionRate is Math.round(completedTasks / totalTasks * 100). A non-empty
week with no completed tasks returns 0; an empty week returns null, for the
future UI to display N/A. This avoids division by zero without pretending an
empty week is zero percent. Existing task creation/Start/Complete updates are
reflected in the next request; completion timestamps do not select the week.
No category/status/daily/trend/monthly fields are introduced in this increment.

Example:

```json
{
  "statistics": {
    "childId": 1,
    "weekStart": "2026-12-14",
    "weekEnd": "2026-12-20",
    "totalTasks": 3,
    "completedTasks": 2,
    "completionRate": 67
  }
}
```

    npm.cmd test -- --runTestsByPath tests/statistics.access.test.js tests/statistics.database.test.js tests/statistics.weekly.test.js
    npm.cmd run test:coverage
