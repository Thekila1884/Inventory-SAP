import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

/*
 * Inicialización perezosa del Firebase Admin SDK (solo servidor).
 * El import de `firebase-admin` es dinámico para que el modo JSON
 * (desarrollo/tests) no dependa del paquete ni de credenciales.
 *
 * Credenciales admitidas (por orden):
 *  1. FIREBASE_SERVICE_ACCOUNT_JSON      — JSON completo de la cuenta de servicio.
 *  2. FIREBASE_SERVICE_ACCOUNT_BASE64    — el mismo JSON en base64 (útil en hosting).
 *  3. FIREBASE_SERVICE_ACCOUNT_PATH      — ruta a un archivo JSON (relativa a la raíz del proyecto).
 *  4. FIREBASE_SERVICE_ACCOUNT          — alias: acepta el JSON o el mismo en base64.
 *  5. GOOGLE_APPLICATION_CREDENTIALS     — ADC estándar de Google Cloud.
 * La cuenta de servicio es un secreto total: solo en servidor, nunca en git ni en el frontend.
 */

export class AdminNotConfiguredError extends Error {
  constructor(message) { super(message); this.status = 503 }
}

const genericCredential = () => (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim()

export function adminCredentialSource() {
  if ((process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()) return 'json'
  if ((process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim()) return 'base64'
  if (genericCredential()) return genericCredential().startsWith('{') ? 'json' : 'base64'
  const path = (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim()
  if (path) return existsSync(path) || existsSync(join(process.cwd(), path)) ? 'path' : 'missing-path'
  return null
}

export const hasAdminCredentialsConfig = () => adminCredentialSource() !== null && adminCredentialSource() !== 'missing-path'

/* Proyecto real de la credencial: manda la cuenta de servicio sobre la variable de entorno. */
export function expectedProjectId() {
  try {
    const serviceAccount = loadServiceAccount()
    if (serviceAccount?.project_id) return String(serviceAccount.project_id).trim()
  } catch { /* credencial inválida: se usa la variable de entorno */ }
  return (process.env.FIREBASE_PROJECT_ID || '').trim()
}

function normalizeServiceAccount(raw) {
  const sa = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!sa || typeof sa !== 'object' || !sa.project_id || !sa.client_email || !sa.private_key) {
    throw new AdminNotConfiguredError('La credencial de Firebase Admin no es válida')
  }
  return { ...sa, private_key: String(sa.private_key).replace(/\\n/g, '\n') }
}

function loadServiceAccount() {
  const inlineJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()
  if (inlineJson) return normalizeServiceAccount(inlineJson)
  const base64 = (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim()
  if (base64) return normalizeServiceAccount(Buffer.from(base64, 'base64').toString('utf8'))
  const generic = genericCredential()
  if (generic) return normalizeServiceAccount(generic.startsWith('{') ? generic : Buffer.from(generic, 'base64').toString('utf8'))
  const configuredPath = (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim()
  if (configuredPath) {
    const resolved = isAbsolute(configuredPath) ? configuredPath : join(process.cwd(), configuredPath)
    if (!existsSync(resolved)) throw new AdminNotConfiguredError('No se encontró el archivo de la cuenta de servicio de Firebase')
    return normalizeServiceAccount(readFileSync(resolved, 'utf8'))
  }
  return null
}

let appPromise = null

export async function getAdminApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const { initializeApp, getApps, cert } = await import('firebase-admin/app')
      const serviceAccount = loadServiceAccount()
      const projectId = serviceAccount?.project_id || (process.env.FIREBASE_PROJECT_ID || '').trim() || ''
      return getApps()[0] || initializeApp(
        serviceAccount
          ? { credential: cert(serviceAccount), projectId }
          : { projectId: projectId || undefined }
      )
    })().catch((error) => {
      appPromise = null
      if (error instanceof AdminNotConfiguredError) throw error
      console.error('[nexo] No se pudo inicializar Firebase Admin:', error.message)
      throw new AdminNotConfiguredError('La base de datos de Firebase no está configurada en el servidor')
    })
  }
  return appPromise
}

export async function getDb() {
  const app = await getAdminApp()
  const { getFirestore } = await import('firebase-admin/firestore')
  return getFirestore(app)
}

export async function getAdminAuth() {
  const app = await getAdminApp()
  const { getAuth } = await import('firebase-admin/auth')
  return getAuth(app)
}
