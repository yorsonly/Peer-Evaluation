# PeerTrack
Technopreneurship Peer Evaluation System

PeerTrack is a modular peer-evaluation system for CIT-U classes. It uses roster-backed
institutional authentication, server-side sessions, immutable cycle question snapshots,
and role-based reporting.

## Current implementation

- Flyway PostgreSQL baseline schema
- Configurable evaluation policy and server-side submission validation
- Unit tests for rating averages, justification rules, and submission window checks
- React/Vite responsive evaluation workflow shell
- Docker Compose local PostgreSQL setup

The approved 30-question rubric is not included. Administrators must enter and approve
10 questions per category before a cycle can be published.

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
