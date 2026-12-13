# PeerTrack Architecture

**Project:** PeerTrack  
**Purpose:** Secure CIT-U Technopreneurship peer evaluation  
**Status:** Approved architecture baseline; some academic policies and institutional identity-provider details remain to be confirmed.

## 1. Goals

PeerTrack will replace or improve the existing Technopreneurship peer evaluation workflow. The system must let authorized students assess their teammates across three categories:

- Documentation: 10 questions
- Software: 10 questions
- Research: 10 questions

The system must protect student identity and evaluation confidentiality, prevent unauthorized self-registration and duplicate submissions, enforce team and evaluation-period boundaries on the server, and provide authorized instructors/administrators with controlled roster, evaluation, and reporting tools.

The 30 question texts have not yet been supplied. Do not invent them or present generic questions as instructor-approved. The application must let an authorized administrator configure all questions and prevent an evaluation cycle from being published until it contains exactly 10 valid questions in each required category.

## 2. Architectural principles

1. Use a modular monolith. Do not introduce microservices, message brokers, or multiple databases without a demonstrated need.
2. Keep a React/TypeScript frontend and Spring Boot REST backend in one Git repository.
3. The frontend is a presentation client. The backend is the authority for authentication, authorization, scoring, deadlines, submission state, and reporting visibility.
4. Use institutional OIDC authentication when CIT-U's supported identity provider and app registration details are available. A verified email or domain alone is not sufficient authorization; access also requires a match to an approved roster record.
5. No public self-registration. Students must be provisioned through an authorized roster import or administrative workflow.
6. Use PostgreSQL and versioned Flyway migrations. Do not rely on Hibernate schema auto-update in production.
7. Keep real student data, credentials, provider secrets, tokens, and detailed rating content out of source control and logs.
8. Keep requirements that are not yet confirmed configurable, documented, and disabled by default where they could change grading or confidentiality.

## 3. Technology stack

### Frontend

- React
- TypeScript
- Vite
- React Router
- Tailwind CSS with a consistent token-based design system
- Biome for formatting/linting
- Vitest and React Testing Library for tests
- npm with a committed lockfile

Use mutually compatible stable releases available when implementation starts. Avoid prerelease dependencies unless explicitly justified.

### Backend

- Java 25 LTS
- Spring Boot 4.2.x, using the latest compatible stable patch available when implementation starts
- Spring Web MVC
- Spring Security with OAuth 2.0 / OpenID Connect login
- Spring Data JPA / Hibernate
- Jakarta Bean Validation
- Gradle Kotlin DSL with the Gradle Wrapper
- Flyway migrations
- PostgreSQL JDBC driver
- springdoc-openapi only if useful for the team and appropriately restricted in production
- JUnit and Spring test support
- Testcontainers for PostgreSQL integration tests where practical

Do not copy WILQ's custom username/password registration flow or its JWT access/refresh token design without a specific reason. Prefer a server-managed session with Secure, HttpOnly cookies and CSRF protection for the browser application.

### Database and hosting

- PostgreSQL hosted on Supabase is the proposed database option.
- The Spring backend connects to PostgreSQL using a server-side connection string and least-privilege database credentials.
- Never expose database credentials or service-role secrets to the frontend.
- Choose an application host later. Prefer one site origin for the frontend and API in production, with HTTPS.

### CI

GitHub Actions should run frontend lint/typecheck/tests/build and backend tests/build. Backend integration tests should use PostgreSQL, not a different database engine.

## 4. High-level request and identity flow

1. A student chooses institutional sign-in.
2. Spring Security performs the OIDC authorization-code flow against the configured, trusted CIT-U identity provider.
3. The backend validates the issuer, signature, audience, expiry, nonce/state as applicable, verified email claim and approved email-domain policy.
4. The backend maps the stable `(issuer, subject)` identity to an existing, active student record. The first login may match a roster entry through a verified, normalized institutional email, but an email address by itself must not create a student or grant access.
5. If no active roster match exists, deny application access and show a safe message. Do not silently create a student account.
6. Authorization comes from PeerTrack's database records and server-side permissions, not user-editable client claims.
7. For protected requests, check the current account status, role, group membership, evaluation cycle, target membership, and submission state as appropriate.

The exact CIT-U provider is unconfirmed. Use standard Spring Security OIDC configuration controlled by environment variables and document the required issuer, client ID, client secret, redirect URI, and approved email domain(s). Do not fabricate provider credentials or claim that school login is operational until real configuration is supplied and tested.

For local UI work, an optional mock identity provider may exist only in an explicitly enabled local/development profile. It must use fake users, visibly label itself as development-only, refuse to activate in production, and never be a production authentication fallback. Automated tests should mock OIDC identities rather than bypass security checks.

## 5. Suggested repository layout

```text
PeerTrack/
├── README.md
├── ARCHITECTURE.md
├── docs/
│   ├── SECURITY.md
│   ├── DATA_MODEL.md
│   ├── API.md
│   ├── SETUP.md
│   └── OPEN_DECISIONS.md
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── student/
│   │   │   ├── evaluation/
│   │   │   ├── questions/
│   │   │   ├── teams/
│   │   │   ├── reporting/
│   │   │   └── admin/
│   │   ├── layouts/
│   │   ├── routing/
│   │   ├── styles/
│   │   └── types/
│   ├── package.json
│   └── vite.config.ts
├── backend/
│   ├── build.gradle.kts
│   ├── gradlew
│   └── src/
│       ├── main/java/.../peertrack/
│       │   ├── config/
│       │   ├── security/
│       │   ├── auth/
│       │   ├── student/
│       │   ├── team/
│       │   ├── evaluation/
│       │   ├── question/
│       │   ├── reporting/
│       │   ├── admin/
│       │   ├── audit/
│       │   └── common/
│       ├── main/resources/
│       │   ├── application.yml
│       │   └── db/migration/
│       └── test/
├── .github/workflows/
└── .env.example
```

Package names may be adjusted for idiomatic Spring Boot design, but keep clear boundaries and avoid one giant controller or service. Use controllers, request/response DTOs, application services, repositories, entities, mappers, security/configuration, and centralized error handling, inspired by WILQ's separation of concerns.

## 6. Roles and authorization

Initial roles:

- `STUDENT`: evaluate authorized teammates, save drafts if permitted, submit their own evaluations, and view permitted status/results only.
- `INSTRUCTOR`: manage assigned class offerings/evaluation cycles and view permitted reports.
- `ADMIN`: manage application-wide roster imports, identity mappings, role assignments, and system configuration.

Role grants must be server-controlled and audited. Never accept a role or ownership relationship from an ordinary request body. Establish the initial administrator through an explicit, documented bootstrap mechanism using a trusted configured identity or a deliberate database-admin operation; never make the first arbitrary registrant an administrator.

Every endpoint must be deny-by-default. The service layer must enforce resource-level authorization, not merely route-level role checks. Prevent insecure direct object reference (IDOR) attacks by deriving the actor from the authenticated server principal and verifying that the target is within the actor's allowed scope.

## 7. Logical domain model

The following is a logical baseline, not a demand to use these exact table names. Define and document relationships, cardinality, constraints, deletion policy, and indexes before migrations are finalized.

- `student`: internal UUID, normalized institutional email, display name, optional imported student number, active status, created/updated timestamps. Keep personally identifying fields to the minimum needed.
- `external_identity`: student reference, trusted issuer, stable OIDC subject, verified email/verification metadata. Unique `(issuer, subject)` and prevent a provider identity from attaching to multiple students.
- `application_role` / role assignment: server-controlled roles.
- `class_offering`: semester/section or class context where needed.
- `team`: project/group record scoped to a class offering.
- `team_membership`: student, team, status, and effective period if membership history is needed. Enforce no ambiguous active membership within the relevant course context.
- `evaluation_cycle`: class/team scope, status (`DRAFT`, `PUBLISHED`, `OPEN`, `CLOSED`, optionally `ARCHIVED`), open/close timestamps, scoring settings, version and audit metadata.
- `assessment_question` or question template: category (`DOCUMENTATION`, `SOFTWARE`, `RESEARCH`), order, wording, active/draft status and author. A published cycle must preserve a stable snapshot of the exact question wording so later edits cannot silently change an in-progress or completed assessment.
- `cycle_question`: the immutable question wording/order/category used in a specific published cycle, with exactly 10 questions per category when publishing.
- `peer_evaluation`: cycle, evaluator student, target student, draft/submitted status, timestamps and version. Unique one-per `(cycle, evaluator, target)` and reject self-evaluation by default unless an explicitly approved cycle policy changes this.
- `criterion_response`: evaluation reference, cycle-question reference, numeric rating, optional note only if allowed, timestamps. Unique per `(peer_evaluation, cycle_question)` and validate the scale on the server.
- `evaluation_justification`: evaluation reference, explanation text and timestamps. Required by the server when the configured low-rating policy requires it.
- `cycle_policy` or fields on `evaluation_cycle`: configurable scoring scale/threshold, self-evaluation rule, perfect-score rule, and other explicitly approved policies.
- `audit_event`: actor, action, target type/ID, timestamp, request/correlation ID, safe metadata and reason where required. Do not log passwords, access tokens, raw request bodies, or private rating text.
- Optional future entities: inactive/non-member reports and Kano feature-survey responses. They are not core grading inputs unless the instructor explicitly enables them.

Use UUID identifiers where appropriate, foreign keys, indexes, not-null constraints, normalized unique email fields, and database constraints to reinforce rules. Do not rely on frontend validation alone.

## 8. Evaluation rules

Initial configurable defaults, requiring instructor confirmation before a real evaluation is opened:

- Rating scale: 1 through 10.
- Categories: Documentation, Software, Research.
- Required questions: exactly 10 per category, 30 total per published cycle.
- Initial aggregate: unweighted arithmetic mean across completed question responses unless a confirmed scoring policy specifies otherwise.
- Low-rating justification threshold: 7.5/10, based on the existing system's stated policy. Make this configurable and document whether it applies to each target's overall average. Require a non-empty explanation on the server when the configured rule is triggered.
- Self-rating: disabled by default.
- Perfect-score maximum: not enabled until the instructor confirms the exact meaning and enforcement scope. If supported, model it as a cycle policy and validate transactionally on the backend.
- Evaluation window: the backend enforces opening/closing dates and cycle status using server time.
- Submission: the server checks required answers and justifications, then atomically marks the evaluation submitted. Repeated requests must not create duplicates or alter a locked submission.
- Reopening/editing after submission requires an authorized action, a recorded reason, and an audit event.

Students should be able to save drafts and review before submission if allowed by the cycle. Once submitted, responses should be immutable to the student unless an authorized reopening workflow is used.

The exact 30 question texts are not yet known. Do not fill them with invented “official” rubric content. Provide a question-management screen and seed category definitions only. An administrator must enter/approve 10 questions per category before publication.

## 9. Anonymity and reporting

- Peer-facing views must not disclose who submitted a particular rating or justification.
- Student endpoints should normally expose only the student's own completion state and permitted aggregate results, never another student's private responses.
- Instructors should receive aggregate reports by default. If individual-level access is later approved, place it behind a distinct permission, make access explicit, and audit each access/export.
- Do not rely on hiding a frontend column; response DTOs and server authorization must omit unauthorized identity data.
- Consider minimum group size and suppression rules if aggregates could indirectly identify a rater.
- Provide safe reporting exports only for authorized roles. Escape spreadsheet formula-leading characters in CSV output.

## 10. Legacy features from the reference system

The existing screenshots include low-rating explanations, an eight-feature Kano survey, inactive/non-member reporting, navigation between teammate assessments, mobile support, dark mode, bulk rating, and a “only one perfect rate” feature.

Do not silently treat every legacy feature as confirmed for the new grading workflow. Keep the domain extensible and document these in `docs/OPEN_DECISIONS.md`. The low-rating justification is part of the initial configurable scoring policy. The Kano survey, inactive-member reporting, and perfect-score restriction should be optional/configurable or a later phase until the instructor confirms their exact rules. Never let a peer's unreviewed report automatically remove a team member from the official roster.

## 11. API conventions

- Use a clear `/api` prefix and resource-oriented endpoints.
- Expose `/api/auth/me` or equivalent to report the current authenticated account and capabilities; never return tokens or secrets.
- Use request DTO validation and response DTOs. Never serialize JPA entities directly.
- Use consistent `ProblemDetail`-style or equivalent structured error responses without stack traces, SQL text, or sensitive values.
- Return appropriate HTTP statuses, including 401 for unauthenticated, 403 for unauthorized, 404 where not revealing existence is safer, and 409 for state/uniqueness conflicts.
- Add pagination and bounded filtering to large administrative and reporting lists.
- Generate and return a request/correlation ID for diagnostics.
- Publish API documentation only where appropriate; restrict or disable public interactive API docs in production.

## 12. Session and application security

- Use Spring Security OIDC login and server-side session management for the browser application. Do not build a custom password database or expose long-lived tokens to JavaScript without a strong, documented need.
- Use Secure, HttpOnly cookies in production, an appropriate SameSite setting, HTTPS, cookie path/domain scoping, session ID rotation after login, idle/absolute session expiration, and reliable logout/session invalidation.
- Keep CSRF protection enabled for cookie-authenticated state-changing requests. Implement a correct SPA CSRF token exchange and test it.
- Configure CORS narrowly for known local development origins and production origins; never allow arbitrary origins with credentials.
- Use security headers, safe content-type handling, sensible request/body limits, server-side validation, and safe error handling.
- Validate trusted OIDC issuer, client audience, signature and expected claims through standard library behavior. Never trust email text supplied in a form.
- Use rate limiting or abuse controls for sensitive endpoints where practical, especially OIDC callback-adjacent flows, imports, and submission endpoints.
- Keep OIDC secrets, DB credentials, and encryption keys in deployment secret management/environment variables. Provide only placeholder names in `.env.example`.
- Redact personal data from logs. Never put ratings, justification text, session identifiers, cookies, tokens, or student numbers into application logs.
- Keep `/actuator`, API docs, debug routes, and development-only authentication unavailable to normal public users in production.

## 13. Database integrity and performance

- Use Flyway migrations with reviewable numbered SQL files.
- Production `ddl-auto` must be `validate` or equivalent safe validation, never `update` or `create-drop`.
- Use database constraints for uniqueness and relationships; implement transactional service methods for multi-row submission and policy checks.
- Add indexes to common filters and joins such as cycle/team/status, active team membership, evaluator/target/cycle, submitted timestamp, and category/order.
- Avoid N+1 query patterns. Use projections, fetch plans, or targeted aggregate queries for reports.
- Use pagination for roster, submissions and reports. Avoid loading entire cohorts to compute one summary.
- Add optimistic locking/version checks or appropriate row locking for conflicting submissions and any configurable single-perfect-score rule.
- Avoid destructive cascade deletes for submitted evaluations. Prefer archival/deactivation and explicit retention policy.

## 14. Testing requirements

Frontend:
- Type checks, lint/format checks, unit/component tests and production build.
- Tests for required responses, step navigation, draft preservation, threshold explanations, error states, accessibility basics and responsive layouts.

Backend:
- Unit tests for scoring and justification rules.
- Integration tests against PostgreSQL using Testcontainers or an equivalent reproducible PostgreSQL test environment.
- Flyway migration tests on a clean database.
- OIDC success/failure tests, including unverified email, incorrect issuer/audience, missing roster record, inactive student and duplicate identity mapping.
- Authorization tests for student/instructor/admin role boundaries and group/cycle/target access.
- Negative security tests: student cannot change their role, submit for another evaluator, evaluate a non-team member, access another rater's identity, edit a submitted evaluation, reopen a cycle, or bypass deadlines.
- Concurrency/idempotency tests for duplicate submissions and database uniqueness policies.
- Verify no production secrets or real student data are required to run tests.

CI must run all relevant checks and fail on compilation, typecheck, test, lint, migration or build errors.

## 15. UI requirements

Use a clean, professional, restrained design with clear hierarchy and consistent spacing. Avoid a crowded or “AI-generated template” appearance. Build accessible reusable components and semantic forms. The app must work on desktop, tablet and mobile. Light mode is required; dark mode is an optional feature unless confirmed. Provide clear loading, empty, validation, saved-draft, submitted, expired-session, unauthorized and error states.

Student workflow baseline:
1. Sign in through approved institutional authentication.
2. Verify active roster and evaluation eligibility.
3. See assigned class/team and evaluation availability.
4. Evaluate eligible teammates across Documentation, Software and Research.
5. Provide required low-rating explanations when policy demands them.
6. Review and submit; see a neutral confirmation and permitted completion status.

Instructor/admin workflow baseline:
1. Import/maintain the approved roster and teams.
2. Create evaluation cycles and dates.
3. Configure and approve exactly 10 questions per category.
4. Preview and publish the cycle only when valid.
5. Monitor completion and close the cycle.
6. View only authorized reports and manage exceptions with audit logging.

## 16. Documentation required

Maintain:

- `README.md`: project purpose, stack, quick start, available scripts, and links to docs.
- `ARCHITECTURE.md`: system context, component boundaries, identity flow, major decisions and a Mermaid architecture diagram.
- `docs/SECURITY.md`: threat model, authentication, authorization, anonymity, session/CSRF strategy, secrets management and deployment checklist.
- `docs/DATA_MODEL.md`: ERD in Mermaid, relationships, constraints and indexes.
- `docs/API.md`: core endpoints and access rules.
- `docs/SETUP.md`: prerequisites, local run instructions, environment variables, migrations and tests.
- `docs/OPEN_DECISIONS.md`: unresolved institutional configuration and grading/policy decisions. Clearly label defaults as provisional.

## 17. Deployment and readiness gates

The app may be developed locally with fake identities and test fixtures. It must not be represented as production-ready until all these gates pass:

- CIT-U OIDC provider is configured with verified registration details and tested redirects/callbacks.
- Authorized student roster has been loaded and validated by the responsible instructor/administrator.
- The actual 30 question texts and scoring rules have been approved and configured.
- Security tests pass, including student cross-team access denial and anonymity protections.
- A production PostgreSQL database has migrations applied and backups/retention configured.
- Production HTTPS, secure cookies, allowed origins and secrets are configured.
- Reports/exports and instructor visibility have been approved.
