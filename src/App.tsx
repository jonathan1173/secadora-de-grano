import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import { ActivityIcon, BellIcon, ChartLineIcon, ChevronRightIcon, ClockIcon, FanIcon, LayoutGridIcon, RefreshCwIcon, SettingsIcon, SunIcon, ThermometerIcon, WifiIcon } from 'lucide-animated'
import { Line } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, Filler, LineElement, LinearScale, PointElement, Tooltip, type ChartOptions } from 'chart.js'
import './App.css'
import './agriculture.css'

type DryingRow = {
  id: number; temperature_tray_1: number | null; humidity_tray_1: number | null
  temperature_tray_2: number | null; humidity_tray_2: number | null
  temperature_tray_3: number | null; humidity_tray_3: number | null
  average_temperature: number | null; average_humidity: number | null; recorded_at: string
}
type DeviceStatus = {
  id: number; esp32_online: boolean | null; server_connected: boolean | null; wifi_connected: boolean | null
  fan_1_state: boolean | null; fan_2_state: boolean | null; drying_active: boolean | null; drying_paused: boolean | null
  current_product: string | null; elapsed_time: number | null; remaining_time: number | null
  started_at: string | null; last_heartbeat: string | null; updated_at: string | null
}
const apiUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
const apiKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const hasConfig = Boolean(apiUrl && apiKey)
const number = (value: number | null | undefined, digits = 1) => value == null ? '—' : value.toFixed(digits)
const stamp = (value?: string | null, options?: Intl.DateTimeFormatOptions) => value ? new Date(value).toLocaleString('es-NI', options ?? { hour: '2-digit', minute: '2-digit' }) : 'Sin registro'
const duration = (value?: number | null) => {
  const seconds = Math.max(0, value ?? 0)
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}`
}
type IconName = 'grid' | 'pulse' | 'grain' | 'chart' | 'clock' | 'settings' | 'bell' | 'chevron' | 'refresh' | 'wifi' | 'fan' | 'temp'
const iconMap: Record<IconName, ComponentType<{ size?: number; className?: string; animateOnHover?: boolean; 'aria-hidden'?: boolean }>> = {
  grid: LayoutGridIcon, pulse: ActivityIcon, grain: SunIcon, chart: ChartLineIcon, clock: ClockIcon,
  settings: SettingsIcon, bell: BellIcon, chevron: ChevronRightIcon, refresh: RefreshCwIcon,
  wifi: WifiIcon, fan: FanIcon, temp: ThermometerIcon,
}
function Icon({ name, size = 19, className = '' }: { name: IconName; size?: number; className?: string }) {
  const AnimatedIcon = iconMap[name]
  return <AnimatedIcon size={size} className={`animated-icon ${className}`} animateOnHover aria-hidden={true} />
}
ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)
ChartJS.defaults.font.family = "'DM Sans', sans-serif"
function TrendChart({ rows, field, color, suffix, title }: { rows: DryingRow[]; field: keyof DryingRow; color: string; suffix: string; title: string }) {
  const ordered = [...rows].reverse()
  const dataset = {
    labels: ordered.map(row => stamp(row.recorded_at)),
    datasets: [{
      label: title,
      data: ordered.map(row => row[field] == null ? null : Number(row[field])),
      borderColor: color, backgroundColor: `${color}24`, fill: true, tension: 0.36,
      borderWidth: 2, pointRadius: ordered.length > 36 ? 0 : 2,
      pointHoverRadius: 4, pointBackgroundColor: color, spanGaps: true,
    }],
  }
  const options: ChartOptions<'line'> = {
    responsive: true, maintainAspectRatio: false, animation: { duration: 450 },
    plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: context => `${context.parsed.y ?? '—'} ${suffix}` } } },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 6, color: '#889184', font: { size: 9 } } },
      y: { border: { display: false, dash: [4, 4] }, grid: { color: '#e7e8de' }, ticks: { color: '#889184', font: { size: 9 }, callback: value => `${value}${suffix}` } },
    },
  }
  return <div className="chart-wrap"><Line data={dataset} options={options} aria-label={`Tendencia ${title}`} role="img" /></div>
}
function App() {
  const [page, setPage] = useState<'overview' | 'sensors' | 'trends' | 'history' | 'device'>('overview')
  const [status, setStatus] = useState<DeviceStatus | null>(null)
  const [history, setHistory] = useState<DryingRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [range, setRange] = useState('24 h')
  const refresh = useCallback(async () => {
    if (!hasConfig) { setLoading(false); return }
    try {
      const headers = { apikey: apiKey!, Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
      const windowMs = range === '7 días' ? 7 * 86400000 : range === '30 días' ? 30 * 86400000 : 86400000
      const historyQuery = new URLSearchParams({ select: '*', order: 'recorded_at.desc', limit: '1000', recorded_at: `gte.${new Date(Date.now() - windowMs).toISOString()}` })
      const [statusResponse, historyResponse] = await Promise.all([
        fetch(`${apiUrl}/rest/v1/device_status?select=*&order=updated_at.desc&limit=1`, { headers }),
        fetch(`${apiUrl}/rest/v1/drying_data?${historyQuery}`, { headers }),
      ])
      if (!statusResponse.ok || !historyResponse.ok) throw new Error(`Supabase respondió ${!statusResponse.ok ? statusResponse.status : historyResponse.status}. Revisa las políticas RLS y permisos SELECT.`)
      const [statuses, rows] = await Promise.all([statusResponse.json(), historyResponse.json()]) as [DeviceStatus[], DryingRow[]]
      setStatus(statuses[0] ?? null); setHistory(rows); setLastSync(new Date().toISOString()); setError('')
    } catch (err) { setError(err instanceof Error ? err.message : 'No fue posible conectar con Supabase.') }
    finally { setLoading(false) }
  }, [range])
  useEffect(() => { void refresh(); const id = window.setInterval(() => void refresh(), 15000); return () => window.clearInterval(id) }, [refresh])
  const latest = history[0]
  const mean = (values: Array<number | null | undefined>) => { const available = values.filter((n): n is number => n != null); return available.length ? available.reduce((a, b) => a + b, 0) / available.length : null }
  const avgTemp = latest?.average_temperature ?? (latest ? mean([latest.temperature_tray_1, latest.temperature_tray_2, latest.temperature_tray_3]) : null)
  const avgHumidity = latest?.average_humidity ?? (latest ? mean([latest.humidity_tray_1, latest.humidity_tray_2, latest.humidity_tray_3]) : null)
  const processState = status?.drying_active ? (status.drying_paused ? 'Pausado' : 'En curso') : 'En espera'
  const progress = useMemo(() => { const total = (status?.elapsed_time ?? 0) + (status?.remaining_time ?? 0); return total > 0 ? Math.min(100, Math.round((status?.elapsed_time ?? 0) / total * 100)) : 0 }, [status])
  const connected = Boolean(status?.esp32_online && status?.wifi_connected && status?.server_connected)
  const trays = [1, 2, 3].map(n => ({ n, temp: latest?.[`temperature_tray_${n}` as keyof DryingRow] as number | null, hum: latest?.[`humidity_tray_${n}` as keyof DryingRow] as number | null }))

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#inicio"><span className="brand-mark"><Icon name="grain" size={23}/></span><span><b>Grano<span>Control</span></b><small>INDUSTRIAL MONITORING</small></span></a>
      <div className="workspace-label">ESPACIO DE TRABAJO</div>
      <div className="unit-card"><span className="unit-icon"><Icon name="grid" size={18}/></span><span><b>Planta de secado</b><small>Unidad SECADOR_001</small></span><Icon name="chevron" size={15}/></div>
      <nav className="navigation" aria-label="Navegación principal">
        <div className="nav-caption">MONITOREO</div>
        <button type="button" className={`nav-link ${page === 'overview' ? 'selected' : ''}`} onClick={() => setPage('overview')}><Icon name="grid"/>Resumen general</button>
        <button type="button" className={`nav-link ${page === 'sensors' ? 'selected' : ''}`} onClick={() => setPage('sensors')}><Icon name="pulse"/>Sensores y bandejas</button>
        <button type="button" className={`nav-link ${page === 'trends' ? 'selected' : ''}`} onClick={() => setPage('trends')}><Icon name="chart"/>Tendencias</button>
        <button type="button" className={`nav-link ${page === 'history' ? 'selected' : ''}`} onClick={() => setPage('history')}><Icon name="clock"/>Historial de lecturas</button>
        <div className="nav-caption systems-caption">SISTEMA</div>
        <button type="button" className={`nav-link ${page === 'device' ? 'selected' : ''}`} onClick={() => setPage('device')}><Icon name="settings"/>Estado del dispositivo</button>
      </nav>
      <div className="sidebar-footer"><span className={`live-dot ${connected ? '' : 'offline'}`}/><div><b>{connected ? 'Sistema conectado' : 'Sin conexión'}</b><small>{lastSync ? `Sincronizado ${stamp(lastSync)}` : 'Esperando telemetría'}</small></div><button className="icon-button sidebar-refresh" title="Actualizar datos" onClick={() => void refresh()}><Icon name="refresh" size={16}/></button></div>
      <div className="profile"><div className="avatar">OP</div><span><b>Operador</b><small>Panel de supervisión</small></span><span className="profile-dots">···</span></div>
    </aside>

    <main className="main-content" id="inicio">
      <header className="topbar"><div className="breadcrumbs">Operaciones <Icon name="chevron" size={14}/><b>{({ overview: 'Resumen general', sensors: 'Sensores y bandejas', trends: 'Tendencias', history: 'Historial de lecturas', device: 'Estado del dispositivo' })[page]}</b></div><div className="top-actions"><span className="top-live"><i className={connected ? '' : 'offline'}/>{connected ? 'En línea' : 'Desconectado'}</span><button className="icon-button notification" aria-label="Notificaciones"><Icon name="bell"/><i/></button><div className="top-avatar">OP</div></div></header>
      <div className="page-wrap">
        <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/>CENTRO DE OPERACIONES <span className="eyebrow-separator">/</span> SECADOR_001</div><h1>{({ overview: 'Resumen general', sensors: 'Sensores y bandejas', trends: 'Tendencias del proceso', history: 'Historial de lecturas', device: 'Estado del dispositivo' })[page]}</h1><p>{{ overview: 'Supervisa las condiciones y el avance del proceso de secado en tiempo real.', sensors: 'Consulta las mediciones actuales de cada bandeja.', trends: 'Analiza cómo cambian la temperatura y la humedad con el tiempo.', history: 'Revisa las lecturas registradas durante el proceso.', device: 'Consulta la conectividad y el estado de los equipos.' }[page]}</p></div><div className="heading-actions"><span className="last-updated">Última actualización <b>{lastSync ? stamp(lastSync) : '—'}</b></span><button className="button-secondary" onClick={() => void refresh()}><Icon name="refresh" size={16}/>Actualizar</button></div></section>
        {!hasConfig && <div className="notice config-notice"><span>i</span><div><b>Conecta tu proyecto de Supabase</b><p>Configura <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>.env.local</code> para cargar telemetría real.</p></div></div>}
        {error && <div className="notice error-notice"><span>!</span><div><b>No se pudo actualizar la telemetría</b><p>{error}</p></div><button className="button-secondary" onClick={() => void refresh()}>Reintentar</button></div>}
        {page === 'overview' && <>
        <section className={`process-card ${status?.drying_active ? 'process-active' : ''}`}>
          <div className="process-main"><div className="process-icon"><Icon name="grain" size={22}/></div><div className="process-copy"><div className="process-kicker">PROCESO ACTUAL <span className={`state-chip ${status?.drying_active ? status.drying_paused ? 'paused' : 'active' : ''}`}><i/>{processState}</span></div><h2>{status?.current_product || 'Ningún lote en proceso'}</h2><p>{status?.started_at ? `Inicio ${stamp(status.started_at, { dateStyle: 'medium', timeStyle: 'short' })}` : 'Los datos del proceso aparecerán cuando inicie un lote.'}</p></div></div>
          <div className="process-metrics"><div><small>TIEMPO TRANSCURRIDO</small><b>{duration(status?.elapsed_time)}<span> h</span></b></div><div><small>TIEMPO RESTANTE</small><b>{duration(status?.remaining_time)}<span> h</span></b></div><div className="progress-metric"><small>AVANCE DEL CICLO <b>{progress}%</b></small><div className="progress-track"><span style={{ width: `${progress}%` }}/></div><small className="progress-caption">{status?.drying_active ? 'Proceso en ejecución' : 'Esperando inicio del proceso'}</small></div></div>
        </section>
        <section className="kpi-grid" aria-label="Indicadores principales">
          <article className="kpi-card"><div className="kpi-top"><span>Temperatura promedio</span><span className="kpi-icon temp"><Icon name="temp" size={17}/></span></div><div className="kpi-value">{number(avgTemp)}<small>°C</small></div><div className="kpi-foot"><span className="kpi-dot orange"/>Lectura más reciente</div></article>
          <article className="kpi-card"><div className="kpi-top"><span>Humedad promedio</span><span className="kpi-icon humidity"><Icon name="pulse" size={17}/></span></div><div className="kpi-value">{number(avgHumidity)}<small>%</small></div><div className="kpi-foot"><span className="kpi-dot blue"/>Lectura más reciente</div></article>
          <article className="kpi-card"><div className="kpi-top"><span>Ventiladores activos</span><span className="kpi-icon fan"><Icon name="fan" size={17} className={status?.fan_1_state || status?.fan_2_state ? 'fan-animated' : ''}/></span></div><div className="kpi-value">{status ? `${Number(Boolean(status.fan_1_state)) + Number(Boolean(status.fan_2_state))}` : '—'}<small> / 2</small></div><div className="kpi-foot"><span className="kpi-dot green"/>{status ? 'Equipos en operación' : 'Sin telemetría disponible'}</div></article>
          <article className="kpi-card"><div className="kpi-top"><span>Conectividad del sistema</span><span className="kpi-icon connection"><Icon name="wifi" size={18}/></span></div><div className="kpi-value connection-value"><i className={connected ? '' : 'offline'}/>{connected ? 'Operativo' : 'Sin conexión'}</div><div className="kpi-foot"><span className={`kpi-dot ${connected ? 'green' : 'muted'}`}/>{status?.last_heartbeat ? `Señal ${stamp(status.last_heartbeat)}` : 'Sin señal del dispositivo'}</div></article>
        </section>
        </>}

        {page === 'sensors' &&
        <section className="section-block" id="sensores"><div className="section-heading"><div><div className="section-label">INSTRUMENTACIÓN</div><h2>Condiciones por bandeja</h2><p>Lecturas individuales de temperatura y humedad.</p></div><span className="section-meta"><i/> {latest ? `${history.length} lecturas en ${range}` : 'Esperando lecturas'}</span></div>
          <div className="tray-grid">{trays.map(({ n, temp, hum }) => <article className="tray-card" key={n}><div className="tray-head"><div className="tray-name"><span className={`tray-symbol tray-${n}`}>0{n}</span><div><b>Bandeja {n}</b><small>Sensor ambiental</small></div></div><span className={`sensor-ready ${latest ? '' : 'sensor-empty'}`}><i/> {latest ? 'Con datos' : 'Sin datos'}</span></div><div className="tray-values"><div><small>TEMPERATURA</small><b>{number(temp)}<span>°C</span></b></div><div><small>HUMEDAD</small><b>{number(hum)}<span>%</span></b></div></div><div className="tray-foot"><span>Actualizado</span><b>{latest ? stamp(latest.recorded_at) : '—'}</b></div></article>)}</div>
        </section>}

        {page === 'trends' &&
        <section className="section-block" id="tendencias"><div className="section-heading"><div><div className="section-label">ANÁLISIS DE DATOS</div><h2>Tendencias del proceso</h2><p>Comportamiento de las variables en las últimas lecturas.</p></div><select className="range-select" aria-label="Rango de tiempo" value={range} onChange={e => setRange(e.target.value)}><option>24 h</option><option>7 días</option><option>30 días</option></select></div>
          <div className="chart-grid"><article className="chart-card"><div className="chart-title"><div><b>Temperatura promedio</b><small>°C · Todas las bandejas</small></div><span className="chart-current orange-text">{number(avgTemp)} °C</span></div><TrendChart rows={history} field="average_temperature" color="#e28b38" suffix="°" title="temperatura"/></article><article className="chart-card"><div className="chart-title"><div><b>Humedad promedio</b><small>% · Todas las bandejas</small></div><span className="chart-current blue-text">{number(avgHumidity)} %</span></div><TrendChart rows={history} field="average_humidity" color="#4f91bf" suffix="%" title="humedad"/></article></div>
        </section>}

        {page === 'device' && <section className="section-block device-page"><div className="section-heading compact-heading"><div><div className="section-label">DISPOSITIVO</div><h2>Estado del sistema</h2><p>Conectividad reportada por la unidad.</p></div></div><article className="status-card">{[['ESP32', status?.esp32_online], ['Conexión Wi-Fi', status?.wifi_connected], ['Servidor Supabase', status?.server_connected], ['Ventilador 1', status?.fan_1_state], ['Ventilador 2', status?.fan_2_state]].map(([label, val]) => <div className="status-row" key={String(label)}><span><i className={`status-led ${val === true ? 'on' : val === false ? 'off' : ''}`}/>{label}</span><b className={val === true ? 'value-on' : val === false ? 'value-off' : ''}>{val === true ? 'Conectado' : val === false ? 'Desconectado' : 'Sin datos'}</b></div>)}<div className="status-foot">Último heartbeat <b>{stamp(status?.last_heartbeat, { dateStyle: 'medium', timeStyle: 'short' })}</b></div></article></section>}
        {page === 'history' && <section className="section-block history-page"><div className="section-heading compact-heading"><div><div className="section-label">REGISTRO</div><h2>Lecturas recientes</h2><p>Lecturas del rango seleccionado ({range}).</p></div><select className="range-select" aria-label="Rango de tiempo" value={range} onChange={e => setRange(e.target.value)}><option>24 h</option><option>7 días</option><option>30 días</option></select></div><article className="table-card"><div className="table-scroll"><table><thead><tr><th>HORA</th><th>TEMP.</th><th>HUMEDAD</th><th>LECTURA</th></tr></thead><tbody>{history.map(row => <tr key={row.id}><td>{stamp(row.recorded_at, { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{number(row.average_temperature)} °C</td><td>{number(row.average_humidity)} %</td><td><span className="table-tag">Registrada</span></td></tr>)}</tbody></table>{!history.length && <div className="empty-table">{loading ? 'Cargando lecturas…' : 'No hay lecturas disponibles.'}</div>}</div><div className="table-footer">Mostrando {history.length} lecturas <span>Actualización automática cada 15 s</span></div></article></section>}
        <footer className="page-footer"><span>GranoControl <span>·</span> Plataforma de monitoreo industrial</span><span>Zona horaria · America/Managua</span></footer>
      </div>
    </main>
  </div>
}
export default App
