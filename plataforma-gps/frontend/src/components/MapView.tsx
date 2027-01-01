import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BarChart3, Check, CircleDot, Crosshair, Layers, Minus, Plus, Route, Tag } from 'lucide-react';
import { MAP_LAYERS, MAP_LAYER_LIST, MapLayerKey, formatSpeed } from '../mapLayers';
import { Device, RoutePoint } from '../types';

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
  liveTrails?: Record<number, RoutePoint[]>;
  mapLayer?: MapLayerKey;
  onChangeMapLayer?: (layer: MapLayerKey) => void;
  showLabels?: boolean;
  showGeofences?: boolean;
  showLiveTrail?: boolean;
  showStatusWidget?: boolean;
  autoFollow?: boolean;
  speedUnit?: 'kmh' | 'mph';
  colorBySpeed?: boolean;
  stopMinSeconds?: number;
  leftOffsetPx?: number;
  rightOffsetPx?: number;
  onSelectDevice: (id: number) => void;
  onQuickToggleLock?: (device: Device) => void;
  onToggleLabels?: () => void;
  onToggleGeofences?: () => void;
  onToggleLiveTrail?: () => void;
  onToggleStatusWidget?: () => void;
}

function segmentColorBySpeed(speedKmh: number): string {
  if (speedKmh > 70) return '#ef4444';
  if (speedKmh >= 40) return '#f59e0b';
  return '#10b981';
}

function formatStopDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}h ${rem}m`;
}

export const MapView: React.FC<Props> = ({
  devices,
  selectedDeviceId,
  routePoints,
  liveTrails,
  mapLayer,
  onChangeMapLayer,
  showLabels = true,
  showGeofences = true,
  showLiveTrail = true,
  showStatusWidget = false,
  autoFollow = true,
  speedUnit = 'kmh',
  colorBySpeed = true,
  stopMinSeconds = 180,
  leftOffsetPx = 370,
  rightOffsetPx = 80,
  onSelectDevice,
  onQuickToggleLock,
  onToggleLabels,
  onToggleGeofences,
  onToggleLiveTrail,
  onToggleStatusWidget,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const layersWrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const liveTrailGroupRef = useRef<L.LayerGroup | null>(null);
  const [localLayer, setLocalLayer] = useState<MapLayerKey>('google_hybrid');
  const [layersOpen, setLayersOpen] = useState(false);
  const didFitInitial = useRef(false);

  const activeLayer: MapLayerKey = mapLayer && mapLayer in MAP_LAYERS ? mapLayer : localLayer;
  const activeConfig = MAP_LAYERS[activeLayer];

  const handleSelectLayer = (next: MapLayerKey) => {
    if (onChangeMapLayer) {
      onChangeMapLayer(next);
    } else {
      setLocalLayer(next);
    }
    setLayersOpen(false);
  };

  // Cerrar popover de capas al hacer clic fuera o presionar Escape
  useEffect(() => {
    if (!layersOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (layersWrapRef.current && !layersWrapRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLayersOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [layersOpen]);

  // Inicializar mapa Leaflet una sola vez (zoomControl desactivado para barra flotante derecha)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [4.6768, -74.065],
      zoom: 12,
      zoomControl: false,
    });
    const cfg = MAP_LAYERS[activeLayer];
    const opts: L.TileLayerOptions = {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom ?? 19,
    };
    if (cfg.subdomains) opts.subdomains = cfg.subdomains;
    tileRef.current = L.tileLayer(cfg.url, opts).addTo(map);
    liveTrailGroupRef.current = L.layerGroup().addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    if (ro && containerRef.current) ro.observe(containerRef.current);

    return () => {
      window.clearTimeout(resizeTimer);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      markersRef.current.clear();
      liveTrailGroupRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  // Cambiar capa de mapa (Google Híbrido por defecto / OSM / OSM Oscuro / Esri / OpenTopoMap)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const cfg = MAP_LAYERS[activeLayer];
    const opts: L.TileLayerOptions = {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom ?? 19,
    };
    if (cfg.subdomains) opts.subdomains = cfg.subdomains;
    tileRef.current = L.tileLayer(cfg.url, opts).addTo(map);
    tileRef.current.bringToBack();
  }, [activeLayer]);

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
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(coords), {
        paddingTopLeft: [leftOffsetPx, 86],
        paddingBottomRight: [rightOffsetPx, 120],
        animate: true,
      });
    }
  }, [devices, leftOffsetPx, rightOffsetPx]);

  // Actualizar marcadores con píldora flotante superior (LED + placa + velocidad)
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
      const speedLabel = escapeHtml(formatSpeed(speedKmh, speedUnit));

      const icon = L.divIcon({
        className: 'mototrack-marker',
        html: `
          <div class="mt-pin-wrap ${isSelected ? 'selected' : ''}">
            ${
              showLabels
                ? `<div class="mt-pin-pill"><span class="mt-pill-dot" style="background:${color}"></span><span>${label}</span><b>${speedLabel}</b></div>`
                : ''
            }
            <div class="mt-pin-anchor">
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
            </div>
          </div>
        `,
        iconSize: [150, showLabels ? 64 : 38],
        iconAnchor: [75, showLabels ? 44 : 19],
      });

      const statusText = dev.engineLocked
        ? 'BLOQUEADO'
        : dev.pendingLock
        ? 'ESPERANDO FRENO'
        : 'ACTIVO';

      const popupHtml = `
        <div style="min-width:205px;color:#0f172a;font-family:system-ui,sans-serif;line-height:1.45">
          <div style="font-weight:700;font-size:0.95rem">${escapeHtml(dev.name)} ${
            dev.plate ? `<span style="color:#2563eb">(${escapeHtml(dev.plate)})</span>` : ''
          }</div>
          ${dev.companyName ? `<div style="font-size:0.75rem;color:#7e22ce;font-weight:600">${escapeHtml(dev.companyName)}</div>` : ''}
          <div style="font-size:0.8rem;margin-top:4px;color:#334155">
            Velocidad: <b>${formatSpeed(speedKmh, speedUnit)}</b> · Batería: <b>${battery}%</b><br/>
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

    // Remover marcadores de dispositivos eliminados u ocultos
    for (const staleId of existingIds) {
      const m = markersRef.current.get(staleId);
      if (m) {
        map.removeLayer(m);
        markersRef.current.delete(staleId);
      }
    }

    if (!didFitInitial.current && coordsForBounds.length > 0) {
      didFitInitial.current = true;
      window.requestAnimationFrame(() => {
        if (!mapRef.current) return;
        mapRef.current.invalidateSize();
        if (coordsForBounds.length === 1) {
          mapRef.current.setView(coordsForBounds[0], 14);
        } else {
          mapRef.current.fitBounds(L.latLngBounds(coordsForBounds), {
            paddingTopLeft: [leftOffsetPx, 86],
            paddingBottomRight: [rightOffsetPx, 120],
          });
        }
      });
    }
  }, [devices, selectedDeviceId, showLabels, speedUnit, leftOffsetPx, rightOffsetPx, onSelectDevice, onQuickToggleLock]);

  // Centrar al seleccionar dispositivo + dibujar geocerca y ruta histórica
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    const selected = devices.find((d) => d.id === selectedDeviceId);
    if (showGeofences && selected?.geofence) {
      L.circle([selected.geofence.lat, selected.geofence.lng], {
        radius: selected.geofence.radiusMeters,
        color: '#3b82f6',
        weight: 2,
        fillColor: '#3b82f6',
        fillOpacity: 0.08,
        dashArray: '6 6',
      }).addTo(group);
    }

    let rafId: number | null = null;
    if (routePoints && routePoints.length > 1) {
      const latLngs: L.LatLngExpression[] = routePoints.map((p) => [p.lat, p.lng]);
      let boundsLayer: L.Polyline;

      if (colorBySpeed) {
        const segGroup = L.layerGroup().addTo(group);
        for (let i = 0; i < routePoints.length - 1; i++) {
          const p1 = routePoints[i];
          const p2 = routePoints[i + 1];
          const segSpeed = Math.max(p1.speedKmh, p2.speedKmh);
          L.polyline(
            [
              [p1.lat, p1.lng],
              [p2.lat, p2.lng],
            ],
            { color: segmentColorBySpeed(segSpeed), weight: 5, opacity: 0.92 }
          )
            .bindTooltip(`${formatSpeed(segSpeed, speedUnit)}`, { sticky: true })
            .addTo(segGroup);
        }
        boundsLayer = L.polyline(latLngs);
      } else {
        boundsLayer = L.polyline(latLngs, { color: '#38bdf8', weight: 4, opacity: 0.9 }).addTo(group);
      }

      // Detección de paradas (speedKmh <= 2 durante >= stopMinSeconds)
      if (stopMinSeconds > 0) {
        let stopStartIdx: number | null = null;
        for (let i = 0; i < routePoints.length; i++) {
          const isStopped = routePoints[i].speedKmh <= 2;
          const isLast = i === routePoints.length - 1;
          if (isStopped && stopStartIdx === null) {
            stopStartIdx = i;
          }
          if ((!isStopped || isLast) && stopStartIdx !== null) {
            const endIdx = isStopped ? i : i - 1;
            const startMs = Date.parse(routePoints[stopStartIdx].recordedAt);
            const endMs = Date.parse(routePoints[endIdx].recordedAt);
            const durSec = Number.isFinite(startMs) && Number.isFinite(endMs) ? (endMs - startMs) / 1000 : 0;
            if (durSec >= stopMinSeconds || (endIdx === stopStartIdx && stopMinSeconds <= 10)) {
              const sp = routePoints[stopStartIdx];
              const stopIcon = L.divIcon({
                className: 'stop-marker-wrap',
                html: `<div class="stop-marker">P</div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12],
              });
              L.marker([sp.lat, sp.lng], { icon: stopIcon })
                .bindPopup(
                  `<div style="color:#0f172a;font-family:sans-serif;font-size:0.82rem">
                    <strong>Parada detectada</strong><br/>
                    Duración: <b>${formatStopDuration(durSec)}</b><br/>
                    ${sp.address ? escapeHtml(sp.address) : `${sp.lat.toFixed(5)}, ${sp.lng.toFixed(5)}`}
                  </div>`
                )
                .addTo(group);
            }
            stopStartIdx = null;
          }
        }
      }

      L.circleMarker(latLngs[0], { radius: 7, color: '#fff', fillColor: '#10b981', fillOpacity: 1 })
        .bindTooltip('Inicio de ruta')
        .addTo(group);
      L.circleMarker(latLngs[latLngs.length - 1], { radius: 7, color: '#fff', fillColor: '#ef4444', fillOpacity: 1 })
        .bindTooltip('Fin de ruta')
        .addTo(group);

      const routeBounds = boundsLayer.getBounds();
      rafId = window.requestAnimationFrame(() => {
        if (!mapRef.current) return;
        mapRef.current.invalidateSize();
        mapRef.current.fitBounds(routeBounds, {
          paddingTopLeft: [leftOffsetPx, 86],
          paddingBottomRight: [rightOffsetPx, 120],
        });
      });
    } else if (autoFollow && selected?.lastPosition) {
      map.panTo([selected.lastPosition.lat, selected.lastPosition.lng], { animate: true });
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [
    selectedDeviceId,
    routePoints,
    showGeofences,
    autoFollow,
    colorBySpeed,
    stopMinSeconds,
    speedUnit,
    leftOffsetPx,
    rightOffsetPx,
    devices.length,
  ]);

  // Dibujar estela / ruta en vivo mientras el simulador o GPS real mueve los vehículos
  useEffect(() => {
    const group = liveTrailGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showLiveTrail || !liveTrails) return;

    const hasFullHistory = Boolean(routePoints && routePoints.length > 1);

    for (const dev of devices) {
      if (hasFullHistory && dev.id === selectedDeviceId) continue;
      const pts = liveTrails[dev.id];
      if (!pts || pts.length < 2) continue;

      const isSelected = dev.id === selectedDeviceId;
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const segSpeed = Math.max(p1.speedKmh, p2.speedKmh);
        L.polyline(
          [
            [p1.lat, p1.lng],
            [p2.lat, p2.lng],
          ],
          {
            color: segmentColorBySpeed(segSpeed),
            weight: isSelected ? 5 : 3.5,
            opacity: isSelected ? 0.94 : 0.78,
          }
        )
          .bindTooltip(`${escapeHtml(dev.plate || dev.name)} · ${formatSpeed(segSpeed, speedUnit)}`, {
            sticky: true,
          })
          .addTo(group);
      }

      const start = pts[0];
      L.circleMarker([start.lat, start.lng], {
        radius: 4.5,
        color: '#ffffff',
        weight: 2,
        fillColor: '#38bdf8',
        fillOpacity: 1,
      })
        .bindTooltip(`Inicio de recorrido en vivo (${escapeHtml(dev.plate || dev.name)})`)
        .addTo(group);
    }
  }, [liveTrails, devices, selectedDeviceId, showLiveTrail, routePoints, speedUnit]);

  const hasQuickToggles = Boolean(
    onToggleLabels || onToggleGeofences || onToggleLiveTrail || onToggleStatusWidget
  );

  return (
    <div className={`map-container-wrap ${activeConfig.darkFilter ? 'map-dark-tiles' : ''}`}>
      <div className="right-map-toolbar" aria-label="Herramientas de mapa">
        <div className="rmt-group">
          <button
            type="button"
            className="rmt-btn"
            onClick={handleFitFleet}
            title="Centrar flota"
            aria-label="Centrar flota"
          >
            <Crosshair size={17} />
          </button>

          <div className="rmt-layers-wrap" ref={layersWrapRef}>
            <button
              type="button"
              className={`rmt-btn ${layersOpen ? 'active' : ''}`}
              onClick={() => setLayersOpen((v) => !v)}
              title="Capas de mapa"
              aria-label="Capas de mapa"
              aria-expanded={layersOpen}
            >
              <Layers size={17} />
            </button>

            {layersOpen && (
              <div className="map-layers-popover" role="menu" aria-label="Proveedores de mapa">
                <div className="mlp-header">
                  <strong>Capas de mapa</strong>
                  <span className="text-muted">9 opciones</span>
                </div>
                <div className="mlp-list">
                  {MAP_LAYER_LIST.map((layer) => {
                    const active = layer.key === activeLayer;
                    return (
                      <button
                        key={layer.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`mlp-item ${active ? 'active' : ''}`}
                        onClick={() => handleSelectLayer(layer.key)}
                      >
                        <div className="mlp-item-text">
                          <strong>{layer.label.replace(' (Por defecto)', '')}</strong>
                          <small>
                            {layer.provider}
                            {layer.isDefault ? ' · Por defecto' : ''}
                          </small>
                        </div>
                        {active && <Check size={15} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="rmt-btn"
            onClick={() => mapRef.current?.zoomIn()}
            title="Acercar mapa"
            aria-label="Acercar mapa"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            className="rmt-btn"
            onClick={() => mapRef.current?.zoomOut()}
            title="Alejar mapa"
            aria-label="Alejar mapa"
          >
            <Minus size={17} />
          </button>
        </div>

        {hasQuickToggles && (
          <div className="rmt-group">
            {onToggleLabels && (
              <button
                type="button"
                className={`rmt-btn ${showLabels ? 'active' : ''}`}
                onClick={onToggleLabels}
                title={showLabels ? 'Ocultar placas y velocidad' : 'Mostrar placas y velocidad'}
                aria-label="Alternar placas en el mapa"
                aria-pressed={showLabels}
              >
                <Tag size={16} />
              </button>
            )}
            {onToggleGeofences && (
              <button
                type="button"
                className={`rmt-btn ${showGeofences ? 'active' : ''}`}
                onClick={onToggleGeofences}
                title={showGeofences ? 'Ocultar geocercas' : 'Mostrar geocercas'}
                aria-label="Alternar geocercas"
                aria-pressed={showGeofences}
              >
                <CircleDot size={16} />
              </button>
            )}
            {onToggleLiveTrail && (
              <button
                type="button"
                className={`rmt-btn ${showLiveTrail ? 'active' : ''}`}
                onClick={onToggleLiveTrail}
                title={
                  showLiveTrail
                    ? 'Ocultar estela de ruta en vivo'
                    : 'Mostrar estela de ruta en vivo'
                }
                aria-label="Alternar estela de ruta en vivo"
                aria-pressed={showLiveTrail}
              >
                <Route size={16} />
              </button>
            )}
            {onToggleStatusWidget && (
              <button
                type="button"
                className={`rmt-btn ${showStatusWidget ? 'active' : ''}`}
                onClick={onToggleStatusWidget}
                title={showStatusWidget ? 'Ocultar estados de flota' : 'Mostrar estados de flota'}
                aria-label="Alternar widget de estados de flota"
                aria-pressed={showStatusWidget}
              >
                <BarChart3 size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      <div ref={containerRef} className="leaflet-root" />
    </div>
  );
};
