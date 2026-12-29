import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Device, RoutePoint } from '../types';

type BaseLayerKey = 'dark' | 'osm' | 'satellite';

const TILE_LAYERS: Record<BaseLayerKey, { url: string; label: string; attribution: string }> = {
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    label: 'Oscuro',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    label: 'Calles',
    attribution: '&copy; OpenStreetMap contributors',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    label: 'Satélite',
    attribution: '&copy; Esri',
  },
};

interface Props {
  devices: Device[];
  selectedDeviceId: number | null;
  routePoints?: RoutePoint[];
  onSelectDevice: (id: number) => void;
  onQuickToggleLock?: (device: Device) => void;
}

export const MapView: React.FC<Props> = ({
  devices,
  selectedDeviceId,
  routePoints,
  onSelectDevice,
  onQuickToggleLock,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const [layerKey, setLayerKey] = useState<BaseLayerKey>('dark');
  const didFitInitial = useRef(false);

  // Inicializar mapa Leaflet una sola vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [4.6768, -74.065],
      zoom: 12,
      zoomControl: true,
    });
    const layer = TILE_LAYERS[layerKey];
    tileRef.current = L.tileLayer(layer.url, { attribution: layer.attribution, maxZoom: 19 }).addTo(map);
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

  // Cambiar capa de mapa libre (Carto Dark / OSM / Satélite)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const cfg = TILE_LAYERS[layerKey];
    tileRef.current = L.tileLayer(cfg.url, { attribution: cfg.attribution, maxZoom: 19 }).addTo(map);
    tileRef.current.bringToBack();
  }, [layerKey]);

  // Actualizar marcadores en tiempo real
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existingIds = new Set(markersRef.current.keys());
    const coordsForBounds: L.LatLngExpression[] = [];

    for (const dev of devices) {
      if (!dev.lastPosition) continue;
      const { lat, lng, speedKmh, battery } = dev.lastPosition;
      coordsForBounds.push([lat, lng]);
      existingIds.delete(dev.id);

      const isSelected = dev.id === selectedDeviceId;
      const color = dev.engineLocked
        ? '#ef4444'
        : dev.pendingLock
        ? '#f59e0b'
        : speedKmh > 0
        ? '#10b981'
        : '#3b82f6';

      const icon = L.divIcon({
        className: 'mototrack-marker',
        html: `<div style="
          width:${isSelected ? 34 : 28}px;
          height:${isSelected ? 34 : 28}px;
          border-radius:999px;
          background:${color};
          border:3px solid ${isSelected ? '#ffffff' : '#0f172a'};
          box-shadow:0 0 14px ${color}99;
          display:flex;
          align-items:center;
          justify-content:center;
          color:#fff;
          font-size:13px;
          font-weight:800;
        ">M</div>`,
        iconSize: [isSelected ? 34 : 28, isSelected ? 34 : 28],
        iconAnchor: [isSelected ? 17 : 14, isSelected ? 17 : 14],
      });

      const popupHtml = `
        <div style="min-width:190px;color:#0f172a;font-family:sans-serif">
          <strong>${dev.name}</strong> ${dev.plate ? `(${dev.plate})` : ''}<br/>
          <small>Velocidad: <b>${speedKmh} km/h</b> | Batería: <b>${battery}%</b></small><br/>
          <small>Estado motor: <b style="color:${dev.engineLocked ? '#dc2626' : '#059669'}">${
            dev.engineLocked ? 'BLOQUEADO' : dev.pendingLock ? 'ESPERANDO FRENO' : 'ACTIVO'
          }</b></small>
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
        map.fitBounds(L.latLngBounds(coordsForBounds), { padding: [50, 50] });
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
    <div className="map-container-wrap">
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
      </div>
      <div ref={containerRef} className="leaflet-root" />
    </div>
  );
};
