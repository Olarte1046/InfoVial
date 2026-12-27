# InfoVial — Seguridad

Este documento describe el modelo de seguridad de InfoVial, los cambios aplicados
tras la revisión de seguridad de diciembre de 2026 y los pasos necesarios para
restaurar el backend antes de recibir datos reales.

## Estado actual (importante)

El backend configurado en `public/js/supabase-config.js`
(`qrhrjtuifgukemkqwhar.supabase.co`) **no resuelve por DNS (NXDOMAIN)**. El
proyecto de Supabase fue pausado o eliminado, por lo que el inicio de sesión, el
registro, el panel y los perfiles reales del QR no funcionan en este momento.
Las páginas muestran un mensaje de "servicio no disponible" en lugar de fallar en
silencio; el perfil de demostración (`u.html?s=ana-rojas-demo`) sigue funcionando
sin backend.

Los cambios de código de este repositorio **no pueden resolver por sí solos** la
caída del backend. Para volver a operar con datos reales, sigue la sección
[Restaurar el backend](#restaurar-el-backend).

## Cambios de seguridad aplicados

### 1. Acceso anónimo a `public.profiles` (crítico)

Antes: la página pública `u.html` consultaba `profiles` directamente con
`select('*')` usando la clave anónima, y el proyecto no tenía RLS que limitara la
lectura. Cualquiera con la clave pública (que viaja en el navegador) podía
descargar todos los perfiles de salud, y los `vital_id` de 5 caracteres generados
con `Math.random()` eran fáciles de adivinar.

Ahora:

- Migración `supabase/migrations/20261223000001_harden_profiles_security.sql`:
  - Elimina todas las políticas existentes de `public.profiles` y activa RLS.
  - Revoca todos los privilegios de tabla a `public`, `anon` y `authenticated`.
  - Concede a `authenticated` solo `SELECT`, un `INSERT` limitado a columnas
    (incluidos `public_slug` y `vital_id`) y un `UPDATE` limitado a los campos
    médicos editables. `user_id`, `id`, `public_slug` y `vital_id` no son
    modificables por el cliente.
  - Crea políticas de propietario (`auth.uid() = user_id`) para `select`,
    `insert` y `update`.
  - Añade índices únicos en `public_slug` y `vital_id`.
  - Regenera los `vital_id` antiguos con formato débil (`IV-XXXXX`).
  - Expone `public.get_emergency_profile(p_token text)` (`SECURITY DEFINER`,
    `search_path = public, pg_temp`) como **única** vía de lectura anónima.
    Devuelve solo los campos de emergencia (`nombre`, `edad`, `sangre`,
    `condiciones`, `medicamentos`, `contacto_nombre`, `contacto_relacion`,
    `telefono_emergencia`, `ciudad`) y solo coincide con un `public_slug` UUID
    completo o con un `vital_id` de 16 caracteres.
- `public/u.html` + `public/js/u.js`:
  - Llama a la RPC `get_emergency_profile`; ya no consulta la tabla.
  - Valida el formato del token antes de llamar al backend.
  - El perfil demo se resuelve localmente y nunca se envía al backend.
- `public/js/app.js`:
  - `generatePublicSlug()` usa `crypto.randomUUID()` (o
    `crypto.getRandomValues` como respaldo): UUID v4, 122 bits de azar.
  - `generateVitalId()` usa `crypto.getRandomValues` y el alfabeto Crockford
    base32: `IV-` + 16 caracteres = 80 bits de azar. El formato antiguo ya no se
    acepta.
  - `sanitizeProfileFields()` filtra cualquier actualización a una lista blanca
    de campos médicos antes de enviarla a Supabase.
  - Las escrituras/lecturas del panel están acotadas con
    `.eq('user_id', session.user.id)` y protegidas por RLS.

### 2. Almacenamiento local de datos de salud

Antes: el formulario de registro y el perfil de emergencia se guardaban en
`localStorage` en texto claro y sin caducidad; nunca se borraban.

Ahora:

- Los datos del formulario de registro se guardan en `sessionStorage` (se borran
  al cerrar la pestaña o al terminar el registro). Si existe una copia antigua en
  `localStorage`, se migra una sola vez y se elimina.
- Al crear el perfil, los campos médicos temporales enviados en `user_metadata`
  para el enlace mágico se limpian con `auth.updateUser`.
- La copia local del perfil de emergencia (`infovial_emergency_cache_*`) usa el
  formato `{ v: 2, ts, data }`, caduca a las 24 horas, se poda al abrir la página
  y se invalida al editar el perfil, al cerrar sesión y ante el evento
  `SIGNED_OUT`. El perfil demo no se guarda en caché.
- La página de emergencia distingue entre "sin conexión mostrando copia local",
  "servicio no disponible" y "perfil inexistente".

### 3. Consentimiento y transparencia

- `step4b.html` exige marcar una casilla de autorización previa, expresa e
  informada con enlaces a la Política de Tratamiento de Datos y a la Política de
  Privacidad antes de enviar el enlace de activación.
- La fecha de autorización (`data_consent_at`) se guarda con la solicitud de
  registro.
- Se eliminaron afirmaciones no sustentadas como "cifrado de grado médico" o
  "privacidad total". Las políticas de privacidad y tratamiento de datos se
  actualizaron (almacenamiento local, proveedores, medidas técnicas, derechos y
  fecha).

### 4. Endurecimiento del navegador

- Todos los scripts y manejadores en línea se movieron a `public/js/*.js`; se
  eliminó el código QR sin uso de la portada.
- Se eliminó la dependencia de CDN de terceros para JavaScript: las dos
  bibliotecas se sirven desde `public/vendor/` con versión fijada y hash SRI
  (`integrity="sha384-..."` + `crossorigin="anonymous"`):
  - `supabase-js-2.121.0.js` (`@supabase/supabase-js@2.121.0`).
  - `qr-code-styling-1.5.0.js` (`qr-code-styling@1.5.0`).
- `vercel.json` y `netlify.toml`:
  - CSP estricta para scripts: `script-src 'self'` (sin `'unsafe-inline'` ni
    orígenes externos para JS).
  - Se añaden `object-src 'none'`, `Cross-Origin-Opener-Policy: same-origin`,
    `Cross-Origin-Resource-Policy: same-origin`, `X-XSS-Protection: 0` y
    `X-Permitted-Cross-Domain-Policies: none`.
  - Se conservan `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`,
    `Referrer-Policy`, `Permissions-Policy` y HSTS.
  - `style-src` mantiene `'unsafe-inline'` porque las páginas usan atributos
    `style="..."` y bloques `<style>`; las fuentes se cargan desde Google Fonts.
- `u.html` envía `Referrer-Policy: no-referrer` para no filtrar el token en la
  cabecera `Referer` a terceros.
- Se eliminaron registros de consola con correos electrónicos y datos de perfil.

## Restaurar el backend

> Nada de esto se pudo verificar en vivo: el host de Supabase no resuelve. Ejecuta
> estos pasos con cuidado y luego corre la verificación.

1. **Recupera o crea el proyecto de Supabase.**
   - Si el proyecto aún se puede restaurar desde el panel de Supabase, restáuralo
     y conserva la misma URL y clave anónima. Los datos existentes (perfiles y
     `public_slug`) se conservarán, salvo los `vital_id` que la migración
     regenera.
   - Si fue eliminado definitivamente, crea un proyecto nuevo. Los perfiles
     anteriores solo podrán recuperarse desde una copia de seguridad de la base
     de datos; sin ella, los usuarios deberán registrarse de nuevo y sus QR
     impresos antiguos dejarán de funcionar.
2. **Actualiza la configuración del cliente.**
   En `public/js/supabase-config.js` reemplaza `SUPABASE_URL` y
   `SUPABASE_ANON_KEY` por los del proyecto activo (Project Settings → API).
   Nunca uses la clave `service_role` en el cliente.
3. **Verifica el esquema de `public.profiles`.**
   La migración asume que la tabla existe con las columnas que usa la aplicación:
   `id`, `user_id`, `nombre`, `edad`, `sangre`, `condiciones`, `medicamentos`,
   `contacto_nombre`, `contacto_relacion`, `telefono_emergencia`, `ciudad`, `eps`,
   `public_slug`, `vital_id`. Si el proyecto es nuevo y no hay copia de seguridad,
   crea primero una tabla base equivalente; por ejemplo:

   ```sql
   create table if not exists public.profiles (
       id uuid primary key default gen_random_uuid(),
       user_id uuid not null unique references auth.users (id) on delete cascade,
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
   ```

   Si restauras una base existente, no ejecutes ese `create table`; solo aplica la
   migración. Antes de aplicarla, comprueba que no haya `public_slug` duplicados
   (la creación de índices únicos fallaría y la transacción se revertiría).
4. **Aplica la migración.**
   Ejecuta el contenido de
   `supabase/migrations/20261223000001_harden_profiles_security.sql` en el SQL
   Editor de Supabase (rol `postgres`) o con `supabase db push`. La migración es
   transaccional: si algo falla, no deja cambios a medias.
5. **Configura la autenticación.**
   En Authentication → URL Configuration define el Site URL
   (`https://infovial.app`) y agrega como Redirect URLs
   `https://infovial.app/dashboard.html?action=complete_registration` y
   `https://infovial.app/login.html` (y los equivalentes locales si desarrollas).
   Mantén habilitado el proveedor Email / Magic Link. El registro usa
   `shouldCreateUser: false` en el inicio de sesión, por lo que los usuarios deben
   existir tras la activación.
6. **Despliega** los cambios en Vercel (carpeta `public/`, rewrites y cabeceras
   de `vercel.json`). Netlify queda con la misma configuración en `netlify.toml`.
7. **Verifica.** Ejecuta el script de solo lectura:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\security\check-supabase-rls.ps1 `
       -SupabaseUrl "https://<ref>.supabase.co" -AnonKey "<anon key>"
   ```

   Debe confirmar que `anon` no puede listar ni leer `profiles`, que la RPC existe
   y rechaza tokens desconocidos y que no hay buckets expuestos. Opcionalmente
   pasa `-SampleToken <public_slug propio>` para comprobar que la RPC devuelve
   solo las nueve columnas de emergencia. El script nunca imprime valores.
8. **Prueba manual** en producción: registro completo con la casilla de
   consentimiento, recepción del enlace mágico, creación del perfil, edición,
   descarga del QR, apertura de `/u/<slug>` en ventana privada y comprobación de
   que un perfil ajeno no es accesible desde la consola con la clave anónima.

## Verificación continua

- Tras cualquier cambio en políticas RLS o en la RPC, vuelve a ejecutar
  `security/check-supabase-rls.ps1`.
- No agregues políticas `USING (true)` ni privilegios de tabla para `anon`.
- Mantén la CSP con `script-src 'self'`; si necesitas un script nuevo, crea un
  archivo en `public/js/`. Si necesitas una biblioteca externa, alójala en
  `public/vendor/` con versión fijada y verifica su hash SRI en todas las
  páginas que la carguen.
- No uses `Math.random()` para identificadores, tokens ni slugs.

## Reportar una vulnerabilidad

Escribe a `alejandroolarte1046@gmail.com` con los detalles y pasos de
reproducción. No publiques datos de salud de usuarios reales en reportes.
