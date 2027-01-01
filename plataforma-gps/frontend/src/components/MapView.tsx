import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import { Device, RoutePoint } from '../types';

type BaseLayerKey = 'dark' | 'osm' | 'satellite' | 'topo';

const TILE_LAYERS: Record<
  BaseLayerKey,
  { url: string; label: string; attribution: string; maxZoom?: number }
> = {
  dark: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    label: 'Oscuro',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    label: 'Calles',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    label: 'Satélite',
    attribution: '&copy; Esri',
    maxZoom: 19,
  },
  topo: {
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    label: 'Relieve',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface Props {
  devices: Device[];
  selectedDeviceId: number | null;
  routePoints?: RoutePoint[];
  theme?: 'dark' | 'light';
  onSelectDevice: (id: number) => void;
  onQuickToggleLock?: (device: Device) => void;
}

export const MapView: React.FC<Props> = ({
  devices,
  selectedDeviceId,
  routePoints,
  theme = 'dark',
  onSelectDevice,
  onQuickToggleLock,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const [layerKey, setLayerKey] = useState<BaseLayerKey>(theme === 'light' ? 'osm' : 'dark');
  const didFitInitial = useRef(false);

  // Sincronizar capa Oscuro / Calles con el tema global sin pisar Satélite o Relieve
  useEffect(() => {
    setLayerKey((prev) => {
      if (prev === 'satellite' || prev === 'topo') return prev;
      return theme === 'light' ? 'osm' : 'dark';
    });
  }, [theme]);

  // Inicializar mapa Leaflet una sola vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [4.6768, -74.065],
      zoom: 12,
      zoomControl: true,
    });
    const layer = TILE_LAYERS[layerKey];
    tileRef.current = L.tileLayer(layer.url, {
      attribution: layer.attribution,
      maxZoom: layer.maxZoom ?? 19,
    }).addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      markersRef.current.clear();
      overlayGroupRef.current = null;
    };
  }, []);

  // Cambiar capa de mapa 100% libre (OSM Oscuro CSS / OSM Calles / Esri Satélite / OpenTopoMap)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const cfg = TILE_LAYERS[layerKey];
    tileRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom ?? 19,
    }).addTo(map);
    tileRef.current.bringToBack();
  }, [layerKey]);

  const handleFitFleet = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords: L.LatLngExpression[] = [];
    for (const d of devices) {
      if (d.lastPosition) coords.push([d.lastPosition.lat, d.lastPosition.lng]);
    }
    if (coords.length === 1) {
      map.setView(coords[0], 15, { animate: true });
    } else if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [55, 55], animate: true });
    }
  }, [devices]);

  // Actualizar marcadores 2027 en tiempo real con placa visible
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existingIds = new Set(markersRef.current.keys());
    const coordsForBounds: L.LatLngExpression[] = [];

    for (const dev of devices) {
      if (!dev.lastPosition) continue;
      const { lat, lng, speedKmh, battery, ignition } = dev.lastPosition;
      coordsForBounds.push([lat, lng]);
      existingIds.delete(dev.id);

      const isSelected = dev.id === selectedDeviceId;
      const isMoving = !dev.engineLocked && !dev.pendingLock && speedKmh > 0;
      const color = dev.engineLocked
        ? '#ef4444'
        : dev.pendingLock
        ? '#f59e0b'
        : speedKmh > 0
        ? '#10b981'
        : '#3b82f6';
      const label = escapeHtml(dev.plate || dev.name);

      const icon = L.divIcon({
        className: 'mototrack-marker',
        html: `
          <div class="mt-pin-wrap ${isSelected ? 'selected' : ''}">
            ${isMoving || isSelected ? `<span class="mt-pin-ring" style="border-color:${color}"></span>` : ''}
            <div class="mt-pin-core" style="background:${color};box-shadow:0 6px 16px ${color}88">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="5.5" cy="17.5" r="3.5"/>
                <circle cx="18.5" cy="17.5" r="3.5"/>
                <path d="M15 6h3l2 5h-5"/>
                <path d="M5.5 17.5 9 11h6l3.5 6.5"/>
                <path d="M9 11 7.5 8H5"/>
              </svg>
            </div>
            <span class="mt-pin-label">${label}</span>
          </div>
        `,
        iconSize: [96, 56],
        iconAnchor: [48, 20],
      });

      const statusText = dev.engineLocked
        ? 'BLOQUEADO'
        : dev.pendingLock
        ? 'ESPERANDO FRENO'
        : 'ACTIVO';

      const popupHtml = `
        <div style="min-width:200px;color:#0f172a;font-family:system-ui,sans-serif;line-height:1.45">
          <div style="font-weight:700;font-size:0.95rem">${escapeHtml(dev.name)} ${
            dev.plate ? `<span style="color:#2563eb">(${escapeHtml(dev.plate)})</span>` : ''
          }</div>
          ${dev.companyName ? `<div style="font-size:0.75rem;color:#7e22ce;font-weight:600">${escapeHtml(dev.companyName)}</div>` : ''}
          <div style="font-size:0.8rem;margin-top:4px;color:#334155">
            Velocidad: <b>${speedKmh} km/h</b> · Batería: <b>${battery}%</b><br/>
            Ignición: <b>${ignition ? 'ENCENDIDA' : 'APAGADA'}</b> · Motor:
            <b style="color:${dev.engineLocked ? '#dc2626' : dev.pendingLock ? '#d97706' : '#059669'}">${statusText}</b>
          </div>
        </div>
      `;

      const current = markersRef.current.get(dev.id);
      if (current) {
        current.setLatLng([lat, lng]);
        current.setIcon(icon);
        current.setPopupContent(popupHtml);
      } else {
        const marker = L.marker([lat, lng], { icon }).addTo(map).bindPopup(popupHtml);
        marker.on('click', () => onSelectDevice(dev.id));
        markersRef.current.set(dev.id, marker);
      }
    }

    // Remover marcadores de dispositivos eliminados
    for (const staleId of existingIds) {
      const m = markersRef.current.get(staleId);
      if (m) {
        map.removeLayer(m);
        markersRef.current.delete(staleId);
      }
    }

    if (!didFitInitial.current && coordsForBounds.length > 0) {
      didFitInitial.current = true;
      if (coordsForBounds.length === 1) {
        map.setView(coordsForBounds[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(coordsForBounds), { padding: [55, 55] });
      }
    }
  }, [devices, selectedDeviceId, onSelectDevice, onQuickToggleLock]);

  // Centrar al seleccionar dispositivo + dibujar geocerca y ruta histórica
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    const selected = devices.find((d) => d.id === selectedDeviceId);
    if (selected?.geofence) {
      L.circle([selected.geofence.lat, selected.geofence.lng], {
        radius: selected.geofence.radiusMeters,
        color: '#3b82f6',
        weight: 2,
        fillColor: '#3b82f6',
        fillOpacity: 0.08,
        dashArray: '6 6',
      }).addTo(group);
    }

    if (routePoints && routePoints.length > 1) {
      const latLngs: L.LatLngExpression[] = routePoints.map((p) => [p.lat, p.lng]);
      const line = L.polyline(latLngs, { color: '#38bdf8', weight: 4, opacity: 0.9 }).addTo(group);
      L.circleMarker(latLngs[0], { radius: 7, color: '#fff', fillColor: '#10b981', fillOpacity: 1 })
        .bindTooltip('Inicio de ruta')
        .addTo(group);
      L.circleMarker(latLngs[latLngs.length - 1], { radius: 7, color: '#fff', fillColor: '#ef4444', fillOpacity: 1 })
        .bindTooltip('Fin de ruta')
        .addTo(group);
      map.fitBounds(line.getBounds(), { padding: [45, 45] });
    } else if (selected?.lastPosition) {
      map.panTo([selected.lastPosition.lat, selected.lastPosition.lng], { animate: true });
    }
  }, [selectedDeviceId, routePoints, devices.length]);

  return (
    <div className={`map-container-wrap ${layerKey === 'dark' ? 'map-dark-tiles' : ''}`}>
      <div className="map-layer-switcher">
        {(Object.keys(TILE_LAYERS) as BaseLayerKey[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`btn btn-sm ${layerKey === key ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setLayerKey(key)}
          >
            {TILE_LAYERS[key].label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={handleFitFleet}
          title="Centrar todos los vehículos visibles"
        >
          <Crosshair size={14} /> Centrar flota
        </button>
      </div>
      <div ref={containerRef} className="leaflet-root" />
    </div>
  );
};
