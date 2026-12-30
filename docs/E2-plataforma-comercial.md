# E2 — Infraestructura comercial y perfiles

**Valor propuesto en el proyecto:** $8.050.000 COP
**Rama:** `feat/e1-e5-commercial-platform`
**Fecha de verificación:** 30 de diciembre de 2026

## 1. Alcance implementado

| Actividad del proyecto | Implementación |
| --- | --- |
| Panel de control (dashboard) corporativo con visualización de registros activos de colaboradores | Dashboard multipérfil con cuenta (`personal` / `family` / `corporate`), perfiles independientes, tipo de perfil (`self`, `child`, `elder`, `employee`, `other`, `pet`), campo `department` para empresas, métricas de uso y escaneos. |
| Motor de suscripciones por niveles (Individual, Familiar, Premium, Empresa) | Catálogo canónico de 4 planes en base de datos y en `public/js/plans-data.js`: **Gratis**, **Individual**, **Familiar**, **Empresarial** (ver §2 y la nota de nomenclatura). Límites aplicados en servidor por trigger. |
| Plantillas y base de datos para protección de mascotas (anexo en planes familiares) | `profile_type = 'pet'` + `species` (`perro`, `gato`, `otro`), límite `max_pets` por plan, etiquetas propias en dashboard y en la página pública SOS, QR independiente. |
| Dashboard empresarial gestiona cuentas dependientes sin corromper la privacidad | Cada cuenta tiene un `owner_user_id`; los perfiles solo son visibles para el dueño de la cuenta vía RLS; la RPC pública devuelve solo los campos de emergencia de un único perfil por token. |
| Flujo de selección de planes (Free, Familiar, Corporativo) sin obstrucciones | `/planes` renderiza los 4 planes desde el catálogo; planes gratuitos → `/step1.html`; planes de pago → `/checkout?plan=...`, que **a propósito** muestra un 404 de marca ("pagos en línea aún no disponibles") porque la pasarela de pagos está fuera de alcance. |
| Perfiles de mascotas asociados al tutor legal con QR propio | `profiles.account_id` → `accounts.owner_user_id`; consentimiento explícito de responsable de la mascota; `public_slug` UUID v4 y `vital_id` propios; la página pública adapta las etiquetas cuando `profile_type = 'pet'`. |

### Nota sobre nomenclatura de planes

El documento del proyecto menciona nombres distintos en secciones distintas
("Individual, Familiar, Premium, Empresa" en E2; "Suscripción Básica / Kit
Individual", "Cluster Familiar" y "Planes Corporativos" en sostenibilidad
financiera; "Free, Familiar, Corporativo" en criterios). Para evitar
ambigüedad, el catálogo canónico (base de datos + `plans-data.js`) usa:

**Gratis · Individual · Familiar · Empresarial**

Los alias del documento ("Premium" ≈ Familiar, "Corporativo"/"Empresa" ≈
Empresarial, "Básico" ≈ Individual) no se muestran al usuario.

## 2. Catálogo canónico de planes

Fuente de verdad en base de datos: tabla `public.plans` (seed en
`supabase/migrations/20261230000001_commercial_platform.sql`). Espejo de solo
lectura para la página pública: `public/js/plans-data.js`
(`window.INFOVIAL_PLANS`). La prueba *"plan catalog matches the canonical list
prices"* (`tests/db.test.mjs`) fija los precios.

| id | Nombre | Precio anual (COP) | Precio por persona | Perfiles humanos | Mascotas | Kit físico | Destacado |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `free` | Gratis | $0 | — | 1 | 0 | No | No |
| `individual` | Individual | $49.900 | — | 1 | 0 | Sí (1 kit, envío nacional incluido) | No |
| `familiar` | Familiar | $149.900 | — | 5 | 2 | Sí (2 kits: titular + acompañante) | Sí ("Más elegido") |
| `empresarial` | Empresarial | $480.000 (mínimo 20 × $24.000) | $24.000–$39.000 según volumen | Sin límite fijo (según contrato) | 0 | No (kits opcionales por colaborador) | No |

Notas:

- `max_profiles NULL` en Empresarial significa "sin límite fijo"; el cupo real
  se define en el contrato B2B.
- `nota_precio` de Empresarial: *"Mínimo 20 colaboradores. Entre $24.000 y
  $39.000 COP/persona/año según volumen."*
- La página `/planes` muestra "Desde $24.000 COP / persona / año" y la nota del
  mínimo para el plan Empresarial; el precio base anual del catálogo es
  $480.000 (20 × $24.000).
- **No hay pasarela de pagos.** El plan de una cuenta solo cambia mediante la
  RPC administrativa `admin_set_account_plan` (panel admin). El flujo de pago
  público queda deliberadamente deshabilitado.

## 3. Modelo de datos

Migración: `supabase/migrations/20261230000001_commercial_platform.sql`.

### 3.1 Tablas nuevas

- **`plans`** — catálogo (`id text PK`, `nombre`, `descripcion`,
  `precio_anual_cop`, `precio_por_persona_anual_cop`, `nota_precio`,
  `max_profiles`, `max_pets`, `incluye_kit`, `destacado`, `activo`, `orden`,
  `features jsonb`).
- **`accounts`** — una cuenta por usuario propietario (`owner_user_id uuid
  unique` → `auth.users`, `nombre`, `account_type` ∈ `personal|family|corporate`,
  `plan_id` → `plans`, `empresa_nit`, `contacto_email`).
- **`account_members`** — `(account_id, user_id)` PK, `role` ∈
  `owner|admin|member`. Preparada para delegación futura; el panel actual opera
  sobre cuentas cuyo `owner_user_id = auth.uid()`.
- **`platform_admins`** — `user_id` PK; única fuente de verdad para el panel
  admin. Se asigna manualmente en SQL (nunca desde el cliente).
- **`emergency_scans`** — registro de cada lectura pública (`id`, `profile_id`,
  `created_at`), indexado por perfil y fecha. Lo inserta únicamente la RPC
  `get_emergency_profile`; no tiene acceso directo para clientes.
- **`pilot_kits`** — registro del piloto E3 (`kit_code` PK, `kit_type` ∈
  `llavero|tarjeta|adhesivo|kit_completo`, `profile_id` → `profiles`,
  `carrier`, `tracking_number`, `delivered_at`, `notes`).

### 3.2 Evolución de `profiles`

Columnas añadidas: `account_id` (→ `accounts`, `on delete cascade`),
`profile_type` (`self|child|elder|employee|other|pet`, default `self`),
`species` (`''|perro|gato|otro`), `department`, `is_active`,
`scan_count` (default 0), `last_scanned_at`, `data_consent_at`,
`updated_at`, `created_at`.

Cambios estructurales:

- Se elimina la restricción de unicidad de `user_id` (ahora una cuenta tiene
  varios perfiles; todos comparten el `user_id` del responsable).
- Restricciones `check`: `profile_type`, `species`, `edad` 0–120, `scan_count
  >= 0`.
- Índices: `account_id`, `(account_id) where is_active`, únicos en
  `public_slug` y `vital_id`.
- Backfill: cada usuario existente recibe una cuenta `personal` / `free` y su
  membresía `owner`; cada perfil existente se enlaza a la cuenta de su dueño.

## 4. Reglas de negocio en servidor

Trigger `profiles_validate` (`BEFORE INSERT OR UPDATE` en `profiles`):

- `account_id` debe existir y el usuario autenticado debe poder gestionarla
  (`can_manage_account`) → si no, `cuenta_invalida`.
- `account_id` es inmutable en `UPDATE` (no se puede mover un perfil a otra
  cuenta).
- Un perfil `pet` exige `species` no vacía → `especie_requerida`; limpia
  `sangre`/`eps` si vienen.
- Límite de perfiles humanos activos según `plans.max_profiles` →
  `limite_perfiles_alcanzado`.
- Límite de mascotas activas según `plans.max_pets` → `limite_mascotas_alcanzado`.
- Sincroniza `updated_at` y conserva `created_at`.
- `is_active` solo lo controla el servidor/administración (no está en los
  grants de `UPDATE` del cliente).

Trigger `on_auth_user_created_infovial` (`AFTER INSERT` en `auth.users`): crea
la cuenta personal `free` y la membresía `owner` para cada usuario nuevo.
`ensure_account()` cubre el caso de usuarios preexistentes.

El frontend traduce los códigos de error de la base de datos a mensajes en
español (`Dashboard.friendlyDbError` en `public/js/app.js`), sin perder el
formulario ni los datos ingresados.

## 5. RPCs (contrato)

Todas las funciones usan `SECURITY DEFINER` con `search_path = public, pg_temp`,
y `EXECUTE` está revocado de `public`/`anon` salvo donde se indica.

| RPC | Rol que puede ejecutarla | Uso |
| --- | --- | --- |
| `get_emergency_profile(p_token text)` | `anon`, `authenticated` | Única lectura pública. Devuelve `nombre, edad, sangre, condiciones, medicamentos, contacto_nombre, contacto_relacion, telefono_emergencia, ciudad, profile_type, species`; registra el escaneo (incrementa `scan_count`, `last_scanned_at`, inserta fila en `emergency_scans`). |
| `ensure_account()` | `authenticated` | Devuelve el `id` de la cuenta del usuario; la crea si no existe. |
| `get_dashboard_state()` | `authenticated` | Devuelve `account`, `plan`, `profiles` (de la cuenta propia), `usage {profiles, pets}` y `stats {total_scans, scanned_profiles}`. |
| `update_account_settings(p_nombre, p_contacto_email, p_empresa_nit)` | `authenticated` | Edita solo la cuenta propia; devuelve el estado actualizado. |
| `rotate_profile_token(p_profile_id uuid)` | `authenticated` | Genera nuevo `public_slug` UUID v4 y nuevo `vital_id`; invalida el QR anterior; devuelve `{id, public_slug, vital_id}`. |
| `get_admin_state()` | `platform_admins` | Planes, métricas, cuentas y kits del piloto. Si no es admin → `not_authorized`. |
| `admin_set_account_plan(p_account_id uuid, p_plan_id text)` | `platform_admins` | Cambia el plan; rechaza con `plan_insuficiente_perfiles`, `plan_insuficiente_mascotas`, `plan_invalido` o `cuenta_no_encontrada`. Actualiza `account_type` según el plan. |
| `admin_register_kit(p_kit_code, p_kit_type, p_public_slug, p_carrier, p_tracking)` | `platform_admins` | Registra o actualiza un kit del piloto; si se pasa slug/Vital ID lo vincula al perfil (`perfil_no_encontrado` si no existe) y marca `delivered_at`; devuelve el estado admin actualizado. |

## 6. Seguridad y privacidad (RLS y permisos)

- **`plans`**: lectura pública (`anon`, `authenticated`) por RLS; sin
  escritura cliente.
- **`accounts`**: `SELECT` solo para miembros (`is_account_member`); sin
  `INSERT/UPDATE/DELETE` directo (se usan RPC). `plan_id` no es modificable por
  el cliente.
- **`account_members`**: `SELECT` solo para miembros.
- **`platform_admins`**, **`emergency_scans`**, **`pilot_kits`**: sin acceso
  directo para `anon`/`authenticated`; solo vía RPC `SECURITY DEFINER` con
  comprobación `is_platform_admin()` o dentro de `get_emergency_profile`.
- **`profiles`**:
  - `SELECT` para quien puede gestionar la cuenta (`can_manage_account`) o es
    el `user_id` del perfil.
  - `INSERT`: `can_manage_account(account_id)` **y** `user_id = auth.uid()`.
  - `UPDATE`: solo columnas médicas y de identidad editables (`nombre`, `edad`,
    `sangre`, `condiciones`, `medicamentos`, contacto, `ciudad`, `eps`,
    `profile_type`, `species`, `department`). Columnas protegidas: `id`,
    `user_id`, `account_id`, `public_slug`, `vital_id`, `scan_count`,
    `last_scanned_at`, `is_active`, `data_consent_at`, `created_at`,
    `updated_at`.
  - `DELETE` permitido al dueño de la cuenta; el enlace público deja de
    resolver de inmediato.
- **Datos de salud**: nunca se exponen en `user_metadata` después de la
  activación (se limpian); no se imprimen en consola; la vista pública no usa
  `innerHTML` con datos del usuario (se construye por DOM/textContent).
- **Admin**: `platform_admins` se gestiona solo con SQL. El panel `/admin`
  solo muestra datos a quien supera `is_platform_admin()`; cualquier otro ve
  una pantalla de acceso restringido.
- **CSV**: las exportaciones de admin se generan en el cliente con BOM UTF-8 y
  neutralización de fórmulas (`=`, `+`, `-`, `@`, tabulador, CR) para evitar
  inyección de fórmulas al abrir en Excel/Sheets.

## 7. Interfaz construida

| Ruta / archivo | Descripción |
| --- | --- |
| `/planes` → `public/planes.html` + `public/js/plans-data.js`, `public/js/planes.js` | Página pública de planes. Renderiza los 4 planes del catálogo con precios formateados (`Intl.NumberFormat('es-CO')`). CTA Gratis → `/step1.html`; CTA de pago → `/checkout?plan=<id>`. Plan Familiar destacado. |
| `/checkout`, `/checkout/*` → `public/404.html` + `public/js/404.js` | Stub de marca. En `/checkout*` muestra "404 · Próximamente · Los pagos en línea aún no están disponibles" con alternativa por correo (`mailto:alejandroolarte1046@gmail.com`) y enlace al registro gratuito (`/step1.html`). En cualquier otra ruta muestra la 404 genérica. Script externo (compatible con CSP). En Vercel/Netlify se sirve con estado 200 para evitar páginas de error del proveedor. |
| `public/dashboard.html` + `public/js/app.js`, `public/js/dashboard.js` | Panel del usuario: cabecera con cuenta, plan, uso y escaneos; chips de perfiles con etiquetas por tipo (`Titular`, `Hijo/a`, `Adulto mayor`, `Colaborador/a`, `Otro`, `Perro/Gato/Otro`); detalle con etiquetas adaptadas a mascotas; acciones: ver QR (generador de marca existente con logo InfoVial), compartir, abrir vista pública, editar, rotar token, eliminar; alta de perfil humano (selector de tipo cuando ya existe un `self`; en cuentas corporativas por defecto `employee`) y de mascota; modal de cuenta (nombre, email, NIT solo para corporativas); notas de límite con enlace a `/planes`; estados de carga, error con reintento y "servicio no disponible". |
| `/admin` → `public/admin.html` + `public/js/admin.js` | Panel de administración: 10 tarjetas de métricas (cuentas totales y por plan, perfiles activos, humanos, mascotas, escaneos totales, perfiles escaneados, escaneos últimos 7 días, kits registrados/vinculados, perfiles del piloto escaneados, escaneos de perfiles con kit); tabla de cuentas con selector de plan (cambio vía RPC, con reversión y error si el plan no alcanza); formulario de registro de kit (código, tipo, slug/Vital ID opcional, transportadora, guía); tabla de kits; exportación CSV de cuentas y de kits; cierre de sesión. |
| `public/u.html` + `public/js/u.js` | Vista pública SOS. Añade soporte de mascotas: insignia con especie (etiqueta "ESPECIE"), meta "Perro • 5 años • Ciudad", "Alergias / Cuidados", "Cuidados / Medicamentos", "Contacto del responsable" / "Relación". Caché local v3. El perfil demo sigue resuelto localmente. |
| `public/css/app.css` | Estilos de las páginas/componentes nuevos, cargados después de `main.css` (que no se modificó). Incluye `[hidden] { display: none !important; }` para que los atributos `hidden` prevalezcan sobre `display` de los componentes. |
| `vercel.json` / `netlify.toml` | Rewrites añadidos: `/planes` → `/planes.html`, `/admin` → `/admin.html`, `/checkout` y `/checkout/*` → `/404.html` (200). Se conservan `/u/:slug`, legales y todas las cabeceras de seguridad. |

### 7.1 Flujos del dashboard

- **Carga**: `auth.getSession()` → si no hay sesión, redirige a `/login.html`.
  Si hay `?action=complete_registration`, primero `finalizeRegistration()`.
  Luego `ensure_account()` y `get_dashboard_state()`.
- **Agregar humano**: si ya existe un perfil `self`, el selector de tipo se
  muestra (por defecto `child`, o `employee` en cuentas corporativas) y la
  opción `self` queda deshabilitada; si no existe, se crea `self`. Envía
  `account_id`, `profile_type`, tokens nuevos y `data_consent_at`.
- **Agregar mascota**: el modal oculta tipo, sangre y EPS; usa
  `profile_type = 'pet'`, exige especie y consentimiento del responsable.
- **Límites**: la UI deshabilita los botones al alcanzar el cupo y muestra
  notas; el servidor vuelve a validar siempre (defensa en profundidad).
- **Rotar token**: confirmación → `rotate_profile_token` → alerta de que el QR
  anterior deja de funcionar → refresco de estado.
- **Eliminar**: confirmación → `delete` sobre `profiles` (RLS) → refresco.
- **Plan**: el botón "Mejorar plan" lleva a `/planes` (los pagos aún no están
  disponibles; el plan efectivo lo asigna el administrador).

## 8. Matriz de criterios de aceptación E2

| Criterio del proyecto | Estado | Evidencia |
| --- | --- | --- |
| El dashboard empresarial permite gestionar cuentas dependientes sin corromper la privacidad | Cumplido en local | `accounts`/`profiles` con RLS por cuenta; `department` para áreas; pruebas DB de aislamiento entre usuarios y pruebas UI de gestión de perfiles. |
| El flujo de selección de planes navega sin obstrucciones | Cumplido (con pagos deshabilitados a propósito) | 4 planes renderizados, CTA funcionales; CTA de pago → stub 404 de marca; prueba UI de navegación. |
| Los perfiles de mascotas se asocian al tutor y generan su propio QR | Cumplido | `profile_type='pet'`, `species`, consentimiento, límites por plan, QR con slug propio, vista SOS con etiquetas de mascota; pruebas DB + UI. |

## 9. Limitaciones conocidas y siguientes pasos

- **Pagos**: deshabilitados por decisión de alcance. Para habilitarlos se
  requiere integrar una pasarela (p. ej. Wompi/Mercado Pago/PSE), webhook de
  confirmación y una RPC de activación de plan firmada por el servidor; el
  stub `/checkout` es el punto de reemplazo.
- **Despliegue**: los cambios están en la rama local; falta recrear Supabase,
  actualizar `supabase-config.js` y desplegar en Vercel.
- **Administradores**: insertar el primer admin manualmente:
  ```sql
  insert into public.platform_admins (user_id)
  values ('<uuid-del-usuario-en-auth.users>');
  ```
- **Cuentas corporativas**: el modelo soporta `department`, `employee` y cupo
  por contrato; la asignación de plan se hace desde `/admin`. Flujos de
  invitación de miembros (`account_members`) quedan preparados en el esquema
  pero no expuestos en la UI.
