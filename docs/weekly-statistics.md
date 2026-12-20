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
completedTasks, completionRate, categories, statuses, daily, trend, comparison } }. weekEnd is the inclusive Sunday. Responses use no-store.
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
Monthly aggregation remains a separate increment.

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

## Statistics screen (KAN-173)

The existing parent sidebar child selector and the specialist's linked-child
list supply the statistics selection. Both dashboards now expose Statistics.
The shared StatisticsPage uses Figure 14 (docs/img/figure-14.png): the progress
heading, week controls, four summary cards, left subject/overview/daily panels
and right weekly trend panel. Existing application navigation is reused.
Unsupported metric/chart panels display neutral no-data states rather than
mock values; their calculations belong to the later M7 tickets. Month remains
disabled until the optional monthly feature is implemented.

The date picker accepts any day and selects its Monday–Sunday week. Arrows
move exactly one week, including year/leap/DST boundaries. The current local
calendar week is selected initially; date-only UTC arithmetic matches the API.
The request sends the existing token and no-store. Child/week/session changes
immediately hide old data and abort the previous request; late responses cannot
replace the current selection. Errors and a 20-second timeout show Retry
statistics. No statistics request is sent without a child/session. The backend
remains responsible for authorization.

Frontend checks:

    npm.cmd test -- tests/StatisticsPage.test.jsx tests/statisticsWeek.test.js
    npm.cmd run lint
    npm.cmd run build

## Completion card (KAN-175)

The Task Completion card renders the integer completionRate returned by the
weekly endpoint, with a matching teal ring and completed/total task counts.
The browser does not independently recalculate or re-round the percentage.
Zero percent and 100 percent remain valid; a null rate for an empty week is
shown as N/A. Loading/error states show a neutral dash, never an old value.
Malformed counts, non-integer/out-of-range rates and responses for another
child/week are rejected and can be retried. The weekly trend and previous-week
changes are described in the later sections below.

The synthetic browser scenarios cover owner-parent and linked-specialist
navigation, tasks completed through a real child-code session, rounded weekly
rates, empty weeks, selecting a different child, child-role rejection and
desktop/mobile layout without horizontal scrolling. Captured screenshots are
test artifacts, not application assets.

    npx.cmd playwright test statistics.e2e.js --workers=1

## Empty weeks and categories (KAN-182)

The weekly response now additionally contains statistics.categories, an array
of { category, totalTasks, completedTasks, completionRate }. Categories come
from the existing task_categories table, including labels with no due tasks.
A left join keeps such categories in the result. A category/week with no
tasks has counts 0/0 and rate null; a non-empty category/week with no completed
tasks has rate 0. No division by zero, NaN or Infinity is serialized. The same
rate function is used at both levels. The existing protected transaction,
due-date bounds, all-assigner scope and no-store contract are preserved.

This supplies the category data required for FR-M7-04; later category UI work
can reuse it rather than introduce another query/list. No new table, index or
category seed label is introduced. Restart the backend after updating.

    npm.cmd test -- --runTestsByPath tests/statistics.empty.test.js tests/statistics.weekly.test.js

## Empty-data display (KAN-181)

The SRS Completion Rate by Subject panel now renders categories from the API,
including categories without tasks. A null rate displays N/A with a neutral
track and no numerical progressbar. A real zero-percent rate displays 0% and
an accessible progressbar with value 0. Existing weekly N/A behavior remains.
The panel reuses the SRS icons, colors, rows and rounded tracks. Detailed
completed/total category labels remain KAN-179; the query foundation can be
reused by KAN-180 instead of duplicating the shared list/aggregation.

Loading, failed and unauthorized responses do not display N/A as if they were
successful empty datasets. Switching children/weeks clears previous metrics.
Category entries must have unique labels and valid metrics; category totals
must match the weekly totals. Invalid/missing data produces retry rather than
a misleading empty state. Counts are still 0 for an empty dataset; only rates
use N/A. There is no new endpoint or database migration.

    npm.cmd test -- tests/StatisticsPage.test.jsx tests/StatisticsEmpty.test.jsx
    npx.cmd playwright test statistics.e2e.js --workers=1

## Category completion contract (KAN-180)

The KAN-182 shared-category query already supplies the FR-M7-03 backend
contract: completedTasks, totalTasks and rounded completionRate per shared
development area. KAN-180 verifies this existing implementation rather than
adding a duplicate query or endpoint. Tests cover per-category rounding,
category/weekly count consistency, multiple assigners and invalid/revoked
access; KAN-182 tests also cover dynamic labels, empty categories and boundaries.

    npm.cmd test -- --runTestsByPath tests/statistics.categories.test.js tests/statistics.empty.test.js

KAN-179 adds each category's completed/total label above its progress track,
aligned with the subject name as in SRS Figure 14. An empty category shows
0 / 0 and N/A; a non-empty zero-completion category shows 0 / total and 0%.
Loading/errors do not fabricate counts. The supplied server percentage remains
authoritative and the existing shared labels, colors and mobile layout remain.

    npm.cmd test -- tests/CategoryCompletion.test.jsx tests/StatisticsEmpty.test.jsx

## Status distribution (KAN-184)

statistics.statuses always contains Not Started, In Progress and Completed
entries, each with { status, count, percentage }. Counts come from existing
tasks due in the same selected week, across all assigners of the accessible
child. The protected transaction reads weekly, category and status metrics in
one snapshot. A missing status in a non-empty week returns count 0 and 0%; an empty week
returns count 0 with percentage null for each status. Percentages round to
whole integers independently and can sum to 99 or 101; exact counts always
sum to totalTasks. No status is changed to force a rounded sum of 100.
The Completed count matches completedTasks. Existing child transitions are
reflected by the next request. No table, index, dependency or endpoint is added.

    npm.cmd test -- --runTestsByPath tests/statistics.statuses.test.js

## Status summary screen (KAN-183)

The In Progress and Not Started summary cards now display their current count
and percentage. The SRS Tasks Overview panel contains a three-color donut,
total task count and legend rows for Completed, In Progress and Not Started.
The legend displays the server's rounded percentages; donut segments use exact
count/total proportions so independent rounding cannot leave a spurious gap.
Empty weeks show a neutral ring, total 0, status counts 0 and N/A percentages.
Loading/error states retain dashes and hide previous data. Missing, duplicate,
unknown or inconsistent status distributions produce retry, not a misleading
chart. Previous-week changes are supplied by KAN-189/190 below.

    npm.cmd test -- tests/TaskStatusSummary.test.jsx tests/CategoryCompletion.test.jsx
    npx.cmd playwright test statistics.e2e.js --workers=1

## End-to-end acceptance (KAN-178)

Run npm.cmd run test:e2e:statistics from frontend for the statistics browser
files. The full existing CI Playwright run discovers them automatically.
See [statistics acceptance](statistics-acceptance.md) for the scenario matrix,
fixed synthetic data, setup, access/revocation coverage and report locations.

## Daily completion (KAN-186)

statistics.daily is an ordered array of seven { date, totalTasks,
completedTasks, completionRate } entries, Monday through Sunday. The database
groups existing tasks by due_date within the authorized child's selected week;
the service fills missing dates with counts 0 and rate null. A non-empty day
with no completed tasks returns 0%. Rates use the same whole-percentage rounding
as weekly/category metrics. A completion timestamp does not move a task to
another day. Daily counts sum to the weekly counts, but averaging daily rates
is not the weekly completion formula.

Daily data is read in the existing protected SQLite transaction and includes
all assigners for the accessible child. No new endpoint, table, index or
dependency is added. Restart the backend after updating.

    npm.cmd test -- --runTestsByPath tests/statistics.daily.test.js

## Daily chart (KAN-185)

Weekly Progress by Day now uses the SRS teal line, points, subtle area fill,
0–100% axis and seven weekday/date labels. Empty days display N/A and break
the line, rather than being plotted as 0% or bridged by interpolation. A day
with tasks but no completions has a real 0% point. Tooltips and an accessible
text list provide each date's completed/total counts and percentage. Empty
weeks keep the seven dates with no fabricated points. Loading/errors remove
the prior chart. No chart library or dependency is added.

The frontend requires seven ordered dates for the selected week, valid metrics
and daily counts that sum to weekly totals. Malformed/inconsistent responses
use the existing retry state. The existing child/week/session guards apply.
Parent and specialist browser tests check API values, line gaps, rounded rates,
empty-week navigation, revoked access, desktop/mobile screenshots and layout.

    npm.cmd test -- tests/DailyCompletionChart.test.jsx
    npm.cmd run test:e2e:statistics

## Five-week trend (KAN-188)

statistics.trend contains five chronological { weekStart, weekEnd, totalTasks,
completedTasks, completionRate } entries: four prior Monday–Sunday weeks and
the selected week last. Each rate comes from that week's due tasks, not an
average of daily percentages or completion timestamps. Empty weeks have zero
counts and null rates. The final entry matches the selected-week metrics.
At the calendar lower boundary, slots before year 0001 have null dates/counts/
rate to distinguish unavailable history from an actual empty week.

The existing child/date-indexed daily aggregation reads the 35-day window in
one query and is reused for the daily chart and history. Authorization and all
reads remain in the same transaction. No endpoint, table or index is added.

    npm.cmd test -- --runTestsByPath tests/statistics.trend.test.js

KAN-187 renders the SRS Weekly Completion Trend bar chart with gray preceding
weeks and the selected week in teal. Percentage labels, 0–100% grid lines,
date labels, tooltips and accessible text details use API values. Empty weeks
show N/A without a bar; real zero rates remain 0%. Loading/error states remove
the old chart. Five ordered ranges and selected-week count/rate consistency
are validated before rendering. No chart dependency is introduced.

    npm.cmd test -- tests/WeeklyCompletionTrend.test.jsx

## Previous-week count changes (KAN-190)

statistics.comparison contains the previous week's weekStart/weekEnd and three
statuses entries with { status, currentCount, previousCount, change }.
change is exactly currentCount minus previousCount: a signed task count, not
a percentage or percentage-point difference. Both sides use their due-week
tasks and current persisted statuses, not historical end-of-week snapshots.
Empty weeks are known zero counts. Only a previous week outside the supported
calendar range has null dates, previousCount and change. Current counts match
statistics.statuses; prior totals/Completed match trend[3]. The existing
protected transaction and role/child access checks apply to both weeks.

    npm.cmd test -- --runTestsByPath tests/statistics.comparison.test.js

KAN-189 shows the signed changes in the Completed Tasks, In Progress and Not
Started summary cards, as in Figure 14: +3, -2 or 0 from last week. These are
counts; current status percentages remain in Tasks Overview. Calendar-boundary
unavailable comparisons show N/A; loading/errors show dashes and clear old
values. The frontend validates the previous period, status identities, current
counts, prior-week totals and each subtraction before displaying changes.

    npm.cmd test -- tests/StatusChange.test.jsx
