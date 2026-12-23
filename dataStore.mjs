import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getDb, hasAdminCredentialsConfig, AdminNotConfiguredError } from './firebaseAdmin.mjs'

/*
 * Capa de persistencia de Nexo — solo Firebase.
 * - Modo Firestore (producción): Firebase Admin SDK solo en servidor.
 *   El navegador nunca accede directo a Firestore (reglas: denegar todo;
 *   el Admin SDK omite reglas). Los movimientos son transaccionales.
 * - Modo JSON (deprecado, solo desarrollo/tests): data/inventory.json.
 * - Sin configurar: las operaciones fallan con 503 (fail-closed).
 */

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status } }

const statusFor = (quantity, minimum) => quantity === 0 ? 'Agotado' : quantity < minimum ? 'Stock bajo' : 'En stock'

/* ---------------- Mapeos documento (Firestore) → forma de la API/front ---------------- */

export function mapProductDoc(d = {}) {
  return {
    id: d.id, code: d.code, barcode: d.barcode, name: d.name,
    category: d.category ?? '', brand: d.brand ?? 'Sin marca', unit: d.unit ?? 'Unidad',
    cost: Number(d.cost ?? 0), quantity: d.quantity, minimum: d.minimum,
    location: d.location ?? '', dependency: d.dependency ?? '',
    status: statusFor(Number(d.quantity ?? 0), Number(d.minimum ?? 0)),
    updated: d.updated ?? ''
  }
}

export function mapMovementDoc(d = {}) {
  return {
    id: String(d.id), productId: d.productId, type: d.type, quantity: d.quantity,
    origin: d.origin ?? '', destination: d.destination ?? '', reason: d.reason ?? '',
    supplier: d.supplier ?? '', notes: d.notes ?? '',
    product: d.product ?? '', code: d.code ?? '',
    previousStock: d.previousStock, nextStock: d.nextStock,
    user: d.user ?? '', date: d.date ?? ''
  }
}

export function mapEntityDoc(collection, d = {}) {
  if (collection === 'users') return { id: d.id, firstName: d.firstName, lastName: d.lastName, username: d.username, email: d.email, phone: d.phone ?? '', role: d.role, dependency: d.dependency ?? '', status: d.status, createdAt: d.createdAt }
  if (collection === 'dependencies') return { id: d.id, name: d.name, code: d.code ?? '', description: d.description ?? '', responsible: d.responsible ?? '', location: d.location ?? '', phone: d.phone ?? '', email: d.email ?? '', status: d.status, createdAt: d.createdAt }
  if (collection === 'categories') return { id: d.id, name: d.name, code: d.code ?? '', description: d.description ?? '', status: d.status, createdAt: d.createdAt }
  return { id: d.id, name: d.name, company: d.company, phone: d.phone ?? '', email: d.email ?? '', address: d.address ?? '', contact: d.contact ?? '', status: d.status, createdAt: d.createdAt }
}

const labelFor = (identity) => identity.localDev ? 'Desarrollo local (sin autenticación)' : (identity.name || identity.email || identity.sub)

/* ---------------- Modo JSON (legado, solo desarrollo/tests) ---------------- */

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

function createJsonStore(root) {
  const dataPath = join(root, 'data', 'inventory.json')
  mkdirSync(dirname(dataPath), { recursive: true })
  if (!existsSync(dataPath)) writeFileSync(dataPath, JSON.stringify(seed, null, 2), { mode: 0o600 })
  const readDb = () => {
    try { return JSON.parse(readFileSync(dataPath, 'utf8')) }
    catch (error) { console.error('[nexo] No se pudo leer la base de datos local:', error.message); throw new HttpError(500, 'Error interno del servidor') }
  }
  const writeDb = (db) => { const tmp = `${dataPath}.tmp`; writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 }); renameSync(tmp, dataPath) }
  const nextId = (items) => items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1

  return {
    mode: 'json',
    async hasAnyAuthProfile() { return readDb().movements.length > 0 },
    async ensureAuthProfile() { /* el modo JSON no persiste perfiles */ },
    async savePasswordReset(record) { const db = readDb(); db.passwordResets = db.passwordResets || []; db.passwordResets.push(record); writeDb(db) },
    async getPasswordReset(tokenHash) { return (readDb().passwordResets || []).find((r) => r.tokenHash === tokenHash) || null },
    async markPasswordResetUsed(tokenHash) { const db = readDb(); const rec = (db.passwordResets || []).find((r) => r.tokenHash === tokenHash); if (rec) { rec.used = true; writeDb(db) } },
    async getMembership(uid) { return (readDb().memberships || []).find((item) => item.uid === uid) || null },
    async saveMembership(uid, data) {
      const db = readDb(); db.memberships = db.memberships || [];
      const index = db.memberships.findIndex((item) => item.uid === uid);
      const record = { uid, ...data };
      if (index >= 0) db.memberships[index] = record; else db.memberships.push(record);
      writeDb(db); return record;
    },
    async getCompany(id) { return (readDb().companies || []).find((item) => item.id === id) || null },
    async getCompanyByCode(code) { return (readDb().companies || []).find((item) => item.code === code) || null },
    async createCompany(data) {
      const db = readDb(); db.companies = db.companies || [];
      const company = { id: `cmp-${Date.now().toString(36)}`, ...data };
      db.companies.push(company); writeDb(db); return company;
    },
    async bootstrap() { return readDb() },
    async createProduct(clean) {
      const db = readDb()
      const id = nextId(db.products)
      const code = clean.code || `PRD-${String(id).padStart(4, '0')}`
      if (db.products.some((p) => p.code === code || p.barcode === (clean.barcode || code))) throw new HttpError(409, 'Ya existe un producto con ese código o código de barras')
      const product = { ...clean, id, code, barcode: clean.barcode || code, status: statusFor(clean.quantity, clean.minimum), updated: new Date().toISOString() }
      db.products.unshift(product); writeDb(db)
      return product
    },
    async createEntity(collection, clean) {
      const db = readDb()
      const duplicate =
        (collection === 'users' && db.users.some((u) => u.username?.toLowerCase() === clean.username.toLowerCase() || u.email?.toLowerCase() === clean.email.toLowerCase())) ||
        (clean.code && db[collection].some((r) => r.code === clean.code))
      if (duplicate) throw new HttpError(409, 'Ya existe un registro con ese usuario, correo o código')
      const record = { ...clean, id: nextId(db[collection]), createdAt: new Date().toISOString().slice(0, 10) }
      db[collection].unshift(record); writeDb(db)
      return record
    },
    async updateProduct(id, clean) {
      const db = readDb()
      const index = db.products.findIndex((p) => p.id === id)
      if (index < 0) throw new HttpError(404, 'Producto no encontrado')
      const existing = db.products[index]
      const code = clean.code || existing.code
      const barcode = clean.barcode || code
      if (db.products.some((p) => p.id !== id && (p.code === code || p.barcode === barcode))) throw new HttpError(409, 'Ya existe un producto con ese código o código de barras')
      const product = { ...existing, ...clean, id, code, barcode, status: statusFor(clean.quantity, clean.minimum), updated: new Date().toISOString() }
      db.products[index] = product; writeDb(db)
      return product
    },
    async deleteProduct(id) {
      const db = readDb()
      const index = db.products.findIndex((p) => p.id === id)
      if (index < 0) throw new HttpError(404, 'Producto no encontrado')
      const [removed] = db.products.splice(index, 1); writeDb(db)
      return removed
    },
    async updateEntity(collection, id, clean) {
      const db = readDb()
      const index = db[collection].findIndex((r) => r.id === id)
      if (index < 0) throw new HttpError(404, 'Registro no encontrado')
      const duplicate =
        (collection === 'users' && db.users.some((u, i) => i !== index && (u.username?.toLowerCase() === clean.username.toLowerCase() || u.email?.toLowerCase() === clean.email.toLowerCase()))) ||
        (clean.code && db[collection].some((r, i) => i !== index && r.code === clean.code))
      if (duplicate) throw new HttpError(409, 'Ya existe un registro con ese usuario, correo o código')
      const record = { ...db[collection][index], ...clean, id, createdAt: db[collection][index].createdAt }
      db[collection][index] = record; writeDb(db)
      return record
    },
    async deleteEntity(collection, id) {
      const db = readDb()
      const index = db[collection].findIndex((r) => r.id === id)
      if (index < 0) throw new HttpError(404, 'Registro no encontrado')
      const [removed] = db[collection].splice(index, 1); writeDb(db)
      return removed
    },
    async createMovement(clean, identity) {
      const db = readDb()
      const product = db.products.find((item) => item.id === clean.productId)
      if (!product) throw new HttpError(404, 'Producto no encontrado')
      if (clean.type === 'Salida' && clean.quantity > product.quantity) throw new HttpError(409, `Stock insuficiente: ${product.quantity} disponibles`)
      const previousStock = product.quantity
      const nextStock = clean.type === 'Entrada' ? previousStock + clean.quantity : clean.type === 'Salida' ? previousStock - clean.quantity : previousStock
      product.quantity = nextStock; product.status = statusFor(nextStock, product.minimum); product.updated = new Date().toISOString()
      if (clean.type === 'Transferencia' && clean.destination) product.dependency = clean.destination
      const movement = { id: `MOV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ...clean, product: product.name, code: product.code, previousStock, nextStock, user: labelFor(identity), date: new Date().toISOString() }
      db.movements.unshift(movement); writeDb(db)
      return { movement, product }
    }
  }
}

/* ---------------- Modo Firestore (Admin SDK, solo servidor) ---------------- */

function createFirestoreStore() {
  const dbOr503 = async () => {
    try { return await getDb() }
    catch (error) {
      if (error instanceof AdminNotConfiguredError) throw new HttpError(503, 'La base de datos de Firebase no está configurada en el servidor')
      throw error
    }
  }
  const today = () => new Date().toISOString().slice(0, 10)

  return {
    mode: 'firestore',
    async hasAnyAuthProfile() {
      const db = await dbOr503()
      const snap = await db.collection('authProfiles').limit(1).get()
      return !snap.empty
    },
    async ensureAuthProfile(identity) {
      if (!identity || identity.localDev || !identity.sub) return
      const db = await dbOr503()
      await db.collection('authProfiles').doc(identity.sub).set({
        firebaseUid: identity.sub, email: identity.email || '', displayName: identity.name || identity.email || identity.sub,
        role: identity.role, lastSeenAt: new Date().toISOString(), createdAt: today()
      }, { merge: true })
    },
    async savePasswordReset(record) {
      const db = await dbOr503()
      await db.collection('passwordResets').doc(record.tokenHash).set(record)
    },
    async getPasswordReset(tokenHash) {
      const db = await dbOr503()
      const snap = await db.collection('passwordResets').doc(tokenHash).get()
      return snap.exists ? snap.data() : null
    },
    async markPasswordResetUsed(tokenHash) {
      const db = await dbOr503()
      await db.collection('passwordResets').doc(tokenHash).update({ used: true })
    },
    async getMembership(uid) {
      const db = await dbOr503();
      const snapshot = await db.collection('memberships').doc(uid).get();
      return snapshot.exists ? { uid, ...snapshot.data() } : null;
    },
    async saveMembership(uid, data) {
      const db = await dbOr503();
      await db.collection('memberships').doc(uid).set({ ...data, uid }, { merge: true });
      return { uid, ...data };
    },
    async getCompany(id) {
      const db = await dbOr503();
      const snapshot = await db.collection('companies').doc(id).get();
      return snapshot.exists ? { id, ...snapshot.data() } : null;
    },
    async getCompanyByCode(code) {
      const db = await dbOr503();
      const snapshot = await db.collection('companies').where('code', '==', code).limit(1).get();
      return snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
    },
    async createCompany(data) {
      const db = await dbOr503();
      const ref = db.collection('companies').doc();
      await ref.set({ ...data, id: ref.id });
      return { id: ref.id, ...data };
    },
    async bootstrap() {
      const db = await dbOr503()
      const [products, users, dependencies, categories, suppliers, movements] = await Promise.all([
        db.collection('products').orderBy('id', 'desc').get(),
        db.collection('users').orderBy('id', 'desc').get(),
        db.collection('dependencies').orderBy('id', 'desc').get(),
        db.collection('categories').orderBy('id', 'desc').get(),
        db.collection('suppliers').orderBy('id', 'desc').get(),
        db.collection('movements').orderBy('date', 'desc').limit(500).get()
      ])
      const docs = (snap) => snap.docs.map((d) => d.data())
      return {
        products: docs(products).map(mapProductDoc),
        users: docs(users).map((d) => mapEntityDoc('users', d)),
        dependencies: docs(dependencies).map((d) => mapEntityDoc('dependencies', d)),
        categories: docs(categories).map((d) => mapEntityDoc('categories', d)),
        suppliers: docs(suppliers).map((d) => mapEntityDoc('suppliers', d)),
        movements: docs(movements).map(mapMovementDoc)
      }
    },
    async createProduct(clean) {
      const db = await dbOr503()
      const code = clean.code || `PRD-${Date.now().toString(36).toUpperCase()}`
      const barcode = clean.barcode || code
      return db.runTransaction(async (tx) => {
        const dupCode = await tx.get(db.collection('products').where('_codeLower', '==', code.toLowerCase()).limit(1))
        const dupBarcode = await tx.get(db.collection('products').where('_barcodeLower', '==', barcode.toLowerCase()).limit(1))
        if (!dupCode.empty || !dupBarcode.empty) throw new HttpError(409, 'Ya existe un producto con ese código o código de barras')
        const maxSnap = await tx.get(db.collection('products').orderBy('id', 'desc').limit(1))
        const id = maxSnap.empty ? 1 : Number(maxSnap.docs[0].data().id || 0) + 1
        const product = { ...clean, id, code, barcode, status: statusFor(clean.quantity, clean.minimum), updated: new Date().toISOString(), _codeLower: code.toLowerCase(), _barcodeLower: barcode.toLowerCase() }
        tx.set(db.collection('products').doc(), product)
        return mapProductDoc(product)
      })
    },
    async createEntity(collection, clean) {
      const db = await dbOr503()
      const hidden = collection === 'users'
        ? { _usernameLower: clean.username.toLowerCase(), _emailLower: clean.email.toLowerCase() }
        : (clean.code ? { _codeLower: clean.code.toLowerCase() } : {})
      return db.runTransaction(async (tx) => {
        const checks = []
        if (collection === 'users') {
          checks.push(db.collection('users').where('_usernameLower', '==', clean.username.toLowerCase()).limit(1))
          checks.push(db.collection('users').where('_emailLower', '==', clean.email.toLowerCase()).limit(1))
        } else if (clean.code) {
          checks.push(db.collection(collection).where('_codeLower', '==', clean.code.toLowerCase()).limit(1))
        }
        for (const q of checks) {
          const snap = await tx.get(q)
          if (!snap.empty) throw new HttpError(409, 'Ya existe un registro con ese usuario, correo o código')
        }
        const maxSnap = await tx.get(db.collection(collection).orderBy('id', 'desc').limit(1))
        const id = maxSnap.empty ? 1 : Number(maxSnap.docs[0].data().id || 0) + 1
        const record = { ...clean, ...hidden, id, createdAt: today() }
        tx.set(db.collection(collection).doc(), record)
        return mapEntityDoc(collection, record)
      })
    },
    async updateProduct(id, clean) {
      const db = await dbOr503()
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(db.collection('products').where('id', '==', id).limit(1))
        if (snap.empty) throw new HttpError(404, 'Producto no encontrado')
        const ref = snap.docs[0].ref
        const existing = snap.docs[0].data()
        const code = clean.code || existing.code
        const barcode = clean.barcode || code
        const dupCode = await tx.get(db.collection('products').where('_codeLower', '==', code.toLowerCase()).limit(5))
        const dupBarcode = await tx.get(db.collection('products').where('_barcodeLower', '==', barcode.toLowerCase()).limit(5))
        if (dupCode.docs.some((d) => d.id !== ref.id) || dupBarcode.docs.some((d) => d.id !== ref.id)) throw new HttpError(409, 'Ya existe un producto con ese código o código de barras')
        const updated = new Date().toISOString()
        const status = statusFor(clean.quantity, clean.minimum)
        tx.update(ref, { ...clean, code, barcode, status, updated, _codeLower: code.toLowerCase(), _barcodeLower: barcode.toLowerCase() })
        return mapProductDoc({ ...existing, ...clean, code, barcode, status, updated })
      })
    },
    async deleteProduct(id) {
      const db = await dbOr503()
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(db.collection('products').where('id', '==', id).limit(1))
        if (snap.empty) throw new HttpError(404, 'Producto no encontrado')
        tx.delete(snap.docs[0].ref)
        return mapProductDoc(snap.docs[0].data())
      })
    },
    async updateEntity(collection, id, clean) {
      const db = await dbOr503()
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(db.collection(collection).where('id', '==', id).limit(1))
        if (snap.empty) throw new HttpError(404, 'Registro no encontrado')
        const ref = snap.docs[0].ref
        const existing = snap.docs[0].data()
        const checks = []
        if (collection === 'users') {
          checks.push(db.collection('users').where('_usernameLower', '==', clean.username.toLowerCase()).limit(5))
          checks.push(db.collection('users').where('_emailLower', '==', clean.email.toLowerCase()).limit(5))
        } else if (clean.code) {
          checks.push(db.collection(collection).where('_codeLower', '==', clean.code.toLowerCase()).limit(5))
        }
        for (const q of checks) {
          const dup = await tx.get(q)
          if (dup.docs.some((d) => d.id !== ref.id)) throw new HttpError(409, 'Ya existe un registro con ese usuario, correo o código')
        }
        const hidden = collection === 'users'
          ? { _usernameLower: clean.username.toLowerCase(), _emailLower: clean.email.toLowerCase() }
          : (clean.code ? { _codeLower: clean.code.toLowerCase() } : {})
        tx.update(ref, { ...clean, ...hidden })
        return mapEntityDoc(collection, { ...existing, ...clean, ...hidden })
      })
    },
    async deleteEntity(collection, id) {
      const db = await dbOr503()
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(db.collection(collection).where('id', '==', id).limit(1))
        if (snap.empty) throw new HttpError(404, 'Registro no encontrado')
        tx.delete(snap.docs[0].ref)
        return mapEntityDoc(collection, snap.docs[0].data())
      })
    },
    async createMovement(clean, identity) {
      const db = await dbOr503()
      const label = labelFor(identity)
      return db.runTransaction(async (tx) => {
        const productSnap = await tx.get(db.collection('products').where('id', '==', clean.productId).limit(1))
        if (productSnap.empty) throw new HttpError(404, 'Producto no encontrado')
        const productRef = productSnap.docs[0].ref
        const product = productSnap.docs[0].data()
        const profileRef = identity.localDev ? null : db.collection('authProfiles').doc(identity.sub)
        const profileSnap = profileRef ? await tx.get(profileRef) : null
        if (clean.type === 'Salida' && clean.quantity > product.quantity) throw new HttpError(409, `Stock insuficiente: ${product.quantity} disponibles`)
        const previousStock = product.quantity
        const nextStock = clean.type === 'Entrada' ? previousStock + clean.quantity : clean.type === 'Salida' ? previousStock - clean.quantity : previousStock
        const updatedProduct = {
          ...product, quantity: nextStock, status: statusFor(nextStock, product.minimum), updated: new Date().toISOString(),
          dependency: clean.type === 'Transferencia' && clean.destination ? clean.destination : product.dependency
        }
        tx.update(productRef, { quantity: updatedProduct.quantity, status: updatedProduct.status, updated: updatedProduct.updated, dependency: updatedProduct.dependency })
        const movement = {
          id: `MOV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...clean, product: product.name, code: product.code, previousStock, nextStock,
          user: label, date: new Date().toISOString()
        }
        tx.set(db.collection('movements').doc(), movement)
        if (profileRef) {
          tx.set(profileRef, {
            firebaseUid: identity.sub, email: identity.email || '', displayName: identity.name || label,
            role: identity.role, lastSeenAt: new Date().toISOString(),
            createdAt: profileSnap?.exists ? profileSnap.data().createdAt : today()
          }, { merge: true })
        }
        return { movement, product: mapProductDoc(updatedProduct) }
      })
    }
  }
}

function createUnavailableStore() {
  const fail = async () => { throw new HttpError(503, 'La base de datos no está configurada en el servidor') }
  return { mode: 'unconfigured', bootstrap: fail, createProduct: fail, createEntity: fail, createMovement: fail, hasAnyAuthProfile: async () => false, ensureAuthProfile: async () => {}, savePasswordReset: fail, getPasswordReset: fail, markPasswordResetUsed: fail, updateProduct: fail, deleteProduct: fail, updateEntity: fail, deleteEntity: fail }
}

export function createDataStore({ root, allowJsonFallback = false }) {
  const explicit = (process.env.DATA_STORE || '').trim().toLowerCase()
  if (explicit === 'json') return createJsonStore(root)
  if (explicit === 'firestore') return createFirestoreStore()
  if (hasAdminCredentialsConfig()) return createFirestoreStore()
  if (allowJsonFallback) return createJsonStore(root)
  return createUnavailableStore()
}
