import React, { useEffect, useState } from 'react';
import { Download, Map, Route } from 'lucide-react';
import { api } from '../api';
import { MapLayerKey, formatSpeed } from '../mapLayers';
import { Device, RouteResponse } from '../types';
import { MapView } from './MapView';

interface Props {
  devices: Device[];
  mapLayer?: MapLayerKey;
  onChangeMapLayer?: (layer: MapLayerKey) => void;
  speedUnit?: 'kmh' | 'mph';
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const RoutesPanel: React.FC<Props> = ({
  devices,
  mapLayer,
  onChangeMapLayer,
  speedUnit = 'kmh',
  onFeedback,
}) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [colorBySpeed, setColorBySpeed] = useState(true);
  const [stopMinSeconds, setStopMinSeconds] = useState(180);
  const [routeData, setRouteData] = useState<RouteResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!deviceId && devices[0]) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  const loadRoute = async (targetId: number) => {
    if (!targetId) return;
    setLoading(true);
    try {
      const fromIso = from ? new Date(from).toISOString() : undefined;
      const toIso = to ? new Date(to).toISOString() : undefined;
      const data = await api.route(targetId, fromIso, toIso);
      setRouteData(data);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (deviceId) void loadRoute(deviceId);
  }, [deviceId]);

  const handleExport = async (format: 'gpx' | 'kml' | 'csv' | 'geojson') => {
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;
    try {
      const fromIso = from ? new Date(from).toISOString() : undefined;
      const toIso = to ? new Date(to).toISOString() : undefined;
      await api.downloadRoute(dev.id, format, dev.plate || dev.name, fromIso, toIso);
      onFeedback(`Ruta descargada en formato ${format.toUpperCase()}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const selectedDevice = devices.find((d) => d.id === deviceId);

  return (
    <div className="page-scroll">
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Route size={20} color="#3b82f6" />
            <h2>Historial y Descarga de Rutas</h2>
          </div>
          <div className="flex-row">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleExport('gpx')}>
              <Download size={14} /> GPX
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleExport('kml')}>
              <Download size={14} /> KML
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleExport('csv')}>
              <Download size={14} /> CSV (Excel)
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleExport('geojson')}>
              <Download size={14} /> GeoJSON
            </button>
          </div>
        </div>

        <div className="form-grid mb-12">
          <div>
            <label className="field-label">Seleccionar moto / dispositivo</label>
            <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.plate ? `(${d.plate})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Desde (opcional)</label>
            <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Hasta (opcional)</label>
            <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Detección de paradas</label>
            <select
              value={stopMinSeconds}
              onChange={(e) => setStopMinSeconds(Number(e.target.value))}
            >
              <option value={10}>&gt; 10 segundos</option>
              <option value={60}>&gt; 1 minuto</option>
              <option value={180}>&gt; 3 minutos</option>
              <option value={300}>&gt; 5 minutos</option>
              <option value={600}>&gt; 10 minutos</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="button"
              disabled={loading}
              className="btn btn-primary btn-block"
              onClick={() => void loadRoute(deviceId)}
            >
              <Map size={15} /> {loading ? 'Cargando...' : 'Mostrar historial'}
            </button>
          </div>
        </div>

        <div className="flex-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
          <label className="flex-row" style={{ cursor: 'pointer', fontSize: '0.86rem' }}>
            <input
              type="checkbox"
              checked={colorBySpeed}
              onChange={(e) => setColorBySpeed(e.target.checked)}
              style={{ width: 17, height: 17, accentColor: 'var(--primary)' }}
            />
            <strong>Colorear por velocidad</strong>
          </label>
          {colorBySpeed && (
            <div className="flex-row" style={{ gap: 10, fontSize: '0.78rem' }}>
              <span className="flex-row" style={{ gap: 5 }}>
                <span className="status-dot" style={{ background: '#10b981' }} /> &lt; 40 km/h
              </span>
              <span className="flex-row" style={{ gap: 5 }}>
                <span className="status-dot" style={{ background: '#f59e0b' }} /> 40 – 70 km/h
              </span>
              <span className="flex-row" style={{ gap: 5 }}>
                <span className="status-dot" style={{ background: '#ef4444' }} /> &gt; 70 km/h
              </span>
            </div>
          )}
        </div>
      </div>

      {routeData && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <small>Distancia recorrida</small>
              <strong>{routeData.summary.distanceKm} km</strong>
            </div>
            <div className="kpi-card">
              <small>Velocidad máxima</small>
              <strong>{formatSpeed(routeData.summary.maxSpeedKmh, speedUnit)}</strong>
            </div>
            <div className="kpi-card">
              <small>Velocidad promedio</small>
              <strong>{formatSpeed(routeData.summary.avgSpeedKmh, speedUnit)}</strong>
            </div>
            <div className="kpi-card">
              <small>Puntos GPS / Duración</small>
              <strong>
                {routeData.summary.pointsCount} pts · {routeData.summary.durationMinutes} min
              </strong>
            </div>
          </div>

          <div className="card" style={{ padding: 0, height: 470, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <MapView
              devices={selectedDevice ? [selectedDevice] : []}
              selectedDeviceId={deviceId}
              routePoints={routeData.positions}
              mapLayer={mapLayer}
              onChangeMapLayer={onChangeMapLayer}
              speedUnit={speedUnit}
              colorBySpeed={colorBySpeed}
              stopMinSeconds={stopMinSeconds}
              onSelectDevice={() => {}}
            />
          </div>
        </>
      )}
    </div>
  );
};
