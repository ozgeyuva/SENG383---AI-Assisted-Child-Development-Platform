# Reviewed AI-suggested tasks (KAN-211 / FR-M8-09)

The existing Parent Apply action opens `AiTaskReview`, which reuses `TaskForm`.
It prefills the title, description and a recognized category. The parent can
edit these values and must choose a due date (and a category if the suggestion's
label is not an available task category). Apply, Cancel and summary generation
never create tasks. Only **Confirm and assign task** posts the reviewed fields
to the existing `POST /api/tasks` endpoint.

There is no separate AI task-creation endpoint or automatic provider action.
Human review is an interface step, not a client-supplied `confirmed` flag that
grants API access. The shared M4 route requires a valid session, checks the
current stored role and child ownership/link, validates every required field,
the selected category, calendar date and trimmed title limit of 120 characters.
It derives `assigned_by` from authentication and always starts at `Not Started`
with `completed_at` null. AI metadata cannot override these server-owned fields.
The existing specialist M4 assignment workflow remains available; AI Apply is
offered only in parent summaries.

Rejected drafts do not insert records. Expired sessions or access revoked while
reviewing fail at confirmation. Validation errors leave the form editable for
correction. The UI prevents duplicate submissions while one is pending and
clears/aborts the draft when the child, session or summary week changes. An
aborted browser request does not undo a task already committed by the server.

## Verification

All checks use synthetic data and the mock provider; no live Gemini key is needed.

- Backend: `npm test -- --runTestsByPath tests/ai.tasks.test.js tests/tasks.routes.test.js tests/ai.summaries.test.js`
- Frontend: `npm test -- tests/AiSuggestedTask.test.jsx tests/TaskForm.test.jsx`
- Browser: `npx playwright test ai-task-review.e2e.js --workers=1`

The browser scenario verifies that Apply and Cancel leave the real task list
unchanged, then edits and confirms a suggestion through M4 and reads back the
saved `Not Started` task. API tests also cover missing/invalid fields, title
boundaries, forged metadata and current authorization at confirmation.

No migration, new environment variable or additional service is required.
