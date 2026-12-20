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

KAN-191 activates the existing SRS Week/Month toggle and retains the same
cards, subject panel, donut, bar/line chart styles and responsive layout.
One calendar-date anchor drives both modes, preserving the selected date's
month when its week crosses a month/year boundary. Arrows navigate one selected
period; the picker is date-based in Week and month-based in Month.

All panels use the selected mode: monthly trend, daily month dates and
"from last month" count changes. Daily labels are spaced for long months;
every date/metric remains available in tooltips and accessible text details.
Missing-task days remain N/A with gaps, distinct from real zero percent.
Period is part of request identity: toggling, child/session changes and errors
clear old data and abort obsolete requests. The monthly response is validated
against its exact calendar range and day count; retry reuses the current mode.

Checks from frontend:

    npm.cmd test -- tests/MonthlyStatistics.test.jsx
    npm.cmd run test:e2e:statistics
    npm.cmd run lint
    npm.cmd run build

The real parent/specialist browser scenarios cover leap-day inclusion,
adjacent-month exclusion, mode navigation, empty months, child selection,
revoked specialist access and desktop/mobile screenshots.
