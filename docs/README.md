# InfoVial — Entregables E1–E5 (documentación de soporte)

Este directorio reúne la documentación técnica y financiera que acompaña a los
cinco entregables del proyecto **Fortalecimiento Operativo y Escalamiento
Institucional** (Fundación Campoazul). El código correspondiente vive en la rama
`feat/e1-e5-commercial-platform` y se verifica con `tests/db.test.mjs` y
`tests/ui.test.mjs`.

> **Alcance:** esta documentación cubre la parte de desarrollo y estructuración
> técnica/financiera. No sustituye la firma de actas, la asesoría jurídica, la
> fabricación de kits, el envío físico ni los desembolsos, que son
> responsabilidad de InfoVial / Fundación Campoazul.

## Índice

| Entregable | Documento | Estado de la parte técnica |
| --- | --- | --- |
| E1 — Estabilización técnica y marco legal | [E1-diagnostico-y-qa.md](E1-diagnostico-y-qa.md) | Implementado y verificado en local. Backend productivo caído: requiere recrear Supabase y desplegar. Revisión legal pendiente de abogado. |
| E2 — Infraestructura comercial y perfiles | [E2-plataforma-comercial.md](E2-plataforma-comercial.md) | Implementado y verificado en local. Pagos en línea deshabilitados a propósito (ruta `/checkout` → 404 de marca). |
| E3 — Validación física en campo | [E3-piloto-qr.md](E3-piloto-qr.md) | Software del piloto listo (registro de kits, métricas, exportación). La fabricación y los envíos de los 200 kits no se ejecutaron. |
| E4 — Documentación institucional | [E4-informe-final-plantilla.md](E4-informe-final-plantilla.md) | Plantilla y método de cálculo listos. Sin métricas inventadas: se llenan cuando existan datos reales del piloto. |
| E5 — Retención de infraestructura TI | [E5-modelo-costos.md](E5-modelo-costos.md) · [E5-costos.csv](E5-costos.csv) | Modelo de costos con precios reales verificados (30-dic-2026, TRM $3.419,64). |

## Resumen de estado

**Listo y probado en local**

- Migraciones SQL (esquema base, endurecimiento de seguridad y plataforma
  comercial) aplicadas y verificadas en PGlite: **23/23 pruebas**.
- Frontend estático (`public/`) verificado en Chrome real con Playwright:
  **15/15 pruebas** (planes, 404 de pagos, dashboard multipérfil, mascotas, QR
  de marca, rotación de token, admin, CSV, página SOS pública).
- Documentación E1–E5, README, SECURITY y CHANGELOG.

**Pendiente de terceros o del propietario**

1. **Recrear el proyecto de Supabase** (el actual `qrhrjtuifgukemkqwhar` no
   resuelve: NXDOMAIN), aplicar las tres migraciones en orden, reemplazar
   `SUPABASE_URL` y `SUPABASE_ANON_KEY` en `public/js/supabase-config.js` y
   volver a desplegar en Vercel. Sin esto, registro, login y dashboard siguen
   en "servicio no disponible" en producción.
2. **Revisión legal** de los documentos de Ley 1581 (datos de salud, menores,
   empleados en relación laboral) por un abogado competente. Los textos están
   redactados, pero este equipo no puede certificar cumplimiento legal.
3. **Fabricación y envío de los 200 kits** (E3): presupuesto y seguimiento en
   la plataforma; la producción física la ejecuta InfoVial.
4. **Métricas del piloto (E4)**: se generan con datos reales desde el panel
   admin y las exportaciones CSV; no se deben inventar.

## Reproducir la verificación

```powershell
cd tests
npm install          # solo la primera vez (PGlite + playwright-core)
npm run test:db      # 23/23
npm run test:ui      # 15/15 (requiere Chrome o Edge instalado; o CHROME_PATH)
```

## Cómo leer el código

- `public/` — sitio estático sin paso de compilación (HTML/CSS/JS plano).
- `supabase/migrations/` — se aplican en orden por nombre de archivo.
- `tests/` — pruebas de base de datos (PGlite) y de interfaz (Playwright).
- `vercel.json` / `netlify.toml` — rewrites y cabeceras (CSP, HSTS, etc.).
