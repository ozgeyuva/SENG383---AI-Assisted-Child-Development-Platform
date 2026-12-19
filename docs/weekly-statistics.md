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

The response is { statistics: { childId, weekStart, weekEnd } } at this access
foundation stage. weekEnd is the inclusive Sunday. Responses use no-store.
Authorization and the protected read run in one SQLite transaction.

M7 describes statistics for an accessible child, across all of that child's
assigners. This differs from M4's specialist Assigned Tasks list, which contains
only that specialist's assignments. Statistics do not disclose task bodies.

No migration, new statistics table, new dependency or environment variable is
needed. Restart the backend normally with npm.cmd start from backend after
updating. The statistics UI is KAN-173/175 and is not introduced here.

Verification from backend:

    npm.cmd test -- --runTestsByPath tests/statistics.access.test.js
