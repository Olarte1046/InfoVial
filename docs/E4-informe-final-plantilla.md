# E4 — Reporte Final de Resultados y Escalabilidad (plantilla)

**Valor propuesto en el proyecto:** $2.900.000 COP
**Estado:** plantilla y método listos. **Los campos entre `{{…}}` se completan
con datos reales del piloto E3.** Este documento no contiene métricas
inventadas.

> Instrucciones de uso: sustituir cada marcador `{{…}}` por el valor real
> tomado del panel `/admin` o de los CSV exportados; eliminar las filas de
> ejemplo; anexar las guías de envío. La fecha de corte debe ser la misma para
> todas las tablas.

## 1. Portada

- Proyecto: **Fortalecimiento Operativo y Escalamiento Institucional — InfoVial**
- Auspiciante: **Fundación Campoazul**
- Dirección: **Alejandro Olarte Fernández**
- Período del piloto: **{{fecha_inicio}} a {{fecha_corte}}**
- Versión / fecha del informe: **{{version}} — {{fecha}}**
- Preparado por: **{{responsable}}**

## 2. Resumen ejecutivo

- Kits fabricados y registrados: **{{pilot_kits_total}}** de 200 planificados.
- Kits vinculados a un perfil: **{{pilot_kits_linked}}** (tasa de vinculación
  **{{tasa_vinculacion}} %**).
- Perfiles del piloto escaneados al menos una vez: **{{pilot_profiles_scanned}}**
  (tasa de activación **{{tasa_activacion}} %** sobre kits vinculados).
- Escaneos acumulados de perfiles con kit: **{{pilot_scans_total}}**;
  promedio **{{escaneos_por_perfil}}** escaneos por perfil activo.
- Tiempo mediano al primer escaneo tras la entrega: **{{mediana_primer_escaneo}}**
  (rango: {{min_primer_escaneo}}–{{max_primer_escaneo}}).
- Cuentas activas totales al corte: **{{accounts_total}}**; perfiles activos:
  **{{profiles_total}}** (humanos {{human_profiles}}, mascotas
  {{pet_profiles}}).

**Conclusión principal (una sola frase):** {{conclusion_principal}}

## 3. Metodología

- Fuente de datos: base de datos de producción de InfoVial (Supabase, plan
  Pro) expuesta a través de la RPC `get_admin_state` y del panel `/admin`.
- Instrumento de medición: cada lectura de un QR o enlace público ejecuta
  `get_emergency_profile`, que registra el escaneo en `emergency_scans` y
  actualiza `scan_count` y `last_scanned_at`.
- Fecha de corte: **{{fecha_corte}}** (00:00 hora Colombia). Todos los
  indicadores son acumulados hasta esa fecha.
- Exportaciones usadas:
  - `infovial-cuentas-{{fecha}}.csv`
  - `infovial-kits-piloto-{{fecha}}.csv`
- Definiciones de métricas: ver [E3-piloto-qr.md](E3-piloto-qr.md) §2.3.
- Limitaciones: {{limitaciones_del_estudio}} (p. ej. escaneos repetidos por la
  misma persona, pruebas internas, escaneos sin entrega confirmada).

## 4. Resultados del piloto físico (E3)

### 4.1 Producción y despacho

| Indicador | Valor |
| --- | ---: |
| Kits planificados | 200 |
| Kits producidos (llavero / tarjeta / adhesivo) | {{producidos_llavero}} / {{producidos_tarjeta}} / {{producidos_adhesivo}} |
| Kits registrados en la plataforma | {{pilot_kits_total}} |
| Kits con guía registrada | {{kits_con_guia}} |
| Kits entregados (vinculados con `delivered_at`) | {{pilot_kits_linked}} |
| Cobertura geográfica (ciudades / departamentos) | {{ciudades}} / {{departamentos}} |

### 4.2 Adopción y uso

| Indicador | Valor |
| --- | ---: |
| Tasa de vinculación (`pilot_kits_linked / pilot_kits_total`) | {{tasa_vinculacion}} % |
| Perfiles escaneados al menos una vez | {{pilot_profiles_scanned}} |
| Tasa de activación (`pilot_profiles_scanned / pilot_kits_linked`) | {{tasa_activacion}} % |
| Escaneos acumulados de perfiles con kit | {{pilot_scans_total}} |
| Escaneos por perfil activo | {{escaneos_por_perfil}} |
| Escaneos últimos 7 días (todos los perfiles) | {{scans_last_7d}} |
| Tiempo mediano a primer escaneo | {{mediana_primer_escaneo}} |

### 4.3 Distribución por tipo de kit y transportadora

| Tipo de kit | Registrados | Vinculados | Escaneados | Escaneos |
| --- | ---: | ---: | ---: | ---: |
| Llavero | {{llavero_reg}} | {{llavero_vin}} | {{llavero_esc}} | {{llavero_scans}} |
| Tarjeta | {{tarjeta_reg}} | {{tarjeta_vin}} | {{tarjeta_esc}} | {{tarjeta_scans}} |
| Adhesivo | {{adhesivo_reg}} | {{adhesivo_vin}} | {{adhesivo_esc}} | {{adhesivo_scans}} |
| Kit completo | {{kit_reg}} | {{kit_vin}} | {{kit_esc}} | {{kit_scans}} |

| Transportadora | Kits | Entregados | Tiempo promedio de entrega |
| --- | ---: | ---: | ---: |
| {{transportadora_1}} | {{t1_kits}} | {{t1_entregados}} | {{t1_dias}} días |
| {{transportadora_2}} | {{t2_kits}} | {{t2_entregados}} | {{t2_dias}} días |

### 4.4 Incidencias y soporte

- Incidencias de despacho: {{incidencias_despacho}}
- Incidencias de QR ilegible o dañado: {{incidencias_qr}}
- Solicitudes de soporte: {{solicitudes_soporte}}; tiempo medio de respuesta:
  {{tiempo_respuesta}}

## 5. Resultados técnicos de la plataforma (E1/E2)

| Indicador | Valor |
| --- | ---: |
| Cuentas totales | {{accounts_total}} |
| Distribución por plan (Gratis / Individual / Familiar / Empresarial) | {{free}} / {{individual}} / {{familiar}} / {{empresarial}} |
| Perfiles humanos activos | {{human_profiles}} |
| Perfiles de mascotas activos | {{pet_profiles}} |
| Escaneos totales | {{scans_total}} |
| Perfiles escaneados | {{scanned_profiles}} |
| Disponibilidad del sitio (mes) | {{uptime}} % |
| Tiempo de carga del perfil público (mediana, 4G simulada) | {{tiempo_carga}} s |

## 6. Lecciones aprendidas

1. {{leccion_1}}
2. {{leccion_2}}
3. {{leccion_3}}

Preguntas guía para redactarlas con evidencia: ¿qué modalidad de kit tuvo
mayor activación? ¿qué transportadora fue más confiable/rápida? ¿qué barreras
aparecieron al vincular el kit con el perfil? ¿qué cambios de precio o
empaque se derivan del costo real por kit?

## 7. Sostenibilidad financiera y escalabilidad

- Costo real de infraestructura durante el proyecto: ver
  [E5-modelo-costos.md](E5-modelo-costos.md). Resumen: **{{costo_infra_real}}**
  COP en 12 meses frente a $4.950.000 presupuestados; ahorro/headroom
  **{{ahorro_infra}}** COP.
- Ingresos por suscripciones al corte (si existen): **{{ingresos}}** COP.
- Punto de equilibrio anual de infraestructura (escenario recomendado):
  **{{break_even_familiar}}** planes Familiares o **{{break_even_empresarial}}**
  cuentas Empresariales de 20 colaboradores (ver E5).
- Costo real por kit fabricado y enviado: **{{costo_real_kit}}** COP (facturas
  de proveedores y guías anexas).
- Recomendaciones de escalamiento:
  1. {{recomendacion_1}}
  2. {{recomendacion_2}}
  3. {{recomendacion_3}}

## 8. Conclusiones

{{conclusiones}}

## 9. Anexos

- Anexo A — Exportación de cuentas: `infovial-cuentas-{{fecha}}.csv`.
- Anexo B — Exportación de kits del piloto: `infovial-kits-piloto-{{fecha}}.csv`.
- Anexo C — Guías de envío y comprobantes de entrega (transportadoras).
- Anexo D — Facturas de fabricación de kits.
- Anexo E — Evidencia de QA: `docs/E1-diagnostico-y-qa.md`,
  `tests/db.test.mjs` (23/23), `tests/ui.test.mjs` (15/15).
- Anexo F — Modelo de costos: `docs/E5-modelo-costos.md` y
  `docs/E5-costos.csv`.

## 10. Acta de aprobación ejecutiva

| Rol | Nombre | Decisión | Fecha | Firma |
| --- | --- | --- | --- | --- |
| Dirección InfoVial | Alejandro Olarte Fernández | Aprobado / Observaciones | | |
| Fundación Campoazul | {{representante_fundacion}} | Aprobado / Observaciones | | |

**Observaciones:** {{observaciones}}
