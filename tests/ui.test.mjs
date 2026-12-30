/**
 * InfoVial - frontend verification suite (E1/E2/E3).
 *
 * Runs the real static files from public/ behind a small HTTP server that
 * mirrors the Vercel/Netlify rewrites and CSP. supabase-config.js is replaced
 * per page by an in-memory mock of the Supabase client + RPCs; the database
 * behavior itself is covered by tests/db.test.mjs (PGlite).
 *
 * Run: npm run test:ui   (from tests/)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const CSP =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.supabase.co wss://*.supabase.co; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';";

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
    '.woff2': 'font/woff2'
};

const LEGAL = {
    '/privacy': 'legal/privacy.html',
    '/terms': 'legal/terms.html',
    '/disclaimer': 'legal/disclaimer.html',
    '/data-policy': 'legal/data-policy.html',
    '/manual': 'legal/manual.html'
};

function resolveTarget(pathname) {
    if (pathname === '/') return 'index.html';
    if (pathname === '/planes') return 'planes.html';
    if (pathname === '/admin') return 'admin.html';
    if (pathname === '/checkout' || pathname.startsWith('/checkout/')) return '404.html';
    if (/^\/u\/[^/]+\/?$/.test(pathname)) return 'u.html';
    if (LEGAL[pathname]) return LEGAL[pathname];
    return pathname.replace(/^\/+/, '');
}

function startServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const url = new URL(req.url, 'http://127.0.0.1');
            let pathname;

            try {
                pathname = decodeURIComponent(url.pathname);
            } catch (err) {
                res.writeHead(400).end('Bad request');
                return;
            }

            const target = resolveTarget(pathname);
            const file = path.resolve(PUBLIC_DIR, target);

            if (
                !file.startsWith(PUBLIC_DIR + path.sep) ||
                !fs.existsSync(file) ||
                fs.statSync(file).isDirectory()
            ) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const headers = {
                'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
                'Cache-Control': 'no-store',
                'Content-Security-Policy': CSP,
                'X-Content-Type-Options': 'nosniff',
                'X-Frame-Options': 'DENY',
                'Referrer-Policy': 'strict-origin-when-cross-origin'
            };

            res.writeHead(200, headers);
            fs.createReadStream(file).pipe(res);
        });

        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function findChrome() {
    const candidates = [
        process.env.CHROME_PATH,
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ].filter(Boolean);

    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    throw new Error('No Chromium browser found. Set CHROME_PATH to chrome.exe or msedge.exe.');
}

/* -------------------------------------------------------------------------- */
/* In-memory Supabase mock (served in place of /js/supabase-config.js)        */
/* -------------------------------------------------------------------------- */

const MOCK_CLIENT_SOURCE = `
(function () {
    'use strict';
    var state = JSON.parse(JSON.stringify(window.__INFOVIAL_MOCK_CONFIG__ || {}));
    state.calls = state.calls || [];
    state.inserted = state.inserted || [];
    state.updated = state.updated || [];
    state.deleted = state.deleted || [];
    state.metadataUpdates = state.metadataUpdates || [];
    state.signOutCalled = false;

    function clone(value) {
        return value == null ? value : JSON.parse(JSON.stringify(value));
    }

    function errorFrom(spec) {
        if (!spec) return null;
        var err = new Error(spec.message || 'mock error');
        err.code = spec.code || '';
        err.details = spec.details || '';
        return err;
    }

    function dashboardState() {
        var humans = state.profiles.filter(function (p) { return p.profile_type !== 'pet'; }).length;
        var pets = state.profiles.filter(function (p) { return p.profile_type === 'pet'; }).length;
        var scans = state.profiles.reduce(function (sum, p) { return sum + (Number(p.scan_count) || 0); }, 0);
        var scanned = state.profiles.filter(function (p) { return (Number(p.scan_count) || 0) > 0; }).length;
        return {
            account: clone(state.account),
            plan: clone(state.plan),
            profiles: clone(state.profiles),
            usage: { profiles: humans, pets: pets },
            stats: { total_scans: scans, scanned_profiles: scanned }
        };
    }

    function refreshAdminMetrics() {
        var admin = state.admin;
        if (!admin) return;
        var m = admin.metrics || (admin.metrics = {});
        var byPlan = {};
        (admin.accounts || []).forEach(function (a) {
            byPlan[a.plan_id] = (byPlan[a.plan_id] || 0) + 1;
        });
        m.accounts_total = (admin.accounts || []).length;
        m.accounts_by_plan = byPlan;
        m.pilot_kits_total = (admin.pilot_kits || []).length;
        m.pilot_kits_linked = (admin.pilot_kits || []).filter(function (k) { return !!k.public_slug; }).length;
    }

    function adminState() {
        refreshAdminMetrics();
        return clone(state.admin);
    }

    function findProfileByToken(token) {
        var value = String(token || '').trim().toLowerCase();
        return state.profiles.find(function (p) {
            return String(p.public_slug || '').toLowerCase() === value ||
                String(p.vital_id || '').toLowerCase() === value;
        });
    }

    async function rpc(name, params) {
        var p = params || {};
        state.calls.push({ name: name, params: clone(p) });

        if (state.failRpc && state.failRpc[name]) {
            return { data: null, error: errorFrom(state.failRpc[name]) };
        }

        if (name === 'ensure_account') {
            return { data: state.account ? state.account.id : null, error: null };
        }

        if (name === 'get_dashboard_state') {
            if (!state.account) return { data: null, error: null };
            return { data: dashboardState(), error: null };
        }

        if (name === 'get_emergency_profile') {
            var rows = state.emergencyProfile ? [clone(state.emergencyProfile)] : [];
            return { data: rows, error: null };
        }

        if (name === 'update_account_settings') {
            if (!state.account) return { data: null, error: errorFrom({ message: 'not_authenticated', code: '42501' }) };
            var nombre = String(p.p_nombre == null ? '' : p.p_nombre).trim().slice(0, 120);
            var email = String(p.p_contacto_email == null ? '' : p.p_contacto_email).trim().slice(0, 160);
            var nit = String(p.p_empresa_nit == null ? '' : p.p_empresa_nit).trim().slice(0, 40);
            if (nombre) state.account.nombre = nombre;
            if (email) state.account.contacto_email = email;
            if (nit) state.account.empresa_nit = nit;
            return { data: dashboardState(), error: null };
        }

        if (name === 'rotate_profile_token') {
            var target = state.profiles.find(function (x) { return x.id === p.p_profile_id; });
            if (!target) return { data: null, error: errorFrom({ message: 'perfil_no_encontrado', code: 'P0002' }) };
            target.public_slug = '99999999-9999-4999-8999-999999999999';
            target.vital_id = 'IV-ZZZZZZZZZZZZZZZZ';
            target.updated_at = new Date().toISOString();
            return { data: { id: target.id, public_slug: target.public_slug, vital_id: target.vital_id }, error: null };
        }

        if (name === 'get_admin_state') {
            if (!state.isAdmin) return { data: null, error: errorFrom({ message: 'not_authorized', code: '42501' }) };
            return { data: adminState(), error: null };
        }

        if (name === 'admin_set_account_plan') {
            if (!state.isAdmin) return { data: null, error: errorFrom({ message: 'not_authorized', code: '42501' }) };
            var admin = state.admin;
            var plan = (admin.plans || []).find(function (x) { return x.id === p.p_plan_id && x.activo !== false; });
            if (!plan) return { data: null, error: errorFrom({ message: 'plan_invalido', code: '22023' }) };
            var account = (admin.accounts || []).find(function (x) { return x.id === p.p_account_id; });
            if (!account) return { data: null, error: errorFrom({ message: 'cuenta_no_encontrada', code: 'P0002' }) };
            if (plan.max_profiles != null && account.profiles_count > plan.max_profiles) {
                return { data: null, error: errorFrom({ message: 'plan_insuficiente_perfiles', code: 'P0001' }) };
            }
            if (account.pets_count > (plan.max_pets || 0)) {
                return { data: null, error: errorFrom({ message: 'plan_insuficiente_mascotas', code: 'P0001' }) };
            }
            account.plan_id = plan.id;
            account.plan_nombre = plan.nombre;
            account.account_type = plan.id === 'familiar' ? 'family' : (plan.id === 'empresarial' ? 'corporate' : 'personal');
            return { data: adminState(), error: null };
        }

        if (name === 'admin_register_kit') {
            if (!state.isAdmin) return { data: null, error: errorFrom({ message: 'not_authorized', code: '42501' }) };
            var code = String(p.p_kit_code == null ? '' : p.p_kit_code).trim().toUpperCase();
            if (!code || code.length > 40) {
                return { data: null, error: errorFrom({ message: 'kit_code_invalido', code: '22023' }) };
            }
            var linked = null;
            if (p.p_public_slug && String(p.p_public_slug).trim()) {
                linked = findProfileByToken(p.p_public_slug);
                if (!linked) {
                    return { data: null, error: errorFrom({ message: 'perfil_no_encontrado', code: 'P0002' }) };
                }
            }
            var kits = state.admin.pilot_kits || (state.admin.pilot_kits = []);
            var existing = kits.find(function (k) { return k.kit_code === code; });
            var now = new Date().toISOString();
            var kitType = String(p.p_kit_type || 'kit_completo').trim() || 'kit_completo';
            var carrier = String(p.p_carrier || '').trim().slice(0, 60);
            var tracking = String(p.p_tracking || '').trim().slice(0, 80);
            if (existing) {
                existing.kit_type = kitType;
                if (linked) {
                    existing.public_slug = linked.public_slug;
                    existing.nombre = linked.nombre;
                    existing.profile_type = linked.profile_type;
                    existing.delivered_at = existing.delivered_at || now;
                }
                if (carrier) existing.carrier = carrier;
                if (tracking) existing.tracking_number = tracking;
            } else {
                kits.push({
                    kit_code: code,
                    kit_type: kitType,
                    public_slug: linked ? linked.public_slug : null,
                    nombre: linked ? linked.nombre : null,
                    profile_type: linked ? linked.profile_type : null,
                    carrier: carrier || null,
                    tracking_number: tracking || null,
                    delivered_at: linked ? now : null,
                    first_scan_at: null,
                    scan_count: linked ? (Number(linked.scan_count) || 0) : 0
                });
            }
            return { data: adminState(), error: null };
        }

        return { data: null, error: errorFrom({ message: 'unknown rpc ' + name }) };
    }

    function makeBuilder(table) {
        var op = null;
        var payload = null;
        var filterId = null;
        var single = false;
        var builder;

        function exec() {
            if (table !== 'profiles') {
                return { data: null, error: errorFrom({ message: 'permission denied for table ' + table, code: '42501' }) };
            }

            if (state.mutateError) {
                return { data: null, error: errorFrom(state.mutateError) };
            }

            if (op === 'insert') {
                var id = 'p-new-' + (state.profiles.length + 1) + '-' + Math.random().toString(36).slice(2, 7);
                var now = new Date().toISOString();
                var row = Object.assign({
                    id: id,
                    scan_count: 0,
                    last_scanned_at: null,
                    created_at: now,
                    updated_at: now,
                    is_active: true
                }, payload);
                state.profiles.push(row);
                state.inserted.push(clone(payload));
                if (single) return { data: { id: id }, error: null };
                return { data: [clone(row)], error: null };
            }

            if (op === 'update') {
                var idx = state.profiles.findIndex(function (x) { return x.id === filterId; });
                if (idx < 0) return { data: null, error: errorFrom({ message: 'perfil_no_encontrado', code: 'P0002' }) };
                Object.assign(state.profiles[idx], payload, { updated_at: new Date().toISOString() });
                state.updated.push({ id: filterId, payload: clone(payload) });
                if (single) return { data: { id: filterId }, error: null };
                return { data: [{ id: filterId }], error: null };
            }

            if (op === 'delete') {
                state.profiles = state.profiles.filter(function (x) { return x.id !== filterId; });
                state.deleted.push(filterId);
                return { data: null, error: null };
            }

            if (op === 'select') {
                return { data: clone(state.profiles), error: null };
            }

            return { data: null, error: null };
        }

        builder = {
            select: function () { return builder; },
            insert: function (value) { op = 'insert'; payload = value; return builder; },
            update: function (value) { op = 'update'; payload = value; return builder; },
            delete: function () { op = 'delete'; return builder; },
            eq: function (column, value) {
                if (column === 'id') filterId = value;
                return builder;
            },
            single: function () { single = true; return builder; },
            then: function (resolve, reject) {
                return Promise.resolve(exec()).then(resolve, reject);
            }
        };

        return builder;
    }

    var client = {
        auth: {
            getSession: async function () {
                return { data: { session: state.session ? clone(state.session) : null }, error: null };
            },
            onAuthStateChange: function () {
                return { data: { subscription: { unsubscribe: function () {} } } };
            },
            signOut: async function () {
                state.signOutCalled = true;
                state.session = null;
                try { sessionStorage.setItem('__infovial_mock_signed_out', '1'); } catch (e) {}
                return { error: null };
            },
            updateUser: async function (attrs) {
                state.metadataUpdates.push(clone(attrs || {}));
                if (state.session && state.session.user) {
                    state.session.user.user_metadata = Object.assign(
                        {},
                        state.session.user.user_metadata || {},
                        (attrs && attrs.data) || {}
                    );
                }
                return { data: { user: state.session ? state.session.user : null }, error: null };
            }
        },
        rpc: rpc,
        from: makeBuilder
    };

    window.supabaseClient = client;
    window.__mock = {
        getState: function () { return state; },
        setMutateError: function (spec) { state.mutateError = spec || null; }
    };
})();
`;

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const PLANS = {
    free: {
        id: 'free', nombre: 'Gratis', activo: true, orden: 1,
        descripcion: 'Tu perfil de emergencia digital, accesible por QR o enlace sin costo.',
        precio_anual_cop: 0, precio_por_persona_anual_cop: null,
        max_profiles: 1, max_pets: 0, incluye_kit: false, destacado: false,
        features: ['1 perfil de emergencia', 'QR digital con el logo de InfoVial']
    },
    individual: {
        id: 'individual', nombre: 'Individual', activo: true, orden: 2,
        descripcion: 'Un perfil titular con su kit físico de emergencia enviado a domicilio.',
        precio_anual_cop: 49900, precio_por_persona_anual_cop: null,
        max_profiles: 1, max_pets: 0, incluye_kit: true, destacado: false,
        features: ['1 perfil titular', 'Kit físico: llavero QR, tarjeta y adhesivo laminado']
    },
    familiar: {
        id: 'familiar', nombre: 'Familiar', activo: true, orden: 3,
        descripcion: 'Protege a todo tu núcleo: menores, adultos mayores y mascotas.',
        precio_anual_cop: 149900, precio_por_persona_anual_cop: null,
        max_profiles: 5, max_pets: 2, incluye_kit: true, destacado: true,
        features: ['Hasta 5 perfiles humanos', 'Hasta 2 perfiles de mascotas', '2 kits físicos incluidos (titular + acompañante)', 'Panel de grupo con perfiles independientes']
    },
    empresarial: {
        id: 'empresarial', nombre: 'Empresarial', activo: true, orden: 4,
        descripcion: 'Dashboard corporativo para equipos en calle, conductores y personal operativo.',
        precio_anual_cop: 480000, precio_por_persona_anual_cop: 24000,
        max_profiles: null, max_pets: 0, incluye_kit: false, destacado: false,
        features: ['Panel corporativo de colaboradores', 'Perfiles según contrato (sin límite fijo)']
    }
};

const SESSION = {
    access_token: 'test-token',
    user: { id: 'user-1', email: 'ana@example.com', user_metadata: {} }
};

function makeProfile(overrides) {
    return Object.assign({
        id: 'p-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        nombre: 'Ana Rojas',
        edad: 34,
        sangre: 'O+',
        condiciones: 'Asma',
        medicamentos: 'Inhalador',
        contacto_nombre: 'Carlos Rojas',
        contacto_relacion: 'Esposo',
        telefono_emergencia: '3001234567',
        ciudad: 'Medellín',
        eps: 'Sura',
        profile_type: 'self',
        species: '',
        department: '',
        public_slug: '11111111-1111-4111-8111-111111111111',
        vital_id: 'IV-AAAAAAAAAAAAAAAA',
        scan_count: 4,
        last_scanned_at: '2026-12-29T15:00:00.000Z',
        data_consent_at: '2026-12-01T12:00:00.000Z',
        created_at: '2026-12-01T12:00:00.000Z',
        updated_at: '2026-12-20T12:00:00.000Z',
        is_active: true
    }, overrides || {});
}

function familiarConfig(overrides) {
    return Object.assign({
        session: SESSION,
        account: {
            id: 'acc-1',
            nombre: 'Familia Rojas',
            account_type: 'family',
            plan_id: 'familiar',
            contacto_email: 'ana@example.com',
            empresa_nit: '',
            created_at: '2026-12-01T12:00:00.000Z'
        },
        plan: PLANS.familiar,
        profiles: [
            makeProfile({}),
            makeProfile({
                id: 'p-mateo', nombre: 'Mateo Rojas', edad: 9, sangre: 'A+', condiciones: 'Alergia leve al polvo',
                medicamentos: 'Ninguno', contacto_nombre: 'Ana Rojas', contacto_relacion: 'Madre',
                telefono_emergencia: '3001234567', profile_type: 'child',
                public_slug: '22222222-2222-4222-8222-222222222222', vital_id: 'IV-BBBBBBBBBBBBBBBB',
                scan_count: 1, last_scanned_at: '2026-12-28T10:00:00.000Z'
            }),
            makeProfile({
                id: 'p-firulais', nombre: 'Firulais', edad: 5, sangre: '', condiciones: 'Alérgico al pollo',
                medicamentos: 'Ninguno', contacto_nombre: 'Ana Rojas', contacto_relacion: 'Dueña',
                telefono_emergencia: '3001234567', eps: '', ciudad: 'Medellín', profile_type: 'pet', species: 'perro',
                public_slug: '33333333-3333-4333-8333-333333333333', vital_id: 'IV-CCCCCCCCCCCCCCCC',
                scan_count: 2, last_scanned_at: '2026-12-27T09:00:00.000Z'
            })
        ],
        emergencyProfile: null,
        isAdmin: false,
        admin: null,
        failRpc: null
    }, overrides || {});
}

function freeConfig(overrides) {
    return Object.assign({
        session: SESSION,
        account: {
            id: 'acc-free',
            nombre: 'Cuenta Gratis',
            account_type: 'personal',
            plan_id: 'free',
            contacto_email: 'gratis@example.com',
            empresa_nit: '',
            created_at: '2026-12-10T12:00:00.000Z'
        },
        plan: PLANS.free,
        profiles: [
            makeProfile({
                id: 'p-free', account_id: 'acc-free', nombre: 'Laura Gómez', profile_type: 'self',
                public_slug: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', vital_id: 'IV-DDDDDDDDDDDDDDDD', scan_count: 0,
                last_scanned_at: null
            })
        ],
        isAdmin: false,
        admin: null,
        failRpc: null
    }, overrides || {});
}

function adminFixtureConfig(overrides) {
    return Object.assign({
        session: SESSION,
        account: null,
        plan: null,
        profiles: [
            makeProfile({}),
            makeProfile({ id: 'p-2', nombre: 'Mateo Rojas', profile_type: 'child', public_slug: '22222222-2222-4222-8222-222222222222', vital_id: 'IV-BBBBBBBBBBBBBBBB' }),
            makeProfile({ id: 'p-3', nombre: 'Luis Rojas', profile_type: 'elder', public_slug: '33333333-3333-4333-8333-333333333333', vital_id: 'IV-CCCCCCCCCCCCCCCC' }),
            makeProfile({ id: 'p-4', nombre: 'Sofía Rojas', profile_type: 'child', public_slug: '44444444-4444-4444-8444-444444444444', vital_id: 'IV-EEEEEEEEEEEEEEEE' }),
            makeProfile({ id: 'p-5', nombre: 'Lucía Rojas', profile_type: 'child', public_slug: '55555555-5555-4555-8555-555555555555', vital_id: 'IV-FFFFFFFFFFFFFFFF' }),
            makeProfile({ id: 'p-6', nombre: 'Pedro Rojas', profile_type: 'elder', public_slug: '66666666-6666-4666-8666-666666666666', vital_id: 'IV-GGGGGGGGGGGGGGGG' }),
            makeProfile({ id: 'p-pet', nombre: 'Firulais', profile_type: 'pet', species: 'perro', public_slug: '77777777-7777-4777-8777-777777777777', vital_id: 'IV-HHHHHHHHHHHHHHHH' })
        ],
        isAdmin: true,
        admin: {
            plans: [PLANS.free, PLANS.individual, PLANS.familiar, PLANS.empresarial],
            metrics: {
                accounts_total: 2, profiles_total: 11, human_profiles: 10, pet_profiles: 1,
                scans_total: 9, scanned_profiles: 3, scans_last_7d: 2,
                accounts_by_plan: { free: 1, familiar: 1 },
                pilot_kits_total: 2, pilot_kits_linked: 1, pilot_profiles_scanned: 1, pilot_scans_total: 4
            },
            accounts: [
                {
                    id: 'acc-a', nombre: 'Ana Rojas', account_type: 'family', plan_id: 'familiar', plan_nombre: 'Familiar',
                    owner_email: 'ana@example.com', profiles_count: 6, pets_count: 1, scans: 7,
                    created_at: '2026-12-10T12:00:00.000Z'
                },
                {
                    id: 'acc-b', nombre: 'Empresa Piloto SAS', account_type: 'personal', plan_id: 'free', plan_nombre: 'Gratis',
                    owner_email: 'ops@empresa.co', profiles_count: 1, pets_count: 0, scans: 2,
                    created_at: '2026-12-12T12:00:00.000Z'
                }
            ],
            pilot_kits: [
                {
                    kit_code: 'IV-KIT-001', kit_type: 'kit_completo', public_slug: '11111111-1111-4111-8111-111111111111',
                    nombre: 'Ana Rojas', profile_type: 'self', carrier: 'Interrapidísimo', tracking_number: 'G-001',
                    delivered_at: '2026-12-15T12:00:00.000Z', first_scan_at: '2026-12-16T15:00:00.000Z', scan_count: 4
                },
                {
                    kit_code: 'IV-KIT-002', kit_type: 'llavero', public_slug: null, nombre: null, profile_type: null,
                    carrier: null, tracking_number: null, delivered_at: null, first_scan_at: null, scan_count: 0
                }
            ]
        },
        failRpc: null
    }, overrides || {});
}

/* -------------------------------------------------------------------------- */
/* Test harness                                                               */
/* -------------------------------------------------------------------------- */

const results = [];
let browser;
let baseUrl;
let server;

async function newMockPage(config, options = {}) {
    const context = await browser.newContext({
        viewport: options.viewport || { width: 1280, height: 1000 },
        acceptDownloads: true
    });
    const page = await context.newPage();

    const cspViolations = [];
    const pageErrors = [];

    page.on('console', (msg) => {
        const text = msg.text();
        if (/Content Security Policy/i.test(text)) cspViolations.push(text);
    });
    page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));

    await page.addInitScript((cfg) => {
        window.__INFOVIAL_MOCK_CONFIG__ = cfg;
    }, JSON.parse(JSON.stringify(config)));

    await page.route('**/js/supabase-config.js', (route) => {
        route.fulfill({
            status: 200,
            contentType: 'application/javascript; charset=utf-8',
            body: MOCK_CLIENT_SOURCE
        });
    });

    // External font files are optional in this offline test environment.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());

    page.__cspViolations = cspViolations;
    page.__pageErrors = pageErrors;
    page.__context = context;
    return page;
}

function assertClean(page, label) {
    assert.deepEqual(page.__cspViolations, [], `${label}: CSP violations detected`);
    assert.deepEqual(page.__pageErrors, [], `${label}: uncaught page errors detected`);
}

async function closePage(page) {
    await page.__context.close();
}

async function test(name, fn) {
    try {
        await fn();
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
    } catch (err) {
        results.push({ name, ok: false, err });
        console.log(`  FAIL  ${name}`);
        console.log(String(err && err.stack ? err.stack : err).split('\n').map((l) => '        ' + l).join('\n'));
    }
}

async function waitDashboardReady(page) {
    await page.waitForFunction(() => {
        const content = document.getElementById('dashboard-content');
        const loader = document.getElementById('dashboard-loader');
        return content && !content.hidden && (!loader || loader.style.display === 'none');
    }, null, { timeout: 8000 });
}

async function waitModalVisible(page, id) {
    await page.waitForFunction((modalId) => {
        const el = document.getElementById(modalId);
        return el && getComputedStyle(el).display !== 'none' && el.classList.contains('active');
    }, id, { timeout: 5000 });
}

async function waitModalHidden(page, id) {
    await page.waitForFunction((modalId) => {
        const el = document.getElementById(modalId);
        return !el || getComputedStyle(el).display === 'none';
    }, id, { timeout: 5000 });
}

async function waitLoaderHidden(page) {
    await page.waitForFunction(() => {
        const loader = document.getElementById('dashboard-loader');
        return !loader || loader.style.display === 'none';
    }, null, { timeout: 5000 });
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

async function run() {
    const chromePath = findChrome();
    const started = await startServer();
    server = started.server;
    baseUrl = started.baseUrl;

    browser = await chromium.launch({
        executablePath: chromePath,
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });

    console.log(`\nInfoVial UI tests (${chromePath})\n`);

    /* ---------------------------- 404 / checkout --------------------------- */

    await test('paid checkout routes render the branded "payments not available" stub', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/checkout?plan=familiar`);
            await page.waitForSelector('#notfound');

            assert.equal(await page.title(), 'InfoVial - Pagos en línea no disponibles');
            assert.equal(await page.locator('#notfound-code').innerText(), '404');
            assert.equal(await page.locator('#notfound-kicker').textContent(), 'Próximamente');
            assert.equal(await page.locator('#notfound-title').innerText(), 'Los pagos en línea aún no están disponibles');
            assert.match(await page.locator('#notfound-desc').innerText(), /pasarela de pagos/i);
            assert.match(await page.locator('#notfound-primary').getAttribute('href'), /^mailto:alejandroolarte1046@gmail\.com/);
            assert.equal(await page.locator('#notfound-tertiary').getAttribute('href'), '/step1.html');
            assert.equal(await page.locator('.notfound-actions a').count(), 3);
            assert.ok(await page.locator('#notfound h1').isVisible());

            await page.goto(`${baseUrl}/checkout/gracias`);
            await page.waitForFunction(() => document.getElementById('notfound-kicker').textContent === 'Próximamente');
            assert.equal(await page.locator('#notfound-code').innerText(), '404');

            await page.goto(`${baseUrl}/404.html`);
            await page.waitForFunction(() => document.getElementById('notfound-kicker').textContent === 'Error 404');
            assert.equal(await page.locator('#notfound-kicker').textContent(), 'Error 404');
            assert.equal(await page.locator('#notfound-title').innerText(), 'Página no encontrada');
            assert.equal(await page.locator('#notfound-primary').getAttribute('href'), '/');
            assert.match(await page.title(), /Página no encontrada/);

            assertClean(page, 'checkout/404');
        } finally {
            await closePage(page);
        }
    });

    /* -------------------------------- planes ------------------------------- */

    await test('plans page lists the canonical prices and routes every paid CTA to /checkout', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/planes`);
            await page.waitForSelector('.plan-card');

            const cards = page.locator('.plan-card');
            assert.equal(await cards.count(), 4);

            const ids = await cards.evaluateAll((nodes) => nodes.map((n) => n.dataset.planId));
            assert.deepEqual(ids, ['free', 'individual', 'familiar', 'empresarial']);

            const names = await cards.locator('h2').allInnerTexts();
            assert.deepEqual(names, ['Gratis', 'Individual', 'Familiar', 'Empresarial']);

            assert.match(await page.locator('[data-plan-id="free"] .plan-price').innerText(), /\$0\s+COP \/ año/);
            assert.match(await page.locator('[data-plan-id="individual"] .plan-price').innerText(), /\$49\.900\s+COP \/ año/);
            assert.match(await page.locator('[data-plan-id="familiar"] .plan-price').innerText(), /\$149\.900\s+COP \/ año/);
            assert.match(await page.locator('[data-plan-id="empresarial"] .plan-price').innerText(), /Desde \$24\.000\s+COP \/ persona \/ año/);
            assert.match(await page.locator('[data-plan-id="empresarial"] .plan-price-note').innerText(), /Mínimo 20 colaboradores/);

            assert.ok(await page.locator('[data-plan-id="familiar"]').evaluate((el) => el.classList.contains('featured')));
            assert.equal(await page.locator('[data-plan-id="familiar"] .plan-flag').textContent(), 'Más elegido');

            const hrefs = await cards.locator('[data-plan-cta]').evaluateAll((links) =>
                links.map((a) => ({ id: a.dataset.planCta, href: a.getAttribute('href') }))
            );
            assert.deepEqual(hrefs, [
                { id: 'free', href: '/step1.html' },
                { id: 'individual', href: '/checkout?plan=individual' },
                { id: 'familiar', href: '/checkout?plan=familiar' },
                { id: 'empresarial', href: '/checkout?plan=empresarial' }
            ]);

            // Clicking a paid plan lands on the disabled-payments stub.
            await page.click('[data-plan-cta="familiar"]');
            await page.waitForURL('**/checkout?plan=familiar');
            await page.waitForFunction(() => document.getElementById('notfound-kicker').textContent === 'Próximamente');
            assert.equal(await page.locator('#notfound-title').innerText(), 'Los pagos en línea aún no están disponibles');

            assertClean(page, 'planes');
        } finally {
            await closePage(page);
        }
    });

    await test('plans, checkout and 404 pages fit a 360px mobile viewport', async () => {
        const page = await newMockPage(familiarConfig(), { viewport: { width: 360, height: 780 } });
        try {
            for (const url of ['/planes', '/checkout?plan=familiar', '/404.html']) {
                await page.goto(baseUrl + url);
                await page.waitForLoadState('domcontentloaded');
                const overflow = await page.evaluate(() => ({
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth
                }));
                assert.ok(overflow.scrollWidth <= overflow.innerWidth + 1, `${url} overflows horizontally: ${overflow.scrollWidth} > ${overflow.innerWidth}`);
            }
            assertClean(page, 'mobile');
        } finally {
            await closePage(page);
        }
    });

    /* ------------------------------- dashboard ----------------------------- */

    await test('dashboard: multi-profile switching, pet display, QR modal with InfoVial logo', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            assert.equal(await page.locator('#dash-name').innerText(), 'Familia Rojas');
            assert.match(await page.locator('#dash-meta').innerText(), /Plan Familiar · 2 \/ 5 perfiles · 1 \/ 2 mascotas/);
            assert.equal(await page.locator('#pill-plan').textContent(), 'Plan: Familiar');
            assert.equal(await page.locator('#pill-scans').textContent(), 'Escaneos: 7');

            const chips = page.locator('#profile-chips .chip');
            assert.equal(await chips.count(), 3);
            assert.equal(await chips.nth(0).getAttribute('data-profile-id'), 'p-1');
            assert.match(await chips.nth(0).innerText(), /Ana Rojas[\s\S]*Titular/i);
            assert.match(await chips.nth(1).innerText(), /Mateo Rojas[\s\S]*Hijo\/a/i);
            assert.match(await chips.nth(2).innerText(), /Firulais[\s\S]*Perro/i);

            assert.equal(await page.locator('#detail-nombre').innerText(), 'Ana Rojas');
            assert.equal(await page.locator('#detail-tag').textContent(), 'Titular');
            const humanRows = await page.locator('#detail-rows').innerText();
            assert.match(humanRows, /Grupo sanguíneo[\s\S]*O\+/i);
            assert.match(humanRows, /EPS \/ Seguro[\s\S]*Sura/i);
            assert.match(humanRows, /Condiciones \/ Alergias[\s\S]*Asma/i);
            assert.equal(await page.locator('#stat-scans').innerText(), '4');

            // Switch to the pet profile: medical labels adapt and blood type disappears.
            await page.click('#profile-chips [data-profile-id="p-firulais"]');
            assert.equal(await page.locator('#detail-nombre').innerText(), 'Firulais');
            assert.equal(await page.locator('#detail-tag').textContent(), 'Perro');
            assert.ok(await page.locator('#detail-tag').evaluate((el) => el.classList.contains('pet')));
            const petRows = await page.locator('#detail-rows').innerText();
            assert.doesNotMatch(petRows, /Grupo sanguíneo/i);
            assert.doesNotMatch(petRows, /EPS \/ Seguro/i);
            assert.match(petRows, /Alergias \/ Cuidados[\s\S]*Alérgico al pollo/i);
            assert.match(petRows, /Cuidados \/ Medicamentos[\s\S]*Ninguno/i);
            assert.match(await page.locator('#detail-sub').innerText(), /Perro · 5 años · Medellín/);

            // QR modal keeps the existing branded generator and token format.
            await page.click('[data-action="qr"]');
            await waitModalVisible(page, 'modal-qr');
            await page.waitForSelector('#qr-modal-display canvas', { timeout: 8000 });
            assert.equal(await page.locator('#qr-modal-name').textContent(), 'Firulais');
            assert.equal(await page.locator('#masked-vial-id').innerText(), 'IV-CCCCCCCCCCCCCCCC');
            assert.equal(await page.locator('#qr-modal-display canvas').getAttribute('role'), 'img');
            assert.match(await page.locator('#qr-modal-display canvas').getAttribute('aria-label'), /Firulais/);
            const qrLib = await page.evaluate(() => typeof QRCodeStyling);
            assert.equal(qrLib, 'function');
            await page.click('[data-modal-close="modal-qr"]');
            await waitModalHidden(page, 'modal-qr');

            assertClean(page, 'dashboard switching/QR');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: edit profile persists fields, clears emergency cache and updates stats', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            const slug = '11111111-1111-4111-8111-111111111111';
            await page.evaluate((s) => {
                localStorage.setItem('infovial_emergency_cache_' + s, JSON.stringify({ v: 3, ts: Date.now(), data: { nombre: 'Ana Rojas' } }));
            }, slug);
            assert.equal(await page.evaluate((s) => localStorage.getItem('infovial_emergency_cache_' + s) !== null, slug), true);

            await page.click('[data-action="edit"]');
            await waitModalVisible(page, 'modal-edit');
            assert.equal(await page.locator('#modal-edit-title').innerText(), 'Editar perfil');
            assert.equal(await page.locator('#field-type').isVisible(), false);
            assert.equal(await page.locator('#field-consent').isVisible(), false);
            assert.equal(await page.inputValue('#edit-nombre'), 'Ana Rojas');
            assert.equal(await page.inputValue('#edit-sangre'), 'O+');
            assert.equal(await page.inputValue('#edit-ciudad'), 'Medellín');

            await page.fill('#edit-ciudad', 'Envigado');
            await page.fill('#edit-condiciones', 'Asma leve');
            await page.click('#edit-save-btn');
            await waitModalHidden(page, 'modal-edit');

            const saved = await page.evaluate(() => window.__mock.getState().updated[0]);
            assert.equal(saved.id, 'p-1');
            assert.equal(saved.payload.ciudad, 'Envigado');
            assert.equal(saved.payload.condiciones, 'Asma leve');
            assert.equal('profile_type' in saved.payload, false);
            assert.equal('account_id' in saved.payload, false);
            assert.equal(await page.evaluate((s) => localStorage.getItem('infovial_emergency_cache_' + s), slug), null);
            assert.match(await page.locator('#detail-rows').innerText(), /Ciudad[\s\S]*Envigado/i);

            assertClean(page, 'dashboard edit');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: add human profiles and pets with consent, then enforce plan limits in the UI', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            // --- Add a child profile ---
            await page.click('#btn-add-profile');
            await waitModalVisible(page, 'modal-edit');
            assert.equal(await page.locator('#modal-edit-title').innerText(), 'Agregar perfil');
            assert.equal(await page.locator('#field-type').isVisible(), true);
            assert.equal(await page.inputValue('#edit-profile-type'), 'child');
            assert.equal(await page.locator('#field-species').isVisible(), false);
            assert.equal(await page.locator('#field-consent').isVisible(), true);

            await page.click('#edit-save-btn');
            assert.equal(await page.locator('#edit-error').innerText(), 'El nombre es obligatorio.');

            await page.fill('#edit-nombre', 'Lucía Rojas');
            await page.fill('#edit-edad', '7');
            await page.selectOption('#edit-sangre', 'A+');
            await page.fill('#edit-condiciones', 'Alergia a los cacahuates');
            await page.fill('#edit-medicamentos', 'Ninguno');
            await page.fill('#edit-contacto-nombre', 'Ana Rojas');
            await page.fill('#edit-contacto-relacion', 'Madre');
            await page.fill('#edit-telefono', '3001234567');
            await page.fill('#edit-ciudad', 'Medellín');
            await page.fill('#edit-eps', 'Sura');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await waitModalHidden(page, 'modal-edit');

            const afterChild = await page.evaluate(() => window.__mock.getState());
            assert.equal(afterChild.profiles.length, 4);
            const childPayload = afterChild.inserted[0];
            assert.equal(childPayload.nombre, 'Lucía Rojas');
            assert.equal(childPayload.edad, 7);
            assert.equal(childPayload.profile_type, 'child');
            assert.equal(childPayload.account_id, 'acc-1');
            assert.equal(childPayload.user_id, 'user-1');
            assert.match(childPayload.public_slug, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
            assert.match(childPayload.vital_id, /^IV-[0-9A-HJKMNP-TV-Z]{16}$/);
            assert.ok(childPayload.data_consent_at);
            assert.equal(await page.locator('#profile-chips .chip').count(), 4);
            assert.match(await page.locator('#profile-chips .chip').nth(3).innerText(), /Lucía Rojas[\s\S]*Hijo\/a/i);
            assert.match(await page.locator('#dash-meta').innerText(), /3 \/ 5 perfiles · 1 \/ 2 mascotas/);

            // --- Add a pet profile ---
            await page.click('#btn-add-pet');
            await waitModalVisible(page, 'modal-edit');
            assert.equal(await page.locator('#modal-edit-title').innerText(), 'Agregar mascota');
            assert.equal(await page.locator('#field-species').isVisible(), true);
            assert.equal(await page.locator('#field-sangre').isVisible(), false);
            assert.equal(await page.locator('#field-eps').isVisible(), false);
            assert.equal(await page.locator('#field-type').isVisible(), false);
            assert.match(await page.locator('#edit-consent-text').innerText(), /responsable de esta mascota/i);

            await page.click('#edit-save-btn');
            assert.equal(await page.locator('#edit-error').innerText(), 'El nombre de la mascota es obligatorio.');

            await page.fill('#edit-nombre', 'Mishi');
            await page.selectOption('#edit-species', 'gato');
            await page.fill('#edit-edad', '3');
            await page.fill('#edit-condiciones', 'Cuidado renal');
            await page.fill('#edit-medicamentos', 'Dieta húmeda');
            await page.fill('#edit-contacto-nombre', 'Ana Rojas');
            await page.fill('#edit-contacto-relacion', 'Dueña');
            await page.fill('#edit-telefono', '3001234567');
            await page.fill('#edit-ciudad', 'Medellín');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await waitModalHidden(page, 'modal-edit');

            const afterPet = await page.evaluate(() => window.__mock.getState());
            assert.equal(afterPet.profiles.length, 5);
            const petPayload = afterPet.inserted[1];
            assert.equal(petPayload.profile_type, 'pet');
            assert.equal(petPayload.species, 'gato');
            assert.equal(petPayload.sangre, '');
            assert.equal(petPayload.eps, '');
            assert.equal(await page.locator('#profile-chips .chip').count(), 5);
            assert.match(await page.locator('#profile-chips .chip').nth(4).innerText(), /Mishi[\s\S]*Gato/i);
            assert.equal(await page.locator('#btn-add-pet').isDisabled(), true);
            assert.equal(await page.locator('#btn-add-profile').isDisabled(), false);
            assert.match(await page.locator('#profiles-limit-note').innerText(), /Tu plan permite 2 mascotas\./);
            assert.match(await page.locator('#profiles-limit-note').innerText(), /Ver planes/);

            // Clicking a disabled "add pet" button must not open the modal.
            await page.locator('#btn-add-pet').click({ force: true }).catch(() => {});
            assert.equal(await page.locator('#modal-edit').isVisible(), false);

            // --- Fill the last two human slots: 3/5 -> 4/5 -> 5/5 ---
            await page.click('#btn-add-profile');
            await waitModalVisible(page, 'modal-edit');
            await page.fill('#edit-nombre', 'Sofía Rojas');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await waitModalHidden(page, 'modal-edit');
            assert.equal(await page.evaluate(() => window.__mock.getState().profiles.length), 6);
            assert.equal(await page.locator('#btn-add-profile').isDisabled(), false);
            assert.match(await page.locator('#dash-meta').innerText(), /4 \/ 5 perfiles · 2 \/ 2 mascotas/);

            await page.click('#btn-add-profile');
            await waitModalVisible(page, 'modal-edit');
            await page.fill('#edit-nombre', 'Diego Rojas');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await waitModalHidden(page, 'modal-edit');

            assert.equal(await page.evaluate(() => window.__mock.getState().profiles.length), 7);
            assert.equal(await page.locator('#btn-add-profile').isDisabled(), true);
            assert.match(await page.locator('#profiles-limit-note').innerText(), /Tu plan Familiar permite 5 perfiles humanos\./);
            assert.match(await page.locator('#profiles-limit-note').innerText(), /Tu plan permite 2 mascotas\./);
            assert.match(await page.locator('#dash-meta').innerText(), /5 \/ 5 perfiles · 2 \/ 2 mascotas/);

            assertClean(page, 'dashboard add/limits');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: database limit errors are shown in Spanish without losing the form', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            await page.evaluate(() => window.__mock.setMutateError({ message: 'limite_perfiles_alcanzado', code: 'P0001' }));

            await page.click('#btn-add-profile');
            await waitModalVisible(page, 'modal-edit');
            await page.fill('#edit-nombre', 'Perfil Extra');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await page.waitForFunction(() => {
                const err = document.getElementById('edit-error');
                return err && err.textContent.length > 0;
            });

            assert.match(await page.locator('#edit-error').innerText(), /Alcanzaste el límite de perfiles humanos de tu plan actual/);
            assert.equal(await page.locator('#modal-edit').isVisible(), true);
            assert.equal(await page.evaluate(() => window.__mock.getState().profiles.length), 3);
            assert.equal(await page.locator('#edit-save-btn').isEnabled(), true);

            // Pet-specific species error from the database is translated as well.
            await page.click('[data-modal-close="modal-edit"]');
            await waitModalHidden(page, 'modal-edit');
            await page.evaluate(() => window.__mock.setMutateError({ message: 'limite_mascotas_alcanzado', code: 'P0001' }));
            await page.click('#btn-add-pet');
            await waitModalVisible(page, 'modal-edit');
            await page.fill('#edit-nombre', 'Rocky');
            await page.selectOption('#edit-species', 'perro');
            await page.check('#edit-consent');
            await page.click('#edit-save-btn');
            await page.waitForFunction(() => /mascotas/.test(document.getElementById('edit-error').textContent));
            assert.match(await page.locator('#edit-error').innerText(), /Alcanzaste el límite de mascotas de tu plan actual/);

            assertClean(page, 'dashboard db errors');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: free plan disables both add buttons and points to /planes', async () => {
        const page = await newMockPage(freeConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            assert.equal(await page.locator('#pill-plan').textContent(), 'Plan: Gratis');
            assert.equal(await page.locator('#btn-add-profile').isDisabled(), true);
            assert.equal(await page.locator('#btn-add-pet').isDisabled(), true);

            const note = await page.locator('#profiles-limit-note').innerText();
            assert.match(note, /Tu plan Gratis permite 1 perfil humano\./);
            assert.match(note, /Las mascotas están disponibles desde el plan Familiar\./);
            assert.equal(await page.locator('#profiles-limit-note a').getAttribute('href'), '/planes');

            assert.equal(await page.locator('#usage-profiles-text').innerText(), '1 / 1');
            assert.equal(await page.locator('#usage-pets-text').innerText(), '0 / 0');
            assert.match(await page.locator('#btn-plans').innerText(), /Mejorar plan/);

            assertClean(page, 'dashboard free plan');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: rotate token and delete profile ask for confirmation and refresh state', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            const dialogs = [];
            page.on('dialog', async (dialog) => {
                dialogs.push({ type: dialog.type(), message: dialog.message() });
                await dialog.accept();
            });

            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            await page.click('#btn-rotate-token');
            await page.waitForFunction(() => window.__mock.getState().calls.some((c) => c.name === 'rotate_profile_token'));
            await waitLoaderHidden(page);
            await page.waitForFunction(() => {
                const p = window.__mock.getState().profiles.find((x) => x.id === 'p-1');
                return p && p.public_slug === '99999999-9999-4999-8999-999999999999';
            });

            const rotateCall = await page.evaluate(() => window.__mock.getState().calls.find((c) => c.name === 'rotate_profile_token'));
            assert.equal(rotateCall.params.p_profile_id, 'p-1');
            assert.equal(dialogs[0].type, 'confirm');
            assert.match(dialogs[0].message, /Rotar el código QR de Ana Rojas/);
            assert.ok(dialogs.some((d) => d.type === 'alert' && /el código anterior ya no es válido/.test(d.message)));

            // The QR modal must reflect the rotated identifiers.
            await page.click('[data-action="qr"]');
            await waitModalVisible(page, 'modal-qr');
            assert.equal((await page.locator('#masked-vial-id').textContent()).trim(), 'IV-ZZZZZZZZZZZZZZZZ');
            await page.click('[data-modal-close="modal-qr"]');
            await waitModalHidden(page, 'modal-qr');

            // Select the second profile and delete it.
            await page.click('#profile-chips [data-profile-id="p-mateo"]');
            assert.equal(await page.locator('#detail-nombre').innerText(), 'Mateo Rojas');
            await page.click('#btn-delete-profile');
            await page.waitForFunction(() => window.__mock.getState().deleted.includes('p-mateo'));
            await waitLoaderHidden(page);
            await page.waitForFunction(() => document.querySelectorAll('#profile-chips .chip').length === 2);

            const afterDelete = await page.evaluate(() => window.__mock.getState());
            assert.equal(afterDelete.profiles.length, 2);
            assert.match(dialogs[2].message, /Eliminar el perfil de Mateo Rojas/);
            assert.equal(await page.locator('#detail-nombre').innerText(), 'Ana Rojas');
            assert.match(await page.locator('#dash-meta').innerText(), /1 \/ 5 perfiles · 1 \/ 2 mascotas/);

            assertClean(page, 'dashboard rotate/delete');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: account settings save through update_account_settings and logout clears session', async () => {
        const page = await newMockPage(familiarConfig());
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await waitDashboardReady(page);

            await page.click('#btn-edit-account');
            await waitModalVisible(page, 'modal-account');
            assert.equal(await page.inputValue('#account-nombre'), 'Familia Rojas');
            assert.equal(await page.inputValue('#account-email'), 'ana@example.com');
            assert.equal(await page.locator('#field-account-nit').isVisible(), false);

            await page.fill('#account-nombre', 'Familia Rojas Gómez');
            await page.fill('#account-email', 'familia@example.com');
            await page.click('#account-save-btn');
            await waitModalHidden(page, 'modal-account');

            assert.equal(await page.locator('#dash-name').innerText(), 'Familia Rojas Gómez');
            const state = await page.evaluate(() => window.__mock.getState());
            const call = state.calls.find((c) => c.name === 'update_account_settings');
            assert.deepEqual(call.params, {
                p_nombre: 'Familia Rojas Gómez',
                p_contacto_email: 'familia@example.com',
                p_empresa_nit: ''
            });

            await page.click('#btn-logout');
            await page.waitForURL('**/login.html');
            await page.waitForLoadState('domcontentloaded');
            assert.equal(await page.evaluate(() => sessionStorage.getItem('__infovial_mock_signed_out')), '1');

            assertClean(page, 'dashboard account/logout');
        } finally {
            await closePage(page);
        }
    });

    await test('registration activation: finalizeRegistration inserts the self profile into the account and clears metadata', async () => {
        const config = freeConfig({
            profiles: [],
            session: {
                access_token: 'test-token',
                user: {
                    id: 'user-1',
                    email: 'nuevo@example.com',
                    user_metadata: {
                        nombre: 'Nuevo Usuario',
                        edad: '40',
                        sangre: 'O+',
                        condiciones: 'Hipertensión',
                        medicamentos: 'Losartán',
                        contacto_nombre: 'Marta Díaz',
                        contacto_relacion: 'Hermana',
                        telefono_emergencia: '3009998877',
                        ciudad: 'Bogotá',
                        eps: 'Sanitas',
                        data_consent_at: '2026-12-30T10:00:00.000Z'
                    }
                }
            }
        });

        const page = await newMockPage(config);
        try {
            await page.goto(`${baseUrl}/dashboard.html?action=complete_registration`);
            await waitDashboardReady(page);

            assert.equal(new URL(page.url()).pathname, '/dashboard.html');
            assert.equal(new URL(page.url()).search, '');
            assert.equal(await page.locator('#dash-name').innerText(), 'Cuenta Gratis');
            assert.equal(await page.locator('#profile-chips .chip').count(), 1);
            assert.match(await page.locator('#profile-chips .chip').innerText(), /Nuevo Usuario[\s\S]*Titular/i);
            assert.equal(await page.locator('#detail-nombre').innerText(), 'Nuevo Usuario');
            assert.equal(await page.locator('#usage-profiles-text').innerText(), '1 / 1');

            const state = await page.evaluate(() => window.__mock.getState());
            assert.ok(state.calls.some((c) => c.name === 'ensure_account'));
            assert.ok(state.calls.some((c) => c.name === 'get_dashboard_state'));

            const inserted = state.inserted[0];
            assert.equal(inserted.user_id, 'user-1');
            assert.equal(inserted.account_id, 'acc-free');
            assert.equal(inserted.profile_type, 'self');
            assert.equal(inserted.nombre, 'Nuevo Usuario');
            assert.equal(inserted.edad, 40);
            assert.equal(inserted.sangre, 'O+');
            assert.equal(inserted.condiciones, 'Hipertensión');
            assert.equal(inserted.medicamentos, 'Losartán');
            assert.equal(inserted.contacto_nombre, 'Marta Díaz');
            assert.equal(inserted.contacto_relacion, 'Hermana');
            assert.equal(inserted.telefono_emergencia, '3009998877');
            assert.equal(inserted.ciudad, 'Bogotá');
            assert.equal(inserted.eps, 'Sanitas');
            assert.equal(inserted.data_consent_at, '2026-12-30T10:00:00.000Z');
            assert.match(inserted.public_slug, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
            assert.match(inserted.vital_id, /^IV-[0-9A-HJKMNP-TV-Z]{16}$/);

            assert.equal(state.metadataUpdates.length, 1);
            const cleared = state.metadataUpdates[0].data;
            assert.equal(cleared.pending_profile, null);
            assert.equal(cleared.nombre, null);
            assert.equal(cleared.condiciones, null);
            assert.equal(cleared.data_consent_at, null);

            assertClean(page, 'registration activation');
        } finally {
            await closePage(page);
        }
    });

    await test('dashboard: loading state failing cleanly shows a retry screen instead of a blank page', async () => {
        const config = freeConfig();
        config.failRpc = {
            ensure_account: { message: 'not_authenticated', code: '42501' },
            get_dashboard_state: { message: 'not_authenticated', code: '42501' }
        };
        const page = await newMockPage(config);
        try {
            await page.goto(`${baseUrl}/dashboard.html`);
            await page.waitForFunction(() => {
                const loader = document.getElementById('dashboard-loader');
                return !loader || loader.style.display === 'none';
            });
            await page.waitForSelector('#action-grid button');
            assert.equal(await page.locator('#dash-name').innerText(), 'No se pudo cargar tu cuenta');
            assert.equal(await page.locator('#dashboard-content').isVisible(), false);
            assert.equal(await page.locator('#action-grid button').innerText(), 'Reintentar');
            assertClean(page, 'dashboard failure');
        } finally {
            await closePage(page);
        }
    });

    /* --------------------------------- admin ------------------------------- */

    await test('admin: unauthenticated and non-admin visitors only see the access restricted screen', async () => {
        const anonPage = await newMockPage(adminFixtureConfig({ session: null, isAdmin: false }));
        try {
            await anonPage.goto(`${baseUrl}/admin`);
            await anonPage.waitForSelector('#admin-denied', { state: 'visible' });
            assert.equal(await anonPage.locator('#admin-content').isVisible(), false);
            assert.equal(await anonPage.locator('#admin-denied h1').innerText(), 'Panel de administración');
            const state = await anonPage.evaluate(() => window.__mock.getState());
            assert.equal(state.calls.length, 0);
            assertClean(anonPage, 'admin anon');
        } finally {
            await closePage(anonPage);
        }

        const nonAdminPage = await newMockPage(adminFixtureConfig({ isAdmin: false }));
        try {
            await nonAdminPage.goto(`${baseUrl}/admin`);
            await nonAdminPage.waitForSelector('#admin-denied', { state: 'visible' });
            assert.equal(await nonAdminPage.locator('#admin-content').isVisible(), false);
            const state = await nonAdminPage.evaluate(() => window.__mock.getState());
            assert.deepEqual(state.calls.map((c) => c.name), ['get_admin_state']);
            assertClean(nonAdminPage, 'admin non-admin');
        } finally {
            await closePage(nonAdminPage);
        }
    });

    await test('admin: metrics, plan changes, kit registry, CSV export and logout work against the RPC contract', async () => {
        const page = await newMockPage(adminFixtureConfig());
        try {
            await page.goto(`${baseUrl}/admin`);
            await page.waitForSelector('#admin-content', { state: 'visible' });

            // Metrics
            assert.equal(await page.locator('.metric').count(), 10);
            assert.equal(await page.locator('.metric b').nth(0).innerText(), '2');
            assert.match(await page.locator('.metric').nth(0).innerText(), /cuentas totales/i);
            assert.match(await page.locator('.metric').nth(0).innerText(), /Familiar: 1/);
            assert.match(await page.locator('.metric').nth(0).innerText(), /Gratis: 1/);
            assert.match(await page.locator('.metric').nth(6).innerText(), /kits del piloto registrados/i);
            assert.equal(await page.locator('.metric b').nth(6).innerText(), '2');
            assert.match(await page.locator('.metric').nth(9).innerText(), /escaneos de perfiles con kit/i);
            assert.equal(await page.locator('.metric b').nth(9).innerText(), '4');

            // Accounts table + plan change
            assert.equal(await page.locator('#accounts-body tr').count(), 2);
            assert.equal(await page.locator('select[data-account-id="acc-a"]').inputValue(), 'familiar');
            assert.equal(await page.locator('select[data-account-id="acc-b"]').inputValue(), 'free');
            assert.match(await page.locator('tr[data-account-id="acc-a"]').innerText(), /Familiar/);
            assert.match(await page.locator('tr[data-account-id="acc-b"]').innerText(), /Gratis/);

            await page.selectOption('select[data-account-id="acc-b"]', 'familiar');
            await page.waitForFunction(() => /actualizado a Familiar/.test(document.getElementById('admin-status').textContent));
            assert.ok(await page.locator('#admin-status').evaluate((el) => el.classList.contains('success')));
            let adminAcc = await page.evaluate(() => window.__mock.getState().admin.accounts.find((a) => a.id === 'acc-b'));
            assert.equal(adminAcc.plan_id, 'familiar');
            assert.equal(adminAcc.account_type, 'family');
            assert.equal(await page.locator('select[data-account-id="acc-b"]').inputValue(), 'familiar');

            // Downgrade below current consumption is rejected and the selector reverts.
            await page.selectOption('select[data-account-id="acc-a"]', 'individual');
            await page.waitForFunction(() => /más perfiles humanos/.test(document.getElementById('admin-status').textContent));
            assert.ok(await page.locator('#admin-status').evaluate((el) => el.classList.contains('error')));
            assert.equal(await page.locator('select[data-account-id="acc-a"]').inputValue(), 'familiar');
            adminAcc = await page.evaluate(() => window.__mock.getState().admin.accounts.find((a) => a.id === 'acc-a'));
            assert.equal(adminAcc.plan_id, 'familiar');

            // Kits table
            assert.equal(await page.locator('#kits-body tr').count(), 2);
            assert.equal(await page.locator('#kits-body tr').nth(0).getAttribute('data-kit-code'), 'IV-KIT-001');
            assert.match(await page.locator('#kits-body tr').nth(0).innerText(), /Ana Rojas[\s\S]*Interrapidísimo · Guía G-001/);
            assert.match(await page.locator('#kits-body tr').nth(1).innerText(), /sin vincular/i);

            // Register kit: invalid slug shows an error
            await page.fill('#kit-code', 'IV-KIT-003');
            await page.selectOption('#kit-type', 'tarjeta');
            await page.fill('#kit-slug', 'no-existe');
            await page.click('#kit-save-btn');
            await page.waitForSelector('#kit-error', { state: 'visible' });
            assert.match(await page.locator('#kit-error').innerText(), /No se encontró un perfil con ese slug o Vital ID/);
            assert.equal(await page.locator('#kits-body tr').count(), 2);

            // Register kit: valid profile slug (lowercase input is accepted by the DB)
            await page.fill('#kit-slug', '11111111-1111-4111-8111-111111111111');
            await page.fill('#kit-carrier', 'Coordinadora');
            await page.fill('#kit-tracking', 'G-777');
            await page.click('#kit-save-btn');
            await page.waitForFunction(() => /Kit IV-KIT-003 registrado o actualizado/.test(document.getElementById('admin-status').textContent));

            assert.equal(await page.locator('#kit-error').isVisible(), false);
            assert.equal(await page.locator('#kits-body tr').count(), 3);
            const newKitRow = page.locator('#kits-body tr[data-kit-code="IV-KIT-003"]');
            assert.match(await newKitRow.innerText(), /Tarjeta PVC[\s\S]*Ana Rojas[\s\S]*Coordinadora · Guía G-777[\s\S]*0/);
            const newKit = await page.evaluate(() => window.__mock.getState().admin.pilot_kits.find((k) => k.kit_code === 'IV-KIT-003'));
            assert.equal(newKit.public_slug, '11111111-1111-4111-8111-111111111111');
            assert.equal(newKit.nombre, 'Ana Rojas');
            assert.ok(newKit.delivered_at);
            assert.equal(await page.evaluate(() => window.__mock.getState().admin.metrics.pilot_kits_total), 3);
            assert.equal(await page.locator('.metric b').nth(6).innerText(), '3');

            // CSV export: accounts
            const [accountsDownload] = await Promise.all([
                page.waitForEvent('download'),
                page.click('#btn-export-accounts')
            ]);
            assert.match(accountsDownload.suggestedFilename(), /^infovial-cuentas-\d{4}-\d{2}-\d{2}\.csv$/);
            const accountsCsv = fs.readFileSync(await accountsDownload.path(), 'utf8');
            assert.ok(accountsCsv.startsWith('\uFEFF'));
            const accountLines = accountsCsv.replace(/^\uFEFF/, '').trim().split('\r\n');
            assert.equal(accountLines.length, 3);
            assert.equal(accountLines[0], 'cuenta_id,cuenta,tipo_cuenta,plan_id,plan,responsable_email,perfiles_humanos,mascotas,escaneos,creada_en');
            assert.match(accountsCsv, /acc-a,Ana Rojas,family,familiar,Familiar,ana@example\.com,6,1,7,/);
            assert.match(accountsCsv, /acc-b,Empresa Piloto SAS,family,familiar,Familiar,ops@empresa\.co,1,0,2,/);

            // CSV export: kits
            const [kitsDownload] = await Promise.all([
                page.waitForEvent('download'),
                page.click('#btn-export-kits')
            ]);
            assert.match(kitsDownload.suggestedFilename(), /^infovial-kits-piloto-\d{4}-\d{2}-\d{2}\.csv$/);
            const kitsCsv = fs.readFileSync(await kitsDownload.path(), 'utf8');
            const kitLines = kitsCsv.replace(/^\uFEFF/, '').trim().split('\r\n');
            assert.equal(kitLines.length, 4);
            assert.match(kitLines[0], /^kit_code,kit_type,public_slug,nombre,profile_type,carrier,tracking_number,delivered_at,first_scan_at,scan_count$/);
            assert.match(kitsCsv, /IV-KIT-003,tarjeta,11111111-1111-4111-8111-111111111111,Ana Rojas,self,Coordinadora,G-777,/);

            // CSV formula injection neutralization + quoting
            const csvChecks = await page.evaluate(() => ({
                formula: window.InfoVialAdmin.csvCell('=HYPERLINK("http://evil")'),
                plus: window.InfoVialAdmin.csvCell('+1'),
                minus: window.InfoVialAdmin.csvCell('-1'),
                at: window.InfoVialAdmin.csvCell('@SUM(A1)'),
                comma: window.InfoVialAdmin.csvCell('Pérez, Ana'),
                quote: window.InfoVialAdmin.csvCell('dice "hola"'),
                plain: window.InfoVialAdmin.csvCell(42)
            }));
            assert.equal(csvChecks.formula, '"\'=HYPERLINK(""http://evil"")"');
            assert.equal(csvChecks.plus, "'+1");
            assert.equal(csvChecks.minus, "'-1");
            assert.equal(csvChecks.at, "'@SUM(A1)");
            assert.equal(csvChecks.comma, '"Pérez, Ana"');
            assert.equal(csvChecks.quote, '"dice ""hola"""');
            assert.equal(csvChecks.plain, '42');

            // Logout
            await page.click('#btn-admin-logout');
            await page.waitForURL('**/login.html');
            await page.waitForLoadState('domcontentloaded');
            assert.equal(await page.evaluate(() => sessionStorage.getItem('__infovial_mock_signed_out')), '1');

            assertClean(page, 'admin flow');
        } finally {
            await closePage(page);
        }
    });

    /* ------------------------------- public SOS ---------------------------- */

    await test('public SOS: demo profile, pet profile labels and invalid token errors', async () => {
        // Demo profile stays local: no RPC call is made.
        const demoPage = await newMockPage(familiarConfig());
        try {
            await demoPage.goto(`${baseUrl}/u.html?s=ana-rojas-demo`);
            await demoPage.waitForFunction(() => document.getElementById('user-name').textContent === 'Ana María Rojas');
            assert.match(await demoPage.locator('#user-meta').innerText(), /34 años.*Medellín/);
            assert.equal(await demoPage.locator('#user-blood').innerText(), 'O+');
            assert.equal(await demoPage.locator('#blood-label').textContent(), 'SANGRE');
            assert.equal(await demoPage.locator('#conditions-label').textContent(), 'Alergias / Condiciones');
            assert.equal(await demoPage.locator('#meds-label').textContent(), 'Medicamentos');
            assert.equal(await demoPage.locator('#contact-title').innerText(), 'Contacto de Emergencia');
            assert.equal(await demoPage.locator('#contact-rel-label').innerText(), 'Parentesco:');
            assert.equal(await demoPage.locator('#sos-link').getAttribute('href'), 'tel:3001234567');
            const demoCalls = await demoPage.evaluate(() => window.__mock.getState().calls);
            assert.equal(demoCalls.length, 0);
            assertClean(demoPage, 'SOS demo');
        } finally {
            await closePage(demoPage);
        }

        // Pet profile served through the RPC and rendered with pet-specific labels.
        const petToken = '12345678-1234-4123-8123-123456789abc';
        const petProfile = {
            nombre: 'Firulais',
            edad: '5',
            sangre: '',
            condiciones: 'Alérgico al pollo',
            medicamentos: 'Ninguno',
            contacto_nombre: 'Ana Rojas',
            contacto_relacion: 'Dueña',
            telefono_emergencia: '3001234567',
            ciudad: 'Medellín',
            profile_type: 'pet',
            species: 'perro'
        };
        const petPage = await newMockPage(familiarConfig({ emergencyProfile: petProfile }));
        try {
            await petPage.goto(`${baseUrl}/u/${petToken}`);
            await petPage.waitForFunction(() => document.getElementById('user-name').textContent === 'Firulais');

            assert.equal(await petPage.locator('#user-meta').innerText(), 'Perro • 5 años • Medellín');
            assert.equal(await petPage.locator('#user-blood').innerText(), 'Perro');
            assert.equal(await petPage.locator('#blood-label').textContent(), 'ESPECIE');
            assert.equal(await petPage.locator('#conditions-label').textContent(), 'Alergias / Cuidados');
            assert.equal(await petPage.locator('#meds-label').textContent(), 'Cuidados / Medicamentos');
            assert.equal(await petPage.locator('#contact-title').innerText(), 'Contacto del responsable');
            assert.equal(await petPage.locator('#contact-rel-label').innerText(), 'Relación:');
            assert.equal(await petPage.locator('#user-conditions').innerText(), 'Alérgico al pollo');
            assert.equal(await petPage.locator('#user-meds').innerText(), 'Ninguno');
            assert.equal(await petPage.locator('#user-contact-name').innerText(), 'Ana Rojas');
            assert.equal(await petPage.locator('#user-contact-rel').innerText(), 'Dueña');
            assert.equal(await petPage.locator('#sos-link').getAttribute('href'), 'tel:3001234567');

            const state = await petPage.evaluate(() => window.__mock.getState());
            assert.equal(state.calls.length, 1);
            assert.deepEqual(state.calls[0], { name: 'get_emergency_profile', params: { p_token: petToken } });
            const cacheRaw = await petPage.evaluate((t) => localStorage.getItem('infovial_emergency_cache_' + t), petToken);
            assert.ok(cacheRaw);
            const cache = JSON.parse(cacheRaw);
            assert.equal(cache.v, 3);
            assert.equal(cache.data.nombre, 'Firulais');
            assert.equal(cache.data.profile_type, 'pet');

            assertClean(petPage, 'SOS pet');
        } finally {
            await closePage(petPage);
        }

        // Invalid token is rejected before any RPC call.
        const badPage = await newMockPage(familiarConfig({ emergencyProfile: petProfile }));
        try {
            await badPage.goto(`${baseUrl}/u.html?s=not-a-valid-token`);
            await badPage.waitForSelector('#error-view', { state: 'visible' });
            assert.equal(await badPage.locator('#error-title').innerText(), 'Perfil no accesible');
            assert.match(await badPage.locator('#error-desc').innerText(), /no existe o es privada/);
            const badCalls = await badPage.evaluate(() => window.__mock.getState().calls);
            assert.equal(badCalls.length, 0);
            assertClean(badPage, 'SOS invalid');
        } finally {
            await closePage(badPage);
        }
    });

    /* ------------------------------- summary ------------------------------- */

    await browser.close();
    await new Promise((resolve) => server.close(resolve));

    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${passed}/${results.length} UI tests passed.`);
    if (passed !== results.length) process.exitCode = 1;
}

run().catch(async (err) => {
    console.error(err);
    try { if (browser) await browser.close(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
    process.exitCode = 1;
});
