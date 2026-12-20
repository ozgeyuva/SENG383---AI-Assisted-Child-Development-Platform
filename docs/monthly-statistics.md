# Calendar-month statistics (KAN-192/191)

GET /api/statistics/monthly?childId=1&month=2024-02 uses the same current stored
Parent/Specialist role and child ownership/link checks as weekly statistics.
month is required in YYYY-MM format, years 0001–9999. Repeated/malformed
parameters return 400; missing/invalid sessions return 401; inaccessible children
and child roles return 403. Authorization and all reads use one transaction.

The response remains { statistics }, with monthStart/monthEnd replacing
weekStart/weekEnd. Counts, completionRate, categories and statuses reuse the
existing parameterized task queries and rate functions. Only tasks due within
the selected calendar month's first/last dates are counted. Leap years and
28/29/30/31-day months are handled using UTC date-only arithmetic. No new table,
index, migration, environment variable or dependency is required.

daily includes every day of the month; trend includes the selected month and
four previous calendar months; comparison contains previous-month status count
changes. Their range metadata uses monthStart/monthEnd. Empty datasets retain
zero counts with null rates; calendar-underflow history is null, as in weekly
mode. A month is never treated as a four-week window. Weekly API contracts stay
unchanged. Restart the backend normally after updating.

    npm.cmd test -- --runTestsByPath tests/statistics.monthly.test.js
