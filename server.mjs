import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const dataPath = join(root, 'data', 'inventory.json')
mkdirSync(dirname(dataPath), { recursive: true })

const seed = {
  products: [
    { id: 1, code: 'PRD-0001', name: 'Monitor Dell 24”', category: 'Tecnología', quantity: 48, minimum: 15, location: 'Almacén central', dependency: 'Administración', updated: 'Hoy, 10:42', status: 'En stock', brand: 'Dell', unit: 'Unidad', cost: 245, barcode: 'PRD-0001' },
    { id: 2, code: 'PRD-0028', name: 'Silla ergonómica Pro', category: 'Mobiliario', quantity: 12, minimum: 20, location: 'Almacén central', dependency: 'Recursos Humanos', updated: 'Hoy, 09:18', status: 'Stock bajo', brand: 'Ergo', unit: 'Unidad', cost: 180, barcode: 'PRD-0028' },
    { id: 3, code: 'PRD-0114', name: 'Resma papel carta', category: 'Papelería', quantity: 0, minimum: 50, location: 'Bodega norte', dependency: 'Operaciones', updated: 'Ayer, 16:30', status: 'Agotado', brand: 'PapelPlus', unit: 'Paquete', cost: 6.5, barcode: 'PRD-0114' },
    { id: 4, code: 'PRD-0087', name: 'Teclado inalámbrico', category: 'Tecnología', quantity: 86, minimum: 25, location: 'Almacén central', dependency: 'Tecnología', updated: 'Ayer, 14:05', status: 'En stock', brand: 'Logitech', unit: 'Unidad', cost: 34, barcode: 'PRD-0087' },
    { id: 5, code: 'PRD-0201', name: 'Kit de herramientas', category: 'Mantenimiento', quantity: 7, minimum: 10, location: 'Bodega sur', dependency: 'Mantenimiento', updated: '12 Jun, 11:20', status: 'Stock bajo', brand: 'Stanley', unit: 'Kit', cost: 75, barcode: 'PRD-0201' }
  ],
  users: [{ id: 1, firstName: 'Juan', lastName: 'Delgado', username: 'jdelgado', email: 'juan@acme.co', phone: '+57 300 555 0101', role: 'Administrador', dependency: 'Administración', status: 'Activo', createdAt: '2026-01-08' }],
  dependencies: ['Administración', 'Tecnología', 'Operaciones', 'Mantenimiento'].map((name, index) => ({ id: index + 1, name, code: `DEP-${String(index + 1).padStart(3, '0')}`, description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' })),
  categories: [{ id: 1, name: 'Tecnología', code: 'CAT-001', description: 'Equipos y periféricos', status: 'Activo' }, { id: 2, name: 'Mobiliario', code: 'CAT-002', description: 'Muebles de oficina', status: 'Activo' }, { id: 3, name: 'Papelería', code: 'CAT-003', description: 'Consumibles de oficina', status: 'Activo' }],
  suppliers: [{ id: 1, name: 'Tech Supply', company: 'Tech Supply S.A.', phone: '', email: 'ventas@techsupply.co', address: '', contact: 'Mariana Gil', status: 'Activo' }],
  movements: []
}

if (!existsSync(dataPath)) writeFileSync(dataPath, JSON.stringify(seed, null, 2))
const readDb = () => JSON.parse(readFileSync(dataPath, 'utf8'))
const writeDb = (db) => { const temporaryPath = `${dataPath}.tmp`; writeFileSync(temporaryPath, JSON.stringify(db, null, 2), { mode: 0o600 }); renameSync(temporaryPath, dataPath) }
const allowedOrigins = new Set((process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((origin) => origin.trim()))
const requestCounts = new Map()
const json = (response, status, payload, origin) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }
  if (origin && allowedOrigins.has(origin)) { headers['Access-Control-Allow-Origin'] = origin; headers.Vary = 'Origin' }
  response.writeHead(status, headers); response.end(JSON.stringify(payload))
}
const body = async (request) => {
  const maxBytes = 64 * 1024
  const declaredLength = Number(request.headers['content-length'] || 0)
  if (declaredLength > maxBytes) throw new Error('Payload demasiado grande')
  let raw = ''; for await (const chunk of request) { raw += chunk; if (Buffer.byteLength(raw) > maxBytes) throw new Error('Payload demasiado grande') }
  return raw ? JSON.parse(raw) : {}
}
const nextId = (items) => items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1
const statusFor = (quantity, minimum) => quantity === 0 ? 'Agotado' : quantity < minimum ? 'Stock bajo' : 'En stock'

const server = createServer(async (request, response) => {
  const origin = request.headers.origin
  if (request.method === 'OPTIONS') return json(response, 204, {}, origin)
  const client = request.socket.remoteAddress || 'unknown'
  const now = Date.now(); const windowStart = now - 60_000; const recent = (requestCounts.get(client) || []).filter((timestamp) => timestamp > windowStart)
  if (recent.length >= 120) return json(response, 429, { error: 'Demasiadas solicitudes; intenta de nuevo en un minuto' }, origin)
  recent.push(now); requestCounts.set(client, recent)
  const url = new URL(request.url, 'http://localhost')
  const parts = url.pathname.split('/').filter(Boolean)
  try {
    const db = readDb()
    if (origin && !allowedOrigins.has(origin)) return json(response, 403, { error: 'Origen no permitido' }, origin)
    if (request.method === 'GET' && url.pathname === '/api/health') return json(response, 200, { ok: true }, origin)
    if (request.method === 'GET' && url.pathname === '/api/bootstrap') return json(response, 200, db, origin)
    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'products') {
      const input = await body(request); const id = nextId(db.products); const code = input.code || `PRD-${String(id).padStart(4, '0')}`
      const product = { ...input, id, code, barcode: input.barcode || code, quantity: Number(input.quantity || 0), minimum: Number(input.minimum || 0), status: statusFor(Number(input.quantity || 0), Number(input.minimum || 0)), updated: new Date().toISOString() }
      db.products.unshift(product); writeDb(db); return json(response, 201, product, origin)
    }
    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'entities') {
      const input = await body(request); const collection = input.kind; if (!['users', 'dependencies', 'categories', 'suppliers'].includes(collection)) return json(response, 400, { error: 'Entidad no soportada' }, origin)
      const record = { ...input.record, id: nextId(db[collection]), createdAt: input.record.createdAt || new Date().toISOString().slice(0, 10) }
      db[collection].unshift(record); writeDb(db); return json(response, 201, record, origin)
    }
    if (request.method === 'POST' && parts[0] === 'api' && parts[1] === 'movements') {
      const input = await body(request); const product = db.products.find((item) => item.id === Number(input.productId))
      if (!product) return json(response, 404, { error: 'Producto no encontrado' }, origin)
      const quantity = Number(input.quantity); if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) return json(response, 400, { error: 'Cantidad inválida' }, origin)
      if (!['Entrada', 'Salida', 'Transferencia', 'Ajuste'].includes(input.type)) return json(response, 400, { error: 'Tipo de movimiento inválido' }, origin)
      if (input.type === 'Salida' && quantity > product.quantity) return json(response, 409, { error: `Stock insuficiente: ${product.quantity} disponibles` }, origin)
      const previousStock = product.quantity
      const nextStock = input.type === 'Entrada' ? previousStock + quantity : input.type === 'Salida' ? previousStock - quantity : previousStock
      product.quantity = nextStock; product.status = statusFor(nextStock, product.minimum); product.updated = new Date().toISOString()
      if (input.type === 'Transferencia' && input.destination) product.dependency = input.destination
      const movement = { id: `MOV-${Date.now()}`, ...input, product: product.name, code: product.code, quantity, previousStock, nextStock, user: input.user || 'Juan Delgado', date: new Date().toISOString() }
      db.movements.unshift(movement); writeDb(db); return json(response, 201, { movement, product }, origin)
    }
    return json(response, 404, { error: 'Ruta no encontrada' }, origin)
  } catch (error) { return json(response, error.message === 'Payload demasiado grande' ? 413 : 400, { error: error.message }, origin) }
})

const host = process.env.API_HOST || '127.0.0.1'
server.listen(Number(process.env.API_PORT || 8787), host, () => console.log(`Nexo API escuchando en http://${host}:${process.env.API_PORT || 8787}`))
