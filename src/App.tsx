import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BarChart3, Bell,
  Boxes, Building2, ChevronDown, ChevronRight, CircleHelp, ClipboardList, CloudDownload,
  ContactRound, Download, FileBarChart, Filter, LayoutDashboard, Menu, MoreHorizontal, Package,
  LogOut, Plus, QrCode, RefreshCw, ScanLine, Search, Settings, ShieldCheck, SlidersHorizontal, Truck,
  UserRound, UsersRound, X, type LucideIcon,
} from 'lucide-react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import * as XLSX from 'xlsx'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'
import { api } from './api'

type ProductStatus = 'En stock' | 'Stock bajo' | 'Agotado'
type Product = { id: number; code: string; name: string; category: string; quantity: number; minimum: number; location: string; dependency: string; updated: string; status: ProductStatus; brand: string; unit: string; cost: number; barcode: string }
type MovementType = 'Entrada' | 'Salida' | 'Transferencia' | 'Ajuste'
type MovementRecord = { id: string; type: MovementType; productId: number; product: string; code: string; quantity: number; origin: string; destination: string; user: string; date: string; reason: string; supplier: string; notes: string }
type Movement = { type: 'Entrada' | 'Salida' | 'Transferencia'; product: string; detail: string; quantity: string; date: string; tone: string }
type UserRecord = { id: number; firstName: string; lastName: string; username: string; email: string; phone: string; role: string; dependency: string; status: 'Activo' | 'Inactivo'; createdAt: string }
type DependencyRecord = { id: number; name: string; code: string; description: string; responsible: string; location: string; phone: string; email: string; status: 'Activo' | 'Inactivo'; createdAt: string }
type CategoryRecord = { id: number; name: string; code: string; description: string; status: 'Activo' | 'Inactivo' }
type SupplierRecord = { id: number; name: string; company: string; phone: string; email: string; address: string; contact: string; status: 'Activo' | 'Inactivo' }
type EntityKind = 'Usuarios' | 'Dependencias' | 'Categorías' | 'Proveedores'

type NavItem = { label: string; icon: LucideIcon; count?: number }
const navGroups: { title?: string; items: NavItem[] }[] = [
  { items: [{ label: 'Dashboard', icon: LayoutDashboard }, { label: 'Inventario', icon: Boxes, count: 248 }, { label: 'Productos', icon: Package }, { label: 'Escáner de Inventario', icon: ScanLine }, { label: 'Categorías', icon: ClipboardList }, { label: 'Dependencias', icon: Building2 }] },
  { title: 'Operaciones', items: [{ label: 'Entradas', icon: ArrowDownToLine }, { label: 'Salidas', icon: ArrowUpFromLine }, { label: 'Transferencias', icon: ArrowLeftRight }, { label: 'Movimientos', icon: BarChart3 }] },
  { title: 'Administración', items: [{ label: 'Proveedores', icon: Truck }, { label: 'Usuarios', icon: UsersRound }, { label: 'Reportes', icon: FileBarChart }, { label: 'Configuración', icon: Settings }] },
]

const initialProducts: Product[] = [
  { id: 1, code: 'PRD-0001', name: 'Monitor Dell 24”', category: 'Tecnología', quantity: 48, minimum: 15, location: 'Almacén central', dependency: 'Administración', updated: 'Hoy, 10:42', status: 'En stock', brand: 'Dell', unit: 'Unidad', cost: 245, barcode: 'PRD-0001' },
  { id: 2, code: 'PRD-0028', name: 'Silla ergonómica Pro', category: 'Mobiliario', quantity: 12, minimum: 20, location: 'Almacén central', dependency: 'Recursos Humanos', updated: 'Hoy, 09:18', status: 'Stock bajo', brand: 'Ergo', unit: 'Unidad', cost: 180, barcode: 'PRD-0028' },
  { id: 3, code: 'PRD-0114', name: 'Resma papel carta', category: 'Papelería', quantity: 0, minimum: 50, location: 'Bodega norte', dependency: 'Operaciones', updated: 'Ayer, 16:30', status: 'Agotado', brand: 'PapelPlus', unit: 'Paquete', cost: 6.5, barcode: 'PRD-0114' },
  { id: 4, code: 'PRD-0087', name: 'Teclado inalámbrico', category: 'Tecnología', quantity: 86, minimum: 25, location: 'Almacén central', dependency: 'Tecnología', updated: 'Ayer, 14:05', status: 'En stock', brand: 'Logitech', unit: 'Unidad', cost: 34, barcode: 'PRD-0087' },
  { id: 5, code: 'PRD-0201', name: 'Kit de herramientas', category: 'Mantenimiento', quantity: 7, minimum: 10, location: 'Bodega sur', dependency: 'Mantenimiento', updated: '12 Jun, 11:20', status: 'Stock bajo', brand: 'Stanley', unit: 'Kit', cost: 75, barcode: 'PRD-0201' },
]

const initialDependencies: DependencyRecord[] = [
  { id: 1, name: 'Administración', code: 'DEP-001', description: 'Oficinas administrativas', responsible: 'Laura Méndez', location: 'Piso 1', phone: '+57 601 555 0101', email: 'admin@acme.co', status: 'Activo', createdAt: '2026-01-12' },
  { id: 2, name: 'Tecnología', code: 'DEP-002', description: 'Infraestructura y soporte', responsible: 'Carlos Ruiz', location: 'Piso 2', phone: '+57 601 555 0102', email: 'ti@acme.co', status: 'Activo', createdAt: '2026-01-12' },
  { id: 3, name: 'Operaciones', code: 'DEP-003', description: 'Operación principal', responsible: 'Ana Torres', location: 'Bodega norte', phone: '+57 601 555 0103', email: 'ops@acme.co', status: 'Activo', createdAt: '2026-02-03' },
]
const initialUsers: UserRecord[] = [{ id: 1, firstName: 'Juan', lastName: 'Delgado', username: 'jdelgado', email: 'juan@acme.co', phone: '+57 300 555 0101', role: 'Administrador', dependency: 'Administración', status: 'Activo', createdAt: '2026-01-08' }, { id: 2, firstName: 'Laura', lastName: 'Méndez', username: 'lmendez', email: 'laura@acme.co', phone: '+57 300 555 0102', role: 'Supervisora', dependency: 'Administración', status: 'Activo', createdAt: '2026-01-14' }]
const initialCategories: CategoryRecord[] = [{ id: 1, name: 'Tecnología', code: 'CAT-001', description: 'Equipos y periféricos', status: 'Activo' }, { id: 2, name: 'Mobiliario', code: 'CAT-002', description: 'Muebles de oficina', status: 'Activo' }, { id: 3, name: 'Papelería', code: 'CAT-003', description: 'Consumibles de oficina', status: 'Activo' }]
const initialSuppliers: SupplierRecord[] = [{ id: 1, name: 'Tech Supply', company: 'Tech Supply S.A.', phone: '+57 601 555 0201', email: 'ventas@techsupply.co', address: 'Carrera 12 # 80-10', contact: 'Mariana Gil', status: 'Activo' }, { id: 2, name: 'OfiMarket', company: 'OfiMarket Ltda.', phone: '+57 601 555 0202', email: 'compras@ofimarket.co', address: 'Calle 90 # 14-22', contact: 'Pedro León', status: 'Activo' }]

const recentMovements: Movement[] = [
  { type: 'Entrada', product: 'Monitor Dell 24”', detail: 'Administración · OC-1092', quantity: '+24', date: 'Hoy, 10:42', tone: 'green' },
  { type: 'Salida', product: 'Silla ergonómica Pro', detail: 'Recursos Humanos · SO-3841', quantity: '-8', date: 'Hoy, 09:18', tone: 'orange' },
  { type: 'Transferencia', product: 'Teclado inalámbrico', detail: 'Tecnología → Operaciones', quantity: '16', date: 'Ayer, 14:05', tone: 'blue' },
  { type: 'Entrada', product: 'Kit de herramientas', detail: 'Mantenimiento · OC-1087', quantity: '+12', date: '12 Jun, 11:20', tone: 'green' },
]

const stats = [
  { label: 'Productos totales', value: '248', change: '+12.5%', note: 'vs. mes anterior', icon: Package, tone: 'blue' },
  { label: 'Disponibles', value: '182', change: '+8.2%', note: 'stock saludable', icon: ShieldCheck, tone: 'green' },
  { label: 'Stock bajo', value: '42', change: '+4.6%', note: 'requieren atención', icon: AlertTriangle, tone: 'amber' },
  { label: 'Agotados', value: '24', change: '-2.1%', note: 'vs. mes anterior', icon: Boxes, tone: 'red' },
]

function App({ userName = 'Usuario', userEmail = '', roleLabel = '', onLogout }: { userName?: string; userEmail?: string; roleLabel?: string; onLogout?: () => void } = {}) {
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || 'U'
  const firstName = userName.trim().split(/\s+/)[0] || 'Usuario'
  const [active, setActive] = useState('Dashboard')
  const [products, setProducts] = useState(initialProducts)
  const [movements, setMovements] = useState<MovementRecord[]>([])
  const [users, setUsers] = useState(initialUsers)
  const [dependencies, setDependencies] = useState(initialDependencies)
  const [categories, setCategories] = useState(initialCategories)
  const [suppliers, setSuppliers] = useState(initialSuppliers)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Todas las categorías')
  const [modalOpen, setModalOpen] = useState(false)
  const [entityModal, setEntityModal] = useState<EntityKind | null>(null)
  const [qrPreview, setQrPreview] = useState<{ code: string; name: string; dataUrl: string } | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerMode, setScannerMode] = useState<MovementType>('Salida')
  const [continuousScan, setContinuousScan] = useState(false)
  const [notice, setNotice] = useState('')
  const [mobileNav, setMobileNav] = useState(false)

  useEffect(() => {
    api.bootstrap().then((data) => {
      setProducts(data.products)
      setUsers(data.users)
      setDependencies(data.dependencies)
      setCategories(data.categories)
      setSuppliers(data.suppliers)
      setMovements(data.movements)
    }).catch(() => showNotice('API no disponible: usando datos locales'))
  }, [])

  const filteredProducts = useMemo(() => products.filter((product) => {
    const matchesQuery = `${product.name} ${product.code} ${product.dependency}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (category === 'Todas las categorías' || product.category === category)
  }), [products, query, category])

  const showNotice = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3200)
  }

  const openScanner = (mode: MovementType = 'Salida', continuous = false) => {
    setScannerMode(mode)
    setContinuousScan(continuous)
    setScannerOpen(true)
  }

  const recordMovement = async (productId: number, type: MovementType, quantity: number, origin: string, destination: string, reason: string, supplier: string, notes: string) => {
    try {
      const result = await api.createMovement({ productId, type, quantity, origin, destination, reason, supplier, notes })
      setProducts((current) => current.map((item) => item.id === result.product.id ? result.product : item))
      setMovements((current) => [result.movement, ...current])
      showNotice(`${type} registrada: ${result.product.name}`)
      return true
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo registrar el movimiento'); return false }
  }

  const addProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || 'Nuevo producto')
    const code = `PRD-${String(products.length + 1).padStart(4, '0')}`
    const qrData = JSON.stringify({ id: Date.now(), code, name })
    const dataUrl = await QRCode.toDataURL(qrData, { width: 220, margin: 2, color: { dark: '#172b4d', light: '#ffffff' } })
    const newProduct: Product = { id: Date.now(), code, name, category: String(form.get('category') || 'General'), quantity: Number(form.get('quantity') || 0), minimum: Number(form.get('minimum') || 10), location: 'Almacén central', dependency: String(form.get('dependency') || dependencies[0]?.name || 'Sin dependencia'), updated: 'Ahora', status: 'En stock', brand: 'Sin marca', unit: 'Unidad', cost: 0, barcode: code }
    newProduct.status = newProduct.quantity === 0 ? 'Agotado' : newProduct.quantity < newProduct.minimum ? 'Stock bajo' : 'En stock'
    let created: Product
    try { created = await api.createProduct(newProduct) } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo guardar el producto'); return }
    setProducts((current) => [created, ...current])
    setModalOpen(false)
    setQrPreview({ code: created.code, name: created.name, dataUrl })
    showNotice('Producto creado correctamente')
  }

  const openModuleAction = (module: string) => {
    if (module === 'Usuarios' || module === 'Dependencias' || module === 'Categorías' || module === 'Proveedores') setEntityModal(module)
    else if (module === 'Productos' || module === 'Dashboard') setModalOpen(true)
    else if (module === 'Entradas') openScanner('Entrada')
    else if (module === 'Salidas') openScanner('Salida')
    else if (module === 'Transferencias') openScanner('Transferencia')
    else showNotice(`El módulo ${module} se actualiza automáticamente con las operaciones registradas`)
  }

  const saveEntity = async (kind: EntityKind, form: Record<string, string>) => {
    const collection = kind === 'Usuarios' ? 'users' : kind === 'Dependencias' ? 'dependencies' : kind === 'Categorías' ? 'categories' : 'suppliers'
    try {
      const record = await api.createEntity(collection, { ...form, status: 'Activo' })
      if (kind === 'Usuarios') setUsers((current) => [record, ...current])
      if (kind === 'Dependencias') setDependencies((current) => [record, ...current])
      if (kind === 'Categorías') setCategories((current) => [record, ...current])
      if (kind === 'Proveedores') setSuppliers((current) => [record, ...current])
      setEntityModal(null); showNotice(`${kind.slice(0, -1)} creado correctamente`)
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo guardar la entidad') }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
        <div className="brand"><div className="brand-mark"><Boxes size={20} /></div><span>NEXO</span><button className="mobile-close icon-button" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
        <div className="workspace-switcher"><div className="workspace-avatar">AC</div><div><strong>Acme Corp.</strong><span>Workspace principal</span></div><ChevronDown size={16} /></div>
        <nav className="nav-list">
          {navGroups.map((group, groupIndex) => <div className="nav-group" key={group.title || groupIndex}>{group.title && <div className="nav-title">{group.title}</div>}{group.items.map(({ label, icon: Icon, count }) => <button key={label} className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => { setActive(label); setMobileNav(false) }}><Icon size={18} strokeWidth={active === label ? 2.3 : 1.8} /><span>{label}</span>{count && <small>{count}</small>}{active === label && <ChevronRight className="nav-arrow" size={15} />}</button>)}</div>)}
        </nav>
        <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17} /></div><div><strong>¿Necesitas ayuda?</strong><span>Consulta el centro de soporte</span></div><ChevronRight size={15} /></div><div className="user-mini"><div className="avatar">{initials}</div><div style={{ minWidth: 0 }}><strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{userName}</strong><span>{roleLabel || userEmail || 'Sesión iniciada'}</span></div>{onLogout ? <button className="icon-button" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={17} /></button> : <MoreHorizontal size={18} />}</div></div>
      </aside>
      <main className="main-area">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)}><Menu size={21} /></button><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{active}</strong></div><div className="topbar-actions"><div className="global-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en Nexo..." /><kbd>⌘ K</kbd></div><button className="icon-button notification-button" aria-label="Notificaciones"><Bell size={19} /><i /></button><div className="top-avatar" title={userEmail || userName}>{initials}</div><ChevronDown size={15} className="top-chevron" /></div></header>
        <div className="content">
          {active === 'Dashboard' ? <Dashboard products={products} movements={movements} userFirstName={firstName} onNew={() => openModuleAction('Dashboard')} onNotice={showNotice} onScan={() => openScanner('Salida')} onExport={() => downloadWorkbook(products, movements)} /> : active === 'Escáner de Inventario' ? <ScannerLanding onScan={openScanner} onExport={() => downloadWorkbook(products, movements)} /> : active === 'Reportes' ? <Reports products={products} movements={movements} onExport={() => downloadWorkbook(products, movements)} /> : <ModuleView active={active} products={filteredProducts} users={users} dependencies={dependencies} categories={categories} suppliers={suppliers} onNew={() => openModuleAction(active)} onNotice={showNotice} onScan={() => openModuleAction(active)} />}
        </div>
      </main>
      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false) }}><div className="modal"><div className="modal-header"><div><span className="eyebrow">Catálogo</span><h2>Nuevo producto</h2><p>Completa los datos para agregar un producto al inventario.</p></div><button className="icon-button" onClick={() => setModalOpen(false)}><X size={19} /></button></div><form onSubmit={addProduct}><div className="form-grid"><label>Nombre del producto<input name="name" required placeholder="Ej. Laptop Lenovo ThinkPad" /></label><label>Categoría<select name="category" defaultValue={categories[0]?.name}>{categories.map((item) => <option key={item.id}>{item.name}</option>)}</select></label><label>Dependencia<select name="dependency" defaultValue={dependencies[0]?.name}>{dependencies.map((item) => <option key={item.id}>{item.name}</option>)}</select></label><label>Stock actual<input name="quantity" required type="number" min="0" placeholder="0" /></label><label>Stock mínimo<input name="minimum" required type="number" min="0" defaultValue="10" /></label></div><div className="modal-footer"><button type="button" className="button secondary" onClick={() => setModalOpen(false)}>Cancelar</button><button type="submit" className="button primary"><Plus size={17} /> Crear producto</button></div></form></div></div>}
      {entityModal && <EntityFormModal kind={entityModal} dependencies={dependencies} onClose={() => setEntityModal(null)} onSave={saveEntity} />}
      {scannerOpen && <ScannerModal mode={scannerMode} products={products} continuous={continuousScan} onClose={() => setScannerOpen(false)} onConfirm={recordMovement} />}
      {qrPreview && <QrPreview product={qrPreview} onClose={() => setQrPreview(null)} />}
      {notice && <div className="toast"><div className="toast-check">✓</div><div><strong>{notice}</strong><span>Los cambios se guardaron correctamente.</span></div><button onClick={() => setNotice('')}><X size={15} /></button></div>}
    </div>
  )
}

function Dashboard({ products, movements, userFirstName = 'Usuario', onNew, onNotice, onScan, onExport }: { products: Product[]; movements: MovementRecord[]; userFirstName?: string; onNew: () => void; onNotice: (message: string) => void; onScan: () => void; onExport: () => void }) {
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches'
  const firstName = userFirstName.trim().split(/\s+/)[0] || 'Usuario'
  const dashboardStats = [products.length, products.filter((product) => product.status === 'En stock').length, products.filter((product) => product.status === 'Stock bajo').length, products.filter((product) => product.status === 'Agotado').length]
  return <>
    <section className="page-heading"><div><span className="eyebrow">Resumen general</span><h1>{greeting}, {firstName} <span className="wave">✦</span></h1><p>Aquí tienes lo que está pasando con tu inventario hoy.</p></div><div className="heading-actions"><button className="button secondary" onClick={onExport}><Download size={17} /> Exportar Excel</button><button className="button scan-button" onClick={onScan}><ScanLine size={17} /> Escanear producto</button><button className="button primary" onClick={onNew}><Plus size={18} /> Nuevo producto</button></div></section>
    <div className="stats-grid">{stats.map(({ label, change, note, icon: Icon, tone }, index) => <div className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={19} /></div><div className="stat-label">{label}<span className={`trend ${tone === 'red' ? 'negative' : ''}`}>{change}</span></div><strong className="stat-value">{dashboardStats[index]}</strong><span className="stat-note">{note}</span><div className={`sparkline ${tone}`}><span /><span /><span /><span /><span /><span /><span /></div></div>)}</div>
    <div className="dashboard-grid"><InventoryChart /><MovementChart /></div>
    <div className="dashboard-grid lower"><RecentMovements movements={movements} onNotice={onNotice} /><LowStock products={products} /></div>
  </>
}

function InventoryChart() { const bars = [38, 54, 47, 68, 52, 74, 59, 83, 67, 76, 88, 72]; return <section className="panel chart-panel"><div className="panel-heading"><div><h2>Flujo de inventario</h2><p>Entradas vs. salidas durante los últimos 12 meses</p></div><button className="select-button">Últimos 12 meses <ChevronDown size={15} /></button></div><div className="legend"><span><i className="legend-dot green" /> Entradas</span><span><i className="legend-dot blue" /> Salidas</span></div><div className="bar-chart"><div className="axis"><span>120</span><span>80</span><span>40</span><span>0</span></div><div className="bars">{bars.map((height, index) => <div className="bar-group" key={index}><div className="bar-pair"><i className="bar green" style={{ height: `${height}%` }} /><i className="bar blue" style={{ height: `${Math.max(22, height - 24)}%` }} /></div><span>{['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][index]}</span></div>)}</div></div></section> }
function MovementChart() { return <section className="panel movement-chart"><div className="panel-heading"><div><h2>Productos con mayor movimiento</h2><p>Basado en los últimos 30 días</p></div><button className="more-button"><MoreHorizontal size={19} /></button></div><div className="movement-list">{[['Monitor Dell 24”', 'Tecnología', '82%', 'blue'], ['Silla ergonómica Pro', 'Mobiliario', '64%', 'green'], ['Resma papel carta', 'Papelería', '48%', 'amber'], ['Kit de herramientas', 'Mantenimiento', '32%', 'orange']].map(([name, category, percentage, color], index) => <div className="movement-row" key={name}><div className={`product-number ${color}`}>0{index + 1}</div><div className="movement-name"><strong>{name}</strong><span>{category}</span></div><div className="progress"><div className={`progress-fill ${color}`} style={{ width: percentage }} /></div><b>{percentage}</b></div>)}</div><button className="text-button">Ver todos los productos <ChevronRight size={15} /></button></section> }
function RecentMovements({ movements, onNotice }: { movements: MovementRecord[]; onNotice: (message: string) => void }) { return <section className="panel table-panel"><div className="panel-heading"><div><h2>Movimientos recientes</h2><p>Últimas actividades registradas</p></div><button className="text-button" onClick={() => onNotice('Mostrando todos los movimientos')}>Ver todos <ChevronRight size={15} /></button></div><div className="movement-table">{movements.length === 0 ? <div className="report-empty">No hay movimientos registrados todavía.</div> : movements.slice(0, 4).map((movement) => <div className="movement-item" key={movement.id}><div className={`movement-type ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Entrada' ? <ArrowDownToLine size={16} /> : movement.type === 'Salida' ? <ArrowUpFromLine size={16} /> : <ArrowLeftRight size={16} />}</div><div className="movement-info"><strong>{movement.product}</strong><span>{movement.type} · {movement.user}</span></div><strong className={`quantity ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Salida' ? '-' : '+'}{movement.quantity}</strong><span className="movement-date">{movement.date}</span></div>)}</div></section> }
function LowStock({ products }: { products: Product[] }) { const alerts = products.filter((product) => product.status !== 'En stock'); return <section className="panel low-stock-panel"><div className="panel-heading"><div><h2>Alertas de stock</h2><p>Productos que necesitan atención</p></div><span className="alert-count">{alerts.length} pendientes</span></div><div className="alert-list">{alerts.length === 0 ? <div className="report-empty">No hay alertas activas.</div> : alerts.slice(0, 3).map((product) => <div className="alert-row" key={product.id}><div className={`alert-product ${product.status === 'Agotado' ? 'red' : 'amber'}`}><AlertTriangle size={16} /></div><div><strong>{product.name}</strong><span>{product.quantity} unidades · mín. {product.minimum}</span></div><span className={`status-badge ${product.status === 'Agotado' ? 'red' : 'amber'}`}>{product.status}</span></div>)}</div><button className="text-button">Revisar inventario <ChevronRight size={15} /></button></section> }

function ModuleView({ active, products, users, dependencies, categories, suppliers, onNew, onNotice, onScan }: { active: string; products: Product[]; users: UserRecord[]; dependencies: DependencyRecord[]; categories: CategoryRecord[]; suppliers: SupplierRecord[]; onNew: () => void; onNotice: (message: string) => void; onScan: () => void }) {
  if (active === 'Usuarios' || active === 'Dependencias' || active === 'Categorías' || active === 'Proveedores') return <EntityModule active={active} users={users} dependencies={dependencies} categories={categories} suppliers={suppliers} onNew={onNew} onNotice={onNotice} />
  const isInventory = active === 'Inventario' || active === 'Productos'
  return <><section className="page-heading"><div><span className="eyebrow">Gestión operativa</span><h1>{active}</h1><p>{isInventory ? 'Consulta y administra todos los artículos de tu organización.' : `Gestiona ${active.toLowerCase()} desde un solo lugar.`}</p></div><div className="heading-actions"><button className="button scan-button" onClick={onScan}><ScanLine size={17} /> Escanear producto</button><button className="button secondary"><Filter size={17} /> Filtros</button><button className="button primary" onClick={onNew}><Plus size={18} /> {active === 'Inventario' ? 'Registrar movimiento' : `Nuevo ${active === 'Productos' ? 'producto' : active.toLowerCase().replace('categorías', 'categoría')}`}</button></div></section>{isInventory ? <section className="panel inventory-panel"><div className="inventory-toolbar"><div className="table-search"><Search size={17} /><input placeholder="Buscar por nombre, código o dependencia..." /></div><select defaultValue="Todas las categorías"><option>Todas las categorías</option><option>Tecnología</option><option>Mobiliario</option><option>Papelería</option><option>Mantenimiento</option></select><select defaultValue="Todas las dependencias"><option>Todas las dependencias</option><option>Administración</option><option>Tecnología</option><option>Operaciones</option></select><button className="icon-button filter-button"><SlidersHorizontal size={17} /></button></div><div className="data-table"><div className="table-head"><span>Producto</span><span>Categoría</span><span>Existencias</span><span>Ubicación</span><span>Dependencia</span><span>Estado</span><span /></div>{products.map((product) => <div className="table-row" key={product.id}><div className="product-cell"><div className="product-symbol"><Package size={16} /></div><div><strong>{product.name}</strong><span>{product.code}</span></div></div><span>{product.category}</span><div className="stock-cell"><strong>{product.quantity}</strong><span>mín. {product.minimum}</span></div><span>{product.location}</span><span>{product.dependency}</span><span className={`status-badge ${product.status === 'En stock' ? 'green' : product.status === 'Stock bajo' ? 'amber' : 'red'}`}>{product.status}</span><button className="more-button" onClick={() => onNotice(`Acciones para ${product.name}`)}><MoreHorizontal size={18} /></button></div>)}</div><div className="pagination"><span>Mostrando <strong>1-{products.length}</strong> de <strong>248</strong> productos</span><div><button className="page-button disabled">‹</button><button className="page-button active">1</button><button className="page-button">2</button><button className="page-button">3</button><span>...</span><button className="page-button">25</button><button className="page-button">›</button></div></div></section> : <section className="empty-module panel"><div className="empty-icon"><ContactRound size={28} /></div><h2>Vista de {active}</h2><p>Este módulo está listo para conectar con tus flujos de trabajo y datos.</p><button className="button primary" onClick={onNew}><Plus size={17} /> Crear registro</button></section>}</>
}

function EntityModule({ active, users, dependencies, categories, suppliers, onNew, onNotice }: { active: EntityKind; users: UserRecord[]; dependencies: DependencyRecord[]; categories: CategoryRecord[]; suppliers: SupplierRecord[]; onNew: () => void; onNotice: (message: string) => void }) {
  const config = { Usuarios: { title: 'Usuarios', subtitle: 'Administra accesos, roles y responsables del sistema.', action: 'Nuevo usuario' }, Dependencias: { title: 'Dependencias', subtitle: 'Gestiona departamentos, áreas y ubicaciones de inventario.', action: 'Nueva dependencia' }, Categorías: { title: 'Categorías', subtitle: 'Organiza los productos con categorías reutilizables.', action: 'Nueva categoría' }, Proveedores: { title: 'Proveedores', subtitle: 'Mantén actualizado el directorio de proveedores.', action: 'Nuevo proveedor' } }[active]
  return <><section className="page-heading"><div><span className="eyebrow">Administración</span><h1>{config.title}</h1><p>{config.subtitle}</p></div><button className="button primary" onClick={onNew}><Plus size={18} /> {config.action}</button></section><section className="panel inventory-panel entity-panel"><div className="inventory-toolbar"><div className="table-search"><Search size={17} /><input placeholder={`Buscar ${active.toLowerCase()}...`} /></div><button className="button secondary"><Filter size={16} /> Filtrar</button></div>{active === 'Usuarios' && <div className="entity-table"><div className="table-head"><span>Usuario</span><span>Rol</span><span>Dependencia</span><span>Correo</span><span>Estado</span><span /></div>{users.map((user) => <div className="table-row" key={user.id}><div className="product-cell"><div className="user-table-avatar">{user.firstName[0]}{user.lastName[0]}</div><div><strong>{user.firstName} {user.lastName}</strong><span>@{user.username}</span></div></div><span>{user.role}</span><span>{user.dependency}</span><span>{user.email}</span><span className="status-badge green">{user.status}</span><button className="more-button" onClick={() => onNotice(`Actividad de ${user.firstName} ${user.lastName}`)}><MoreHorizontal size={18} /></button></div>)}</div>}{active === 'Dependencias' && <div className="entity-table"><div className="table-head"><span>Dependencia</span><span>Código</span><span>Responsable</span><span>Ubicación</span><span>Estado</span><span /></div>{dependencies.map((dependency) => <div className="table-row" key={dependency.id}><div className="product-cell"><div className="product-symbol"><Building2 size={16} /></div><div><strong>{dependency.name}</strong><span>{dependency.description}</span></div></div><span>{dependency.code}</span><span>{dependency.responsible}</span><span>{dependency.location}</span><span className="status-badge green">{dependency.status}</span><button className="more-button" onClick={() => onNotice(`Inventario de ${dependency.name}`)}><MoreHorizontal size={18} /></button></div>)}</div>}{active === 'Categorías' && <div className="entity-table"><div className="table-head"><span>Categoría</span><span>Código</span><span>Descripción</span><span>Productos</span><span>Estado</span><span /></div>{categories.map((category) => <div className="table-row" key={category.id}><div className="product-cell"><div className="product-symbol"><ClipboardList size={16} /></div><div><strong>{category.name}</strong><span>Catálogo reutilizable</span></div></div><span>{category.code}</span><span>{category.description}</span><span>Calculado</span><span className="status-badge green">{category.status}</span><button className="more-button" onClick={() => onNotice(`Acciones para ${category.name}`)}><MoreHorizontal size={18} /></button></div>)}</div>}{active === 'Proveedores' && <div className="entity-table"><div className="table-head"><span>Proveedor</span><span>Empresa</span><span>Contacto</span><span>Correo</span><span>Estado</span><span /></div>{suppliers.map((supplier) => <div className="table-row" key={supplier.id}><div className="product-cell"><div className="product-symbol"><Truck size={16} /></div><div><strong>{supplier.name}</strong><span>{supplier.address}</span></div></div><span>{supplier.company}</span><span>{supplier.contact} · {supplier.phone}</span><span>{supplier.email}</span><span className="status-badge green">{supplier.status}</span><button className="more-button" onClick={() => onNotice(`Productos suministrados por ${supplier.name}`)}><MoreHorizontal size={18} /></button></div>)}</div>}</section></>
}

function EntityFormModal({ kind, dependencies, onClose, onSave }: { kind: EntityKind; dependencies: DependencyRecord[]; onClose: () => void; onSave: (kind: EntityKind, form: Record<string, string>) => void }) {
  const labels = { Usuarios: ['Nuevo usuario', 'Crea una cuenta con rol y dependencia asignada.'], Dependencias: ['Nueva dependencia', 'Registra una ubicación responsable del inventario.'], Categorías: ['Nueva categoría', 'Crea una categoría reutilizable para productos.'], Proveedores: ['Nuevo proveedor', 'Agrega un proveedor al catálogo de compras.'] }[kind]
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>; onSave(kind, values) }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className="modal"><div className="modal-header"><div><span className="eyebrow">{kind}</span><h2>{labels[0]}</h2><p>{labels[1]}</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div><form onSubmit={handleSubmit}><div className="form-grid entity-form">{kind === 'Usuarios' && <><label>Nombre<input name="firstName" required /></label><label>Apellido<input name="lastName" required /></label><label>Usuario<input name="username" required /></label><label>Correo electrónico<input name="email" required type="email" /></label><label>Teléfono<input name="phone" /></label><label>Rol<select name="role" defaultValue="Operador"><option>Administrador</option><option>Supervisora</option><option>Operador</option><option>Consulta</option></select></label><label>Dependencia asignada<select name="dependency" defaultValue={dependencies[0]?.name}>{dependencies.map((dependency) => <option key={dependency.id}>{dependency.name}</option>)}</select></label></>}{kind === 'Dependencias' && <><label>Nombre<input name="name" required /></label><label>Código<input name="code" placeholder="DEP-004 (opcional)" /></label><label>Descripción<input name="description" /></label><label>Responsable<input name="responsible" required /></label><label>Ubicación<input name="location" required /></label><label>Teléfono<input name="phone" /></label><label>Correo<input name="email" type="email" /></label></>}{kind === 'Categorías' && <><label>Nombre<input name="name" required /></label><label>Código<input name="code" placeholder="CAT-004 (opcional)" /></label><label>Descripción<input name="description" /></label></>}{kind === 'Proveedores' && <><label>Nombre<input name="name" required /></label><label>Empresa<input name="company" required /></label><label>Persona de contacto<input name="contact" required /></label><label>Teléfono<input name="phone" /></label><label>Correo<input name="email" type="email" /></label><label>Dirección<input name="address" /></label></>}</div><div className="modal-footer"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button type="submit" className="button primary"><Plus size={17} /> Guardar {kind.slice(0, -1).toLowerCase()}</button></div></form></div></div>
}

function ScannerLanding({ onScan, onExport }: { onScan: (mode: MovementType, continuous?: boolean) => void; onExport: () => void }) {
  return <>
    <section className="page-heading"><div><span className="eyebrow">Operación express</span><h1>Escáner de Inventario</h1><p>Escanea, identifica y registra movimientos en segundos.</p></div><div className="heading-actions"><button className="button secondary" onClick={onExport}><Download size={17} /> Exportar Excel</button></div></section>
    <section className="scanner-hero panel"><div className="scanner-copy"><div className="scanner-logo"><QrCode size={30} /></div><span className="eyebrow">Lectura inteligente</span><h2>Todo empieza con un escaneo</h2><p>Usa la cámara, un lector USB/Bluetooth o escribe el código del producto. Nexo completa el resto automáticamente.</p><div className="scanner-actions"><button className="button primary" onClick={() => onScan('Salida')}><ScanLine size={18} /> Escanear producto</button><button className="button secondary" onClick={() => onScan('Salida', true)}><RefreshCw size={17} /> Modo continuo</button></div></div><div className="scanner-visual"><div className="scan-frame"><span className="corner top-left" /><span className="corner top-right" /><span className="corner bottom-left" /><span className="corner bottom-right" /><ScanLine size={36} /></div><div className="scan-pulse" /></div></section>
    <div className="quick-grid"><QuickAction tone="green" icon={<ArrowDownToLine size={20} />} title="Entrada rápida" description="Recibir productos" onClick={() => onScan('Entrada')} /><QuickAction tone="red" icon={<ArrowUpFromLine size={20} />} title="Salida rápida" description="Despachar productos" onClick={() => onScan('Salida')} /><QuickAction tone="blue" icon={<ArrowLeftRight size={20} />} title="Transferencia" description="Mover entre dependencias" onClick={() => onScan('Transferencia')} /></div>
  </>
}

function QuickAction({ tone, icon, title, description, onClick }: { tone: string; icon: React.ReactNode; title: string; description: string; onClick: () => void }) { return <button className="quick-action" onClick={onClick}><div className={`quick-icon ${tone}`}>{icon}</div><div><strong>{title}</strong><span>{description}</span></div><ChevronRight size={17} /></button> }

function QrPreview({ product, onClose }: { product: { code: string; name: string; dataUrl: string }; onClose: () => void }) {
  const barcodeRef = useRef<SVGSVGElement>(null)
  useEffect(() => { if (barcodeRef.current) JsBarcode(barcodeRef.current, product.code, { format: 'CODE128', width: 1.7, height: 46, displayValue: true, fontSize: 11, margin: 4 }) }, [product])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className="modal qr-modal"><div className="modal-header"><div><span className="eyebrow">Identificadores generados</span><h2>{product.name}</h2><p>{product.code} · listos para imprimir o guardar.</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div><div className="qr-preview"><img src={product.dataUrl} alt={`Código QR de ${product.name}`} /><svg ref={barcodeRef} aria-label={`Código de barras ${product.code}`} /><strong>{product.code}</strong></div><div className="modal-footer"><button className="button secondary" onClick={onClose}>Cerrar</button><a className="button primary" href={product.dataUrl} download={`${product.code}-qr.png`}><Download size={17} /> Descargar QR</a></div></div></div>
}

function ScannerModal({ mode, products, continuous, onClose, onConfirm }: { mode: MovementType; products: Product[]; continuous: boolean; onClose: () => void; onConfirm: (productId: number, type: MovementType, quantity: number, origin: string, destination: string, reason: string, supplier: string, notes: string) => Promise<boolean> }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [camera, setCamera] = useState(false)
  const [code, setCode] = useState('')
  const [selected, setSelected] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState('Consumo interno')
  const [supplier, setSupplier] = useState('Proveedor general')
  const [destination, setDestination] = useState('Tecnología')
  const [queue, setQueue] = useState<{ product: Product; quantity: number }[]>([])
  const [error, setError] = useState('')
  const controlsRef = useRef<IScannerControls | null>(null)
  const findProduct = (value: string) => products.find((product) => product.code.toLowerCase() === value.trim().toLowerCase() || product.barcode.toLowerCase() === value.trim().toLowerCase()) || null
  const identify = (value: string) => { let lookup = value.trim(); try { const payload = JSON.parse(lookup) as { code?: string }; lookup = payload.code || lookup } catch { /* el lector manual puede enviar el código plano */ } const product = findProduct(lookup); if (product) { setSelected(product); setError('') } else setError('No encontramos un producto con ese código.') }
  const startCamera = async () => { if (!videoRef.current) return; setCamera(true); setError(''); try { const reader = new BrowserMultiFormatReader(); controlsRef.current = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => { if (result) { identify(result.getText()); controlsRef.current?.stop(); setCamera(false) } }) } catch { setCamera(false); setError('No se pudo acceder a la cámara. Revisa los permisos del navegador o escribe el código manualmente.') } }
  useEffect(() => () => { controlsRef.current?.stop() }, [])
  const confirm = async () => { if (!selected) return; if (mode === 'Salida' && quantity > selected.quantity) { setError(`Stock insuficiente. Disponible: ${selected.quantity}`); return } if (continuous) { setQueue((items) => [...items, { product: selected, quantity }]); setSelected(null); setCode(''); setQuantity(1); return } if (await onConfirm(selected.id, mode, quantity, selected.dependency, destination, reason, supplier, 'Registro realizado desde escáner')) onClose() }
  const confirmQueue = async () => { for (const item of queue) await onConfirm(item.product.id, mode, item.quantity, item.product.dependency, destination, reason, supplier, 'Movimiento continuo'); onClose() }
  return <div className="modal-backdrop"><div className="modal scanner-modal"><div className="modal-header"><div><span className="eyebrow">{continuous ? 'Modo continuo' : 'Movimiento rápido'}</span><h2>{mode} de inventario</h2><p>Escanea un producto o introduce su código.</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div><div className="scanner-mode-tabs"><button className={mode === 'Entrada' ? 'active green' : ''}>Entrada</button><button className={mode === 'Salida' ? 'active red' : ''}>Salida</button><button className={mode === 'Transferencia' ? 'active blue' : ''}>Transferencia</button></div><div className="camera-box">{camera ? <video ref={videoRef} autoPlay muted playsInline /> : <><div className="camera-placeholder"><QrCode size={38} /><strong>Apunta al código del producto</strong><span>La cámara detectará QR y barras automáticamente</span></div><button className="button primary camera-start" onClick={startCamera}><ScanLine size={17} /> Activar cámara</button></>}</div><div className="manual-scan"><div className="table-search"><Search size={17} /><input value={code} onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && identify(code)} placeholder="Código manual o lector USB/Bluetooth..." /></div><button className="button secondary" onClick={() => identify(code)}>Identificar</button></div>{error && <div className="scan-error"><AlertTriangle size={15} /> {error}</div>}{selected && <div className="detected-product"><div className="product-symbol"><Package size={20} /></div><div className="detected-info"><span>Producto detectado · {selected.code}</span><strong>{selected.name}</strong><small>{selected.dependency} · {selected.location} · <b className={selected.status === 'En stock' ? 'green-text' : 'amber-text'}>{selected.quantity} disponibles</b></small></div><span className={`status-badge ${selected.status === 'En stock' ? 'green' : selected.status === 'Stock bajo' ? 'amber' : 'red'}`}>{selected.status}</span></div>} {selected && <div className="scan-fields"><label>Cantidad<input type="number" min="1" max={mode === 'Salida' ? selected.quantity : undefined} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>{mode === 'Salida' && <label>Motivo<select value={reason} onChange={(event) => setReason(event.target.value)}><option>Consumo interno</option><option>Entrega a colaborador</option><option>Daño o baja</option><option>Otro</option></select></label>}{mode === 'Entrada' && <label>Proveedor<select value={supplier} onChange={(event) => setSupplier(event.target.value)}><option>Proveedor general</option><option>Tech Supply S.A.</option><option>OfiMarket</option></select></label>}{mode === 'Transferencia' && <label>Dependencia destino<select value={destination} onChange={(event) => setDestination(event.target.value)}><option>Tecnología</option><option>Administración</option><option>Operaciones</option><option>Mantenimiento</option></select></label>}</div>}{queue.length > 0 && <div className="scan-queue"><div><strong>Productos escaneados</strong><span>{queue.length} pendientes de confirmar</span></div>{queue.map((item) => <div className="queue-row" key={item.product.id}><span>{item.product.name}</span><b>{item.quantity} ×</b></div>)}<button className="button primary" onClick={confirmQueue}>Confirmar todos los movimientos</button></div>}<div className="modal-footer"><button className="button secondary" onClick={onClose}>Cancelar</button>{selected && <button className="button primary" onClick={confirm}>{continuous ? 'Agregar a la lista' : `Confirmar ${mode.toLowerCase()}`}</button>}</div></div></div>
}

function Reports({ products, movements, onExport }: { products: Product[]; movements: MovementRecord[]; onExport: () => void }) {
  const [type, setType] = useState('Todos los movimientos')
  const filtered = type === 'Todos los movimientos' ? movements : movements.filter((movement) => movement.type === type)
  const totalUnits = products.reduce((sum, product) => sum + product.quantity, 0)
  const inventoryValue = products.reduce((sum, product) => sum + product.quantity * product.cost, 0)
  const low = products.filter((product) => product.status === 'Stock bajo').length
  return <><section className="page-heading"><div><span className="eyebrow">Inteligencia operativa</span><h1>Reportes automáticos</h1><p>Indicadores calculados a partir del inventario y movimientos reales.</p></div><button className="button primary" onClick={onExport}><Download size={17} /> Exportar Excel</button></section><div className="report-filters panel"><div><span>Fecha inicial</span><input type="date" defaultValue="2026-09-01" /></div><div><span>Fecha final</span><input type="date" defaultValue="2026-09-06" /></div><div><span>Tipo de movimiento</span><select value={type} onChange={(event) => setType(event.target.value)}><option>Todos los movimientos</option><option>Entrada</option><option>Salida</option><option>Transferencia</option><option>Ajuste</option></select></div><button className="button secondary"><Filter size={16} /> Aplicar filtros</button></div><div className="report-stats"><ReportStat label="Unidades en inventario" value={String(totalUnits)} tone="blue" /><ReportStat label="Valor del inventario" value={`$${inventoryValue.toLocaleString('es-ES')}`} tone="green" /><ReportStat label="Movimientos filtrados" value={String(filtered.length)} tone="amber" /><ReportStat label="Productos con stock bajo" value={String(low)} tone="red" /></div><div className="report-grid"><section className="panel report-table"><div className="panel-heading"><div><h2>Actividad reciente</h2><p>Resultados actualizados en tiempo real</p></div><span className="live-badge"><i /> En vivo</span></div>{filtered.length === 0 ? <div className="report-empty">Aún no hay movimientos registrados. Usa el escáner para comenzar.</div> : <div className="report-movement-list">{filtered.slice(0, 8).map((movement) => <div className="report-movement" key={movement.id}><div className={`movement-type ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Entrada' ? <ArrowDownToLine size={15} /> : movement.type === 'Salida' ? <ArrowUpFromLine size={15} /> : <ArrowLeftRight size={15} />}</div><div><strong>{movement.product}</strong><span>{movement.type} · {movement.user} · {movement.date}</span></div><b>{movement.type === 'Salida' ? '-' : '+'}{movement.quantity}</b></div>)}</div>}</section><section className="panel"><div className="panel-heading"><div><h2>Inventario por dependencia</h2><p>Distribución actual de unidades</p></div></div><div className="dependency-bars">{['Administración', 'Tecnología', 'Operaciones', 'Mantenimiento'].map((dependency) => { const amount = products.filter((product) => product.dependency === dependency).reduce((sum, product) => sum + product.quantity, 0); const width = Math.min(100, Math.max(8, amount / Math.max(totalUnits, 1) * 100)); return <div className="dependency-row" key={dependency}><div><span>{dependency}</span><b>{amount}</b></div><div className="progress"><div className="progress-fill blue" style={{ width: `${width}%` }} /></div></div> })}</div></section></div></>
}

function ReportStat({ label, value, tone }: { label: string; value: string; tone: string }) { return <div className="report-stat panel"><div className={`report-dot ${tone}`} /><span>{label}</span><strong>{value}</strong><small>Actualizado ahora</small></div> }

function downloadWorkbook(products: Product[], movements: MovementRecord[]) {
  const workbook = XLSX.utils.book_new()
  const inventory = products.map((product) => ({ ID: product.id, Código: product.code, Producto: product.name, Categoría: product.category, Marca: product.brand, Unidad: product.unit, Stock: product.quantity, 'Stock mínimo': product.minimum, Estado: product.status, Dependencia: product.dependency, Ubicación: product.location, Costo: product.cost, 'Valor total': product.quantity * product.cost }))
  const movementRows = movements.map((movement) => ({ 'ID movimiento': movement.id, Fecha: movement.date.split(', ')[0], Hora: movement.date.split(', ')[1] || '', Tipo: movement.type, Producto: movement.product, Código: movement.code, Cantidad: movement.quantity, 'Dependencia origen': movement.origin, 'Dependencia destino': movement.destination, Usuario: movement.user, Motivo: movement.reason, Observaciones: movement.notes }))
  const entries = movementRows.filter((row) => row.Tipo === 'Entrada')
  const exits = movementRows.filter((row) => row.Tipo === 'Salida')
  const transfers = movementRows.filter((row) => row.Tipo === 'Transferencia')
  const dependencies = [...new Set(products.map((product) => product.dependency))].map((name, index) => { const items = products.filter((product) => product.dependency === name); return { ID: index + 1, Código: `DEP-${String(index + 1).padStart(3, '0')}`, Nombre: name, Responsable: 'Responsable asignado', Ubicación: items[0]?.location || '', 'Cantidad de productos': items.length, 'Cantidad de unidades': items.reduce((sum, item) => sum + item.quantity, 0), Estado: 'Activo' } })
  const summary = [{ Indicador: 'Total de productos', Valor: products.length }, { Indicador: 'Total de unidades', Valor: products.reduce((sum, product) => sum + product.quantity, 0) }, { Indicador: 'Valor del inventario', Valor: products.reduce((sum, product) => sum + product.quantity * product.cost, 0) }, { Indicador: 'Total de entradas', Valor: entries.length }, { Indicador: 'Total de salidas', Valor: exits.length }, { Indicador: 'Total de transferencias', Valor: transfers.length }, { Indicador: 'Productos con stock bajo', Valor: products.filter((product) => product.status === 'Stock bajo').length }, { Indicador: 'Productos agotados', Valor: products.filter((product) => product.status === 'Agotado').length }]
  ;[['Inventario', inventory], ['Movimientos', movementRows], ['Entradas', entries], ['Salidas', exits], ['Transferencias', transfers], ['Dependencias', dependencies], ['Resumen', summary]].forEach(([name, rows]) => { const sheet = XLSX.utils.json_to_sheet(rows as object[]); sheet['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 24 }, { wch: 20 }, { wch: 18 }]; XLSX.utils.book_append_sheet(workbook, sheet, name as string) })
  XLSX.writeFile(workbook, `nexo-inventario-${new Date().toISOString().slice(0, 10)}.xlsx`)
}

export default App
