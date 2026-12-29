import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../api';
import { AlarmRule, AlarmType, AppNotification, Device } from '../types';

const ALARM_LABELS: Record<AlarmType, string> = {
  overspeed: 'Exceso de velocidad',
  geofence_exit: 'Salida de geocerca',
  unauthorized_movement: 'Movimiento no autorizado (moto bloqueada)',
  low_battery: 'Batería baja del GPS',
  power_cut: 'Corte de energía / desconexión',
  sos: 'Botón de pánico SOS',
  ignition_on: 'Encendido de ignición',
};

interface Props {
  devices: Device[];
  notifications: AppNotification[];
  onRefreshNotifications: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const AlarmsPanel: React.FC<Props> = ({
  devices,
  notifications,
  onRefreshNotifications,
  onFeedback,
}) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [rules, setRules] = useState<AlarmRule[]>([]);

  useEffect(() => {
    if (!deviceId && devices[0]) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  const loadRules = async (id: number) => {
    if (!id) return;
    try {
      setRules(await api.alarms(id));
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    if (deviceId) void loadRules(deviceId);
  }, [deviceId]);

  const toggleRule = async (r: AlarmRule) => {
    await api.updateAlarm(deviceId, r.id, { enabled: !r.enabled });
    await loadRules(deviceId);
  };

  const handleReadAll = async () => {
    await api.markAllNotificationsRead();
    onRefreshNotifications();
    onFeedback('Todas las notificaciones marcadas como leídas', 'info');
  };

  const handleReadOne = async (id: number) => {
    await api.markNotificationRead(id);
    onRefreshNotifications();
  };

  const handleDeleteNotif = async (id: number) => {
    await api.deleteNotification(id);
    onRefreshNotifications();
  };

  return (
    <div className="page-scroll">
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <ShieldAlert size={20} color="#f59e0b" />
            <h2>Reglas de Alarma por Dispositivo</h2>
          </div>
          <div style={{ minWidth: 230 }}>
            <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.plate ? `(${d.plate})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-grid">
          {rules.map((r) => (
            <div key={r.id} className="card" style={{ padding: 12, background: '#0f172a' }}>
              <div className="flex-between">
                <strong style={{ fontSize: '0.88rem' }}>{ALARM_LABELS[r.type] || r.type}</strong>
                <button
                  type="button"
                  className={`badge ${r.enabled ? 'badge-green' : 'badge-amber'}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => void toggleRule(r)}
                >
                  {r.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
              {r.thresholdValue !== null && (
                <p className="text-muted mt-8">Umbral actual: <strong>{r.thresholdValue}</strong></p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Bell size={20} color="#3b82f6" />
            <h2>Bandeja de Notificaciones ({notifications.length})</h2>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleReadAll()}>
            <CheckCheck size={14} /> Marcar todas leídas
          </button>
        </div>

        <div className="stack">
          {notifications.length === 0 ? (
            <p className="text-muted">No tienes notificaciones todavía.</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className="card"
                style={{
                  padding: 12,
                  background: n.isRead ? '#0f172a' : 'rgba(59, 130, 246, 0.08)',
                  borderLeft: `4px solid ${
                    n.severity === 'critical' ? '#ef4444' : n.severity === 'warning' ? '#f59e0b' : '#10b981'
                  }`,
                }}
              >
                <div className="flex-between">
                  <div>
                    <strong>{n.title}</strong>
                    <div className="text-muted">{new Date(n.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="flex-row">
                    {!n.isRead && (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleReadOne(n.id)}>
                        Leída
                      </button>
                    )}
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleDeleteNotif(n.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <p className="mt-8" style={{ fontSize: '0.86rem' }}>{n.message}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
