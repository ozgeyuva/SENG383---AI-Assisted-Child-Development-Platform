# Specialist task search (FR-M4-07)

KAN-132 adds GET /api/tasks/assigned?search= to the existing task router.
It uses the current stored Specialist role and JWT subject, returning only
that specialist's assignments to currently linked children. Parent/child
roles cannot access it. Supplied assigner IDs do not override the session.
No schema migration is needed. Restart the backend after updating the code.

The response is { tasks }, ordered by due date and ID, with the existing task
fields plus child_first_name and child_last_name. An omitted/blank search
returns all authorized assignments; no matches returns an empty array.
Search matches a literal substring of either the title or full child name,
ignoring case and repeated whitespace, with Unicode NFC normalization.
Description is not searched. SQL wildcard characters are literal text.
Non-string/repeated search parameters and values over 200 characters return
400; missing/invalid JWT or a missing account returns 401; wrong roles return
403. Responses use Cache-Control: no-store.

Backend verification: npm.cmd test -- --runTestsByPath tests/tasks.search.test.js

KAN-131 uses /api/tasks/assigned to load the authorized list in one request.
The existing search field filters that loaded list immediately, using the same
title-or-name matching rules, without an API request for every keystroke.
The existing child/status filters and sorting still apply. Clear task search
resets only the search field. Loading, empty assignments, no matching results
and request errors remain distinct; retry and the KAN-124 refresh are reused.
The SRS layout and existing styles are preserved. Search is capped at 200
characters to match the API contract. The API search parameter is also usable
by clients that need server-side filtering.

Frontend verification: npm.cmd test; npm.cmd run lint; npm.cmd run build.
Browser verification: npx.cmd playwright test task-acceptance.e2e.js --workers=1.
The specialist scenario covers title/name searches, no matches, clearing,
server-side search and the existing assignment/completion flow.
