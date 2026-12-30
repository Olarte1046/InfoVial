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
silencio; el perfil de demostración (`u.html?s=ana-rojas-demo`) y la página
`/planes` siguen funcionando sin backend.

Los cambios de código de este repositorio **no pueden resolver por sí solos** la
caída del backend. Para volver a operar con datos reales, sigue la sección
[Restaurar el backend](#restaurar-el-backend).

## Cambios de seguridad aplicados

### 1. Acceso anónimo a `public.profiles` (crítico)

Antes: la página pública `u.html` consultaba `profiles` directamente con
`select('*')` usando la clave anónima, y el proyecto no tenía RLS que limitara
la lectura. Cualquiera con la clave pública (que viaja en el navegador) podía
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
    `telefono_emergencia`, `ciudad`, y desde E2 también `profile_type` y
    `species`) y solo coincide con un `public_slug` UUID completo o con un
    `vital_id` de 16 caracteres.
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
  - Las escrituras/lecturas del panel están acotadas por cuenta y protegidas por
    RLS (ver §5).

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
  formato `{ v: 3, ts, data }`, caduca a las 24 horas, se poda al abrir la página
  y se invalida al editar el perfil, al cerrar sesión y ante el evento
  `SIGNED_OUT`. El perfil demo no se guarda en caché.
- La página de emergencia distingue entre "sin conexión mostrando copia local",
  "servicio no disponible" y "perfil inexistente".

### 3. Consentimiento y transparencia

- `step4b.html` exige marcar una casilla de autorización previa, expresa e
  informada con enlaces a la Política de Tratamiento de Datos y a la Política de
  Privacidad antes de enviar el enlace de activación.
- La fecha de autorización (`data_consent_at`) se guarda con la solicitud de
  registro y se persiste en el perfil. En el alta de mascotas el consentimiento
  es del responsable de la mascota.
- Se eliminaron afirmaciones no sustentadas como "cifrado de grado médico" o
  "privacidad total". Las políticas de privacidad y tratamiento de datos se
  actualizaron (almacenamiento local, proveedores, medidas técnicas, derechos y
  fecha).
- La revisión jurídica de los textos de Ley 1581 (datos de salud, menores y
  colaboradores) **está pendiente** por parte de un abogado; el software no
  certifica cumplimiento legal.

### 4. Endurecimiento del navegador

- Todos los scripts y manejadores en línea se movieron a `public/js/*.js`; se
  eliminó el código QR sin uso de la portada. Las páginas nuevas (`planes`,
  `404`, `admin`, `dashboard`) siguen la misma regla.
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

### 5. Plataforma comercial y multiperfil (E2/E3)

Migración `supabase/migrations/20261230000001_commercial_platform.sql`:

- **Nuevas tablas**: `plans`, `accounts`, `account_members`, `platform_admins`,
  `emergency_scans`, `pilot_kits`.
  - `plans`: lectura pública; sin escritura cliente.
  - `accounts` y `account_members`: `SELECT` solo para miembros
    (`is_account_member`); sin escritura directa (solo RPC).
  - `platform_admins`, `emergency_scans`, `pilot_kits`: sin privilegios para
    `anon` ni `authenticated`; solo acceso vía RPC `SECURITY DEFINER`.
- **`profiles`** pasa a estar gobernada por cuenta (`account_id` →
  `accounts`), no por `user_id`:
  - `SELECT`/`UPDATE`/`DELETE` solo si `can_manage_account(account_id)` o es el
    `user_id` del perfil; `INSERT` exige `can_manage_account(account_id)` **y**
    `user_id = auth.uid()`.
  - `UPDATE` limitado por columnas a campos editables; `account_id`,
    `user_id`, `public_slug`, `vital_id`, `scan_count`, `last_scanned_at`,
    `is_active`, `data_consent_at`, `created_at` y `updated_at` no son
    modificables por el cliente.
  - Trigger `profiles_validate` (BEFORE INSERT/UPDATE): valida cuenta,
    inmutabilidad de `account_id`, especie obligatoria en mascotas y límites de
    plan (`limite_perfiles_alcanzado`, `limite_mascotas_alcanzado`). Los límites
    se aplican siempre en servidor, aunque la UI también deshabilite botones.
- **RPC de administración** (`get_admin_state`, `admin_set_account_plan`,
  `admin_register_kit`): comprueban `is_platform_admin()` y lanzan
  `not_authorized` para cualquier otro usuario autenticado. El primer admin se
  inserta manualmente en `platform_admins` desde SQL (nunca desde el cliente).
- **Escaneos**: `get_emergency_profile` registra cada lectura en
  `emergency_scans` y actualiza `scan_count`/`last_scanned_at` de forma atómica.
  La tabla no es accesible desde el cliente.
- **Frontend**: no se inserta `innerHTML` con datos de usuario; el panel admin
  usa `textContent`/DOM. Las exportaciones CSV neutralizan fórmulas (`=`, `+`,
  `-`, `@`, tabulador, CR) para evitar inyección de fórmulas en Excel/Sheets.
- **Checkout deshabilitado**: `/checkout` y `/checkout/*` se reescriben a
  `public/404.html` (stub de marca). No hay integración de pagos ni claves de
  pasarela en el cliente.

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
3. **Aplica las migraciones en orden** (SQL Editor de Supabase con rol
   `postgres`, o `supabase db push`). Son la fuente de verdad del esquema:
   1. `supabase/migrations/20261222000000_base_profiles.sql` — crea la tabla
      base `public.profiles` solo si no existe (instalación nueva; no toca una
      base existente) y habilita `pgcrypto`.
   2. `supabase/migrations/20261223000001_harden_profiles_security.sql` — RLS,
      permisos, tokens fuertes y RPC pública.
   3. `supabase/migrations/20261230000001_commercial_platform.sql` — planes,
      cuentas, multiperfil, mascotas, escaneos, kits del piloto y RPC del panel.

   Si restauras una base existente con `profiles`, la primera migración es un
   no-op. Antes de aplicar, comprueba que no haya `public_slug` duplicados (la
   creación de índices únicos fallaría y la transacción se revertiría). La
   migración comercial asocia cada perfil existente a la cuenta de su dueño y
   crea cuentas `free` para los usuarios existentes.
4. **Configura la autenticación.**
   En Authentication → URL Configuration define el Site URL
   (`https://infovial.app`) y agrega como Redirect URLs
   `https://infovial.app/dashboard.html?action=complete_registration` y
   `https://infovial.app/login.html` (y los equivalentes locales si desarrollas).
   Mantén habilitado el proveedor Email / Magic Link. El inicio de sesión usa
   `shouldCreateUser: false`, por lo que los usuarios deben existir tras la
   activación. Configura también el remitente SMTP/Resend si vas a superar el
   límite del correo integrado de Supabase.
5. **Designa al administrador de plataforma** (después de que la persona inicie
   sesión al menos una vez o cree su usuario en Auth):

   ```sql
   insert into public.platform_admins (user_id)
   values ('<uuid-del-usuario-en-auth.users>')
   on conflict (user_id) do nothing;
   ```

   Sin esta fila, `/admin` muestra "acceso restringido" y las RPC de
   administración devuelven `not_authorized`.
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
   solo las columnas de emergencia. El script nunca imprime valores.
8. **Prueba manual** en producción: registro completo con la casilla
   consentimiento, recepción del enlace mágico, creación del perfil, alta de un
   segundo perfil y de una mascota (Familiar), edición, descarga del QR,
   apertura de `/u/<slug>` en ventana privada, comprobación de que un perfil
   ajeno no es accesible desde la consola con la clave anónima, `/planes`,
   `/checkout` (stub) y `/admin` con y sin la cuenta administradora.
9. **Verificación local reproducible** (sin backend):

   ```powershell
   cd tests
   npm run test:db
   npm run test:ui
   ```

## Verificación continua

- Tras cualquier cambio en políticas RLS o en las RPC, vuelve a ejecutar
  `security/check-supabase-rls.ps1` y `npm run test:db` (PGlite aplica las
  migraciones reales y simula `anon`/`authenticated`).
- No agregues políticas `USING (true)` ni privilegios de tabla para `anon`.
- No expongas `platform_admins`, `emergency_scans`, `pilot_kits` ni escritura
  directa sobre `accounts`/`account_members` a `anon` o `authenticated`.
- Mantén la CSP con `script-src 'self'`; si necesitas un script nuevo, crea un
  archivo en `public/js/`. Si necesitas una biblioteca externa, alójala en
  `public/vendor/` con versión fijada y verifica su hash SRI en todas las
  páginas que la carguen.
- No uses `Math.random()` para identificadores, tokens ni slugs.
- Cualquier cambio en el catálogo de planes debe replicarse en
  `supabase/migrations/20261230000001_commercial_platform.sql` (o en una nueva
  migración) y en `public/js/plans-data.js`, y actualizar la prueba de catálogo
  en `tests/db.test.mjs`.

## Reportar una vulnerabilidad

Escribe a `alejandroolarte1046@gmail.com` con los detalles y pasos de
reproducción. No publiques datos de salud de usuarios reales en reportes.
