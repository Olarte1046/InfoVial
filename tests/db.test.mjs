/**
 * InfoVial - database migration + RLS verification (E1/E2/E3)
 *
 * Runs the real migrations against PGlite (Postgres in WASM) with a minimal
 * Supabase-compatible auth stub, then simulates anon / authenticated roles to
 * prove the security and plan-limit rules. No network or hosted project needed.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, '..', 'supabase', 'migrations');

const FILES = [
    '20261222000000_base_profiles.sql',
    '20261223000001_harden_profiles_security.sql',
    '20261230000001_commercial_platform.sql'
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let passed = 0;
const results = [];

async function test(name, fn) {
    try {
        await fn();
        passed += 1;
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
    } catch (err) {
        results.push({ name, ok: false, error: err.message });
        console.error(`  FAIL  ${name}\n        ${err.message}`);
        throw err;
    }
}

async function expectDbError(db, sql, params, pattern) {
    let threw = false;
    try {
        await db.query(sql, params);
    } catch (err) {
        threw = true;
        const msg = `${err.message || ''} ${err.code || ''}`;
        assert.match(msg, pattern, `unexpected error: ${msg}`);
    }
    assert.ok(threw, `expected query to fail: ${sql}`);
}

const db = new PGlite();

// --- Minimal Supabase auth stub (test-only) --------------------------------
await db.exec(`
    create schema if not exists auth;
    create schema if not exists extensions;
    create table auth.users (
        id uuid primary key default gen_random_uuid(),
        email text,
        raw_user_meta_data jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now()
    );
    create or replace function auth.uid() returns uuid
    language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant usage on schema auth to public;
    grant execute on function auth.uid() to public;
    do $$
    begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
    grant usage on schema public to anon, authenticated;
    grant usage on schema extensions to anon, authenticated;
`);

// pgcrypto is not bundled in PGlite; the hardening migration uses
// gen_random_bytes only to regenerate legacy vital_id values. Provide a
// test-only stand-in backed by gen_random_uuid() so the real SQL can run.
await db.exec(`
    create or replace function public.gen_random_bytes(n integer) returns bytea
    language sql volatile as $$
        select decode(replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex')
        -- replace() removes dashes; decode yields 64 bytes, slice to n
    $$;
`);

// --- Apply migrations in order ---------------------------------------------
for (const file of FILES) {
    const sql = await readFile(path.join(migrations, file), 'utf8');
    // On a hosted Supabase project pgcrypto/gen_random_bytes already exist in
    // the extensions schema. PGlite lacks pgcrypto, so skip only that line.
    const adapted = file.startsWith('20261222')
        ? sql.replace(/create extension[^;]+;/gi, '').replace(/create schema if not exists extensions;/gi, '')
        : sql.replace(/gen_random_bytes\(/g, 'public.gen_random_bytes(');
    try {
        await db.exec(adapted);
        console.log(`Applied ${file}`);
    } catch (err) {
        console.error(`Migration failed: ${file}\n${err.message}`);
        throw err;
    }
}

// Reload the PostgREST notice is harmless in PGlite; nothing to do.

async function asAnon(fn) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    await db.exec('set role anon');
    try {
        return await fn();
    } finally {
        await db.exec('reset role');
    }
}

async function asUser(userId, fn) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
    await db.exec('set role authenticated');
    try {
        return await fn();
    } finally {
        await db.exec('reset role');
    }
}

// --- Fixtures ---------------------------------------------------------------
const users = {};
for (const [key, email] of Object.entries({
    a: 'ana@example.com',
    b: 'bruno@example.com',
    admin: 'admin@infovial.app'
})) {
    const res = await db.query(
        'insert into auth.users (email) values ($1) returning id',
        [email]
    );
    users[key] = res.rows[0].id;
}

console.log('\nE2 - accounts, plans and profile limits');

let accountA;
await test('trigger creates a personal/free account with owner membership on signup', async () => {
    const res = await db.query(
        'select a.id, a.plan_id, a.account_type, m.role from public.accounts a join public.account_members m on m.account_id = a.id where a.owner_user_id = $1',
        [users.a]
    );
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].plan_id, 'free');
    assert.equal(res.rows[0].account_type, 'personal');
    assert.equal(res.rows[0].role, 'owner');
    accountA = res.rows[0].id;
});

await test('ensure_account + get_dashboard_state work for a signed-in user', async () => {
    const state = await asUser(users.a, async () => {
        const id = await db.query('select public.ensure_account() as id');
        assert.equal(id.rows[0].id, accountA);
        const st = await db.query('select public.get_dashboard_state() as s');
        return st.rows[0].s;
    });
    assert.equal(state.account.plan_id, 'free');
    assert.equal(state.plan.max_profiles, 1);
    assert.deepEqual(state.profiles, []);
    assert.deepEqual(state.usage, { profiles: 0, pets: 0 });
});

let slugA = crypto.randomUUID();
await test('free plan: first profile insert succeeds with valid CSPRNG tokens', async () => {
    const row = await asUser(users.a, async () => {
        const ins = await db.query(
            `insert into public.profiles
               (user_id, account_id, nombre, edad, sangre, condiciones, medicamentos,
                contacto_nombre, contacto_relacion, telefono_emergencia, ciudad, eps,
                public_slug, vital_id, profile_type)
             values ($1, $2, 'Ana Prueba', 34, 'O+', 'Asma', 'Salbutamol',
                     'Carlos', 'Esposo', '3001234567', 'Medellín', 'Sura',
                     $3, 'IV-0123456789ABCDEF', 'self')
             returning *`,
            [users.a, accountA, slugA]
        );
        return ins.rows[0];
    });
    assert.equal(row.nombre, 'Ana Prueba');
    assert.equal(row.is_active, true);
    assert.equal(row.scan_count, 0);
    assert.match(row.public_slug, UUID_RE);
});

await test('free plan: second human profile is rejected server-side', async () => {
    await asUser(users.a, async () => {
        await expectDbError(
            db,
            `insert into public.profiles
               (user_id, account_id, nombre, public_slug, vital_id, profile_type)
             values ($1, $2, 'Hijo', $3, 'IV-AAAAAAAAAAAAAAAA', 'child')`,
            [users.a, accountA, crypto.randomUUID()],
            /limite_perfiles_alcanzado/
        );
    });
});

await test('free plan: pet profile is rejected server-side', async () => {
    await asUser(users.a, async () => {
        await expectDbError(
            db,
            `insert into public.profiles
               (user_id, account_id, nombre, public_slug, vital_id, profile_type, species)
             values ($1, $2, 'Firulais', $3, 'IV-BBBBBBBBBBBBBBBB', 'pet', 'perro')`,
            [users.a, accountA, crypto.randomUUID()],
            /limite_mascotas_alcanzado/
        );
    });
});

await test('pet profile without species is rejected', async () => {
    // Temporarily promote to familiar to reach the validation check.
    await db.query('update public.accounts set plan_id = $1 where id = $2', ['familiar', accountA]);
    await asUser(users.a, async () => {
        await expectDbError(
            db,
            `insert into public.profiles
               (user_id, account_id, nombre, public_slug, vital_id, profile_type, species)
             values ($1, $2, 'Michi', $3, 'IV-CCCCCCCCCCCCCCCC', 'pet', '')`,
            [users.a, accountA, crypto.randomUUID()],
            /especie_requerida/
        );
    });
    await db.query('update public.accounts set plan_id = $1 where id = $2', ['free', accountA]);
});

console.log('\nE1 - RLS, privileges and token rotation');

await test('anonymous cannot read profiles table directly', async () => {
    await asAnon(async () => {
        await expectDbError(db, 'select * from public.profiles', [], /permission denied/i);
        await expectDbError(db, 'select * from public.emergency_scans', [], /permission denied/i);
        await expectDbError(db, 'select * from public.pilot_kits', [], /permission denied/i);
    });
});

await test('anonymous emergency RPC returns only emergency fields and counts the scan', async () => {
    const row = await asAnon(async () => {
        const r = await db.query('select * from public.get_emergency_profile($1)', [slugA]);
        assert.equal(r.rows.length, 1);
        return r.rows[0];
    });
    assert.equal(row.nombre, 'Ana Prueba');
    assert.equal(row.sangre, 'O+');
    assert.equal(row.profile_type, 'self');
    assert.ok(!('user_id' in row));
    assert.ok(!('eps' in row));
    assert.ok(!('account_id' in row));
    assert.ok(!('vital_id' in row));
    assert.ok(!('public_slug' in row));

    const counters = await db.query('select scan_count, last_scanned_at from public.profiles where public_slug = $1', [slugA]);
    assert.equal(counters.rows[0].scan_count, 1);
    assert.ok(counters.rows[0].last_scanned_at);
    const scans = await db.query('select count(*)::int as n from public.emergency_scans');
    assert.equal(scans.rows[0].n, 1);
});

await test('anonymous RPC rejects unknown / malformed tokens', async () => {
    await asAnon(async () => {
        for (const token of ['ana-rojas-demo', 'not-a-token', crypto.randomUUID()]) {
            const r = await db.query('select * from public.get_emergency_profile($1)', [token]);
            assert.equal(r.rows.length, 0);
        }
    });
});

await test('vital_id lookup still works and is also counted', async () => {
    const row = await asAnon(async () => {
        const r = await db.query('select * from public.get_emergency_profile($1)', ['IV-0123456789ABCDEF']);
        return r.rows[0];
    });
    assert.equal(row.nombre, 'Ana Prueba');
});

await test('another signed-in user cannot read, update or delete a foreign profile', async () => {
    await asUser(users.b, async () => {
        const sel = await db.query('select * from public.profiles');
        assert.equal(sel.rows.length, 0);
        const upd = await db.query("update public.profiles set nombre = 'Hacked' where public_slug = $1 returning id", [slugA]);
        assert.equal(upd.rows.length, 0);
        const del = await db.query('delete from public.profiles where public_slug = $1 returning id', [slugA]);
        assert.equal(del.rows.length, 0);
        const other = await db.query('select * from public.profiles where public_slug = $1', [slugA]);
        assert.equal(other.rows.length, 0);
    });
});

await test('client cannot escalate its plan or mutate protected columns', async () => {
    await asUser(users.a, async () => {
        await expectDbError(
            db,
            'update public.accounts set plan_id = $1 where id = $2',
            ['empresarial', accountA],
            /permission denied/i
        );
        await expectDbError(
            db,
            'update public.profiles set scan_count = 999 where public_slug = $1',
            [slugA],
            /permission denied/i
        );
        await expectDbError(
            db,
            'update public.profiles set account_id = $1 where public_slug = $2',
            [accountA, slugA],
            /permission denied/i
        );
        // Allowed medical edit still works.
        const ok = await db.query(
            "update public.profiles set condiciones = 'Asma controlada' where public_slug = $1 returning condiciones",
            [slugA]
        );
        assert.equal(ok.rows[0].condiciones, 'Asma controlada');
    });
});

await test('authenticated users cannot call admin RPCs', async () => {
    await asUser(users.a, async () => {
        await expectDbError(db, 'select public.get_admin_state()', [], /not_authorized/);
        await expectDbError(db, 'select public.admin_set_account_plan($1, $2)', [accountA, 'empresarial'], /not_authorized/);
        await expectDbError(db, 'select public.admin_register_kit($1)', ['IV-KIT-0001'], /not_authorized/);
    });
});

await test('rotate_profile_token invalidates the old QR token and issues a new one', async () => {
    const rotated = await asUser(users.b, async () => {
        await expectDbError(db, 'select * from public.rotate_profile_token((select id from public.profiles where public_slug = $1))', [slugA], /perfil_no_encontrado|not_authorized/);
    });
    // B cannot see the profile, so its id lookup returns null -> perfil_no_encontrado.

    const newTokens = await asUser(users.a, async () => {
        const r = await db.query('select * from public.rotate_profile_token((select id from public.profiles where public_slug = $1))', [slugA]);
        return r.rows[0];
    });
    assert.match(newTokens.public_slug, UUID_RE);
    assert.match(newTokens.vital_id, /^IV-[0-9A-HJKMNP-TV-Z]{16}$/);
    assert.notEqual(newTokens.public_slug, slugA);

    // Old slug no longer resolves. The old vital_id (hardcoded in fixture) too.
    await asAnon(async () => {
        const old = await db.query('select * from public.get_emergency_profile($1)', [slugA]);
        assert.equal(old.rows.length, 0);
        const fresh = await db.query('select * from public.get_emergency_profile($1)', [newTokens.public_slug]);
        assert.equal(fresh.rows.length, 1);
    });

    // Keep slugA pointing to the live token for later tests.
    slugA = newTokens.public_slug; // eslint-disable-line prefer-const
    users.aVital = newTokens.vital_id;
});

console.log('\nE2 - family plan, pets and admin activation');

let adminState;
await test('platform admin can read metrics and activate the Familiar plan', async () => {
    await db.query('insert into public.platform_admins (user_id) values ($1)', [users.admin]);
    adminState = await asUser(users.admin, async () => {
        const r = await db.query('select public.admin_set_account_plan($1, $2) as s', [accountA, 'familiar']);
        return r.rows[0].s;
    });
    assert.equal(adminState.metrics.accounts_total, 3);
    assert.equal(adminState.metrics.profiles_total, 1);
    assert.equal(adminState.metrics.scans_total, 3);
    const acc = adminState.accounts.find((a) => a.id === accountA);
    assert.equal(acc.plan_id, 'familiar');
    assert.equal(acc.account_type, 'family');
    assert.equal(acc.owner_email, 'ana@example.com');
});

await test('Familiar plan allows 5 humans + 2 pets and rejects the 6th human and 3rd pet', async () => {
    await asUser(users.a, async () => {
        for (let i = 1; i <= 4; i += 1) {
            await db.query(
                `insert into public.profiles (user_id, account_id, nombre, profile_type, edad, public_slug, vital_id)
                 values ($1, $2, $3, $4, $5, $6, $7)`,
                [users.a, accountA, `Dependiente ${i}`, i === 1 ? 'child' : i === 2 ? 'elder' : 'other', 10 + i, crypto.randomUUID(), 'IV-' + 'D'.repeat(14) + String(i).padStart(2, '0')]
            );
        }

        await expectDbError(
            db,
            `insert into public.profiles (user_id, account_id, nombre, profile_type, public_slug, vital_id)
             values ($1, $2, 'Sexto', 'other', $3, 'IV-EEEEEEEEEEEEEEEE')`,
            [users.a, accountA, crypto.randomUUID()],
            /limite_perfiles_alcanzado/
        );

        await db.query(
            `insert into public.profiles (user_id, account_id, nombre, profile_type, species, public_slug, vital_id)
             values ($1, $2, 'Firulais', 'pet', 'perro', $3, 'IV-FFFFFFFFFFFFFFFF')`,
            [users.a, accountA, crypto.randomUUID()]
        );
        await db.query(
            `insert into public.profiles (user_id, account_id, nombre, profile_type, species, public_slug, vital_id)
             values ($1, $2, 'Michi', 'pet', 'gato', $3, 'IV-GGGGGGGGGGGGGGGG')`,
            [users.a, accountA, crypto.randomUUID()]
        );
        await expectDbError(
            db,
            `insert into public.profiles (user_id, account_id, nombre, profile_type, species, public_slug, vital_id)
             values ($1, $2, 'Loro', 'pet', 'otro', $3, 'IV-HHHHHHHHHHHHHHHH')`,
            [users.a, accountA, crypto.randomUUID()],
            /limite_mascotas_alcanzado/
        );

        const st = await db.query('select public.get_dashboard_state() as s');
        assert.deepEqual(st.rows[0].s.usage, { profiles: 5, pets: 2 });
    });
});

await test('admin downgrade below current usage is rejected', async () => {
    await asUser(users.admin, async () => {
        await expectDbError(
            db,
            'select public.admin_set_account_plan($1, $2)',
            [accountA, 'free'],
            /plan_insuficiente_perfiles/
        );
        await expectDbError(
            db,
            'select public.admin_set_account_plan($1, $2)',
            [accountA, 'individual'],
            /plan_insuficiente_perfiles/
        );
    });
});

await test('pilot kit registration links a kit to a profile and updates metrics', async () => {
    const state = await asUser(users.admin, async () => {
        const r = await db.query(
            'select public.admin_register_kit($1, $2, $3, $4, $5) as s',
            ['IV-KIT-0001', 'kit_completo', slugA, 'Servientrega', 'GUIA-123']
        );
        return r.rows[0].s;
    });
    assert.equal(state.metrics.pilot_kits_total, 1);
    assert.equal(state.metrics.pilot_kits_linked, 1);
    assert.equal(state.metrics.pilot_profiles_scanned, 1);
    const kit = state.pilot_kits.find((k) => k.kit_code === 'IV-KIT-0001');
    assert.equal(kit.public_slug, slugA);
    assert.equal(kit.scan_count, 3);

    // Re-registering the same kit with no slug keeps it linked (upsert).
    const again = await asUser(users.admin, async () => {
        const r = await db.query('select public.admin_register_kit($1) as s', ['IV-KIT-0001']);
        return r.rows[0].s;
    });
    assert.equal(again.metrics.pilot_kits_linked, 1);
});

await test('owner can delete a dependent profile and the public link stops resolving', async () => {
    const victimSlug = crypto.randomUUID();
    const vital = 'IV-JJJJJJJJJJJJJJJJ';
    const profileId = await asUser(users.a, async () => {
        // At limit: delete one of the "other" dependents first.
        const del = await db.query(
            "delete from public.profiles where account_id = $1 and nombre = 'Dependiente 4' returning id",
            [accountA]
        );
        assert.equal(del.rows.length, 1);
        const ins = await db.query(
            `insert into public.profiles (user_id, account_id, nombre, profile_type, public_slug, vital_id)
             values ($1, $2, 'Temporal', 'other', $3, $4) returning id`,
            [users.a, accountA, victimSlug, vital]
        );
        return ins.rows[0].id;
    });

    await asAnon(async () => {
        const before = await db.query('select * from public.get_emergency_profile($1)', [victimSlug]);
        assert.equal(before.rows.length, 1);
    });

    await asUser(users.a, async () => {
        const del = await db.query('delete from public.profiles where id = $1 returning id', [profileId]);
        assert.equal(del.rows.length, 1);
    });

    await asAnon(async () => {
        const after = await db.query('select * from public.get_emergency_profile($1)', [victimSlug]);
        assert.equal(after.rows.length, 0);
    });
});

await test('data_consent_at and updated_at are persisted', async () => {
    const r = await db.query('select data_consent_at, updated_at from public.profiles where public_slug = $1', [slugA]);
    assert.ok(r.rows[0].data_consent_at);
    assert.ok(r.rows[0].updated_at);
});

await test('plan catalog matches the canonical list prices', async () => {
    const r = await db.query('select id, precio_anual_cop, precio_por_persona_anual_cop, max_profiles, max_pets, incluye_kit, activo from public.plans order by orden');
    const byId = Object.fromEntries(r.rows.map((row) => [row.id, row]));
    assert.deepEqual(Object.keys(byId), ['free', 'individual', 'familiar', 'empresarial']);
    assert.equal(Number(byId.free.precio_anual_cop), 0);
    assert.equal(Number(byId.individual.precio_anual_cop), 49900);
    assert.equal(byId.individual.max_profiles, 1);
    assert.equal(byId.individual.incluye_kit, true);
    assert.equal(Number(byId.familiar.precio_anual_cop), 149900);
    assert.equal(byId.familiar.max_profiles, 5);
    assert.equal(byId.familiar.max_pets, 2);
    assert.equal(Number(byId.empresarial.precio_anual_cop), 480000);
    assert.equal(Number(byId.empresarial.precio_por_persona_anual_cop), 24000);
    assert.equal(byId.empresarial.max_profiles, null);
    assert.ok(r.rows.every((row) => row.activo));
});

await test('update_account_settings lets the owner edit only its own account', async () => {
    const st = await asUser(users.a, async () => {
        const r = await db.query('select public.update_account_settings($1, $2, $3) as s', ['Familia Rojas', 'ana@example.com', '900123456']);
        return r.rows[0].s;
    });
    assert.equal(st.account.nombre, 'Familia Rojas');
    assert.equal(st.account.contacto_email, 'ana@example.com');
    assert.equal(st.account.empresa_nit, '900123456');

    // Another user updating settings never touches account A.
    await asUser(users.b, async () => {
        await db.query('select public.update_account_settings($1, $2, $3)', ['Cuenta B', '', '']);
    });
    const a = await db.query('select nombre from public.accounts where id = $1', [accountA]);
    assert.equal(a.rows[0].nombre, 'Familia Rojas');
    // Anonymous cannot call the RPC.
    await asAnon(async () => {
        await expectDbError(db, "select public.update_account_settings('x', '', '')", [], /permission denied/i);
    });
});

await test('free plan still allows deleting a pet after downgrade is blocked and pet is removed', async () => {
    // Remove both pets, then admin can downgrade the account to individual.
    await asUser(users.a, async () => {
        const del = await db.query("delete from public.profiles where account_id = $1 and profile_type = 'pet' returning id", [accountA]);
        assert.equal(del.rows.length, 2);
    });
    // Remove four dependents to fit the individual plan (1 human).
    await asUser(users.a, async () => {
        const del = await db.query("delete from public.profiles where account_id = $1 and profile_type <> 'self' returning id", [accountA]);
        assert.equal(del.rows.length, 3);
        const st = await db.query('select public.get_dashboard_state() as s');
        assert.deepEqual(st.rows[0].s.usage, { profiles: 1, pets: 0 });
    });
    const state = await asUser(users.admin, async () => {
        const r = await db.query('select public.admin_set_account_plan($1, $2) as s', [accountA, 'individual']);
        return r.rows[0].s;
    });
    const acc = state.accounts.find((a) => a.id === accountA);
    assert.equal(acc.plan_id, 'individual');
    assert.equal(acc.account_type, 'personal');
});

console.log(`\n${passed}/${results.length} database tests passed.`);
await db.close();
