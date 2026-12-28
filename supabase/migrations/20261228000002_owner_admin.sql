-- Add an owner-only administrative role for ApplyKit.
-- Bootstrap the first owner from the service role after the founder's auth user exists.

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where user_id = auth.uid() and role = 'owner'
  );
$$;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;

-- Admins can read admin rows, but only the owner can manage roles.
drop policy if exists "admins_admin_all" on public.admins;
create policy "admins_select_own_or_admin" on public.admins
for select to authenticated
using (auth.uid() = user_id or public.is_admin());
create policy "admins_owner_all" on public.admins
for all to authenticated
using (public.is_owner()) with check (public.is_owner());

-- Example service-role bootstrap (replace the UUID with the authenticated user ID):
-- insert into public.admins (user_id, role)
-- values ('auth-user-uuid', 'owner')
-- on conflict (user_id) do update set role = 'owner';
