import { createServer } from 'node:http'
import { verify as cryptoVerify, createPublicKey, createHash, randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createDataStore, HttpError } from './dataStore.mjs'
import { getAdminAuth, hasAdminCredentialsConfig, expectedProjectId, adminCredentialSource, AdminNotConfiguredError } from './firebaseAdmin.mjs'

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
const FIREBASE_PROJECT_ID = expectedProjectId()
const FIREBASE_JWKS_URL = process.env.FIREBASE_JWKS_URL || 'https://www.googleapis.com/service_accounts/certificates'
const BOOTSTRAP_ADMIN_EMAILS = new Set((process.env.FIREBASE_BOOTSTRAP_ADMIN_EMAIL || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))
// Arranque de una sola organización: activado por defecto hasta que exista el primer perfil.
// Solo la cuenta más antigua del proyecto puede reclamar Administrador (queda registrada
// al instante). Desactívalo con FIREBASE_FIRST_USER_ADMIN=0 en cuanto entres la primera vez.
const FIRST_USER_ADMIN = (process.env.FIREBASE_FIRST_USER_ADMIN || '1').trim() !== '0'
// Correo de recuperación vía Resend (solo servidor). El dominio del remitente
// (vendedores.site) debe estar verificado en Resend.
const RESEND_API_KEY = (process.env.RESEND_API_KEY || '').trim()
const RESEND_FROM_EMAIL = (process.env.RESEND_FROM_EMAIL || 'soporte@vendedores.site').trim()
const RESEND_FROM_NAME = (process.env.RESEND_FROM_NAME || 'Nexo · Vendors, S.A.').trim()
const RESEND_REPLY_TO = (process.env.RESEND_REPLY_TO || 'soporte@vendedores.site').trim()
const RESET_TTL_MS = 30 * 60 * 1000

const resetAttempts = new Map()
function resetRateExceeded(keys) {
  const now = Date.now(); const cutoff = now - 600_000; let exceeded = false
  for (const key of keys) {
    const recent = (resetAttempts.get(key) || []).filter((t) => t > cutoff)
    recent.push(now); resetAttempts.set(key, recent)
    if (recent.length > (key.startsWith('e:') ? 3 : 10)) exceeded = true
  }
  return exceeded
}

async function sendPasswordResetEmail(email, link) {
  if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY no configurada')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      reply_to: RESEND_REPLY_TO,
      to: [email],
      subject: 'Restablece tu contraseña de Nexo',
      text: `Hola,\n\nRecibimos una solicitud para restablecer tu contraseña de Nexo (Vendors, S.A.).\n\nAbre este enlace (válido por 30 minutos y de un solo uso):\n${link}\n\nSi no solicitaste este cambio, ignora este correo: tu contraseña no se modificará.\n\n¿Necesitas ayuda? Escríbenos a ${RESEND_REPLY_TO}.\n`,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:auto;color:#223654"><h1 style="font-size:22px;margin:0 0 12px">Restablece tu contraseña</h1><p>Recibimos una solicitud para restablecer tu contraseña de <strong>Nexo</strong> (Vendors, S.A.).</p><p style="margin:24px 0"><a href="${link}" style="background:#356af3;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">Crear nueva contraseña</a></p><p style="font-size:13px;color:#52657f;line-height:1.6">El enlace es válido por 30 minutos y de un solo uso. Si no solicitaste este cambio, ignora este correo: tu contraseña no se modificará.</p><p style="font-size:12px;color:#7b879b;border-top:1px solid #e8ecf2;padding-top:14px">¿Necesitas ayuda? Escríbenos a ${RESEND_REPLY_TO}.</p></div>`
    })
  })
  if (!res.ok) throw new Error(`Resend respondió ${res.status}`)
}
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
  const reject = (reason) => { console.warn('[nexo] token rechazado:', reason); const err = new HttpError(401, 'Token inválido o expirado'); err.reason = reason; throw err }
  if (parts.length !== 3) reject('formato')
  let header, claims
  try { header = decodePart(parts[0]); claims = decodePart(parts[1]) } catch { reject('cabecera/payload ilegible') }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) reject(`alg=${header.alg} kid=${header.kid ? 'presente' : 'ausente'}`)
  const jwk = await getJwk(header.kid) || await getJwk(header.kid, true)
  if (!jwk) reject('kid no encontrado en JWKS de Google')
  let publicKey
  try { publicKey = createPublicKey({ key: jwk, format: 'jwk' }) } catch { reject('clave pública JWKS inválida') }
  const valid = cryptoVerify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, Buffer.from(parts[2], 'base64url'))
  const now = Math.floor(Date.now() / 1000)
  const reasons = []
  if (!valid) reasons.push('firma')
  if (claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) reasons.push(`iss=${claims.iss}`)
  if (claims.aud !== FIREBASE_PROJECT_ID) reasons.push(`aud=${claims.aud}`)
  if (typeof claims.exp !== 'number' || claims.exp <= now) reasons.push('exp')
  if (typeof claims.iat !== 'number' || claims.iat > now + 300) reasons.push('iat')
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) reasons.push('sub')
  if (reasons.length > 0) reject(`${reasons.join(' ')} | proyecto servidor: ${FIREBASE_PROJECT_ID}`)
  return identityFromClaims(claims)
}

function identityFromClaims(claims) {
  let role = claims.nexo_role === 'Supervisora' ? 'Supervisor' : claims.nexo_role
  if (claims.admin === true) role = 'Administrador'
  if (!ROLES.includes(role)) role = (typeof claims.email === 'string' && BOOTSTRAP_ADMIN_EMAILS.has(claims.email.toLowerCase())) ? 'Administrador' : 'Consulta'
  return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : '', name: typeof claims.name === 'string' ? claims.name : '', role, localDev: false }
}

const authError = (reason) => { console.warn('[nexo] token rechazado:', reason); const err = new HttpError(401, 'Token inválido o expirado'); err.reason = reason; return err }

async function authenticate(request) {
  if (FIREBASE_PROJECT_ID) {
    const header = request.headers.authorization || ''
    const match = /^Bearer\s+(.+)$/i.exec(header)
    if (!match) throw new HttpError(401, 'Se requiere autenticación')
    const tokenValue = match[1].trim()
    let identity
    if (hasAdminCredentialsConfig()) {
      // Vía principal en producción: verificación oficial del Admin SDK.
      try {
        const authAdmin = await getAdminAuth()
        identity = identityFromClaims(await authAdmin.verifyIdToken(tokenValue))
      } catch (error) {
        if (error instanceof AdminNotConfiguredError) identity = await verifyFirebaseToken(tokenValue)
        else throw authError(error?.code || 'verificacion-admin-fallida')
      }
    } else {
      identity = await verifyFirebaseToken(tokenValue)
    }
    if (identity.role === 'Consulta' && FIRST_USER_ADMIN && store.mode === 'firestore') {
      try {
        if (!(await store.hasAnyAuthProfile())) {
          const authAdmin = await getAdminAuth()
          const [meRecord, list] = await Promise.all([authAdmin.getUser(identity.sub), authAdmin.listUsers(1000)])
          const earliest = list.users.reduce((min, u) => (min === null || u.creationTime < min ? u.creationTime : min), null)
          if (meRecord.creationTime === earliest) {
            const promoted = { ...identity, role: 'Administrador' }
            await store.ensureAuthProfile(promoted)
            return promoted
          }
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
const requireSupervisorPlus = (identity) => { if (!['Administrador', 'Supervisor'].includes(identity.role)) throw new HttpError(403, 'Solo Administrador o Supervisor puede eliminar registros') }
const parseIdParam = (raw) => { const id = Number(raw); if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Identificador inválido'); return id }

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

    if (request.method === 'GET' && url.pathname === '/api/health') return json(response, 200, { ok: true, firebaseProjectConfigured: Boolean(FIREBASE_PROJECT_ID), firebaseProjectId: FIREBASE_PROJECT_ID || null, dataStore: store.mode, credentialSource: adminCredentialSource(), adminSdkReady: hasAdminCredentialsConfig() }, origin)

    // ── Recuperación de contraseña vía Resend (público, sin enumeración) ──
    if (request.method === 'POST' && url.pathname === '/api/auth/request-password-reset') {
      const input = await readBody(request)
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
      if (EMAIL_RE.test(email) && !resetRateExceeded([`e:${email}`, `ip:${client}`]) && store.mode === 'firestore') {
        try {
          if (!RESEND_API_KEY) console.error('[nexo] RESEND_API_KEY no configurada: no se puede enviar el correo de recuperación')
          else {
            const authAdmin = await getAdminAuth()
            const user = await authAdmin.getUserByEmail(email)
            const token = randomBytes(32).toString('base64url')
            const tokenHash = createHash('sha256').update(token).digest('hex')
            const base = origin && allowedOrigins.has(origin) ? origin : (process.env.APP_URL || '').replace(/\/+$/, '') || 'http://localhost:5173'
            await store.savePasswordReset({ tokenHash, uid: user.uid, email, used: false, expiresAt: new Date(Date.now() + RESET_TTL_MS).toISOString(), createdAt: new Date().toISOString() })
            await sendPasswordResetEmail(email, `${base}/reset-password?token=${token}`)
          }
        } catch (error) {
          if (error?.code !== 'auth/user-not-found') console.error('[nexo] No se pudo procesar la recuperación de contraseña:', error.message)
        }
      }
      return json(response, 200, { ok: true }, origin)
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/validate-reset-token') {
      const input = await readBody(request)
      const token = typeof input.token === 'string' ? input.token : ''
      if (!token || token.length > 200) return json(response, 200, { valid: false }, origin)
      const record = await store.getPasswordReset(createHash('sha256').update(token).digest('hex'))
      const valid = Boolean(record && !record.used && Date.parse(record.expiresAt) > Date.now())
      return json(response, 200, { valid, expiresAt: valid ? record.expiresAt : null }, origin)
    }

    if (request.method === 'POST' && url.pathname === '/api/auth/confirm-password-reset') {
      const input = await readBody(request)
      const token = typeof input.token === 'string' ? input.token : ''
      const password = typeof input.password === 'string' ? input.password : ''
      if (password.length < 8 || password.length > 128) throw new HttpError(400, 'La contraseña debe tener entre 8 y 128 caracteres')
      if (!token || token.length > 200) throw new HttpError(400, 'El enlace no es válido o ya expiró')
      const tokenHash = createHash('sha256').update(token).digest('hex')
      const record = await store.getPasswordReset(tokenHash)
      if (!record || record.used || Date.parse(record.expiresAt) <= Date.now()) throw new HttpError(400, 'El enlace no es válido o ya expiró')
      let authAdmin
      try { authAdmin = await getAdminAuth() }
      catch (error) {
        if (error instanceof AdminNotConfiguredError) throw new HttpError(503, 'La recuperación de contraseña no está configurada en el servidor')
        throw error
      }
      await authAdmin.updateUser(record.uid, { password })
      await authAdmin.revokeRefreshTokens(record.uid)
      await store.markPasswordResetUsed(tokenHash)
      return json(response, 200, { ok: true }, origin)
    }

    const identity = await authenticate(request)

    if (request.method === 'GET' && url.pathname === '/api/me') {
      return json(response, 200, { email: identity.email, name: identity.name, role: identity.role }, origin)
    }

    if (request.method === 'GET' && url.pathname === '/api/company') {
      const membership = await store.getMembership(identity.sub)
      const company = membership ? await store.getCompany(membership.companyId) : null
      return json(response, 200, { membership, company }, origin)
    }

    if (request.method === 'POST' && url.pathname === '/api/company') {
      if (await store.getMembership(identity.sub)) throw new HttpError(409, 'Ya perteneces a una empresa')
      const input = await readBody(request)
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      if (name.length < 2 || name.length > 120) throw new HttpError(400, 'El nombre de la empresa debe tener entre 2 y 120 caracteres')
      const code = randomBytes(4).toString('hex').toUpperCase()
      const company = await store.createCompany({ name, code, ownerUid: identity.sub, ownerEmail: identity.email, createdAt: new Date().toISOString() })
      const membership = await store.saveMembership(identity.sub, { companyId: company.id, role: 'Administrador', email: identity.email, joinedAt: new Date().toISOString() })
      return json(response, 201, { membership, company }, origin)
    }

    if (request.method === 'POST' && url.pathname === '/api/company/join') {
      if (await store.getMembership(identity.sub)) throw new HttpError(409, 'Ya perteneces a una empresa')
      const input = await readBody(request)
      const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : ''
      if (!/^[A-Z0-9]{6,12}$/.test(code)) throw new HttpError(400, 'El código de invitación no es válido')
      const company = await store.getCompanyByCode(code)
      if (!company) throw new HttpError(404, 'No existe una empresa con ese código')
      const membership = await store.saveMembership(identity.sub, { companyId: company.id, role: 'Consulta', email: identity.email, joinedAt: new Date().toISOString() })
      return json(response, 200, { membership, company }, origin)
    }

    if (request.method === 'GET' && url.pathname === '/api/bootstrap') {
      const bootstrapData = await store.bootstrap()
      delete bootstrapData.companies
      delete bootstrapData.memberships
      return json(response, 200, bootstrapForRole(bootstrapData, identity.role), origin)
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

    if (request.method === 'PUT' && parts[0] === 'api' && parts[1] === 'products' && parts[2]) {
      requireWrite(identity)
      const input = await readBody(request)
      const clean = sanitizeProduct(input)
      return json(response, 200, await store.updateProduct(parseIdParam(parts[2]), clean), origin)
    }

    if (request.method === 'DELETE' && parts[0] === 'api' && parts[1] === 'products' && parts[2]) {
      requireSupervisorPlus(identity)
      return json(response, 200, await store.deleteProduct(parseIdParam(parts[2])), origin)
    }

    if (request.method === 'PUT' && parts[0] === 'api' && parts[1] === 'entities' && parts[2] && parts[3]) {
      requireWrite(identity)
      const collection = parts[2]
      if (!['users', 'dependencies', 'categories', 'suppliers'].includes(collection)) throw new HttpError(400, 'Entidad no soportada')
      if (collection === 'users') requireAdmin(identity)
      const input = await readBody(request)
      const recordInput = plainObject(input.record)
      if (!recordInput) invalid('El campo «record» es obligatorio')
      const clean = sanitizeEntity(collection, recordInput)
      return json(response, 200, await store.updateEntity(collection, parseIdParam(parts[3]), clean), origin)
    }

    if (request.method === 'DELETE' && parts[0] === 'api' && parts[1] === 'entities' && parts[2] && parts[3]) {
      const collection = parts[2]
      if (!['users', 'dependencies', 'categories', 'suppliers'].includes(collection)) throw new HttpError(400, 'Entidad no soportada')
      if (collection === 'users') requireAdmin(identity); else requireSupervisorPlus(identity)
      return json(response, 200, await store.deleteEntity(collection, parseIdParam(parts[3])), origin)
    }

    return json(response, 404, { error: 'Ruta no encontrada' }, origin)
  } catch (error) {
    if (error instanceof HttpError) { if (error.reason) response.setHeader('X-Auth-Reject-Reason', String(error.reason)); return json(response, error.status, { error: error.message, ...(error.reason ? { reason: String(error.reason) } : {}) }, origin) }
    console.error('[nexo] Error interno:', error)
    return json(response, 500, { error: 'Error interno del servidor' }, origin)
  }
}

const storeLabel = store.mode === 'firestore' ? 'Firestore' : store.mode === 'json' ? 'JSON local (desarrollo)' : 'NO configurada (datos devolverán 503)'
// Solo escucha como servidor HTTP cuando se ejecuta directamente (node server.mjs).
// En Vercel se importa `handler` como función serverless (ver api/index.mjs).
const isMainModule = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMainModule) {
  createServer(handler).listen(port, host, () => console.log(`Nexo API escuchando en http://${host}:${port} | auth: ${FIREBASE_PROJECT_ID ? 'Firebase' : LOCAL_DEV_MODE ? 'SOLO desarrollo local sin autenticación' : 'NO configurada (rutas protegidas devolverán 503)'} | datos: ${storeLabel}`))
}
