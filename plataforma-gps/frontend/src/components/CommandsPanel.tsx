import React, { useEffect, useState } from 'react';
import { Lock, Send, Terminal, Unlock, Zap } from 'lucide-react';
import { api } from '../api';
import { formatDateTime } from '../mapLayers';
import { CommandLog, Device } from '../types';

const COMMAND_TEMPLATES = [
  { label: 'Cortar Motor (GT06 / VL03)', code: 'Relay,1#', desc: 'Bloquea bomba/ignición en Concox VL03, WanWay y GL06.' },
  { label: 'Habilitar Motor (GT06 / VL03)', code: 'Relay,0#', desc: 'Restaura el encendido normal del vehículo.' },
  { label: 'Cortar Motor (Alternativo)', code: 'DYD,123456#', desc: 'Usado en algunos modelos WanWay/G109.' },
  { label: 'Habilitar Motor (Alternativo)', code: 'HFYD,123456#', desc: 'Reanuda motor en firmware alternativo DYD.' },
  { label: 'Consultar Estado', code: 'STATUS#', desc: 'Solicita estado de batería, señal GPS e ignición.' },
  { label: 'Consultar Parámetros', code: 'PARAM#', desc: 'Devuelve IMEI, IP, puerto y temporizador.' },
  { label: 'Ubicación Instantánea', code: 'WHERE#', desc: 'Pide coordenadas GPS inmediatas.' },
];

interface Props {
  devices: Device[];
  dateFormat?: 'dd-mm-yyyy' | 'yyyy-mm-dd';
  clockFormat?: '24h' | '12h';
  onDeviceUpdated: (device: Device) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const CommandsPanel: React.FC<Props> = ({
  devices,
  dateFormat = 'dd-mm-yyyy',
  clockFormat = '24h',
  onDeviceUpdated,
  onFeedback,
}) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [customCmd, setCustomCmd] = useState('STATUS#');
  const [logs, setLogs] = useState<CommandLog[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!deviceId && devices[0]) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  const loadLogs = async (id: number) => {
    if (!id) return;
    try {
      setLogs(await api.commands(id));
    } catch {
      // Silenciar error si aún no hay comandos
    }
  };

  useEffect(() => {
    if (deviceId) void loadLogs(deviceId);
  }, [deviceId]);

  const selected = devices.find((d) => d.id === deviceId);

  const runDirectAction = async (action: 'lock' | 'unlock' | 'start') => {
    if (!deviceId) return;
    setBusy(true);
    try {
      if (action === 'lock') {
        const res = await api.lockDevice(deviceId, false);
        onDeviceUpdated(res.device);
        onFeedback(res.detail, res.status === 'pending_stop' ? 'warning' : 'info');
      } else if (action === 'unlock') {
        const res = await api.unlockDevice(deviceId);
        onDeviceUpdated(res.device);
        onFeedback('Motor desbloqueado correctamente', 'info');
      } else {
        const res = await api.ignitionDevice(deviceId, 'start', false);
        onDeviceUpdated(res.device);
        onFeedback(res.detail, 'info');
      }
      await loadLogs(deviceId);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const handleSendCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceId || !customCmd.trim()) return;
    setBusy(true);
    try {
      const log = await api.sendCommand(deviceId, 'custom', customCmd.trim());
      setLogs((prev) => [log, ...prev]);
      onFeedback(`Comando "${customCmd.trim()}" enviado (${log.status})`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-scroll">
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Terminal size={21} color="#3b82f6" />
            <div>
              <h2>Enviar Comando GPRS / Plantillas</h2>
              <span className="text-muted">
                Compatible con Concox VL03, Waygo/WanWay y GL06/Gnxys (protocolo GT06)
              </span>
            </div>
          </div>
          <div style={{ minWidth: 260 }}>
            <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.plate ? `(${d.plate})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Acciones rápidas */}
        <div className="flex-row mb-12">
          <button
            type="button"
            disabled={busy || !selected}
            className="btn btn-danger btn-sm"
            onClick={() => void runDirectAction('lock')}
          >
            <Lock size={15} /> Bloquear Motor (Relay,1#)
          </button>
          <button
            type="button"
            disabled={busy || !selected}
            className="btn btn-success btn-sm"
            onClick={() => void runDirectAction('unlock')}
          >
            <Unlock size={15} /> Desbloquear Motor (Relay,0#)
          </button>
          <button
            type="button"
            disabled={busy || !selected}
            className="btn btn-control-start btn-sm"
            onClick={() => void runDirectAction('start')}
          >
            <Zap size={15} /> Encender Moto
          </button>
        </div>

        {/* Comando personalizado + plantillas */}
        <form onSubmit={handleSendCustom} className="flex-row mb-12">
          <input
            value={customCmd}
            onChange={(e) => setCustomCmd(e.target.value)}
            placeholder="Escribe el comando (ej: STATUS# o Relay,1#)"
            style={{ flex: 1, fontFamily: 'monospace' }}
          />
          <button type="submit" disabled={busy || !selected} className="btn btn-primary btn-sm">
            <Send size={14} /> Enviar comando
          </button>
        </form>

        <div className="cmd-template-grid">
          {COMMAND_TEMPLATES.map((tpl) => (
            <button
              key={tpl.code}
              type="button"
              className="cmd-template-card"
              onClick={() => setCustomCmd(tpl.code)}
            >
              <div className="flex-between" style={{ width: '100%' }}>
                <strong>{tpl.label}</strong>
                <span className="badge badge-blue">{tpl.code}</span>
              </div>
              <small className="text-muted" style={{ textAlign: 'left' }}>
                {tpl.desc}
              </small>
            </button>
          ))}
        </div>
      </div>

      {/* Historial de comandos */}
      <div className="card">
        <h3 className="mb-12">Historial de Comandos ({logs.length})</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Origen</th>
                <th>Estado</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted" style={{ textAlign: 'center', padding: 20 }}>
                    No hay comandos registrados para este vehículo.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>
                      {formatDateTime(l.createdAt, dateFormat, clockFormat)}
                    </td>
                    <td>
                      <span className="badge badge-blue">{l.commandType}</span>
                    </td>
                    <td>{l.source}</td>
                    <td>
                      <span
                        className={`badge ${
                          l.status === 'sent'
                            ? 'badge-green'
                            : l.status === 'pending_stop' || l.status === 'queued'
                            ? 'badge-amber'
                            : 'badge-red'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>{l.detail || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
