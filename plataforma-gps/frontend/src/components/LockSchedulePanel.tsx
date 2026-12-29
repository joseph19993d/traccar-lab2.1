import React, { useEffect, useState } from 'react';
import { Clock, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../api';
import { DayOfWeek, Device, LockSchedule } from '../types';

const ALL_DAYS: Array<{ key: DayOfWeek; label: string }> = [
  { key: 'MON', label: 'Lun' },
  { key: 'TUE', label: 'Mar' },
  { key: 'WED', label: 'Mié' },
  { key: 'THU', label: 'Jue' },
  { key: 'FRI', label: 'Vie' },
  { key: 'SAT', label: 'Sáb' },
  { key: 'SUN', label: 'Dom' },
];

interface Props {
  devices: Device[];
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const LockSchedulePanel: React.FC<Props> = ({ devices, onFeedback }) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [schedules, setSchedules] = useState<LockSchedule[]>([]);
  const [name, setName] = useState('Bloqueo Nocturno');
  const [lockTime, setLockTime] = useState('23:00');
  const [unlockTime, setUnlockTime] = useState('05:30');
  const [safeSpeed, setSafeSpeed] = useState('10');
  const [timezone, setTimezone] = useState('America/Bogota');
  const [days, setDays] = useState<DayOfWeek[]>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

  useEffect(() => {
    if (!deviceId && devices[0]) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  const loadSchedules = async (id: number) => {
    if (!id) return;
    try {
      setSchedules(await api.schedules(id));
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    if (deviceId) void loadSchedules(deviceId);
  }, [deviceId]);

  const toggleDay = (d: DayOfWeek) => {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (days.length === 0) {
      onFeedback('Selecciona al menos un día de la semana.', 'warning');
      return;
    }
    try {
      await api.createSchedule(deviceId, {
        name: name.trim(),
        lockTime,
        unlockTime: unlockTime || null,
        daysOfWeek: days,
        timezone,
        safeMaxSpeedKmh: Number(safeSpeed) || 10,
        enabled: true,
      });
      await loadSchedules(deviceId);
      onFeedback('Horario de bloqueo programado creado', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleToggle = async (s: LockSchedule) => {
    await api.updateSchedule(deviceId, s.id, { enabled: !s.enabled });
    await loadSchedules(deviceId);
  };

  const handleDelete = async (s: LockSchedule) => {
    await api.deleteSchedule(deviceId, s.id);
    await loadSchedules(deviceId);
    onFeedback('Horario eliminado', 'warning');
  };

  return (
    <div className="page-scroll">
      <div className="alert-box alert-warn flex-row">
        <ShieldAlert size={18} />
        <span>
          <strong>Validación de seguridad vial activa:</strong> Si a la hora programada la moto supera la velocidad segura (ej. 10 km/h), el sistema <strong>NO corta el motor de golpe</strong>; activa <em>Bloqueo en Espera (pending_lock)</em> y lo ejecuta automáticamente en cuanto la moto se detenga.
        </span>
      </div>

      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Clock size={20} color="#3b82f6" />
            <h2>Programar Bloqueo / Desbloqueo por Hora</h2>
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

        <form onSubmit={handleCreate} className="stack">
          <div className="form-grid">
            <div>
              <label className="field-label">Nombre del horario</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">Hora de bloqueo</label>
              <input type="time" value={lockTime} onChange={(e) => setLockTime(e.target.value)} required />
            </div>
            <div>
              <label className="field-label">Hora de desbloqueo (opcional)</label>
              <input type="time" value={unlockTime} onChange={(e) => setUnlockTime(e.target.value)} />
            </div>
            <div>
              <label className="field-label">Velocidad segura máx. (km/h)</label>
              <input type="number" value={safeSpeed} onChange={(e) => setSafeSpeed(e.target.value)} min={0} max={40} />
            </div>
            <div>
              <label className="field-label">Zona horaria</label>
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="field-label">Días activos</label>
            <div className="days-picker">
              {ALL_DAYS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  className={`day-chip ${days.includes(d.key) ? 'active' : ''}`}
                  onClick={() => toggleDay(d.key)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Guardar horario automático
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <h3 className="mb-12">Horarios configurados para esta moto</h3>
        {schedules.length === 0 ? (
          <p className="text-muted">No hay horarios programados para este dispositivo.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Bloqueo → Desbloqueo</th>
                  <th>Días</th>
                  <th>Vel. Segura</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong><div className="text-muted">{s.timezone}</div></td>
                    <td><code>{s.lockTime}</code> → <code>{s.unlockTime || 'Manual'}</code></td>
                    <td>{s.daysOfWeek.join(', ')}</td>
                    <td>≤ {s.safeMaxSpeedKmh} km/h</td>
                    <td>
                      <button type="button" className={`badge ${s.enabled ? 'badge-green' : 'badge-amber'}`} style={{ cursor: 'pointer' }} onClick={() => void handleToggle(s)}>
                        {s.enabled ? 'ACTIVO' : 'PAUSADO'}
                      </button>
                    </td>
                    <td>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleDelete(s)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
