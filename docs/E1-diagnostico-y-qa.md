# E1 — Estabilización técnica y marco legal

**Valor propuesto en el proyecto:** $9.800.000 COP
**Rama:** `feat/e1-e5-commercial-platform`
**Fecha de verificación:** 30 de diciembre de 2026

## 1. Objetivo del entregable

Blindar la infraestructura para que no existan bloqueos de acceso durante una
emergencia crítica y asentar el cumplimiento normativo:

- Diagnóstico y solución de cuellos de botella en código fuente y base de datos.
- Corrección integral del flujo de validación y acceso por enlace mágico.
- Integración de cláusulas de responsabilidad y política de Habeas Data.
- Ciclo de QA funcional sin errores bloqueantes en flujos de login.
- Despliegue del perfil QR en un margen de velocidad razonable en conexión móvil
  moderada.

## 2. Diagnóstico inicial (estado encontrado)

| # | Hallazgo | Severidad | Evidencia |
| --- | --- | --- | --- |
| D1 | `public/u.html` consultaba `public.profiles` con `select('*')` y la clave anónima, sin RLS efectiva. Cualquiera podía descargar todos los perfiles de salud. | Crítica | Revisión de seguridad del 23-dic-2026 (`reports/infovial-app-security-review.md`, F1–F5); corregido en `74ed284`. |
| D2 | `public_slug` y `vital_id` se generaban con `Math.random()`; `vital_id` de 5 caracteres era adivinable por fuerza bruta. | Alta | Corregido: UUID v4 con `crypto.randomUUID()` (122 bits) y `IV-` + 16 caracteres base32 Crockford con `crypto.getRandomValues` (80 bits). |
| D3 | Datos de salud en `localStorage` sin caducidad ni borrado. | Alta | Corregido: registro en `sessionStorage`, caché de emergencia con vencimiento de 24 h e invalidación al editar/cerrar sesión. |
| D4 | El backend de Supabase configurado (`qrhrjtuifgukemkqwhar.supabase.co`) no resuelve por DNS (NXDOMAIN). Registro, login, dashboard y perfiles reales no funcionan en producción. | Crítica (operativa) | `Resolve-DnsName` / `https://infovial.app` devuelve 200 pero el host de Supabase no existe. **No se puede resolver desde el código**; requiere recrear el proyecto (ver §6). |
| D5 | Scripts inline y librerías por CDN dificultaban una CSP estricta. | Media | Corregido: todo el JS en `public/js/`, librerías vendorizadas con SRI, CSP `script-src 'self'`. |
| D6 | El flujo de registro no persistía consentimiento ni fecha de autorización. | Media | Corregido: casilla obligatoria en `step4b.html` y `data_consent_at` en el perfil. |
| D7 | El proyecto original no tenía un modelo de cuentas: `user_id` era único en `profiles`, impidiendo perfiles familiares, corporativos o de mascotas. | Alta (funcional) | Resuelto en la migración comercial (ver E2). |

## 3. Saneamiento aplicado

### 3.1 Base de datos y seguridad (migraciones)

Las migraciones se aplican en orden y son idempotentes/transaccionales:

1. `supabase/migrations/20261222000000_base_profiles.sql`
   Crea la tabla mínima `public.profiles` para instalaciones nuevas (no hace
   nada si ya existe). Habilita `pgcrypto`.
2. `supabase/migrations/20261223000001_harden_profiles_security.sql`
   - Activa RLS en `profiles`; revoca privilegios de `public`, `anon` y
     `authenticated`.
   - Concede a `authenticated` solo `SELECT`, `INSERT` por columnas y `UPDATE`
     limitado a campos médicos editables.
   - Políticas de propietario (`auth.uid() = user_id`), índices únicos en
     `public_slug` y `vital_id`.
   - Regenera `vital_id` débiles.
   - Expone `public.get_emergency_profile(p_token text)` (`SECURITY DEFINER`,
     `search_path = public, pg_temp`) como **única** vía de lectura anónima, con
     solo 9 campos de emergencia y coincidencia exacta por UUID completo o
     `vital_id` de 16 caracteres.
3. `supabase/migrations/20261230000001_commercial_platform.sql`
   Modelo comercial completo, planes, cuentas, métricas, RLS y RPC del panel
   (detalle en [E2-plataforma-comercial.md](E2-plataforma-comercial.md)).
   Endurece además el acceso del dueño a `profiles` (por cuenta, no por
   `user_id`) y añade límites de plan validados en servidor.

### 3.2 Flujo de registro y enlace mágico

- `public/js/step4b.js` guarda la solicitud (`pending_profile`) en
  `user_metadata` del usuario de Supabase Auth y exige consentimiento expreso
  (`data_consent_at`).
- El enlace mágico redirige a `/dashboard.html?action=complete_registration`.
- `Dashboard.finalizeRegistration()` (en `public/js/app.js`) ejecuta:
  1. `rpc('ensure_account')` (crea/recupera la cuenta de la persona).
  2. `insert` en `profiles` con `account_id`, `profile_type = 'self'`, tokens
     criptográficos y `data_consent_at`.
  3. Limpieza de los campos médicos temporales de `user_metadata` con
     `auth.updateUser` (no quedan datos de salud en el token de sesión).
  4. Redirección a `/dashboard.html` limpio.
- Verificado en `tests/ui.test.mjs` → *"registration activation:
  finalizeRegistration inserts the self profile into the account and clears
  metadata"*.

### 3.3 Navegador y rendimiento

- **Sin JS inline** en páginas nuevas o modificadas; CSP `script-src 'self'`.
- **Librerías vendorizadas** con versión fija y SRI:
  `public/vendor/supabase-js-2.121.0.js`,
  `public/vendor/qr-code-styling-1.5.0.js`.
- **Página pública de emergencia (`u.html`)**:
  - Una sola llamada RPC (`get_emergency_profile`) por carga; sin consultas
    adicionales.
  - El perfil demo se resuelve localmente (0 llamadas de red).
  - Caché local con vencimiento de 24 h (`{ v: 3, ts, data }`) para reintento
    sin conexión; se muestra un estado explícito si está vencida.
  - `Referrer-Policy: no-referrer` para no filtrar el token en el `Referer`.
  - Se mantuvo el tamaño reducido de la página (CSS local + una fuente de
    Google Fonts) para conexiones móviles moderadas.
- **Cabeceras** (Vercel y Netlify): CSP, HSTS, `X-Frame-Options: DENY`,
  `frame-ancestors 'none'`, `nosniff`, `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy`, `Permissions-Policy`, `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`.
- **Pruebas de UI móvil**: `/planes`, `/checkout` y `/404.html` verificados a
  360 px de ancho sin desbordamiento horizontal.

### 3.4 Marco legal (estado honesto)

- Documentos existentes en `public/legal/`: `privacy.html`, `data-policy.html`,
  `terms.html`, `disclaimer.html`, `manual.html` (fuentes `.docx` en `Legal/`).
- Tras la revisión de seguridad se corrigieron afirmaciones no sustentadas
  ("cifrado de grado médico", "privacidad total") y se documentaron
  almacenamiento local, proveedores, medidas técnicas y derechos de los
  titulares.
- El registro exige autorización previa, expresa e informada con enlaces a la
  Política de Tratamiento de Datos y a la Privacidad, y guarda
  `data_consent_at`.
- **Pendiente y fuera del alcance de este equipo:** revisión y visto bueno de un
  abogado sobre la Ley 1581/2012 y el Decreto 1377/2013, en particular:
  - datos sensibles de salud y su finalidad;
  - datos de menores (perfiles `child` creados por el tutor);
  - datos de colaboradores en el plan Empresarial (rol Responsable/Encargado,
    autorización del trabajador, no obligatoriedad);
  - retención, transferencia y encargados del tratamiento (Supabase, Vercel,
    Resend);
  - contrato de encargo B2B y política de retención/eliminación.
  Nada en este repositorio constituye certificación de cumplimiento legal.

## 4. Evidencia de QA

### 4.1 Suite de base de datos — `tests/db.test.mjs`

Ejecuta las tres migraciones reales en PGlite (Postgres en WASM) con un
`auth.users` simulado y prueba los roles `anon` y `authenticated`. Resultado:
**23/23**.

Cobertura principal:

- trigger de creación de cuenta personal `free` y membresía `owner`;
- `ensure_account` / `get_dashboard_state`;
- límites de plan validados en servidor (Free: 1 humano, 0 mascotas;
  Familiar: 5 humanos + 2 mascotas; rechazo del 6.º humano y 3.ª mascota);
- rechazo de mascota sin especie; validación de `data_consent_at`/`updated_at`;
- `anon` no puede leer `profiles` directamente;
- la RPC pública devuelve solo campos de emergencia, cuenta escaneos y rechaza
  tokens desconocidos o malformados; búsqueda por `vital_id`;
- aislamiento entre usuarios (no lectura/edición/borrado de perfiles ajenos);
- el cliente no puede escalar su plan ni modificar columnas protegidas
  (`account_id`, `plan_id`, `public_slug`, `vital_id`, `scan_count`);
- usuarios autenticados no pueden invocar RPC de administración;
- `rotate_profile_token` invalida el QR anterior y emite uno nuevo;
- admin puede leer métricas, activar plan Familiar y registrar kits del piloto;
- downgrade bloqueado si el consumo actual supera el plan destino;
- catálogo de planes coincide con la lista canónica de precios;
- `update_account_settings` solo afecta la cuenta propia.

### 4.2 Suite de interfaz — `tests/ui.test.mjs`

Sirve `public/` con un servidor estático que replica los rewrites de
Vercel/Netlify y la CSP de producción; intercepta
`/js/supabase-config.js` con un mock en memoria del cliente Supabase y las RPC.
Chrome real, modo headless. Resultado: **15/15**.

Cobertura principal:

1. `/checkout` y `/checkout/*` muestran el stub de marca "pagos en línea no
   disponibles"; `/404.html` muestra la 404 genérica.
2. `/planes` lista los 4 precios canónicos y enruta los CTA de pago a
   `/checkout?plan=...`; el CTA gratuito va a `/step1.html`.
3. `/planes`, `/checkout` y `/404.html` sin desbordamiento a 360 px.
4. Dashboard: conmutación entre perfiles, visualización de mascota con
   etiquetas adaptadas, modal QR con logo InfoVial y atributos ARIA.
5. Edición de perfil: persiste campos, no envía columnas protegidas, invalida
   la caché local de emergencia y refresca la vista.
6. Alta de perfiles humanos y mascotas con consentimiento; límites de plan
   aplicados en la interfaz (botones deshabilitados y notas).
7. Errores de límite de la base de datos traducidos al español sin perder el
   formulario.
8. Plan Gratis: botones de alta deshabilitados y enlace a `/planes`.
9. Rotación de token y eliminación de perfil con confirmación y refresco.
10. Edición de la cuenta vía `update_account_settings` y cierre de sesión.
11. Activación de registro: inserta el perfil `self` en la cuenta y limpia
    metadata.
12. Falla de carga del dashboard: pantalla de reintento (no página en blanco).
13. Admin: visitantes anónimos y no-admin solo ven la pantalla restringida.
14. Admin: 10 métricas, cambio de plan, rechazo de downgrade, registro de kit,
    exportación CSV de cuentas y kits, neutralización de fórmulas en CSV y
    logout.
15. Página SOS pública: demo local (0 llamadas), perfil de mascota vía RPC con
    etiquetas correctas y caché v3, token inválido rechazado antes de la RPC.

Además, la suite verifica en cada prueba que no haya violaciones de CSP ni
errores JavaScript no capturados.

### 4.3 Limitación de la evidencia

Las pruebas corren en local con base de datos PGlite y un mock del cliente
Supabase. **No** se ejecutaron contra un proyecto Supabase real porque el
proyecto configurado está dado de baja. Una vez recreado el backend, repetir:

1. `security/check-supabase-rls.ps1` contra el nuevo proyecto;
2. prueba manual de registro → enlace mágico → dashboard → `/u/<slug>` en
   ventana privada;
3. prueba de carga del perfil público en red móvil simulada (DevTools:
   Fast 3G / Slow 4G).

## 5. Mapa de criterios de aceptación

| Criterio del proyecto | Estado | Evidencia |
| --- | --- | --- |
| QA funcional sin errores bloqueantes en flujos de login | Demostrado en local (mock + PGlite) | 23/23 DB + 15/15 UI; falta prueba en vivo tras recrear Supabase. |
| Perfil QR despliega en margen óptimo en conexión móvil moderada | Diseñado y verificado estructuralmente | Una RPC por carga, demo local, caché 24 h, assets locales; medición de campo pendiente de backend activo. |
| Documento formal de diagnóstico y plan de saneamiento | Entregado | Este documento. |
| Políticas y términos de Ley 1581 incorporadas | Textos publicados y consentimiento implementado | `public/legal/*`, casilla en `step4b.html`, `data_consent_at`. **Revisión de abogado pendiente.** |

## 6. Acciones pendientes para cerrar E1 en producción

1. Recrear el proyecto Supabase y aplicar las migraciones en orden (ver
   `SECURITY.md` → *Restaurar el backend*).
2. Actualizar `public/js/supabase-config.js` con URL y anon key nuevas (nunca
   `service_role` en el cliente).
3. Configurar Auth: Site URL `https://infovial.app` y Redirect URLs
   `https://infovial.app/dashboard.html?action=complete_registration` y
   `https://infovial.app/login.html`.
4. Desplegar en Vercel; verificar rewrites `/planes`, `/admin`, `/checkout`.
5. Ejecutar `security/check-supabase-rls.ps1` y la prueba manual de extremo a
   extremo.
6. Obtener revisión jurídica de los documentos legales.
