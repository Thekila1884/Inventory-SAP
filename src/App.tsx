import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BarChart3, Bell,
  Boxes, Building2, ChevronDown, ChevronRight, CircleHelp, ClipboardList, CloudDownload,
  ContactRound, CreditCard, Download, FileBarChart, Filter, LayoutDashboard, Menu, MoreHorizontal, Package,
  LogOut, Pencil, Plus, QrCode, RefreshCw, RotateCcw, ScanLine, Search, Settings, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Truck,
  UserRound, UsersRound, X, type LucideIcon,
} from 'lucide-react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import * as XLSX from 'xlsx'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'
import { api } from './api'
import PaymentsPage from './PaymentsPage'
import ImprovementsPage from './ImprovementsPage'
import ThemeToggle from './ThemeToggle'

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
  { title: 'Administración', items: [{ label: 'Proveedores', icon: Truck }, { label: 'Usuarios', icon: UsersRound }, { label: 'Pagos', icon: CreditCard }, { label: 'Mejoras', icon: Sparkles }, { label: 'Reportes', icon: FileBarChart }, { label: 'Configuración', icon: Settings }] },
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
  const [depFilter, setDepFilter] = useState('Todas las dependencias')
  const [page, setPage] = useState(1)
  const pageSize = 10
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [editingEntity, setEditingEntity] = useState<{ kind: EntityKind; record: Record<string, unknown> } | null>(null)
  const [orgName, setOrgName] = useState(() => { try { return localStorage.getItem('nexo-org') || 'Acme Corp.' } catch { return 'Acme Corp.' } })
  const [defaultMinimum, setDefaultMinimum] = useState(() => { try { return Number(localStorage.getItem('nexo-default-minimum') || 10) } catch { return 10 } })
  const [notifOpen, setNotifOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { setPage(1) }, [query, category, depFilter])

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
    const matchesQuery = `${product.name} ${product.code} ${product.dependency} ${product.category}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (category === 'Todas las categorías' || product.category === category) && (depFilter === 'Todas las dependencias' || product.dependency === depFilter)
  }), [products, query, category, depFilter])
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pagedProducts = filteredProducts.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const lowStockAlerts = products.filter((product) => product.status !== 'En stock')
  const resetFilters = () => { setQuery(''); setCategory('Todas las categorías'); setDepFilter('Todas las dependencias') }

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

  const submitProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const quantity = Number(form.get('quantity') || 0)
    const minimum = Number(form.get('minimum') || 0)
    const codeInput = String(form.get('code') || '').trim()
    const payload = {
      name: String(form.get('name') || '').trim(),
      code: codeInput || undefined,
      barcode: String(form.get('barcode') || '').trim() || undefined,
      category: String(form.get('category') || 'General'),
      dependency: String(form.get('dependency') || dependencies[0]?.name || 'Sin dependencia'),
      quantity, minimum,
      location: String(form.get('location') || 'Almacén central').trim(),
      brand: String(form.get('brand') || '').trim() || 'Sin marca',
      unit: String(form.get('unit') || 'Unidad'),
      cost: Number(form.get('cost') || 0)
    }
    if (editingProduct) {
      try {
        const updated = await api.updateProduct(editingProduct.id, payload)
        setProducts((current) => current.map((item) => item.id === updated.id ? updated : item))
        setModalOpen(false); setEditingProduct(null)
        showNotice('Producto actualizado correctamente')
      } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo actualizar el producto') }
      return
    }
    const code = codeInput || `PRD-${String(products.length + 1).padStart(4, '0')}`
    try {
      const created = await api.createProduct({ ...payload, code: codeInput || code })
      const dataUrl = await QRCode.toDataURL(JSON.stringify({ id: created.id, code: created.code, name: created.name }), { width: 220, margin: 2, color: { dark: '#172b4d', light: '#ffffff' } })
      setProducts((current) => [created, ...current])
      setModalOpen(false)
      setQrPreview({ code: created.code, name: created.name, dataUrl })
      showNotice('Producto creado correctamente')
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo guardar el producto') }
  }

  const openNewProduct = () => { setEditingProduct(null); setModalOpen(true) }
  const closeProductModal = () => { setModalOpen(false); setEditingProduct(null) }
  const openEditProduct = (product: Product) => { setEditingProduct(product); setModalOpen(true) }

  const showProductQr = async (product: Product) => {
    try {
      const dataUrl = await QRCode.toDataURL(JSON.stringify({ id: product.id, code: product.code, name: product.name }), { width: 440, margin: 2, color: { dark: '#172b4d', light: '#ffffff' } })
      setQrPreview({ code: product.code, name: product.name, dataUrl })
    } catch { showNotice('No se pudo generar el código QR') }
  }

  const deleteProduct = async (product: Product) => {
    if (!window.confirm(`¿Eliminar “${product.name}” (${product.code})?\n\nEsta acción no se puede deshacer. Los movimientos históricos se conservan.`)) return
    try {
      await api.deleteProduct(product.id)
      setProducts((current) => current.filter((item) => item.id !== product.id))
      showNotice(`Producto eliminado: ${product.name}`)
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo eliminar el producto') }
  }

  const openModuleAction = (module: string) => {
    if (module === 'Usuarios' || module === 'Dependencias' || module === 'Categorías' || module === 'Proveedores') { setEditingEntity(null); setEntityModal(module) }
    else if (module === 'Productos' || module === 'Dashboard') openNewProduct()
    else if (module === 'Entradas') openScanner('Entrada')
    else if (module === 'Salidas' || module === 'Movimientos') openScanner('Salida')
    else if (module === 'Transferencias') openScanner('Transferencia')
    else if (module === 'Inventario') openScanner('Salida')
    else showNotice(`El módulo ${module} se actualiza automáticamente con las operaciones registradas`)
  }

  const collectionFor = (kind: EntityKind) => kind === 'Usuarios' ? 'users' : kind === 'Dependencias' ? 'dependencies' : kind === 'Categorías' ? 'categories' : 'suppliers'

  const saveEntity = async (kind: EntityKind, form: Record<string, string>) => {
    const collection = collectionFor(kind)
    try {
      if (editingEntity && editingEntity.kind === kind) {
        const id = Number(editingEntity.record.id)
        const record = await api.updateEntity(collection, id, { ...form, status: form.status || String(editingEntity.record.status || 'Activo') })
        const apply = (list: any[]) => list.map((item) => (item.id === id ? record : item))
        if (kind === 'Usuarios') setUsers((c) => apply(c) as UserRecord[])
        if (kind === 'Dependencias') setDependencies((c) => apply(c) as DependencyRecord[])
        if (kind === 'Categorías') setCategories((c) => apply(c) as CategoryRecord[])
        if (kind === 'Proveedores') setSuppliers((c) => apply(c) as SupplierRecord[])
        setEntityModal(null); setEditingEntity(null); showNotice(`${kind.slice(0, -1)} actualizado correctamente`)
        return
      }
      const record = await api.createEntity(collection, { ...form, status: 'Activo' })
      if (kind === 'Usuarios') setUsers((current) => [record, ...current])
      if (kind === 'Dependencias') setDependencies((current) => [record, ...current])
      if (kind === 'Categorías') setCategories((current) => [record, ...current])
      if (kind === 'Proveedores') setSuppliers((current) => [record, ...current])
      setEntityModal(null); showNotice(`${kind.slice(0, -1)} creado correctamente`)
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo guardar la entidad') }
  }

  const openEditEntity = (kind: EntityKind, record: Record<string, unknown>) => { setEditingEntity({ kind, record }); setEntityModal(kind) }

  const deleteEntity = async (kind: EntityKind, record: Record<string, unknown>) => {
    const label = kind === 'Usuarios' ? `${record.firstName ?? ''} ${record.lastName ?? ''}`.trim() : String(record.name ?? record.company ?? 'este registro')
    if (!window.confirm(`¿Eliminar “${label}” de ${kind}?\n\nEsta acción no se puede deshacer.`)) return
    try {
      await api.deleteEntity(collectionFor(kind), Number(record.id))
      if (kind === 'Usuarios') setUsers((c) => c.filter((i) => i.id !== record.id))
      if (kind === 'Dependencias') setDependencies((c) => c.filter((i) => i.id !== record.id))
      if (kind === 'Categorías') setCategories((c) => c.filter((i) => i.id !== record.id))
      if (kind === 'Proveedores') setSuppliers((c) => c.filter((i) => i.id !== record.id))
      showNotice(`${kind.slice(0, -1)} eliminado correctamente`)
    } catch (error) { showNotice(error instanceof Error ? error.message : 'No se pudo eliminar el registro') }
  }

  const saveOrgName = (name: string) => { setOrgName(name); try { localStorage.setItem('nexo-org', name) } catch { /* sin almacenamiento */ } showNotice('Configuración guardada') }
  const saveDefaultMinimum = (value: number) => { setDefaultMinimum(value); try { localStorage.setItem('nexo-default-minimum', String(value)) } catch { /* sin almacenamiento */ } showNotice('Configuración guardada') }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
        <div className="brand"><div className="brand-mark"><Boxes size={20} /></div><span>NEXO</span><button className="mobile-close icon-button" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
        <button type="button" className="workspace-switcher" onClick={() => { setActive('Configuración'); setMobileNav(false) }} title="Ir a configuración"><div className="workspace-avatar">{orgName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'AC'}</div><div style={{ minWidth: 0 }}><strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{orgName}</strong><span>Workspace principal</span></div><ChevronDown size={16} /></button>
        <nav className="nav-list">
          {navGroups.map((group, groupIndex) => <div className="nav-group" key={group.title || groupIndex}>{group.title && <div className="nav-title">{group.title}</div>}{group.items.map(({ label, icon: Icon, count }) => <button key={label} className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => { setActive(label); setMobileNav(false) }}><Icon size={18} strokeWidth={active === label ? 2.3 : 1.8} /><span>{label}</span>{count && <small>{count}</small>}{active === label && <ChevronRight className="nav-arrow" size={15} />}</button>)}</div>)}
        </nav>
        <div className="sidebar-bottom"><a className="help-card" href="mailto:soporte@vendedores.site?subject=Nexo%20%E2%80%94%20Soporte"><div className="help-icon"><CircleHelp size={17} /></div><div><strong>¿Necesitas ayuda?</strong><span>soporte@vendedores.site</span></div><ChevronRight size={15} /></a><div className="user-mini"><div className="avatar">{initials}</div><div style={{ minWidth: 0 }}><strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{userName}</strong><span>{roleLabel || userEmail || 'Sesión iniciada'}</span></div>{onLogout ? <button className="icon-button" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={17} /></button> : <MoreHorizontal size={18} />}</div></div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Abrir menú"><Menu size={21} /></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{active}</strong></div>
          <div className="topbar-actions">
            <div className="global-search">
              <Search size={17} />
              <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en Nexo..." aria-label="Buscar en Nexo" />
              <kbd>⌘ K</kbd>
            </div>
            <ThemeToggle />
            <span className="notif-wrap">
              <button className="icon-button notification-button" onClick={() => setNotifOpen((v) => !v)} aria-label="Notificaciones de stock" aria-expanded={notifOpen} title="Alertas de stock">
                <Bell size={19} />{lowStockAlerts.length > 0 && <i />}
              </button>
              {notifOpen && (
                <div className="notif-pop" role="menu">
                  <h3>Alertas de stock ({lowStockAlerts.length})</h3>
                  {lowStockAlerts.length === 0 ? (
                    <div className="notif-empty">No hay alertas activas. Todo el stock está saludable.</div>
                  ) : lowStockAlerts.slice(0, 8).map((product) => (
                    <button key={product.id} type="button" className="notif-item" onClick={() => { setActive('Inventario'); setNotifOpen(false) }}>
                      <span className={`alert-product ${product.status === 'Agotado' ? 'red' : 'amber'}`}><AlertTriangle size={15} /></span>
                      <span><strong>{product.name}</strong><span>{product.quantity} unidades · mín. {product.minimum} · {product.status}</span></span>
                    </button>
                  ))}
                </div>
              )}
            </span>
            <button type="button" className="top-avatar" onClick={onLogout} title={onLogout ? 'Cerrar sesión' : (userEmail || userName)} aria-label={onLogout ? 'Cerrar sesión' : 'Tu cuenta'}>{initials}</button>
          </div>
        </header>
        <div className="content">
          {active === 'Dashboard' ? <Dashboard products={products} movements={movements} userFirstName={firstName} onNavigate={(module) => setActive(module)} onNew={() => openModuleAction('Dashboard')} onScan={() => openScanner('Salida')} onExport={() => downloadWorkbook(products, movements)} /> : active === 'Escáner de Inventario' ? <ScannerLanding onScan={openScanner} onExport={() => downloadWorkbook(products, movements)} /> : active === 'Reportes' ? <Reports products={products} movements={movements} onExport={() => downloadWorkbook(products, movements)} onNotice={showNotice} /> : active === 'Pagos' ? <PaymentsPage orgName={orgName} userEmail={userEmail} onNotice={showNotice} /> : active === 'Mejoras' ? <ImprovementsPage /> : <ModuleView active={active} products={pagedProducts} totalProducts={filteredProducts.length} page={currentPage} totalPages={totalPages} onPageChange={setPage} query={query} onQueryChange={setQuery} categoryFilter={category} onCategoryChange={setCategory} depFilter={depFilter} onDepFilterChange={setDepFilter} onResetFilters={resetFilters} movements={movements} users={users} dependencies={dependencies} categories={categories} suppliers={suppliers} allProducts={products} onNew={() => openModuleAction(active)} onNotice={showNotice} onScan={() => openModuleAction(active)} onEditProduct={openEditProduct} onDeleteProduct={deleteProduct} onShowQr={showProductQr} onEditEntity={openEditEntity} onDeleteEntity={deleteEntity} orgName={orgName} onSaveOrgName={saveOrgName} defaultMinimum={defaultMinimum} onSaveDefaultMinimum={saveDefaultMinimum} />}
        </div>
      </main>
      {modalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeProductModal() }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">Catálogo</span>
                <h2 id="product-modal-title">{editingProduct ? 'Editar producto' : 'Nuevo producto'}</h2>
                <p>{editingProduct ? 'Actualiza los datos del producto.' : 'Completa los datos para agregar un producto al inventario.'}</p>
              </div>
              <button className="icon-button" onClick={closeProductModal} aria-label="Cerrar"><X size={19} /></button>
            </div>
            <form onSubmit={submitProduct}>
              <div className="form-grid">
                <label>Nombre del producto
                  <input name="name" required defaultValue={editingProduct?.name || ''} placeholder="Ej. Laptop Lenovo ThinkPad" autoFocus />
                </label>
                <label>Categoría
                  <select name="category" defaultValue={editingProduct?.category || categories[0]?.name || 'General'}>
                    {categories.length === 0 && <option>General</option>}
                    {categories.map((item) => <option key={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Dependencia
                  <select name="dependency" defaultValue={editingProduct?.dependency || dependencies[0]?.name || 'Sin dependencia'}>
                    {dependencies.length === 0 && <option>Sin dependencia</option>}
                    {dependencies.map((item) => <option key={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Ubicación
                  <input name="location" list="locations-list" defaultValue={editingProduct?.location || 'Almacén central'} placeholder="Ej. Almacén central, Bodega norte" />
                  <datalist id="locations-list">{[...new Set(products.map((p) => p.location).filter(Boolean))].map((loc) => <option key={loc} value={loc} />)}</datalist>
                </label>
                <label>Marca
                  <input name="brand" defaultValue={editingProduct?.brand && editingProduct.brand !== 'Sin marca' ? editingProduct.brand : ''} placeholder="Ej. Logitech, Dell (opcional)" />
                </label>
                <label>Unidad
                  <select name="unit" defaultValue={editingProduct?.unit || 'Unidad'}>
                    {['Unidad', 'Kilogramo', 'Litro', 'Paquete', 'Caja', 'Kit', 'Metro'].map((u) => <option key={u}>{u}</option>)}
                  </select>
                </label>
                <label>Costo por unidad
                  <input name="cost" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={editingProduct?.cost || ''} placeholder="0.00" />
                </label>
                <label>Stock actual
                  <input name="quantity" required type="number" min="0" step="1" inputMode="numeric" defaultValue={editingProduct?.quantity ?? ''} placeholder="0" />
                </label>
                <label>Stock mínimo
                  <input name="minimum" required type="number" min="0" step="1" inputMode="numeric" defaultValue={editingProduct?.minimum ?? defaultMinimum} />
                  <span className="field-hint">Te avisamos cuando el stock baje de este nivel.</span>
                </label>
                <label>Código
                  <input name="code" defaultValue={editingProduct?.code || ''} placeholder="Vacío = se genera automáticamente" />
                </label>
                <label>Código de barras
                  <input name="barcode" defaultValue={editingProduct?.barcode || ''} placeholder="Vacío = igual al código" />
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="button secondary" onClick={closeProductModal}>Cancelar</button>
                <button type="submit" className="button primary"><Plus size={17} /> {editingProduct ? 'Guardar cambios' : 'Crear producto'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {entityModal && <EntityFormModal kind={entityModal} dependencies={dependencies} initialRecord={editingEntity && editingEntity.kind === entityModal ? editingEntity.record : null} onClose={() => { setEntityModal(null); setEditingEntity(null) }} onSave={saveEntity} />}
      {scannerOpen && <ScannerModal mode={scannerMode} products={products} suppliers={suppliers} dependencies={dependencies} continuous={continuousScan} onClose={() => setScannerOpen(false)} onConfirm={recordMovement} />}
      {qrPreview && <QrPreview product={qrPreview} onClose={() => setQrPreview(null)} />}
      {notice && <div className="toast"><div className="toast-check">✓</div><div><strong>{notice}</strong><span>{orgName} · Nexo</span></div><button onClick={() => setNotice('')}><X size={15} /></button></div>}
    </div>
  )
}

function Dashboard({ products, movements, userFirstName = 'Usuario', onNavigate, onNew, onScan, onExport }: { products: Product[]; movements: MovementRecord[]; userFirstName?: string; onNavigate?: (module: string) => void; onNew: () => void; onScan: () => void; onExport: () => void }) {
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches'
  const firstName = userFirstName.trim().split(/\s+/)[0] || 'Usuario'
  const dashboardStats = [products.length, products.filter((product) => product.status === 'En stock').length, products.filter((product) => product.status === 'Stock bajo').length, products.filter((product) => product.status === 'Agotado').length]
  return <>
    <section className="page-heading"><div><span className="eyebrow">Resumen general</span><h1>{greeting}, {firstName} <span className="wave">✦</span></h1><p>Aquí tienes lo que está pasando con tu inventario hoy.</p></div><div className="heading-actions"><button className="button secondary" onClick={onExport}><Download size={17} /> Exportar Excel</button><button className="button scan-button" onClick={onScan}><ScanLine size={17} /> Escanear producto</button><button className="button primary" onClick={onNew}><Plus size={18} /> Nuevo producto</button></div></section>
    <div className="stats-grid">{stats.map(({ label, change, note, icon: Icon, tone }, index) => <div className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={19} /></div><div className="stat-label">{label}<span className={`trend ${tone === 'red' ? 'negative' : ''}`}>{change}</span></div><strong className="stat-value">{dashboardStats[index]}</strong><span className="stat-note">{note}</span><div className={`sparkline ${tone}`}><span /><span /><span /><span /><span /><span /><span /></div></div>)}</div>
    <div className="dashboard-grid"><InventoryChart movements={movements} /><MovementChart products={products} movements={movements} onNavigate={onNavigate} /></div>
    <div className="dashboard-grid lower"><RecentMovements movements={movements} onNavigate={onNavigate} /><LowStock products={products} onNavigate={onNavigate} /></div>
  </>
}

function InventoryChart({ movements }: { movements: MovementRecord[] }) {
  const ranges = [
    { id: '12m', label: 'Últimos 12 meses', phrase: 'durante los últimos 12 meses', monthLabels: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] },
    { id: '30d', label: 'Últimos 30 días', phrase: 'durante los últimos 30 días', monthLabels: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Sem 6', 'Sem 7', 'Sem 8', 'Sem 9', 'Sem 10'] },
    { id: '7d', label: 'Última semana', phrase: 'durante la última semana', monthLabels: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] }
  ] as const
  const [rangeIdx, setRangeIdx] = useState(0)
  const range = ranges[rangeIdx]
  const labels = range.monthLabels
  const buckets = labels.map(() => ({ entries: 0, exits: 0 }))
  const now = new Date()
  for (const m of movements) {
    const d = new Date(m.date)
    if (Number.isNaN(d.getTime())) continue
    let idx = -1
    if (range.id === '12m') { if (d.getFullYear() === now.getFullYear()) idx = d.getMonth() }
    else {
      const totalDays = range.id === '30d' ? 30 : 7
      const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000)
      if (diffDays >= 0 && diffDays < totalDays) idx = Math.min(labels.length - 1, Math.floor(diffDays / (totalDays / labels.length)))
    }
    if (idx < 0) continue
    if (m.type === 'Entrada') buckets[idx].entries += m.quantity
    else if (m.type === 'Salida') buckets[idx].exits += m.quantity
  }
  const max = Math.max(1, ...buckets.flatMap((b) => [b.entries, b.exits]))
  return (
    <section className="panel chart-panel">
      <div className="panel-heading">
        <div><h2>Flujo de inventario</h2><p>Entradas vs. salidas {range.phrase}</p></div>
        <button type="button" className="select-button" onClick={() => setRangeIdx((v) => (v + 1) % ranges.length)} title="Cambiar rango">{range.label} <ChevronDown size={15} /></button>
      </div>
      <div className="legend"><span><i className="legend-dot green" /> Entradas</span><span><i className="legend-dot blue" /> Salidas</span></div>
      <div className="bar-chart">
        <div className="axis"><span>{max}</span><span>{Math.round(max * 0.66)}</span><span>{Math.round(max * 0.33)}</span><span>0</span></div>
        <div className="bars">{buckets.map((b, i) => (
          <div className="bar-group" key={`${range.id}-${i}`}>
            <div className="bar-pair"><i className="bar green" style={{ height: `${Math.max(3, (b.entries / max) * 100)}%` }} /><i className="bar blue" style={{ height: `${Math.max(3, (b.exits / max) * 100)}%` }} /></div>
            <span>{labels[i]}</span>
          </div>
        ))}</div>
      </div>
    </section>
  )
}

function MovementChart({ products, movements, onNavigate }: { products: Product[]; movements: MovementRecord[]; onNavigate?: (m: string) => void }) {
  const totals = new Map<string, number>()
  for (const m of movements) totals.set(m.product, (totals.get(m.product) || 0) + m.quantity)
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  const max = Math.max(1, ...top.map(([, q]) => q))
  const colors = ['blue', 'green', 'amber', 'orange']
  return (
    <section className="panel movement-chart">
      <div className="panel-heading">
        <div><h2>Productos con mayor movimiento</h2><p>Según el historial registrado</p></div>
        <button type="button" className="more-button" onClick={() => onNavigate?.('Movimientos')} aria-label="Ver movimientos" title="Ver movimientos"><MoreHorizontal size={19} /></button>
      </div>
      {top.length === 0 ? (
        <div className="report-empty">Aún no hay movimientos. Escanea un producto para comenzar.</div>
      ) : (
        <div className="movement-list">
          {top.map(([name, qty], index) => {
            const product = products.find((p) => p.name === name)
            const pct = Math.round((qty / max) * 100)
            return (
              <div className="movement-row" key={name}>
                <div className={`product-number ${colors[index]}`}>0{index + 1}</div>
                <div className="movement-name"><strong>{name}</strong><span>{product?.category || 'Sin categoría'}</span></div>
                <div className="progress"><div className={`progress-fill ${colors[index]}`} style={{ width: `${pct}%` }} /></div>
                <b>{pct}%</b>
              </div>
            )
          })}
        </div>
      )}
      <button type="button" className="text-button" onClick={() => onNavigate?.('Productos')}>Ver todos los productos <ChevronRight size={15} /></button>
    </section>
  )
}

function RecentMovements({ movements, onNavigate }: { movements: MovementRecord[]; onNavigate?: (m: string) => void }) { return <section className="panel table-panel"><div className="panel-heading"><div><h2>Movimientos recientes</h2><p>Últimas actividades registradas</p></div><button className="text-button" onClick={() => onNavigate?.('Movimientos')}>Ver todos <ChevronRight size={15} /></button></div><div className="movement-table">{movements.length === 0 ? <div className="report-empty">No hay movimientos registrados todavía.</div> : movements.slice(0, 4).map((movement) => <div className="movement-item" key={movement.id}><div className={`movement-type ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Entrada' ? <ArrowDownToLine size={16} /> : movement.type === 'Salida' ? <ArrowUpFromLine size={16} /> : <ArrowLeftRight size={16} />}</div><div className="movement-info"><strong>{movement.product}</strong><span>{movement.type} · {movement.user}</span></div><strong className={`quantity ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Salida' ? '-' : '+'}{movement.quantity}</strong><span className="movement-date">{movement.date}</span></div>)}</div></section> }
function LowStock({ products, onNavigate }: { products: Product[]; onNavigate?: (m: string) => void }) { const alerts = products.filter((product) => product.status !== 'En stock'); return <section className="panel low-stock-panel"><div className="panel-heading"><div><h2>Alertas de stock</h2><p>Productos que necesitan atención</p></div><span className="alert-count">{alerts.length} pendientes</span></div><div className="alert-list">{alerts.length === 0 ? <div className="report-empty">No hay alertas activas.</div> : alerts.slice(0, 3).map((product) => <div className="alert-row" key={product.id}><div className={`alert-product ${product.status === 'Agotado' ? 'red' : 'amber'}`}><AlertTriangle size={16} /></div><div><strong>{product.name}</strong><span>{product.quantity} unidades · mín. {product.minimum}</span></div><span className={`status-badge ${product.status === 'Agotado' ? 'red' : 'amber'}`}>{product.status}</span></div>)}</div><button className="text-button" onClick={() => onNavigate?.('Inventario')}>Revisar inventario <ChevronRight size={15} /></button></section> }

function MovementsView({ active, movements, onNew }: { active: string; movements: MovementRecord[]; onNew: () => void }) {
  const filterType = active === 'Entradas' ? 'Entrada' : active === 'Salidas' ? 'Salida' : active === 'Transferencias' ? 'Transferencia' : null
  const rows = filterType ? movements.filter((m) => m.type === filterType) : movements
  return <>
    <section className="page-heading">
      <div><span className="eyebrow">Operaciones</span><h1>{active}</h1><p>{filterType ? `Movimientos de tipo ${filterType.toLowerCase()} registrados en el sistema.` : 'Todo el historial de movimientos de inventario.'}</p></div>
      <div className="heading-actions"><button className="button primary" onClick={onNew}><Plus size={18} /> Registrar movimiento</button></div>
    </section>
    <section className="panel inventory-panel movements-table">
      {rows.length === 0 ? <div className="report-empty">Aún no hay {filterType ? `${filterType.toLowerCase()}s` : 'movimientos'} registrados. Usa el escáner para comenzar.</div> : (
        <div className="data-table">
          <div className="table-head movements-head"><span>Producto</span><span>Tipo</span><span>Cantidad</span><span>Origen → Destino</span><span>Usuario</span><span>Fecha</span></div>
          {rows.slice(0, 100).map((m) => (
            <div className="table-row movements-row" key={m.id}>
              <div className="product-cell"><div className="product-symbol"><Package size={16} /></div><div><strong>{m.product}</strong><span>{m.code}</span></div></div>
              <span>{m.type}</span>
              <span className={`quantity ${m.type === 'Entrada' ? 'green' : m.type === 'Salida' ? 'orange' : 'blue'}`}>{m.type === 'Salida' ? '-' : m.type === 'Entrada' ? '+' : ''}{m.quantity}</span>
              <span>{[m.origin, m.destination].filter(Boolean).join(' → ') || '—'}</span>
              <span>{m.user}</span>
              <span>{m.date}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  </>
}

function ConfigView({ orgName, onSaveOrgName, defaultMinimum, onSaveDefaultMinimum }: { orgName: string; onSaveOrgName: (name: string) => void; defaultMinimum: number; onSaveDefaultMinimum: (value: number) => void }) {
  const [org, setOrg] = useState(orgName)
  const [minimum, setMinimum] = useState(String(defaultMinimum))
  return <>
    <section className="page-heading">
      <div><span className="eyebrow">Administración</span><h1>Configuración</h1><p>Ajusta los datos de tu organización y las preferencias del panel.</p></div>
    </section>
    <section className="panel settings-panel">
      <div>
        <h2>Organización</h2>
        <p>Nombre visible en la barra lateral y en los avisos del sistema.</p>
        <div className="settings-row" style={{ marginTop: 12 }}>
          <div className="form-grid"><label>Nombre de la organización<input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Ej. Vendors, S.A." /></label></div>
          <button type="button" className="button primary" onClick={() => onSaveOrgName(org.trim() || 'Acme Corp.')}>Guardar</button>
        </div>
      </div>
      <div>
        <h2>Tema visual</h2>
        <p>Alterna entre modo claro y modo oscuro. Tu preferencia se guarda en este equipo.</p>
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}><ThemeToggle /><span style={{ fontSize: 13, color: 'var(--muted)' }}>Modo claro / oscuro</span></div>
      </div>
      <div>
        <h2>Stock mínimo predeterminado</h2>
        <p>Valor sugerido en el campo «Stock mínimo» al crear productos nuevos. Puedes cambiarlo en cada producto.</p>
        <div className="settings-row" style={{ marginTop: 12 }}>
          <div className="form-grid"><label>Stock mínimo<input type="number" min="0" step="1" inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value)} /></label></div>
          <button type="button" className="button primary" onClick={() => onSaveDefaultMinimum(Math.max(0, Number(minimum) || 0))}>Guardar</button>
        </div>
      </div>
      <div>
        <h2>Soporte</h2>
        <p>¿Necesitas ayuda con el sistema? Escríbenos a <a href="mailto:soporte@vendedores.site">soporte@vendedores.site</a>.</p>
      </div>
    </section>
  </>
}

function ModuleView({ active, products, totalProducts, page, totalPages, onPageChange, query, onQueryChange, categoryFilter, onCategoryChange, depFilter, onDepFilterChange, onResetFilters, movements, users, dependencies, categories, suppliers, allProducts, onNew, onNotice, onScan, onEditProduct, onDeleteProduct, onShowQr, onEditEntity, onDeleteEntity, orgName, onSaveOrgName, defaultMinimum, onSaveDefaultMinimum }: {
  active: string; products: Product[]; totalProducts: number; page: number; totalPages: number; onPageChange: (p: number) => void;
  query: string; onQueryChange: (v: string) => void; categoryFilter: string; onCategoryChange: (v: string) => void;
  depFilter: string; onDepFilterChange: (v: string) => void; onResetFilters: () => void;
  movements: MovementRecord[]; users: UserRecord[]; dependencies: DependencyRecord[]; categories: CategoryRecord[]; suppliers: SupplierRecord[]; allProducts: Product[];
  onNew: () => void; onNotice: (m: string) => void; onScan: () => void;
  onEditProduct: (p: Product) => void; onDeleteProduct: (p: Product) => void; onShowQr: (p: Product) => void;
  onEditEntity: (kind: EntityKind, record: Record<string, unknown>) => void; onDeleteEntity: (kind: EntityKind, record: Record<string, unknown>) => void;
  orgName: string; onSaveOrgName: (n: string) => void; defaultMinimum: number; onSaveDefaultMinimum: (v: number) => void
}) {
  if (active === 'Usuarios' || active === 'Dependencias' || active === 'Categorías' || active === 'Proveedores') return <EntityModule active={active} users={users} dependencies={dependencies} categories={categories} suppliers={suppliers} allProducts={allProducts} onNew={onNew} onEdit={onEditEntity} onDelete={onDeleteEntity} />
  if (active === 'Configuración') return <ConfigView orgName={orgName} onSaveOrgName={onSaveOrgName} defaultMinimum={defaultMinimum} onSaveDefaultMinimum={onSaveDefaultMinimum} />
  if (active === 'Entradas' || active === 'Salidas' || active === 'Transferencias' || active === 'Movimientos') return <MovementsView active={active} movements={movements} onNew={onNew} />
  const isInventory = active === 'Inventario' || active === 'Productos'
  const start = totalProducts === 0 ? 0 : (page - 1) * 10 + 1
  const end = start === 0 ? 0 : start + products.length - 1
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, totalPages].filter((n) => n >= 1 && n <= totalPages))].sort((a, b) => a - b)
  return <>
    <section className="page-heading">
      <div><span className="eyebrow">Gestión operativa</span><h1>{active}</h1><p>{isInventory ? 'Consulta y administra todos los artículos de tu organización.' : `Gestiona ${active.toLowerCase()} desde un solo lugar.`}</p></div>
      <div className="heading-actions">
        <button className="button scan-button" onClick={onScan}><ScanLine size={17} /> Escanear producto</button>
        <button className="button secondary" onClick={onResetFilters}><RotateCcw size={16} /> Limpiar filtros</button>
        <button className="button primary" onClick={onNew}><Plus size={18} /> {active === 'Inventario' ? 'Registrar movimiento' : 'Nuevo producto'}</button>
      </div>
    </section>
    {isInventory ? (
      <section className="panel inventory-panel">
        <div className="inventory-toolbar">
          <div className="table-search"><Search size={17} /><input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Buscar por nombre, código o dependencia..." aria-label="Buscar productos" /></div>
          <select value={categoryFilter} onChange={(e) => onCategoryChange(e.target.value)} aria-label="Filtrar por categoría">
            <option>Todas las categorías</option>
            {categories.map((c) => <option key={c.id}>{c.name}</option>)}
          </select>
          <select value={depFilter} onChange={(e) => onDepFilterChange(e.target.value)} aria-label="Filtrar por dependencia">
            <option>Todas las dependencias</option>
            {dependencies.map((d) => <option key={d.id}>{d.name}</option>)}
          </select>
          <button className="icon-button filter-button" onClick={onResetFilters} aria-label="Limpiar filtros" title="Limpiar filtros"><RotateCcw size={17} /></button>
        </div>
        <div className="data-table">
          <div className="table-head"><span>Producto</span><span>Categoría</span><span>Existencias</span><span>Ubicación</span><span>Dependencia</span><span>Estado</span><span>Acciones</span></div>
          {products.length === 0 && <div className="report-empty">Ningún producto coincide con la búsqueda o los filtros.</div>}
          {products.map((product) => (
            <div className="table-row" key={product.id}>
              <div className="product-cell"><div className="product-symbol"><Package size={16} /></div><div><strong>{product.name}</strong><span>{product.code}</span></div></div>
              <span>{product.category}</span>
              <div className="stock-cell"><strong>{product.quantity}</strong><span>mín. {product.minimum}</span></div>
              <span>{product.location}</span><span>{product.dependency}</span>
              <span className={`status-badge ${product.status === 'En stock' ? 'green' : product.status === 'Stock bajo' ? 'amber' : 'red'}`}>{product.status}</span>
              <span className="row-actions">
                <button className="icon-button" onClick={() => onShowQr(product)} aria-label={`Ver QR de ${product.name}`} title="Ver QR del producto"><QrCode size={16} /></button>
                <button className="icon-button" onClick={() => onEditProduct(product)} aria-label={`Editar ${product.name}`} title="Editar"><Pencil size={16} /></button>
                <button className="icon-button danger-icon" onClick={() => onDeleteProduct(product)} aria-label={`Eliminar ${product.name}`} title="Eliminar"><Trash2 size={16} /></button>
              </span>
            </div>
          ))}
        </div>
        <div className="pagination">
          <span>Mostrando <strong>{start}-{end}</strong> de <strong>{totalProducts}</strong> productos</span>
          <div>
            <button className={`page-button ${page <= 1 ? 'disabled' : ''}`} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Página anterior">‹</button>
            {pageNumbers.map((n, i) => (
              <span key={n} style={{ display: 'contents' }}>
                {i > 0 && pageNumbers[i - 1] < n - 1 && <span>...</span>}
                <button className={`page-button ${n === page ? 'active' : ''}`} onClick={() => onPageChange(n)}>{n}</button>
              </span>
            ))}
            <button className={`page-button ${page >= totalPages ? 'disabled' : ''}`} disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Página siguiente">›</button>
          </div>
        </div>
      </section>
    ) : (
      <section className="empty-module panel"><div className="empty-icon"><ContactRound size={28} /></div><h2>Vista de {active}</h2><p>Este módulo está listo para conectar con tus flujos de trabajo y datos.</p><button className="button primary" onClick={onNew}><Plus size={17} /> Crear registro</button></section>
    )}
  </>
}

function EntityModule({ active, users, dependencies, categories, suppliers, allProducts, onNew, onEdit, onDelete }: {
  active: EntityKind; users: UserRecord[]; dependencies: DependencyRecord[]; categories: CategoryRecord[]; suppliers: SupplierRecord[]; allProducts: Product[];
  onNew: () => void; onEdit: (kind: EntityKind, record: Record<string, unknown>) => void; onDelete: (kind: EntityKind, record: Record<string, unknown>) => void
}) {
  const [search, setSearch] = useState('')
  const config = { Usuarios: { title: 'Usuarios', subtitle: 'Administra accesos, roles y responsables del sistema.', action: 'Nuevo usuario' }, Dependencias: { title: 'Dependencias', subtitle: 'Gestiona departamentos, áreas y ubicaciones de inventario.', action: 'Nueva dependencia' }, Categorías: { title: 'Categorías', subtitle: 'Organiza los productos con categorías reutilizables.', action: 'Nueva categoría' }, Proveedores: { title: 'Proveedores', subtitle: 'Mantén actualizado el directorio de proveedores.', action: 'Nuevo proveedor' } }[active]
  const q = search.trim().toLowerCase()
  const filterBy = <T,>(rows: T[]) => (q ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : rows)
  const rowActions = (record: Record<string, unknown>, label: string) => (
    <span className="row-actions">
      <button className="icon-button" onClick={() => onEdit(active, record)} aria-label={`Editar ${label}`} title="Editar"><Pencil size={16} /></button>
      <button className="icon-button danger-icon" onClick={() => onDelete(active, record)} aria-label={`Eliminar ${label}`} title="Eliminar"><Trash2 size={16} /></button>
    </span>
  )
  return <>
    <section className="page-heading">
      <div><span className="eyebrow">Administración</span><h1>{config.title}</h1><p>{config.subtitle}</p></div>
      <button className="button primary" onClick={onNew}><Plus size={18} /> {config.action}</button>
    </section>
    <section className="panel inventory-panel entity-panel">
      <div className="inventory-toolbar">
        <div className="table-search"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Buscar ${active.toLowerCase()}...`} aria-label={`Buscar ${active.toLowerCase()}`} /></div>
        <button className="button secondary" onClick={() => setSearch('')}><RotateCcw size={16} /> Limpiar</button>
      </div>
      {active === 'Usuarios' && <div className="entity-table"><div className="table-head"><span>Usuario</span><span>Rol</span><span>Dependencia</span><span>Correo</span><span>Estado</span><span>Acciones</span></div>{filterBy(users).length === 0 && <div className="report-empty">Sin resultados para “{search}”.</div>}{filterBy(users).map((user) => <div className="table-row" key={user.id}><div className="product-cell"><div className="user-table-avatar">{user.firstName[0]}{user.lastName[0]}</div><div><strong>{user.firstName} {user.lastName}</strong><span>@{user.username}</span></div></div><span>{user.role}</span><span>{user.dependency}</span><span>{user.email}</span><span className="status-badge green">{user.status}</span>{rowActions(user, `${user.firstName} ${user.lastName}`)}</div>)}</div>}
      {active === 'Dependencias' && <div className="entity-table"><div className="table-head"><span>Dependencia</span><span>Código</span><span>Responsable</span><span>Ubicación</span><span>Estado</span><span>Acciones</span></div>{filterBy(dependencies).length === 0 && <div className="report-empty">Sin resultados para “{search}”.</div>}{filterBy(dependencies).map((dependency) => <div className="table-row" key={dependency.id}><div className="product-cell"><div className="product-symbol"><Building2 size={16} /></div><div><strong>{dependency.name}</strong><span>{dependency.description}</span></div></div><span>{dependency.code}</span><span>{dependency.responsible}</span><span>{dependency.location}</span><span className="status-badge green">{dependency.status}</span>{rowActions(dependency, dependency.name)}</div>)}</div>}
      {active === 'Categorías' && <div className="entity-table"><div className="table-head"><span>Categoría</span><span>Código</span><span>Descripción</span><span>Productos</span><span>Estado</span><span>Acciones</span></div>{filterBy(categories).length === 0 && <div className="report-empty">Sin resultados para “{search}”.</div>}{filterBy(categories).map((category) => <div className="table-row" key={category.id}><div className="product-cell"><div className="product-symbol"><ClipboardList size={16} /></div><div><strong>{category.name}</strong><span>Catálogo reutilizable</span></div></div><span>{category.code}</span><span>{category.description}</span><span>{allProducts.filter((p) => p.category === category.name).length}</span><span className="status-badge green">{category.status}</span>{rowActions(category, category.name)}</div>)}</div>}
      {active === 'Proveedores' && <div className="entity-table"><div className="table-head"><span>Proveedor</span><span>Empresa</span><span>Contacto</span><span>Correo</span><span>Estado</span><span>Acciones</span></div>{filterBy(suppliers).length === 0 && <div className="report-empty">Sin resultados para “{search}”.</div>}{filterBy(suppliers).map((supplier) => <div className="table-row" key={supplier.id}><div className="product-cell"><div className="product-symbol"><Truck size={16} /></div><div><strong>{supplier.name}</strong><span>{supplier.address}</span></div></div><span>{supplier.company}</span><span>{supplier.contact} · {supplier.phone}</span><span>{supplier.email}</span><span className="status-badge green">{supplier.status}</span>{rowActions(supplier, supplier.name)}</div>)}</div>}
    </section>
  </>
}

function EntityFormModal({ kind, dependencies, initialRecord, onClose, onSave }: { kind: EntityKind; dependencies: DependencyRecord[]; initialRecord?: Record<string, unknown> | null; onClose: () => void; onSave: (kind: EntityKind, form: Record<string, string>) => void }) {
  const initial = initialRecord || {}
  const isEditing = Boolean(initialRecord)
  const labels = { Usuarios: ['Nuevo usuario', 'Crea una cuenta con rol y dependencia asignada.'], Dependencias: ['Nueva dependencia', 'Registra una ubicación responsable del inventario.'], Categorías: ['Nueva categoría', 'Crea una categoría reutilizable para productos.'], Proveedores: ['Nuevo proveedor', 'Agrega un proveedor al catálogo de compras.'] }[kind]
  const val = (key: string) => (initial[key] === undefined || initial[key] === null ? '' : String(initial[key]))
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>; onSave(kind, values) }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div><span className="eyebrow">{kind}</span><h2>{isEditing ? `Editar ${kind.slice(0, -1).toLowerCase()}` : labels[0]}</h2><p>{labels[1]}</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-grid entity-form">
            {kind === 'Usuarios' && <>
              <label>Nombre<input name="firstName" required defaultValue={val('firstName')} placeholder="Ej. María" autoComplete="given-name" autoFocus /></label>
              <label>Apellido<input name="lastName" required defaultValue={val('lastName')} placeholder="Ej. González" autoComplete="family-name" /></label>
              <label>Usuario<input name="username" required defaultValue={val('username')} placeholder="Ej. mgonzalez" autoComplete="username" /><span className="field-hint">Sin espacios; se usará para identificar a la persona.</span></label>
              <label>Correo electrónico<input name="email" required type="email" defaultValue={val('email')} placeholder="nombre@vendedores.site" autoComplete="email" /></label>
              <label>Teléfono<input name="phone" type="tel" defaultValue={val('phone')} placeholder="Ej. +57 300 555 0101" autoComplete="tel" /></label>
              <label>Rol
                <select name="role" defaultValue={val('role') === 'Supervisora' ? 'Supervisor' : (val('role') || 'Operador')}>
                  <option>Administrador</option><option>Supervisor</option><option>Operador</option><option>Consulta</option>
                </select>
              </label>
              <label>Dependencia asignada
                <select name="dependency" defaultValue={val('dependency') || dependencies[0]?.name}>
                  {dependencies.length === 0 && <option>Sin dependencia</option>}
                  {dependencies.map((d) => <option key={d.id}>{d.name}</option>)}
                </select>
              </label>
              {isEditing && <label>Estado<select name="status" defaultValue={val('status') || 'Activo'}><option>Activo</option><option>Inactivo</option></select></label>}
            </>}
            {kind === 'Dependencias' && <>
              <label>Nombre<input name="name" required defaultValue={val('name')} placeholder="Ej. Recursos Humanos" autoFocus /></label>
              <label>Código<input name="code" defaultValue={val('code')} placeholder="DEP-004 (opcional)" /></label>
              <label>Descripción<input name="description" defaultValue={val('description')} placeholder="Ej. Oficina de gestión humana" /></label>
              <label>Responsable<input name="responsible" required defaultValue={val('responsible')} placeholder="Ej. Laura Méndez" /></label>
              <label>Ubicación<input name="location" required defaultValue={val('location')} placeholder="Ej. Piso 2, Ala norte" /></label>
              <label>Teléfono<input name="phone" type="tel" defaultValue={val('phone')} placeholder="Ej. +57 601 555 0101" autoComplete="tel" /></label>
              <label>Correo<input name="email" type="email" defaultValue={val('email')} placeholder="dependencia@vendedores.site" autoComplete="email" /></label>
              {isEditing && <label>Estado<select name="status" defaultValue={val('status') || 'Activo'}><option>Activo</option><option>Inactivo</option></select></label>}
            </>}
            {kind === 'Categorías' && <>
              <label>Nombre<input name="name" required defaultValue={val('name')} placeholder="Ej. Papelería" autoFocus /></label>
              <label>Código<input name="code" defaultValue={val('code')} placeholder="CAT-004 (opcional)" /></label>
              <label>Descripción<input name="description" defaultValue={val('description')} placeholder="Ej. Consumibles de oficina" /></label>
              <label>Estado<select name="status" defaultValue={val('status') || 'Activo'}><option>Activo</option><option>Inactivo</option></select></label>
            </>}
            {kind === 'Proveedores' && <>
              <label>Nombre<input name="name" required defaultValue={val('name')} placeholder="Ej. Tech Supply" autoComplete="organization" autoFocus /></label>
              <label>Empresa<input name="company" required defaultValue={val('company')} placeholder="Ej. Tech Supply S.A." autoComplete="organization" /></label>
              <label>Persona de contacto<input name="contact" required defaultValue={val('contact')} placeholder="Ej. Mariana Gil" /></label>
              <label>Teléfono<input name="phone" type="tel" defaultValue={val('phone')} placeholder="Ej. +57 601 555 0201" autoComplete="tel" /></label>
              <label>Correo<input name="email" type="email" defaultValue={val('email')} placeholder="ventas@proveedor.co" autoComplete="email" /></label>
              <label>Dirección<input name="address" defaultValue={val('address')} placeholder="Ej. Carrera 12 # 80-10" autoComplete="street-address" /></label>
              {isEditing && <label>Estado<select name="status" defaultValue={val('status') || 'Activo'}><option>Activo</option><option>Inactivo</option></select></label>}
            </>}
          </div>
          <div className="modal-footer">
            <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className="button primary"><Plus size={17} /> {isEditing ? 'Guardar cambios' : `Guardar ${kind.slice(0, -1).toLowerCase()}`}</button>
          </div>
        </form>
      </div>
    </div>
  )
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

function ScannerModal({ mode: initialMode, products, suppliers, dependencies, continuous, onClose, onConfirm }: { mode: MovementType; products: Product[]; suppliers: SupplierRecord[]; dependencies: DependencyRecord[]; continuous: boolean; onClose: () => void; onConfirm: (productId: number, type: MovementType, quantity: number, origin: string, destination: string, reason: string, supplier: string, notes: string) => Promise<boolean> }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [camera, setCamera] = useState(false)
  const [code, setCode] = useState('')
  const [selected, setSelected] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState('Consumo interno')
  const [supplier, setSupplier] = useState(() => suppliers[0]?.company || suppliers[0]?.name || 'Proveedor general')
  const [destination, setDestination] = useState(() => dependencies[0]?.name || 'Tecnología')
  const [mode, setMode] = useState<MovementType>(initialMode)
  const [queue, setQueue] = useState<{ product: Product; quantity: number }[]>([])
  const [error, setError] = useState('')
  const controlsRef = useRef<IScannerControls | null>(null)
  const findProduct = (value: string) => products.find((product) => product.code.toLowerCase() === value.trim().toLowerCase() || product.barcode.toLowerCase() === value.trim().toLowerCase()) || null
  const identify = (value: string) => { let lookup = value.trim(); try { const payload = JSON.parse(lookup) as { code?: string }; lookup = payload.code || lookup } catch { /* el lector manual puede enviar el código plano */ } const product = findProduct(lookup); if (product) { setSelected(product); setError('') } else setError('No encontramos un producto con ese código.') }
  const startCamera = async () => { if (!videoRef.current) return; setCamera(true); setError(''); try { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); if (!videoRef.current) throw new Error('video no montado'); const reader = new BrowserMultiFormatReader(); controlsRef.current = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => { if (result) { identify(result.getText()); controlsRef.current?.stop(); setCamera(false) } }) } catch { setCamera(false); setError('No se pudo acceder a la cámara. Revisa los permisos del navegador, usa una foto del código o escríbelo manualmente.') } }
  const identifyFromImage = async (file: File | undefined) => { if (!file) return; setError(''); const url = URL.createObjectURL(file); try { const reader = new BrowserMultiFormatReader(); const result = await reader.decodeFromImageUrl(url); if (result) identify(result.getText()) } catch { setError('No se pudo leer un código en esa imagen. Prueba con otra foto o escribe el código.') } finally { URL.revokeObjectURL(url) } }
  const closeScanner = () => { controlsRef.current?.stop(); setCamera(false); onClose() }
  const suggestions = !selected && code.trim().length > 1 ? products.filter((p) => `${p.name} ${p.code} ${p.barcode}`.toLowerCase().includes(code.trim().toLowerCase())).slice(0, 5) : []
  useEffect(() => () => { controlsRef.current?.stop() }, [])
  const confirm = async () => { if (!selected) return; if (mode === 'Salida' && quantity > selected.quantity) { setError(`Stock insuficiente. Disponible: ${selected.quantity}`); return } if (continuous) { setQueue((items) => [...items, { product: selected, quantity }]); setSelected(null); setCode(''); setQuantity(1); return } if (await onConfirm(selected.id, mode, quantity, selected.dependency, destination, reason, supplier, 'Registro realizado desde escáner')) onClose() }
  const confirmQueue = async () => { for (const item of queue) await onConfirm(item.product.id, mode, item.quantity, item.product.dependency, destination, reason, supplier, 'Movimiento continuo'); onClose() }
  return <div className="modal-backdrop"><div className="modal scanner-modal"><div className="modal-header"><div><span className="eyebrow">{continuous ? 'Modo continuo' : 'Movimiento rápido'}</span><h2>{mode} de inventario</h2><p>Escanea un producto o introduce su código.</p></div><button className="icon-button" onClick={closeScanner} aria-label="Cerrar escáner"><X size={19} /></button></div><div className="scanner-mode-tabs"><button type="button" className={mode === 'Entrada' ? 'active green' : ''} onClick={() => setMode('Entrada')}>Entrada</button><button type="button" className={mode === 'Salida' ? 'active red' : ''} onClick={() => setMode('Salida')}>Salida</button><button type="button" className={mode === 'Transferencia' ? 'active blue' : ''} onClick={() => setMode('Transferencia')}>Transferencia</button></div><div className="camera-box"><video ref={videoRef} autoPlay muted playsInline className="scanner-video" style={{ display: camera ? 'block' : 'none' }} />{!camera && <div className="camera-placeholder"><QrCode size={38} /><strong>Apunta al código del producto</strong><span>La cámara detectará QR y barras automáticamente</span><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 12 }}><button type="button" className="button primary camera-start" onClick={startCamera}><ScanLine size={17} /> Activar cámara</button><label className="button secondary" style={{ cursor: 'pointer' }}>Subir foto del código<input type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void identifyFromImage(event.target.files?.[0]); event.target.value = '' }} /></label></div></div>}</div><div className="manual-scan"><div className="table-search"><Search size={17} /><input value={code} onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && identify(code)} placeholder="Código manual o lector USB/Bluetooth..." /></div><button className="button secondary" onClick={() => identify(code)}>Identificar</button></div>{suggestions.length > 0 && <div className="scan-suggestions">{suggestions.map((p) => <button type="button" key={p.id} className="scan-suggestion" onClick={() => { setSelected(p); setError('') }}><span><strong>{p.name}</strong> · {p.code}</span><small>{p.quantity} disp.</small></button>)}</div>}{error && <div className="scan-error"><AlertTriangle size={15} /> {error}</div>}{selected && <div className="detected-product"><div className="product-symbol"><Package size={20} /></div><div className="detected-info"><span>Producto detectado · {selected.code}</span><strong>{selected.name}</strong><small>{selected.dependency} · {selected.location} · <b className={selected.status === 'En stock' ? 'green-text' : 'amber-text'}>{selected.quantity} disponibles</b></small></div><span className={`status-badge ${selected.status === 'En stock' ? 'green' : selected.status === 'Stock bajo' ? 'amber' : 'red'}`}>{selected.status}</span></div>} {selected && <div className="scan-fields"><label>Cantidad<input type="number" min="1" max={mode === 'Salida' ? selected.quantity : undefined} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>{mode === 'Salida' && <label>Motivo<select value={reason} onChange={(event) => setReason(event.target.value)}><option>Consumo interno</option><option>Entrega a colaborador</option><option>Daño o baja</option><option>Otro</option></select></label>}{mode === 'Entrada' && <label>Proveedor<select value={supplier} onChange={(event) => setSupplier(event.target.value)}>{suppliers.length === 0 && <option>Proveedor general</option>}{suppliers.map((sp) => <option key={sp.id}>{sp.company || sp.name}</option>)}</select></label>}{mode === 'Transferencia' && <label>Dependencia destino<select value={destination} onChange={(event) => setDestination(event.target.value)}>{dependencies.length === 0 && <option>Tecnología</option>}{dependencies.map((d) => <option key={d.id}>{d.name}</option>)}</select></label>}</div>}{queue.length > 0 && <div className="scan-queue"><div><strong>Productos escaneados</strong><span>{queue.length} pendientes de confirmar</span></div>{queue.map((item) => <div className="queue-row" key={item.product.id}><span>{item.product.name}</span><b>{item.quantity} ×</b></div>)}<button className="button primary" onClick={confirmQueue}>Confirmar todos los movimientos</button></div>}<div className="modal-footer"><button className="button secondary" onClick={closeScanner}>Cancelar</button>{selected && <button className="button primary" onClick={confirm}>{continuous ? 'Agregar a la lista' : `Confirmar ${mode.toLowerCase()}`}</button>}</div></div></div>
}

function Reports({ products, movements, onExport, onNotice }: { products: Product[]; movements: MovementRecord[]; onExport: () => void; onNotice?: (m: string) => void }) {
  const [type, setType] = useState('Todos los movimientos')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const filtered = movements.filter((movement) => {
    if (type !== 'Todos los movimientos' && movement.type !== type) return false
    if (!startDate && !endDate) return true
    const time = Date.parse(movement.date)
    if (Number.isNaN(time)) return false
    if (startDate && time < Date.parse(`${startDate}T00:00:00`)) return false
    if (endDate && time > Date.parse(`${endDate}T23:59:59`)) return false
    return true
  })
  const totalUnits = products.reduce((sum, product) => sum + product.quantity, 0)
  const inventoryValue = products.reduce((sum, product) => sum + product.quantity * product.cost, 0)
  const low = products.filter((product) => product.status === 'Stock bajo').length
  const dependencyNames = [...new Set(products.map((p) => p.dependency).filter(Boolean))]
  const applyFilters = () => onNotice?.(`Filtros aplicados: ${filtered.length} movimiento(s) en el rango seleccionado`)
  return <>
    <section className="page-heading">
      <div><span className="eyebrow">Inteligencia operativa</span><h1>Reportes automáticos</h1><p>Indicadores calculados a partir del inventario y movimientos reales.</p></div>
      <button className="button primary" onClick={onExport}><Download size={17} /> Exportar Excel</button>
    </section>
    <div className="report-filters panel">
      <div><span>Fecha inicial</span><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
      <div><span>Fecha final</span><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
      <div><span>Tipo de movimiento</span><select value={type} onChange={(event) => setType(event.target.value)}><option>Todos los movimientos</option><option>Entrada</option><option>Salida</option><option>Transferencia</option><option>Ajuste</option></select></div>
      <button className="button secondary" onClick={applyFilters}><Filter size={16} /> Aplicar filtros</button>
    </div>
    <div className="report-stats">
      <ReportStat label="Unidades en inventario" value={String(totalUnits)} tone="blue" />
      <ReportStat label="Valor del inventario" value={`$${inventoryValue.toLocaleString('es-ES')}`} tone="green" />
      <ReportStat label="Movimientos filtrados" value={String(filtered.length)} tone="amber" />
      <ReportStat label="Productos con stock bajo" value={String(low)} tone="red" />
    </div>
    <div className="report-grid">
      <section className="panel report-table">
        <div className="panel-heading"><div><h2>Actividad reciente</h2><p>Resultados actualizados en tiempo real</p></div><span className="live-badge"><i /> En vivo</span></div>
        {filtered.length === 0 ? <div className="report-empty">Sin movimientos para los filtros seleccionados. Ajusta las fechas o registra operaciones con el escáner.</div> : (
          <div className="report-movement-list">{filtered.slice(0, 12).map((movement) => (
            <div className="report-movement" key={movement.id}>
              <div className={`movement-type ${movement.type === 'Entrada' ? 'green' : movement.type === 'Salida' ? 'orange' : 'blue'}`}>{movement.type === 'Entrada' ? <ArrowDownToLine size={15} /> : movement.type === 'Salida' ? <ArrowUpFromLine size={15} /> : <ArrowLeftRight size={15} />}</div>
              <div><strong>{movement.product}</strong><span>{movement.type} · {movement.user} · {movement.date}</span></div>
              <b>{movement.type === 'Salida' ? '-' : '+'}{movement.quantity}</b>
            </div>
          ))}</div>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Inventario por dependencia</h2><p>Distribución actual de unidades</p></div></div>
        <div className="dependency-bars">
          {dependencyNames.length === 0 && <div className="report-empty">Sin dependencias con inventario.</div>}
          {dependencyNames.map((dependency) => {
            const amount = products.filter((product) => product.dependency === dependency).reduce((sum, product) => sum + product.quantity, 0)
            const width = Math.min(100, Math.max(8, (amount / Math.max(totalUnits, 1)) * 100))
            return <div className="dependency-row" key={dependency}><div><span>{dependency}</span><b>{amount}</b></div><div className="progress"><div className="progress-fill blue" style={{ width: `${width}%` }} /></div></div>
          })}
        </div>
      </section>
    </div>
  </>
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
