import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, Boxes, ChartNoAxesCombined,
  FileSpreadsheet, Package, ScanLine, ShieldCheck,
} from 'lucide-react'
import ThemeToggle from './ThemeToggle'

const features = [
  {
    icon: Package,
    title: 'Inventario organizado',
    description: 'Consulta productos, categorías, existencias y ubicaciones desde un catálogo central.',
    tone: 'blue',
  },
  {
    icon: ScanLine,
    title: 'Movimientos ágiles',
    description: 'Registra entradas, salidas y transferencias con lectura de códigos o captura manual.',
    tone: 'green',
  },
  {
    icon: ChartNoAxesCombined,
    title: 'Visibilidad para decidir',
    description: 'Revisa niveles de stock, alertas y actividad reciente en un panel de resumen.',
    tone: 'violet',
  },
  {
    icon: FileSpreadsheet,
    title: 'Reportes exportables',
    description: 'Consulta indicadores operativos y descarga la información en formato Excel.',
    tone: 'amber',
  },
]

const previewProducts = [
  { name: 'Monitor Dell 24”', category: 'Tecnología', quantity: '48', status: 'En stock', tone: 'green' },
  { name: 'Silla ergonómica Pro', category: 'Mobiliario', quantity: '12', status: 'Stock bajo', tone: 'amber' },
  { name: 'Resma papel carta', category: 'Papelería', quantity: '0', status: 'Agotado', tone: 'red' },
]

const plans = [
  {
    name: 'Básico',
    users: '1–3 usuarios',
    price: '$25',
    description: 'El orden esencial para comenzar a controlar tu inventario.',
    popular: false,
    features: [
      'Catálogo de productos y categorías',
      'Registro de entradas y salidas',
      'Consulta de existencias',
    ],
  },
  {
    name: 'Profesional',
    users: '5–10 usuarios',
    price: '$50',
    description: 'Coordinación clara para equipos de inventario en crecimiento.',
    popular: true,
    features: [
      'Todo lo incluido en Básico',
      'Transferencias y lectura de códigos',
      'Alertas de stock bajo y agotado',
    ],
  },
  {
    name: 'Empresarial',
    users: '20 usuarios o más',
    price: '$100',
    description: 'Control y visibilidad para operaciones de mayor volumen.',
    popular: false,
    features: [
      'Todo lo incluido en Profesional',
      'Roles y permisos por usuario',
      'Reportes exportables y actividad completa',
    ],
  },
]

function DashboardPreview() {
  return (
    <div className="landing-preview" aria-label="Vista previa del panel de inventario">
      <div className="preview-window-bar">
        <div className="preview-dots" aria-hidden="true"><i /><i /><i /></div>
        <span>nexo · panel de inventario</span>
        <span className="preview-live"><i /> Vista previa</span>
      </div>
      <div className="preview-workspace">
        <aside className="preview-sidebar" aria-hidden="true">
          <div className="preview-brand-mark"><Boxes size={16} /></div>
          <span className="preview-nav active"><ChartNoAxesCombined size={15} /></span>
          <span className="preview-nav"><Package size={15} /></span>
          <span className="preview-nav"><ScanLine size={15} /></span>
          <span className="preview-nav"><FileSpreadsheet size={15} /></span>
        </aside>
        <div className="preview-main">
          <div className="preview-heading">
            <div><span>RESUMEN GENERAL</span><strong>Tu inventario, de un vistazo</strong></div>
            <span className="preview-date">Este mes⌄</span>
          </div>
          <div className="preview-stats">
            <div><span><Package size={14} /> Productos</span><strong>248</strong><small>En el catálogo</small></div>
            <div><span><ShieldCheck size={14} /> Disponibles</span><strong>182</strong><small>Stock saludable</small></div>
            <div><span><ArrowUpRight size={14} /> Atención</span><strong>66</strong><small>Stock bajo o agotado</small></div>
          </div>
          <div className="preview-panels">
            <div className="preview-chart">
              <div className="preview-panel-heading"><strong>Actividad del inventario</strong><span>Últimos 7 días</span></div>
              <div className="preview-chart-area" aria-label="Gráfico ilustrativo de actividad semanal">
                <div className="preview-chart-grid" />
                <div className="preview-bars">
                  {[48, 65, 42, 78, 57, 91, 70].map((height, index) => (
                    <div className="preview-bar-pair" key={index}>
                      <i style={{ height: `${height}%` }} />
                      <i style={{ height: `${Math.max(20, height - 19)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="preview-days"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
              </div>
            </div>
            <div className="preview-movements">
              <div className="preview-panel-heading"><strong>Movimientos</strong><ArrowRight size={13} /></div>
              <div className="preview-movement"><span className="preview-movement-icon green"><ArrowDownToLine size={13} /></span><span><b>Entrada</b><small>Monitor Dell</small></span><strong>+24</strong></div>
              <div className="preview-movement"><span className="preview-movement-icon amber"><ScanLine size={13} /></span><span><b>Salida</b><small>Silla ergonómica</small></span><strong>-8</strong></div>
              <div className="preview-movement"><span className="preview-movement-icon blue"><Boxes size={13} /></span><span><b>Transferencia</b><small>Teclado inalámbrico</small></span><strong>16</strong></div>
            </div>
          </div>
          <div className="preview-table">
            <div className="preview-panel-heading"><strong>Productos que requieren atención</strong><span>Ver inventario →</span></div>
            {previewProducts.map((product) => (
              <div className="preview-product" key={product.name}>
                <span className="preview-product-icon"><Package size={13} /></span>
                <span className="preview-product-name"><b>{product.name}</b><small>{product.category}</small></span>
                <strong>{product.quantity}</strong>
                <span className={`preview-status ${product.tone}`}>{product.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LandingPage() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <a className="landing-brand" href="/" aria-label="Nexo, inicio">
          <span className="landing-brand-mark"><Boxes size={19} /></span>
          <span>NEXO</span>
        </a>
        <nav className="landing-nav" aria-label="Navegación principal">
          <a href="#funcionalidades">Funcionalidades</a>
          <a href="#planes">Planes</a>
          <a href="#sobre-nexo">Sobre el sistema</a>
        </nav>
        <div className="landing-header-actions"><ThemeToggle /><a className="landing-header-cta" href="/panel">Abrir el panel <ArrowRight size={15} /></a></div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <span className="landing-eyebrow"><i /> CONTROL DE INVENTARIO, MÁS CLARO</span>
          <h1>Todo tu inventario,<br /><span>en un solo lugar.</span></h1>
          <p>Organiza tus productos, registra cada movimiento y descubre qué necesita atención desde un panel sencillo y visual.</p>
          <div className="landing-company">
            <p>Esta es una app de Vendors, S.A. Visita nuestro sitio web:</p>
            <a className="landing-button outline" href="https://www.vendedores.site/" target="_blank" rel="noopener noreferrer">Vendedores.site <ArrowUpRight size={15} /></a>
          </div>
          <div className="landing-hero-actions">
            <a className="landing-button primary" href="/panel">Explorar el panel <ArrowRight size={17} /></a>
            <a className="landing-text-link" href="#funcionalidades">Conocer funcionalidades</a>
          </div>
          <div className="landing-proof"><span className="landing-proof-icon"><ShieldCheck size={16} /></span><span><b>Información más visible</b><small>Existencias y movimientos a la vista</small></span></div>
        </div>
        <div className="landing-hero-visual">
          <div className="landing-orb" aria-hidden="true" />
          <DashboardPreview />
          <div className="landing-float-note"><span className="landing-float-icon"><ScanLine size={17} /></span><span><b>Movimiento registrado</b><small>Entrada · Monitor Dell 24”</small></span><i>✓</i></div>
        </div>
      </section>

      <section className="landing-features" id="funcionalidades">
        <div className="landing-section-heading">
          <span className="landing-eyebrow">HERRAMIENTAS PARA EL DÍA A DÍA</span>
          <h2>Una operación más ordenada,<br />desde el primer registro.</h2>
          <p>Las tareas habituales del inventario reunidas en una sola herramienta.</p>
        </div>
        <div className="landing-feature-grid">
          {features.map(({ icon: Icon, title, description, tone }) => (
            <article className="landing-feature-card" key={title}>
              <span className={`landing-feature-icon ${tone}`}><Icon size={20} /></span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-about" id="sobre-nexo">
        <div className="landing-about-copy">
          <span className="landing-eyebrow">¿QUÉ ES NEXO?</span>
          <h2>Control de inventario pensado para equipos.</h2>
          <p>Nexo es un sistema web para llevar el registro de productos y existencias de una organización. Permite consultar el estado del inventario, administrar catálogos y documentar entradas, salidas y transferencias.</p>
          <a className="landing-about-link" href="/panel">Conocer el panel <ArrowRight size={16} /></a>
        </div>
        <div className="landing-about-points">
          <div><span><Package size={17} /></span><p><b>Catálogo centralizado</b><small>Productos, categorías, dependencias y proveedores.</small></p></div>
          <div><span><ScanLine size={17} /></span><p><b>Seguimiento de movimientos</b><small>Registro de operaciones y consulta de actividad.</small></p></div>
          <div><span><FileSpreadsheet size={17} /></span><p><b>Información exportable</b><small>Reportes para revisar y compartir en Excel.</small></p></div>
        </div>
      </section>

      <section className="landing-plans" id="planes">
        <div className="landing-section-heading">
          <span className="landing-eyebrow">UNA OPCIÓN PARA CADA EQUIPO</span>
          <h2>Planes Nexo</h2>
          <p>Precios mensuales en USD. Elige el nivel que acompaña el tamaño de tu operación.</p>
        </div>
        <div className="landing-plan-grid">
          {plans.map((plan) => (
            <article className={`landing-plan-card${plan.popular ? ' popular' : ''}`} key={plan.name}>
              {plan.popular && <span className="landing-popular">MÁS POPULAR</span>}
              <p className="landing-plan-users">{plan.users}</p>
              <h3>{plan.name}</h3>
              <p className="landing-plan-description">{plan.description}</p>
              <div className="landing-plan-price"><strong>{plan.price}</strong><span>/ mes</span></div>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}><span>✓</span>{feature}</li>
                ))}
              </ul>
              <div className="landing-plan-actions">
                <a className="landing-plan-link" href="/panel">Acceso para clientes <span>→</span></a>
                <a className="landing-plan-button" href="https://www.vendedores.site/" target="_blank" rel="noopener noreferrer">Contactar con ventas</a>
              </div>
            </article>
          ))}
        </div>
        <p className="landing-plans-note">Los planes se presentan con fines informativos. La contratación y la puesta en marcha se coordinan con Vendors, S.A.</p>
      </section>

      <footer className="landing-footer">
        <a className="landing-brand" href="/" aria-label="Nexo, inicio"><span className="landing-brand-mark"><Boxes size={17} /></span><span>NEXO</span></a>
        <span>Gestión de inventario más sencilla.</span>
        <span className="landing-signature">By Vendors, S.A.</span>
        <a href="/panel">Abrir el panel <ArrowRight size={14} /></a>
      </footer>
    </main>
  )
}
