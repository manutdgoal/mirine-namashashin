-- Phase 9E: backup status, no credentials or backup contents.
begin;
create table if not exists public.mirine_backup_health (
 task text primary key check(task in ('db','images')),
 reported_at timestamptz not null default now(),
 last_success timestamptz,
 expires_at timestamptz,
 failed_at timestamptz,
 check ((last_success is null) = (expires_at is null)),
 check (last_success is null or expires_at>last_success)
);
alter table public.mirine_backup_health enable row level security;
revoke all on public.mirine_backup_health from public,anon,authenticated;
grant select on public.mirine_backup_health to authenticated;
grant select,insert,update on public.mirine_backup_health to service_role;
drop policy if exists "admins see backup health" on public.mirine_backup_health;
create policy "admins see backup health" on public.mirine_backup_health for select to authenticated using ((select public.is_admin()));
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 9E ready' as result;
