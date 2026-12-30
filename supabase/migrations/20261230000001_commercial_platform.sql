-- InfoVial - commercial platform (E1 / E2 / E3)
-- ============================================================================
-- Evolves the single-profile schema into accounts + multi-profile plans:
--
--   * public.plans             catalog of plans (Free, Individual, Familiar,
--                              Empresarial) with limits and prices.
--   * public.accounts          one billing/management account per owner user.
--   * public.account_members   account membership (owner/admin/member).
--   * public.profiles          + account_id, profile_type, species, department,
--                              is_active, scan_count, last_scanned_at,
--                              data_consent_at, updated_at.
--   * public.emergency_scans   anonymous scan log (no IP, no identifiers).
--   * public.pilot_kits        registry of the 200 physical kits (E3).
--   * public.platform_admins   allow-list for the internal admin panel.
--
-- Security model:
--   * Every signed-in user owns exactly one account (created by trigger on
--     auth.users, backfilled here for existing users).
--   * Profiles are only readable/writable by members of their account through
--     RLS. Table/column grants restrict which columns the client may change
--     (never user_id, account_id, public_slug, vital_id, plan_id or counters).
--   * The only anonymous read path stays public.get_emergency_profile(token),
--     which returns emergency fields only and records a scan counter.
--   * Plan limits are enforced server-side by trigger, not only in the UI.
--
-- Idempotent: safe to re-run. Apply after 20261223000001.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Plans catalog
-- ---------------------------------------------------------------------------
create table if not exists public.plans (
    id text primary key,
    nombre text not null,
    descripcion text not null default '',
    precio_anual_cop bigint not null default 0 check (precio_anual_cop >= 0),
    precio_por_persona_anual_cop bigint check (precio_por_persona_anual_cop is null or precio_por_persona_anual_cop >= 0),
    nota_precio text not null default '',
    max_profiles integer check (max_profiles is null or max_profiles > 0),
    max_pets integer not null default 0 check (max_pets >= 0),
    incluye_kit boolean not null default false,
    destacado boolean not null default false,
    activo boolean not null default true,
    orden smallint not null default 0,
    features jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on column public.plans.max_profiles is 'NULL = sin limite fijo (plan empresarial segun contrato)';
comment on column public.plans.precio_por_persona_anual_cop is 'Tarifa de referencia por persona/ano para planes corporativos';

insert into public.plans (
    id, nombre, descripcion, precio_anual_cop, precio_por_persona_anual_cop,
    nota_precio, max_profiles, max_pets, incluye_kit, destacado, activo, orden, features
)
values
    (
        'free', 'Gratis',
        'Tu perfil de emergencia digital, accesible por QR o enlace sin costo.',
        0, null, '', 1, 0, false, false, true, 1,
        '["1 perfil de emergencia","QR digital con el logo de InfoVial","Acceso sin contraseña (enlace mágico)","Vista SOS pública"]'::jsonb
    ),
    (
        'individual', 'Individual',
        'Un perfil titular con su kit físico de emergencia enviado a domicilio.',
        49900, null, '', 1, 0, true, false, true, 2,
        '["1 perfil titular","Kit físico: llavero QR, tarjeta y adhesivo laminado","Envío nacional incluido","Soporte por correo electrónico"]'::jsonb
    ),
    (
        'familiar', 'Familiar',
        'Protege a todo tu núcleo: menores, adultos mayores y mascotas.',
        149900, null, '', 5, 2, true, true, true, 3,
        '["Hasta 5 perfiles humanos","Hasta 2 perfiles de mascotas","2 kits físicos incluidos (titular + acompañante)","Kits adicionales con precio preferencial","Panel de grupo con perfiles independientes","Soporte prioritario"]'::jsonb
    ),
    (
        'empresarial', 'Empresarial',
        'Dashboard corporativo para equipos en calle, conductores y personal operativo.',
        480000, 24000, 'Mínimo 20 colaboradores. Entre $24.000 y $39.000 COP/persona/año según volumen.', null, 0, false, false, true, 4,
        '["Panel corporativo de colaboradores","Perfiles según contrato (sin límite fijo)","Organización por área o departamento","Onboarding asistido","Facturación anual B2B","Kits físicos opcionales por colaborador"]'::jsonb
    )
on conflict (id) do update set
    nombre = excluded.nombre,
    descripcion = excluded.descripcion,
    precio_anual_cop = excluded.precio_anual_cop,
    precio_por_persona_anual_cop = excluded.precio_por_persona_anual_cop,
    nota_precio = excluded.nota_precio,
    max_profiles = excluded.max_profiles,
    max_pets = excluded.max_pets,
    incluye_kit = excluded.incluye_kit,
    destacado = excluded.destacado,
    activo = excluded.activo,
    orden = excluded.orden,
    features = excluded.features,
    updated_at = now();

-- ---------------------------------------------------------------------------
-- 2. Accounts and membership
-- ---------------------------------------------------------------------------
create table if not exists public.accounts (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null unique references auth.users (id) on delete cascade,
    nombre text not null default 'Mi cuenta',
    account_type text not null default 'personal' check (account_type in ('personal', 'family', 'corporate')),
    plan_id text not null default 'free' references public.plans (id),
    empresa_nit text not null default '',
    contacto_email text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.account_members (
    account_id uuid not null references public.accounts (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    role text not null default 'member' check (role in ('owner', 'admin', 'member')),
    created_at timestamptz not null default now(),
    primary key (account_id, user_id)
);

create index if not exists account_members_user_id_idx on public.account_members (user_id);

-- ---------------------------------------------------------------------------
-- 3. Platform admins, scan log, pilot kit registry
-- ---------------------------------------------------------------------------
create table if not exists public.platform_admins (
    user_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.emergency_scans (
    id bigint generated always as identity primary key,
    profile_id uuid not null references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now()
);

create index if not exists emergency_scans_profile_created_idx
    on public.emergency_scans (profile_id, created_at desc);
create index if not exists emergency_scans_created_idx
    on public.emergency_scans (created_at desc);

create table if not exists public.pilot_kits (
    kit_code text primary key,
    kit_type text not null default 'kit_completo'
        check (kit_type in ('llavero', 'tarjeta', 'adhesivo', 'kit_completo')),
    profile_id uuid references public.profiles (id) on delete set null,
    carrier text not null default '',
    tracking_number text not null default '',
    delivered_at timestamptz,
    notes text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists pilot_kits_profile_id_idx on public.pilot_kits (profile_id);

-- ---------------------------------------------------------------------------
-- 4. Evolve public.profiles
-- ---------------------------------------------------------------------------
alter table public.profiles
    add column if not exists account_id uuid references public.accounts (id) on delete cascade;

alter table public.profiles add column if not exists profile_type text not null default 'self';
alter table public.profiles add column if not exists species text not null default '';
alter table public.profiles add column if not exists department text not null default '';
alter table public.profiles add column if not exists is_active boolean not null default true;
alter table public.profiles add column if not exists scan_count integer not null default 0;
alter table public.profiles add column if not exists last_scanned_at timestamptz;
alter table public.profiles add column if not exists data_consent_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- The original single-profile design made user_id unique. Accounts now own
-- many profiles, so drop that uniqueness constraint if it exists. All
-- profiles of an account share the owner's user_id as responsable.
do $$
declare
    con record;
begin
    for con in
        select c.conname
        from pg_constraint c
        where c.conrelid = 'public.profiles'::regclass
          and c.contype = 'u'
          and c.conkey = array[
              (select a.attnum
                 from pg_attribute a
                where a.attrelid = 'public.profiles'::regclass
                  and a.attname = 'user_id')
          ]
    loop
        execute format('alter table public.profiles drop constraint %I', con.conname);
    end loop;
end
$$;
drop index if exists public.profiles_user_id_key;

do $$
begin
    if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_profile_type_check') then
        alter table public.profiles
            add constraint profiles_profile_type_check
            check (profile_type in ('self', 'child', 'elder', 'employee', 'other', 'pet'));
    end if;

    if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_species_check') then
        alter table public.profiles
            add constraint profiles_species_check
            check (species in ('', 'perro', 'gato', 'otro'));
    end if;

    if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_edad_check') then
        alter table public.profiles
            add constraint profiles_edad_check
            check (edad is null or (edad >= 0 and edad <= 120));
    end if;

    if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_scan_count_check') then
        alter table public.profiles
            add constraint profiles_scan_count_check
            check (scan_count >= 0);
    end if;
end
$$;

create index if not exists profiles_account_id_idx on public.profiles (account_id);
create index if not exists profiles_account_active_idx on public.profiles (account_id) where is_active;
create unique index if not exists profiles_public_slug_key on public.profiles (public_slug);
create unique index if not exists profiles_vital_id_key on public.profiles (vital_id);

-- Backfill: every auth user gets a personal/free account and owner membership.
insert into public.accounts (owner_user_id, nombre, account_type, plan_id)
select
    u.id,
    coalesce(nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Mi cuenta'),
    'personal',
    'free'
from auth.users u
where not exists (select 1 from public.accounts a where a.owner_user_id = u.id);

insert into public.account_members (account_id, user_id, role)
select a.id, a.owner_user_id, 'owner'
from public.accounts a
on conflict (account_id, user_id) do nothing;

-- Attach every existing profile to its owner's account.
update public.profiles p
   set account_id = a.id
  from public.accounts a
 where p.account_id is null
   and a.owner_user_id = p.user_id;

-- ---------------------------------------------------------------------------
-- 5. Helper functions
-- ---------------------------------------------------------------------------
create or replace function public.is_account_member(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
               select 1
                 from public.accounts a
                where a.id = p_account_id
                  and a.owner_user_id = auth.uid()
           )
        or exists (
               select 1
                 from public.account_members m
                where m.account_id = p_account_id
                  and m.user_id = auth.uid()
           );
$$;

create or replace function public.can_manage_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
               select 1
                 from public.accounts a
                where a.id = p_account_id
                  and a.owner_user_id = auth.uid()
           )
        or exists (
               select 1
                 from public.account_members m
                where m.account_id = p_account_id
                  and m.user_id = auth.uid()
                  and m.role in ('owner', 'admin')
           );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
          from public.platform_admins pa
         where pa.user_id = auth.uid()
    );
$$;

-- 16 characters of CSPRNG-backed hex; all characters are valid Crockford
-- base32 symbols, so the result matches the IV-[0-9A-HJKMNP-TV-Z]{16} contract.
create or replace function public.generate_vital_id()
returns text
language sql
volatile
set search_path = public, pg_temp
as $$
    select 'IV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
$$;

-- Auto-provision an account when a user is created in auth.users.
create or replace function public.handle_new_user_account()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_account_id uuid;
begin
    insert into public.accounts (owner_user_id, nombre, account_type, plan_id)
    values (
        new.id,
        coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Mi cuenta'),
        'personal',
        'free'
    )
    on conflict (owner_user_id) do nothing;

    select a.id into v_account_id
      from public.accounts a
     where a.owner_user_id = new.id;

    insert into public.account_members (account_id, user_id, role)
    values (v_account_id, new.id, 'owner')
    on conflict (account_id, user_id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created_infovial on auth.users;
create trigger on_auth_user_created_infovial
    after insert on auth.users
    for each row
    execute function public.handle_new_user_account();

-- ---------------------------------------------------------------------------
-- 6. Profile validation + server-side plan limits
-- ---------------------------------------------------------------------------
create or replace function public.profiles_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_plan public.plans%rowtype;
    v_humans integer;
    v_pets integer;
begin
    if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
        raise exception 'account_id_inmutable' using errcode = '42501';
    end if;

    new.nombre := btrim(coalesce(new.nombre, ''));
    if new.nombre = '' then
        raise exception 'nombre_requerido' using errcode = '22023';
    end if;

    if length(new.nombre) > 120 then new.nombre := left(new.nombre, 120); end if;
    new.sangre := upper(btrim(coalesce(new.sangre, '')));
    new.condiciones := btrim(coalesce(new.condiciones, ''));
    new.medicamentos := btrim(coalesce(new.medicamentos, ''));
    new.contacto_nombre := left(btrim(coalesce(new.contacto_nombre, '')), 120);
    new.contacto_relacion := left(btrim(coalesce(new.contacto_relacion, '')), 60);
    new.telefono_emergencia := left(btrim(coalesce(new.telefono_emergencia, '')), 30);
    new.ciudad := left(btrim(coalesce(new.ciudad, '')), 100);
    new.eps := left(btrim(coalesce(new.eps, '')), 100);
    new.department := left(btrim(coalesce(new.department, '')), 80);
    new.profile_type := coalesce(nullif(btrim(new.profile_type), ''), 'self');
    new.species := case when new.profile_type = 'pet' then lower(btrim(coalesce(new.species, ''))) else '' end;

    if new.profile_type = 'pet' and new.species = '' then
        raise exception 'especie_requerida' using errcode = '22023';
    end if;

    select p.* into v_plan
      from public.plans p
      join public.accounts a on a.plan_id = p.id
     where a.id = new.account_id;

    if not found then
        raise exception 'cuenta_invalida' using errcode = '22023';
    end if;

    if tg_op = 'INSERT'
       or new.is_active is distinct from old.is_active
       or new.profile_type is distinct from old.profile_type then
        if coalesce(new.is_active, true) then
            select count(*) into v_humans
              from public.profiles p
             where p.account_id = new.account_id
               and p.is_active
               and p.profile_type <> 'pet'
               and p.id <> new.id;

            select count(*) into v_pets
              from public.profiles p
             where p.account_id = new.account_id
               and p.is_active
               and p.profile_type = 'pet'
               and p.id <> new.id;

            if new.profile_type = 'pet' then
                if v_pets + 1 > coalesce(v_plan.max_pets, 2147483647) then
                    raise exception 'limite_mascotas_alcanzado' using errcode = 'P0001';
                end if;
            else
                if v_plan.max_profiles is not null and v_humans + 1 > v_plan.max_profiles then
                    raise exception 'limite_perfiles_alcanzado' using errcode = 'P0001';
                end if;
            end if;
        end if;
    end if;

    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists profiles_validate on public.profiles;
create trigger profiles_validate
    before insert or update on public.profiles
    for each row
    execute function public.profiles_before_write();

-- ---------------------------------------------------------------------------
-- 7. Public emergency lookup (the only anonymous read path)
--    Now logs an anonymized scan event and returns pet metadata.
-- ---------------------------------------------------------------------------
drop function if exists public.get_emergency_profile(text);

create function public.get_emergency_profile(p_token text)
returns table (
    nombre text,
    edad text,
    sangre text,
    condiciones text,
    medicamentos text,
    contacto_nombre text,
    contacto_relacion text,
    telefono_emergencia text,
    ciudad text,
    profile_type text,
    species text
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_profile public.profiles%rowtype;
begin
    if p_token is null then
        return;
    end if;

    if p_token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select * into v_profile
          from public.profiles
         where is_active
           and public_slug = lower(p_token)
         limit 1;
    elsif p_token ~ '^IV-[0-9A-HJKMNP-TV-Z]{16}$' then
        select * into v_profile
          from public.profiles
         where is_active
           and vital_id = p_token
         limit 1;
    else
        return;
    end if;

    if not found then
        return;
    end if;

    insert into public.emergency_scans (profile_id) values (v_profile.id);

    update public.profiles
       set scan_count = scan_count + 1,
           last_scanned_at = now()
     where id = v_profile.id;

    return query
        select
            v_profile.nombre,
            v_profile.edad::text,
            v_profile.sangre,
            v_profile.condiciones,
            v_profile.medicamentos,
            v_profile.contacto_nombre,
            v_profile.contacto_relacion,
            v_profile.telefono_emergencia,
            v_profile.ciudad,
            v_profile.profile_type,
            v_profile.species;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Account RPCs
-- ---------------------------------------------------------------------------
create or replace function public.ensure_account()
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_id uuid;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select a.id into v_id from public.accounts a where a.owner_user_id = v_uid;

    if v_id is null then
        insert into public.accounts (owner_user_id, nombre, account_type, plan_id)
        values (v_uid, 'Mi cuenta', 'personal', 'free')
        on conflict (owner_user_id) do nothing;

        select a.id into v_id from public.accounts a where a.owner_user_id = v_uid;

        insert into public.account_members (account_id, user_id, role)
        values (v_id, v_uid, 'owner')
        on conflict (account_id, user_id) do nothing;
    end if;

    return v_id;
end;
$$;

create or replace function public.get_dashboard_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_account public.accounts%rowtype;
    v_plan public.plans%rowtype;
    v_profiles jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_account from public.accounts where owner_user_id = v_uid limit 1;
    if not found then
        return null;
    end if;

    select * into v_plan from public.plans where id = v_account.plan_id;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', p.id,
                       'nombre', p.nombre,
                       'edad', p.edad,
                       'sangre', p.sangre,
                       'condiciones', p.condiciones,
                       'medicamentos', p.medicamentos,
                       'contacto_nombre', p.contacto_nombre,
                       'contacto_relacion', p.contacto_relacion,
                       'telefono_emergencia', p.telefono_emergencia,
                       'ciudad', p.ciudad,
                       'eps', p.eps,
                       'public_slug', p.public_slug,
                       'vital_id', p.vital_id,
                       'profile_type', p.profile_type,
                       'species', p.species,
                       'department', p.department,
                       'scan_count', p.scan_count,
                       'last_scanned_at', p.last_scanned_at,
                       'is_active', p.is_active,
                       'data_consent_at', p.data_consent_at,
                       'created_at', p.created_at,
                       'updated_at', p.updated_at
                   )
                   order by p.created_at, p.nombre
               ),
               '[]'::jsonb
           )
      into v_profiles
      from public.profiles p
     where p.account_id = v_account.id;

    return jsonb_build_object(
        'account', jsonb_build_object(
            'id', v_account.id,
            'nombre', v_account.nombre,
            'account_type', v_account.account_type,
            'plan_id', v_account.plan_id,
            'empresa_nit', v_account.empresa_nit,
            'contacto_email', v_account.contacto_email,
            'created_at', v_account.created_at
        ),
        'plan', to_jsonb(v_plan),
        'profiles', v_profiles,
        'usage', jsonb_build_object(
            'profiles', (
                select count(*)
                  from public.profiles p
                 where p.account_id = v_account.id
                   and p.is_active
                   and p.profile_type <> 'pet'
            ),
            'pets', (
                select count(*)
                  from public.profiles p
                 where p.account_id = v_account.id
                   and p.is_active
                   and p.profile_type = 'pet'
            )
        ),
        'stats', jsonb_build_object(
            'total_scans', coalesce((
                select sum(p.scan_count)
                  from public.profiles p
                 where p.account_id = v_account.id
            ), 0),
            'scanned_profiles', (
                select count(*)
                  from public.profiles p
                 where p.account_id = v_account.id
                   and p.scan_count > 0
            )
        )
    );
end;
$$;

create or replace function public.update_account_settings(
    p_nombre text default null,
    p_contacto_email text default null,
    p_empresa_nit text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    update public.accounts
       set nombre = coalesce(nullif(left(btrim(coalesce(p_nombre, '')), 120), ''), nombre),
           contacto_email = coalesce(nullif(left(btrim(coalesce(p_contacto_email, '')), 160), ''), contacto_email),
           empresa_nit = coalesce(nullif(left(btrim(coalesce(p_empresa_nit, '')), 40), ''), empresa_nit),
           updated_at = now()
     where owner_user_id = v_uid;

    if not found then
        raise exception 'cuenta_no_encontrada' using errcode = 'P0002';
    end if;

    return public.get_dashboard_state();
end;
$$;

create or replace function public.rotate_profile_token(p_profile_id uuid)
returns table (public_slug text, vital_id text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_account_id uuid;
begin
    select p.account_id into v_account_id
      from public.profiles p
     where p.id = p_profile_id;

    if v_account_id is null then
        raise exception 'perfil_no_encontrado' using errcode = 'P0002';
    end if;

    if not public.can_manage_account(v_account_id) then
        raise exception 'not_authorized' using errcode = '42501';
    end if;

    update public.profiles
       set public_slug = gen_random_uuid()::text,
           vital_id = public.generate_vital_id()
     where id = p_profile_id;

    return query
        select p.public_slug, p.vital_id
          from public.profiles p
         where p.id = p_profile_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Internal admin RPCs (pilot metrics + manual plan activation)
-- ---------------------------------------------------------------------------
create or replace function public.get_admin_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
    if not public.is_platform_admin() then
        raise exception 'not_authorized' using errcode = '42501';
    end if;

    return jsonb_build_object(
        'plans', coalesce((
            select jsonb_agg(to_jsonb(pl) order by pl.orden)
              from public.plans pl
        ), '[]'::jsonb),
        'metrics', jsonb_build_object(
            'accounts_total', (select count(*) from public.accounts),
            'profiles_total', (select count(*) from public.profiles where is_active),
            'human_profiles', (select count(*) from public.profiles where is_active and profile_type <> 'pet'),
            'pet_profiles', (select count(*) from public.profiles where is_active and profile_type = 'pet'),
            'scans_total', coalesce((select sum(scan_count) from public.profiles), 0),
            'scanned_profiles', (select count(*) from public.profiles where scan_count > 0),
            'scans_last_7d', (select count(*) from public.emergency_scans where created_at > now() - interval '7 days'),
            'accounts_by_plan', coalesce((
                select jsonb_object_agg(s.plan_id, s.n)
                  from (select a.plan_id, count(*) as n from public.accounts a group by a.plan_id) s
            ), '{}'::jsonb),
            'pilot_kits_total', (select count(*) from public.pilot_kits),
            'pilot_kits_linked', (select count(*) from public.pilot_kits where profile_id is not null),
            'pilot_profiles_scanned', (
                select count(distinct pk.profile_id)
                  from public.pilot_kits pk
                  join public.profiles p on p.id = pk.profile_id
                 where p.scan_count > 0
            ),
            'pilot_scans_total', coalesce((
                select sum(p.scan_count)
                  from public.pilot_kits pk
                  join public.profiles p on p.id = pk.profile_id
            ), 0)
        ),
        'accounts', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'id', a.id,
                    'nombre', a.nombre,
                    'account_type', a.account_type,
                    'plan_id', a.plan_id,
                    'plan_nombre', pl.nombre,
                    'owner_email', u.email,
                    'profiles_count', (
                        select count(*) from public.profiles p
                         where p.account_id = a.id and p.is_active and p.profile_type <> 'pet'
                    ),
                    'pets_count', (
                        select count(*) from public.profiles p
                         where p.account_id = a.id and p.is_active and p.profile_type = 'pet'
                    ),
                    'scans', coalesce((
                        select sum(scan_count) from public.profiles p where p.account_id = a.id
                    ), 0),
                    'created_at', a.created_at
                )
                order by a.created_at desc
            )
              from public.accounts a
              left join public.plans pl on pl.id = a.plan_id
              left join auth.users u on u.id = a.owner_user_id
        ), '[]'::jsonb),
        'pilot_kits', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'kit_code', pk.kit_code,
                    'kit_type', pk.kit_type,
                    'public_slug', p.public_slug,
                    'nombre', p.nombre,
                    'profile_type', p.profile_type,
                    'carrier', pk.carrier,
                    'tracking_number', pk.tracking_number,
                    'delivered_at', pk.delivered_at,
                    'scan_count', coalesce(p.scan_count, 0),
                    'first_scan_at', (
                        select min(s.created_at) from public.emergency_scans s where s.profile_id = p.id
                    )
                )
                order by pk.kit_code
            )
              from public.pilot_kits pk
              left join public.profiles p on p.id = pk.profile_id
        ), '[]'::jsonb)
    );
end;
$$;

create or replace function public.admin_set_account_plan(p_account_id uuid, p_plan_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_plan public.plans%rowtype;
    v_humans integer;
    v_pets integer;
    v_type text;
begin
    if not public.is_platform_admin() then
        raise exception 'not_authorized' using errcode = '42501';
    end if;

    select * into v_plan from public.plans where id = p_plan_id and activo;
    if not found then
        raise exception 'plan_invalido' using errcode = '22023';
    end if;

    if not exists (select 1 from public.accounts where id = p_account_id) then
        raise exception 'cuenta_no_encontrada' using errcode = 'P0002';
    end if;

    select
        count(*) filter (where profile_type <> 'pet'),
        count(*) filter (where profile_type = 'pet')
      into v_humans, v_pets
      from public.profiles
     where account_id = p_account_id
       and is_active;

    if v_plan.max_profiles is not null and v_humans > v_plan.max_profiles then
        raise exception 'plan_insuficiente_perfiles' using errcode = 'P0001';
    end if;

    if v_pets > v_plan.max_pets then
        raise exception 'plan_insuficiente_mascotas' using errcode = 'P0001';
    end if;

    v_type := case
        when p_plan_id = 'familiar' then 'family'
        when p_plan_id = 'empresarial' then 'corporate'
        else 'personal'
    end;

    update public.accounts
       set plan_id = p_plan_id,
           account_type = v_type,
           updated_at = now()
     where id = p_account_id;

    return public.get_admin_state();
end;
$$;

create or replace function public.admin_register_kit(
    p_kit_code text,
    p_kit_type text default 'kit_completo',
    p_public_slug text default null,
    p_carrier text default null,
    p_tracking text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
    v_profile_id uuid;
    v_code text;
begin
    if not public.is_platform_admin() then
        raise exception 'not_authorized' using errcode = '42501';
    end if;

    v_code := upper(btrim(coalesce(p_kit_code, '')));
    if v_code = '' or length(v_code) > 40 then
        raise exception 'kit_code_invalido' using errcode = '22023';
    end if;

    if p_public_slug is not null and btrim(p_public_slug) <> '' then
        select p.id into v_profile_id
          from public.profiles p
         where p.public_slug = lower(btrim(p_public_slug))
            or p.vital_id = btrim(p_public_slug)
         limit 1;

        if v_profile_id is null then
            raise exception 'perfil_no_encontrado' using errcode = 'P0002';
        end if;
    end if;

    insert into public.pilot_kits (kit_code, kit_type, profile_id, carrier, tracking_number, delivered_at)
    values (
        v_code,
        coalesce(nullif(btrim(coalesce(p_kit_type, '')), ''), 'kit_completo'),
        v_profile_id,
        left(btrim(coalesce(p_carrier, '')), 60),
        left(btrim(coalesce(p_tracking, '')), 80),
        case when v_profile_id is not null then now() else null end
    )
    on conflict (kit_code) do update set
        kit_type = excluded.kit_type,
        profile_id = coalesce(excluded.profile_id, public.pilot_kits.profile_id),
        carrier = coalesce(nullif(excluded.carrier, ''), public.pilot_kits.carrier),
        tracking_number = coalesce(nullif(excluded.tracking_number, ''), public.pilot_kits.tracking_number),
        delivered_at = coalesce(public.pilot_kits.delivered_at, excluded.delivered_at),
        updated_at = now();

    return public.get_admin_state();
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Privileges and RLS
-- ---------------------------------------------------------------------------

-- Plans: public catalog.
alter table public.plans enable row level security;
revoke all on table public.plans from public, anon, authenticated;
grant select on table public.plans to anon, authenticated;
drop policy if exists plans_select_public on public.plans;
create policy plans_select_public
    on public.plans for select
    to anon, authenticated
    using (true);

-- Accounts: members read; only definer RPCs/admin activate plans.
alter table public.accounts enable row level security;
revoke all on table public.accounts from public, anon, authenticated;
grant select on table public.accounts to authenticated;
drop policy if exists accounts_select_member on public.accounts;
create policy accounts_select_member
    on public.accounts for select
    to authenticated
    using (public.is_account_member(id));

-- Members: readable by account members, writable only via definer functions.
alter table public.account_members enable row level security;
revoke all on table public.account_members from public, anon, authenticated;
grant select on table public.account_members to authenticated;
drop policy if exists account_members_select_member on public.account_members;
create policy account_members_select_member
    on public.account_members for select
    to authenticated
    using (public.is_account_member(account_id));

-- Internal tables: no direct client access at all.
alter table public.emergency_scans enable row level security;
revoke all on table public.emergency_scans from public, anon, authenticated;

alter table public.pilot_kits enable row level security;
revoke all on table public.pilot_kits from public, anon, authenticated;

alter table public.platform_admins enable row level security;
revoke all on table public.platform_admins from public, anon, authenticated;

-- Profiles: drop every legacy policy, then account-scoped RLS.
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

alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;

grant select on table public.profiles to authenticated;

grant insert (
    user_id,
    account_id,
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
    vital_id,
    profile_type,
    species,
    department,
    data_consent_at
) on table public.profiles to authenticated;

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
    eps,
    profile_type,
    species,
    department
) on table public.profiles to authenticated;

grant delete on table public.profiles to authenticated;

create policy profiles_select_account
    on public.profiles for select
    to authenticated
    using (public.can_manage_account(account_id) or user_id = auth.uid());

create policy profiles_insert_account
    on public.profiles for insert
    to authenticated
    with check (public.can_manage_account(account_id) and user_id = auth.uid());

create policy profiles_update_account
    on public.profiles for update
    to authenticated
    using (public.can_manage_account(account_id))
    with check (public.can_manage_account(account_id));

create policy profiles_delete_account
    on public.profiles for delete
    to authenticated
    using (public.can_manage_account(account_id));

-- Function privileges.
revoke all on function public.is_account_member(uuid) from public, anon;
revoke all on function public.can_manage_account(uuid) from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.generate_vital_id() from public, anon, authenticated;
revoke all on function public.ensure_account() from public, anon;
revoke all on function public.get_dashboard_state() from public, anon;
revoke all on function public.update_account_settings(text, text, text) from public, anon;
revoke all on function public.rotate_profile_token(uuid) from public, anon;
revoke all on function public.get_admin_state() from public, anon;
revoke all on function public.admin_set_account_plan(uuid, text) from public, anon;
revoke all on function public.admin_register_kit(text, text, text, text, text) from public, anon;
revoke all on function public.get_emergency_profile(text) from public;

grant execute on function public.is_account_member(uuid) to authenticated;
grant execute on function public.can_manage_account(uuid) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.ensure_account() to authenticated;
grant execute on function public.get_dashboard_state() to authenticated;
grant execute on function public.update_account_settings(text, text, text) to authenticated;
grant execute on function public.rotate_profile_token(uuid) to authenticated;
grant execute on function public.get_admin_state() to authenticated;
grant execute on function public.admin_set_account_plan(uuid, text) to authenticated;
grant execute on function public.admin_register_kit(text, text, text, text, text) to authenticated;
grant execute on function public.get_emergency_profile(text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
