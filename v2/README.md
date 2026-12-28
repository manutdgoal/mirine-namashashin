# Mirine Archive V2 — Foundation

This is an isolated V2 application scaffold. The legacy production site at the repository root is not modified.

## Stack
- Vite + TypeScript
- Supabase Auth + PostgreSQL + Storage (Free plan for development)
- GitHub Pages (preview path: `/mirine-namashashin/v2/`)

## Local development
```bash
cd v2
npm install
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only after creating a new Supabase project. These are public client values. Never add service-role keys or database passwords to frontend environment variables.

## Database
Review `supabase/migrations/0001_initial_schema.sql` and apply it only to a new V2 Supabase project. It must never be run against the legacy community service.

## Current status
- [x] Isolated V2 branch and directory
- [x] Vite + strict TypeScript scaffold
- [x] Supabase client boundary
- [x] Initial relational schema and baseline RLS
- [ ] Supabase project provisioning and migration execution
- [x] Email registration/verification/login/password reset UI
- [ ] Submission/review Edge Functions
- [ ] Catalog import and image migration
- [ ] Automated tests and deployment workflow

This is a foundation preview, not a production-ready authenticated service yet.

## Account integration
The production build uses the public project URL and publishable key in
.env.production. For local testing use .env.local with a separate test project.
Run npm ci and npm run build, then npm run preview.

Before public release:
- Apply 0001 and 0002 together in order on the new V2 database. Keep the API
  unavailable until both migrations succeed. 0002 restricts profile reads,
  reserves reviews for server code and backfills existing accounts.
- Allow https://manutdgoal.github.io/mirine-namashashin/v2/ as an Auth redirect.
  Configure a mail provider and verify registration and password recovery
  with a non-team email address. Test logout and session restoration.
- Deploy only the V2 subdirectory alongside the legacy Pages content.
