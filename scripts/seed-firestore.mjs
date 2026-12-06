import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDb } from '../firebaseAdmin.mjs'

/*
 * Siembra datos DEMO en Firestore (equivalentes al JSON semilla).
 * Uso: npm run db:seed            (se niega si ya hay productos)
 *      npm run db:seed -- --force (re-aplica con merge, IDs deterministas)
 * Requiere la credencial Admin en .env (ver .env.example).
 */

const root = dirname(dirname(fileURLToPath(import.meta.url)))
try { process.loadEnvFile(join(root, '.env')) } catch { /* sin .env: variables del entorno */ }

const SEED = {
  categories: [
    { id: 1, name: 'Tecnología', code: 'CAT-001', description: 'Equipos y periféricos', status: 'Activo' },
    { id: 2, name: 'Mobiliario', code: 'CAT-002', description: 'Muebles de oficina', status: 'Activo' },
    { id: 3, name: 'Papelería', code: 'CAT-003', description: 'Consumibles de oficina', status: 'Activo' },
    { id: 4, name: 'Mantenimiento', code: 'CAT-004', description: 'Herramientas y mantenimiento', status: 'Activo' }
  ],
  dependencies: [
    { id: 1, name: 'Administración', code: 'DEP-001', description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' },
    { id: 2, name: 'Tecnología', code: 'DEP-002', description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' },
    { id: 3, name: 'Operaciones', code: 'DEP-003', description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' },
    { id: 4, name: 'Mantenimiento', code: 'DEP-004', description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' },
    { id: 5, name: 'Recursos Humanos', code: 'DEP-005', description: 'Dependencia operativa', responsible: 'Responsable asignado', location: 'Sede principal', phone: '', email: '', status: 'Activo', createdAt: '2026-01-08' }
  ],
  suppliers: [
    { id: 1, name: 'Tech Supply', company: 'Tech Supply S.A.', phone: '', email: 'ventas@techsupply.co', address: '', contact: 'Mariana Gil', status: 'Activo', createdAt: '2026-01-08' }
  ],
  users: [
    { id: 1, firstName: 'Juan', lastName: 'Delgado', username: 'jdelgado', email: 'juan@acme.co', phone: '+57 300 555 0101', role: 'Administrador', dependency: 'Administración', status: 'Activo', createdAt: '2026-01-08' }
  ],
  products: [
    { id: 1, code: 'PRD-0001', barcode: 'PRD-0001', name: 'Monitor Dell 24”', category: 'Tecnología', brand: 'Dell', unit: 'Unidad', cost: 245, quantity: 48, minimum: 15, location: 'Almacén central', dependency: 'Administración', status: 'En stock', updated: 'Hoy, 10:42' },
    { id: 2, code: 'PRD-0028', barcode: 'PRD-0028', name: 'Silla ergonómica Pro', category: 'Mobiliario', brand: 'Ergo', unit: 'Unidad', cost: 180, quantity: 12, minimum: 20, location: 'Almacén central', dependency: 'Recursos Humanos', status: 'Stock bajo', updated: 'Hoy, 09:18' },
    { id: 3, code: 'PRD-0114', barcode: 'PRD-0114', name: 'Resma papel carta', category: 'Papelería', brand: 'PapelPlus', unit: 'Paquete', cost: 6.5, quantity: 0, minimum: 50, location: 'Bodega norte', dependency: 'Operaciones', status: 'Agotado', updated: 'Ayer, 16:30' },
    { id: 4, code: 'PRD-0087', barcode: 'PRD-0087', name: 'Teclado inalámbrico', category: 'Tecnología', brand: 'Logitech', unit: 'Unidad', cost: 34, quantity: 86, minimum: 25, location: 'Almacén central', dependency: 'Tecnología', status: 'En stock', updated: 'Ayer, 14:05' },
    { id: 5, code: 'PRD-0201', barcode: 'PRD-0201', name: 'Kit de herramientas', category: 'Mantenimiento', brand: 'Stanley', unit: 'Kit', cost: 75, quantity: 7, minimum: 10, location: 'Bodega sur', dependency: 'Mantenimiento', status: 'Stock bajo', updated: '12 Jun, 11:20' }
  ]
}

try {
  const db = await getDb()
  const force = process.argv.includes('--force')
  const existing = await db.collection('products').limit(1).get()
  if (!existing.empty && !force) {
    console.error('Ya hay productos en Firestore. Si quieres re-aplicar la demo, ejecuta: npm run db:seed -- --force')
    process.exit(1)
  }
  let batch = db.batch()
  let ops = 0
  for (const [collection, rows] of Object.entries(SEED)) {
    for (const row of rows) {
      const lower = {}
      if (row.code) lower._codeLower = String(row.code).toLowerCase()
      if (row.username) lower._usernameLower = row.username.toLowerCase()
      if (row.email) lower._emailLower = row.email.toLowerCase()
      if (row.barcode) lower._barcodeLower = row.barcode.toLowerCase()
      batch.set(db.collection(collection).doc(`seed-${collection}-${row.id}`), { ...row, ...lower }, { merge: true })
      ops++
      if (ops % 400 === 0) { await batch.commit(); batch = db.batch() }
    }
  }
  await batch.commit()
  console.log(`OK · Demo sembrada en Firestore (${ops} documentos). Inicia sesión en /panel para verla.`)
} catch (error) {
  console.error(`No se pudo sembrar Firestore: ${error.message}`)
  process.exit(1)
}
