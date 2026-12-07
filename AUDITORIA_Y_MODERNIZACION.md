# Auditoría integral y plan de modernización — Nexo (Inventario)

> **Alcance de esta ejecución: Etapas 1–5 únicamente** (inspección, auditoría técnica y de
> seguridad, informe de hallazgos, propuesta de arquitectura/tecnologías y plan de rediseño
> visual). **No se modificó código de aplicación ni datos reales.** Todas las pruebas de
> explotación se ejecutaron sobre una copia aislada en `/tmp/opencode/` (puerto 8799, datos
> semilla de ejemplo). `data/inventory.json` conserva su fecha de modificación anterior a la
> auditoría (ver §8). Este documento sustituye a un borrador previo del mismo día que quedó
> truncado; el trabajo en curso sin confirmar (landing page) se preservó intacto.
>
> Fecha de auditoría: 2026-12-06 · Repositorio: 1 commit (`feat: add inventory management system`)
> + modificaciones sin confirmar en `index.html`/`src/main.tsx` y archivos sin trackear
> (`src/LandingPage.tsx`, `src/landing.css`, `ACERCA-DEL-SISTEMA.md`).
>
> **Estado de implementación: ninguna tecnología nueva implementada aún.** Las secciones de
> "implementado/resultados" de la Fase 8 se completarán tras la autorización (Etapa 6).

---

## 0. Veredicto ejecutivo

Nexo es una aplicación pequeña y legible (7 archivos propios de código, ~600 líneas de
TS/TSX/JS/MJS) con una interfaz ya cuidada visualmente. El problema **no es el frontend: es el
perímetro**. La API (`server.mjs`) **no tiene ningún mecanismo de autenticación ni autorización**:
cualquier persona o proceso que alcance el puerto puede leer la base de datos completa (incluidos
correos y teléfonos de usuarios y proveedores), crear registros falsos, suplantar a cualquier
usuario en los movimientos y **vaciar el stock** de cualquier producto. Lo comprobamos en una
copia aislada (ver §2.1).

La segunda conclusión es de integridad: todo el estado vive en un único archivo JSON reescrito
completo en cada operación, sin validación de esquema en servidor y con una ventana de
concurrencia que **pierde actualizaciones** (demostrado: dos entradas simultáneas de +10 sumaron
solo +10).

La buena noticia: no hay secretos que rotar (ninguna API key, token ni contraseña en código,
historial de Git ni bundle — §2.4), el stack actual (React 19 + TypeScript estricto + Vite 8)
es moderno y **no hace falta reescribir el frontend**. La modernización recomendada es
incremental: primero autenticación + validación + errores seguros sobre la API actual, después
migración del JSON a PostgreSQL con API modular en TypeScript, y rediseño visual por fases sin
eliminar funcionalidad.

> Calibración honesta: por defecto la API escucha solo en `127.0.0.1`, lo que limita la
> exposición a procesos/usuarios locales. En cuanto se publique en LAN, se use
> `API_HOST=0.0.0.0`, un túnel o un hosting, los hallazgos críticos pasan a ser compromiso total
> e inmediato. Deben tratarse como críticos **antes** de cualquier exposición de red.

**Decisión requerida antes de implementar:** dónde se desplegará (este PC en `127.0.0.1`, una LAN
interna o un servidor/cloud) y cuántos usuarios concurrentes habrá. La gravedad de los hallazgos
y la elección SQLite/PostgreSQL dependen de eso (ver §7).

---

## 1. Etapa 1 — Inspección: estado real del sistema

### 1.1 Estructura y stack

| Pieza | Tecnología | Versión instalada (lockfile) |
|---|---|---|
| Frontend | React + ReactDOM, TypeScript (`strict: true`), Vite | React 19.2.8 · TS 7.0.2 · Vite 8.2.2 |
| Plugin React | `@vitejs/plugin-react` | 6.1.1 |
| Backend | Node.js `node:http` a mano, sin framework (`server.mjs`, 87 líneas) | Node v22.22.1 (entorno) |
| Persistencia | Archivo único `data/inventory.json` (lectura/escritura síncrona, renombre atómico) | — |
| Escáner | `@zxing/browser` (cámara) + entrada manual / lector USB-BT | 0.2.1 |
| QR / código de barras | `qrcode`, `jsbarcode` | 1.5.4 / 3.12.3 |
| Excel (cliente) | `xlsx` (SheetJS) — solo **escribe** libros, nunca lee archivos | 0.18.5 |
| Iconos | `lucide-react` | 1.41.0 |
| CSS | Dos archivos minificados a mano (~37 KB), variables en `:root`, fuentes Google (`@import`) | — |

Archivos propios: `index.html`, `vite.config.ts`, `server.mjs`, `src/{main,App,LandingPage}.tsx`,
`src/api.ts`, `src/{index,landing}.css`, `data/inventory.json` (gitignorado). Sin tests, sin
lint, sin CI, sin Dockerfile, sin `.env.example`, sin `engines`/`.nvmrc`.
`ACERCA-DEL-SISTEMA.md` hace las veces de README.

⚠️ **Reproducibilidad:** en `package.json`, `react`, `vite`, `lucide-react`,
`@vitejs/plugin-react` y TypeScript están como `"latest"`; además `@types/*` y el plugin de Vite
y Vite mismo están en `dependencies` en vez de `devDependencies`. Hoy el lockfile fija versiones
sanas, pero cualquier instalación sin lockfile (o un `npm update`) salta de major sin revisión.

### 1.2 Arquitectura y flujo de datos

```
Navegador ──► Vite dev (5173, proxy /api) ──► node:http API (8787, 127.0.0.1 por defecto)
  LandingPage (/) · App panel (/panel, sin router: decisión por pathname en main.tsx)
  localStorage: no se usa · cookies/sesión/token: no existen
API ──► readDb() lee TODO el JSON en cada request
     ──► writeDb() reescribe TODO el JSON (tmp + rename atómico, modo 0600)
Sin servidor de producción: server.mjs NO sirve dist/; no hay nginx/pm2/systemd/Docker.
`npm run preview` tampoco proxya /api (el proxy está solo en el server de desarrollo de Vite).
```

Ruta estática directa a `/panel` depende del fallback SPA del servidor que sirva `dist/`
(Vite dev lo hace; un hosting estático deberá configurarlo).

**Datos** (6 colecciones, sin claves foráneas ni unicidad): `products` (14 campos: código,
nombre, categoría como texto, stock, mínimo, ubicación, dependencia como texto, marca, unidad,
costo, barcode…), `users` (directorio: nombre, usuario, correo, teléfono, rol como *texto*,
dependencia), `dependencies`, `categories`, `suppliers`, `movements` (historial con `user` como
texto libre). Estado actual: 5 productos, 1 usuario/proveedor, 4 dependencias, 3 categorías,
0 movimientos — datos de ejemplo, aparentemente no productivos. Los `users` **no son cuentas**:
no hay login, contraseñas ni sesiones; el «rol» es un dato decorativo.

### 1.3 Cobertura funcional real

- **Crear + leer, nada más:** la API solo expone `GET /api/health`, `GET /api/bootstrap`
  (todo el DB) y `POST /api/products|entities|movements`. No hay editar/eliminar/desactivar.
- Módulos con vista vacía («este módulo está listo para…»): Entradas, Salidas, Transferencias,
  Movimientos y Configuración — el botón sí abre el escáner según el caso, pero no hay listado
  propio de movimientos fuera de Reportes/Dashboard.
- Controles decorativos sin función: filtros y buscadores de tabla (`ModuleView`/`EntityModule`
  no están conectados al estado), paginación fija («1–N de **248**», 25 páginas), atajo ⌘K,
  campana de notificaciones, selector de workspace, pestañas Entrada/Salida/Transferencia del
  escáner (no cambian el modo), fechas de Reportes (fijas a 2026-09), menú «⋯» de filas.
- Métricas inventadas: contador 248 en la barra lateral y en la landing, tendencias `+12.5 %`,
  gráfico de flujo (barras hardcodeadas) y «productos con mayor movimiento» con porcentajes
  fijos. Las tarjetas del Dashboard sí usan conteos reales, mezclados con textos fijos.
- Datos semilla **duplicados en 3 sitios** (servidor, `App.tsx`, landing) y divergentes: p. ej.
  un producto referencia la dependencia «Recursos Humanos» y la categoría «Mantenimiento», que
  no existen en las colecciones semilla correspondientes.
- **Bug confirmado:** al crear un producto, el frontend genera `id = Date.now()`, descarta la
  respuesta del servidor (que asigna su propio id secuencial) y guarda el suyo. Un movimiento
  posterior sobre ese producto recién creado busca el id del cliente en el servidor y devuelve
  404. El escáner solo funciona tras recargar (bootstrap).
- El toast siempre añade «Los cambios se guardaron correctamente», incluso en errores/avisos.

### 1.4 Lo que ya está bien (no rehacer)

CORS por lista blanca de orígenes · límite de cuerpo 64 KB · rate limit 120/min por IP ·
cabeceras API (`nosniff`, CSP `default-src 'none'`, `no-referrer`, `no-store`) · bind por
defecto a `127.0.0.1` · escritura atómica con permisos `0600` en el archivo de datos ·
validación de movimientos (cantidad finita, rangos, tipo, stock suficiente) · sin
`dangerouslySetInnerHTML` (React escapa) · `.gitignore` correcto para `.env` y datos ·
TypeScript estricto sin errores (`tsc --noEmit` limpio, verificado).

---

## 2. Etapa 2 — Auditoría de seguridad (OWASP)

**Verificación ejecutada** (copia aislada, puerto 8799): TypeScript limpio · `npm audit` ·
escaneo de secretos en árbol, historial e historial de Git · pruebas sin autenticación, de
asignación masiva, de concurrencia, de errores y de origen CORS. **Ningún secreto real fue
impreso** en esta auditoría; el escaneo solo reporta patrón + archivo:línea.

### 2.1 CRÍTICO

| # | Hallazgo | Evidencia (reproducido el 2026-12-06) |
|---|---|---|
| C1 | **Sin autenticación ni autorización (OWASP A01 Broken Access Control / A07).** `GET /api/bootstrap` entrega todo el DB (correos/teléfonos incluidos) y los tres `POST` aceptan escritura sin identidad. Probado: sin credenciales, una salida vació el stock 48→0 y quedó atribuida a un usuario inventado por el cliente. El campo `user` es texto libre suplantable (el frontend hardcodea «Juan Delgado»). | `server.mjs:58-81`, `src/App.tsx:112` |
| C2 | **Asignación masiva sin validación en servidor (A03/A08).** `createProduct`/`createEntity` propagan `{...input}`: probado persistir en el DB cantidad −999, costo −100 y campos arbitrarios (`isAdmin`, `passwordHash`). `entities` ni siquiera exige `record` → el error interno se devuelve al cliente (ver A4). | `server.mjs:60-68,83` |
| C3 | **Pérdida de integridad por concurrencia (A08).** Se lee el DB completo *antes* de `await body()` y luego se reescribe entero: dos entradas simultáneas (+10 c/u, una con body lento) dejaron el stock en +10 en vez de +20, perdiendo una actualización y su registro. Riesgo real con dos operarios escaneando a la vez. | `server.mjs:55,62,67,80` |

### 2.2 ALTO

| # | Hallazgo (OWASP) |
|---|---|
| A1 | **Sin ruta de producción segura (A05):** HTTP en claro, `server.mjs` no sirve el frontend, no hay proxy/TLS/HSTS ni cabeceras para el HTML. Tal como está, «desplegar» = exponer la API sin auth por HTTP o usar Vite preview (que pierde la API). |
| A2 | **JSON como base de datos (A04):** sin esquema, transacciones, FK, unicidad (códigos duplicables), índices ni **copias de seguridad**. Un JSON corrupto deja toda la API devolviendo 400; no hay recuperación. E/S síncrona por request bloquea el bucle de eventos al crecer el archivo. |
| A3 | **Sin observabilidad ni auditoría (A09):** único log es el arranque. Sin logs de acceso/errores, sin registro de intentos, sin monitorización. El único «historial» (movimientos) es falsificable (C1). |
| A4 | **Fuga de errores internos (A05):** el `catch` devuelve `error.message` (probado: *«Cannot read properties of undefined (reading 'createdAt')»*). Debe mapear a errores genéricos con detalle solo en log. |
| A5 | **Dependencias vulnerables (A06):** `npm audit` → 3 altos. `xlsx@0.18.5` (prototype pollution / ReDoS conocidos, **sin fix en npm**) — riesgo hoy bajo porque solo *escribe* con datos propios, pero queda en el bundle; `vite@8.2.2`/`source-map-js` vía cadena de dev (fix disponible: vite 8.4.1). Sumado a los `"latest"` de §1.1. |
| A6 | **Rate limit mejorable:** `Map` en memoria sin expiración de IPs inactivas (crecimiento ilimitado), sin `Retry-After`, `OPTIONS` lo salta y tras un proxy la IP sería la del proxy. Correcto como primera capa, insuficiente como control. |
| A7 | **Bug de identidad en creación de productos** (§1.3): movimientos sobre productos nuevos → 404 hasta recargar. Funcional, pero mina la confianza en el registro. |

### 2.3 MEDIO

| # | Hallazgo |
|---|---|
| M1 | **Sobre-exposición por diseño (A01):** `bootstrap` descarga las 6 colecciones enteras a cualquier cliente (sin auth hoy; sin paginación ni filtrado de campos mañana). Viola minimización aunque exista login. |
| M2 | **CSRF incompleto (A01):** hoy lo mitigan la lista CORS y el preflight JSON, pero no hay token ni cookie `SameSite` — al añadir sesión por cookie habrá que añadir CSRF token + mantener el `Origin` check (ya existe la mitad). El `Content-Type` tampoco se verifica en servidor (un POST `text/plain` con JSON se procesa igual). |
| M3 | **Escáner frágil:** `startCamera()` sin `try/catch` (permiso denegado = rechazo no manejado, sin mensaje al usuario); la cola continua ignora fallos parciales al confirmar. |
| M4 | **Sin red de seguridad de ingeniería (A04):** 0 tests, 0 lint, 0 CI; `src/api.ts` tipa todo como `any`; `server.mjs` sin tipos. Cualquier refactor va sin paracaídas. |
| M5 | **Incoherencias de datos:** semillas divergentes (§1.3), `Ajuste` no altera stock (es un no-op engañoso), `MOV-${Date.now()}` puede colisionar, la exportación Excel parte fechas ISO con `split(', ')` (columna Hora vacía con el formato actual ISO). |

### 2.4 BAJO y controles revisados sin hallazgo

**BAJO:** **B1** Bundle único de 1,1 MB (310 KB gzip): `xlsx`+ZXing+QR cargan también en la
landing; ambos CSS siempre. Sin code-splitting. **B2** Fuentes de Google vía `@import`:
dependencia externa (fuga de IP del visitante al tercero, bloqueo de render). Autoalojar.
**B3** Accesibilidad: sin `:focus-visible`, sin `prefers-reduced-motion`, modales sin
`role="dialog"`/Escape/trampa de foco, tablas con `div`s, botones-icono sin `aria-label`.
Contraste medido sobre blanco: `--muted #7b879b` = **3,63:1** y textos `#9aa5b5`/`#8e9aaa` =
**2,49–2,86:1** → no alcanzan AA (4,5:1) para texto pequeño. **B4** Identidad hardcodeada
(«Juan Delgado», «Acme Corp.», «Buenos días») y permisos `664` (grupo escribible) en el árbol.

**Sin hallazgo:** SQLi N/A (no hay SQL) · XSS almacenado no reproducido (React escapa; sin HTML
crudo) · SSRF N/A (sin fetch saliente en servidor) · **secretos: ninguno** en árbol, historial
de Git ni bundle (0 coincidencias para patrones de API keys, claves privadas, Bearer, JWT;
solo `CORS_ORIGINS`, `API_HOST`, `API_PORT`, no sensibles) · IDOR: ids predecibles pero
irrelevante sin autenticación — pasará a importar tras C1, con autorización por endpoint.

**Variables de entorno actuales (completas):** `CORS_ORIGINS`, `API_HOST`, `API_PORT` — ninguna
sensible. No existe `.env` en el árbol. **Integraciones externas:** solo Google Fonts (CSS);
el escáner usa la cámara local; no hay APIs de terceros ni credenciales que proteger hoy.

---

## 3. Etapa 3 — Informe: prioridades consolidadas

### CRÍTICO — antes de cualquier exposición de red
C1 Sin autenticación/autorización y robo de identidad en movimientos · C2 Asignación masiva sin
validación · C3 Pérdida de actualizaciones por concurrencia.

### ALTO — arquitectura, seguridad o rendimiento importantes
A1 Sin despliegue de producción seguro (TLS/proxy/headers) · A2 JSON sin esquema ni backups ·
A3 Sin logs ni auditoría · A4 Errores internos al cliente · A5 Dependencias vulnerables +
versiones `latest` · A6 Rate limit provisional · A7 Bug de id en alta de productos.

### MEDIO — mejoras técnicas y funcionales
M1 Minimización de datos en `bootstrap` · M2 CSRF al introducir sesiones · M3 Escáner con manejo
de errores · M4 Tests/lint/CI y tipos API↔UI · M5 Coherencia de semillas y ajustes de dominio
(`Ajuste`, ids de movimiento, fechas en Excel) · métricas/controls decorativos (§1.3).

### BAJO — estéticas y optimización secundaria
B1 Code-splitting y peso del bundle · B2 Fuentes autoalojadas · B3 Accesibilidad y contraste ·
B4 Identidad hardcodeada y permisos de archivo.

---

## 4. Etapa 4 — Arquitectura y tecnologías propuestas (justificadas)

Principio: **evolucionar, no reescribir.** El equipo ya trabaja en Node/TypeScript/React;
cambiar de lenguaje/plataforma (Laravel, FastAPI) triplicaría coste sin ventaja para un CRUD de
inventario. Se descartan también la sobre-ingeniería (Kubernetes, microservicios, Redis, Kafka)
para esta escala.

| Capa | Propuesta | Justificación |
|---|---|---|
| Frontend | **Mantener React 19 + TS + Vite.** Rutas con `react-router` (o mantener `/` y `/panel` con lazy), dividir `App.tsx` en features/componentes, tipos compartidos API↔UI, fijar versiones. | Ya moderno y funcionando; el problema es un monolito de 275 líneas densas, no el framework. Next.js solo aportaría SSR innecesario (app interna tras login). |
| Estilos | **Mantener CSS con design-tokens** (evolucionar las variables `:root` actuales a un sistema de diseño, §5). Tailwind solo si el equipo lo prefiere asumiendo reescribir 37 KB. | Existe una base coherente; migrar a Tailwind es churn sin beneficio funcional. |
| Backend | **Node + TypeScript modular** (Fastify recomendado; NestJS como alternativa si se quiere convención estricta). Validación Zod en *todos* los endpoints, errores RFC 7807, logs estructurados (pino). Fase previa: endurecer `server.mjs` actual sin cambiar stack. | Fastify: rápido, tipado, guardias/middleware maduros, curva suave desde `node:http`. NestJS: más estructura para equipos grandes; aquí sobra. |
| Base de datos | **PostgreSQL + Drizzle ORM** (migraciones versionadas). FKs `product→category/dependency/supplier`, `UNIQUE(code, barcode, username)`, `CHECK(quantity>=0)`, índices en código/barra/estado/dependencia y en `movements(product_id, date)`. | Integridad transaccional (resuelve C3), consultas y paginación reales. SQLite+PK en el mismo host es alternativa válida **solo** si el despliegue queda en una máquina local — decisión §7. MySQL descartado: sin ventaja frente a PG aquí. |
| Auth | **Sesión con cookie `HttpOnly; Secure; SameSite=Lax` + CSRF token** tras login; contraseñas Argon2id; roles RBAC (Administrador/Supervisor/Operador/Consulta — los que el modelo ya nombra) con matriz por endpoint. Si la organización ya tiene IdP (Microsoft 365/Google/Keycloak), OIDC en vez de cuentas propias. | La sesión servidor es revocable y evita tokens en JS (nada que robar desde el navegador). JWT en `localStorage` queda descartado (legible por cualquier XSS). |
| Secretos | Variables solo en servidor (`.env` gitignorado ya existe; crear `.env.example` sin valores). **Sin Vault/Secrets Manager** hasta desplegar en cloud: allí, el almacén de secretos de la plataforma con permisos mínimos y rotación documentada. | Hoy no hay secretos; añadir Vault sería complejidad sin superficie que proteger. |
| Excel | Sustituir `xlsx` por **exceljs** importado dinámicamente (o generación en servidor si se centralizan reportes). | Elimina los 2 advisories altos sin fix y saca su peso del bundle inicial. |
| Infra | **Docker Compose**: app + PostgreSQL + reverse proxy (Caddy con TLS automático o Nginx) en un solo origen (adiós CORS en prod). Copias `pg_dump` programadas y cifradas **con simulacro de restauración**. Cloudflare/WAF solo si se expone a Internet. | Reproducible, TLS moderno, y un único punto de entrada. |
| Calidad | Tests (Vitest + pruebas de API; Playwright humo), ESLint, CI (tipos+tests+`npm audit`+build+escaneo de secretos), fijar versiones (nada de `latest`) y `engines` Node ≥20. | Cierra M4/A5 y hace verificable cada etapa. |
| Observabilidad | Logs estructurados + Sentry (errores) desde el día 1 de prod; Prometheus/Grafana solo cuando exista explotación que los mire. | Proporcionado a la escala. |
| Rendimiento | Endpoints paginados en vez de `bootstrap` total; lazy-load de `xlsx`/ZXing/QR por ruta; caché de estáticos inmutable + gzip/brotli en el proxy; índices §DB; consultas de dashboard agregadas en SQL, no en cliente. | Ataca B1/M1 y el crecimiento lineal del JSON (A2) sin rediseñar de más. |

### Estrategia de secretos y API (objetivo, Etapa 6)
1. Ningún secreto en frontend ni en `dist/` (verificable con escaneo en CI).
2. Credenciales solo en entorno servidor; principio de mínimo privilegio por servicio.
3. Rotación documentada (aún sin secretos: procedimiento listo para cuando haya IdP/SMTP/cloud).
4. Nunca registrar secretos ni cuerpos completos en logs; `user` de movimientos pasa a ser la
   identidad de sesión (FK), inmutable y no suplantable.
5. Rate limit por IP+usuario con store compartido si hay >1 instancia; cabeceras `Retry-After`.

### Plan de migración (Etapa 6, tras autorización) — por fases verificables
0. **Respaldo** de `data/inventory.json` + copia del repo; congelar formato. Confirmar el trabajo
   en curso (landing) antes de tocar nada.
1. **Perímetro sobre lo actual:** validación servidor (Zod o esquemas manuales equivalentes),
   errores seguros, `Content-Type`, sesión+roles, fixes A6/A7/M3/M5. Verificable sin tocar datos.
2. **Base de datos:** esquema PG (o SQLite según §7), script de migración JSON→BD con validación
   (conteos, sumas de stock, FK huérfanas detectadas: «Recursos Humanos»/«Mantenimiento»),
   doble lectura temporal y rollback documentado.
3. **API modular TS** consumiendo la BD, frontend apuntando a la nueva API (mismos endpoints
   públicos donde sea posible), endpoints paginados.
4. **Infra:** Docker Compose + proxy TLS + backups; un solo origen.
5. **Rediseño visual por fases** (§5), sin eliminar funcionalidad (§5.4).
Cada fase termina con: backup previo, pruebas de regresión (Fase 6 de la auditoría original) y
registro de archivos modificados. Si aparece riesgo de pérdida de datos: parar y pedir autorización.

---

## 5. Etapa 5 — Plan de rediseño visual completo

### 5.1 Inventario de pantallas (estado actual)
Landing pública (`/`, trabajo en curso) · Panel `/panel`: Dashboard (KPIs, gráfico de flujo,
top productos, movimientos recientes, alertas), Inventario/Productos (tabla), Escáner
(pantalla + modal con cámara/manual/continuo), Categorías, Dependencias, Proveedores, Usuarios
(tablas + formularios modales), Reportes (filtros, KPIs, actividad), Entradas/Salidas/
Transferencias/Movimientos/Configuración (vistas vacías), modales de producto/entidad/QR y toast.

**Fortalezas a conservar:** ya hay lenguaje SaaS (sidebar con grupos, topbar con buscador,
tarjetas, badges de estado, eyebrow + título + acciones), tokens en `:root`, iconografía Lucide
consistente y responsive básico (breakpoints 1100/760 px en panel; 1050/760/380 en landing).

**Debilidades a resolver:** CSS minificado en 2 archivos monolíticos; `App.tsx` único de 275
líneas densas; métricas y gráfico inventados (§1.3); controles que no hacen nada; tablas con
`div`s sin semántica; modales sin accesibilidad; contraste insuficiente (B3); fuentes externas;
identidad hardcodeada; la landing carga el mismo bundle que el panel (1,1 MB).

### 5.2 Dirección visual objetivo
Aspiracional sin copiar: Linear/Stripe/Vercel/Notion = **limpio, denso donde toca, una sola
acción primaria por vista**. Sistema de diseño con tokens verificables:
- **Color:** conservar la familia navy/azul actual, oscureciendo texto secundario a AA
  (p. ej. `--muted` de `#7b879b` (3,63:1) a `#52657f` (5,95:1) sobre blanco — verificado);
  variantes de color para texto (verde/ámbar/rojo) siempre ≥4,5:1; color nunca como único canal
  (badges con texto + icono).
- **Tipografía:** autoalojar Manrope/DM Sans (woff2, subconjunto, `font-display: swap`) o
  migrar a Inter; escala 12/13/14/16/20/24 con pesos 400–800.
- **Espaciado/forma:** escala de 4 px, radio 8/12/16, sombras en 2 niveles, densidad de tabla
  cómoda (y compacta opcional), objetivos táctiles ≥44 px en móvil.
- **Movimiento:** transiciones 120–200 ms solo en hover/foco/modal; respetar
  `prefers-reduced-motion`; estados de carga con skeleton, vacíos honestos y errores con acción.
- **Accesibilidad:** `:focus-visible` en todo lo interactivo, modales con `role="dialog"`,
  Escape y trampa de foco, `<table>` semánticas con `<th scope>`, `aria-label` en iconos-botonera,
  navegación por teclado en sidebar y ⌘K funcional o sin pista falsa.

### 5.3 Layouts por pantalla
- **Landing:** mantener estructura actual (hero + preview + features + about); alinear a tokens,
  preview con datos etiquetados como demo, y fuera del bundle del panel (code-split por ruta).
- **Dashboard:** KPIs calculados de datos reales (sin % inventados); gráfico de flujo desde
  `movements` reales con estado vacío honesto; alertas de stock enlazando a Inventario filtrado.
- **Inventario/Productos y entidades:** tablas semánticas con búsqueda/filtros/orden/paginación
  **reales** (cliente ahora, servidor en Fase 3 de migración), filas accionables (ver/editar
  según rol), conteos verdaderos en paginación.
- **Escáner:** móvil-first; tabs Entrada/Salida/Transferencia que sí cambian el modo; errores de
  cámara comprensibles; cola continua con resumen y confirmación por ítem fallido.
- **Formularios:** etiquetas, ayuda y error por campo; resumen de errores; identidad del usuario
  desde la sesión (nada de «Juan Delgado» fijo); saludo según hora y usuario real.
- **Reportes:** filtros de fecha funcionales sobre datos reales; exportación Excel en servidor o
  lazy en cliente.
- **Responsive:** sidebar colapsable a drawer <1024 px, topbar con búsqueda secundaria, tablas
  con scroll horizontal controlado o tarjetas en <640 px, landing fluida hasta 360 px.

### 5.4 Fases visuales (sin eliminar funcionalidad)
**V1 Higiene (bajo riesgo):** tokens AA, `:focus-visible`, fuentes autoalojadas, `aria-label`s,
semántica de tablas/modales, permisos y `latest` fuera. **V2 Estructura:** dividir `App.tsx` en
features (dashboard/inventory/scanner/entities/reports), layout sidebar/topbar, rutas lazy.
**V3 Componentes:** tablas, formularios, modales, toast y estados (vacíos/carga/error) unificados.
**V4 Datos honestos:** KPIs/gráficos/filtros/paginación reales; retirar o implementar cada control
decorativo de §1.3 (decisión ítem por ítem, nunca borrar función real). **V5 Landing:** tokens y
rendimiento (panel fuera del bundle inicial de la landing).

---

## 6. Riesgo si se expone hoy tal cual (resumen para decidir)

| Escenario | Riesgo |
|---|---|
| Solo `127.0.0.1` en PC del operario | Bajo-medio: cualquier proceso local sin origin puede leer/escribir todo (C1–C2 probados). |
| LAN interna / `API_HOST=0.0.0.0` | **Alto:** lectura total + escritura falsificada sin credenciales; suplantación en movimientos. |
| Internet / túnel / hosting | **Crítico:** compromiso total e inmediato; además HTTP sin cifrar (A1). |
| Datos reales cargados en el JSON | Suma A2: sin backups ni recuperación; una corrupción = pérdida total. |

---

## 7. Decisiones necesarias antes de la Etapa 6 (implementación)

- **D1 — Despliegue:** ¿PC local, LAN interna o servidor/cloud? ¿Exposición a Internet? (Define A1, DB y WAF.)
- **D2 — Usuarios:** ¿cuántas personas, roles reales y concurrencia simultánea? ¿Existe IdP corporativo (OIDC) o cuentas propias?
- **D3 — Base de datos:** ¿PostgreSQL (recomendado si hay servidor/LAN) o SQLite (solo host local único)?
- **D4 — Datos:** ¿el JSON actual es solo ejemplo o hay datos productivos en otra copia? ¿Se autoriza el script de migración con validación de huérfanos (§4.2)?
- **D5 — Trabajo en curso:** ¿autorizas conservar/commitear la landing (`/`) y `ACERCA-DEL-SISTEMA.md` tal cual, o se ajusta dentro del rediseño V5?
- **D6 — Alcance visual:** ¿se aprueba la dirección §5.2 (tokens AA, tablas semánticas, datos honestos) y el orden V1→V5?

---

## 8. Verificación de esta auditoría (Etapas 1–5)

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` (copia aislada) | ✅ Sin errores |
| `npm audit` | 3 altos: `xlsx` (sin fix), `vite`/`source-map-js` (fix: vite 8.4.1) |
| Escaneo de secretos (árbol + `git log --all -p` + `dist/`) | ✅ 0 API keys, claves privadas, Bearer ni JWT |
| Explotación en copia aislada (8799) | ✅ C1 (bootstrap + vaciado con identidad inventada), C2 (−999 / campos arbitrarios persistidos), C3 (+10 de +20 por concurrencia), A4 (error interno expuesto) reproducidos |
| CORS origen no permitido | ✅ 403 (control existente correcto) |
| Bundle `dist/` | 1,1 MB JS (310 KB gzip), un solo chunk landing+panel |
| Contraste (sobre blanco) | `--muted` 3,63:1; grises 2,49–2,86:1 (no AA) |
| Datos reales | `data/inventory.json` intacto (mtime anterior a la auditoría); conteos: 5/1/4/3/1/0 |
| Código modificado en esta ejecución | **Ninguno.** Solo este documento. Git: se preservan cambios sin confirmar preexistentes |

## 9. Apéndice — rutas, entorno y modelo (sin valores sensibles)

- **Rutas API:** `GET /api/health` · `GET /api/bootstrap` · `POST /api/products` ·
  `POST /api/entities` (`users|dependencies|categories|suppliers`) · `POST /api/movements`
  (Entrada/Salida/Transferencia/Ajuste). Sin autenticación en ninguna.
- **Variables de entorno actuales:** `API_HOST` (def. `127.0.0.1`), `API_PORT` (def. 8787),
  `CORS_ORIGINS` (def. localhost:5173). **Futuras (Etapa 6, sin valores hasta autorizar):**
  `DATABASE_URL`, secreto de sesión, credenciales IdP si aplica — solo en servidor, con
  `.env.example` vacío de valores.
- **Instalación/despliegue actual:** `npm install` → `npm run dev:full` (Vite 5173 + API 8787).
  No hay despliegue de producción definido (ver A1).
- **Modelo de datos actual:** ver §1.2 (campos por colección; sin FK ni unicidad).

---
*Etapas 6 (implementación), 7 (pruebas) y 8 (documentación final de lo implementado) quedan
pendientes de tu autorización y de las decisiones D1–D6. Este informe no declara corregida
ninguna vulnerabilidad: todas siguen presentes en el código hasta que se implementen y se
verifiquen.*

---

## 10. Decisiones tomadas y avance de la Etapa A (2026-12-06)

**Decisiones del propietario:** Supabase para los registros y Firebase para la autenticación;
~100 usuarios estimados; empresa **Vendors, S.A.**, dominio `vendedores.site` (sin IdP corporativo
previo: las cuentas nacerán en Firebase); datos actuales = **ejemplo** (migración sin riesgo
de datos productivos); **Etapa A aprobada** e iniciada.

**Ajuste a la propuesta §4:** la autenticación será Firebase Auth. El servidor verifica el ID
token (RS256 contra el JWKS público de Google) con solo `FIREBASE_PROJECT_ID` —sin necesidad de
cuenta de servicio para verificar—, roles por claim `nexo_role`
(Administrador/Supervisor/Operador/Consulta, menor privilegio por defecto) y primera cuenta
administradora vía `FIREBASE_BOOTSTRAP_ADMIN_EMAIL`. El frontend guardará el token solo en
memoria (`setAuthTokenProvider` en `src/api.ts`), nunca en `localStorage`.
Para la Etapa B se propone que el navegador **no** hable directo con Supabase: la API verificará
Firebase y usará la clave de servicio de Supabase solo en servidor (RLS denegando acceso anónimo
directo como segunda capa). A confirmar al iniciar la Etapa B junto con el alta de usuarios.

### Etapa A implementada en esta ejecución

| Cambio | Detalle |
|---|---|
| `server.mjs` (reescrito) | Auth Firebase + RBAC por endpoint; validación con listas blancas en productos/entidades/movimientos; `Content-Type: application/json` obligatorio (415); errores genéricos sin filtrar internos (500 al cliente, detalle en log); unicidad de código/usuario/correo (409); identidad de movimientos desde el token; lectura del DB **después** del body (cierra C3 en un proceso); rate-limit con limpieza de IPs y `Retry-After`; `Authorization` en CORS; modo local sin login solo con `ALLOW_UNAUTHENTICATED_LOCAL=1` + host loopback; sin configuración → rutas protegidas 503 (fail-closed), `health` público |
| `src/api.ts` | Proveedor de token en memoria → cabecera `Authorization: Bearer …` |
| `src/App.tsx` | Alta de producto usa la respuesta del servidor (**bug A7 corregido**); sin usuario hardcodeado en movimientos; escáner con `try/catch` de cámara (M3) |
| `package.json` / lockfile | Versiones fijadas (fuera `"latest"`), tipos a `devDependencies`, `engines.node ≥20`, script `test` |
| `.env.example` (nuevo) + `.gitignore` | Plantilla sin valores; `!.env.example` para versionarla |
| `test/server.test.mjs` (nuevo) | 15 pruebas con JWKS local y tokens RS256 firmados en la prueba: 401 sin token/firma inválida, 403 Consulta + minimización de datos, bootstrap admin, 415, validación, inyección de campos descartada, 409 duplicados, usuario no suplantable, 10 entradas paralelas = +100 exactos |

**Verificación:** `npm test` ✅ 15/15 · `tsc --noEmit` ✅ · `npm run build` ✅ (persiste el aviso de
chunk único, B1, para fases visuales) · humo en copia: sin auth configurada → `health` 200 y
`bootstrap` 503; con `ALLOW_UNAUTHENTICATED_LOCAL=1` → 200. Datos reales intactos (la copia de
prueba nunca tocó `data/inventory.json`).

### Pendiente para activar Firebase (requiere tu proyecto; no se inventó ninguna credencial)
1. Crea el proyecto en Firebase Console y una app web; desde ahí toma **ID del proyecto** y la
   configuración web (`apiKey`, `authDomain`, `appId`) → a `.env` (ver `.env.example`).
2. En Firebase → Authentication añade tu primer usuario administrador y autorizar el dominio
   `vendedores.site` (Authentication → Settings → Authorized domains).
3. Pon `FIREBASE_PROJECT_ID` y `FIREBASE_BOOTSTRAP_ADMIN_EMAIL` en el `.env` del servidor.
   Sin `nexo_role`, cualquier otra cuenta autenticada entra como **Consulta** (solo lectura).
   Asignar roles de forma permanente requiere un script con Firebase Admin SDK (cuenta de
   servicio solo en servidor, nunca en el repo): se prepara al conectar tu proyecto.
4. ✅ **Hecho en código (Etapa A2):** SDK de Firebase (`firebase` 13.4.0) integrado —
   `src/firebase.ts` (configuración desde `VITE_FIREBASE_*`, sin inicializar si falta),
   `src/AuthGate.tsx` (sesión, login correo/contraseña, recuperación de contraseña, pantalla de
   configuración si falta `.env`, rol visible desde el claim `nexo_role`), `src/auth.css`, y
   `server.mjs` ahora carga `.env` automáticamente (`process.loadEnvFile`). El panel `/panel`
   queda tras la puerta de acceso; la landing `/` sigue pública. Identidad real en la UI
   (nombre/iniciales/rol/cerrar sesión/saludo según la hora), sin «Juan Delgado» fijo.
   Verificado: `tsc` ✅, `npm test` 15/15 ✅, `npm run build` ✅; humo en copia con `.env`:
   sin token → 401, token malformado → 401. **Pendiente solo tu paso:** pegar los valores de tu
   consola en `.env` (pasos 1–3) — en el momento de esta ejecución no existía ningún `.env` en
   el proyecto, por lo que no se pudo probar un login real contra tu proyecto.
5. Siguiente paso tras (1)–(3) verificados: arrancar la **Etapa B**: esquema Supabase,
   perfiles por `firebase_uid`, y retirada del JSON.

---

## 11. Etapa B — Supabase (implementada en código, pendiente de activar con tu proyecto)

**Diseño aplicado:** el navegador nunca accede directo a Supabase. La API verifica Firebase
(Etapa A) y usa la clave `service_role` **solo en servidor** vía PostgREST; las tablas tienen
RLS activado sin políticas para `anon`/`authenticated`. Los movimientos usan la función
transaccional `record_movement` (bloqueo `FOR UPDATE`, validación de stock, actualización y
registro en un paso): esto cierra por completo el hallazgo C3 también con varios procesos.

| Archivo | Contenido |
|---|---|
| `supabase/schema.sql` | Tablas `categories`, `dependencies`, `suppliers`, `app_users` (directorio), `auth_profiles` (espejo de identidad Firebase), `products` (FK a categoría/dependencia/proveedor, `CHECK quantity>=0`, únicos en código/barra/usuario/correo), `movements` (inmutable, FK a producto y a `auth_profiles`), índices, RLS denegando acceso directo, triggers `updated_at` y función `record_movement` |
| `supabase/seed.sql` | Datos demo idempotentes equivalentes al JSON actual (con «Recursos Humanos» y «Mantenimiento» ya como registros maestros) |
| `supabase/README.md` | Activación paso a paso: ejecutar SQL, copiar URL + `service_role` al `.env` del servidor, `db:check` |
| `dataStore.mjs` | Capa de persistencia intercambiable: Supabase (PostgREST con mapeos fila→API) o JSON legado (solo desarrollo/tests). Sin configurar → 503 fail-closed |
| `server.mjs` | Rutas delegan en el store; el arranque imprime `datos: Supabase` (sin secretos) |
| `scripts/check-supabase.mjs` (`npm run db:check`) | Diagnóstico de conexión sin imprimir claves: detecta variables faltantes, clave rechazada o tabla ausente («ejecuta schema.sql») |

**Verificación:** `npm test` ✅ **21/21** (las 15 de Etapa A en modo JSON + mapeos/selección de
almacén + 4 contra un PostgREST simulado en memoria: bootstrap mapeado, alta resolviendo
categoría/dependencia, duplicado→409, movimiento RPC con identidad del token y stock
insuficiente→409) · `tsc` ✅ · `npm run build` ✅ · `npm run db:check` sin variables →
mensaje claro y salida 2 ✅. **No ejecutado aún:** el `schema.sql` contra un PostgreSQL real
(no hay ninguno disponible en este entorno) ni login real contra tu Firebase/Supabase: en el
momento de esta ejecución seguía sin existir `.env` en el proyecto.

**Para activar (tuyos, 5 minutos):** crea el proyecto en Supabase → SQL Editor ejecuta
`schema.sql` (y `seed.sql` si quieres la demo) → pon `SUPABASE_URL` +
`SUPABASE_SERVICE_ROLE_KEY` + `DATA_STORE=supabase` en `.env` → `npm run db:check` →
`npm run dev:full`. Detalle en `supabase/README.md`.

**Retirada del JSON:** cuando `db:check` y un ciclo completo (alta + entrada + salida) funcionen
contra Supabase, se elimina el modo JSON de `dataStore.mjs` y su semilla en una limpieza posterior
(hoy se conserva para tests/desarrollo offline). Siguiente fase natural: administración de cuentas
(Firebase + ficha en `app_users`/`auth_profiles` unificadas) y rediseño visual V1–V5 (§5).

---

## 12. Corrección Etapa B′ — Solo Firebase (Firestore), sin Supabase

> **Decisión posterior del propietario: usar únicamente Firebase.** La sección 11 queda como
> antecedente histórico y **superada**: se eliminaron `supabase/`, el script de Supabase y toda
> referencia en código. La Etapa B vigente es esta:

- **Auth + datos en Firebase.** Autenticación como en la Etapa A; registros en **Firestore**,
  accesibles solo desde la API con **Firebase Admin SDK** (credencial de cuenta de servicio en
  servidor: `FIREBASE_SERVICE_ACCOUNT_PATH` o `_BASE64`, nunca en git ni en el navegador).
- **`dataStore.mjs`** modes: `firestore` (transacciones Admin SDK: alta con control de duplicados,
  movimiento con lectura→validación→actualización+registro y espejo en `authProfiles`),
  `json` (legado tests/dev) y `unconfigured` (503 fail-closed). `firebaseAdmin.mjs` inicializa
  perezoso con import dinámico para no acoplar el modo JSON al paquete `firebase-admin` (14.5.1).
- **`firestore.rules`**: denegar todo acceso cliente (`allow read, write: if false`) — el Admin
  SDK omite las reglas y la API sigue siendo el único punto de entrada. `firebase.json` apunta a
  esas reglas para despliegue con Firebase CLI.
- **`npm run db:check`** ahora diagnostica Firebase Admin/Firestore sin imprimir secretos.
- **Verificación:** `npm test` ✅ **19/19** (15 Etapa A en JSON + mapeos de documentos, selección
  de modo y detección de credenciales) · `tsc` ✅ · `npm run build` ✅ · `db:check` sin credencial
  → mensaje claro, salida 2 ✅. Al igual que antes, la conexión real contra tu proyecto de
  Firestore requiere tu cuenta de servicio en `.env` (no existía `.env` en esta ejecución).

**Activación:** Firebase Console → *Configuración del proyecto → Cuentas de servicio → Generar
nueva clave privada* → guarda el JSON como `firebase-service-account.json` en la raíz (gitignorado)
→ en `.env`: `FIREBASE_SERVICE_ACCOUNT_PATH=firebase-service-account.json`, `DATA_STORE=firestore`
→ publica `firestore.rules` (pegar en la pestaña Reglas de Firestore) → `npm run db:check` →
`npm run db:seed` (demo, opcional) → `npm run dev:full`. Las colecciones se crean solas con los
primeros registros. Detalle en `.env.example`.

---

## 13. Recuperación de contraseña vía Resend (2026-12-06)

El botón «Recuperar contraseña» ya no usa el correo de Firebase: la API genera un token opaco
aleatorio, guarda solo su SHA-256 en Firestore (`passwordResets`, 30 min, un solo uso, con
límite por correo/IP) y envía el enlace `/reset-password?token=…` con **Resend** desde
`soporte@vendedores.site` (dominio verificado en Resend). La confirmación cambia la clave con
Admin SDK (`updateUser`) y revoca todas las sesiones (`revokeRefreshTokens`). Las respuestas
son genéricas (sin enumeración de cuentas). Variables: `RESEND_API_KEY` (secreta, solo
servidor), `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `RESEND_REPLY_TO`, `APP_URL` (opcional).
Verificado: pruebas 21/21 (respuesta genérica y token inválido), `tsc` y build ✅; humo real
del endpoint ✅. **Pendiente del propietario:** pegar `RESEND_API_KEY` en `.env` (y en Vercel)
para que el envío sea efectivo — en esta ejecución la clave no estaba configurada.

---

## 14. Revisión funcional: tema claro/oscuro, botones y formularios (2026-12-06)

**Tema visual:** toggle sol/luna en topbar, landing y Configuración (`src/ThemeToggle.tsx`),
persistido en `localStorage` (`nexo-theme`), respetando `prefers-color-scheme` en el primer
acceso (script sin flash en `index.html`). Las superficies usan variables
(`--panel/--bg/--text/--text2`) y `src/theme.css` define la paleta oscura + overrides de
landing/auth.

**Botones corregidos (antes inertes o solo con aviso):** buscador con ⌘K/Ctrl+K real; campana
con panel de alertas de stock y salto a Inventario; workspace → Configuración; ayuda → correo
de soporte; avatar → cerrar sesión; Dashboard (gráfico con rangos 12m/30d/7d calculados desde
movimientos, top de productos desde el historial, «Ver todos»/«Revisar inventario» navegan);
tabs del escáner cambian el modo; Reportes filtra por fechas reales y tipo; paginación de
inventario real (10/página) con contadores verdaderos; filtros de inventario y de entidades
conectados (con «Limpiar»); botón principal de Inventario abre el escáner. Vistas antes vacías
ahora reales: **Entradas/Salidas/Transferencias/Movimientos** (listado filtrado) y
**Configuración** (organización, tema, stock mínimo por defecto, soporte).

**CRUD completo:** nuevos endpoints `PUT/DELETE /api/products/:id` y
`PUT/DELETE /api/entities/:kind/:id` (edición: roles de escritura; borrado:
Administrador/Supervisor, y en usuarios solo Administrador) en ambos almacenes (JSON/Firestore
con transacciones). Las filas tienen botones **Editar/Eliminar** con confirmación.

**Formularios dinámicos:** producto con categoría/dependencia desde catálogos, ubicación con
sugerencias existentes, marca, unidad (lista), costo, código/barras opcionales y ayuda por
campo; edición con valores precargados. Entidades con placeholders de ejemplo, `autocomplete`
adecuado, select de estado al editar y rol `Supervisor` alineado con el servidor. Escáner con
proveedores y dependencias destino desde los catálogos.

**Verificación:** `npm test` ✅ **24/24** (incluye PUT/DELETE y permisos) · `tsc` ✅ ·
`npm run build` ✅ (bundle con toggle y tokens oscuros) · humo real: API health 200 / sin token
401 (`datos: Firestore`) y preview 200 en `/`, `/panel`, `/reset-password`.

---

## 15. Correcciones tras reporte en Vercel: escáner y tema oscuro completo

- **Escáner:** la causa raíz era que el `<video>` solo existía tras el primer render con
  `camera=true`, cuando el lector ya había recibido la referencia (nula). Ahora el video vive
  siempre en el DOM (oculto hasta activar), se espera un frame antes de abrir la cámara, se
  detiene al cerrar con ×/Cancelar, se puede **subir una foto del código** como respaldo
  (`decodeFromImageUrl`) y al teclear aparecen **sugerencias** de productos coincidientes.
- **Tema oscuro:** se restauraron hexadecimales de 6 dígitos corruptos por el reemplazo global
  previo (`#fff4df` etc. habían quedado como `var(--panel)4df`, inválido) y se añadieron
  overrides para encabezado de tabla, badges de estado (ahora compactos, `justify-self:start`),
  títulos, textos de producto/stock, inputs/buscadores, pestañas del escáner, tiles de
  iconos y vista previa de la landing. El badge ámbar corrupto explicaba fondos anómalos.
- **Nota operativa:** el rol visible en Vercel depende de `FIREBASE_BOOTSTRAP_ADMIN_EMAIL`
  en ese entorno (debe incluir el correo de la cuenta Google que inicia sesión); sin él se
  entra como Consulta (solo lectura) aunque localmente esté asignado.

---

## 16. QR por producto y diagnóstico del 403 al registrar entradas

- **Reproducción (Firestore real, usuario temporal desechable):** `/api/me` respondió 200 con
  rol Consulta y `POST /api/movements` (Entrada) respondió **403 «Tu rol no permite registrar
  operaciones»** — el fallo no era la transacción sino el rol efectivo en ese entorno.
- **Arranque del primer administrador:** si `FIREBASE_FIRST_USER_ADMIN` no está en `0` (valor
  por defecto) y aún no hay perfiles en `authProfiles`, solo puede reclamar Administrador la
  cuenta con `creationTime` más antiguo del proyecto (verificada con Admin SDK); el perfil se
  crea al instante. Tras el primer acceso debe ponerse en `0` y fijarse
  `FIREBASE_BOOTSTRAP_ADMIN_EMAIL`.
- **QR por producto:** botón QR en cada fila de Inventario/Productos que genera al momento el
  QR (payload JSON `{id, code, name}`, el mismo que lee el escáner) y lo muestra con código de
  barras y descarga PNG — también aparece automáticamente al crear un producto. La tarjeta del
  QR fuerza fondo blanco para que el código sea legible en tema oscuro.
