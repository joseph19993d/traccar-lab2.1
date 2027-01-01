import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { formatDateTime } from '../mapLayers';
import { AlarmRule, AlarmType, AppNotification, Device } from '../types';

export const ALARM_META: Record<
  AlarmType,
  { label: string; defaultName: string; thresholdLabel?: string; defaultThreshold?: number }
> = {
  sos: { label: 'SOS', defaultName: 'Alerta S.O.S' },
  ignition_on: { label: 'Ignición ON', defaultName: 'Encendido de Vehículo' },
  ignition_off: { label: 'Ignición OFF', defaultName: 'Apagado de Vehículo' },
  power_cut: { label: 'Corte de energía', defaultName: 'Desconexión de Batería' },
  geofence_enter: {
    label: 'Geocerca de Entrada',
    defaultName: 'Entrada a Zona Segura',
    thresholdLabel: 'Radio (m)',
    defaultThreshold: 2000,
  },
  geofence_exit: {
    label: 'Geocerca de Salida',
    defaultName: 'Salida de Zona Segura',
    thresholdLabel: 'Radio (m)',
    defaultThreshold: 2000,
  },
  overspeed: {
    label: 'Exceso de velocidad',
    defaultName: 'Exceso de Velocidad',
    thresholdLabel: 'Límite (km/h)',
    defaultThreshold: 80,
  },
  low_battery: {
    label: 'Batería baja',
    defaultName: 'Batería Baja del GPS',
    thresholdLabel: 'Mínimo (%)',
    defaultThreshold: 20,
  },
  unauthorized_movement: {
    label: 'Movimiento no autorizado',
    defaultName: 'Movimiento con Motor Bloqueado',
  },
  movement_start: {
    label: 'Comienzo de movimiento',
    defaultName: 'Comienzo de Movimiento',
    thresholdLabel: 'Desde (km/h)',
    defaultThreshold: 5,
  },
  idle_time: {
    label: 'Inactividad - Ralentí',
    defaultName: 'Tiempo en Ralentí',
    thresholdLabel: 'Minutos',
    defaultThreshold: 10,
  },
  offline: {
    label: 'Equipo sin señal / Offline',
    defaultName: 'Pérdida de Señal GPS',
    thresholdLabel: 'Minutos',
    defaultThreshold: 30,
  },
};

const EVENT_CHIPS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'geofence_enter', label: 'Entrar a zona' },
  { key: 'geofence_exit', label: 'Salir de zona' },
  { key: 'overspeed', label: 'Exceso de velocidad' },
  { key: 'ignition_on', label: 'Encendido conectado' },
  { key: 'ignition_off', label: 'Ignición apagada' },
  { key: 'movement_start', label: 'Comienzo de movimiento' },
  { key: 'power_cut', label: 'Desconexión de batería' },
  { key: 'low_battery', label: 'Batería baja' },
  { key: 'sos', label: 'Alerta S.O.S' },
  { key: 'unauthorized_movement', label: 'Movimiento no autorizado' },
  { key: 'engine_locked', label: 'Bloqueo motor' },
];

interface Props {
  devices: Device[];
  notifications: AppNotification[];
  initialSubTab?: 'alerts' | 'events';
  dateFormat?: 'dd-mm-yyyy' | 'yyyy-mm-dd';
  clockFormat?: '24h' | '12h';
  onLocateDevice?: (deviceId: number) => void;
  onRefreshNotifications: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const AlarmsPanel: React.FC<Props> = ({
  devices,
  notifications,
  initialSubTab = 'alerts',
  dateFormat = 'dd-mm-yyyy',
  clockFormat = '24h',
  onLocateDevice,
  onRefreshNotifications,
  onFeedback,
}) => {
  const [subTab, setSubTab] = useState<'alerts' | 'events'>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [alerts, setAlerts] = useState<AlarmRule[]>([]);
  const [alertSearch, setAlertSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Formulario Nueva Alerta (multi-dispositivo)
  const [formType, setFormType] = useState<AlarmType>('overspeed');
  const [formName, setFormName] = useState(ALARM_META.overspeed.defaultName);
  const [formThreshold, setFormThreshold] = useState(String(ALARM_META.overspeed.defaultThreshold ?? ''));
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<number[]>(() =>
    devices[0] ? [devices[0].id] : []
  );
  const [busy, setBusy] = useState(false);

  // Filtros de Eventos
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [eventSearch, setEventSearch] = useState('');

  const loadAllAlerts = async () => {
    try {
      const list = await api.allAlarms();
      setAlerts(list);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    void loadAllAlerts();
  }, [devices.length]);

  useEffect(() => {
    if (selectedDeviceIds.length === 0 && devices[0]) {
      setSelectedDeviceIds([devices[0].id]);
    }
  }, [devices, selectedDeviceIds.length]);

  const handleTypeChange = (nextType: AlarmType) => {
    setFormType(nextType);
    const meta = ALARM_META[nextType];
    setFormName(meta.defaultName);
    setFormThreshold(meta.defaultThreshold !== undefined ? String(meta.defaultThreshold) : '');
  };

  const toggleFormDevice = (id: number) => {
    setSelectedDeviceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedDeviceIds.length === 0) {
      onFeedback('Selecciona al menos un vehículo', 'warning');
      return;
    }
    setBusy(true);
    try {
      const thresholdVal =
        ALARM_META[formType].thresholdLabel && formThreshold.trim() !== ''
          ? Number(formThreshold)
          : null;
      await api.createAlarmsBulk({
        deviceIds: selectedDeviceIds,
        name: formName.trim() || ALARM_META[formType].defaultName,
        type: formType,
        thresholdValue: Number.isFinite(thresholdVal) ? thresholdVal : null,
        enabled: true,
      });
      await loadAllAlerts();
      setShowForm(false);
      onFeedback(
        `Alerta "${formName.trim()}" creada en ${selectedDeviceIds.length} vehículo(s)`,
        'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const toggleRule = async (r: AlarmRule) => {
    try {
      await api.updateAlarm(r.deviceId, r.id, { enabled: !r.enabled });
      await loadAllAlerts();
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleEditThreshold = async (r: AlarmRule) => {
    const meta = ALARM_META[r.type];
    const nextName = prompt('Nombre de la alerta:', r.name || meta?.defaultName || r.type);
    if (nextName === null) return;
    let thresholdValue = r.thresholdValue;
    if (meta?.thresholdLabel) {
      const raw = prompt(
        `Nuevo umbral (${meta.thresholdLabel}) para "${nextName}":`,
        r.thresholdValue !== null ? String(r.thresholdValue) : String(meta.defaultThreshold ?? '')
      );
      if (raw === null) return;
      if (raw.trim() !== '' && Number.isFinite(Number(raw))) {
        thresholdValue = Number(raw);
      }
    }
    try {
      await api.updateAlarm(r.deviceId, r.id, {
        name: nextName.trim() || null,
        thresholdValue,
      });
      await loadAllAlerts();
      onFeedback('Alerta actualizada', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleDeleteRule = async (r: AlarmRule) => {
    if (!confirm(`¿Eliminar la alerta "${r.name || ALARM_META[r.type]?.defaultName || r.type}"?`)) {
      return;
    }
    try {
      await api.deleteAlarm(r.deviceId, r.id);
      await loadAllAlerts();
      onFeedback('Alerta eliminada', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleTestAlert = async (r: AlarmRule) => {
    try {
      await api.triggerAlarm(r.deviceId, r.type, `Prueba manual de alerta: ${r.name || ALARM_META[r.type]?.defaultName}`);
      onRefreshNotifications();
      onFeedback('Alerta de prueba enviada al centro de Eventos', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleReadAll = async () => {
    await api.markAllNotificationsRead();
    onRefreshNotifications();
    onFeedback('Todos los eventos marcados como leídos', 'info');
  };

  const handleReadOne = async (id: number) => {
    await api.markNotificationRead(id);
    onRefreshNotifications();
  };

  const handleDeleteNotif = async (id: number) => {
    await api.deleteNotification(id);
    onRefreshNotifications();
  };

  const filteredAlerts = useMemo(() => {
    const q = alertSearch.trim().toLowerCase();
    if (!q) return alerts;
    return alerts.filter((a) => {
      const meta = ALARM_META[a.type];
      return [a.name, meta?.label, meta?.defaultName, a.deviceName, a.devicePlate]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [alerts, alertSearch]);

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return notifications.filter((n) => {
      if (eventFilter !== 'all') {
        if (eventFilter === 'engine_locked') {
          if (!['engine_locked', 'engine_stopped', 'schedule_lock_executed'].includes(n.type)) {
            return false;
          }
        } else if (n.type !== eventFilter) {
          return false;
        }
      }
      if (!q) return true;
      return [n.title, n.message, n.deviceName, n.type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [notifications, eventFilter, eventSearch]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="page-scroll">
      {/* Sub-pestañas estilo TrackeraX: Alertas | Eventos */}
      <div className="flex-between mb-12">
        <div className="subtab-bar">
          <button
            type="button"
            className={`subtab-btn ${subTab === 'alerts' ? 'active' : ''}`}
            onClick={() => setSubTab('alerts')}
          >
            <ShieldAlert size={16} /> Alertas ({alerts.length})
          </button>
          <button
            type="button"
            className={`subtab-btn ${subTab === 'events' ? 'active' : ''}`}
            onClick={() => setSubTab('events')}
          >
            <Bell size={16} /> Eventos ({notifications.length})
            {unreadCount > 0 && <span className="badge badge-red">{unreadCount}</span>}
          </button>
        </div>

        {subTab === 'alerts' ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? <X size={15} /> : <Plus size={15} />}
            {showForm ? 'Cerrar formulario' : 'Nueva Alerta'}
          </button>
        ) : (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleReadAll()}>
            <CheckCheck size={14} /> Marcar todas leídas
          </button>
        )}
      </div>

      {/* PESTAÑA 1: ALERTAS (CRUD con nombres personalizados y multi-dispositivo) */}
      {subTab === 'alerts' && (
        <>
          {showForm && (
            <div className="card mb-12">
              <h3 className="mb-12">Crear Nueva Alerta</h3>
              <form onSubmit={handleCreateAlert} className="stack" style={{ gap: 12 }}>
                <div className="form-grid">
                  <div>
                    <label className="field-label">Tipo de alerta</label>
                    <select
                      value={formType}
                      onChange={(e) => handleTypeChange(e.target.value as AlarmType)}
                    >
                      {(Object.keys(ALARM_META) as AlarmType[]).map((key) => (
                        <option key={key} value={key}>
                          {ALARM_META[key].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Nombre personalizado</label>
                    <input
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Ej: Entrada a Cartagena"
                    />
                  </div>
                  {ALARM_META[formType].thresholdLabel && (
                    <div>
                      <label className="field-label">{ALARM_META[formType].thresholdLabel}</label>
                      <input
                        type="number"
                        step="any"
                        value={formThreshold}
                        onChange={(e) => setFormThreshold(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex-between mb-8">
                    <label className="field-label" style={{ margin: 0 }}>
                      Aplicar a vehículos ({selectedDeviceIds.length} seleccionados)
                    </label>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => setSelectedDeviceIds(devices.map((d) => d.id))}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => setSelectedDeviceIds([])}
                      >
                        Ninguno
                      </button>
                    </div>
                  </div>
                  <div className="device-check-grid">
                    {devices.map((d) => {
                      const checked = selectedDeviceIds.includes(d.id);
                      return (
                        <label key={d.id} className={`device-check-pill ${checked ? 'active' : ''}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFormDevice(d.id)}
                          />
                          <span>
                            <strong>{d.name}</strong> {d.plate ? `(${d.plate})` : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex-row">
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                    <Plus size={14} /> {busy ? 'Guardando...' : 'Guardar alerta'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowForm(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="card">
            <div className="flex-between mb-12">
              <div className="search-box" style={{ minWidth: 320, maxWidth: 400 }}>
                <Search size={14} />
                <input
                  placeholder="Buscar alerta por nombre, tipo o placa..."
                  value={alertSearch}
                  onChange={(e) => setAlertSearch(e.target.value)}
                />
              </div>
              <span className="text-muted">
                {filteredAlerts.length} regla(s) configurada(s)
              </span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Estado</th>
                    <th>Nombre</th>
                    <th>Tipo</th>
                    <th>Dispositivo</th>
                    <th>Umbral</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAlerts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-muted" style={{ textAlign: 'center', padding: 24 }}>
                        No se encontraron alertas con ese filtro. Pulsa "+ Nueva Alerta" para crear una.
                      </td>
                    </tr>
                  ) : (
                    filteredAlerts.map((r) => {
                      const meta = ALARM_META[r.type];
                      return (
                        <tr key={r.id}>
                          <td>
                            <button
                              type="button"
                              className="alert-status-toggle"
                              onClick={() => void toggleRule(r)}
                              title="Activar o desactivar esta alerta"
                            >
                              <span className={`status-led ${r.enabled ? 'moving' : 'idle'}`} />
                              <span>{r.enabled ? 'Activa' : 'Pausada'}</span>
                            </button>
                          </td>
                          <td>
                            <strong>{r.name || meta?.defaultName || r.type}</strong>
                          </td>
                          <td>
                            <span className="badge badge-blue">{meta?.label || r.type}</span>
                          </td>
                          <td>
                            {r.deviceName || `ID ${r.deviceId}`}
                            {r.devicePlate ? (
                              <span className="text-muted"> · {r.devicePlate}</span>
                            ) : null}
                          </td>
                          <td>
                            {r.thresholdValue !== null
                              ? `${r.thresholdValue} ${
                                  meta?.thresholdLabel?.match(/\(([^)]+)\)/)?.[1] || ''
                                }`
                              : '-'}
                          </td>
                          <td>
                            <div className="flex-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                onClick={() => void handleTestAlert(r)}
                                title="Probar alerta enviando un evento de prueba"
                              >
                                <Zap size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                onClick={() => void handleEditThreshold(r)}
                                title="Editar nombre o umbral"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                onClick={() => void handleDeleteRule(r)}
                                title="Eliminar alerta"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* PESTAÑA 2: EVENTOS (Historial filtrable por chips estilo TrackeraX) */}
      {subTab === 'events' && (
        <div className="card">
          <div className="flex-between mb-12">
            <div className="search-box" style={{ minWidth: 260, maxWidth: 340 }}>
              <Search size={14} />
              <input
                placeholder="Buscar evento, mensaje o moto..."
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setEventFilter('all');
                setEventSearch('');
              }}
            >
              Mostrar todo
            </button>
          </div>

          <div className="event-chips mb-12">
            {EVENT_CHIPS.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className={`event-chip ${eventFilter === chip.key ? 'active' : ''}`}
                onClick={() => setEventFilter(chip.key)}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Dispositivo</th>
                  <th>Tipo</th>
                  <th>Mensaje</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-muted" style={{ textAlign: 'center', padding: 24 }}>
                      No hay eventos registrados para el filtro seleccionado.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((n) => (
                    <tr
                      key={n.id}
                      style={{
                        background: n.isRead ? 'transparent' : 'rgba(59, 130, 246, 0.06)',
                      }}
                    >
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>
                        {formatDateTime(n.createdAt, dateFormat, clockFormat)}
                      </td>
                      <td>
                        <strong>{n.deviceName || `ID ${n.deviceId}`}</strong>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            n.severity === 'critical'
                              ? 'badge-red'
                              : n.severity === 'warning'
                              ? 'badge-amber'
                              : 'badge-green'
                          }`}
                        >
                          {ALARM_META[n.type as AlarmType]?.label || n.title.split('—')[0].trim()}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.83rem', maxWidth: 340 }}>{n.message}</td>
                      <td>
                        {n.isRead ? (
                          <span className="text-muted">Leída</span>
                        ) : (
                          <span className="badge badge-blue">Nueva</span>
                        )}
                      </td>
                      <td>
                        <div className="flex-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          {onLocateDevice && (
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => onLocateDevice(n.deviceId)}
                              title="Ver vehículo en el mapa"
                            >
                              <MapPin size={13} />
                            </button>
                          )}
                          {!n.isRead && (
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => void handleReadOne(n.id)}
                            >
                              Leída
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline btn-xs"
                            onClick={() => void handleDeleteNotif(n.id)}
                            title="Eliminar evento"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
