import { initializeApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'

// Configuración web de Firebase (identificadores del proyecto, no credenciales
// de servidor). Se toma de .env — ver .env.example. Sin estos valores la app
// no inicializa Firebase y el panel muestra la pantalla de configuración.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || ''
}

export const firebaseConfigured = Object.values(config).every((value) => value.trim().length > 0)

export const auth: Auth | null = firebaseConfigured ? getAuth(initializeApp(config)) : null
