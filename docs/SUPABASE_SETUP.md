# Supabase setup for PeerTrack

PeerTrack uses Supabase as hosted PostgreSQL only. React never connects directly to the database. The Spring Boot backend uses a server-side PostgreSQL JDBC connection, keeping database credentials out of browser code.

## Project selection

Create a separate Supabase project named PeerTrack. Do not apply PeerTrack migrations to the existing project named HIPOS unless you have intentionally decided to use that production database for PeerTrack. The migration creates evaluation tables and revokes direct Data API permissions for Supabase's anon and authenticated roles.

The connected organization currently appears as HIPOS. Confirm which organization to use before creating the project, and keep the database password in a password manager or deployment secret store.

## Database connection

Open the new project's database connection panel and choose the connection mode that suits your application host. Supabase direct connections can be appropriate for long-lived backend processes when IPv6 connectivity is supported. For an IPv4-only host, use the session pooler connection details provided by Supabase. Keep SSL required.

Official documentation: https://supabase.com/docs/guides/database/connecting-to-postgres

Required backend environment variables:
- SPRING_PROFILES_ACTIVE=supabase
- SPRING_DATASOURCE_URL: the JDBC-formatted URL from the dashboard, with SSL required (for example, append ?sslmode=require if needed)
- SPRING_DATASOURCE_USERNAME: the exact database user shown for the selected connection mode
- SPRING_DATASOURCE_PASSWORD: the database password

Do not put these in VITE_* variables. Never expose a Supabase secret/service-role key in React. This application does not need a Supabase publishable key in the browser because all reads and writes go through the Spring API.

## Apply migrations

The backend runs Flyway migrations on startup. For a new, empty PeerTrack database:
1. Configure the backend's Supabase JDBC secrets.
2. Start the backend with SPRING_PROFILES_ACTIVE=supabase.
3. Check GET /api/health and backend logs.
4. Verify flyway_schema_history and inspect the tables in the Supabase dashboard.

Migrations included in the repository:
- V1__init.sql: PeerTrack's initial normalized relational schema.
- V2__secure_supabase_api_access.sql: enable RLS and revoke direct table access from Supabase's browser Data API roles.

Do not create the schema manually and then start Flyway on the same database without a deliberate Flyway baseline/reconciliation plan. Migrations should remain the source of truth. After migration, run Supabase security/performance advisors and verify the actual access behavior.

## Institutional sign-in

The hosted profile intentionally requires actual OIDC provider details:
- PEERTRACK_ALLOWED_EMAIL_DOMAINS: the exact institution-approved domain(s), confirmed by CIT-U
- OIDC_ISSUER_URI: issuer URL from the institution's approved OIDC provider
- OIDC_CLIENT_ID and OIDC_CLIENT_SECRET: credentials created for this application
- PEERTRACK_BOOTSTRAP_ADMIN_EMAIL: the exact verified institutional email authorized to become the first administrator

Register the redirect URI on the identity provider as the public backend URL plus:

    /login/oauth2/code/school

Do not assume that cit.edu or any specific provider/issuer is correct until CIT-U confirms it. The hosted OIDC implementation validates provider identity, verified email, domain, and a matching active roster record. It creates an admin only for the explicitly configured bootstrap email. Remove the bootstrap setting after the first trusted admin has signed in. For all other users, an approved roster entry is required.

## Initial administrator workflow

1. Deploy and configure the backend's hosted profile and OIDC secrets.
2. Sign in with the exact configured bootstrap administrator identity.
3. Use the admin screen to import the authorized roster. Include student email, display name, role(s), and class/team assignments as required.
4. Create a cycle and enter the actual instructor-approved questions.
5. Save exactly 10 real questions under each of DOCUMENTATION, SOFTWARE, and RESEARCH.
6. Publish the cycle, then open it when the configured time window starts.
7. Verify a student can only see their assigned team, save a draft, submit exactly once, and cannot edit a submitted evaluation.

The backend exposes the admin routes listed in the root README. All mutations require the session CSRF token.

## Security model and limitations

- Supabase RLS is enabled and direct table access is revoked for the default browser API roles. The trusted backend connection is server-side.
- RLS does not replace application authorization. The backend validates role, roster, team, cycle, submission status, and rating rules.
- Submitted evaluations are locked at the API. Student endpoints return only the current user's own drafts and do not expose rater identity in peer-facing views.
- The backend profile and database integration are implemented here, but a real hosted connection cannot be verified until the separate project, database password, backend host, and approved OIDC registration are configured.
- The official question text is intentionally not in source control; do not publish with invented questions.
- The admin screen handles roster import and cycle/question setup. Instructor reporting/export and an instructor dashboard are still future work.
