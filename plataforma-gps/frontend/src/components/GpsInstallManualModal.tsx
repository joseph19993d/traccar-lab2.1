import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  MessageSquare,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { api } from '../api';
import { HealthInfo } from '../types';

type ManualTab = 'moto' | 'sms' | 'platform' | 'troubleshoot';

type GpsModelKey =
  | 'vl03'
  | 'wanway'
  | 'gl06'
  | 'sinotrack'
  | 'coban'
  | 'teltonika';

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
    title: 'Apuntar al servidor Traccar',
    command: `SERVER,0,${host},${port},0#`,
    note: 'El 0 inicial indica IP (usa 1 si ingresas un dominio). Puerto GT06 estándar: 5023.',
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
    note: 'Solo para prueba manual con la moto detenida. trackergpsX/Traccar lo envía automático.',
  },
];

const GPS_MODELS: Record<GpsModelKey, GpsModelSpec> = {
  vl03: {
    key: 'vl03',
    label: 'Concox VL03 (JM-VL03)',
    protocol: 'gt06',
    defaultPort: '5023',
    relayNote: 'Relay,1# (bloquear) / Relay,0# (desbloquear).',
    buildSms: (apn, host, port) =>
      buildGt06Sms(apn, host, port, 'RELAY,1#  |  RELAY,0#'),
  },
  wanway: {
    key: 'wanway',
    label: 'Waygo / WanWay (S20, EV02, GS10, GS900)',
    protocol: 'gt06',
    defaultPort: '5023',
    relayNote: 'Algunos modelos usan DYD,123456# / HFYD,123456# (activar gt06.alternative = true en Traccar).',
    buildSms: (apn, host, port) =>
      buildGt06Sms(apn, host, port, 'RELAY,1# (o DYD,123456#)  |  RELAY,0# (o HFYD,123456#)'),
  },
  gl06: {
    key: 'gl06',
    label: 'GPS GL06 / Gnxys',
    protocol: 'gt06 (alt: h02)',
    defaultPort: '5023',
    relayNote: 'Si tu variante reporta en protocolo H02 usa puerto 5013 en vez de 5023.',
    buildSms: (apn, host, port) =>
      buildGt06Sms(apn, host, port, 'DYD,123456# (corte)  |  HFYD,123456# (restaurar)'),
  },
  sinotrack: {
    key: 'sinotrack',
    label: 'Sinotrack (ST-901 / ST-902)',
    protocol: 'h02',
    defaultPort: '5013',
    relayNote: 'Clave por defecto 0000. El modelo ST-901M añade cable para relé.',
    buildSms: (apn, host, port) => [
      {
        step: '1',
        title: 'Configurar APN de la SIM',
        command: `8030000 ${apn || 'tu_apn'}`,
        note: 'Si tu operador requiere usuario/clave añade espacio + usuario + clave.',
      },
      {
        step: '2',
        title: 'Apuntar al servidor Traccar',
        command: `8040000 ${host} ${port}`,
        note: 'Puerto H02 en Traccar: 5013/TCP.',
      },
      {
        step: '3',
        title: 'Intervalo de reporte (ACC ON)',
        command: '8050000 10',
        note: 'Reporta cada 10 segundos en movimiento.',
      },
      {
        step: '4',
        title: 'Zona horaria UTC (0)',
        command: '8960000 E00',
        note: 'Mantiene la hora exacta en Traccar y trackergpsX.',
      },
      {
        step: '5',
        title: 'Verificar configuración actual',
        command: 'RCONF',
        note: 'El equipo responde por SMS con IP, puerto, APN e ID.',
      },
    ],
  },
  coban: {
    key: 'coban',
    label: 'Coban (TK303 / GPS303)',
    protocol: 'gps103',
    defaultPort: '5001',
    relayNote: 'Clave de fábrica 123456. Incluye cable amarillo para relé.',
    buildSms: (apn, host, port) => [
      {
        step: '1',
        title: 'Inicializar equipo (solo si es nuevo)',
        command: 'begin123456',
        note: 'Responde "begin ok".',
      },
      {
        step: '2',
        title: 'Configurar APN de la SIM',
        command: `apn123456 ${apn || 'tu_apn'}`,
        note: 'Define el punto de acceso de datos del chip.',
      },
      {
        step: '3',
        title: 'Apuntar al servidor Traccar',
        command: `adminip123456 ${host} ${port}`,
        note: 'Puerto GPS103 en Traccar: 5001/TCP.',
      },
      {
        step: '4',
        title: 'Activar modo GPRS y reporte',
        command: 'gprs123456',
        note: 'Seguido de fix010s***n123456 para enviar cada 10 segundos.',
      },
      {
        step: '5',
        title: 'Verificar estado y señal',
        command: 'check123456',
        note: 'Confirma GSM, GPS, GPRS y batería.',
      },
      {
        step: '6',
        title: 'Referencia corte / reactivación de motor',
        command: 'stop123456  |  resume123456',
        note: 'Prueba manual con la moto detenida.',
      },
    ],
  },
  teltonika: {
    key: 'teltonika',
    label: 'Teltonika (FMB920 / FMC920)',
    protocol: 'teltonika',
    defaultPort: '5027',
    relayNote: 'Ideal configurar también por USB con Teltonika Configurator.',
    buildSms: (apn, host, port) => [
      {
        step: '1',
        title: 'Configurar APN + servidor (SMS único)',
        command: `  setparam 2001:${apn || 'tu_apn'};2004:${host};2005:${port};2006:0`,
        note: 'Deja dos espacios al inicio si no tienes usuario/clave SMS configurado. 2006:0 = TCP.',
      },
      {
        step: '2',
        title: 'Consultar estado y enlace GPRS',
        command: '  getinfo',
        note: 'Confirma satélites GPS, RSSI y conexión al servidor.',
      },
      {
        step: '3',
        title: 'Corte / restauración de salida DOUT1',
        command: '  setdigout 1  |    setdigout 0',
        note: 'Activa o libera el relé conectado a la salida digital 1.',
      },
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
  isAdmin,
  onOpenNewDevice,
  onSyncTraccar,
  onFeedback,
}) => {
  const [tab, setTab] = useState<ManualTab>('moto');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [modelKey, setModelKey] = useState<GpsModelKey>('vl03');
  const [apnPreset, setApnPreset] = useState<ApnPresetKey>('claro');
  const [customApn, setCustomApn] = useState('internet.comcel.com.co');
  const [serverHost, setServerHost] = useState('161.97.138.93');
  const [serverPort, setServerPort] = useState('5023');

  const fetchHealth = async () => {
    setLoadingHealth(true);
    try {
      const h = await api.health();
      setHealth(h);
      const host = extractHost(h.traccar?.url);
      if (host) setServerHost(host);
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
    () => selectedModel.buildSms(effectiveApn, serverHost.trim() || '161.97.138.93', serverPort.trim() || selectedModel.defaultPort),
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

  const handleSync = async () => {
    if (!onSyncTraccar) return;
    setSyncing(true);
    try {
      await onSyncTraccar();
      await fetchHealth();
    } finally {
      setSyncing(false);
    }
  };

  const traccarUrl = health?.traccar?.url || `http://${serverHost || '161.97.138.93'}:8082`;
  const mode = health?.traccar?.mode || 'desconocido';
  const isSimulatorMode = mode === 'simulator';

  const backendEnvSnippet = [
    'TRACCAR_MODE=hybrid',
    `TRACCAR_URL=${traccarUrl}`,
    'TRACCAR_TOKEN=<TU_TRACCAR_TOKEN>',
    'TRACCAR_WEBHOOK_SECRET=<TU_SECRETO_WEBHOOK>',
    'TRACCAR_SYNC_ENABLED=true',
    'TRACCAR_SYNC_INTERVAL_MS=15000',
  ].join('\n');

  const traccarEnvSnippet = [
    'FORWARD_TYPE=json',
    `FORWARD_URL=${typeof window !== 'undefined' ? window.location.origin : 'https://mototrack.gpssegurity.com'}/api/v1/webhooks/traccar`,
    'FORWARD_HEADER=X-Webhook-Secret: <TU_SECRETO_WEBHOOK>',
    'FORWARD_RETRY_ENABLE=true',
    'EVENT_FORWARD_TYPE=json',
    `EVENT_FORWARD_URL=${typeof window !== 'undefined' ? window.location.origin : 'https://mototrack.gpssegurity.com'}/api/v1/webhooks/traccar`,
    'EVENT_FORWARD_HEADER=X-Webhook-Secret: <TU_SECRETO_WEBHOOK>',
  ].join('\n');

  return (
    <div className="manual-root">
      {/* Respuesta directa a la duda más común */}
      <div className="manual-banner">
        <div className="manual-banner-icon">
          <Cpu size={20} />
        </div>
        <div>
          <strong>¿Por qué en &ldquo;+ Registrar Nueva Moto&rdquo; no pide IP ni puerto?</strong>
          <p>
            Porque trackergpsX ya escucha a través de Traccar en <code>{serverHost}</code>.
            La IP y el puerto se programan <strong>fuera de la plataforma (por SMS en el GPS físico)</strong>;
            dentro de trackergpsX y Traccar solo debes registrar el mismo <strong>IMEI de 15 dígitos</strong> y
            ambos sistemas se enlazan automáticamente.
          </p>
        </div>
      </div>

      {/* Pestañas del manual */}
      <div className="manual-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'moto'}
          className={`manual-tab ${tab === 'moto' ? 'active' : ''}`}
          onClick={() => setTab('moto')}
        >
          <Wrench size={14} /> 1. En la Moto (Físico y SIM)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sms'}
          className={`manual-tab ${tab === 'sms' ? 'active' : ''}`}
          onClick={() => setTab('sms')}
        >
          <MessageSquare size={14} /> 2. Configurar por SMS
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'platform'}
          className={`manual-tab ${tab === 'platform' ? 'active' : ''}`}
          onClick={() => setTab('platform')}
        >
          <Server size={14} /> 3. En la Plataforma
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'troubleshoot'}
          className={`manual-tab ${tab === 'troubleshoot' ? 'active' : ''}`}
          onClick={() => setTab('troubleshoot')}
        >
          <ShieldAlert size={14} /> 4. Solución de Fallas
        </button>
      </div>

      {/* TAB 1: INSTALACIÓN FÍSICA EN LA MOTO */}
      {tab === 'moto' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card">
            <h4>A. Preparar la tarjeta SIM antes de instalarla</h4>
            <ul className="manual-checklist">
              <li>Usa una SIM <strong>M2M o prepago/pospago con datos activos</strong> (50–100 MB/mes suele bastar) y saldo para SMS.</li>
              <li><strong>Quítale el PIN de bloqueo</strong> colocándola primero en un celular (Ajustes → Seguridad → Bloqueo SIM → Desactivar).</li>
              <li>Anota el <strong>número de línea de la SIM</strong> y los <strong>15 dígitos del IMEI</strong> impresos en la etiqueta del GPS antes de esconderlo.</li>
              <li>Verifica que el GPS y la SIM sean compatibles en red (2G/4G según tu equipo y cobertura en tu ciudad).</li>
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
                    <td>Corta el cable de bomba de gasolina o señal CDI usando pines <strong>30 y 87a (normalmente cerrado)</strong>.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="alert-box alert-warn mt-8" style={{ marginBottom: 0 }}>
              <strong>Seguridad:</strong> realiza la conexión del relé con un técnico electricista de motos y
              <strong> nunca</strong> cortes cables de frenos ABS ni luces principales. Prueba primero el corte
              en un lugar seguro y con la moto completamente detenida.
            </div>
          </div>

          <div className="manual-two-col">
            <div className="manual-step-card">
              <h4>C. Ubicación oculta y montaje</h4>
              <ul className="manual-checklist">
                <li>Coloca el lado de la <strong>antena GPS mirando hacia el cielo</strong>.</li>
                <li>Evita cubrirlo con metal grueso, bobinas de alta o cerca del exosto/calor.</li>
                <li>Fíjalo firme con amarras plásticas para que no golpee ni mueva el sensor de vibración.</li>
                <li>Protégelo de lluvia/lavados con bolsa térmica o cinta vulcanizada si no es IP67.</li>
              </ul>
            </div>

            <div className="manual-step-card">
              <h4>D. Significado rápido de los LEDs</h4>
              <ul className="manual-checklist">
                <li><strong>LED Azul (GPS):</strong> parpadea buscando satélites · <em>fijo</em> = ubicación GPS lista (prueba al aire libre).</li>
                <li><strong>LED Verde / Naranja (GSM):</strong> parpadea rápido buscando red · lento/fijo = conectado con datos GPRS.</li>
                <li><strong>LED Rojo (Energía):</strong> encendido = recibe 12V · apagado = revisar fusible/masa o batería baja.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GENERADOR DE COMANDOS SMS */}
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
                <label className="field-label">Servidor IP / Dominio Traccar</label>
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
              Envía cada mensaje por <strong>SMS normal</strong> desde tu celular al número de la SIM del GPS
              y espera la respuesta <code>OK</code> antes de mandar el siguiente.{' '}
              <strong>Nota de relé:</strong> {selectedModel.relayNote}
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

      {/* TAB 3: EN LA PLATAFORMA (ESTADO EN VIVO + PASOS) */}
      {tab === 'platform' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="manual-step-card">
            <div className="flex-between mb-8">
              <h4>Estado actual del servidor en vivo</h4>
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
                <small>Traccar Server</small>
                <span className={`badge ${health?.traccar?.reachable ? 'badge-green' : 'badge-red'}`}>
                  {health?.traccar?.reachable ? 'CONECTADO' : health ? 'SIN RESPUESTA' : 'CONSULTANDO'}
                </span>
                <small className="text-muted">{traccarUrl}</small>
              </div>
              <div className="manual-health-item">
                <small>Modo Traccar</small>
                <span className={`badge ${isSimulatorMode ? 'badge-amber' : 'badge-green'}`}>
                  {mode.toUpperCase()}
                </span>
                <small className="text-muted">
                  {isSimulatorMode ? 'Cambia a hybrid/live para GPS real' : 'Listo para equipos reales'}
                </small>
              </div>
              <div className="manual-health-item">
                <small>Webhook protegido</small>
                <span className={`badge ${health?.traccarSync?.webhookProtected ? 'badge-green' : 'badge-amber'}`}>
                  {health?.traccarSync?.webhookProtected ? 'SÍ (SECRETO)' : 'SIN SECRETO'}
                </span>
                <small className="text-muted">POST /api/v1/webhooks/traccar</small>
              </div>
              <div className="manual-health-item">
                <small>Auto-Sync Traccar</small>
                <span className={`badge ${health?.traccarSync?.running ? 'badge-green' : 'badge-amber'}`}>
                  {health?.traccarSync?.running ? 'ACTIVO' : 'EN ESPERA'}
                </span>
                <small className="text-muted">Vincula por IMEI</small>
              </div>
            </div>
            {isSimulatorMode && (
              <div className="alert-box alert-warn mt-8" style={{ marginBottom: 0 }}>
                <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                El backend sigue en modo <strong>SIMULATOR</strong>. Para recibir posiciones reales de la moto,
                configura <code>TRACCAR_MODE=hybrid</code> (o <code>live</code>) en Dokploy → <code>mototrack-backend</code>.
              </div>
            )}
          </div>

          <div className="manual-step-card">
            <div className="flex-between">
              <h4>Paso 1 — Dar de alta el IMEI en trackergpsX</h4>
              <button type="button" className="btn btn-primary btn-xs" onClick={onOpenNewDevice}>
                <Plus size={12} /> Abrir &ldquo;Registrar Nueva Moto&rdquo;
              </button>
            </div>
            <p className="text-muted mt-8" style={{ fontSize: '0.84rem' }}>
              Pulsa el botón <strong>+</strong> arriba a la izquierda, ingresa el <strong>nombre</strong>,
              los <strong>15 dígitos exactos del IMEI</strong>, la placa, elige el cliente dueño
              (con o sin empresa) y selecciona el ícono de la moto.
            </p>
          </div>

          <div className="manual-step-card">
            <div className="flex-between">
              <h4>Paso 2 — Registrar el mismo IMEI en Traccar</h4>
              <a href={traccarUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-xs">
                <ExternalLink size={12} /> Abrir Traccar ({serverHost}:8082)
              </a>
            </div>
            <p className="text-muted mt-8" style={{ fontSize: '0.84rem' }}>
              Entra a Traccar → botón <strong>+</strong> → escribe el mismo <strong>Nombre</strong> y en{' '}
              <strong>Identifier</strong> pega exactamente los mismos <strong>15 dígitos del IMEI</strong>.
              (Si tu WanWay/GL06 usa <code>DYD,123456#</code> para cortar motor, agrega el atributo{' '}
              <code>gt06.alternative = true</code> en ese dispositivo dentro de Traccar).
            </p>
          </div>

          {isAdmin && (
            <div className="manual-step-card">
              <h4>Paso 3 — Variables en Dokploy (solo la primera vez)</h4>
              <p className="text-muted" style={{ fontSize: '0.82rem', marginBottom: 8 }}>
                Abre el puerto TCP de entrada en el VPS: <code>sudo ufw allow {serverPort || '5023'}/tcp</code>.
                Luego configura estas variables en Dokploy (reemplaza los placeholders por tus claves reales):
              </p>
              <div className="manual-two-col">
                <div>
                  <div className="flex-between mb-8">
                    <strong style={{ fontSize: '0.78rem' }}>mototrack-backend → Environment</strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => copyText(backendEnvSnippet, 'Variables backend')}
                    >
                      <Copy size={11} /> Copiar
                    </button>
                  </div>
                  <pre className="webhook-code-box">{backendEnvSnippet}</pre>
                </div>
                <div>
                  <div className="flex-between mb-8">
                    <strong style={{ fontSize: '0.78rem' }}>traccar-gps → Environment (Webhook en vivo)</strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => copyText(traccarEnvSnippet, 'Variables Traccar')}
                    >
                      <Copy size={11} /> Copiar
                    </button>
                  </div>
                  <pre className="webhook-code-box">{traccarEnvSnippet}</pre>
                </div>
              </div>
              <small className="text-muted" style={{ display: 'block', marginTop: 6 }}>
                El token de Traccar se obtiene en Traccar → Cuenta → Preferencias → Token.
              </small>
            </div>
          )}

          <div className="manual-step-card">
            <div className="flex-between">
              <h4>Paso 4 — Sincronizar y probar en exterior</h4>
              {isAdmin && onSyncTraccar && (
                <button
                  type="button"
                  disabled={syncing}
                  className="btn btn-success btn-xs"
                  onClick={() => void handleSync()}
                >
                  <RefreshCw size={12} /> {syncing ? 'Sincronizando...' : 'Sincronizar Traccar'}
                </button>
              )}
            </div>
            <ul className="manual-checklist mt-8">
              <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Lleva la moto a cielo abierto (el primer fix GPS tarda de 2 a 5 min).</li>
              <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Enciende el switch y verifica que el punto aparezca en <strong>Traccar</strong> y luego en <strong>trackergpsX</strong>.</li>
              <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Con la moto <strong>detenida</strong>, prueba el botón <strong>Bloquear / Desbloquear</strong> y confirma que el relé responde.</li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 4: SOLUCIÓN DE FALLAS */}
      {tab === 'troubleshoot' && (
        <div className="manual-trouble-grid">
          <div className="manual-step-card">
            <h4>No aparece en Traccar ni en trackergpsX</h4>
            <p className="text-muted">
              Revisa saldo/datos de la SIM, confirma que no tenga PIN, que el puerto <code>5023/TCP</code> esté
              abierto en el firewall del VPS (<code>ufw allow 5023/tcp</code>) y envía <code>PARAM#</code> por SMS
              para comprobar que el APN e IP quedaron guardados.
            </p>
          </div>
          <div className="manual-step-card">
            <h4>Aparece en Traccar pero no en trackergpsX</h4>
            <p className="text-muted">
              Compara que el <strong>IMEI de 15 dígitos</strong> sea idéntico en ambos lados (sin espacios),
              confirma que <code>TRACCAR_MODE</code> sea <code>hybrid</code> o <code>live</code> y pulsa
              <strong> Sincronizar Traccar</strong> en Administración.
            </p>
          </div>
          <div className="manual-step-card">
            <h4>La hora del recorrido sale adelantada o atrasada 5 h</h4>
            <p className="text-muted">
              Envía <code>GMT,E,0,0#</code> (GT06) o <code>8960000 E00</code> (Sinotrack) para dejar el GPS en
              <strong> UTC+0</strong>. trackergpsX se encarga de convertir la hora a Colombia (<code>America/Bogota</code>).
            </p>
          </div>
          <div className="manual-step-card">
            <h4>El GPS reporta posición pero no corta el motor</h4>
            <p className="text-muted">
              Verifica el cable amarillo al relé (pines <strong>30 y 87a</strong>). Si es un WanWay/GL06 que exige
              <code>DYD,123456#</code>, agrega <code>gt06.alternative = true</code> en el equipo dentro de Traccar.
            </p>
          </div>
          <div className="manual-step-card">
            <h4>Consume batería de la moto rápido</h4>
            <p className="text-muted">
              Configura intervalo de reposo mayor (<code>TIMER,10,120#</code>) y asegúrate de conectar el cable
              <strong> ACC naranja</strong> correctamente para que entre en modo ahorro cuando apagues la llave.
            </p>
          </div>
          <div className="manual-step-card">
            <h4>En &ldquo;+ Registrar Moto&rdquo; no pide IP ni puerto</h4>
            <p className="text-muted">
              Es intencional: todos los GPS comparten el servidor central <code>{serverHost}</code>.
              La IP/puerto va en el chip del GPS físico (pestaña <strong>2. Configurar por SMS</strong>),
              no en el formulario web.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
