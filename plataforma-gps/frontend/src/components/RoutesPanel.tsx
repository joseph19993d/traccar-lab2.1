import React, { useEffect, useState } from 'react';
import { Download, Map, Route } from 'lucide-react';
import { api } from '../api';
import { MapLayerKey } from '../mapLayers';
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
  speedUnit,
  onFeedback,
}) => {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id || 0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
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

        <div className="form-grid">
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
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" disabled={loading} className="btn btn-primary btn-block" onClick={() => void loadRoute(deviceId)}>
              <Map size={15} /> {loading ? 'Cargando...' : 'Consultar ruta'}
            </button>
          </div>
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
              <strong>{routeData.summary.maxSpeedKmh} km/h</strong>
            </div>
            <div className="kpi-card">
              <small>Velocidad promedio</small>
              <strong>{routeData.summary.avgSpeedKmh} km/h</strong>
            </div>
            <div className="kpi-card">
              <small>Puntos GPS / Duración</small>
              <strong>{routeData.summary.pointsCount} pts · {routeData.summary.durationMinutes} min</strong>
            </div>
          </div>

          <div className="card" style={{ padding: 0, height: 460, overflow: 'hidden' }}>
            <MapView
              devices={selectedDevice ? [selectedDevice] : []}
              selectedDeviceId={deviceId}
              routePoints={routeData.positions}
              mapLayer={mapLayer}
              onChangeMapLayer={onChangeMapLayer}
              speedUnit={speedUnit}
              onSelectDevice={() => {}}
            />
          </div>
        </>
      )}
    </div>
  );
};
