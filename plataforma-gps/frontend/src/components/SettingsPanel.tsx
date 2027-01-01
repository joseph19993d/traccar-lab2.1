import React, { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  Check,
  Globe,
  LayoutGrid,
  Layers,
  Palette,
  RotateCcw,
  Save,
  Settings,
  Sliders,
  UserCircle,
  Volume2,
} from 'lucide-react';
import { api } from '../api';
import {
  AccentColorKey,
  AppSettings,
  DEFAULT_SETTINGS,
  LayoutPresetKey,
  MAP_LAYER_LIST,
  playAlertBeep,
} from '../mapLayers';
import {
  getNotificationPermission,
  requestSystemNotificationPermission,
  showSystemNotification,
} from '../pwa';
import { User } from '../types';

type SettingsTab = 'main' | 'maps' | 'alerts' | 'appearance' | 'widgets' | 'account';

interface Props {
  user: User;
  theme: 'dark' | 'light';
  settings: AppSettings;
  initialSubTab?: SettingsTab;
  onChangeTheme: (theme: 'dark' | 'light') => void;
  onChangeSettings: (next: AppSettings) => void;
  onUserUpdated: (user: User) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

const LAYOUT_PRESETS: Array<{ key: LayoutPresetKey; label: string; desc: string }> = [
  { key: 'basic', label: 'Flotante (Basic)', desc: 'Mapa 100%, panel izquierdo y popups' },
  { key: 'pro', label: 'Barra Pro', desc: 'Riel de accesos rápidos + panel flotante' },
  { key: 'classic', label: 'Clásico', desc: 'Barra superior completa y panel anclado' },
  { key: 'kiosk', label: 'Kiosco', desc: 'Vista limpia con reloj digital en vivo' },
  { key: 'monitor', label: 'Monitor (Derecha)', desc: 'Panel a la derecha y resumen a la izquierda' },
];

const ACCENT_OPTIONS: Array<{ key: AccentColorKey; label: string; swatch: string }> = [
  { key: 'blue', label: 'Azul MotoTrack', swatch: '#3b82f6' },
  { key: 'emerald', label: 'Esmeralda', swatch: '#10b981' },
  { key: 'cyan', label: 'Cian 2027', swatch: '#06b6d4' },
  { key: 'indigo', label: 'Índigo', swatch: '#6366f1' },
  { key: 'amber', label: 'Ámbar', swatch: '#f59e0b' },
];

const TIMEZONES = [
  'America/Bogota',
  'America/Mexico_City',
  'America/Lima',
  'America/Guayaquil',
  'America/Caracas',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/New_York',
  'Europe/Madrid',
  'UTC',
];

const SwitchRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ title, description, checked, onChange }) => (
  <label className="toggle-row">
    <span>
      <strong>{title}</strong>
      <small className="text-muted">{description}</small>
    </span>
    <span className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-slider" />
    </span>
  </label>
);

export const SettingsPanel: React.FC<Props> = ({
  user,
  theme,
  settings,
  initialSubTab = 'main',
  onChangeTheme,
  onChangeSettings,
  onUserUpdated,
  onFeedback,
}) => {
  const [subTab, setSubTab] = useState<SettingsTab>(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [timezone, setTimezone] = useState(user.timezone || 'America/Bogota');
  const [savingTz, setSavingTz] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
  };

  const handleSaveTimezone = async () => {
    setSavingTz(true);
    try {
      const updated = await api.updateMe({ timezone });
      onUserUpdated(updated);
      onFeedback(`Zona horaria guardada: ${timezone}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setSavingTz(false);
    }
  };

  const handleReset = () => {
    onChangeSettings({ ...DEFAULT_SETTINGS });
    onFeedback('Preferencias restauradas (Google Híbrido por defecto)', 'info');
  };

  return (
    <div className="page-scroll">
      <div className="flex-between mb-12">
        <div className="flex-row">
          <Settings size={22} color="#3b82f6" />
          <div>
            <h2>Configuración</h2>
            <span className="text-muted">
              Unidades, mapas, alertas, apariencia y widgets de tu plataforma
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={handleReset}>
          <RotateCcw size={14} /> Restaurar por defecto
        </button>
      </div>

      <div className="settings-shell">
        {/* Sub-navegación vertical estilo TrackeraX */}
        <aside className="settings-nav">
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'main' ? 'active' : ''}`}
            onClick={() => setSubTab('main')}
          >
            <Sliders size={16} /> Principal
          </button>
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'maps' ? 'active' : ''}`}
            onClick={() => setSubTab('maps')}
          >
            <Layers size={16} /> Mapas
          </button>
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'alerts' ? 'active' : ''}`}
            onClick={() => setSubTab('alerts')}
          >
            <Bell size={16} /> Alertas y Sonido
          </button>
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'appearance' ? 'active' : ''}`}
            onClick={() => setSubTab('appearance')}
          >
            <Palette size={16} /> Apariencia
          </button>
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'widgets' ? 'active' : ''}`}
            onClick={() => setSubTab('widgets')}
          >
            <LayoutGrid size={16} /> Widgets / Panel
          </button>
          <button
            type="button"
            className={`settings-nav-item ${subTab === 'account' ? 'active' : ''}`}
            onClick={() => setSubTab('account')}
          >
            <UserCircle size={16} /> Cuenta / Empresa
          </button>
        </aside>

        {/* Contenido de la sub-pestaña */}
        <div className="settings-content">
          {subTab === 'main' && (
            <div className="card">
              <h3 className="mb-12">Preferencias Principales</h3>
              <div className="form-grid">
                <div>
                  <label className="field-label">Unidad de distancia / velocidad</label>
                  <select
                    value={settings.speedUnit}
                    onChange={(e) => update('speedUnit', e.target.value as 'kmh' | 'mph')}
                  >
                    <option value="kmh">Kilómetros (km / km/h)</option>
                    <option value="mph">Millas (mi / mph)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Unidad de capacidad</label>
                  <select
                    value={settings.volumeUnit}
                    onChange={(e) => update('volumeUnit', e.target.value as 'l' | 'gal')}
                  >
                    <option value="l">Litros (L)</option>
                    <option value="gal">Galones (gal)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Unidad de altitud</label>
                  <select
                    value={settings.altitudeUnit}
                    onChange={(e) => update('altitudeUnit', e.target.value as 'm' | 'ft')}
                  >
                    <option value="m">Metros (m)</option>
                    <option value="ft">Pies (ft)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Formato de fecha</label>
                  <select
                    value={settings.dateFormat}
                    onChange={(e) =>
                      update('dateFormat', e.target.value as 'dd-mm-yyyy' | 'yyyy-mm-dd')
                    }
                  >
                    <option value="dd-mm-yyyy">dd-mm-yyyy (31-12-2026)</option>
                    <option value="yyyy-mm-dd">yyyy-mm-dd (2026-12-31)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Formato de reloj</label>
                  <select
                    value={settings.clockFormat}
                    onChange={(e) => update('clockFormat', e.target.value as '24h' | '12h')}
                  >
                    <option value="24h">Reloj de 24 horas</option>
                    <option value="12h">Reloj de 12 horas (AM/PM)</option>
                  </select>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 }}>
                <h4 className="mb-8" style={{ fontSize: 13.5 }}>
                  Paginación y Filtros (Flotas Grandes / 3,000+ usuarios)
                </h4>
                <div className="form-grid">
                  <div>
                    <label className="field-label">Elementos por página (listas, grupos y tablas)</label>
                    <select
                      value={settings.listPageSize}
                      onChange={(e) => update('listPageSize', Number(e.target.value))}
                    >
                      {[5, 10, 15, 20, 25, 50, 100].map((n) => (
                        <option key={n} value={n}>
                          {n} por página {n === 10 ? '(por defecto)' : ''}
                        </option>
                      ))}
                    </select>
                    <small className="text-muted" style={{ display: 'block', marginTop: 4 }}>
                      También puedes cambiarlo al instante en la barra de paginación de cada tabla o lista.
                    </small>
                  </div>
                  <div>
                    <label className="field-label">Resultados por tanda en desplegables con buscador</label>
                    <select
                      value={settings.dropdownPageSize}
                      onChange={(e) => update('dropdownPageSize', Number(e.target.value))}
                    >
                      {[5, 10, 20, 30, 50].map((n) => (
                        <option key={n} value={n}>
                          {n} resultados {n === 10 ? '(por defecto)' : ''}
                        </option>
                      ))}
                    </select>
                    <small className="text-muted" style={{ display: 'block', marginTop: 4 }}>
                      Controla cuántos clientes, empresas o vehículos se muestran por tanda antes de pulsar &ldquo;Mostrar más&rdquo;.
                    </small>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 }}>
                <label className="field-label flex-row" style={{ gap: 6 }}>
                  <Globe size={14} /> Zona horaria de tu cuenta (guardada en servidor PostgreSQL)
                </label>
                <div className="flex-row">
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    style={{ maxWidth: 320 }}
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingTz}
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleSaveTimezone()}
                  >
                    <Save size={14} /> Guardar zona horaria
                  </button>
                </div>
              </div>
            </div>
          )}

          {subTab === 'maps' && (
            <div className="card">
              <div className="flex-between mb-12">
                <h3>Tipo de Mapa por Defecto</h3>
                <span className="badge badge-blue">
                  Activo: {MAP_LAYER_LIST.find((m) => m.key === settings.mapLayer)?.label}
                </span>
              </div>

              <div className="map-choice-grid">
                {MAP_LAYER_LIST.map((layer) => {
                  const active = settings.mapLayer === layer.key;
                  return (
                    <button
                      key={layer.key}
                      type="button"
                      className={`map-choice-card ${active ? 'active' : ''}`}
                      onClick={() => {
                        update('mapLayer', layer.key);
                        onFeedback(`Mapa cambiado a ${layer.label}`, 'info');
                      }}
                    >
                      <div className="flex-between" style={{ width: '100%' }}>
                        <strong>{layer.label}</strong>
                        {active && <Check size={15} color="var(--primary)" />}
                      </div>
                      <span className="text-muted" style={{ fontSize: '0.78rem', textAlign: 'left' }}>
                        {layer.description}
                      </span>
                      <div className="flex-row" style={{ gap: 6, marginTop: 4 }}>
                        <span className="badge badge-company">{layer.provider}</span>
                        {layer.isDefault && <span className="badge badge-green">Por defecto</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {subTab === 'alerts' && (
            <div className="card">
              <h3 className="mb-12">Alertas, Notificaciones y Seguridad de Motor</h3>
              <div className="stack" style={{ gap: 10 }}>
                <SwitchRow
                  title="Notificaciones emergentes (Toast)"
                  description="Muestra avisos en vivo en la esquina inferior al recibir alertas."
                  checked={settings.showToasts}
                  onChange={(v) => update('showToasts', v)}
                />
                <SwitchRow
                  title="Sonido en alertas críticas"
                  description="Reproduce un tono breve para SOS, corte de energía o robo."
                  checked={settings.soundAlerts}
                  onChange={(v) => update('soundAlerts', v)}
                />
                <div className="toggle-row" style={{ cursor: 'default' }}>
                  <span>
                    <strong>Notificaciones del sistema (Celular / PC)</strong>
                    <small className="text-muted">
                      Estado:{' '}
                      {notifPerm === 'granted'
                        ? 'Activadas en este dispositivo'
                        : notifPerm === 'denied'
                        ? 'Bloqueadas en el navegador'
                        : notifPerm === 'unsupported'
                        ? 'No soportado en este navegador'
                        : 'Pendientes de permiso'}
                    </small>
                  </span>
                  <button
                    type="button"
                    className={`btn btn-xs ${notifPerm === 'granted' ? 'btn-outline' : 'btn-primary'}`}
                    disabled={notifPerm === 'unsupported'}
                    onClick={async () => {
                      if (notifPerm === 'granted') {
                        await showSystemNotification(
                          'MotoTrack GPS — Prueba',
                          'Así llegarán tus alertas de seguridad en vivo.'
                        );
                        onFeedback('Notificación de prueba enviada', 'info');
                        return;
                      }
                      const res = await requestSystemNotificationPermission();
                      setNotifPerm(res);
                      if (res === 'granted') {
                        localStorage.removeItem('mototrack_notif_prompt_dismissed');
                        await showSystemNotification(
                          'MotoTrack GPS',
                          'Notificaciones activadas correctamente.'
                        );
                        onFeedback('Notificaciones del sistema activadas', 'info');
                      } else {
                        onFeedback('Permiso de notificaciones no otorgado', 'warning');
                      }
                    }}
                  >
                    {notifPerm === 'granted' ? 'Enviar prueba' : 'Activar notificaciones'}
                  </button>
                </div>
                <div>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => {
                      playAlertBeep();
                      onFeedback('Tono de prueba reproducido', 'info');
                    }}
                  >
                    <Volume2 size={13} /> Probar sonido de alarma
                  </button>
                </div>
                <SwitchRow
                  title="Confirmar antes de bloquear / apagar motor"
                  description="Pide confirmación para evitar cortes accidentales."
                  checked={settings.confirmBeforeLock}
                  onChange={(v) => update('confirmBeforeLock', v)}
                />
              </div>
            </div>
          )}

          {subTab === 'appearance' && (
            <div className="card">
              <div className="flex-between mb-12">
                <div>
                  <h3>Cambiar Apariencia</h3>
                  <p className="text-muted">
                    Elige el diseño de la plataforma, color de acento y tema. Se aplica al instante sin recargar.
                  </p>
                </div>
                <span className="badge badge-blue">
                  {LAYOUT_PRESETS.find((p) => p.key === settings.layoutPreset)?.label}
                </span>
              </div>

              <label className="field-label">1. Diseño de la plataforma</label>
              <div className="layout-preset-grid mb-12">
                {LAYOUT_PRESETS.map((preset) => {
                  const active = settings.layoutPreset === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      className={`layout-preset-card ${active ? 'active' : ''}`}
                      onClick={() => {
                        update('layoutPreset', preset.key);
                        onFeedback(`Diseño aplicado: ${preset.label}`, 'info');
                      }}
                    >
                      <div className={`lp-mini lp-${preset.key}`}>
                        <span className="lp-map-dot" />
                        <span className="lp-map-pin" />
                        <span className="lp-top" />
                        <span className="lp-panel" />
                        {preset.key === 'pro' && <span className="lp-rail" />}
                        {(preset.key === 'kiosk' || preset.key === 'monitor') && (
                          <span className="lp-clock" />
                        )}
                        <span className="lp-status" />
                        <span className="lp-toolbar" />
                      </div>
                      <div className="flex-between" style={{ width: '100%' }}>
                        <strong>{preset.label}</strong>
                        {active && <Check size={14} color="var(--primary)" />}
                      </div>
                      <small className="text-muted" style={{ textAlign: 'left', fontSize: '0.73rem' }}>
                        {preset.desc}
                      </small>
                    </button>
                  );
                })}
              </div>

              <label className="field-label">2. Modo de color</label>
              <div className="appearance-cards mb-12">
                <button
                  type="button"
                  className={`appearance-card ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => onChangeTheme('light')}
                >
                  <div className="app-preview light-prev" />
                  <strong>Claro Clásico (TrackeraX)</strong>
                  <span className="text-muted">Ideal para uso diario con alta luz</span>
                </button>
                <button
                  type="button"
                  className={`appearance-card ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => onChangeTheme('dark')}
                >
                  <div className="app-preview dark-prev" />
                  <strong>Oscuro OLED 2027</strong>
                  <span className="text-muted">Centro de monitoreo nocturno</span>
                </button>
              </div>

              <label className="field-label">3. Color de acento</label>
              <div className="accent-swatch-row mb-12">
                {ACCENT_OPTIONS.map((opt) => {
                  const active = settings.accentColor === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      className={`accent-swatch ${active ? 'active' : ''}`}
                      onClick={() => update('accentColor', opt.key)}
                    >
                      <span className="accent-dot" style={{ background: opt.swatch }} />
                      <span>{opt.label}</span>
                      {active && <Check size={13} />}
                    </button>
                  );
                })}
              </div>

              <label className="field-label">4. Densidad y acabado visual</label>
              <div className="flex-row mb-12">
                {(
                  [
                    ['modern', 'Moderno'],
                    ['classic', 'Clásico'],
                    ['compact', 'Compacto'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`btn btn-sm ${settings.uiStyle === val ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => update('uiStyle', val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="stack" style={{ gap: 9 }}>
                <SwitchRow
                  title="Efecto cristal (Glassmorphism)"
                  description="Desactívalo para paneles sólidos opacos de máximo contraste."
                  checked={settings.glassPanels}
                  onChange={(v) => update('glassPanels', v)}
                />
                <SwitchRow
                  title="Estela / Ruta en vivo al moverse"
                  description="Dibuja automáticamente el rastro coloreado por velocidad en modo simulador o GPS real."
                  checked={settings.showLiveTrail}
                  onChange={(v) => update('showLiveTrail', v)}
                />
              </div>
            </div>
          )}

          {subTab === 'widgets' && (
            <div className="card">
              <h3 className="mb-12">Widgets Visibles en el Mapa y Panel</h3>
              <div className="stack" style={{ gap: 10 }}>
                <SwitchRow
                  title="Estela / Ruta en vivo en el mapa"
                  description="Traza inmediatamente el recorrido coloreado por velocidad cuando una moto se mueve."
                  checked={settings.showLiveTrail}
                  onChange={(v) => update('showLiveTrail', v)}
                />
                <SwitchRow
                  title="Widget de estados de flota en el mapa"
                  description="Muestra el recuadro flotante con Total, En Movimiento, Detenido, Bloqueado y Desconectado."
                  checked={settings.showStatusWidget}
                  onChange={(v) => update('showStatusWidget', v)}
                />
                <SwitchRow
                  title="Barra HUD inferior sobre el mapa"
                  description="Telemetría rápida y botones de Bloquear / Encender al seleccionar un vehículo."
                  checked={settings.showMapHud}
                  onChange={(v) => update('showMapHud', v)}
                />
                <SwitchRow
                  title="Botones rápidos en tarjetas de vehículos"
                  description="Muestra Bloquear y Encender directamente en la lista lateral."
                  checked={settings.showQuickCardActions}
                  onChange={(v) => update('showQuickCardActions', v)}
                />
                <SwitchRow
                  title="Mostrar placas en marcadores del mapa"
                  description="Etiqueta flotante con la placa o nombre debajo de cada vehículo."
                  checked={settings.showLabelsOnMap}
                  onChange={(v) => update('showLabelsOnMap', v)}
                />
                <SwitchRow
                  title="Mostrar geocercas"
                  description="Dibuja el círculo de zona segura del vehículo seleccionado."
                  checked={settings.showGeofences}
                  onChange={(v) => update('showGeofences', v)}
                />
                <SwitchRow
                  title="Auto-seguir vehículo seleccionado"
                  description="Centra la cámara automáticamente al elegir un vehículo."
                  checked={settings.autoFollowSelected}
                  onChange={(v) => update('autoFollowSelected', v)}
                />
              </div>
            </div>
          )}

          {subTab === 'account' && (
            <div className="card">
              <h3 className="mb-12">Resumen de Cliente y Empresa</h3>
              <div className="form-grid">
                <div>
                  <label className="field-label">Nombre</label>
                  <input value={user.name} disabled />
                </div>
                <div>
                  <label className="field-label">Correo</label>
                  <input value={user.email} disabled />
                </div>
                <div>
                  <label className="field-label">Teléfono</label>
                  <input value={user.phone || 'Sin registrar'} disabled />
                </div>
                <div>
                  <label className="field-label">Rol</label>
                  <input
                    value={user.role === 'admin' ? 'Administrador Global' : 'Cliente / Dueño'}
                    disabled
                  />
                </div>
                <div>
                  <label className="field-label flex-row" style={{ gap: 5 }}>
                    <Building2 size={13} /> Empresa asignada
                  </label>
                  <input value={user.companyName || 'Flota Personal / Global'} disabled />
                </div>
                <div>
                  <label className="field-label">Zona horaria activa</label>
                  <input value={user.timezone} disabled />
                </div>
              </div>
              <p className="text-muted mt-12">
                Para editar tu nombre, teléfono o contraseña usa la sección <strong>Mi perfil</strong> en el menú lateral.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
