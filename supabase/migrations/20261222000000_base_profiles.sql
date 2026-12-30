-- InfoVial - base schema
--
-- Fresh installs only: creates the minimum `public.profiles` table that the
-- later hardening migration (20261223000001) and commercial migration
-- (20261230000001) evolve. Safe on an existing database: everything is
-- "if not exists", so it is a no-op when `profiles` already exists.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    nombre text not null default '',
    edad integer,
    sangre text not null default '',
    condiciones text not null default '',
    medicamentos text not null default '',
    contacto_nombre text not null default '',
    contacto_relacion text not null default '',
    telefono_emergencia text not null default '',
    ciudad text not null default '',
    eps text not null default '',
    public_slug text not null unique,
    vital_id text not null unique,
    created_at timestamptz not null default now()
);
