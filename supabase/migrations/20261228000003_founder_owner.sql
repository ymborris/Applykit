-- ApplyKit founder owner bootstrap.
-- The founder email is private environment configuration, not a public role claim.
-- This migration never inserts into auth.users and never creates a password.

create table if not exists public.app_settings (
  key text primary key,
  value text not null
);

alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;
grant all on table public.app_settings to service_role;

-- Called by the auth.users trigger after a real user confirms an email.
-- The definer can read the private setting and write only public.admins.
create or replace function public.bootstrap_founder_owner()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_founder_email text;
begin
  if new.email_confirmed_at is null then
    return new;
  end if;

  select value into v_founder_email
  from public.app_settings
  where key = 'founder_email';

  if v_founder_email is null or v_founder_email = '' then
    return new;
  end if;
  if new.email is null or lower(new.email) <> lower(v_founder_email) then
    return new;
  end if;

  perform pg_advisory_xact_lock(827364);
  if not exists (select 1 from public.admins where role = 'owner') then
    insert into public.admins (user_id, role)
    values (new.id, 'owner')
    on conflict (user_id) do update set role = 'owner';
  end if;

  return new;
end;
$$;

revoke all on function public.bootstrap_founder_owner() from public, anon, authenticated;

-- Insert handles autoconfirm; update handles the normal email-confirmation flow.
drop trigger if exists on_auth_user_created_founder_owner on auth.users;
drop trigger if exists on_auth_user_confirmed_founder_owner on auth.users;
create trigger on_auth_user_created_founder_owner
after insert on auth.users
for each row execute function public.bootstrap_founder_owner();
create trigger on_auth_user_confirmed_founder_owner
after update of email_confirmed_at, email on auth.users
for each row execute function public.bootstrap_founder_owner();
