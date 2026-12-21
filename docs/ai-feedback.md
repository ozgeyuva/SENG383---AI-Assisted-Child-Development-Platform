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

## API — KAN-203

Successful `POST /api/ai/summaries` responses now include `summary.id`.
Empty weeks and failed or inaccessible generations do not create summary rows.

`POST /api/ai/summaries/:summaryId/feedback` requires the existing JWT and a
current stored Parent or Specialist role. Body: `{ "rating": "helpful" }` or
`{ "rating": "incorrect" }`. Returns 200 with
`{ "feedback": { "summary_id": 1, "rating": "helpful" } }`.
Submitting again updates the same feedback record; it never regenerates a summary.

The server derives the user from authentication and looks up the stored child,
audience and source references. The requester must have generated this summary,
still have the same audience and child access, and still be allowed to access
all of its sources. This check and the write share an immediate SQLite
transaction. Client-supplied identity/child fields cannot grant access.

Invalid IDs or ratings return 400; invalid/missing/expired sessions return 401;
children, lost permissions, another user's summary and missing summaries return
403. Missing and inaccessible summary IDs have the same response. Responses use
`Cache-Control: no-store`. No Gemini request is made when submitting feedback.

Run `npm test -- --runTestsByPath tests/ai.feedback.test.js
tests/ai.summaries.test.js tests/aiFeedback.database.test.js` as one command from
backend. Tests use synthetic records and mock AI providers.

## Interface — KAN-202

Parent and Specialist summaries include the SRS Figure 15 Helpful/Incorrect
button pair below the generated text, using the existing card typography,
green fill and orange outline. Controls appear only for successful summaries
with a server-issued identity, not during loading, empty weeks or errors.

Sending disables both buttons. A successful response marks the saved choice;
changing it updates the existing feedback. Network/server errors show a retry
option without falsely marking a choice as saved. Expired sessions or lost
access show an explicit message. Requests time out after 20 seconds and are
cancelled when changing summary, child or session. New summaries start unrated.

From frontend: `npm test`, `npm run lint`, `npm run build`.
Browser acceptance: `npx playwright test ai.e2e.js --workers=1` with synthetic
accounts and the mock provider. No live Gemini call is needed for feedback.
