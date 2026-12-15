import { useMemo, useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  CreditCard,
  MessageSquare,
  Paperclip,
  Plus,
  Wallet,
  X,
} from 'lucide-react'

type PlanId = 'basico' | 'profesional' | 'empresarial'
type PaymentStatus = 'Pendiente' | 'Aprobado' | 'Rechazado'
type RequestStatus = 'Pendiente' | 'En revisión' | 'Aprobada' | 'Rechazada'
type RequestType = 'Consulta' | 'Cambio de plan' | 'Prórroga' | 'Otro'

interface PaymentRecord {
  id: string
  amount: number
  currency: string
  paidAt: string
  method: string
  reference: string
  note: string
  receiptName: string
  status: PaymentStatus
  createdAt: number
  syncStatus?: 'Local' | 'Enviado' | 'Error'
}

interface PaymentRequest {
  id: string
  type: RequestType
  subject: string
  message: string
  requestedDate: string
  status: RequestStatus
  createdAt: number
}

interface PortalState {
  planId: PlanId
  dueDate: string
  payments: PaymentRecord[]
  requests: PaymentRequest[]
}

interface HubConnection {
  url: string
  companyId: string
  token: string
  companyName?: string
  plan?: string
}

const CONNECTION_KEY = 'nexo-facturapro-connection'
const LEGACY_CONNECTION_KEY = 'nexo-cenit-connection'

function loadConnection(): HubConnection {
  try {
    const raw = localStorage.getItem(CONNECTION_KEY) || localStorage.getItem(LEGACY_CONNECTION_KEY)
    if (!raw) return { url: '', companyId: '', token: '' }
    const parsed = JSON.parse(raw) as Partial<HubConnection>
    return {
      url: parsed.url ?? '',
      companyId: parsed.companyId ?? '',
      token: parsed.token ?? '',
      companyName: parsed.companyName,
      plan: parsed.plan,
    }
  } catch {
    return { url: '', companyId: '', token: '' }
  }
}

function saveConnection(connection: HubConnection) {
  try {
    localStorage.setItem(CONNECTION_KEY, JSON.stringify(connection))
  } catch {
    // Sin almacenamiento disponible.
  }
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    return new URL(withProtocol).origin
  } catch {
    return trimmed.replace(/\/+$/, '')
  }
}

const PLAN_IDS: PlanId[] = ['basico', 'profesional', 'empresarial']
const CURRENCIES = ['USD', 'COP', 'MXN', 'EUR']
const METHODS = ['Transferencia', 'Tarjeta', 'Efectivo', 'Yappy', 'Otro']
const REQUEST_TYPES: RequestType[] = ['Consulta', 'Cambio de plan', 'Prórroga', 'Otro']

const PLAN_CATALOG: Record<PlanId, { name: string; price: number; users: string; scope: string; support: string; features: string[] }> = {
  basico: {
    name: 'Básico',
    price: 25,
    users: '1–3 usuarios',
    scope: 'El orden esencial para comenzar a controlar tu inventario.',
    support: 'Correo',
    features: ['Catálogo de productos y categorías', 'Registro de entradas y salidas', 'Consulta de existencias'],
  },
  profesional: {
    name: 'Profesional',
    price: 50,
    users: '5–10 usuarios',
    scope: 'Coordinación clara para equipos de inventario en crecimiento.',
    support: 'WhatsApp y correo',
    features: ['Todo lo incluido en Básico', 'Transferencias y lectura de códigos', 'Alertas de stock bajo y agotado'],
  },
  empresarial: {
    name: 'Empresarial',
    price: 100,
    users: '20 usuarios o más',
    scope: 'Control y visibilidad para operaciones de mayor volumen.',
    support: 'Prioritario',
    features: ['Todo lo incluido en Profesional', 'Roles y permisos por usuario', 'Reportes exportables y actividad completa'],
  },
}

const storageKey = (org: string) => `nexo-payments:${org}`

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function nextDueDate() {
  const date = new Date()
  date.setMonth(date.getMonth() + 1, 1)
  return date.toISOString().slice(0, 10)
}

function defaultState(): PortalState {
  return { planId: 'profesional', dueDate: nextDueDate(), payments: [], requests: [] }
}

function loadPortal(org: string): PortalState {
  try {
    const raw = localStorage.getItem(storageKey(org))
    if (!raw) return defaultState()
    const parsed = JSON.parse(raw) as Partial<PortalState>
    return {
      planId: parsed.planId && PLAN_IDS.includes(parsed.planId) ? parsed.planId : 'profesional',
      dueDate: typeof parsed.dueDate === 'string' && parsed.dueDate ? parsed.dueDate : nextDueDate(),
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
    }
  } catch {
    return defaultState()
  }
}

function savePortal(org: string, state: PortalState) {
  try {
    localStorage.setItem(storageKey(org), JSON.stringify(state))
  } catch {
    // Sin almacenamiento disponible.
  }
}

function formatMoney(amount: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('es-PA', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount) || 0)
  } catch {
    return `$${(Number(amount) || 0).toFixed(2)}`
  }
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })
}

const emptyPayment = { amount: '', currency: 'USD', paidAt: todayIso(), method: 'Transferencia', reference: '', note: '', receiptName: '' }

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
const emptyRequest = { type: 'Consulta' as RequestType, subject: '', message: '', requestedDate: '' }

export default function PaymentsPage({ orgName, userEmail, onNotice }: { orgName: string; userEmail: string; onNotice: (message: string) => void }) {
  const [portal, setPortal] = useState<PortalState>(() => loadPortal(orgName))
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [connection, setConnection] = useState<HubConnection>(loadConnection)
  const [connectionForm, setConnectionForm] = useState<HubConnection>(loadConnection)
  const [linking, setLinking] = useState(false)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [requestOpen, setRequestOpen] = useState(false)
  const [paymentForm, setPaymentForm] = useState({ ...emptyPayment, amount: String(PLAN_CATALOG[portal.planId].price) })
  const [requestForm, setRequestForm] = useState(emptyRequest)

  const update = (next: PortalState) => {
    setPortal(next)
    savePortal(orgName, next)
  }

  const saveHubConnection = () => {
    const cleaned: HubConnection = {
      url: normalizeBaseUrl(connectionForm.url),
      companyId: connectionForm.companyId.trim(),
      token: connectionForm.token.trim(),
      companyName: connectionForm.companyName,
      plan: connectionForm.plan,
    }
    setConnection(cleaned)
    setConnectionForm(cleaned)
    saveConnection(cleaned)
    onNotice(cleaned.url && cleaned.companyId && cleaned.token
      ? 'Conexión con FacturaPro guardada'
      : 'Conexión con FacturaPro incompleta')
  }

  const linkCompany = async () => {
    const base = normalizeBaseUrl(connectionForm.url)
    const companyId = connectionForm.companyId.trim()
    const token = connectionForm.token.trim()
    if (!base || !companyId || !token) {
      onNotice('Completa URL, ID de empresa y token antes de vincular.')
      return
    }
    setLinking(true)
    try {
      const response = await fetch(`${base}/api/payment-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId, token, service: 'Nexo' }),
      })
      const result = await response.json().catch(() => null) as { error?: string; company?: { name: string; plan: string } } | null
      if (!response.ok || !result?.company) throw new Error(result?.error || 'No se pudo vincular la empresa')
      const linked: HubConnection = { url: base, companyId, token, companyName: result.company.name, plan: result.company.plan }
      setConnection(linked)
      setConnectionForm(linked)
      saveConnection(linked)
      onNotice(`Empresa vinculada: ${result.company.name}`)
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'No se pudo vincular la empresa')
    } finally {
      setLinking(false)
    }
  }

  const plan = PLAN_CATALOG[portal.planId]
  const totalApproved = useMemo(
    () => portal.payments.filter((payment) => payment.status === 'Aprobado').reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    [portal.payments],
  )
  const status = portal.dueDate < todayIso()
    ? { label: 'Vencido', tone: 'red' }
    : portal.payments.some((payment) => payment.status === 'Pendiente')
      ? { label: 'Pago en verificación', tone: 'amber' }
      : { label: 'Al día', tone: 'green' }

  const openRequest = (type: RequestType, planId?: PlanId) => {
    const selected = planId ? PLAN_CATALOG[planId] : null
    setRequestForm({
      type,
      subject: selected ? `Cambio al plan ${selected.name}` : type === 'Prórroga' ? 'Solicitud de prórroga' : '',
      message: selected ? `Quisiera cambiar al plan ${selected.name} (${formatMoney(selected.price)}/mes).` : '',
      requestedDate: '',
    })
    setPaymentOpen(false)
    setRequestOpen(true)
  }

  const submitPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(paymentForm.amount)
    if (!Number.isFinite(amount) || amount <= 0 || !paymentForm.paidAt) {
      onNotice('Indica un monto y una fecha de pago válidos')
      return
    }
    let syncStatus: 'Local' | 'Enviado' | 'Error' = 'Local'
    if (connection.url && connection.companyId && connection.token) {
      try {
        const receiptPayload = receiptFile
          ? { receiptContentType: receiptFile.type, receiptContentBase64: await fileToBase64(receiptFile) }
          : {}
        const response = await fetch(`${connection.url.replace(/\/+$/, '')}/api/payment-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyId: connection.companyId,
            token: connection.token,
            amount,
            currency: paymentForm.currency,
            paidAt: paymentForm.paidAt,
            method: paymentForm.method,
            reference: paymentForm.reference.trim(),
            note: paymentForm.note.trim(),
            receiptName: paymentForm.receiptName,
            source: 'Nexo',
            reportedByName: orgName,
            ...receiptPayload,
          }),
        })
        const result = await response.json().catch(() => null) as { error?: string } | null
        if (!response.ok) throw new Error(result?.error || 'No se pudo enviar el pago a FacturaPro')
        syncStatus = 'Enviado'
      } catch (error) {
        syncStatus = 'Error'
        onNotice(error instanceof Error ? `Pago guardado localmente. ${error.message}` : 'Pago guardado localmente.')
      }
    }
    update({
      ...portal,
      payments: [{
        id: `pay-${Date.now()}`,
        amount,
        currency: paymentForm.currency,
        paidAt: paymentForm.paidAt,
        method: paymentForm.method,
        reference: paymentForm.reference.trim(),
        note: paymentForm.note.trim(),
        receiptName: paymentForm.receiptName,
        status: 'Pendiente',
        createdAt: Date.now(),
        syncStatus,
      }, ...portal.payments],
    })
    setPaymentOpen(false)
    setPaymentForm({ ...emptyPayment, amount: String(plan.price) })
    setReceiptFile(null)
    onNotice(syncStatus === 'Enviado'
      ? 'Pago enviado a FacturaPro. Queda pendiente de verificación por Vendors, S.A.'
      : 'Pago registrado. Queda pendiente de verificación por Vendors, S.A.')
  }

  const submitRequest = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!requestForm.subject.trim() || requestForm.message.trim().length < 10) {
      onNotice('Completa el asunto y un detalle de al menos 10 caracteres')
      return
    }
    update({
      ...portal,
      requests: [{
        id: `req-${Date.now()}`,
        type: requestForm.type,
        subject: requestForm.subject.trim(),
        message: requestForm.message.trim(),
        requestedDate: requestForm.requestedDate,
        status: 'Pendiente',
        createdAt: Date.now(),
      }, ...portal.requests],
    })
    setRequestOpen(false)
    setRequestForm(emptyRequest)
    onNotice('Solicitud enviada. El equipo de cartera te contactará.')
  }

  return (
    <div className="payments-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Facturación</span>
          <h1>Portal de pagos <span className="wave">💳</span></h1>
          <p>Registra los pagos mensuales, consulta tu plan y envía solicitudes de {orgName}.</p>
        </div>
        <div className="heading-actions">
          <button type="button" className="button primary" onClick={() => { setPaymentOpen(true); setRequestOpen(false) }}><CircleDollarSign size={15} /> Registrar pago</button>
          <button type="button" className="button secondary" onClick={() => openRequest('Prórroga')}><CalendarClock size={15} /> Prórroga</button>
          <button type="button" className="button secondary" onClick={() => openRequest('Consulta')}><Plus size={15} /> Solicitud</button>
        </div>
      </div>

      <section className="panel payments-summary">
        <div className="payments-summary-main">
          <div>
            <p className="payments-label">Tu plan actual</p>
            <p className="payments-plan-name">{plan.name}</p>
            <p className="payments-muted">{formatMoney(plan.price)} / mes · Próximo vencimiento: {formatDate(portal.dueDate)}</p>
          </div>
          <div className="payments-badges">
            <span className={`payments-badge ${status.tone}`}>{status.label}</span>
            <span className="payments-badge neutral">{plan.users}</span>
          </div>
        </div>
        <ul className="payments-summary-features">
          {plan.features.map((feature) => <li key={feature}><CheckCircle2 size={14} /> {feature}</li>)}
        </ul>
      </section>

      <section className="panel payments-connection">
        <div className="payments-card-heading">
          <h2><CreditCard size={16} /> Conexión con FacturaPro</h2>
          <span className={`payments-badge ${connection.url && connection.companyId && connection.token ? 'green' : 'neutral'}`}>
            {connection.url && connection.companyId && connection.token ? 'Configurada' : 'Opcional'}
          </span>
        </div>
        <p className="payments-muted">Envía los pagos registrados aquí al portal central de FacturaPro para que el equipo de Vendors los vea en un solo lugar.</p>
        <div className="payments-form-grid" style={{ marginTop: 12 }}>
          <label>URL de FacturaPro<input placeholder="https://tu-facturapro.vercel.app" value={connectionForm.url} onChange={(event) => setConnectionForm({ ...connectionForm, url: event.target.value })} /></label>
          <label>ID de empresa<input placeholder="ID de la empresa dueña del token" value={connectionForm.companyId} onChange={(event) => setConnectionForm({ ...connectionForm, companyId: event.target.value })} /></label>
          <label>Token de pagos<input type="password" placeholder="Token generado en FacturaPro" value={connectionForm.token} onChange={(event) => setConnectionForm({ ...connectionForm, token: event.target.value })} /></label>
        </div>
        <p className="payments-muted" style={{ marginTop: 10 }}>
          {connection.companyName
            ? `Empresa vinculada: ${connection.companyName}${connection.plan ? ` · plan ${connection.plan}` : ''}`
            : 'Aún no has validado la conexión con FacturaPro.'}
        </p>
        <div className="payments-form-actions">
          <button type="button" className="button secondary" onClick={saveHubConnection}>Guardar conexión</button>
          <button type="button" className="button primary" onClick={linkCompany} disabled={linking}>{linking ? 'Vinculando…' : 'Vincular empresa'}</button>
        </div>
      </section>

      {paymentOpen && (
        <section className="panel payments-panel">
          <div className="payments-panel-heading">
            <h2><CircleDollarSign size={16} /> Registrar pago</h2>
            <button type="button" className="icon-button" onClick={() => setPaymentOpen(false)} aria-label="Cerrar"><X size={16} /></button>
          </div>
          <form onSubmit={submitPayment}>
            <div className="payments-form-grid">
              <label>Monto<input type="number" min="0.01" step="0.01" required value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} /></label>
              <label>Moneda<select value={paymentForm.currency} onChange={(event) => setPaymentForm({ ...paymentForm, currency: event.target.value })}>{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
              <label>Fecha del pago<input type="date" required value={paymentForm.paidAt} onChange={(event) => setPaymentForm({ ...paymentForm, paidAt: event.target.value })} /></label>
              <label>Método<select value={paymentForm.method} onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })}>{METHODS.map((method) => <option key={method}>{method}</option>)}</select></label>
              <label>Referencia<input maxLength={80} placeholder="N.º de transferencia o recibo" value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} /></label>
              <label>Nota<input maxLength={160} placeholder="Detalle opcional" value={paymentForm.note} onChange={(event) => setPaymentForm({ ...paymentForm, note: event.target.value })} /></label>
              <label className="span-2">Comprobante (opcional)
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(event) => { const file = event.target.files?.[0] ?? null; setReceiptFile(file); setPaymentForm({ ...paymentForm, receiptName: file?.name ?? '' }); }} />
              </label>
            </div>
            <p className="payments-muted">El pago queda pendiente de verificación por el equipo de Vendors, S.A.</p>
            <div className="payments-form-actions">
              <button type="button" className="button secondary" onClick={() => setPaymentOpen(false)}>Cancelar</button>
              <button type="submit" className="button primary">Enviar pago</button>
            </div>
          </form>
        </section>
      )}

      {requestOpen && (
        <section className="panel payments-panel">
          <div className="payments-panel-heading">
            <h2><MessageSquare size={16} /> Nueva solicitud</h2>
            <button type="button" className="icon-button" onClick={() => setRequestOpen(false)} aria-label="Cerrar"><X size={16} /></button>
          </div>
          <form onSubmit={submitRequest}>
            <div className="payments-form-grid">
              <label>Tipo<select value={requestForm.type} onChange={(event) => setRequestForm({ ...requestForm, type: event.target.value as RequestType })}>{REQUEST_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label>Asunto<input maxLength={120} required value={requestForm.subject} onChange={(event) => setRequestForm({ ...requestForm, subject: event.target.value })} /></label>
              {requestForm.type === 'Prórroga' && (
                <label className="span-2">Nueva fecha de pago deseada<input type="date" required value={requestForm.requestedDate} onChange={(event) => setRequestForm({ ...requestForm, requestedDate: event.target.value })} /></label>
              )}
              <label className="span-2">Detalle<textarea rows={4} minLength={10} maxLength={2000} required placeholder="Cuéntanos qué necesitas..." value={requestForm.message} onChange={(event) => setRequestForm({ ...requestForm, message: event.target.value })} /></label>
            </div>
            <div className="payments-form-actions">
              <button type="button" className="button secondary" onClick={() => setRequestOpen(false)}>Cancelar</button>
              <button type="submit" className="button primary">Enviar solicitud</button>
            </div>
          </form>
        </section>
      )}

      <section className="payments-plans-section">
        <div className="payments-section-heading">
          <h2>Planes disponibles</h2>
          <p className="payments-muted">Compara usuarios, alcance y soporte. Puedes solicitar un cambio cuando quieras.</p>
        </div>
        <div className="payments-plans">
          {PLAN_IDS.map((id) => {
            const item = PLAN_CATALOG[id]
            const current = portal.planId === id
            return (
              <article key={id} className={`payments-plan ${current ? 'current' : ''}`}>
                {current && <span className="payments-plan-flag">Plan actual</span>}
                <p className="payments-plan-users">{item.users}</p>
                <h3>{item.name}</h3>
                <p className="payments-muted">{item.scope}</p>
                <p className="payments-price"><strong>{formatMoney(item.price)}</strong><span>/ mes</span></p>
                <dl className="payments-plan-meta"><div><dt>Soporte</dt><dd>{item.support}</dd></div></dl>
                <ul>{item.features.map((feature) => <li key={feature}><span>✓</span>{feature}</li>)}</ul>
                {current
                  ? <p className="payments-current">Plan actual</p>
                  : <button type="button" className="button secondary" onClick={() => openRequest('Cambio de plan', id)}>Solicitar este plan</button>}
              </article>
            )
          })}
        </div>
      </section>

      <div className="payments-columns">
        <section className="panel">
          <div className="payments-card-heading"><h2><Wallet size={16} /> Historial de pagos</h2><span className="payments-muted">Total aprobado: <strong>{formatMoney(totalApproved)}</strong></span></div>
          {portal.payments.length === 0 ? (
            <p className="payments-empty">Aún no hay pagos registrados.</p>
          ) : (
            <div className="payments-table-wrap">
              <table className="payments-table">
                <thead><tr><th>Fecha</th><th>Monto</th><th>Método</th><th>Referencia</th><th>Estado</th></tr></thead>
                <tbody>
                  {portal.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{formatDate(payment.paidAt)}</td>
                      <td className="strong">{formatMoney(payment.amount, payment.currency)}</td>
                      <td className="payments-muted">{payment.method || '—'}</td>
                      <td className="payments-muted">{payment.reference || '—'}{payment.receiptName ? <small className="receipt"><Paperclip size={10} /> {payment.receiptName}</small> : null}{payment.syncStatus && payment.syncStatus !== 'Local' ? <small className="receipt">{payment.syncStatus === 'Enviado' ? '✓ Enviado a FacturaPro' : '⚠ Error al enviar a FacturaPro'}</small> : null}</td>
                      <td><span className={`payments-badge ${payment.status === 'Aprobado' ? 'green' : payment.status === 'Rechazado' ? 'red' : 'amber'}`}>{payment.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="payments-card-heading"><h2><MessageSquare size={16} /> Mis solicitudes</h2><button type="button" className="text-button" onClick={() => openRequest('Consulta')}>Nueva</button></div>
          {portal.requests.length === 0 ? (
            <p className="payments-empty">No has enviado solicitudes todavía.</p>
          ) : (
            <ul className="payments-request-list">
              {portal.requests.map((request) => (
                <li key={request.id}>
                  <div className="payments-request-top">
                    <strong>{request.subject}</strong>
                    <span className={`payments-badge ${request.status === 'Aprobada' ? 'green' : request.status === 'Rechazada' ? 'red' : request.status === 'En revisión' ? 'blue' : 'amber'}`}>{request.status}</span>
                  </div>
                  <p>{request.message}</p>
                  <small>{request.type}{request.requestedDate ? ` · fecha solicitada: ${formatDate(request.requestedDate)}` : ''} · {formatDate(new Date(request.createdAt).toISOString().slice(0, 10))}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <p className="payments-note"><CreditCard size={13} /> Para temas de pago también puedes escribir a soporte@vendedores.site{userEmail ? ` · sesión: ${userEmail}` : ''}.</p>
    </div>
  )
}
