# E5 — Modelo de costos de infraestructura y precios de planes

**Valor propuesto en el proyecto:** $4.950.000 COP (12 meses de nube)
**Fecha de consulta de precios:** 30 de diciembre de 2026
**TRM usada:** **$3.419,64 COP/USD** (Superfinanciera, 30-dic-2026;
`dolarencolombia.co/trm/2026-12-30`)

Este documento entrega la estimación de costos reales de operación anual y el
análisis de precios de los planes (Individual, Familiar, Empresarial) para
validar la sostenibilidad del servicio. Los precios son los públicos vigentes
a la fecha de consulta; no son cotizaciones formales de proveedores ni
incluyen descuentos negociados.

## 1. Resumen ejecutivo

| Escenario | Supabase Pro | Vercel Pro | Resend | Dominio `.app` | Total mensual | Total anual USD | **Total anual COP** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A · Arranque (base) | $25 (Micro incluido) | $20 | $0 (Free) | $1,24/mes | **$46,24** | $554,93 | **$1.897.661** |
| B · Recomendado | $30 (Small: $15 − $10 crédito) | $20 | $20 (Pro 50k) | $1,24/mes | **$71,24** | $854,93 | **$2.923.553** |
| C · Techo (+20 % contingencia sobre B) | — | — | — | — | **$85,49** | $1.025,92 | **$3.508.263** |
| Presupuesto del proyecto (E5) | $300.000/mes | $100.000/mes | — | $150.000/año | $412.500 | — | **$4.950.000** |

- El escenario recomendado (B) cuesta **$2.923.553 COP/año**, un **40,9 % menos**
  que los $4.950.000 presupuestados (ahorro de **$2.026.447 COP/año**).
- El escenario de arranque (A) cuesta **$1.897.661 COP/año** (**61,7 % menos**,
  ahorro de **$3.052.339 COP/año**).
- Aun con 20 % de contingencia (C), sobra **$1.441.737 COP** frente al
  presupuesto. El excedente puede quedar como reserva para: renovación de
  dominio, correo transaccional al crecer, cargos por uso de Vercel/Supabase,
  o reintentos de despliegue.
- Los precios de los planes publicados (Gratis, $49.900 Individual, $149.900
  Familiar, $480.000 Empresarial mínimo 20 × $24.000) **cubren la
  infraestructura con muy pocos suscriptores** (§4), pero el plan Individual
  con kit físico incluido tiene un margen ajustado (§3) y el plan Empresarial
  a $24.000/persona **no debe incluir kit físico** sin renegociar volumen.

## 2. Costos reales de infraestructura (precios públicos verificados)

| Concepto | Proveedor / plan | Precio lista | Incluye | Fuente (consultada 30-dic-2026) |
| --- | --- | --- | --- | --- |
| Base de datos + Auth + API | Supabase **Pro** | $25/mes por organización | $10/mes de crédito de cómputo; 100.000 MAU; 8 GB de base por proyecto; 250 GB de egress; backups diarios (7 días); sin pausa por inactividad. | supabase.com/pricing; supabase.com/docs/guides/platform/billing-on-supabase |
| Cómputo adicional | Supabase **Small** | $15/mes (neto $5 tras el crédito de $10) | Recomendado si crece la carga de la RPC pública y el panel. | supabase.com/docs/guides/platform/manage-your-usage/compute |
| Hosting + CDN + rewrites | Vercel **Pro** | $20/mes por asiento (1 usuario incluido) | $20/mes de crédito de uso; 1 TB de transferencia rápida y 1 M de peticiones CDN incluidas (Flat Rate CDN); analítica; protección DDoS. | vercel.com/docs/accounts/plans/pro; vercel.com/docs/pricing/flat-rate-cdn |
| Correo transaccional (enlaces mágicos) | **Resend Free** | $0 | 3.000 correos/mes, 100/día. Suficiente para arranque y primeros cientos de usuarios. | resend.com/docs/knowledge-base/what-is-resend-pricing; resend.com/docs/knowledge-base/account-quotas-and-limits |
| Correo transaccional (crecimiento) | **Resend Pro** | $20/mes | 50.000 correos/mes, $0,90 por cada 1.000 extra. | resend.com/docs/knowledge-base/what-is-resend-pricing |
| Dominio | `infovial.app` | ~$14,20–$14,93/año (renovación) | Cloudflare Registrar $14,20; Porkbun $14,93; Spaceship $14,69. Se usa $14,93 (conservador). | registrarprices.com (comparativa de registradores) |
| SSL | Vercel / Let's Encrypt | $0 | Integrado; `.app` exige HTTPS (HSTS preload), Vercel lo provee. | vercel.com |

### Notas de modelado

- **Supabase**: el escenario A usa cómputo Micro ($10/mes, cubierto por el
  crédito de $10 del plan Pro → solo $25/mes). El escenario B pasa a Small
  ($15 → $30/mes total). Si se necesita Medium ($60/mes) el costo neto sería
  $75/mes (+$45), todavía dentro del presupuesto del proyecto.
- **Vercel**: se asume un solo asiento (el director). El crédito de uso de
  $20/mes cubre el consumo típico de un sitio estático; si el tráfico supera
  1 TB o 1 M de peticiones CDN, los tramos adicionales de Flat Rate CDN son
  $20/mes (10 M peticiones / 50 TB), lo que llevaría el total a ~$40/mes.
- **Resend**: no estaba en el presupuesto original. En arranque va en Free
  ($0); al pasar de 3.000 correos/mes o 100/día se activa Pro ($20/mes). Cada
  usuario nuevo consume ~2 correos (enlace mágico / recuperación), por lo que
  el plan Pro cubre del orden de 25.000 registros/mes.
- **Dominio**: el precio de renovación se prorratea mensual ($1,24/mes) para
  el total; se paga anual.
- **Impuestos y TRM**: los precios de lista están en USD; la conversión usa la
  TRM del 30-dic-2026. La facturación internacional puede añadir IVA y
  variaciones de TRM; el escenario C (+20 %) absorbe esa variación. Se
  recomienda revisar la TRM trimestralmente.
- **No incluido**: pasarela de pagos (deshabilitada por alcance; ver §5),
  contabilidad, soporte humano y fabricación/envío de kits (se modelan en §3).

### Comparación con el presupuesto del proyecto

El proyecto asigna $4.950.000/año ($412.500/mes) para Supabase $300.000/mes,
Vercel $100.000/mes y dominio $150.000/año. Con precios reales de lista:

| Concepto | Presupuesto proyecto (COP/mes) | Real escenario B (COP/mes) | Diferencia |
| --- | ---: | ---: | ---: |
| Supabase Pro (+ Small) | $300.000 | $102.589 | −$197.411 |
| Vercel Pro | $100.000 | $68.393 | −$31.607 |
| Resend Pro | — | $68.393 | +$68.393 |
| Dominio `.app` | $12.500 | $4.254 | −$8.246 |
| **Total** | **$412.500** | **$243.629** | **−$168.871 (-40,9 %)** |

## 3. Costos de kits físicos y economía unitaria

Referencias de mercado consultadas (no son cotizaciones formales):

| Insumo | Rango unitario (COP) | Fuente / supuesto |
| --- | ---: | --- |
| Llavero QR grabado láser | $7.200 – $10.900 | Markmelo (mínimo 50 unidades), consultado 30-dic-2026. |
| Tarjeta PVC impresa (85 × 55 mm) | $3.800 – $6.000 | Vizualink: $6.000 (30–59 uds.), $4.500 (60–99), $3.800 (100–199). |
| Adhesivo laminado de seguridad | $1.000 – $2.500 | **Supuesto de trabajo**; pendiente cotización formal. |
| Empaque / sobre de protección | $500 – $1.000 | **Supuesto de trabajo**. |
| Envío nacional (guía) | $8.000 – $17.830 | 4-72 no prioritario $8.000; Interrapidísimo desde $17.600; Coordinadora $17.830 (envios.com.co, tarifas 2026). |

**Costo por kit completo enviado** = llavero + tarjeta + adhesivo + empaque +
envío:

- **Mínimo:** $7.200 + $3.800 + $1.000 + $500 + $8.000 = **$20.500**
- **Máximo:** $10.900 + $6.000 + $2.500 + $1.000 + $17.830 = **$38.230**
- **Punto medio:** **$29.365**

Implicación para E3: 200 kits completos cuestan entre **$4.100.000 y
$7.646.000**. El presupuesto del proyecto para fabricación + logística es
$9.000.000 (más $1.350.000 de coordinación), por lo que las referencias de
mercado caben con holgura, siempre que se negocien precios por volumen.

### Economía unitaria por plan (primer año, con kit)

| Plan | Ingreso anual | Costo kit(s) mín–máx | Contribución mín–máx | Margen mínimo | Margen máximo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Free | $0 | $0 | $0 | — | — |
| Individual (1 kit) | $49.900 | $20.500 – $38.230 | $29.400 – $11.670 | 58,9 % | **23,4 %** |
| Familiar (2 kits) | $149.900 | $41.000 – $76.460 | $108.900 – $73.440 | 72,6 % | 49,0 % |
| Empresarial 20 colaboradores (sin kit) | $480.000 – $780.000 | $0 | $480.000 – $780.000 | 100 % | 100 % |
| Empresarial + kit por colaborador ($24.000/persona) | $480.000 (24.000/p) | $410.000 – $764.600 (20 kits) | $70.000 – −$284.600 | 14,6 % | **negativo** |

Observaciones:

- **Individual**: a $49.900 con envío nacional y kit incluido el margen bruto
  cae hasta ~23 % en el escenario de costos altos. Sigue siendo positivo, pero
  no deja espacio para pasarela de pagos (~3,45 % ≈ $1.722), soporte ni
  devoluciones. Recomendaciones: (a) negociar llavero y tarjeta por volumen
  para acercarse al costo mínimo; (b) evaluar mantener $49.900 como precio de
  lanzamiento y subirlo en renovación; (c) a partir del año 2 no hay kit
  nuevo, con lo que el margen recurrente sube a ~90 %.
- **Familiar**: es el plan más rentable en términos absolutos y relativos
  (margen 49–73 % incluso con 2 kits). Es correcto destacarlo como "Más
  elegido".
- **Empresarial**: el catálogo canónico define `incluye_kit = false` y "Kits
  físicos opcionales por colaborador". Es la decisión correcta: incluir kits a
  $24.000/persona puede producir pérdida. Si se incluyen kits, el precio por
  persona debe ubicarse en la banda alta ($39.000) o facturarse aparte.
- No se incluyen costos de pasarela de pagos porque el checkout está
  deshabilitado; para referencia, una comisión de 3,45 % (2,9 % + IVA)
  equivaldría a ~$1.722 en Individual, ~$5.172 en Familiar y ~$16.560 en
  Empresarial base.

## 4. Punto de equilibrio de la infraestructura

Costos anuales de infraestructura (escenarios A y B) frente a la contribución
anual de cada plan (primer año, ya descontando kits). "N.º necesario" es el
número de suscriptores que cubren la infraestructura anual:

| Plan | Contribución unitaria (alto costo de kit) | Escenario A ($1.897.661) | Escenario B ($2.923.553) |
| --- | ---: | ---: | ---: |
| Individual | $11.670 – $29.400 | 65 – 163 | 100 – 251 |
| Familiar | $73.440 – $108.900 | **18 – 26** | **27 – 40** |
| Empresarial (20 colab., sin kit) | $480.000 | **4 cuentas** | **7 cuentas** |

Lectura:

- Con **4 cuentas Empresariales de 20 colaboradores** (80 personas, sin kits)
  se cubre la infraestructura anual en el escenario A; con **7** se cubre el
  escenario B. En ingresos brutos, 7 × $480.000 = $3.360.000 > $2.923.553.
- Con **27–40 planes Familiares** al año (2,3–3,4 al mes) se cubre el
  escenario B; con 18–26 se cubre el A.
- La hipótesis del proyecto ("5 familias al mes" = 60 planes/año) generaría
  $8.994.000 de ingreso bruto y $4.406.400–$6.534.000 de contribución tras
  kits: cubre la infraestructura B con un excedente de $1,5–3,6 millones para
  soporte y operación.
- En renovaciones (año 2+ sin kits), la contribución se acerca al precio
  completo: **20 planes Familiares** o **59 planes Individuales** cubren el
  escenario B en ingresos brutos (7 cuentas Empresariales de 20 colaboradores
  lo cubren con o sin kits, porque el plan no incluye kit).

## 5. Supuestos, riesgos y sensibilidad

| Variable | Supuesto base | Sensibilidad | Mitigación |
| --- | --- | --- | --- |
| TRM | $3.419,64 | +20 % → escenario C ($3.508.263/año) | Reserva del excedente; revisión trimestral. |
| Cómputo Supabase | Micro (A) / Small (B) | Medium (+$45/mes neto) → +$1.846.606/año | Aún dentro del presupuesto del proyecto ($4,95 M). |
| Tráfico Vercel | < 1 TB y < 1 M peticiones CDN/mes | +$20/mes por tramo Flat Rate CDN | CDN incluido en plan Pro; monitorear uso. |
| Correo | Free (A) / Pro 50k (B) | +$15/mes (100k correos) | Resend Pro cubre ~25k registros/mes. |
| Costo de kit | $20.500–$38.230 | +20 % en llavero → margen Individual ~15 % | Cotizar por volumen (200+ uds.), agrupar envíos por ciudad. |
| Pasarela de pagos | Deshabilitada | 3,45 % por transacción | Precio de renovación o recargo; activar solo con contrato. |
| Dominio | $14,93/año | Renovación promocional a precio normal | Ya se usa precio de renovación conservador. |

## 6. Recomendaciones de precios y operación

1. **Mantener la grilla publicada**: Gratis, Individual $49.900, Familiar
   $149.900, Empresarial desde $480.000 (20 × $24.000). Cubre la
   infraestructura con muy pocos suscriptores.
2. **No incluir kits físicos en el plan Empresarial a $24.000/persona**; si el
   cliente los requiere, cotizarlos como ítem separado o llevar el precio por
   persona hacia $39.000.
3. **Negociar producción por volumen** (200+ unidades) y **envíos agrupados**
   por ciudad para llevar el costo por kit hacia el rango bajo ($20.500).
4. **Revisar el precio de Individual** al renovar (año 2) o si el costo del kit
   supera $30.000: el margen es positivo pero estrecho.
5. **Asignar el excedente de E5** ($2,0–3,0 millones/año) como reserva para
   TRM, impuestos, picos de tráfico y correo transaccional.
6. **Cuando se habilite la pasarela**, cubrir la comisión (~3,45 %) dentro del
   precio o como recargo informado; hoy el checkout muestra un stub de marca.

## 7. Fuentes consultadas (30-dic-2026)

- Supabase Pricing — https://supabase.com/pricing
- Supabase Billing / Compute credits — https://supabase.com/docs/guides/platform/billing-on-supabase · https://supabase.com/docs/guides/platform/manage-your-usage/compute
- Vercel Pro Plan — https://vercel.com/docs/accounts/plans/pro
- Vercel Flat Rate CDN — https://vercel.com/docs/pricing/flat-rate-cdn
- Resend Pricing / Quotas — https://resend.com/docs/knowledge-base/what-is-resend-pricing · https://resend.com/docs/knowledge-base/account-quotas-and-limits
- TRM 30-dic-2026 — https://dolarencolombia.co/trm/2026-12-30
- Registradores de dominio — https://www.registrarprices.com (comparativa Cloudflare, Porkbun, Spaceship)
- Llaveros grabados — https://markmelo.com
- Tarjetas PVC — https://vizualink.co/carnets-en-pvc
- Tarifas de envío — https://www.envios.com.co/blog/cuanto-cuesta-un-envio-en-una-agencia-de-envios-en-colombia

Los valores, escenarios y cálculos reproducibles están en
[`E5-costos.csv`](E5-costos.csv).
