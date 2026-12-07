import { useEffect, useState } from 'react'
import { Boxes, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api } from './api'

export default function ResetPasswordPage() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '')
  const [checking, setChecking] = useState(true)
  const [valid, setValid] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.validateResetToken(token)
      .then((result) => { if (!cancelled) { setValid(result.valid); setChecking(false) } })
      .catch(() => { if (!cancelled) { setValid(false); setChecking(false) } })
    return () => { cancelled = true }
  }, [token])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    if (password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return }
    if (password !== confirmation) { setError('Las contraseñas no coinciden.'); return }
    setBusy(true)
    try {
      await api.confirmPasswordReset(token, password)
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.')
      setValid(false)
    } finally { setBusy(false) }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="reset-title">
        <div className="auth-brand"><span className="brand-mark"><Boxes size={20} /></span><span>NEXO</span></div>
        <span className="eyebrow">Vendors, S.A. · Seguridad</span>
        <h1 id="reset-title">Nueva contraseña</h1>
        {checking ? (
          <p className="auth-subtitle"><LoaderCircle size={15} className="auth-spin" /> Verificando el enlace…</p>
        ) : done ? (
          <>
            <div className="auth-notice" role="status">Tu contraseña se actualizó correctamente. Todas las sesiones anteriores quedaron cerradas por seguridad.</div>
            <a className="button primary auth-submit" href="/panel" style={{ display: 'flex', marginTop: 18, textDecoration: 'none' }}>Ir a iniciar sesión</a>
          </>
        ) : !valid ? (
          <>
            <div className="auth-error" role="alert">Este enlace no es válido o ya expiró (dura 30 minutos y es de un solo uso).</div>
            <p className="auth-subtitle" style={{ marginTop: 16 }}>Vuelve al acceso y solicita uno nuevo con «Recuperar contraseña».</p>
            <a className="button primary auth-submit" href="/panel" style={{ display: 'flex', textDecoration: 'none' }}>Volver al acceso</a>
          </>
        ) : (
          <form onSubmit={submit} className="auth-form">
            <p className="auth-subtitle">Crea una contraseña nueva para tu cuenta. Mínimo 8 caracteres.</p>
            <label><LockKeyhole size={15} /> Nueva contraseña
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="••••••••" />
            </label>
            <label><LockKeyhole size={15} /> Confirmar contraseña
              <input type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="••••••••" />
            </label>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button type="submit" className="button primary auth-submit" disabled={busy}>
              {busy && <LoaderCircle size={17} className="auth-spin" />} {busy ? 'Guardando…' : 'Guardar nueva contraseña'}
            </button>
          </form>
        )}
        <p className="auth-foot"><ShieldCheck size={14} /> ¿Necesitas ayuda? Escríbenos a soporte@vendedores.site.</p>
      </section>
    </main>
  )
}
