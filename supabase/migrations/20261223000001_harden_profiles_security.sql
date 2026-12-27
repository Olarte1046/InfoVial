-- InfoVial - security hardening for public.profiles
-- Apply with the Supabase SQL editor (as the postgres role) or `supabase db push`.
--
-- Fixes:
--   * F2: stops anonymous bulk reads of the profiles table (`anon` loses every
--     table privilege; all permissive policies are dropped).
--   * Adds owner-only row level security for signed-in users.
--   * Replaces weak 5-character vital_id values with 80-bit CSPRNG-backed IDs.
--   * Exposes the emergency page through a single SECURITY DEFINER function
--     that returns only the emergency fields, keyed by unguessable tokens.

begin;

-- 1. Drop every existing policy on public.profiles. This removes any permissive
--    "USING (true)" policy that allowed anonymous reads.
do $$
declare
    pol record;
begin
    for pol in
        select policyname
        from pg_policies
        where schemaname = 'public'
          and tablename = 'profiles'
    loop
        execute format('drop policy if exists %I on public.profiles', pol.policyname);
    end loop;
end
$$;

-- 2. Enable Row Level Security.
alter table public.profiles enable row level security;

-- 3. Table privileges. Anonymous visitors get NO direct table access.
revoke all on table public.profiles from public, anon, authenticated;

grant select on table public.profiles to authenticated;

grant insert (
    user_id,
    nombre,
    edad,
    sangre,
    condiciones,
    medicamentos,
    contacto_nombre,
    contacto_relacion,
    telefono_emergencia,
    ciudad,
    eps,
    public_slug,
    vital_id
) on table public.profiles to authenticated;

-- A user may edit their own medical data, but never user_id, id, public_slug
-- or vital_id (those are not in this column list).
grant update (
    nombre,
    edad,
    sangre,
    condiciones,
    medicamentos,
    contacto_nombre,
    contacto_relacion,
    telefono_emergencia,
    ciudad,
    eps
) on table public.profiles to authenticated;

-- 4. Owner-only policies for signed-in users. There are no policies for anon.
create policy profiles_select_own
    on public.profiles
    for select
    to authenticated
    using (auth.uid() = user_id);

create policy profiles_insert_own
    on public.profiles
    for insert
    to authenticated
    with check (auth.uid() = user_id);

create policy profiles_update_own
    on public.profiles
    for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- 5. Make sure lookup tokens are unique. If this fails, deduplicate
--    public_slug / vital_id before re-running the migration.
create unique index if not exists profiles_public_slug_key
    on public.profiles (public_slug);

create unique index if not exists profiles_vital_id_key
    on public.profiles (vital_id);

-- 6. Replace legacy weak vital_id values (old format: IV-XXXXX, ~26 bits).
--    The QR code encodes public_slug, never vital_id, so printed codes keep working.
--    gen_random_bytes() is a CSPRNG; each byte & 31 is uniform over the 32-char
--    Crockford alphabet (256 is divisible by 32), giving 16 * 5 = 80 bits.
-- Correlate the subquery with the outer row (where p.id is not null) so
-- PostgreSQL does NOT hoist it into a one-time InitPlan and assign the same
-- generated ID to every row (which would trigger the unique index below).
update public.profiles p
   set vital_id = 'IV-' || (
       select string_agg(
           substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(gen_random_bytes(16), g) & 31) + 1, 1),
           '' order by g
       )
       from generate_series(0, 15) as g
       where p.id is not null
   )
 where p.vital_id is null
    or p.vital_id !~ '^IV-[0-9A-HJKMNP-TV-Z]{16}$';

-- 7. Public emergency lookup: the ONLY anonymous read path.
--    Returns only the fields shown on the emergency page (never id, user_id,
--    eps, email or audit columns) and only for a valid UUID public_slug or a
--    full 80-bit vital_id.
create or replace function public.get_emergency_profile(p_token text)
returns table (
    nombre text,
    edad text,
    sangre text,
    condiciones text,
    medicamentos text,
    contacto_nombre text,
    contacto_relacion text,
    telefono_emergencia text,
    ciudad text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select
        p.nombre,
        p.edad::text,
        p.sangre,
        p.condiciones,
        p.medicamentos,
        p.contacto_nombre,
        p.contacto_relacion,
        p.telefono_emergencia,
        p.ciudad
    from public.profiles p
    where (
            p_token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and p.public_slug = lower(p_token)
        )
        or (
            p_token ~ '^IV-[0-9A-HJKMNP-TV-Z]{16}$'
            and p.vital_id = p_token
        )
    limit 1;
$$;

-- The function is SECURITY DEFINER and must be owned by the table owner
-- (postgres in Supabase) so it can read the row while RLS stays enabled.
revoke all on function public.get_emergency_profile(text) from public, anon, authenticated;
grant execute on function public.get_emergency_profile(text) to anon, authenticated;

-- Ask PostgREST to pick up the new function / revoked privileges immediately.
notify pgrst, 'reload schema';

commit;
