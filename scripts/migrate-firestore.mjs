import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDb } from '../firebaseAdmin.mjs'

/*
 * Copia los datos (documentos) de Firestore del proyecto actual al proyecto
 * destino indicado por FIREBASE_DEST_SERVICE_ACCOUNT_PATH (JSON de cuenta de
 * servicio del proyecto nuevo). Las cuentas de Authentication NO se migran:
 * cada persona vuelve a entrar con Google y su usuario se crea en el destino.
 * Uso: FIREBASE_DEST_SERVICE_ACCOUNT_PATH=ruta.json npm run db:migrate
 *      (se niega si el destino ya tiene productos, salvo --force)
 */

const root = dirname(dirname(fileURLToPath(import.meta.url)))
try { process.loadEnvFile(join(root, '.env')) } catch { /* sin .env: variables del entorno */ }

const destPath = (process.env.FIREBASE_DEST_SERVICE_ACCOUNT_PATH || '').trim()
if (!destPath) {
  console.error('Falta FIREBASE_DEST_SERVICE_ACCOUNT_PATH (ruta al JSON de la cuenta de servicio del proyecto destino).')
  process.exit(2)
}

const COLLECTIONS = ['products', 'users', 'dependencies', 'categories', 'suppliers', 'movements']

try {
  const [{ initializeApp, cert }, { getFirestore }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/firestore')
  ])
  const destSa = JSON.parse(readFileSync(destPath, 'utf8'))
  const destApp = initializeApp({ credential: cert(destSa), projectId: destSa.project_id }, 'destino-migracion')
  const destDb = getFirestore(destApp)
  const sourceDb = await getDb()

  const existing = await destDb.collection('products').limit(1).get()
  if (!existing.empty && !process.argv.includes('--force')) {
    console.error('El destino ya tiene productos. Usa --force solo si quieres sobrescribir la demo.')
    process.exit(1)
  }

  let total = 0
  for (const name of COLLECTIONS) {
    const snap = await sourceDb.collection(name).get()
    let batch = destDb.batch()
    let ops = 0
    for (const doc of snap.docs) {
      batch.set(destDb.collection(name).doc(doc.id), doc.data(), { merge: true })
      ops++; total++
      if (ops % 400 === 0) { await batch.commit(); batch = destDb.batch() }
    }
    await batch.commit()
    console.log(`${name}: ${snap.size} documentos`)
  }
  console.log(`OK · Migración completa hacia el proyecto destino (${total} documentos).`)
} catch (error) {
  console.error(`No se pudo migrar: ${error.message}`)
  process.exit(1)
}
