# PeerTrack

Technopreneurship Peer Evaluation System for CIT-U.

PeerTrack is a React/TypeScript application with a Spring Boot API and PostgreSQL database. Supabase is the intended hosted PostgreSQL provider. The browser communicates with the backend only; the database URL/password must stay on the backend host and never be added to frontend environment variables.

## Live functionality in this branch

- The student workspace, current team, cycle status, and teammate completion statuses load from PostgreSQL.
- Published cycle questions load from the immutable database snapshot; there are no placeholder teammates or invented rubric questions.
- Students can save drafts, update answers while the cycle is open, submit once, and no longer edit a submitted evaluation.
- The server checks active roster/team membership, self-rating policy, cycle open/close times, valid ratings, duplicate answers, completeness, and low-average justifications.
- Admins can import roster entries, create evaluation cycles, enter the real 30 question texts, publish the snapshot, and open/close a cycle.
- Local development has a non-production sign-in helper that can select only an existing active database roster entry and its stored role. It cannot create a student or grant privileges.
- Hosted sign-in uses OIDC and is restricted to an institution-approved email domain and an active roster record.
- Flyway migrations create the schema and protect PeerTrack tables from direct Supabase Data API access.

The 30 official question texts are deliberately not included. Enter the wording approved by the instructor before publishing a cycle.

## Local development

Prerequisites: Java 25, Node.js compatible with the Vite version in frontend/package.json, npm, and Docker Desktop (or another local PostgreSQL server).

1. Start local PostgreSQL from the repository root:

       docker compose up -d postgres

2. Start the backend:

       cd backend
       $env:SPRING_PROFILES_ACTIVE = "local"
       .\gradlew.bat test
       .\gradlew.bat bootRun

3. In a second terminal, start the frontend:

       cd frontend
       npm ci
       npm run dev

4. Open the Vite URL printed by the dev server, normally http://localhost:5173. The Vite proxy sends API and OIDC requests to http://localhost:8080.

The local configuration uses the development-only database credentials in docker-compose.yml. Never use those credentials outside your local machine.

### Local test account

The app does not seed fake students or a fake rubric. Before testing the UI, add a test roster account and role to your local development database only (never to a shared database with real students). For example, connect to the local Postgres database and run:

    INSERT INTO student (id, email, display_name, active, created_at, updated_at)
    VALUES (gen_random_uuid(), 'local-admin@example.test', 'Local Admin', true, now(), now())
    ON CONFLICT (email) DO NOTHING;

    INSERT INTO role_assignment (id, student_id, role, created_at)
    SELECT gen_random_uuid(), id, 'ADMIN', now()
    FROM student WHERE lower(email) = 'local-admin@example.test'
    ON CONFLICT (student_id, role) DO NOTHING;

For a student account, use a different local-only email and assign STUDENT. The local login screen only checks that the account already exists and has a database role. Do not use this helper as production authentication.

## Supabase and production login

Read docs/SUPABASE_SETUP.md before setting up the hosted database. Use a dedicated Supabase project for PeerTrack. The currently connected Supabase account has a project named HIPOS, which this branch does not modify.

Required backend-only secrets/configuration:
- SPRING_PROFILES_ACTIVE=supabase
- SPRING_DATASOURCE_URL using Supabase's server-side JDBC connection URL with SSL required
- SPRING_DATASOURCE_USERNAME
- SPRING_DATASOURCE_PASSWORD
- PEERTRACK_ALLOWED_EMAIL_DOMAINS for the domain confirmed by CIT-U
- OIDC_ISSUER_URI, OIDC_CLIENT_ID, and OIDC_CLIENT_SECRET from an approved identity-provider app registration
- PEERTRACK_BOOTSTRAP_ADMIN_EMAIL for the first trusted administrator; remove it after that identity is provisioned

The hosted profile uses secure session cookies and fails closed if the OIDC provider, allowed domain, or roster entry does not validate. A verified email address or the string typed into a form is not enough. CIT-U's actual identity-provider issuer and app registration are not included in this repository and must not be guessed.

## Admin API routes

Every route below requires an authenticated account with the ADMIN role, plus the CSRF header for writes.

- GET /api/admin/classes
- GET /api/admin/roster
- POST /api/admin/roster/import
- GET /api/admin/cycles
- POST /api/admin/cycles
- PUT /api/admin/cycles/{cycleId}/questions
- POST /api/admin/cycles/{cycleId}/publish
- POST /api/admin/cycles/{cycleId}/open
- POST /api/admin/cycles/{cycleId}/close

The application includes a basic admin setup screen for these operations. The questions payload needs exactly 10 questions each for DOCUMENTATION, SOFTWARE, and RESEARCH, with each category's positions from 1 to 10.

## Verification and remaining production work

Run npm run typecheck, npm run lint, npm test, and npm run build in frontend, plus ./gradlew test in backend.

Before real class data is used, the project must have a dedicated Supabase project configured, Flyway migrations applied and verified, an institution-approved OIDC app registered, a private roster imported by an authorized administrator, and the actual question set supplied by the instructor. Deploy the backend with its server-side database/OIDC secrets and HTTPS. Do not commit .env, real roster exports, rating records, or secret values.
