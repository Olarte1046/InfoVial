# E3 — Validación física en campo (piloto de 200 kits)

**Valor propuesto en el proyecto:** $10.350.000 COP
**Rama:** `feat/e1-e5-commercial-platform`
**Fecha:** 30 de diciembre de 2026

## 1. Alcance y estado real

El entregable E3 tiene dos mitades:

| Componente | Responsable | Estado |
| --- | --- | --- |
| Software del piloto: registro de kits, vinculación a perfiles, seguimiento de escaneos, métricas y exportación CSV | Desarrollo (este repositorio) | **Listo y verificado en local.** |
| Fabricación de 200 kits (llavero + tarjeta + adhesivo laminado de seguridad) y envío nacional con guías | InfoVial / proveedores | **No ejecutado.** No se fabricó ni envió nada. |
| Kit de emergencia físico y registro fotográfico | InfoVial | **No ejecutado.** |
| Métricas de adopción del piloto | Se obtienen de la plataforma cuando existan datos reales | **Sin datos reales todavía.** No hay métricas inventadas en este documento. |

El código QR personalizado con el logo de InfoVial **ya existía** y se conserva:
el dashboard sigue usando `QRCodeStyling` (`public/vendor/qr-code-styling-1.5.0.js`)
con `/img/logo-sq.svg` y el mismo formato de URL pública
(`https://infovial.app/u/<public_slug>`). No se reconstruyó el generador; se
integró al flujo multipérfil y se verificó que sigue renderizando.

## 2. Software del piloto implementado

### 2.1 Registro de kits (`pilot_kits`)

Cada kit físico se registra en el panel `/admin` con:

| Campo | Obligatorio | Descripción |
| --- | --- | --- |
| `kit_code` | Sí | Código interno único del kit (p. ej. `IV-KIT-001`). Se normaliza a mayúsculas; máximo 40 caracteres. |
| `kit_type` | Sí | `llavero`, `tarjeta`, `adhesivo` o `kit_completo`. |
| `public_slug` (o `vital_id`) | No | Perfil al que se vincula el kit. Al vincularlo se marca la fecha de entrega (`delivered_at`) si aún no existe. |
| `carrier` | No | Transportadora (p. ej. Interrapidísimo, Coordinadora, 4-72). |
| `tracking_number` | No | Número de guía. |
| `notes` | No (vía SQL) | Observaciones de logística. |

La RPC `admin_register_kit(p_kit_code, p_kit_type, p_public_slug, p_carrier,
p_tracking)` es idempotente por `kit_code`: crea el kit o actualiza el
existente. Si el slug no corresponde a un perfil devuelve
`perfil_no_encontrado`. Solo puede ejecutarla un usuario presente en
`platform_admins`.

Cada kit puede vincularse a un perfil existente o registrarse primero sin
vincular (para inventariar la producción) y vincularse después al entregar.
Si un perfil se elimina, el kit queda sin vincular (`profile_id on delete set
null`) sin perder la trazabilidad del código.

### 2.2 Seguimiento de escaneos

- Cada lectura pública del perfil (QR o enlace) ejecuta
  `get_emergency_profile(p_token)`.
- La RPC, de forma atómica:
  - valida formato y existencia del token;
  - devuelve solo los campos de emergencia;
  - incrementa `profiles.scan_count` y actualiza `last_scanned_at`;
  - inserta una fila en `emergency_scans` (`profile_id`, `created_at`).
- El dashboard muestra al usuario los escaneos de cada perfil y su último
  escaneo. El panel admin cruza `pilot_kits` con `profiles` y
  `emergency_scans` para reportar el comportamiento del piloto.

### 2.3 Métricas del piloto (definiciones operativas)

Todas las cifras salen de la base de datos (`get_admin_state`), nunca se
escriben a mano:

| Métrica | Definición | Fuente |
| --- | --- | --- |
| `pilot_kits_total` | Kits registrados en `pilot_kits`. | `count(*)` |
| `pilot_kits_linked` | Kits vinculados a un perfil (`profile_id` no nulo). | `count(*) where profile_id is not null` |
| `pilot_profiles_scanned` | Perfiles con kit vinculado que tienen al menos un escaneo. | `count(distinct profile_id) … where scan_count > 0` |
| `pilot_scans_total` | Suma de `scan_count` de los perfiles con kit vinculado. | `sum(scan_count)` |
| `scans_last_7d` | Escaneos (todos los perfiles) en los últimos 7 días. | `emergency_scans.created_at > now() - interval '7 days'` |
| `first_scan_at` (por kit) | Fecha del primer escaneo del perfil vinculado. | `min(emergency_scans.created_at)` |
| `scan_count` (por kit) | Escaneos acumulados del perfil vinculado. | `profiles.scan_count` |

Indicadores derivados para el informe E4:

- **Tasa de vinculación** = `pilot_kits_linked / pilot_kits_total`.
- **Tasa de activación** = `pilot_profiles_scanned / pilot_kits_linked`
  (perfiles vinculados que fueron escaneados al menos una vez).
- **Escaneos por perfil activo** = `pilot_scans_total / pilot_profiles_scanned`.
- **Tiempo a primer escaneo** = `first_scan_at − delivered_at` por kit
  (mediana y rango).
- **Cobertura por transportadora** = kits con `carrier`/`tracking_number`
  registrados / kits despachados.

### 2.4 Exportación CSV

El panel `/admin` ofrece dos exportaciones construidas en el navegador con BOM
UTF-8 y neutralización de fórmulas:

- **Cuentas** (`infovial-cuentas-AAAA-MM-DD.csv`): `cuenta_id, cuenta,
  tipo_cuenta, plan_id, plan, responsable_email, perfiles_humanos, mascotas,
  escaneos, creada_en`.
- **Kits del piloto** (`infovial-kits-piloto-AAAA-MM-DD.csv`): `kit_code,
  kit_type, public_slug, nombre, profile_type, carrier, tracking_number,
  delivered_at, first_scan_at, scan_count`.

Estas exportaciones son la fuente para las tablas del informe E4 y para el
soporte documental de despacho (junto con las guías de las transportadoras).

### 2.5 Plantilla de inventario de kits

Ver [`templates/kit-piloto.csv`](templates/kit-piloto.csv). Columnas:

`kit_code, kit_type, public_slug, carrier, tracking_number, delivered_at, notes`

- `kit_type`: `llavero` | `tarjeta` | `adhesivo` | `kit_completo`.
- `public_slug`: UUID del perfil o `vital_id` (`IV-…`) o vacío si aún no está
  vinculado.
- `delivered_at`: ISO 8601 (`2026-12-30T15:00:00-05:00`) o vacío.
- `notes`: observaciones internas (no se muestran en la UI).

El archivo se conserva como **plantilla** (con filas de ejemplo comentadas en
las notas); los datos reales se cargan en `/admin` o directamente en
`pilot_kits` con SQL. No se incluyen kits ficticios como si fueran reales.

## 3. Protocolo operativo propuesto para el piloto

Este protocolo es una recomendación de ejecución para InfoVial; no afirma que
ya se haya ejecutado.

1. **Antes de producir (semana 0)**
   - Confirmar cantidad y modalidad: 200 kits × 3 piezas (llavero, tarjeta,
     adhesivo laminado de seguridad) = 600 piezas, o 200 kits completos según
     la logística definida en el proyecto.
   - Solicitar cotizaciones formales a proveedores de llavero grabado láser y
     tarjeta PVC con el arte de marca; usar la referencia de costos de
     [E5-modelo-costos.md](E5-modelo-costos.md) como techo de negociación.
   - Definir el listado nominal de participantes (personas, familias o
     empresas piloto) y su consentimiento de datos.
2. **Producción y aseguramiento**
   - Codificar cada pieza con el `kit_code` correspondiente y verificar que el
     QR impreso abra exactamente `https://infovial.app/u/<public_slug>` del
     perfil vinculado.
   - Probar 3–5 kits de muestra con teléfono real (iOS y Android, cámara
     nativa) antes de producir el lote completo.
   - Registrar todos los `kit_code` en `/admin` como "sin vincular" al salir
     de producción (inventario).
3. **Despacho**
   - Emitir guías con transportadora nacional; registrar `carrier`,
     `tracking_number` y fecha de despacho.
   - Agrupar envíos por ciudad o centro logístico cuando sea posible (ahorro
     logístico).
   - Conservar comprobantes de guía y entrega: son el soporte documental del
     entregable.
4. **Vinculación y activación**
   - Al confirmar entrega, vincular el kit a su perfil (y crear el perfil con
     la persona si aún no existe). Al vincular se marca `delivered_at`.
   - Enviar al participante instrucciones breves de uso (manual en
     `/manual`) y pedirle probar el escaneo.
5. **Seguimiento (30 días)**
   - Semana 1: confirmar que todos los kits entregados están vinculados y
     escaneados al menos una vez.
   - Semanas 2–4: revisar `scans_last_7d`, `first_scan_at`, escaneos por
     perfil y cobertura por transportadora; registrar incidencias.
   - Cierre: exportar CSV de kits y cuentas; congelar la fecha de corte del
     informe E4; documentar lecciones aprendidas.

## 4. Criterios de aceptación E3 y evidencia disponible

| Criterio del proyecto | Evidencia técnica | Estado |
| --- | --- | --- |
| Producción tangible de los 200 kits bajo identidad de la marca | — | **No ejecutado** (responsabilidad de InfoVial; el presupuesto y las referencias de costo están en E5). |
| Soporte documental del despacho con guías certificadas o comprobantes | Campos `carrier`, `tracking_number`, `delivered_at` y exportación CSV listos | **Pendiente de despacho real.** |
| Verificación estadística en base de datos de la vinculación activa de perfiles piloto | Registro `pilot_kits`, contadores atómicos de escaneo, métricas admin y exportación CSV; pruebas en `tests/db.test.mjs` (*pilot kit registration links a kit to a profile and updates metrics*) y `tests/ui.test.mjs` (admin) | **Software listo; falta operación real.** |

## 5. Qué falta para cerrar E3

1. Aprobar y financiar la fabricación (orden de compra a proveedores).
2. Fabricar, codificar y registrar los 200 kits.
3. Despachar con guías y vincular los perfiles.
4. Correr el seguimiento de 30 días y exportar los CSV reales.
5. Anexar al informe E4 las guías de envío como soporte documental.
