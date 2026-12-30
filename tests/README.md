# InfoVial — Pruebas locales

Dos suites sin dependencia de servicios en la nube:

| Script | Archivo | Qué verifica | Requisitos |
| --- | --- | --- | --- |
| `npm run test:db` | `db.test.mjs` | Aplica las 3 migraciones reales en PGlite (Postgres en WASM) con un `auth.users` simulado y prueba `anon`, `authenticated` y admin: RLS, RPC, límites de plan, aislamiento entre cuentas, tokens, kits del piloto. **23 pruebas.** | Node 20+ |
| `npm run test:ui` | `ui.test.mjs` | Sirve `public/` con rewrites y CSP de producción; intercepta `supabase-config.js` con un mock en memoria del cliente Supabase y prueba en Chrome real: stub `/checkout`, `/planes`, dashboard multipérfil, mascotas, QR de marca, edición, límites, errores DB, rotación/borrado, cuenta, activación de registro, admin (métricas, planes, kits, CSV) y página SOS pública. **15 pruebas.** | `playwright-core` + Chrome o Edge instalado |

## Ejecutar

```powershell
cd tests
npm install
npm run test:db
npm run test:ui
```

- `test:ui` busca Chrome/Edge en rutas estándar de Windows. Si tu navegador
  está en otra ruta, define `CHROME_PATH`:

  ```powershell
  $env:CHROME_PATH = 'C:\ruta\a\chrome.exe'; npm run test:ui
  ```

- Las fuentes de Google se abortan en la prueba (no se requiere internet).
- Los archivos descargados por la prueba de CSV se leen desde la carpeta
  temporal de Playwright y se eliminan al cerrar el contexto.

## Qué NO cubren

- No reemplazan la verificación contra un proyecto Supabase real (las RPC y RLS
  se prueban con el motor Postgres de PGlite y con el mock del cliente).
- No miden rendimiento real de red; el perfil público se verificó
  estructuralmente (una sola RPC, demo local, caché de 24 h).
- No incluyen pagos: `/checkout` se prueba como stub 404 de marca.

Ver `docs/E1-diagnostico-y-qa.md` §4 para el detalle de cobertura y evidencia.
