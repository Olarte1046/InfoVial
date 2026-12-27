# InfoVial

Perfil médico de emergencia accesible mediante un código QR o un enlace único.
El sitio es estático y vive en `public/`; la autenticación y la base de datos
están en Supabase.

## Estructura

- `public/index.html` — portada y perfil de demostración.
- `public/step1.html` … `step4b.html` — registro en pasos y activación por enlace
  mágico.
- `public/dashboard.html` — panel del usuario: QR, edición y enlace para
  compartir.
- `public/u.html` — vista pública de emergencia (`/u/:slug` o
  `/u.html?s=<slug>`); consulta la RPC `get_emergency_profile`.
- `public/login.html`, `public/password-reset.html` — acceso sin contraseña y
  recuperación.
- `public/legal/` — políticas de privacidad, tratamiento de datos, términos,
  aviso médico y manual.
- `public/js/` — scripts de la aplicación (compatible con CSP `script-src 'self'`).
- `public/vendor/` — bibliotecas de terceros fijadas por versión y con SRI
  (`supabase-js`, `qr-code-styling`).
- `public/js/supabase-config.js` — URL y clave anónima de Supabase. **Debe
  actualizarse** cuando el proyecto de Supabase se restaure o recree.
- `supabase/migrations/` — migración de seguridad de `profiles` (RLS, permisos y
  RPC pública).
- `vercel.json` / `netlify.toml` — rewrites (`/u/:slug`, `/privacy`, …) y
  cabeceras de seguridad (CSP, HSTS, COOP/CORP).
- `security/check-supabase-rls.ps1` — verificación de solo lectura del backend.

## Desarrollo local

El sitio usa rutas absolutas (`/css/...`, `/js/...`) y rewrites para `/privacy`,
`/terms`, etc. Sirve `public/` desde la raíz con cualquier servidor estático:

```powershell
npx serve public
# o
cd public; python -m http.server 3000
```

Un servidor estático simple no aplica los rewrites de `vercel.json`; para probar
`/privacy`, `/data-policy`, etc. usa las rutas reales (`/legal/privacy.html`) o
despliega una vista previa en Vercel/Netlify.

La configuración actual de Supabase apunta a un proyecto dado de baja
(`NXDOMAIN`). Sin backend, el registro, el login y el panel muestran el estado
"servicio no disponible"; la portada, el perfil demo, los pasos del formulario
(navegación local) y las páginas legales funcionan.

## Seguridad

Lee [SECURITY.md](SECURITY.md) antes de desplegar: incluye los cambios aplicados,
los pasos para restaurar Supabase y la verificación posterior.

## Licencia

Uso privado. Todos los derechos reservados.
