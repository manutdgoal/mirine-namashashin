# V2 Data Model

See `supabase/migrations/0001_initial_schema.sql` for the executable schema.

## Entities
- auth.users: Supabase-managed identity; never duplicate passwords.
- profiles: public-facing user profile, one row per auth user.
- user_roles: privileged role grants, writable only by trusted server/admin path.
- members: stable member identifiers and localized display names.
- photo_series: photo set/series metadata.
- photos: one catalog record per photo, with publication state.
- photo_assets: original/thumbnail object paths and checksums.
- favorites: per-user saved photos.
- owned_photos: per-user collection ownership.
- submissions: user-submitted catalog/photo suggestions and review state.
- moderation_logs: append-only record of moderation actions.
- releases: published catalog revision metadata.

## Access policy
- Anonymous users read active members, published series, published photos and published releases.
- Authenticated users read/update only their own profile.
- Authenticated users manage only their own favorites and owned-photo rows.
- Authenticated users create and read only their own submissions.
- Reviewers/admins can read the moderation queue and perform review transitions through a server-side function.
- No client can assign its own role or directly publish a submission.
- Storage write paths are scoped to the authenticated user for temporary submissions; public catalog assets are read-only to clients.

## Important
The initial migration is a foundation schema. Before production, validate all policies with anon, member, reviewer and admin test identities, and add rate limits/abuse controls to submission and upload endpoints.