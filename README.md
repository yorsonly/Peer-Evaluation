# PeerTrack
Technopreneurship Peer Evaluation System

PeerTrack is a prototype peer-evaluation system for CIT-U classes. The planned production
architecture uses roster-backed institutional authentication, server-side sessions,
immutable cycle question snapshots, and role-based reporting.

## Current implementation

- Flyway PostgreSQL baseline schema
- Configurable evaluation policy and server-side submission validation
- Unit tests for rating averages, justification rules, and submission window checks
- React/Vite mock login, registration, profile, dashboard, evaluation workflow, and an admin UI preview for periods and results
- Docker Compose local PostgreSQL setup

The frontend demo does not connect to the backend or a database. Login accepts any valid
email and non-empty password; registration and profile changes are temporary. Ratings and
drafts remain in memory for the current browser session. Its sample questions are not an
approved course rubric. The admin preview also keeps period changes in memory and shows no
student results; trusted admin authentication and connected admin APIs are not implemented.
Administrators must enter and approve 10 questions per category before a real cycle can be
published.

## Quick start

### Backend

```powershell
docker compose up -d postgres
cd backend
.\gradlew.bat test
.\gradlew.bat bootRun
```

The local Spring profile connects to the PostgreSQL service on `localhost:5432`.
Its development defaults match `docker-compose.yml`; set `SPRING_DATASOURCE_URL`,
`SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` to override them.
Wait for PostgreSQL to finish starting before running `bootRun`.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173`; the backend convention is `/api`.
The admin UI preview is available directly at `http://localhost:5173/admin`.

Use `student@peertrack.test` and `peertrack123` to sign in to the local demo. The
frontend accepts any valid email with this demo password; authentication is not
connected to the backend.
