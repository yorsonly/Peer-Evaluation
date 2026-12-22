# PeerTrack
Technopreneurship Peer Evaluation System

PeerTrack is a peer-evaluation system prototype for CIT-U. The frontend is React,
TypeScript, and Vite. The backend uses Google Apps Script and Google Sheets.

## Current status

- Student sign-in, session restoration, group/cycle/question loading, draft saving, and
  submission are wired to the typed Apps Script API service. Students see rating
  guidelines before starting a peer evaluation. Colon-delimited rating questions display
  their title separately from the description; other questions retain their full text.
  Student questions and categories come from cycle snapshots rather than frontend
  fixtures.
- Faculty sign-in uses the `Faculty` sheet's `FacultyID`, `Password`, and `Role`;
  `ADMIN` accounts are sent to the protected admin workspace.
- The admin dashboard loads periods, groups, and computed results through the API. Admin
  routes require a restored session whose roster role is `ADMIN`.
- The frontend test suite uses mocked API responses. The Apps Script mock suite checks
  backend validation and spreadsheet operations.
- No live Apps Script deployment or Google spreadsheet was available for this work, so
  end-to-end persistence, proxy deployment, authentication, and unauthorized access have
  not been verified. Do not treat the browser integration as production-ready.
- The UI sends requests to the same-origin proxy. Its server-side
  `PEERTRACK_BROWSER_WRITES_ENABLED` flag blocks non-GET requests unless explicitly set
  to `true`; keep it disabled until the dedicated deployment/security checks below pass.
- No spreadsheet data is changed by repository setup, builds, or tests.

## Frontend development

```sh
cd frontend
npm install
npm run dev
```

The app runs at `http://localhost:5173`; the admin preview is at
`http://localhost:5173/admin`.

The browser sends API requests to the same-origin `/api/peertrack` proxy. Configure
`PEERTRACK_API_URL` and `PEERTRACK_BROWSER_WRITES_ENABLED` in the server-side API runtime.
The proxy allows non-GET requests only when its server-side write flag is set to `true`;
keep it disabled until authentication and unauthorized-access behavior are verified.
Do not put credentials, PINs, verification tokens, or student data in frontend environment
variables.

## Sheets schema and setup

The canonical application tabs are `Students`, `Faculty`, `Groups`, `Question Bank`,
`Evaluation Cycles`, `CycleQuestions`, `Ratings`, `Results Summary`, `Evaluations`, and
`AuthSessions`. `QuestionBank`, `EvaluationCycles`, and `ResultsSummary` are preserved
legacy tabs and are never treated as active tables. Setup reports them and will not
create a missing canonical tab beside its legacy duplicate automatically.

`getPeerTrackSheetReport()` is read-only. `setupPeerTrackSheets()` adds missing headers
at the end of existing headers and creates genuinely missing tabs when safe. It never
deletes or renames tabs, reorders columns, or clears rows. Run setup and migrations only
against a dedicated test spreadsheet until their reports have been reviewed.

The schema additions are:

- **Students:** `PASSWORD HASH`, `ACCOUNT STATUS`, `ROLE`, `EMAIL VERIFIED AT`,
  verification-token hash/expiry/send timestamps, `PASSWORD CHANGE REQUIRED`,
  `TEMPORARY PIN EXPIRES AT`, and created/updated timestamps.
- **Faculty:** `FacultyID`, `FullName`, `Password`, and `Role`. Faculty passwords remain
  plaintext in the sheet by design. The backend reads them only to verify faculty login;
  API responses omit the `Password` column.
- **Groups:** `SUBJECT`.
- **Question Bank:** `POSITION`, `ACTIVE`.
- **Evaluation Cycles:** `OPEN AT`, `CLOSES AT`, `CREATED BY`, `UPDATED BY`, timestamps.
- **CycleQuestions:** `CYCLE ID`, `CYCLE QUESTION ID`, `QUESTION ID`, `CATEGORY`,
  `POSITION`, `TYPE`, `REQUIRED`, `QUESTION TEXT SNAPSHOT`, and `MIGRATION STATUS`.
  A snapshot preserves the exact question used by that cycle.
- **Ratings:** `EVALUATION ID`, `CYCLE QUESTION ID`, `UPDATED AT`.
- **Evaluations:** cycle/evaluator/target IDs, draft/submitted status, feedback, and timestamps.
- **AuthSessions:** hashed session token, student ID, expiry, revocation, and created time.
- **Results Summary:** existing derived-data tab; the current result API computes from
  submitted `Evaluations` and `Ratings` without rewriting existing summary rows. No
  final-rating formula is implemented.

The four rating categories are **Requirements and Planning**, **Design and Development**,
**Final Software Project Completion**, and **Research**. Capstone 1 and Software
Engineering 1 use the first two; Capstone 2 and Software Engineering 2 use the latter two.
The Question Bank contains 40 numeric `RATING` questions and one `TEXT` Overall Feedback
question. Cycle creation snapshots exactly 10 active `RATING` questions per selected
category. Feedback is optional unless the numeric average is below 7.5; it never
contributes to numeric results. If the existing Question Bank has no populated
`POSITION` values, snapshot positions are derived by category from the existing row
order; the Question Bank cells themselves are not changed. Populated positions must be
positive integers and unique within each rating category.

Student passwords are stored only as salted PBKDF2-HMAC-SHA-256 hashes. The Faculty tab
uses the `Password` column directly and does not hash faculty passwords. Faculty
credentials are compared on the Apps Script backend and never returned through the API,
but spreadsheet editors can read them. Restrict spreadsheet sharing and use strong,
unique faculty passwords. The student Apps Script hasher uses 600,000 iterations;
the HMAC/SHA-256 rounds run in JavaScript with precomputed HMAC pad states, avoiding an
Apps Script Utilities call on every iteration. Run `testPasswordHasher()` for quick
reference-vector checks, then run `testPasswordHasherProductionOnce()` once to verify
the 600,000-iteration output and measure runtime in Apps Script. Authentication endpoints
fail closed unless Script Property `AUTH_ENABLED` is exactly `true`. Student matching uses
`EMAIL` and `STUDENT ID`; Faculty matching uses `FacultyID` and the plaintext `Password`
column. Configure `CITU_EMAIL_DOMAIN` and `SPREADSHEET_ID` in Script Properties for
student registration. Keep `AUTH_ENABLED` unset until the hasher, deployment, and browser
transport checks pass. Production also requires `AUTH_ENABLED=true` once those checks pass.

Registration looks up the Student ID in the Students roster, updates that unclaimed
roster row with the submitted email, then emails an eight-digit temporary PIN. A submitted
email already assigned to another student is rejected; completed accounts cannot change
their email through registration. The PIN is stored as a password hash, expires after
30 minutes, and requires a password change before any other authenticated API operation.
The email submission timestamp is recorded before sending, so it records the
attempt/cooldown time; it does not prove that MailApp accepted or delivered the message.
The registration response is successful only when `MailApp.sendEmail()` returns normally
on the eligible registration path. That return confirms service acceptance, not delivery
to the inbox. `doPost()` catches exceptions and returns JSON, so an Apps Script execution
can show **Completed** even when its JSON response is an error.

Registration email diagnostics log the MailApp submission start, acceptance, or failure.
Logs mask the recipient and never include passwords, temporary PINs, verification tokens,
or verification URLs. To send a separate single diagnostic message, set `EMAIL_DIAGNOSTIC_RECIPIENT` to
the designated test inbox in the backup project's Script Properties, then run
`testPeerTrackEmailService()` once from that project's Apps Script editor. It requires the
same test-only `APP_ENV`, spreadsheet-ID, and confirmation properties as the editor test;
it sends one message per invocation and reports `acceptedByMailApp` plus any sanitized
error. Acceptance is not delivery confirmation. This function does not modify Sheets.

No `appsscript.json` manifest is included in this repository, so the actual project's
OAuth scopes cannot be confirmed here. If its manifest explicitly sets `oauthScopes`, it
must include `https://www.googleapis.com/auth/script.send_mail`; the deploying account
must also authorize the requested MailApp permission.

## Current Apps Script API

Requests use JSON `{ "action": "...", ... }` bodies sent as `text/plain` to `doPost`.
Successful responses use `{ "success": true, "data": ... }`; errors use
`{ "success": false, "error": { "code": "...", "message": "..." } }`.

- `GET ?action=health`
- `POST auth.register`, `auth.login`, `auth.facultyLogin`, `auth.changePassword`,
  `auth.logout`, `auth.me`
- `GET ?action=auth.verify&token=...`
- `POST admin.cycles.list`, `admin.cycles.create`, `admin.cycles.setStatus`
- `POST student.groups.list`, `student.profile`
- `POST admin.groups.list`, `admin.questions.list`
- `POST questions.forCycle`
- `POST evaluations.dashboard`, `evaluations.get`, `evaluations.saveDraft`,
  `evaluations.submit`
- `POST admin.results.cycle`

Administrator operations require an active session and `ROLE=ADMIN` on the student roster
or Faculty row. Faculty login uses `FacultyID` plus the `Password` sheet value, creates the
same hashed-token server-side session as student login, and returns only the account's
name and role with the session profile. Faculty credentials are never returned by the API.
Faculty accounts currently need `Role=ADMIN` to use the existing admin workspace. Student
registration and email/PIN flows remain unchanged.
Student evaluation operations verify the session, subject, group membership, open cycle,
no-self-rating rule, rating range/step, required answers, duplicate evaluation, and
submitted immutability. Once every peer has completed a category, submissions are also
blocked if all peers have the same unrounded average for that category; the evaluator is
excluded, and earlier peer submissions remain allowed while the group is incomplete. The
frontend warns live within affected categories using saved peer ratings and current edits.
The legacy `auth.verify` route remains for older verification links and displays a styled
result page; new registrations use the emailed temporary PIN instead. Keep
`AUTH_ENABLED` unset until the hasher, email flow, and deployment access checks pass.

The `CycleQuestions` migration appends `CYCLE QUESTION ID` if absent, assigns IDs only
where missing, and preserves existing values and row order. It repairs a blank Ratings
reference only when `(CYCLE ID, QUESTION ID)` resolves to exactly one snapshot. Missing,
ambiguous, duplicate, or mismatched references are reported and not guessed. Existing
incomplete/outdated snapshots are marked `LEGACY_REVIEW` and excluded from live
evaluation/results; new cycle snapshots are `ACTIVE`. Review every migration report
before deciding whether any legacy rows need manual remediation. The older compact-name
tabs and their differing contents remain untouched.

Local verification is not live verification. `backend/backend.test.cjs` runs an
in-memory Apps Script/Sheets mock, and frontend tests mock API responses. They do not
prove that a deployed web app can read/write the actual spreadsheet.

For a dedicated test Apps Script project, set Script Properties `APP_ENV=test`,
`SPREADSHEET_ID` and `TEST_SPREADSHEET_ID` to the same test spreadsheet ID,
`PRODUCTION_SPREADSHEET_ID` to the production spreadsheet ID, and
`DEV_TEST_CONFIRMATION` to exactly
`I CONFIRM THIS IS A NON-PRODUCTION SPREADSHEET`. Leave `AUTH_ENABLED` unset.

Run these functions in order:

1. `getPeerTrackSheetReport()` — inspect current canonical and preserved legacy tabs.
2. `setupPeerTrackSheets()` — add only missing headers/tabs in the test spreadsheet.
3. `getPeerTrackSheetReport()` — review all remaining missing headers and blocked tabs.
4. `migrateCycleQuestionIds()` — review its generated IDs, reference repairs, and
   unresolved/ambiguous-reference report.
5. `testEditorEvaluationRoundTrip()` — verify backend draft, submit, and result
   persistence in the dedicated test spreadsheet. It creates uniquely tagged temporary
   records and deletes only records matching those generated IDs.

Do not run `setupPeerTrackSheets()`, `migrateCycleQuestionIds()`, or
`testEditorEvaluationRoundTrip()` against production. The editor round-trip has not been
run from this repository environment.

## Before production

After validating on the dedicated test deployment, configure production Apps Script
properties (`SPREADSHEET_ID` and `CITU_EMAIL_DOMAIN`) and set `AUTH_ENABLED=true`, then
deploy a new Apps Script web app version. In Vercel, set server-side
`PEERTRACK_API_URL` to that deployment's `/exec` URL and set
`PEERTRACK_BROWSER_WRITES_ENABLED=true`; redeploy so the proxy accepts the login POST.
Keep these values server-side, never in `VITE_` variables. Leave the proxy write flag
off until the authentication and unauthorized-access checks are complete; enable it on
the verified deployment so browser sign-in requests can reach Apps Script.

Confirm the official CIT-U email domain, temporary-PIN email delivery, Faculty role
provisioning, and final-rating formula. The source of self-ratings is unresolved: peer evaluations
reject self-ratings, so the result API currently returns `selfRating: null` rather than
inventing a separate self-assessment flow. Permitted profile/group update fields are
also undefined. Browser CORS, email delivery, and the protected end-to-end flows still
require verification against the dedicated test deployment.
