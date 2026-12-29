import React, { useEffect, useState } from 'react';
import { Clock, FlaskConical, Play, Radio, Square, Zap } from 'lucide-react';
import { api } from '../api';
import { AlarmType, Device } from '../types';

interface Props {
  devices: Device[];
  onRefreshAll: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const TestSandboxPanel: React.FC<Props> = ({ devices, onRefreshAll, onFeedback }) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [lat, setLat] = useState('4.7150');
  const [lng, setLng] = useState('-74.0750');
  const [speedKmh, setSpeedKmh] = useState('95');
  const [battery, setBattery] = useState('18');
  const [alarmType, setAlarmType] = useState<AlarmType>('sos');
  const [simDate, setSimDate] = useState('2026-12-21T04:00:00.000Z');
  const [simRunning, setSimRunning] = useState(false);
  const [output, setOutput] = useState('');

  useEffect(() => {
    if (!deviceId && devices[0]) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  useEffect(() => {
    api.simulatorStatus().then((r) => setSimRunning(r.running)).catch(() => {});
  }, []);

  const handleToggleSim = async () => {
    const res = await api.toggleSimulator(!simRunning);
    setSimRunning(res.running);
    onFeedback(res.running ? 'Simulador automático encendido' : 'Simulador automático detenido', 'info');
  };

  const handleSimPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.simulatePosition({
        deviceId,
        lat: Number(lat),
        lng: Number(lng),
        speedKmh: Number(speedKmh),
        battery: Number(battery),
        ignition: Number(speedKmh) > 0,
      });
      setOutput(JSON.stringify(res, null, 2));
      onRefreshAll();
      onFeedback(`Posición inyectada (${res.alarmsTriggered.length} alarma(s) disparada(s))`, res.alarmsTriggered.length ? 'warning' : 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleTriggerAlarm = async () => {
    try {
      const res = await api.triggerAlarm(deviceId, alarmType);
      setOutput(JSON.stringify(res, null, 2));
      onRefreshAll();
      onFeedback(`Alarma ${alarmType} enviada en vivo`, 'critical');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleRunScheduler = async () => {
    try {
      const res = await api.runScheduler(simDate);
      setOutput(JSON.stringify(res, null, 2));
      onRefreshAll();
      onFeedback(`Scheduler evaluado: ${res.actionsCount} acción(es) ejecutada(s)`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  return (
    <div className="page-scroll">
      <div className="card mb-12">
        <div className="flex-between">
          <div className="flex-row">
            <FlaskConical size={22} color="#3b82f6" />
            <div>
              <h2>Laboratorio de Pruebas (Sin GPS Físico)</h2>
              <p className="text-muted">Simula posiciones, alarmas y horarios de bloqueo para validar tu plataforma y API.</p>
            </div>
          </div>
          <button type="button" className={`btn ${simRunning ? 'btn-danger' : 'btn-success'}`} onClick={() => void handleToggleSim()}>
            {simRunning ? <><Square size={15} /> Detener simulador auto</> : <><Play size={15} /> Iniciar movimiento auto</>}
          </button>
        </div>
      </div>

      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <div className="card">
          <h3 className="flex-row mb-12"><Radio size={17} /> 1. Inyectar Posición GPS</h3>
          <form onSubmit={handleSimPosition} className="stack">
            <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.plate})</option>)}
            </select>
            <div className="flex-row">
              <div style={{ flex: 1 }}><label className="field-label">Latitud</label><input value={lat} onChange={(e) => setLat(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label className="field-label">Longitud</label><input value={lng} onChange={(e) => setLng(e.target.value)} /></div>
            </div>
            <div className="flex-row">
              <div style={{ flex: 1 }}><label className="field-label">Velocidad (km/h)</label><input value={speedKmh} onChange={(e) => setSpeedKmh(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label className="field-label">Batería (%)</label><input value={battery} onChange={(e) => setBattery(e.target.value)} /></div>
            </div>
            <button type="submit" className="btn btn-primary">Enviar posición al mapa</button>
          </form>
        </div>

        <div className="card">
          <h3 className="flex-row mb-12"><Zap size={17} /> 2. Disparar Alarma en Vivo</h3>
          <div className="stack">
            <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.plate})</option>)}
            </select>
            <select value={alarmType} onChange={(e) => setAlarmType(e.target.value as AlarmType)}>
              <option value="sos">SOS / Botón de pánico</option>
              <option value="power_cut">Corte de batería / energía</option>
              <option value="unauthorized_movement">Movimiento no autorizado</option>
              <option value="overspeed">Exceso de velocidad</option>
              <option value="geofence_exit">Salida de geocerca</option>
              <option value="low_battery">Batería baja</option>
            </select>
            <button type="button" className="btn btn-danger" onClick={() => void handleTriggerAlarm()}>Disparar notificación ahora</button>
          </div>
        </div>

        <div className="card">
          <h3 className="flex-row mb-12"><Clock size={17} /> 3. Probar Bloqueo Programado</h3>
          <div className="stack">
            <p className="text-muted">Simula una hora exacta en ISO UTC (<code>04:00Z</code> = <code>23:00</code> en Colombia).</p>
            <input value={simDate} onChange={(e) => setSimDate(e.target.value)} />
            <div className="flex-row">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setSimDate('2026-12-21T04:00:00.000Z')}>23:00 BOG</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setSimDate('2026-12-21T10:30:00.000Z')}>05:30 BOG</button>
            </div>
            <button type="button" className="btn btn-warning" onClick={() => void handleRunScheduler()}>Ejecutar Scheduler ahora</button>
          </div>
        </div>
      </div>

      {output && (
        <div className="card mt-12">
          <h4 className="mb-8">Última respuesta JSON de la API</h4>
          <pre style={{ background: '#0f172a', padding: 14, borderRadius: 8, overflowX: 'auto', fontSize: '0.8rem', color: '#bae6fd' }}>{output}</pre>
        </div>
      )}
    </div>
  );
};
