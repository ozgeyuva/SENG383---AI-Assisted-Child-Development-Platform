# AI summary feedback (FR-M8-05)

## Storage — KAN-204

Migration 013 runs automatically through `createDatabase` on server startup.
It is repeatable; existing databases do not need manual SQL changes.

`ai_summaries` identifies each successful generated summary, its requesting user,
child, audience, Monday and final filtered text. Only source type/ID references
are stored alongside it, without duplicating the raw input records or prompt.
Parent and specialist summaries are private to the requesting account because
their authorized inputs and audiences can differ.

`ai_feedback` references both the summary and its user using foreign keys.
Ratings are `helpful` or `incorrect`. Each user/summary pair has one rating;
repeated submissions are idempotent and a different rating replaces it.
Deleting a summary, user or child cascades to related feedback.

Database tests use the existing synthetic seed users/children in temporary or
in-memory SQLite databases; no real child data or Gemini API key is required.
Run `npm test -- --runTestsByPath tests/aiFeedback.database.test.js` from backend.
