# InfoVial

Perfil médico de emergencia accesible mediante un código QR o un enlace único.
El sitio es estático y vive en `public/`; la autenticación y la base de datos
están en Supabase.

## Estructura

- `public/index.html` — portada y perfil de demostración.
- `public/step1.html` … `public/step4b.html` — registro en pasos y activación por
  enlace mágico.
- `public/dashboard.html` — panel del usuario: perfiles múltiples (titular,
  hijos, adultos mayores, colaboradores, mascotas), QR con logo InfoVial,
  edición, enlace para compartir, rotación de token y ajustes de la cuenta.
- `public/planes.html` — planes **Gratis**, **Individual** ($49.900/año),
  **Familiar** ($149.900/año) y **Empresarial** (desde $24.000/persona/año,
  mínimo 20). Catálogo en `public/js/plans-data.js`.
- `public/checkout` → `public/404.html` — los pagos en línea están **deshabilitados
  a propósito**: `/checkout` y `/checkout/*` muestran una 404 de marca con
  alternativas de contacto y registro gratuito.
- `public/admin.html` — panel de administración (solo `platform_admins`):
  métricas, gestión de planes, registro de kits del piloto y exportación CSV.
- `public/u.html` — vista pública de emergencia (`/u/:slug` o
  `/u.html?s=<slug>`); consulta la RPC `get_emergency_profile` y adapta las
  etiquetas para mascotas.
- `public/login.html`, `public/password-reset.html` — acceso sin contraseña y
  recuperación.
- `public/legal/` — políticas de privacidad, tratamiento de datos, términos,
  aviso médico y manual.
- `public/js/` — scripts de la aplicación (compatible con CSP `script-src 'self'`).
- `public/css/app.css` — estilos de las páginas y componentes nuevos (se carga
  después de `main.css`).
- `public/vendor/` — bibliotecas de terceros fijadas por versión y con SRI
  (`supabase-js`, `qr-code-styling`).
- `public/js/supabase-config.js` — URL y clave anónima de Supabase. **Debe
  actualizarse** cuando el proyecto de Supabase se restaure o recree.
- `supabase/migrations/` — migraciones en orden:
  1. `20261222000000_base_profiles.sql` (tabla base para instalaciones nuevas),
  2. `20261223000001_harden_profiles_security.sql` (RLS, permisos y RPC pública),
  3. `20261230000001_commercial_platform.sql` (planes, cuentas, perfiles
     múltiples, mascotas, escaneos, kits del piloto y RPC del panel).
- `vercel.json` / `netlify.toml` — rewrites (`/u/:slug`, `/planes`, `/admin`,
  `/checkout` → 404, `/privacy`, …) y cabeceras de seguridad (CSP, HSTS,
  COOP/CORP).
- `security/check-supabase-rls.ps1` — verificación de solo lectura del backend.
- `tests/` — suites de verificación local (`npm run test:db`, `npm run test:ui`).
- `docs/` — documentación de los entregables E1–E5 (ver [docs/README.md](docs/README.md)).
- `CHANGELOG.md` — cambios relevantes.

## Desarrollo local

El sitio usa rutas absolutas (`/css/...`, `/js/...`) y rewrites para `/privacy`,
`/terms`, `/planes`, `/admin`, etc. Sirve `public/` desde la raíz con cualquier
servidor estático:

```powershell
npx serve public
# o
cd public; python -m http.server 3000
```

Un servidor estático simple no aplica los rewrites de `vercel.json`; para probar
`/privacy`, `/planes`, `/admin`, `/checkout`, etc. usa las rutas reales
(`/legal/privacy.html`, `/planes.html`, `/admin.html`) o despliega una vista
previa en Vercel/Netlify.

La configuración actual de Supabase apunta a un proyecto dado de baja
(`NXDOMAIN`). Sin backend, el registro, el login y el panel muestran el estado
"servicio no disponible"; la portada, el perfil demo, los pasos del formulario
(navegación local), `/planes`, `/checkout` (stub) y las páginas legales
funcionan.

## Pruebas

```powershell
cd tests
npm install            # solo la primera vez
npm run test:db        # PGlite: migraciones + RLS + límites de plan (23 pruebas)
npm run test:ui        # Chrome/Playwright sobre public/ (15 pruebas)
```

La suite de UI necesita Chrome o Edge instalado; si está en otra ruta, define
`CHROME_PATH`. Ver [tests/README.md](tests/README.md).

## Documentación de entregables

- [docs/README.md](docs/README.md) — índice y estado.
- [docs/E1-diagnostico-y-qa.md](docs/E1-diagnostico-y-qa.md)
- [docs/E2-plataforma-comercial.md](docs/E2-plataforma-comercial.md)
- [docs/E3-piloto-qr.md](docs/E3-piloto-qr.md)
- [docs/E4-informe-final-plantilla.md](docs/E4-informe-final-plantilla.md)
- [docs/E5-modelo-costos.md](docs/E5-modelo-costos.md)

## Seguridad

Lee [SECURITY.md](SECURITY.md) antes de desplegar: incluye los cambios aplicados,
los pasos para restaurar Supabase y la verificación posterior.

## Licencia

Uso privado. Todos los derechos reservados.
