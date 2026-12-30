# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [No publicado] — rama `feat/e1-e5-commercial-platform` (2026-12-30)

### Base de datos

- **Esquema base** `20261222000000_base_profiles.sql`: tabla `public.profiles`
  para instalaciones nuevas y extensión `pgcrypto`.
- **Endurecimiento** `20261223000001_harden_profiles_security.sql`: RLS,
  permisos por columna, tokens `public_slug`/`vital_id` fuertes, RPC pública
  `get_emergency_profile` como única lectura anónima.
- **Plataforma comercial** `20261230000001_commercial_platform.sql`:
  - tablas `plans`, `accounts`, `account_members`, `platform_admins`,
    `emergency_scans`, `pilot_kits`;
  - evolución de `profiles`: `account_id`, `profile_type`, `species`,
    `department`, `is_active`, `scan_count`, `last_scanned_at`,
    `data_consent_at`, `updated_at`;
  - trigger de cuenta automática por usuario, trigger de validación de planes y
    límites en servidor, backfill de cuentas;
  - RPC `ensure_account`, `get_dashboard_state`, `update_account_settings`,
    `rotate_profile_token`, `get_admin_state`, `admin_set_account_plan`,
    `admin_register_kit`;
  - catálogo canónico: Gratis, Individual $49.900, Familiar $149.900,
    Empresarial $480.000 (mín. 20 × $24.000);
  - RLS y permisos por columna para todas las tablas.

### Interfaz

- **Planes** (`/planes`): página pública con los 4 planes, precios canónicos y
  CTA; los planes de pago apuntan a `/checkout?plan=…`.
- **Checkout deshabilitado**: `/checkout` y `/checkout/*` muestran una 404 de
  marca ("Los pagos en línea aún no están disponibles") con contacto por correo
  y registro gratuito; 404 genérica para el resto de rutas.
- **Dashboard multipérfil**: estado vía RPC, conmutación de perfiles, etiquetas
  por tipo, alta/edición/borrado, rotación de token, ajustes de cuenta, uso del
  plan, límites en UI, QR de marca existente con logo InfoVial.
- **Mascotas**: alta con especie y consentimiento del responsable, límites por
  plan, etiquetas propias en dashboard y en la página pública SOS.
- **Admin** (`/admin`): 10 métricas, tabla de cuentas con cambio de plan,
  registro de kits del piloto, tablas de kits, exportación CSV con BOM y
  neutralización de fórmulas, logout; acceso restringido a `platform_admins`.
- **Página pública SOS** (`u.html`/`u.js`): soporte de mascotas, caché local v3.
- **Estilos** (`public/css/app.css`) para las páginas y componentes nuevos.
- **Rewrites** en `vercel.json` y `netlify.toml` para `/planes`, `/admin`,
  `/checkout` y `/checkout/*`.

### Pruebas

- `tests/db.test.mjs`: suite PGlite con 23 pruebas (migraciones, RLS, RPC,
  límites, aislamiento, catálogo, admin, kits).
- `tests/ui.test.mjs`: suite Playwright/Chrome con 15 pruebas sobre `public/`
  con rewrites, CSP y cliente Supabase simulado.
- `tests/package.json` con scripts `test:db` y `test:ui`.

### Documentación

- `docs/E1-diagnostico-y-qa.md`, `docs/E2-plataforma-comercial.md`,
  `docs/E3-piloto-qr.md` (+ plantilla `docs/templates/kit-piloto.csv`),
  `docs/E4-informe-final-plantilla.md`, `docs/E5-modelo-costos.md` y
  `docs/E5-costos.csv`.
- `README.md`, `SECURITY.md`, `tests/README.md` y este `CHANGELOG.md`.

### Pendiente / no incluido

- Pasarela de pagos (fuera de alcance; stub en `/checkout`).
- Recrear el proyecto Supabase (host actual NXDOMAIN), aplicar migraciones y
  actualizar `public/js/supabase-config.js`; desplegar en Vercel.
- Revisión legal de Ley 1581 por abogado.
- Fabricación y envío de los 200 kits del piloto (E3) y métricas reales del
  informe E4.

## [74ed284] — 2026-12-23

- Corrección crítica: cierre de la fuga de datos médicos públicos en
  `u.html`/`profiles`, RLS, RPC `get_emergency_profile`, tokens fuertes,
  almacenamiento local con caducidad, CSP estricta y librerías vendorizadas con
  SRI. Detalle en `SECURITY.md`.
