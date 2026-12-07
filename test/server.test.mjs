import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createDataStore, mapProductDoc } from '../dataStore.mjs'
import { adminCredentialSource, hasAdminCredentialsConfig } from '../firebaseAdmin.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const PROJECT = 'test-project'
const ADMIN_EMAIL = 'admin@vendedores.site'

let base, serverProcess, jwksServer, privateKey, publicJwk, tmpRoot, jwksUrl

const freePort = () => new Promise((resolve) => {
  const probe = createServer()
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
})

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
function signToken(claims = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT', kid: 'test-key' }
  const payload = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, iat: now, exp: now + 3600, sub: 'uid-test-1', email: 'operador@vendedores.site', name: 'Operador Uno', nexo_role: 'Operador', ...claims }
  const input = `${b64(header)}.${b64(payload)}`
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`
}
const authHeaders = (token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` })

async function api(path, { method = 'GET', token, body, headers } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: headers || (token ? authHeaders(token) : { 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

before(async () => {
  tmpRoot = mkdtempSync(join(tmpdir(), 'nexo-test-'))
  mkdirSync(join(tmpRoot, 'data'), { recursive: true })
  copyFileSync(join(root, 'server.mjs'), join(tmpRoot, 'server.mjs'))
  copyFileSync(join(root, 'dataStore.mjs'), join(tmpRoot, 'dataStore.mjs'))
  copyFileSync(join(root, 'firebaseAdmin.mjs'), join(tmpRoot, 'firebaseAdmin.mjs'))
  const seedDb = {
    products: [{ id: 1, code: 'PRD-0001', name: 'Monitor', category: 'Tecnología', quantity: 48, minimum: 15, location: 'Almacén', dependency: 'Administración', updated: 'Hoy', status: 'En stock', brand: 'Dell', unit: 'Unidad', cost: 10, barcode: 'PRD-0001' }],
    users: [{ id: 1, firstName: 'Ana', lastName: 'Admin', username: 'aadmin', email: 'ana@privado.example', phone: '111', role: 'Administrador', dependency: 'Administración', status: 'Activo', createdAt: '2026-01-01' }],
    dependencies: [], categories: [], suppliers: [{ id: 1, name: 'Prov', company: 'Prov SA', phone: '222', email: 'prov@privado.example', address: '', contact: 'Contacto', status: 'Activo' }],
    movements: []
  }
  writeFileSync(join(tmpRoot, 'data', 'inventory.json'), JSON.stringify(seedDb, null, 2))

  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  privateKey = pair.privateKey
  publicJwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' }
  jwksServer = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' }); res.end(JSON.stringify({ keys: [publicJwk] })) })
  await new Promise((r) => jwksServer.listen(0, '127.0.0.1', r))
  const jwksPort = jwksServer.address().port
  jwksUrl = `http://127.0.0.1:${jwksPort}/certs`

  const apiPort = await freePort()
  base = `http://127.0.0.1:${apiPort}`
  serverProcess = spawn(process.execPath, [join(tmpRoot, 'server.mjs')], {
    env: { ...process.env, API_PORT: String(apiPort), API_HOST: '127.0.0.1', DATA_STORE: 'json', FIREBASE_PROJECT_ID: PROJECT, FIREBASE_JWKS_URL: jwksUrl, FIREBASE_BOOTSTRAP_ADMIN_EMAIL: `${ADMIN_EMAIL},segundo@vendedores.site`, CORS_ORIGINS: 'http://localhost:5173', ALLOW_UNAUTHENTICATED_LOCAL: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return } catch { /* esperando arranque */ }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('El servidor de prueba no arrancó')
})

after(async () => {
  serverProcess?.kill('SIGTERM')
  await new Promise((r) => jwksServer?.close(r))
  rmSync(tmpRoot, { recursive: true, force: true })
})

describe('Etapa A · autenticación Firebase y autorización por rol', () => {
  it('health es público y mínimo', async () => {
    const { status, data } = await api('/api/health')
    assert.equal(status, 200); assert.equal(data.ok, true); assert.equal(data.firebaseProjectConfigured, true); assert.equal(data.firebaseProjectId, PROJECT); assert.equal(data.dataStore, 'json')
  })

  it('bootstrap sin token devuelve 401 (C1 corregido)', async () => {
    const { status } = await api('/api/bootstrap')
    assert.equal(status, 401)
  })

  it('token con firma inválida devuelve 401', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    const { status } = await api('/api/bootstrap', { token: signToken({}, other) })
    assert.equal(status, 401)
  })

  it('la recuperación por correo responde genérico sin enumerar cuentas', async () => {
    const { status, data } = await api('/api/auth/request-password-reset', { method: 'POST', body: { email: 'nadie@vendedores.site' } })
    assert.equal(status, 200); assert.deepEqual(data, { ok: true })
  })

  it('un token de recuperación inexistente no valida ni confirma', async () => {
    const valid = await api('/api/auth/validate-reset-token', { method: 'POST', body: { token: 'token-inexistente' } })
    assert.equal(valid.status, 200); assert.equal(valid.data.valid, false)
    const confirm = await api('/api/auth/confirm-password-reset', { method: 'POST', body: { token: 'token-inexistente', password: '12345678' } })
    assert.equal(confirm.status, 400)
  })

  it('/api/me refleja el rol efectivo del servidor', async () => {
    const boot = await api('/api/me', { token: signToken({ email: ADMIN_EMAIL, nexo_role: undefined }) })
    assert.equal(boot.status, 200); assert.equal(boot.data.role, 'Administrador')
    const op = await api('/api/me', { token: signToken() })
    assert.equal(op.data.role, 'Operador')
  })

  it('un Operador puede leer el bootstrap', async () => {
    const { status, data } = await api('/api/bootstrap', { token: signToken() })
    assert.equal(status, 200); assert.ok(Array.isArray(data.products))
  })

  it('Consulta no puede escribir y su bootstrap oculta correo/teléfono', async () => {
    const token = signToken({ nexo_role: 'Consulta', email: 'consulta@vendedores.site' })
    const boot = await api('/api/bootstrap', { token })
    assert.equal(boot.status, 200)
    assert.equal(boot.data.users[0].email, undefined)
    assert.equal(boot.data.users[0].phone, undefined)
    assert.equal(boot.data.suppliers[0].email, undefined)
    const write = await api('/api/movements', { method: 'POST', token, body: { productId: 1, type: 'Salida', quantity: 1 } })
    assert.equal(write.status, 403)
  })

  it('la cuenta FIREBASE_BOOTSTRAP_ADMIN_EMAIL obtiene rol Administrador', async () => {
    const token = signToken({ nexo_role: undefined, email: ADMIN_EMAIL, name: 'Admin Vendors' })
    const { status, data } = await api('/api/products', { method: 'POST', token, body: { name: 'Producto bootstrap admin', code: 'PRD-BOOT-1', quantity: 1, minimum: 0 } })
    assert.equal(status, 201); assert.equal(data.code, 'PRD-BOOT-1')
    const segundo = await api('/api/me', { token: signToken({ nexo_role: undefined, email: 'segundo@vendedores.site' }) })
    assert.equal(segundo.data.role, 'Administrador')
  })

  it('Content-Type distinto de application/json devuelve 415', async () => {
    const res = await fetch(`${base}/api/products`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: `Bearer ${signToken()}` }, body: '{"name":"x"}' })
    assert.equal(res.status, 415)
  })
})

describe('Etapa A · validación y asignación masiva (C2)', () => {
  const token = () => signToken()

  it('rechaza cantidades negativas en productos', async () => {
    const { status } = await api('/api/products', { method: 'POST', token: token(), body: { name: 'Negativo', quantity: -5, minimum: 0 } })
    assert.equal(status, 400)
  })

  it('descarta campos inyectados al crear productos', async () => {
    const { status, data } = await api('/api/products', { method: 'POST', token: token(), body: { name: 'Producto limpio', code: 'PRD-CLEAN-1', quantity: 3, minimum: 1, isAdmin: true, passwordHash: 'inyectado', status: 'Agotado' } })
    assert.equal(status, 201)
    assert.equal(data.isAdmin, undefined); assert.equal(data.passwordHash, undefined)
    assert.equal(data.status, 'En stock') // el estado lo deriva el servidor
  })

  it('rechaza códigos duplicados con 409', async () => {
    const again = await api('/api/products', { method: 'POST', token: token(), body: { name: 'Duplicado', code: 'PRD-CLEAN-1', quantity: 1, minimum: 0 } })
    assert.equal(again.status, 409)
  })

  it('entidad sin record devuelve 400 genérico, sin filtrar el error interno', async () => {
    const { status, data } = await api('/api/entities', { method: 'POST', token: token(), body: { kind: 'dependencies' } })
    assert.equal(status, 400)
    assert.doesNotMatch(JSON.stringify(data), /Cannot read|undefined \(reading/)
  })

  it('solo Administrador puede crear usuarios del directorio', async () => {
    const { status } = await api('/api/entities', { method: 'POST', token: token(), body: { kind: 'users', record: { firstName: 'X', lastName: 'Y', username: 'xyuser', email: 'xy@vendedores.site', role: 'Operador' } } })
    assert.equal(status, 403)
  })
})

describe('Etapa A · movimientos e integridad (C3)', () => {
  it('la identidad del movimiento viene del token, no del cliente', async () => {
    const token = signToken({ name: 'María Operadora' })
    const { status, data } = await api('/api/movements', { method: 'POST', token, body: { productId: 1, type: 'Salida', quantity: 8, user: 'Atacante Anonimo' } })
    assert.equal(status, 201)
    assert.equal(data.movement.user, 'María Operadora')
    assert.equal(data.product.quantity, 40)
  })

  it('10 entradas en paralelo suman 100 sin perder actualizaciones', async () => {
    const creado = await api('/api/products', { method: 'POST', token: signToken(), body: { name: 'Producto concurrencia', code: 'PRD-RACE-1', quantity: 100, minimum: 0 } })
    assert.equal(creado.status, 201)
    const id = creado.data.id
    const results = await Promise.all(Array.from({ length: 10 }, () =>
      api('/api/movements', { method: 'POST', token: signToken(), body: { productId: id, type: 'Entrada', quantity: 10 } })))
    assert.ok(results.every((r) => r.status === 201))
    const boot = await api('/api/bootstrap', { token: signToken() })
    const product = boot.data.products.find((p) => p.id === id)
    assert.equal(product.quantity, 200)
    assert.equal(boot.data.movements.filter((m) => m.productId === id).length, 10)
  })
})

describe('Edición y borrado (PUT/DELETE)', () => {
  it('un Operador edita un producto y el estado se recalcula', async () => {
    const creado = await api('/api/products', { method: 'POST', token: signToken(), body: { name: 'Editable', code: 'PRD-EDIT-1', quantity: 10, minimum: 5, category: 'Tecnología', dependency: 'Operaciones' } })
    assert.equal(creado.status, 201)
    const edited = await api(`/api/products/${creado.data.id}`, { method: 'PUT', token: signToken(), body: { name: 'Editado', code: 'PRD-EDIT-1', quantity: 2, minimum: 5, category: 'Tecnología', dependency: 'Operaciones' } })
    assert.equal(edited.status, 200)
    assert.equal(edited.data.name, 'Editado'); assert.equal(edited.data.status, 'Stock bajo')
  })

  it('solo Supervisor/Administrador borra productos y entidades', async () => {
    const creado = await api('/api/products', { method: 'POST', token: signToken(), body: { name: 'Borrable', code: 'PRD-DEL-1', quantity: 1, minimum: 0 } })
    const asOperador = await api(`/api/products/${creado.data.id}`, { method: 'DELETE', token: signToken() })
    assert.equal(asOperador.status, 403)
    const asSupervisor = await api(`/api/products/${creado.data.id}`, { method: 'DELETE', token: signToken({ nexo_role: 'Supervisor' }) })
    assert.equal(asSupervisor.status, 200)
    const boot = await api('/api/bootstrap', { token: signToken() })
    assert.ok(!boot.data.products.some((p) => p.id === creado.data.id))

    const cat = await api('/api/entities', { method: 'POST', token: signToken(), body: { kind: 'categories', record: { name: 'Temporal', code: 'CAT-TMP' } } })
    assert.equal(cat.status, 201)
    const editedCat = await api(`/api/entities/categories/${cat.data.id}`, { method: 'PUT', token: signToken(), body: { record: { name: 'Temporal II', code: 'CAT-TMP' } } })
    assert.equal(editedCat.status, 200); assert.equal(editedCat.data.name, 'Temporal II')
    const delCat = await api(`/api/entities/categories/${cat.data.id}`, { method: 'DELETE', token: signToken({ nexo_role: 'Supervisor' }) })
    assert.equal(delCat.status, 200)
  })

  it('ids inválidos responden 400 sin filtrar errores internos', async () => {
    const res = await api('/api/products/no-es-numero', { method: 'PUT', token: signToken(), body: { name: 'X', quantity: 1, minimum: 0 } })
    assert.equal(res.status, 400)
  })
})

describe('Etapa B (solo Firebase) · mapeos, credenciales y selección de almacén', () => {
  const CRED_KEYS = ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_SERVICE_ACCOUNT_BASE64', 'FIREBASE_SERVICE_ACCOUNT_PATH', 'GOOGLE_APPLICATION_CREDENTIALS', 'DATA_STORE']
  const withEnv = async (overrides, fn) => {
    const saved = {}
    for (const k of CRED_KEYS) { saved[k] = process.env[k]; delete process.env[k] }
    for (const [k, v] of Object.entries(overrides)) process.env[k] = v
    try { await fn() } finally {
      for (const k of CRED_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k] }
    }
  }

  it('mapProductDoc deriva el estado y conserva los campos de la API', () => {
    const mapped = mapProductDoc({ id: 5, code: 'P1', barcode: 'P1', name: 'X', brand: 'B', unit: 'Unidad', cost: 12.5, quantity: 2, minimum: 5, location: 'L', category: 'Tecnología', dependency: 'Operaciones', updated: '2026-01-01', _codeLower: 'p1' })
    assert.equal(mapped.category, 'Tecnología'); assert.equal(mapped.dependency, 'Operaciones')
    assert.equal(mapped.status, 'Stock bajo'); assert.equal(mapped.cost, 12.5)
    assert.equal(mapped._codeLower, undefined)
  })

  it('sin credenciales ni fallback local el almacén no está configurado (503)', async () => {
    await withEnv({}, async () => {
      const store = createDataStore({ root: '.', allowJsonFallback: false })
      assert.equal(store.mode, 'unconfigured')
      await assert.rejects(() => store.bootstrap(), (err) => err.status === 503)
    })
  })

  it('DATA_STORE=firestore selecciona el almacén Firestore', async () => {
    await withEnv({ DATA_STORE: 'firestore' }, async () => {
      assert.equal(createDataStore({ root: '.', allowJsonFallback: false }).mode, 'firestore')
    })
  })

  it('detecta la fuente de credenciales Admin sin cargar el SDK', async () => {
    await withEnv({}, async () => {
      assert.equal(adminCredentialSource(), null)
      assert.equal(hasAdminCredentialsConfig(), false)
    })
    await withEnv({ FIREBASE_SERVICE_ACCOUNT_BASE64: 'e30=' }, async () => {
      assert.equal(adminCredentialSource(), 'base64')
      assert.equal(hasAdminCredentialsConfig(), true)
    })
    await withEnv({ FIREBASE_SERVICE_ACCOUNT_PATH: '/ruta/que/no/existe.json' }, async () => {
      assert.equal(adminCredentialSource(), 'missing-path')
      assert.equal(hasAdminCredentialsConfig(), false)
    })
  })
})
