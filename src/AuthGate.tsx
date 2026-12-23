import { useEffect, useState } from 'react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut, type User } from 'firebase/auth'
import { Boxes, Globe, LoaderCircle, LockKeyhole, LogIn, Mail, ShieldCheck } from 'lucide-react'
import App from './App'
import { api, setAuthTokenProvider } from './api'
import { auth, firebaseConfigured } from './firebase'

const ROLE_LABELS: Record<string, string> = {
  Administrador: 'Administrador',
  Supervisor: 'Supervisor',
  Supervisora: 'Supervisor',
  Operador: 'Operador',
  Consulta: 'Consulta'
}

function friendlyError(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Correo o contraseña incorrectos. Inténtalo de nuevo.'
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.'
    case 'auth/user-disabled':
      return 'Esta cuenta está deshabilitada. Contacta a tu administrador.'
    case 'auth/network-request-failed':
      return 'Sin conexión con el servicio de autenticación. Revisa tu red.'
    case 'auth/operation-not-allowed':
      return 'Este método de acceso no está habilitado en Firebase. Actívalo en Authentication → Sign-in method (Google o Correo/contraseña).'
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de acceso con Google. Inténtalo de nuevo.'
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de acceso con Google. Permite las ventanas emergentes e inténtalo de nuevo.'
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado en Firebase. Añádelo en Authentication → Settings → Authorized domains.'
    default:
      return 'No se pudo iniciar sesión. Inténtalo de nuevo.'
  }
}

function LoginView() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!auth) return
    setBusy(true); setError(''); setNotice('')
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password)
    } catch (err) {
      setError(friendlyError((err as { code?: string })?.code || ''))
    } finally { setBusy(false) }
  }

  const signInWithGoogle = async () => {
    if (!auth) return
    setBusy(true); setError(''); setNotice('')
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      await signInWithPopup(auth, provider)
    } catch (err) {
      setError(friendlyError((err as { code?: string })?.code || ''))
    } finally { setBusy(false) }
  }

  const resetPassword = async () => {
    if (!auth) return
    setError(''); setNotice('')
    if (!email.trim()) { setError('Escribe tu correo arriba y luego pulsa «Recuperar contraseña».'); return }
    try {
      await api.requestPasswordReset(email.trim())
      setNotice('Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu contraseña. Revisa también la carpeta de spam.')
    } catch {
      setError('No se pudo solicitar el correo de recuperación. Inténtalo de nuevo en unos minutos.')
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="brand-mark"><Boxes size={20} /></span><span>NEXO</span></div>
        <span className="eyebrow">Vendors, S.A. · Acceso seguro</span>
        <h1 id="auth-title">Iniciar sesión</h1>
        <p className="auth-subtitle">Usa la cuenta corporativa asignada por tu administrador.</p>
        <button type="button" className="button secondary auth-google" onClick={signInWithGoogle} disabled={busy}>
          {busy ? <LoaderCircle size={17} className="auth-spin" /> : <Globe size={17} />} Continuar con Google
        </button>
        <div className="auth-divider" aria-hidden="true"><span>o con correo</span></div>
        <form onSubmit={submit} className="auth-form">
          <label><Mail size={15} /> Correo electrónico
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="nombre@vendedores.site" />
          </label>
          <label><LockKeyhole size={15} /> Contraseña
            <span className="auth-password-field">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" placeholder="••••••••" />
              <button type="button" className="auth-password-toggle" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </span>
          </label>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {notice && <div className="auth-notice" role="status">{notice}</div>}
          <button type="submit" className="button primary auth-submit" disabled={busy}>
            {busy ? <LoaderCircle size={17} className="auth-spin" /> : <LogIn size={17} />} {busy ? 'Verificando…' : 'Entrar al panel'}
          </button>
        </form>
        <button type="button" className="auth-link" onClick={resetPassword}>Recuperar contraseña</button>
        <p className="auth-foot"><ShieldCheck size={14} /> Autenticación protegida por Firebase. ¿Sin cuenta? Solicítala a tu administrador.</p>
      </section>
    </main>
  )
}

function ConfigError() {
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="auth-config-title">
        <div className="auth-brand"><span className="brand-mark"><Boxes size={20} /></span><span>NEXO</span></div>
        <h1 id="auth-config-title">Firebase aún no está conectado</h1>
        <p className="auth-subtitle">El panel permanece cerrado hasta que conectes tu proyecto de Firebase:</p>
        <ol className="auth-steps">
          <li>En Firebase Console abre <strong>Configuración del proyecto</strong> y tu app web.</li>
          <li>Copia <strong>`.env.example` a `.env`</strong> y completa `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y `VITE_FIREBASE_APP_ID`.</li>
          <li>Define también `FIREBASE_PROJECT_ID` y `FIREBASE_BOOTSTRAP_ADMIN_EMAIL` para la API.</li>
          <li>Reinicia con <code>npm run dev:full</code>.</li>
        </ol>
        <p className="auth-foot">Consejo: estos valores son identificadores de tu proyecto web, no claves de servidor. Nunca subas el servicio de cuenta ni el `.env` al repositorio.</p>
      </section>
    </main>
  )
}

function CompanyOnboarding({ user, onDone }: { user: User; onDone: () => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (action: 'create' | 'join') => {
    setBusy(true)
    setError('')
    try {
      const token = await user.getIdToken()
      const response = await fetch(action === 'create' ? '/api/company' : '/api/company/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(action === 'create' ? { name: name.trim() } : { code: code.trim() })
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ? `${result.error}${result.reason ? ` · ${result.reason}` : ''}` : 'No se pudo completar la operación')
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la operación')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="company-title">
        <div className="auth-brand"><span className="brand-mark"><Boxes size={20} /></span><span>NEXO</span></div>
        <span className="eyebrow">Vendors, S.A. · Espacio de trabajo</span>
        <h1 id="company-title">Tu empresa</h1>
        <p className="auth-subtitle">Crea una empresa nueva o únete a una existente con su código de invitación.</p>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <div className="auth-form">
          <label>Crear empresa
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre de la empresa" />
          </label>
          <button type="button" className="button primary auth-submit" disabled={busy || !name.trim()} onClick={() => submit('create')}>Crear empresa</button>
        </div>
        <div className="auth-divider" aria-hidden="true"><span>o únete con un código</span></div>
        <div className="auth-form">
          <label>Código de invitación
            <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="Ej. A1B2C3D4" />
          </label>
          <button type="button" className="button secondary auth-submit" disabled={busy || !code.trim()} onClick={() => submit('join')}>Unirme</button>
        </div>
      </section>
    </main>
  )
}

function AuthSession() {
  const firebaseAuth = auth
  const [user, setUser] = useState<User | null>(null)
  const [roleLabel, setRoleLabel] = useState('Consulta')
  const [loading, setLoading] = useState(true)
  const [hasCompany, setHasCompany] = useState<boolean | null>(null)

  useEffect(() => {
    if (!firebaseAuth) { setLoading(false); return }
    setAuthTokenProvider(async () => {
      const current = firebaseAuth.currentUser
      return current ? current.getIdToken() : null
    })
    const unsubscribe = onAuthStateChanged(firebaseAuth, (next) => {
      setUser(next)
      setLoading(false)
      if (!next) { setRoleLabel('Consulta'); setAuthTokenProvider(null); return }
      setAuthTokenProvider(async () => next.getIdToken())
      next.getIdTokenResult()
        .then((result) => {
          const claim = typeof result.claims.nexo_role === 'string' ? result.claims.nexo_role : ''
          setRoleLabel(ROLE_LABELS[claim] || 'Consulta')
        })
        .catch(() => setRoleLabel('Consulta'))
      // El rol autoritativo lo aplica el servidor (incluye la cuenta bootstrap admin).
      next.getIdToken()
        .then((token) => fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } }))
        .then((res) => (res.ok ? res.json() : null))
        .then((me) => { if (me?.role && ROLE_LABELS[me.role]) setRoleLabel(ROLE_LABELS[me.role]) })
        .catch(() => { /* se conserva el rol del claim */ })
    }, () => setLoading(false))
    return () => { unsubscribe(); setAuthTokenProvider(null) }
  }, [])

  useEffect(() => {
    if (!user) { setHasCompany(null); return }
    let cancelled = false
    user.getIdToken()
      .then((token) => fetch('/api/company', { headers: { Authorization: `Bearer ${token}` } }))
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (!cancelled) setHasCompany(Boolean(data?.membership)) })
      .catch(() => { if (!cancelled) setHasCompany(true) })
    return () => { cancelled = true }
  }, [user])

  if (loading) {
    return <main className="auth-shell"><div className="auth-loading" role="status"><LoaderCircle size={26} className="auth-spin" /> Verificando tu sesión…</div></main>
  }
  if (!user) return <LoginView />

  if (hasCompany === false) return <CompanyOnboarding user={user} onDone={() => setHasCompany(true)} />
  const label = user.displayName?.trim() || user.email?.split('@')[0] || 'Usuario'
  return (
    <App
      userName={label}
      userEmail={user.email || ''}
      roleLabel={roleLabel}
      onLogout={() => { if (firebaseAuth) void signOut(firebaseAuth) }}
    />
  )
}

export default function AuthGate() {
  if (!firebaseConfigured || !auth) return <ConfigError />
  return <AuthSession />
}
