# Project Management Plan (PMP)

**Golden Trio · Lumi · SENG 383 · Fall 2026**

Updated 30 December 2026

## PMP-1. Project and Team

### Project and Jira Setup

**Project in one sentence** — Lumi helps parents and linked specialists coordinate children's activities, tasks and observations and review weekly progress.

**Jira project key** — KAN

**Jira board link** — [AI-Assisted Child Development Platform](https://seng383.atlassian.net/jira/software/projects/KAN/boards/1)

### Team and Roles

| Name | Jira / GitHub username | Role |
|---|---|---|
| Halil İbrahim Koçak | Halil İbrahim Koçak / [halilkocakk](https://github.com/halilkocakk) | Full-stack developer |
| Özge Yuva | Özge Yuva / [ozgeyuva](https://github.com/ozgeyuva) | Full-stack developer |
| Hanzade Coşan | Hanzade Coşan / [hanzadecosan](https://github.com/hanzadecosan) | Full-stack developer |

## PMP-2. Plan

### Work Packages (Epics)

The [original plan](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/blob/b8ef38ddacf3323fba940fba383e313eb59350b9/docs/PMP.md) provides planned owners and counts. Each total includes functional requirement (FR) tasks and their subtasks.

| Epic | Owner | Number of tasks | Planned sprint(s) |
|---|---|---|---|
| M1 · KAN-7 · Registration, login and roles | Halil and Özge | 31 (9 FR + 22 subtasks) | 1–2 |
| M2 · KAN-8 · Specialist access | Özge | 17 (5 + 12) | 2 |
| M3 · KAN-9 · Weekly schedule | Hanzade | 18 (6 + 12) | 2 |
| M4 · KAN-32 · Tasks | Hanzade | 24 (7 + 17) | 1–2 |
| M5 · KAN-33 · Specialist entries | Halil | 21 (6 + 15) | 3 |
| M6 · KAN-34 · Documents | Özge | 36 (11 + 25) | 3 |
| M7 · KAN-35 · Weekly statistics | Hanzade | 29 (9 + 20) | 3 |
| M8 · KAN-36 · Role-based AI summary | Halil | 32 (10 + 22) | 3–4 |

[Initial Jira epic list, 27 October 2026](img/jira-epics-2026-10-27.png)

### Sprint Plan

| Sprint | Weeks | Sprint goal | Ends with |
|---|---|---|---|
| Sprint 1 | 3–6 | Connect React, Express and SQLite for login, child profiles and task creation. | Walking skeleton (v0.0), Week 6 |
| Sprint 2 | 7–8/9 | Complete M1–M4 and run the first browser flow in CI. | Release v0.1, mid-term |
| Sprint 3 | 9–10 | Integrate M5–M8, test three critical flows and reach 40% branch coverage. | Release v0.2, Week 10 |
| Sprint 4 | 11–12 | Resolve defects, reach 60% branch coverage, verify all eight modules and prepare the demo. | Release v1.0, final |

The version labels follow the course milestones. The reviews use dated Git snapshots because the mid-term and Week 10 board captures were unavailable. Status describes the planned scope visible in each snapshot. “Not started” means no implementation was found in that snapshot. Work on separate branches may have begun earlier.

## PMP-3. Progress Review: Mid-term (v0.1)

**Jira board screenshot** — Unavailable. The review uses the [16 November integration](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/tree/27e5029aa438a6cc458cab1b16d219e27f3b5d75) after [#32](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/32), [#48](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/48) and [#55](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/55).
<!-- Board capture when available: ![Mid-term Jira board](img/jira-v0.1.png) -->

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| M1 | Adult login, roles and child profiles | Done |
| M2 | Link specialists and revoke access | Done |
| M3 | Weekly schedule, upcoming activities and child view | In progress |
| M4 | Assignment, child completion and status refresh | In progress |

**Changes to the plan** — Halil took over M3 from Hanzade and delivered event creation and the weekly calendar ([#49](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/49), [#54](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/54)). Hanzade implemented specialist assignment ([#50](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/50)–[#52](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/52)). The child calendar and task completion flows carried over.

## PMP-4. Progress Review: v0.2

**Jira board screenshot** — Unavailable. The [7 December development snapshot](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/tree/adb64c4f0d4726219285c4dc619bde27faea11ab) is a reference point. The precise Week 10 board state could not be verified.
<!-- Board capture when available: ![Week 10 Jira board](img/jira-v0.2.png) -->

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| M1 | Maintain adult login and profiles | Done |
| M2 | Maintain specialist access controls | Done |
| M3 | Complete child calendar and upcoming activities | In progress |
| M4 | Complete child task workflow | In progress |
| M5 | Record, edit and filter observations | Not started |
| M6 | Upload, protect and retrieve documents | In progress |
| M7 | Calculate weekly task completion | Not started |
| M8 | Generate role-based weekly summaries | Not started |

**Changes to the plan** — Document metadata and specialist permissions landed first ([#56](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/56), [#57](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/57)). The remaining calendar flow reached main on 17 December ([#63](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/63)). The 19 December integration ([#119](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/119)) included browser scenarios for tasks, observations, documents, statistics and AI. Week 10 coverage figures were unavailable.

## PMP-5. Progress Review: Final (v1.0)

**Jira board screenshot** — The board shows 46 cards in Done and zero in To Do, In Progress and In Review.

![Jira board with all 46 cards in Done](img/jira-v1.0.png)

The [21 December release candidate](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/commit/38886a8e31632d994c835ddde73ccb61c285f221) incorporates [#122](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/122) and [#134](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/134).

**Supplementary Jira evidence** — All 149 issues shown in the Summary view are marked Done. These counts apply to their respective views. Neither screenshot establishes the release-day totals or coverage of all subtasks in PMP-2.

![Jira Summary showing 149 of 149 visible issues marked Done](img/jira-final-summary.png)

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| M1 | Verify adult roles and one-time child login ([#85](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/85)) | Done |
| M2 | Verify unlinking and removal of stale grants ([#59](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/59)) | Done |
| M3 | Verify upcoming activities and read-only child calendar ([#60](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/60), [#61](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/61)) | Done |
| M4 | Verify assignment and child completion ([#86](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/86), [#87](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/87), [#100](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/100)) | Done |
| M5 | Verify observation editing and access ([#70](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/70), [#72](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/72)) | Done |
| M6 | Verify upload, preview, download and sharing ([#78](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/78), [#82](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/82)) | Done |
| M7 | Verify weekly statistics and monthly views ([#116](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/116), [#128](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/128), [#129](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/129)) | Done |
| M8 | Verify summaries, feedback, dismissal and reviewed task creation ([#97](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/97), [#130](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/130)–[#133](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/133)) | Done |

**Changes to the plan** — Hanzade added child login codes. M8 became a shared effort. Halil implemented providers and suggestions, Özge delivered summary screens and access checks, and Hanzade connected feedback and reviewed task creation. Parents can apply or dismiss suggestions. Optional saving remains incomplete.

**Verification** — The final report cites [CI run 50749264227](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227). Both suites exceeded the 60% branch coverage target. Browser tests used the mock AI provider.

| Check | Reported result | Evidence |
|---|---|---|
| Backend · Jest and Supertest | 689 passed, 85.50% branch coverage | [Backend job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602177333) |
| Frontend · Vitest and Testing Library | 415 passed, 84.97% branch coverage, lint and build passed | [Frontend job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602176828) |
| Browser · Playwright | 26 passed across eight modules | [Browser job](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227/job/156602640440) |

“Done” covers implementation and automated verification. Independent acceptance and publication of a v1.0 tag remain unconfirmed.

## PMP-6. Retrospective

- **What worked well in using Jira** — Linking KAN tickets to commits made it easy to follow a feature across layers. For example, [#60](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/60) grouped the upcoming activities interface (KAN-113), API (KAN-114) and empty calendar days (KAN-115) in one review.
- **What we would do differently** — Update epic owners when work changes hands, record carry-over at sprint close and save a dated board screenshot with the tested commit and CI link. Add a live provider check alongside mock tests. The Gemini response issue in [#120](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pull/120) showed why both checks matter.
