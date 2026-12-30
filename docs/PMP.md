# Lumi · Project Management Plan

**Golden Trio** · SENG 383 Software Project III · Fall 2026

**Revision** 30 December 2026 · Delivery review against [main at 38886a8](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/commit/38886a8e31632d994c835ddde73ccb61c285f221)

## PMP-1. Project and team

Lumi helps parents and linked specialists coordinate a child's schedule, tasks, observations and documents. Children see their own work. Adults review progress through statistics and weekly AI summaries. The delivery scope is a local web application demonstrated with synthetic records.

Jira project key **KAN** · [Project board](https://seng383.atlassian.net/jira/software/projects/KAN/boards/1) · [Requirements](SRS.md) · [Design](SDD.md) · [Pull requests](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pulls?q=is%3Apr+is%3Amerged)

### Team and responsibilities

All three members contributed to both the client and server. The examples below follow commit authorship and the files delivered through each PR. The person merging a PR may differ from the contributor.

| Full-stack developer | Client work | Server, integration and testing |
|---|---|---|
| Halil İbrahim Koçak · [halilkocakk](https://github.com/halilkocakk) | Authentication and role screens, calendar, observation screens and suggestion dismissal | Authentication, events, observations, AI providers and safety checks, dismissal storage, Playwright and CI |
| Özge Yuva · [ozgeyuva](https://github.com/ozgeyuva) | Child profiles, specialist links, documents, AI summary and review screens | Child and specialist APIs, document access, AI access checks and permission tests |
| Hanzade Coşan · [hanzadecosan](https://github.com/hanzadecosan) | Child and specialist task screens, statistics and AI feedback | Child codes, task lifecycle, statistics, feedback storage and reviewed task validation |

## PMP-2. Plan and delivery by work package

The original estimates come from the [planning baseline](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/blob/b8ef38ddacf3323fba940fba383e313eb59350b9/docs/PMP.md) updated in [#96](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/96). The two counts represent planned functional requirement tickets and subtasks. The owner and sprint columns preserve that plan. For example, M1 originally listed nine requirements. The [SRS](SRS.md) now also includes FR-M1-10 through FR-M1-13 for child login.

| Package | Planned owner | Sprint | FR + subtasks | Delivered work and evidence |
|---|---|---|---|---|
| M1 · Identity and profiles | Halil, Özge | 1–2 | 9 + 22 | Halil implemented registration, login and CI ([#2](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/2), [#4](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/4), [#22](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/22), [#34](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/34)). Özge delivered profiles and selection ([#7](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/7), [#9](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/9)). Hanzade added one-time child login ([#85](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/85)). |
| M2 · Specialist access | Özge | 2 | 5 + 12 | Özge delivered linking, unlinking and access tests ([#36](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/36), [#38](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/38), [#47](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/47)), then removed stale document grants on unlink ([#59](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/59)). |
| M3 · Schedule | Hanzade | 2 | 6 + 12 | Halil delivered the event API, weekly calendar, upcoming activities and read-only child flow ([#49](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/49), [#54](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/54), [#60](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/60), [#61](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/61)). |
| M4 · Tasks | Hanzade | 1–2 | 7 + 17 | Hanzade delivered assignment, child completion and status verification ([#25](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/25), [#26](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/26), [#86](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/86), [#87](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/87), [#100](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/100)). |
| M5 · Observations | Halil | 3 | 6 + 15 | Halil delivered the observation schema, access checks, editing, filtering and browser coverage ([#70](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/70), [#72](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/72), [#97](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/97)). |
| M6 · Documents | Özge | 3 | 11 + 25 | Özge delivered upload, metadata, access control and browser tests ([#56](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/56), [#64](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/64), [#73](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/73), [#78](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/78), [#82](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/82)). |
| M7 · Statistics | Hanzade | 3 | 9 + 20 | Hanzade delivered weekly statistics and acceptance flows ([#106](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/106), [#108](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/108), [#116](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/116)), then monthly views ([#128](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/128), [#129](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/129)). |
| M8 · AI summaries | Halil | 3–4 | 10 + 22 | Halil delivered the adapter, mock tests, suggestions and Gemini fixes ([#97](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/97), [#120](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/120), [#121](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/121)). Özge delivered summary screens, sources, review and access checks ([#89](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/89), [#90](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/90), [#94](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/94), [#123](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/123)). Hanzade delivered feedback and assignment validation ([#130](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/130), [#131](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/131), [#132](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/132), [#133](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/133)). |

**Scope changes.** M3 implementation moved to Halil. M8 crossed three existing responsibilities. The summary uses M2 and M6 permissions, while a parent-approved suggestion becomes an M4 task. These dependencies explain why the final work crossed the original ownership boundaries.

### Sprint objectives

| Sprint | Original objective | Evidence used to assess progress |
|---|---|---|
| 1 · Weeks 3–6 | Establish the stack and demonstrate adult login, profiles and task assignment. | Initial integration [#32](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/32) and login CI [#34](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/34) |
| 2 · Weeks 7–9 | Integrate M1–M4 and verify specialist and child access. | [#48](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/48) and [#55](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/55), with later calendar and child-login work in [#61](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/61) and [#85](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/85) |
| 3 · Week 10 milestone | Build M5–M8, exercise three cross-module flows and target 40% branch coverage. | [#70](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/70), [#78](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/78), [#97](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/97) and [#116](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/116). The three design walkthroughs appear in [SDD section 5](SDD.md#5-critical-flows). |
| 4 · Weeks 11–12 | Recheck permissions, run a browser flow for each module, target 60% branch coverage and prepare the demo. | [#119](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/119), [#122](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/122) and [#134](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/134), plus the CI results below |

The original plan called the checkpoints v0.1, v0.2, v0.3 and v1.0. The following register uses dated merges as evidence. No Git tags were advertised by the remote at the review date.

## PMP-3. Integration and change control

Feature branches use Jira keys. Most feature PRs targeted `develop`, with integration PRs carrying groups of changes to `main`. The log below separates those integration dates from planned sprint boundaries.

| Date in 2026 | Integration into main | What became available |
|---|---|---|
| 1 Nov | [#32](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/32) | Early authentication, profile and task workflows |
| 14 Nov | [#48](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/48) | Specialist linking, access checks and login CI |
| 16 Nov | [#55](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/55) | Calendar and specialist assignment work |
| 17 Dec | [#63](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/63) | Upcoming activities, child calendar tests and interface updates |
| 19 Dec | [#119](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/119) | Integrated observation, document, task, statistics and AI features |
| 20 Dec | [#122](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/122) | Gemini response schema and suggestion button fixes |
| 21 Dec | [#134](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/134) | AI task access rechecks, monthly statistics, feedback and reviewed task creation |

For a follow-up change, record the affected KAN ticket, reproduce the issue with synthetic data and include the affected tests in the PR. Review the diff against `develop`. After integration, rerun the full checks and reference the tested commit in the release notes.

## PMP-4. Verification and release status

[CI configuration](../.github/workflows/node.js.yml) runs on pushes and pull requests to `develop` and `main`. The team’s final report records the following results for [run 50749264227](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227), 21 December 2026.

| Check | Reported result | Evidence |
|---|---|---|
| Backend · Jest and Supertest | 689 passed, 85.50% branch coverage | [Backend job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602177333) |
| Frontend · Vitest and Testing Library | 415 passed, 84.97% branch coverage, lint and build passed | [Frontend job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602176828) |
| Browser · Playwright | 26 passed across eight modules | [Browser job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602640440) |

Both measured branch coverage values exceed the 60% final target. [Jest](../backend/jest.config.cjs) and [Vitest](../frontend/vite.config.js) enforce 40%. A green build alone cannot establish that the final target was met. Review the two coverage reports for each candidate.

### Risk and decision register

| Risk | Control and evidence | Follow-up |
|---|---|---|
| A specialist retains access after unlinking. | Link checks and document grant cleanup in [#59](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/59). The AI route rechecks the role and records after generation in [#123](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/123). | Exercise unlinking and direct document access with the same session. |
| Live Gemini output differs from mock output. | On 20 Dec a live request returned HTTP 200 but failed fact validation. [#120](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/120) constrained the response schema. The team then observed a parent summary with source links and a suggestion. | Keep mock CI deterministic. Repeat the live smoke test after provider or model changes using synthetic data. |
| A suggestion creates a task without the parent's review. | [#94](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/94) opens a draft. [#133](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/133) validates the confirmed assignment through M4. | Verify cancel, invalid input and confirmation in [the browser test](../frontend/e2e/ai-task-review.e2e.js). |
| An optional control appears ready in the demo. | The parent screen supports Apply and Dismiss. Save has no connected handler in this candidate. | Keep Save out of the demonstrated scope until persistence and tests exist. |

### Handover

The candidate is [38886a8](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/commit/38886a8e31632d994c835ddde73ccb61c285f221). Its tracked files match the integrated `develop` snapshot at `b8ef38d`. The module-to-test map is in [the design document](SDD.md#2-module-design).

Before formal release, the team should record the independent testers’ verdict against the exact commit, link the defect and retest record, attach the peer review and check the demo link from an account outside the team. Record the final tag only after publication. The repository history establishes integration and does not establish independent acceptance.

## PMP-5. Revision history

| Date | Revision |
|---|---|
| 19 Dec 2026 | [#96](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/96) recorded the Jira work packages and original ownership. |
| 30 Dec 2026 | Reconciled the plan with merged work, integration dates, reported CI results and remaining release checks. |
