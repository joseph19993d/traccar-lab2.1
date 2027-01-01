import React, { useEffect, useRef, useState } from 'react';
import {
  Battery,
  Building2,
  Camera,
  Crosshair,
  ExternalLink,
  Gauge,
  Lock,
  MapPin,
  Power,
  Save,
  Share2,
  Trash2,
  Unlock,
  User,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { CommandLog, Device, VehicleIconKey } from '../types';
import {
  ICON_COLOR_SWATCHES,
  VEHICLE_ICON_LIST,
  compressImageToDataUrl,
  getVehicleIcon,
} from '../vehicleIcons';

interface Props {
  device: Device;
  inModal?: boolean;
  onClose: () => void;
  onUpdated: (device: Device) => void;
  onDeleted: (deviceId: number) => void;
  onStartGeofencePick?: (device: Device) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const DeviceDetailDrawer: React.FC<Props> = ({
  device,
  inModal = false,
  onClose,
  onUpdated,
  onDeleted,
  onStartGeofencePick,
  onFeedback,
}) => {
  const [name, setName] = useState(device.name);
  const [plate, setPlate] = useState(device.plate || '');
  const [brand, setBrand] = useState(device.brand || '');
  const [model, setModel] = useState(device.model || '');
  const [iconKey, setIconKey] = useState<VehicleIconKey>(
    getVehicleIcon(device.iconKey, device.vehicleType).key
  );
  const [iconColor, setIconColor] = useState<string | null>(device.iconColor ?? null);
  const [photoData, setPhotoData] = useState<string | null>(device.photoData ?? null);
  const [speedLimit, setSpeedLimit] = useState(String(device.speedLimitKmh));
  const [geoLat, setGeoLat] = useState(device.geofence ? String(device.geofence.lat) : '');
  const [geoLng, setGeoLng] = useState(device.geofence ? String(device.geofence.lng) : '');
  const [geoRadius, setGeoRadius] = useState(device.geofence ? String(device.geofence.radiusMeters) : '3000');
  const [commands, setCommands] = useState<CommandLog[]>([]);
  const [busy, setBusy] = useState(false);
  const photoFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(device.name);
    setPlate(device.plate || '');
    setBrand(device.brand || '');
    setModel(device.model || '');
    setIconKey(getVehicleIcon(device.iconKey, device.vehicleType).key);
    setIconColor(device.iconColor ?? null);
    setPhotoData(device.photoData ?? null);
    setSpeedLimit(String(device.speedLimitKmh));
    setGeoLat(device.geofence ? String(device.geofence.lat) : '');
    setGeoLng(device.geofence ? String(device.geofence.lng) : '');
    setGeoRadius(device.geofence ? String(device.geofence.radiusMeters) : '3000');
    api.commands(device.id).then(setCommands).catch(() => {});
  }, [device]);

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 160);
      setPhotoData(compressed);
      onFeedback('Foto del vehículo lista (comprimida). Pulsa "Guardar cambios".', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const hasGeo = geoLat.trim() !== '' && geoLng.trim() !== '' && Number(geoRadius) >= 50;
      const iconMeta = getVehicleIcon(iconKey, device.vehicleType);
      const updated = await api.updateDevice(device.id, {
        name: name.trim(),
        plate: plate.trim() || null,
        brand: brand.trim() || null,
        model: model.trim() || null,
        vehicleType: iconMeta.vehicleType,
        iconKey,
        iconColor,
        photoData,
        speedLimitKmh: Number(speedLimit) || 80,
        geofence: hasGeo
          ? { lat: Number(geoLat), lng: Number(geoLng), radiusMeters: Number(geoRadius) }
          : null,
      });
      onUpdated(updated);
      onFeedback('Vehículo actualizado correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const handleLock = async (forceImmediate = false) => {
    setBusy(true);
    try {
      const res = await api.lockDevice(device.id, forceImmediate);
      onUpdated(res.device);
      api.commands(device.id).then(setCommands).catch(() => {});
      onFeedback(res.detail, res.status === 'pending_stop' ? 'warning' : 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    setBusy(true);
    try {
      const res = await api.unlockDevice(device.id);
      onUpdated(res.device);
      api.commands(device.id).then(setCommands).catch(() => {});
      onFeedback('Motor desbloqueado correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const handleIgnition = async (action: 'start' | 'stop', forceImmediate = false) => {
    setBusy(true);
    try {
      const res = await api.ignitionDevice(device.id, action, forceImmediate);
      onUpdated(res.device);
      api.commands(device.id).then(setCommands).catch(() => {});
      onFeedback(
        res.detail,
        res.status === 'pending_stop' ? 'warning' : action === 'start' ? 'info' : 'warning'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`¿Eliminar permanentemente "${device.name}"?`)) return;
    setBusy(true);
    try {
      await api.deleteDevice(device.id);
      onDeleted(device.id);
      onFeedback('Vehículo eliminado', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  const pos = device.lastPosition;

  return (
    <aside className={`drawer ${inModal ? 'drawer-modal' : ''}`}>
      {!inModal && (
        <div className="flex-between">
          <div>
            <h3 style={{ fontSize: '1.08rem' }}>{device.name}</h3>
            <span className="text-muted">IMEI: {device.uniqueId}</span>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} title="Cerrar panel">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Etiquetas de Empresa y Dueño */}
      <div className="flex-row">
        {inModal && <span className="text-muted" style={{ fontSize: '0.8rem' }}>IMEI: {device.uniqueId}</span>}
        {device.companyName && (
          <span className="badge badge-company">
            <Building2 size={12} /> {device.companyName}
          </span>
        )}
        {device.ownerName && (
          <span className="badge badge-blue">
            <User size={12} /> {device.ownerName}
          </span>
        )}
        {device.isExpired ? (
          <span className="badge badge-red">SUSCRIPCIÓN VENCIDA</span>
        ) : device.expiresAt ? (
          <span className="badge badge-green">
            {device.planName || 'Plan'} · vence {new Date(device.expiresAt).toLocaleDateString('es-CO')}
          </span>
        ) : null}
      </div>

      {/* Panel de Control de Motor y Encendido Remoto */}
      <div className="card" style={{ padding: 14 }}>
        <div className="flex-between mb-8">
          <strong style={{ fontSize: '0.88rem' }}>Control de Motor y Encendido</strong>
          {device.engineLocked ? (
            <span className="badge badge-red">
              <span className="status-led locked" /> MOTOR BLOQUEADO
            </span>
          ) : device.pendingLock ? (
            <span className="badge badge-amber">
              <span className="status-led pending" /> EN ESPERA
            </span>
          ) : (
            <span className="badge badge-green">
              <span className="status-led moving" /> MOTOR HABILITADO
            </span>
          )}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          {/* Botón 1: Bloqueo / Desbloqueo de motor */}
          <div className="flex-row">
            {device.engineLocked ? (
              <button
                type="button"
                disabled={busy}
                className="btn btn-success"
                style={{ flex: 1 }}
                onClick={() => void handleUnlock()}
              >
                <Unlock size={16} /> Desbloquear Motor
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  className="btn btn-danger"
                  style={{ flex: 1 }}
                  onClick={() => void handleLock(false)}
                >
                  <Lock size={16} /> Bloquear Motor
                </button>
                {pos && pos.speedKmh > 20 && (
                  <button
                    type="button"
                    disabled={busy}
                    className="btn btn-warning btn-sm"
                    onClick={() => void handleLock(true)}
                    title="Cortar de inmediato ignorando el límite de velocidad segura"
                  >
                    Forzar
                  </button>
                )}
              </>
            )}
          </div>

          {/* Botón 2: Encendido / Apagado remoto de la moto */}
          <div className="flex-row">
            <button
              type="button"
              disabled={busy}
              className="btn btn-control-start"
              style={{ flex: 1 }}
              onClick={() => void handleIgnition('start')}
            >
              <Zap size={16} /> Encender Moto
            </button>
            <button
              type="button"
              disabled={busy}
              className="btn btn-control-lock"
              style={{ flex: 1 }}
              onClick={() => void handleIgnition('stop', false)}
            >
              <Power size={16} /> Apagar Moto
            </button>
          </div>
        </div>

        {pos && (
          <div className="stack mt-12" style={{ gap: 6, fontSize: '0.83rem' }}>
            <div className="flex-row">
              <Gauge size={14} /> Velocidad: <strong>{pos.speedKmh} km/h</strong> · Ignición:{' '}
              <strong style={{ color: pos.ignition ? 'var(--success)' : 'var(--muted)' }}>
                {pos.ignition ? 'ENCENDIDA' : 'APAGADA'}
              </strong>
            </div>
            <div className="flex-row">
              <Battery size={14} /> Batería GPS: <strong>{pos.battery}%</strong>
            </div>
            <div className="flex-row">
              <MapPin size={14} /> <span>{pos.address || `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`}</span>
            </div>
            <div className="flex-row" style={{ marginTop: 4 }}>
              <a
                href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-xs"
              >
                <ExternalLink size={12} /> Google Maps
              </a>
              <a
                href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${pos.lat},${pos.lng}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-xs"
              >
                <MapPin size={12} /> Street View
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Ubicación actual de ${device.name}${device.plate ? ` (${device.plate})` : ''}: https://www.google.com/maps?q=${pos.lat},${pos.lng}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-xs"
              >
                <Share2 size={12} /> WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Formulario Editar Dispositivo, Icono, Foto y Geocerca */}
      <form onSubmit={handleSave} className="stack">
        <h4 style={{ fontSize: '0.9rem' }}>Personalización visual (ícono, color y foto)</h4>

        <div className="avatar-upload-row" style={{ padding: '8px 10px' }}>
          <div className="avatar-circle" style={{ background: iconColor || 'var(--primary)' }}>
            {photoData ? (
              <img src={photoData} alt={device.name} />
            ) : (
              <span
                className="icon-svg-inline"
                dangerouslySetInnerHTML={{
                  __html: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${getVehicleIcon(iconKey, device.vehicleType).svgInner}</svg>`,
                }}
              />
            )}
          </div>
          <div className="stack" style={{ gap: 5 }}>
            <strong style={{ fontSize: '0.82rem' }}>Foto del vehículo (opcional)</strong>
            <div className="flex-row">
              <input
                ref={photoFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => void handlePhotoFile(e)}
              />
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => photoFileRef.current?.click()}
              >
                <Camera size={12} /> Subir foto
              </button>
              {photoData && (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => setPhotoData(null)}
                >
                  <Trash2 size={12} /> Quitar
                </button>
              )}
            </div>
          </div>
        </div>

        <label className="field-label" style={{ marginBottom: 0 }}>
          Tipo de ícono (motos y carros)
        </label>
        <div className="icon-picker-grid">
          {VEHICLE_ICON_LIST.map((item) => {
            const active = iconKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`icon-picker-btn ${active ? 'active' : ''}`}
                onClick={() => setIconKey(item.key)}
                title={item.label}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: item.svgInner }}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <label className="field-label" style={{ marginBottom: 0 }}>
          Color del marcador en el mapa
        </label>
        <div className="color-swatch-row">
          {ICON_COLOR_SWATCHES.map((sw) => {
            const active = iconColor === sw.value;
            return (
              <button
                key={sw.label}
                type="button"
                className={`color-swatch-btn ${active ? 'active' : ''}`}
                style={{ background: sw.preview }}
                onClick={() => setIconColor(sw.value)}
                title={sw.label}
                aria-label={sw.label}
              />
            );
          })}
        </div>

        <h4 style={{ fontSize: '0.9rem', marginTop: 4 }}>Editar información y geocerca</h4>
        <div>
          <label className="field-label">Nombre del vehículo / moto</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="flex-row">
          <div style={{ flex: 1 }}>
            <label className="field-label">Placa</label>
            <input value={plate} onChange={(e) => setPlate(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label className="field-label">Límite vel. (km/h)</label>
            <input type="number" value={speedLimit} onChange={(e) => setSpeedLimit(e.target.value)} min={10} max={250} />
          </div>
        </div>
        <div className="flex-row">
          <div style={{ flex: 1 }}>
            <label className="field-label">Marca</label>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label className="field-label">Modelo</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
        </div>

        <div className="flex-between mt-8">
          <label className="field-label" style={{ margin: 0 }}>Geocerca circular</label>
          <div className="flex-row" style={{ gap: 6 }}>
            {onStartGeofencePick && (
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={() => onStartGeofencePick(device)}
              >
                <Crosshair size={12} /> Elegir en el mapa
              </button>
            )}
            {pos && (
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => {
                  setGeoLat(String(pos.lat));
                  setGeoLng(String(pos.lng));
                }}
              >
                Usar posición actual
              </button>
            )}
          </div>
        </div>
        <div className="flex-row">
          <div style={{ flex: 1 }}>
            <input type="number" step="any" placeholder="Lat" value={geoLat} onChange={(e) => setGeoLat(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <input type="number" step="any" placeholder="Lng" value={geoLng} onChange={(e) => setGeoLng(e.target.value)} />
          </div>
          <div style={{ width: 92 }}>
            <input type="number" placeholder="Radio m" value={geoRadius} onChange={(e) => setGeoRadius(e.target.value)} />
          </div>
        </div>

        <div className="flex-row mt-8">
          <button type="submit" disabled={busy} className="btn btn-primary" style={{ flex: 1 }}>
            <Save size={15} /> Guardar cambios
          </button>
          <button type="button" disabled={busy} className="btn btn-outline" onClick={() => void handleDelete()} title="Eliminar">
            <Trash2 size={15} />
          </button>
        </div>
      </form>

      {/* Historial de comandos */}
      <div>
        <h4 style={{ fontSize: '0.88rem' }} className="mb-8">Últimos comandos ejecutados</h4>
        <div className="stack" style={{ gap: 6 }}>
          {commands.length === 0 ? (
            <p className="text-muted">Sin comandos registrados todavía.</p>
          ) : (
            commands.slice(0, 6).map((c) => (
              <div key={c.id} className="card" style={{ padding: 10, fontSize: '0.78rem' }}>
                <div className="flex-between">
                  <strong>{c.commandType}</strong>
                  <span
                    className={`badge ${
                      c.status === 'failed'
                        ? 'badge-red'
                        : c.status === 'pending_stop'
                        ? 'badge-amber'
                        : 'badge-green'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-muted mt-8" style={{ fontSize: '0.75rem' }}>{c.detail}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
