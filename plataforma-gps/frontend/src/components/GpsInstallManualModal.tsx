import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  MessageSquare,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { api } from '../api';
import { HealthInfo } from '../types';

type ManualTab = 'phone' | 'moto' | 'sms' | 'status';

type GpsModelKey = 'vl03' | 'wanway' | 'gl06' | 'sinotrack' | 'coban' | 'teltonika';
type ApnPresetKey = 'claro' | 'movistar' | 'tigo' | 'wom' | 'custom';

interface GpsModelSpec {
  key: GpsModelKey;
  label: string;
  protocol: string;
  defaultPort: string;
  relayNote: string;
  buildSms: (apn: string, host: string, port: string) => Array<{
    step: string;
    title: string;
    command: string;
    note: string;
  }>;
}

const APN_PRESETS: Record<ApnPresetKey, { label: string; apn: string }> = {
  claro: { label: 'Claro Colombia', apn: 'internet.comcel.com.co' },
  movistar: { label: 'Movistar Colombia', apn: 'internet.movistar.com.co' },
  tigo: { label: 'Tigo Colombia', apn: 'web.colombiamovil.com.co' },
  wom: { label: 'WOM Colombia', apn: 'internet.wom.co' },
  custom: { label: 'Otro / Personalizado', apn: '' },
};

const buildGt06Sms = (apn: string, host: string, port: string, relayExample: string) => [
  {
    step: '1',
    title: 'Configurar APN de la SIM',
    command: `APN,${apn || 'tu_apn'}#`,
    note: 'Le dice al GPS cómo salir a internet móvil con el operador de tu chip.',
  },
  {
    step: '2',
    title: 'Apuntar directo a trackergpsX (GT06)',
    command: `SERVER,0,${host},${port},0#`,
    note: 'El 0 inicial indica IP (usa 1 si ingresas un dominio). Puerto GT06 directo: 5023.',
  },
  {
    step: '3',
    title: 'Zona horaria UTC (0)',
    command: 'GMT,E,0,0#',
    note: 'Obligatorio en UTC+0 para que trackergpsX no muestre la hora desfasada 5 horas.',
  },
  {
    step: '4',
    title: 'Intervalo de reporte',
    command: 'TIMER,10,60#',
    note: 'Reporta cada 10s en movimiento (ACC ON) y cada 60s detenido.',
  },
  {
    step: '5',
    title: 'Verificar estado y señal',
    command: 'PARAM#',
    note: 'También puedes enviar STATUS# o GPRSSET# para confirmar IP, APN y GPS FIX.',
  },
  {
    step: '6',
    title: 'Referencia corte / reactivación de motor',
    command: relayExample,
    note: 'Solo para prueba manual con la moto detenida. trackergpsX envía Relay,1# / Relay,0# directo por TCP.',
  },
];

const GPS_MODELS: Record<GpsModelKey, GpsModelSpec> = {
  vl03: {
    key: 'vl03',
    label: 'Concox VL03 (JM-VL03)',
    protocol: 'gt06 (directo)',
    defaultPort: '5023',
    relayNote: 'Relay,1# (bloquear) / Relay,0# (desbloquear) directo desde trackergpsX.',
    buildSms: (apn, host, port) => buildGt06Sms(apn, host, port, 'RELAY,1#  |  RELAY,0#'),
  },
  wanway: {
    key: 'wanway',
    label: 'Waygo / WanWay (S20, EV02, GS10, GS900)',
    protocol: 'gt06 (directo)',
    defaultPort: '5023',
    relayNote: 'Si tu modelo usa DYD,123456# / HFYD,123456# puedes probarlo en "Enviar Comando".',
    buildSms: (apn, host, port) =>
      buildGt06Sms(apn, host, port, 'RELAY,1# (o DYD,123456#)  |  RELAY,0# (o HFYD,123456#)'),
  },
  gl06: {
    key: 'gl06',
    label: 'GPS GL06 / Gnxys',
    protocol: 'gt06 (directo)',
    defaultPort: '5023',
    relayNote: 'Soporte directo en el puerto 5023/TCP de trackergpsX.',
    buildSms: (apn, host, port) =>
      buildGt06Sms(apn, host, port, 'DYD,123456# (corte)  |  HFYD,123456# (restaurar)'),
  },
  sinotrack: {
    key: 'sinotrack',
    label: 'Sinotrack (ST-901 / ST-902)',
    protocol: 'h02',
    defaultPort: '5013',
    relayNote: 'Clave por defecto 0000.',
    buildSms: (apn, host, port) => [
      { step: '1', title: 'Configurar APN de la SIM', command: `8030000 ${apn || 'tu_apn'}`, note: 'Si requiere usuario/clave agrega espacio + usuario + clave.' },
      { step: '2', title: 'Apuntar al servidor', command: `8040000 ${host} ${port}`, note: 'Puerto H02: 5013/TCP.' },
      { step: '3', title: 'Intervalo de reporte', command: '8050000 10', note: 'Reporta cada 10s en movimiento.' },
      { step: '4', title: 'Zona horaria UTC (0)', command: '8960000 E00', note: 'Mantiene la hora exacta.' },
      { step: '5', title: 'Verificar configuración', command: 'RCONF', note: 'Responde por SMS con IP, puerto, APN e ID.' },
    ],
  },
  coban: {
    key: 'coban',
    label: 'Coban (TK303 / GPS303)',
    protocol: 'gps103',
    defaultPort: '5001',
    relayNote: 'Clave de fábrica 123456.',
    buildSms: (apn, host, port) => [
      { step: '1', title: 'Inicializar (solo si es nuevo)', command: 'begin123456', note: 'Responde "begin ok".' },
      { step: '2', title: 'Configurar APN', command: `apn123456 ${apn || 'tu_apn'}`, note: 'Define el punto de acceso de datos.' },
      { step: '3', title: 'Apuntar al servidor', command: `adminip123456 ${host} ${port}`, note: 'Puerto GPS103: 5001/TCP.' },
      { step: '4', title: 'Activar modo GPRS', command: 'gprs123456', note: 'Luego fix010s***n123456 para enviar cada 10s.' },
      { step: '5', title: 'Verificar estado', command: 'check123456', note: 'Confirma GSM, GPS y batería.' },
      { step: '6', title: 'Corte / reactivación', command: 'stop123456  |  resume123456', note: 'Prueba manual con la moto detenida.' },
    ],
  },
  teltonika: {
    key: 'teltonika',
    label: 'Teltonika (FMB920 / FMC920)',
    protocol: 'teltonika',
    defaultPort: '5027',
    relayNote: 'Ideal configurar también por USB con Teltonika Configurator.',
    buildSms: (apn, host, port) => [
      { step: '1', title: 'Configurar APN + servidor', command: `  setparam 2001:${apn || 'tu_apn'};2004:${host};2005:${port};2006:0`, note: 'Deja dos espacios al inicio si no tienes clave SMS.' },
      { step: '2', title: 'Consultar estado', command: '  getinfo', note: 'Confirma satélites GPS y enlace GPRS.' },
      { step: '3', title: 'Corte / restauración DOUT1', command: '  setdigout 1  |    setdigout 0', note: 'Activa o libera el relé conectado a DOUT1.' },
    ],
  },
};

function extractHost(url?: string): string {
  if (!url) return '161.97.138.93';
  try {
    return new URL(url).hostname || '161.97.138.93';
  } catch {
    return '161.97.138.93';
  }
}

interface Props {
  isAdmin: boolean;
  onOpenNewDevice: () => void;
  onSyncTraccar?: () => Promise<void> | void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const GpsInstallManualModal: React.FC<Props> = ({
  onOpenNewDevice,
  onFeedback,
}) => {
  const [tab, setTab] = useState<ManualTab>('phone');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const [modelKey, setModelKey] = useState<GpsModelKey>('vl03');
  const [apnPreset, setApnPreset] = useState<ApnPresetKey>('claro');
  const [customApn, setCustomApn] = useState('internet.comcel.com.co');
  const [serverHost, setServerHost] = useState('161.97.138.93');
  const [serverPort, setServerPort] = useState('5023');

  const osmandDirectUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://trackergpsx.gpssegurity.com';
    return `${origin}/osmand`;
  }, []);

  const fetchHealth = async () => {
    setLoadingHealth(true);
    try {
      const h = await api.health();
      setHealth(h);
      const host = extractHost(h.traccar?.url);
      if (host) setServerHost(host);
      if (h.directReceivers?.gt06Port) {
        setServerPort(String(h.directReceivers.gt06Port));
      }
    } catch {
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void fetchHealth();
  }, []);

  const selectedModel = GPS_MODELS[modelKey];
  const effectiveApn = apnPreset === 'custom' ? customApn.trim() : APN_PRESETS[apnPreset].apn;

  const smsCommands = useMemo(
    () =>
      selectedModel.buildSms(
        effectiveApn,
        serverHost.trim() || '161.97.138.93',
        serverPort.trim() || selectedModel.defaultPort
      ),
    [selectedModel, effectiveApn, serverHost, serverPort]
  );

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    onFeedback(`${label} copiado`, 'info');
  };

  const handleModelChange = (next: GpsModelKey) => {
    setModelKey(next);
    setServerPort(GPS_MODELS[next].defaultPort);
  };

  return (
    <div className="manual-root">
      {/* Banner principal: trackergpsX es el #1 y único panel */}
      <div className="manual-banner">
        <div className="manual-banner-icon">
          <Cpu size={20} />
        </div>
        <div>
          <strong>trackergpsX es tu plataforma #1 (Fuente de la Verdad)</strong>
          <p>
            <strong>Ya NO necesitas entrar al Traccar antiguo (<code>:8082</code>).</strong>{' '}
            Tu celular (<strong>Traccar Client</strong>) y tus GPS físicos (<strong>VL03, WanWay, GL06</strong>)
            se conectan <strong>directamente a trackergpsX</strong>. Solo registra el mismo{' '}
            <strong>Identificador / IMEI</strong> aquí y listo.
          </p>
        </div>
      </div>

      {/* Pestañas del manual */}
      <div className="manual-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'phone'}
          className={`manual-tab ${tab === 'phone' ? 'active' : ''}`}
          onClick={() => setTab('phone')}
        >
          <Smartphone size={14} /> 1. Celular (Traccar Client)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'moto'}
          className={`manual-tab ${tab === 'moto' ? 'active' : ''}`}
          onClick={() => setTab('moto')}
        >
          <Wrench size={14} /> 2. En la Moto (Físico y SIM)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sms'}
          className={`manual-tab ${tab === 'sms' ? 'active' : ''}`}
          onClick={() => setTab('sms')}
        >
          <MessageSquare size={14} /> 3. Comandos SMS (GPS Real)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'status'}
          className={`manual-tab ${tab === 'status' ? 'active' : ''}`}
          onClick={() => setTab('status')}
        >
          <Server size={14} /> 4. Estado y Fallas
        </button>
      </div>

      {/* TAB 1: CONECTAR CELULAR DIRECTO A trackergpsX */}
      {tab === 'phone' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card" style={{ borderColor: 'var(--primary)' }}>
            <h4>URL directa para pegar en Traccar Client (Android / iPhone)</h4>
            <p className="text-muted" style={{ fontSize: '0.82rem', marginBottom: 8 }}>
              Copia esta URL HTTPS y pégala en <strong>Traccar Client → Ajustes → URL del servidor</strong>.
              No uses puerto <code>5053</code> ni <code>5055</code>; entra directo por HTTPS a <strong>trackergpsX</strong>.
            </p>
            <div className="flex-row" style={{ gap: 8 }}>
              <pre className="sms-cmd-code" style={{ flex: 1, fontSize: '0.88rem' }}>
                {osmandDirectUrl}
              </pre>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => copyText(osmandDirectUrl, 'URL directa OsmAnd')}
              >
                <Copy size={14} /> Copiar URL
              </button>
            </div>
          </div>

          <div className="manual-step-card">
            <div className="flex-between">
              <h4>Conecta tu celular en 3 pasos (ejemplo ID: <code>35259557</code>)</h4>
              <button type="button" className="btn btn-primary btn-xs" onClick={onOpenNewDevice}>
                <Plus size={12} /> Abrir &ldquo;Registrar Nueva Moto&rdquo;
              </button>
            </div>
            <ol className="admin-guide-list mt-8">
              <li>
                En <strong>trackergpsX</strong>, pulsa <strong>+</strong> (<em>Registrar Nueva Moto</em>) y
                escribe en <strong>IMEI / ID único</strong> exactamente el número que aparece en tu celular
                en <em>Identificador del dispositivo</em> (sin espacios, ej. <code>35259557</code>).
              </li>
              <li>
                En la app <strong>Traccar Client → Ajustes</strong>, cambia <strong>URL del servidor</strong> a:{' '}
                <code>{osmandDirectUrl}</code>.
              </li>
              <li>
                Regresa a la pantalla principal de la app, apaga y vuelve a prender{' '}
                <strong>Seguimiento continuo</strong> y pulsa <strong>Enviar ubicación</strong> (o el botón rojo{' '}
                <strong>Enviar SOS</strong> para probar las alarmas en tiempo real).
              </li>
            </ol>
            <div className="alert-box alert-ok mt-8" style={{ marginBottom: 0 }}>
              <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              ¡Listo! Compatible tanto con <strong>Traccar Client nuevo (JSON)</strong> como clásico (<code>GET ?id=...</code>),
              con batería, velocidad, rumbo y botón <strong>SOS</strong> directo en tu mapa en vivo.
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INSTALACIÓN FÍSICA EN LA MOTO */}
      {tab === 'moto' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card">
            <h4>A. Preparar la tarjeta SIM antes de instalarla</h4>
            <ul className="manual-checklist">
              <li>Usa una SIM <strong>M2M o prepago/pospago con datos activos</strong> (50–100 MB/mes suele bastar) y saldo para SMS.</li>
              <li><strong>Quítale el PIN de bloqueo</strong> colocándola primero en un celular (Ajustes → Seguridad → Bloqueo SIM → Desactivar).</li>
              <li>Anota el <strong>número de línea de la SIM</strong> y los <strong>15 dígitos del IMEI</strong> impresos en la etiqueta del GPS antes de esconderlo.</li>
            </ul>
          </div>

          <div className="manual-step-card">
            <h4>B. Diagrama de cableado en la moto (12V)</h4>
            <div className="table-wrap">
              <table className="data-table wiring-table">
                <thead>
                  <tr>
                    <th>Cable</th>
                    <th>Conexión en la moto</th>
                    <th>Función / Recomendación</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><span className="wire-dot red" /> <strong>Rojo (+12V)</strong></td>
                    <td>Positivo directo de batería (constante)</td>
                    <td>Coloca siempre un <strong>fusible aéreo de 2–5A</strong> cerca de la batería.</td>
                  </tr>
                  <tr>
                    <td><span className="wire-dot black" /> <strong>Negro (GND)</strong></td>
                    <td>Negativo de batería o tornillo de chasis limpio</td>
                    <td>Buena masa sin pintura ni óxido para evitar reinicios.</td>
                  </tr>
                  <tr>
                    <td><span className="wire-dot orange" /> <strong>Naranja (ACC)</strong></td>
                    <td>Positivo después del switch de llave</td>
                    <td>Detecta encendido/apagado real (<strong>IGNICIÓN ON/OFF</strong>) y rutas.</td>
                  </tr>
                  <tr>
                    <td><span className="wire-dot yellow" /> <strong>Amarillo (Relay)</strong></td>
                    <td>Bobina de relé 12V (pin 85/86)</td>
                    <td>Corta bomba de gasolina o señal CDI usando pines <strong>30 y 87a (normalmente cerrado)</strong>.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="alert-box alert-warn mt-8" style={{ marginBottom: 0 }}>
              <strong>Seguridad:</strong> realiza la conexión del relé con un técnico electricista y prueba el corte
              únicamente con la moto completamente detenida.
            </div>
          </div>

          <div className="manual-two-col">
            <div className="manual-step-card">
              <h4>C. Ubicación oculta y montaje</h4>
              <ul className="manual-checklist">
                <li>Coloca el lado de la <strong>antena GPS mirando hacia el cielo</strong>.</li>
                <li>Evita cubrirlo con metal grueso, bobinas de alta o cerca del exosto.</li>
                <li>Fíjalo firme con amarras plásticas y protégelo de agua/lavados.</li>
              </ul>
            </div>

            <div className="manual-step-card">
              <h4>D. Significado rápido de los LEDs</h4>
              <ul className="manual-checklist">
                <li><strong>LED Azul (GPS):</strong> parpadea buscando · <em>fijo</em> = ubicación GPS lista.</li>
                <li><strong>LED Verde / Naranja (GSM):</strong> lento/fijo = conectado con datos GPRS.</li>
                <li><strong>LED Rojo (Energía):</strong> encendido = recibe 12V.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GENERADOR DE COMANDOS SMS */}
      {tab === 'sms' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card">
            <div className="form-grid">
              <div>
                <label className="field-label">Modelo de GPS</label>
                <select
                  value={modelKey}
                  onChange={(e) => handleModelChange(e.target.value as GpsModelKey)}
                >
                  {Object.values(GPS_MODELS).map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label} — {m.protocol} ({m.defaultPort})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Operador SIM (APN)</label>
                <select
                  value={apnPreset}
                  onChange={(e) => {
                    const next = e.target.value as ApnPresetKey;
                    setApnPreset(next);
                    if (next !== 'custom') setCustomApn(APN_PRESETS[next].apn);
                  }}
                >
                  {Object.entries(APN_PRESETS).map(([k, info]) => (
                    <option key={k} value={k}>
                      {info.label} {info.apn ? `(${info.apn})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {apnPreset === 'custom' && (
                <div>
                  <label className="field-label">APN personalizado</label>
                  <input
                    value={customApn}
                    onChange={(e) => setCustomApn(e.target.value)}
                    placeholder="ej: internet.mioperador.com"
                  />
                </div>
              )}
              <div>
                <label className="field-label">Servidor IP / Dominio trackergpsX</label>
                <input
                  value={serverHost}
                  onChange={(e) => setServerHost(e.target.value)}
                  placeholder="161.97.138.93"
                />
              </div>
              <div>
                <label className="field-label">Puerto TCP ({selectedModel.protocol})</label>
                <input
                  value={serverPort}
                  onChange={(e) => setServerPort(e.target.value)}
                  placeholder={selectedModel.defaultPort}
                />
              </div>
            </div>
            <p className="text-muted mt-8" style={{ fontSize: '0.78rem' }}>
              Envía cada mensaje por <strong>SMS normal</strong> al número de la SIM del GPS y espera la respuesta{' '}
              <code>OK</code> antes del siguiente. <strong>Relé:</strong> {selectedModel.relayNote}
            </p>
          </div>

          <div className="manual-sms-grid">
            {smsCommands.map((cmd) => (
              <div key={cmd.step} className="sms-cmd-card">
                <div className="flex-between">
                  <div className="flex-row" style={{ gap: 6 }}>
                    <span className="badge badge-blue badge-mini">Paso {cmd.step}</span>
                    <strong>{cmd.title}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => copyText(cmd.command, `SMS Paso ${cmd.step}`)}
                  >
                    <Copy size={11} /> Copiar
                  </button>
                </div>
                <pre className="sms-cmd-code">{cmd.command}</pre>
                <small className="text-muted">{cmd.note}</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ESTADO DIRECTO Y SOLUCIÓN DE FALLAS */}
      {tab === 'status' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card">
            <div className="flex-between mb-8">
              <h4>Receptores nativos directos de trackergpsX</h4>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                disabled={loadingHealth}
                onClick={() => void fetchHealth()}
              >
                <RefreshCw size={12} /> {loadingHealth ? 'Revisando...' : 'Reverificar'}
              </button>
            </div>
            <div className="manual-health-grid">
              <div className="manual-health-item">
                <small>OsmAnd HTTPS Directo</small>
                <span className={`badge ${health?.directReceivers ? 'badge-green' : 'badge-amber'}`}>
                  {health?.directReceivers ? 'ACTIVO' : 'CONSULTANDO'}
                </span>
                <small className="text-muted">{health?.directReceivers?.osmandPath || '/osmand'}</small>
              </div>
              <div className="manual-health-item">
                <small>Motor GT06 TCP Directo</small>
                <span
                  className={`badge ${
                    health?.directReceivers?.gt06Listening ? 'badge-green' : 'badge-amber'
                  }`}
                >
                  {health?.directReceivers?.gt06Listening ? 'ESCUCHANDO' : 'PUERTO NO PUBLICADO'}
                </span>
                <small className="text-muted">
                  Puerto {health?.directReceivers?.gt06Port ?? 5023}/TCP
                </small>
              </div>
              <div className="manual-health-item">
                <small>GPS GT06 conectados</small>
                <span className="badge badge-blue">
                  {health?.directReceivers?.gt06ConnectedDevices ?? 0} EN LÍNEA
                </span>
                <small className="text-muted">VL03 / WanWay / GL06</small>
              </div>
              <div className="manual-health-item">
                <small>Base de Datos</small>
                <span className="badge badge-green">
                  {(health?.databaseEngine || 'postgres').toUpperCase()}
                </span>
                <small className="text-muted">Fuente única de verdad</small>
              </div>
            </div>
          </div>

          <div className="manual-trouble-grid">
            <div className="manual-step-card">
              <h4><ShieldAlert size={14} style={{ verticalAlign: 'middle' }} /> Celular no envía en Traccar Client</h4>
              <p className="text-muted">
                Confirma que la URL sea exactamente <code>{osmandDirectUrl}</code> (HTTPS, sin puerto),
                que el <strong>Identificador</strong> esté registrado en <strong>trackergpsX</strong> y apaga/enciende
                <em> Seguimiento continuo</em>.
              </p>
            </div>
            <div className="manual-step-card">
              <h4>GPS físico (VL03 / WanWay / GL06) no conecta</h4>
              <p className="text-muted">
                Asegúrate de tener publicado el puerto <code>5023/TCP</code> hacia <code>mototrack-backend</code> en
                Dokploy (y abierto en UFW), quítale el PIN a la SIM y verifica con <code>PARAM#</code>.
              </p>
            </div>
            <div className="manual-step-card">
              <h4>La hora sale adelantada o atrasada 5 h</h4>
              <p className="text-muted">
                Envía <code>GMT,E,0,0#</code> (GT06) o <code>8960000 E00</code> (Sinotrack) para fijar UTC+0.
                trackergpsX convierte automáticamente a <code>America/Bogota</code>.
              </p>
            </div>
            <div className="manual-step-card">
              <h4>¿Por qué no pide IP ni puerto al crear la moto?</h4>
              <p className="text-muted">
                Porque todos los equipos apuntan a este único servidor. En la web solo registras el{' '}
                <strong>IMEI / Identificador</strong> y el equipo se enlaza solo al transmitir.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
