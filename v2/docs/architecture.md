# Mirine Archive V2 Architecture

## Decisions
- V2 is developed under `v2/` on branch `v2-foundation`; legacy root files and the current `main` branch are untouched.
- Frontend: Vite + strict TypeScript + native CSS.
- Backend target: Supabase Free (Auth, PostgreSQL, Storage, Edge Functions when required).
- Hosting target: GitHub Pages at the existing repository domain, initially as an isolated V2 preview.
- Registration policy: public email registration; all user submissions remain pending until approved.
- Browser code may contain only the Supabase project URL and anon/publishable key. Never expose service_role keys, database passwords, SMTP secrets, or provider secrets.
- Authorization is enforced by PostgreSQL RLS and server-side functions, not by hiding UI controls.

## Runtime boundaries
1. UI components render state and dispatch user intent.
2. Feature modules implement gallery, account, favorites, submissions, moderation UI.
3. Service modules are the only layer allowed to call Supabase.
4. PostgreSQL is the source of truth for account-owned data and moderation state.
5. Storage contains binary objects; relational rows contain stable object paths and metadata.
6. Public clients can read only published catalog records and approved photos.
7. Users can read/write only their own private records; reviewers/admins receive explicit role-gated operations.

## Migration rules
- Never mutate the legacy production branch during foundation work.
- Do not import old user accounts until identity ownership and consent are established.
- Import catalog data in a staging migration; compare record counts and checksums before publication.
- Preserve original images and source attribution; generate thumbnails as separate assets.
- Every schema change is a numbered SQL migration.
- Production cutover requires a reviewed pull request, backup, smoke tests, and rollback plan.

## Free-tier operational notes
Supabase Free has quotas and inactivity/availability constraints that must be checked against current plan terms before launch. The first implementation should avoid unnecessary realtime subscriptions and large image egress. GitHub Pages is static hosting and cannot store secrets or execute server-side code.