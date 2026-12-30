# Lumi – AI-Assisted Child Development Platform

**Çankaya University · SENG 383 – Software Project III · Fall 2026**

Lumi is a local web-based decision-support application that helps parents and specialists coordinate a child's development through shared schedules, tasks, observations, documents and weekly progress statistics. Role-based AI summaries support human review of existing records; they do not make decisions, diagnose conditions or recommend treatment.

**Team: Golden Trio** — Özge Yuva, Halil İbrahim Koçak and Hanzade Coşan.

## 1. Features

| Module | Functionality |
| --- | --- |
| M1 – Login and roles | Parent and specialist email/password login, parent-generated child login codes, role-specific screens. |
| M2 – Specialist linking and access control | Parents link registered specialists by email, list links and revoke access by unlinking. |
| M3 – Weekly schedule | Parents and linked specialists add activities; children view their own calendar. |
| M4 – Tasks | Parents and linked specialists assign tasks; children complete their own tasks; assigners see the status. |
| M5 – Specialist observations | Linked specialists add dated observations and edit their entries; changes are marked. |
| M6 – Documents | Upload, list, preview and download PDF, JPG and PNG files; optional per-document sharing; children cannot access documents. |
| M7 – Weekly statistics | Selected-week completion rates overall and by development area. |
| M8 – Role-based AI summary | Separate parent/specialist summaries, AI-generated label, source references and Helpful/Incorrect feedback. |

Additional features include monthly views and AI task suggestions with human review. This is a course project using synthetic data only, not a clinical or production system.

## 2. Technology and repository structure

- Frontend: React, Vite, JavaScript and CSS.
- Backend: Node.js, Express, REST API and JWT authentication.
- Storage: SQLite (`better-sqlite3`), local uploaded files.
- AI: Google Gemini through a backend adapter, with a deterministic mock provider.
- Tests: Jest, Supertest, Vitest, React Testing Library and Playwright.
- CI: GitHub Actions; project tracking: Jira (KAN).

| Directory | Purpose |
| --- | --- |
| `backend/` | API, database migrations, seed script, AI adapters and backend tests |
| `frontend/` | React UI, frontend tests and Playwright E2E tests |
| `docs/` | SRS, SDD and PMP |
| `.github/workflows/` | Continuous integration workflows |

## 3. Prerequisites

- Git.
- Node.js **24.x** and npm (the verified CI run used Node.js 24.24.0).
- A modern web browser.
- Internet access to install dependencies; live Gemini also requires internet access and an API key. Mock mode does not require an API key.

No separate database server, Docker or cloud deployment is required. On Windows PowerShell, use `npm.cmd` or `npx.cmd` instead of `npm` or `npx` if script execution policy blocks the latter.

## 4. Local installation and startup

### Step 1 – Clone and install dependencies

Run these commands in a terminal:

```bash
git clone https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform.git
cd SENG383---AI-Assisted-Child-Development-Platform
cd backend
npm ci
cd ../frontend
npm ci
cd ..
```

The default branch contains the integrated project. To reproduce a particular release, check out its documented tag or commit **before** installing dependencies.

### Step 2 – Configure the backend

Create a file named **`backend/.env`** (not `.env.txt`). Generate a local secret by running:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into the following configuration, replacing `REPLACE_WITH_GENERATED_SECRET`:

```dotenv
JWT_SECRET=REPLACE_WITH_GENERATED_SECRET
AI_PROVIDER=mock
```

Do not commit `.env`, real keys or secrets. The repository ignores local `.env` files. Keep the backend on port 3000 for the default frontend proxy.

### Step 3 – Seed and start the backend

From the repository root, open a terminal and run:

```bash
cd backend
npm run seed
npm start
```

The API listens at `http://127.0.0.1:3000`. The seed script creates `backend/data/lumi.sqlite`, applies migrations, and inserts synthetic demo users, a child profile, a specialist link and a sample task. Re-running the seed preserves existing data; it is not a database reset.

Keep this terminal running.

### Step 4 – Start the frontend

Open a second terminal in the repository root:

```bash
cd frontend
npm run dev
```

Open the local URL printed by Vite (usually **http://localhost:5173**). The frontend proxies `/api` requests to the backend. Stop either server with `Ctrl+C`.

## 5. Demo accounts and walkthrough

These are public, synthetic development accounts created by the seed script, not real credentials:

| Role | Email | Password |
| --- | --- | --- |
| Parent | `parent@example.test` | `Demo1234!` |
| Specialist | `specialist@example.test` | `Demo1234!` |

**Child login:** Sign in as the parent, select `Deniz Demo`, open **Access Permission**, and choose **Generate child login code**. Sign out, select **Child log in**, enter the generated eight-character code and choose **Log in with code**. The code expires after ten minutes and can be redeemed only once. Generate a fresh code for another login.

Suggested demonstration:

1. Sign in as the parent, select Deniz Demo and inspect the linked specialist. Unlink and re-link the seeded specialist to demonstrate access control.
2. Add an event and assign a task for the current week. Open Statistics to see the selected week's progress.
3. Use the specialist account to view the linked child and add a dated observation. Upload a synthetic PDF or image (maximum 10 MB), preview and download it with an authorized account.
4. Use the child login code to view the child's calendar and complete an assigned task. Return to the parent or assigner account to verify the status.
5. Open **Expert Inputs** as a parent, or **AI Summary** for a linked child as a specialist. Select the week containing the synthetic records and choose **Generate Summary**. Check the AI-generated label, source references and feedback controls.

The seeded sample task has a historical due date. Create a current-week event or task (or select the week containing existing records) so that the weekly statistics and AI summary have data. Use synthetic information and files only.

## 6. AI provider configuration

### Mock mode (default; recommended for local evaluation and automated tests)

```dotenv
AI_PROVIDER=mock
```

The mock provider generates repeatable summaries without external requests or credentials. The Playwright test server explicitly selects the mock provider.

### Live Gemini mode (optional for a live API demonstration)

Obtain your own Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) and choose an available Gemini model that supports structured JSON output. Keep the existing `JWT_SECRET` in `backend/.env` and set:

```dotenv
AI_PROVIDER=gemini
GEMINI_API_KEY=REPLACE_WITH_YOUR_KEY
GEMINI_MODEL=REPLACE_WITH_SUPPORTED_GEMINI_MODEL_ID
```

Use the model ID beginning with `gemini-`, without the `models/` prefix. Restart the backend after changing provider configuration. Generate a summary for a week with accessible synthetic records to check live integration. If Gemini is unavailable or the credentials/model are invalid, check the configuration and quota, or switch back to mock mode and restart. Do not report mock output as a live Gemini result.

**Privacy and safety:** The API checks authorization and transmits aggregated counts and controlled suggestion data rather than personal identifiers or raw observation texts to Gemini. Returned facts are checked against allowed records. Summaries are labeled and linked to sources, and require human review. No real child data or real personal documents should be entered in this project.

## 7. Testing and continuous integration

Run the backend tests from `backend/`:

```bash
npm test
npm run test:coverage
```

Run the frontend checks from `frontend/`:

```bash
npm test
npm run test:coverage
npm run lint
npm run build
```

To run the complete browser suite from `frontend/` (both backend and frontend dependencies must be installed):

```bash
npx playwright install chromium
npx playwright test
npx playwright show-report
```

On Linux runners that require browser system libraries, use `npx playwright install --with-deps chromium`. Playwright starts its own isolated backend on port 3100 and frontend on port 5174; ensure those ports are free. The E2E server uses an in-memory database, synthetic test accounts, temporary upload storage and mock AI independently of the local demo database. No Gemini key is needed.

The course requires at least 60% branch coverage and one E2E flow per mandatory module for the final release. The following verified baseline is from the [21 December 2026 main CI run](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions/runs/50749264227) at commit `38886a8`:

| Suite | Passed | Failed | Measured branch coverage |
| --- | ---: | ---: | ---: |
| Backend | 689 | 0 | 85.50% |
| Frontend | 415 | 0 | 84.97% |
| Playwright E2E | 26 | 0 | — |

Both measured branch coverage values exceed the final target. The coverage scripts currently enforce 40%; inspect the actual measured branch coverage when validating the final release. These results are historical CI evidence, not a guarantee about later commits or independent acceptance. See [GitHub Actions](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions) for the latest run and its artifacts.

| Module | Representative E2E files (in `frontend/e2e/`) |
| --- | --- |
| M1 | `login.e2e.js`, `child-code-login.e2e.js` |
| M2 | `specialist-link-unlink.e2e.js` |
| M3 | `calendar.e2e.js` |
| M4 | `task-acceptance.e2e.js` |
| M5 | `observations.e2e.js` |
| M6 | `documents.e2e.js` |
| M7 | `statistics-acceptance.e2e.js` |
| M8 | `ai.e2e.js` |

## 8. Troubleshooting and local data

| Problem | Resolution |
| --- | --- |
| `npm` cannot find `package.json` | Run the command in `backend/` or `frontend/`, not the repository root. |
| `JWT_SECRET is not configured` | Create `backend/.env` with a generated secret and start the backend from that directory. |
| Login or API requests fail | Check that the API is running on port 3000, the seed completed and the frontend uses the URL printed by Vite. |
| Port already in use | Stop the old process; use the expected ports for local and E2E servers. |
| Dependency/native SQLite installation fails | Confirm Node.js 24.x, then retry `npm ci` with a compatible environment. If a native build is required, install the relevant node-gyp build prerequisites. |
| Empty AI summary | Select a Monday for a week containing authorized records; create synthetic records in that week if necessary. |
| Gemini summary fails | Check provider, model, API key, network and quota; restart after configuration changes or use mock mode. |

Local SQLite data persists between server restarts in `backend/data/lumi.sqlite`; uploaded documents are stored in `backend/data/uploads/`. These files are excluded from version control. For a fresh demo use a clean checkout or first back up the local database and uploads while the backend is stopped, then initialize with the seed script. Do not delete another user's data.

## 9. Project documentation

- [Software Requirements Specification (SRS)](docs/SRS.md)
- [Software Design Document (SDD)](docs/SDD.md)
- [Project Management Plan (PMP)](docs/PMP.md)
- [Backend setup and API notes](backend/README.md)
- [GitHub Pull Requests](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/pulls)
- [GitHub Actions](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/actions)
- [GitHub Releases](https://github.com/ozgeyuva/SENG383---AI-Assisted-Child-Development-Platform/releases)

The project uses Jira, feature branches, pull requests and CI. Changes should be reviewed before merging. Consult the final project report for individual contributions, independent test-team findings, the demo video link and AI tool disclosure.
