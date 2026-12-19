# KAN-129 — Start a task from My Tasks

The child task cards keep their existing colors, typography, spacing and
completion control. Not Started cards gain an outlined Start task button above
I did it!. Starting uses the KAN-130 PATCH /api/tasks/:taskId/start endpoint
with the existing child session token and no request body.

The card changes to In Progress only after a successful response identifying
the same task and expected status. Start disappears after confirmation;
I did it! remains available. Starting does not increase completion counters.
Completed cards expose neither action. Direct completion without Start remains
supported as specified by the backend contract.

While saving, task actions are disabled to prevent duplicate or competing
requests. The active button shows Starting... or Saving.... Failures retain
the current card, show an inline retry message and re-enable the controls.
Successful changes are announced through the existing live status region.
Leaving My Tasks aborts the pending request. After a page reload and a new
code login (sessions stay in memory), the saved status is read from the server.
The existing parent/specialist refresh reads that same
status without another API or schema change.

Verification from frontend:

```text
npm.cmd test
npm.cmd run lint
npm.cmd run build
npx.cmd playwright test child-tasks.e2e.js --workers=1
```

The browser scenario uses parent assignment, a real child-code login, Start,
parent API status verification, page reload and completion. Component tests
also cover pending requests, duplicate clicks, failed/invalid responses,
retry, completion counts and already started/completed cards.
