import { createServer } from 'node:http'
import { verify as cryptoVerify, createPublicKey } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createDataStore, HttpError } from './dataStore.mjs'

/*
 * Nexo API — Etapa A (perímetro de seguridad)
 * - Autenticación: tokens de Firebase Auth verificados en servidor (RS256 contra JWKS de Google).
 *   Solo se necesita FIREBASE_PROJECT_ID (identificador público del proyecto, no es un secreto).
 * - Autorización por claim `nexo_role` (Administrador|Supervisor|Operador|Consulta);
 *   por defecto el menor privilegio (Consulta). Primera cuenta admin: FIREBASE_BOOTSTRAP_ADMIN_EMAIL.
 * - Desarrollo local sin Firebase: ALLOW_UNAUTHENTICATED_LOCAL=1 únicamente si API_HOST es loopback.
 * - Persistencia (Etapa B, solo Firebase): Firestore vía Admin SDK solo en servidor;
 *   movimientos transaccionales. El modo JSON queda solo para desarrollo/tests
 *   (ver dataStore.mjs y firestore.rules).
 */

const root = dirname(fileURLToPath(import.meta.url))
// Carga .env si existe (sin sobrescribir variables ya presentes en el entorno).
try { process.loadEnvFile(join(root, '.env')) } catch { /* sin .env: se usan solo variables del entorno */ }
/* ---------------- Configuración y seguridad ---------------- */

const host = process.env.API_HOST || '127.0.0.1'
const port = Number(process.env.API_PORT || 8787)
const allowedOrigins = new Set((process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((o) => o.trim()).filter(Boolean))
// En Vercel, autoriza automáticamente el dominio de producción y el de cada despliegue.
for (const v of [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL]) {
  if (v) allowedOrigins.add(`https://${v.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`)
}
const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || '').trim()
const FIREBASE_JWKS_URL = process.env.FIREBASE_JWKS_URL || 'https://www.googleapis.com/service_accounts/certificates'
const BOOTSTRAP_ADMIN_EMAIL = (process.env.FIREBASE_BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase()
// Arranque de una sola organización: si vale '1' y aún no hay ningún perfil en Firestore,
// la primera cuenta autenticada recibe Administrador (y queda registrada al instante).
// Úsalo solo en el primer inicio; después define FIREBASE_BOOTSTRAP_ADMIN_EMAIL y vuelve a 0.
const FIRST_USER_ADMIN = (process.env.FIREBASE_FIRST_USER_ADMIN || '').trim() === '1'
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])
const LOCAL_DEV_MODE = !FIREBASE_PROJECT_ID && process.env.ALLOW_UNAUTHENTICATED_LOCAL === '1' && LOOPBACK_HOSTS.has(host)
const ROLES = ['Administrador', 'Supervisor', 'Operador', 'Consulta']
const WRITE_ROLES = new Set(['Administrador', 'Supervisor', 'Operador'])

const store = createDataStore({ root, allowJsonFallback: LOCAL_DEV_MODE })
const invalid = (message) => { throw new HttpError(400, message) }

let jwksCache = { keys: [], expires: 0 }
async function getJwk(kid, force = false) {
  const fresh = Date.now() < jwksCache.expires && jwksCache.keys.length > 0
  if (!force && fresh) { const hit = jwksCache.keys.find((k) => k.kid === kid); if (hit) return hit }
  const res = await fetch(FIREBASE_JWKS_URL, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new HttpError(401, 'Token inválido o expirado')
  const data = await res.json()
  const maxAgeMatch = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '')
  const ttl = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 86400) * 1000 : 3600_000
  jwksCache = { keys: Array.isArray(data.keys) ? data.keys : [], expires: Date.now() + ttl }
  return jwksCache.keys.find((k) => k.kid === kid)
}

const decodePart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

async function verifyFirebaseToken(token) {
  const parts = token.split('.')
  if (parts.length !== 3) throw new HttpError(401, 'Token inválido o expirado')
  let header, claims
  try { header = decodePart(parts[0]); claims = decodePart(parts[1]) } catch { throw new HttpError(401, 'Token inválido o expirado') }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) throw new HttpError(401, 'Token inválido o expirado')
  const jwk = await getJwk(header.kid) || await getJwk(header.kid, true)
  if (!jwk) throw new HttpError(401, 'Token inválido o expirado')
  let publicKey
  try { publicKey = createPublicKey({ key: jwk, format: 'jwk' }) } catch { throw new HttpError(401, 'Token inválido o expirado') }
  const valid = cryptoVerify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, Buffer.from(parts[2], 'base64url'))
  const now = Math.floor(Date.now() / 1000)
  if (!valid
    || claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`
    || claims.aud !== FIREBASE_PROJECT_ID
    || typeof claims.exp !== 'number' || claims.exp <= now
    || typeof claims.iat !== 'number' || claims.iat > now + 300
    || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) {
    throw new HttpError(401, 'Token inválido o expirado')
  }
  let role = claims.nexo_role === 'Supervisora' ? 'Supervisor' : claims.nexo_role
  if (claims.admin === true) role = 'Administrador'
  if (!ROLES.includes(role)) role = (BOOTSTRAP_ADMIN_EMAIL && typeof claims.email === 'string' && claims.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) ? 'Administrador' : 'Consulta'
  return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : '', name: typeof claims.name === 'string' ? claims.name : '', role, localDev: false }
}

async function authenticate(request) {
  if (FIREBASE_PROJECT_ID) {
    const header = request.headers.authorization || ''
    const match = /^Bearer\s+(.+)$/i.exec(header)
    if (!match) throw new HttpError(401, 'Se requiere autenticación')
    const identity = await verifyFirebaseToken(match[1].trim())
    if (identity.role === 'Consulta' && FIRST_USER_ADMIN && store.mode === 'firestore') {
      try {
        if (!(await store.hasAnyAuthProfile())) {
          const promoted = { ...identity, role: 'Administrador' }
          await store.ensureAuthProfile(promoted)
          return promoted
        }
      } catch (error) { console.error('[nexo] No se pudo verificar el primer administrador:', error.message) }
    }
    return identity
  }
  if (LOCAL_DEV_MODE) return { sub: 'local-dev', email: '', name: 'Desarrollo local', role: 'Administrador', localDev: true }
  throw new HttpError(503, 'La autenticación no está configurada en el servidor')
}
const requireWrite = (identity) => { if (!WRITE_ROLES.has(identity.role)) throw new HttpError(403, 'Tu rol no permite registrar operaciones') }
const requireAdmin = (identity) => { if (identity.role !== 'Administrador') throw new HttpError(403, 'Solo un administrador puede realizar esta operación') }

/* ---------------- Validación (listas blancas explícitas) ---------------- */

const plainObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : null)
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/

function reqString(value, field, max) {
  if (typeof value !== 'string' || !value.trim()) invalid(`El campo «${field}» es obligatorio`)
  const text = value.trim()
  if (text.length > max) invalid(`El campo «${field}» supera la longitud máxima`)
  return text
}
function optString(value, field, max, fallback = '') {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value !== 'string') invalid(`El campo «${field}» debe ser texto`)
  const text = value.trim()
  if (text.length > max) invalid(`El campo «${field}» supera la longitud máxima`)
  return text
}
function optEmail(value, field, required = false) {
  if (!required && (value === undefined || value === null || value === '')) return ''
  const email = reqString(value, field, 254)
  if (!EMAIL_RE.test(email)) invalid(`El campo «${field}» no es un correo válido`)
  return email
}
function intNumber(value, field, { min, max, required = false, fallback = 0 }) {
  if (value === undefined || value === null || value === '') { if (required) invalid(`El campo «${field}» es obligatorio`); return fallback }
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) invalid(`El campo «${field}» debe ser un entero entre ${min} y ${max}`)
  return n
}
function moneyNumber(value, field) {
  if (value === undefined || value === null || value === '') return 0
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000_000) invalid(`El campo «${field}» debe ser un número válido`)
  return n
}
function optCode(value, field) {
  if (value === undefined || value === null || value === '') return ''
  const code = optString(value, field, 32)
  if (!CODE_RE.test(code)) invalid(`El campo «${field}» solo admite letras, números y guiones`)
  return code
}
const optStatus = (value) => {
  if (value === undefined || value === null || value === '') return 'Activo'
  if (!['Activo', 'Inactivo'].includes(value)) invalid('El campo «status» no es válido')
  return value
}

function sanitizeProduct(input) {
  const quantity = intNumber(input.quantity, 'quantity', { min: 0, max: 10_000_000, fallback: 0 })
  const minimum = intNumber(input.minimum, 'minimum', { min: 0, max: 10_000_000, fallback: 0 })
  return {
    name: reqString(input.name, 'name', 120),
    category: optString(input.category, 'category', 60, 'General'),
    quantity, minimum,
    location: optString(input.location, 'location', 120, 'Almacén central'),
    dependency: optString(input.dependency, 'dependency', 80, 'Sin dependencia'),
    brand: optString(input.brand, 'brand', 80, 'Sin marca'),
    unit: optString(input.unit, 'unit', 40, 'Unidad'),
    cost: moneyNumber(input.cost, 'cost'),
    code: optCode(input.code, 'code'),
    barcode: optCode(input.barcode, 'barcode')
  }
}

function sanitizeEntity(collection, input) {
  const base = { status: optStatus(input.status) }
  if (collection === 'users') {
    return {
      ...base,
      firstName: reqString(input.firstName, 'firstName', 80),
      lastName: reqString(input.lastName, 'lastName', 80),
      username: (() => { const u = reqString(input.username, 'username', 40); if (!/^[A-Za-z0-9._-]+$/.test(u)) invalid('El campo «username» contiene caracteres no permitidos'); return u })(),
      email: optEmail(input.email, 'email', true),
      phone: optString(input.phone, 'phone', 30),
      role: (() => { const r = optString(input.role, 'role', 30, 'Operador'); const normalized = r === 'Supervisora' ? 'Supervisor' : r; if (!ROLES.includes(normalized)) invalid('El campo «role» no es válido'); return normalized })(),
      dependency: optString(input.dependency, 'dependency', 80)
    }
  }
  if (collection === 'dependencies') {
    return { ...base, name: reqString(input.name, 'name', 100), code: optCode(input.code, 'code'), description: optString(input.description, 'description', 200), responsible: reqString(input.responsible, 'responsible', 120), location: reqString(input.location, 'location', 120), phone: optString(input.phone, 'phone', 30), email: optEmail(input.email, 'email') }
  }
  if (collection === 'categories') {
    return { ...base, name: reqString(input.name, 'name', 80), code: optCode(input.code, 'code'), description: optString(input.description, 'description', 200) }
  }
  return { ...base, name: reqString(input.name, 'name', 100), company: reqString(input.company, 'company', 120), phone: optString(input.phone, 'phone', 30), email: optEmail(input.email, 'email'), address: optString(input.address, 'address', 200), contact: reqString(input.contact, 'contact', 120) }
}

function sanitizeMovement(input) {
  const type = input.type
  if (!['Entrada', 'Salida', 'Transferencia', 'Ajuste'].includes(type)) invalid('Tipo de movimiento inválido')
  return {
    productId: intNumber(input.productId, 'productId', { min: 1, max: Number.MAX_SAFE_INTEGER, required: true }),
    type,
    quantity: intNumber(input.quantity, 'quantity', { min: 1, max: 1_000_000, required: true }),
    origin: optString(input.origin, 'origin', 80),
    destination: optString(input.destination, 'destination', 80),
    reason: optString(input.reason, 'reason', 120),
    supplier: optString(input.supplier, 'supplier', 120),
    notes: optString(input.notes, 'notes', 500)
  }
}

/* ---------------- HTTP ---------------- */

const requestCounts = new Map()
const cleanupRateLimit = () => {
  const cutoff = Date.now() - 60_000
  for (const [client, stamps] of requestCounts) {
    const recent = stamps.filter((t) => t > cutoff)
    if (recent.length === 0) requestCounts.delete(client); else requestCounts.set(client, recent)
  }
}
setInterval(cleanupRateLimit, 30_000).unref?.()

const json = (response, status, payload, origin) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }
  if (origin && allowedOrigins.has(origin)) { headers['Access-Control-Allow-Origin'] = origin; headers.Vary = 'Origin' }
  response.writeHead(status, headers); response.end(JSON.stringify(payload))
}

const readBody = async (request) => {
  const contentType = (request.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') throw new HttpError(415, 'Se requiere Content-Type: application/json')
  const maxBytes = 64 * 1024
  const declaredLength = Number(request.headers['content-length'] || 0)
  if (declaredLength > maxBytes) throw new HttpError(413, 'Payload demasiado grande')
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    total += chunk.length
    if (total > maxBytes) throw new HttpError(413, 'Payload demasiado grande')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  try { const parsed = JSON.parse(raw); const obj = plainObject(parsed); if (!obj) throw new HttpError(400, 'El cuerpo debe ser un objeto JSON'); return obj }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'JSON inválido') }
}

function bootstrapForRole(db, role) {
  if (role !== 'Consulta') return db
  const strip = (rows) => rows.map(({ email, phone, ...rest }) => rest)
  return { ...db, users: strip(db.users || []), suppliers: strip(db.suppliers || []), dependencies: strip(db.dependencies || []) }
}

export const handler = async (request, response) => {
  const origin = request.headers.origin
  try {
    if (request.method === 'OPTIONS') {
      if (origin && !allowedOrigins.has(origin)) return json(response, 403, { error: 'Origen no permitido' }, origin)
      response.writeHead(204, { ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}), 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Max-Age': '600' })
      return response.end()
    }
    const client = request.socket.remoteAddress || 'unknown'
    const now = Date.now(); const windowStart = now - 60_000
    const recent = (requestCounts.get(client) || []).filter((t) => t > windowStart)
    if (recent.length >= 120) { response.setHeader('Retry-After', '60'); return json(response, 429, { error: 'Demasiadas solicitudes; intenta de nuevo en un minuto' }, origin) }
    recent.push(now); requestCounts.set(client, recent)

    if (origin && !allowedOrigins.has(origin)) return json(response, 403, { error: 'Origen no permitido' }, origin)

    const url = new URL(request.url, 'http://localhost')
    const parts = url.pathname.split('/').filter(Boolean)

    if (request.method === 'GET' && url.pathname === '/api/health') return json(response, 200, { ok: true }, origin)

    const identity = await authenticate(request)

    if (request.method === 'GET' && url.pathname === '/api/me') {
      return json(response, 200, { email: identity.email, name: identity.name, role: identity.role }, origin)
    }

    if (request.method === 'GET' && url.pathname === '/api/bootstrap') {
      return json(response, 200, bootstrapForRole(await store.bootstrap(), identity.role), origin)
    }

    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'products') {
      requireWrite(identity)
      const input = await readBody(request)
      const clean = sanitizeProduct(input)
      const product = await store.createProduct(clean)
      return json(response, 201, product, origin)
    }

    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'entities') {
      requireWrite(identity)
      const input = await readBody(request)
      const collection = input.kind
      if (!['users', 'dependencies', 'categories', 'suppliers'].includes(collection)) throw new HttpError(400, 'Entidad no soportada')
      if (collection === 'users') requireAdmin(identity)
      const recordInput = plainObject(input.record)
      if (!recordInput) invalid('El campo «record» es obligatorio')
      const clean = sanitizeEntity(collection, recordInput)
      const record = await store.createEntity(collection, clean)
      return json(response, 201, record, origin)
    }

    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'movements') {
      requireWrite(identity)
      const input = await readBody(request)
      const clean = sanitizeMovement(input)
      const result = await store.createMovement(clean, identity)
      return json(response, 201, result, origin)
    }

    return json(response, 404, { error: 'Ruta no encontrada' }, origin)
  } catch (error) {
    if (error instanceof HttpError) return json(response, error.status, { error: error.message }, origin)
    console.error('[nexo] Error interno:', error)
    return json(response, 500, { error: 'Error interno del servidor' }, origin)
  }
}

const storeLabel = store.mode === 'firestore' ? 'Firestore' : store.mode === 'json' ? 'JSON local (desarrollo)' : 'NO configurada (datos devolverán 503)'
// Solo escucha como servidor HTTP cuando se ejecuta directamente (node server.mjs).
// En Vercel se importa `handler` como función serverless (ver api/[...path].mjs).
const isMainModule = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMainModule) {
  createServer(handler).listen(port, host, () => console.log(`Nexo API escuchando en http://${host}:${port} | auth: ${FIREBASE_PROJECT_ID ? 'Firebase' : LOCAL_DEV_MODE ? 'SOLO desarrollo local sin autenticación' : 'NO configurada (rutas protegidas devolverán 503)'} | datos: ${storeLabel}`))
}
