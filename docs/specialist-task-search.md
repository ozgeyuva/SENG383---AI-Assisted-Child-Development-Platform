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
