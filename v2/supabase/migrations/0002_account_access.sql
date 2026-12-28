-- Apply after 0001, before enabling public access.
drop policy "profiles are publicly readable" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy "reviewers update submissions" on public.submissions;
alter policy "users create own submissions" on public.submissions
  with check ((select auth.uid()) = user_id and status = 'pending'
    and reviewer_id is null and reviewer_note is null and reviewed_at is null);

-- Explicit grants for projects with default Data API privileges disabled.
revoke all on public.profiles, public.user_roles, public.submissions, public.moderation_logs
  from public, anon, authenticated;
grant select on public.profiles, public.user_roles, public.submissions, public.moderation_logs to authenticated;
grant update (display_name, username, avatar_path, bio) on public.profiles to authenticated;
grant insert (user_id, submission_type, member_id, photo_id, payload, asset_path) on public.submissions to authenticated;
grant select on public.members, public.photo_series, public.photos, public.photo_assets, public.releases to anon, authenticated;
grant select, insert, update, delete on public.favorites, public.owned_photos to authenticated;

-- Include accounts registered before the trigger existed.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;
insert into public.user_roles (user_id, role)
select id, 'member' from auth.users u where not exists
  (select 1 from public.user_roles r where r.user_id = u.id)
on conflict do nothing;
