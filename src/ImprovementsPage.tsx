import { useMemo, useState } from 'react'
import { CheckCircle2, ExternalLink, FileSpreadsheet, GitCommitHorizontal, Search } from 'lucide-react'
import * as XLSX from 'xlsx'

type ChangeType = 'feat' | 'fix'

interface Improvement {
  hash: string
  dateTime: string
  type: ChangeType
  title: string
  detail: string
  area: string
}

const repositoryUrl = 'https://github.com/Thekila1884/Inventory-SAP/commit/'

const improvements: Improvement[] = [
  { hash: 'cebfc4f', dateTime: '2026-12-13T23:05:33-05:00', type: 'feat', title: 'Pagos conectados a FacturaPro y acceso más amigable', detail: 'El portal de pagos puede reportar los pagos al centro de FacturaPro, y el inicio de sesión permite mostrar u ocultar la contraseña.', area: 'Pagos / Autenticación' },
  { hash: '4f6af0c', dateTime: '2026-12-13T20:08:19-05:00', type: 'feat', title: 'Presentación con planes y portal de pagos', detail: 'La página de inicio muestra los tres planes de Nexo, el portal de pagos del panel y la firma de Vendors, S.A.', area: 'Presentación / Pagos' },
  { hash: 'c00b005', dateTime: '2026-12-13T19:10:53-05:00', type: 'feat', title: 'Planes de pago en la presentación', detail: 'Se documentan los planes Básico, Profesional y Empresarial con enlace a Vendedores.site.', area: 'Presentación' },
  { hash: '5a4acd8', dateTime: '2026-12-06T22:28:55-05:00', type: 'feat', title: 'Visor QR por producto y arranque del primer administrador', detail: 'Cada producto puede mostrar su código QR y la primera cuenta del proyecto puede reclamar el rol de Administrador.', area: 'Inventario / Usuarios' },
  { hash: '77d58f5', dateTime: '2026-12-06T22:14:16-05:00', type: 'fix', title: 'Verificación de tokens con el Admin SDK', detail: 'La API verifica primero los tokens con el Admin SDK y expone el motivo del rechazo para facilitar el diagnóstico.', area: 'Autenticación / API' },
  { hash: 'facd43a', dateTime: '2026-12-06T22:02:16-05:00', type: 'fix', title: 'Ciclo de cámara del escáner y cobertura del tema oscuro', detail: 'Se corrige la liberación de la cámara del escáner y se completan los estilos del tema oscuro.', area: 'Escáner / Interfaz' },
  { hash: 'e9166a8', dateTime: '2026-12-06T21:59:00-05:00', type: 'fix', title: 'Ruta única de API en Vercel', detail: 'Todas las rutas /api/* se enrutan a una sola función serverless para simplificar el despliegue.', area: 'Despliegue / API' },
  { hash: '5cda96e', dateTime: '2026-12-06T21:46:34-05:00', type: 'feat', title: 'Tema claro/oscuro, controles funcionales, CRUD y recuperación de contraseña', detail: 'Se agrega el cambio de tema, se conectan los controles del panel, el CRUD de entidades y el envío de recuperación de contraseña con Resend.', area: 'Interfaz / Autenticación' },
  { hash: '8922964', dateTime: '2026-12-06T18:24:27-05:00', type: 'feat', title: 'Capa de datos en Firestore y despliegue en Vercel', detail: 'La persistencia se migra a Firestore mediante el Admin SDK, con movimientos transaccionales y configuración de despliegue.', area: 'Datos / Despliegue' },
  { hash: 'd7f6620', dateTime: '2026-12-06T17:29:38-05:00', type: 'feat', title: 'API endurecida y autenticación con Firebase', detail: 'Se protege la API con tokens de Firebase verificados en el servidor, roles por claim y principio de menor privilegio.', area: 'Seguridad / Autenticación' },
]

const formatCommitDateTime = (dateTime: string) => `${dateTime.slice(0, 10)} ${dateTime.slice(11, 19)} (UTC${dateTime.slice(19)})`

export default function ImprovementsPage() {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | ChangeType>('all')

  const visibleImprovements = useMemo(() => {
    const term = search.trim().toLowerCase()
    return improvements.filter((item) => {
      const matchesType = filter === 'all' || item.type === filter
      const matchesSearch = !term || `${item.hash} ${item.title} ${item.detail} ${item.area}`.toLowerCase().includes(term)
      return matchesType && matchesSearch
    })
  }, [filter, search])

  const exportExcel = () => {
    const workbook = XLSX.utils.book_new()
    const rows = visibleImprovements.map((item) => ({
      Commit: item.hash,
      'Fecha y hora': formatCommitDateTime(item.dateTime),
      Tipo: item.type === 'feat' ? 'Función' : 'Corrección',
      Título: item.title,
      Detalle: item.detail,
      Área: item.area,
      Estado: 'Publicado',
      Fuente: `${repositoryUrl}${item.hash}`,
    }))
    const sheet = XLSX.utils.json_to_sheet(rows)
    sheet['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 12 }, { wch: 40 }, { wch: 80 }, { wch: 30 }, { wch: 12 }, { wch: 60 }]
    XLSX.utils.book_append_sheet(workbook, sheet, 'Mejoras')
    XLSX.writeFile(workbook, `nexo-mejoras-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  return (
    <div className="improvements-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Registro de cambios</span>
          <h1>Mejoras <span className="wave">✨</span></h1>
          <p>Actualizaciones realizadas, detalle técnico y estado de publicación de cada commit.</p>
        </div>
        <div className="heading-actions">
          <span className="live-badge"><i /> main = origin/main</span>
        </div>
      </div>

      <div className="improvements-kpis">
        <div className="improvements-kpi"><span>Commits registrados</span><strong>{improvements.length}</strong><small>en este registro</small></div>
        <div className="improvements-kpi"><span>Funciones</span><strong>{improvements.filter((item) => item.type === 'feat').length}</strong><small>incorporadas</small></div>
        <div className="improvements-kpi"><span>Correcciones</span><strong>{improvements.filter((item) => item.type === 'fix').length}</strong><small>aplicadas</small></div>
        <div className="improvements-kpi"><span>Última actualización</span><strong className="date">{formatCommitDateTime(improvements[0].dateTime)}</strong><small>{improvements[0].hash}</small></div>
      </div>

      <div className="improvements-toolbar">
        <label className="improvements-search">
          <Search size={14} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar commit, módulo o detalle…" />
        </label>
        {([['all', 'Todos'], ['feat', 'Funciones'], ['fix', 'Correcciones']] as const).map(([value, label]) => (
          <button key={value} type="button" className={`improvements-filter ${filter === value ? 'active' : ''}`} onClick={() => setFilter(value)}>{label}</button>
        ))}
        <button type="button" className="button secondary" onClick={exportExcel}><FileSpreadsheet size={14} /> Excel</button>
      </div>

      <section className="panel improvements-panel">
        <div className="improvements-table-wrap">
          <table className="improvements-table">
            <thead>
              <tr><th>Commit / fecha</th><th>Actualización detallada</th><th>Push</th><th></th></tr>
            </thead>
            <tbody>
              {visibleImprovements.map((item) => (
                <tr key={item.hash}>
                  <td>
                    <a className="improvements-commit" href={`${repositoryUrl}${item.hash}`} target="_blank" rel="noreferrer"><GitCommitHorizontal size={13} /> {item.hash}</a>
                    <div className="improvements-date">{formatCommitDateTime(item.dateTime)}</div>
                  </td>
                  <td className="improvements-detail">
                    <div className="improvements-title">
                      <span className={`payments-badge ${item.type === 'feat' ? 'green' : 'amber'}`}>{item.type}</span>
                      <strong>{item.title}</strong>
                    </div>
                    <p>{item.detail}</p>
                    <small>Área: {item.area}</small>
                  </td>
                  <td>
                    <span className="payments-badge green"><CheckCircle2 size={12} /> Publicado</span>
                    <div className="improvements-date">origin/main</div>
                  </td>
                  <td>
                    <a className="improvements-link" href={`${repositoryUrl}${item.hash}`} target="_blank" rel="noreferrer" title="Ver commit en GitHub"><ExternalLink size={14} /></a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibleImprovements.length === 0 && <p className="report-empty">No hay actualizaciones que coincidan con la búsqueda.</p>}
        </div>
      </section>
    </div>
  )
}
