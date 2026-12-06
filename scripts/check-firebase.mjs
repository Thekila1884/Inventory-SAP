import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adminCredentialSource, getDb } from '../firebaseAdmin.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
try { process.loadEnvFile(join(root, '.env')) } catch { /* sin .env: se usan variables del entorno */ }

const source = adminCredentialSource()
if (source === null) {
  console.error('Falta la credencial de servidor de Firebase Admin.')
  console.error('Define FIREBASE_SERVICE_ACCOUNT_PATH (archivo JSON de la cuenta de servicio) en .env — ver .env.example.')
  process.exit(2)
}
if (source === 'missing-path') {
  console.error('FIREBASE_SERVICE_ACCOUNT_PATH apunta a un archivo que no existe. Revisa la ruta en .env.')
  process.exit(2)
}

try {
  const db = await getDb()
  const collections = await db.listCollections()
  const names = collections.map((c) => c.id).sort()
  console.log(`OK · Conexión con Firestore correcta (credencial ${source}). Colecciones: ${names.length ? names.join(', ') : '(ninguna todavía)'}`)
  process.exit(0)
} catch (error) {
  console.error(`No se pudo conectar con Firestore: ${error.message}`)
  console.error('Revisa FIREBASE_SERVICE_ACCOUNT_PATH / FIREBASE_PROJECT_ID y que la cuenta de servicio tenga permisos de Firestore.')
  process.exit(1)
}
