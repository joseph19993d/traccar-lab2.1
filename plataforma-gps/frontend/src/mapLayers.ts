export type MapLayerKey =
  | 'osm'
  | 'osm_dark'
  | 'google_streets'
  | 'google_satellite'
  | 'google_hybrid'
  | 'google_terrain'
  | 'google_traffic'
  | 'esri_satellite'
  | 'topo';

export interface MapLayerConfig {
  key: MapLayerKey;
  label: string;
  shortLabel: string;
  provider: string;
  description: string;
  url: string;
  attribution: string;
  subdomains?: string[];
  maxZoom?: number;
  darkFilter?: boolean;
  isDefault?: boolean;
}

export const MAP_LAYERS: Record<MapLayerKey, MapLayerConfig> = {
  osm: {
    key: 'osm',
    label: 'Calles (OSM)',
    shortLabel: 'Calles',
    provider: 'OpenStreetMap',
    description: 'Mapa estándar abierto, rápido y sin API Key.',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  osm_dark: {
    key: 'osm_dark',
    label: 'Oscuro (OSM Dark)',
    shortLabel: 'Oscuro',
    provider: 'OpenStreetMap',
    description: 'Modo nocturno de alto contraste sin API Key.',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
    darkFilter: true,
  },
  google_streets: {
    key: 'google_streets',
    label: 'Google Calles',
    shortLabel: 'Google',
    provider: 'Google Maps',
    description: 'Mapa vial clásico de Google Maps.',
    url: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 20,
  },
  google_satellite: {
    key: 'google_satellite',
    label: 'Google Satélite',
    shortLabel: 'G. Satélite',
    provider: 'Google Maps',
    description: 'Fotografía aérea satelital de Google.',
    url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 20,
  },
  google_hybrid: {
    key: 'google_hybrid',
    label: 'Google Híbrido (Por defecto)',
    shortLabel: 'G. Híbrido',
    provider: 'Google Maps',
    description: 'Satélite con nombres de calles y barrios.',
    url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 20,
    isDefault: true,
  },
  google_terrain: {
    key: 'google_terrain',
    label: 'Google Terreno',
    shortLabel: 'G. Terreno',
    provider: 'Google Maps',
    description: 'Topografía y elevación vial de Google.',
    url: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 20,
  },
  google_traffic: {
    key: 'google_traffic',
    label: 'Google Tráfico',
    shortLabel: 'G. Tráfico',
    provider: 'Google Maps',
    description: 'Calles con capa de tráfico en tiempo real.',
    url: 'https://mt{s}.google.com/vt/lyrs=m,traffic&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 20,
  },
  esri_satellite: {
    key: 'esri_satellite',
    label: 'Satélite (Esri)',
    shortLabel: 'Esri Sat.',
    provider: 'Esri ArcGIS',
    description: 'Imagen satelital global gratuita de Esri.',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
    maxZoom: 19,
  },
  topo: {
    key: 'topo',
    label: 'Relieve (OpenTopoMap)',
    shortLabel: 'Relieve',
    provider: 'OpenTopoMap',
    description: 'Curvas de nivel y rutas de montaña.',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
  },
};

export const MAP_LAYER_LIST: MapLayerConfig[] = Object.values(MAP_LAYERS);

export type LayoutPresetKey = 'basic' | 'pro' | 'classic' | 'kiosk' | 'monitor';
export type AccentColorKey = 'blue' | 'emerald' | 'cyan' | 'indigo' | 'amber';

const VALID_LAYOUT_PRESETS: LayoutPresetKey[] = ['basic', 'pro', 'classic', 'kiosk', 'monitor'];
const VALID_ACCENT_COLORS: AccentColorKey[] = ['blue', 'emerald', 'cyan', 'indigo', 'amber'];

export interface AppSettings {
  mapLayer: MapLayerKey;
  showLabelsOnMap: boolean;
  showGeofences: boolean;
  showLiveTrail: boolean;
  autoFollowSelected: boolean;
  showStatusWidget: boolean;
  showMapHud: boolean;
  showQuickCardActions: boolean;
  uiStyle: 'modern' | 'classic' | 'compact';
  layoutPreset: LayoutPresetKey;
  accentColor: AccentColorKey;
  glassPanels: boolean;
  speedUnit: 'kmh' | 'mph';
  altitudeUnit: 'm' | 'ft';
  volumeUnit: 'l' | 'gal';
  dateFormat: 'dd-mm-yyyy' | 'yyyy-mm-dd';
  clockFormat: '24h' | '12h';
  showToasts: boolean;
  soundAlerts: boolean;
  confirmBeforeLock: boolean;
  listPageSize: number;
  dropdownPageSize: number;
}

export const SETTINGS_STORAGE_KEY = 'mototrack_settings_v3';

export const DEFAULT_SETTINGS: AppSettings = {
  mapLayer: 'google_hybrid',
  showLabelsOnMap: true,
  showGeofences: true,
  showLiveTrail: true,
  autoFollowSelected: true,
  showStatusWidget: true,
  showMapHud: true,
  showQuickCardActions: true,
  uiStyle: 'modern',
  layoutPreset: 'basic',
  accentColor: 'blue',
  glassPanels: true,
  speedUnit: 'kmh',
  altitudeUnit: 'm',
  volumeUnit: 'l',
  dateFormat: 'dd-mm-yyyy',
  clockFormat: '24h',
  showToasts: true,
  soundAlerts: true,
  confirmBeforeLock: true,
  listPageSize: 10,
  dropdownPageSize: 10,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const layer =
      parsed.mapLayer && parsed.mapLayer in MAP_LAYERS
        ? parsed.mapLayer
        : DEFAULT_SETTINGS.mapLayer;
    const layoutPreset =
      parsed.layoutPreset && VALID_LAYOUT_PRESETS.includes(parsed.layoutPreset)
        ? parsed.layoutPreset
        : DEFAULT_SETTINGS.layoutPreset;
    const accentColor =
      parsed.accentColor && VALID_ACCENT_COLORS.includes(parsed.accentColor)
        ? parsed.accentColor
        : DEFAULT_SETTINGS.accentColor;
    const rawListPage = Number(parsed.listPageSize);
    const listPageSize =
      Number.isFinite(rawListPage) && rawListPage >= 5 && rawListPage <= 200
        ? Math.round(rawListPage)
        : DEFAULT_SETTINGS.listPageSize;
    const rawDropdownPage = Number(parsed.dropdownPageSize);
    const dropdownPageSize =
      Number.isFinite(rawDropdownPage) && rawDropdownPage >= 5 && rawDropdownPage <= 100
        ? Math.round(rawDropdownPage)
        : DEFAULT_SETTINGS.dropdownPageSize;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      mapLayer: layer,
      layoutPreset,
      accentColor,
      speedUnit: parsed.speedUnit === 'mph' ? 'mph' : 'kmh',
      listPageSize,
      dropdownPageSize,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

export function formatSpeed(speedKmh: number, unit: 'kmh' | 'mph'): string {
  const val = Number.isFinite(speedKmh) ? speedKmh : 0;
  if (unit === 'mph') {
    return `${Math.round(val * 0.621371)} mph`;
  }
  return `${Math.round(val)} km/h`;
}

export function formatDateTime(
  iso: string | null | undefined,
  dateFormat: 'dd-mm-yyyy' | 'yyyy-mm-dd' = 'dd-mm-yyyy',
  clockFormat: '24h' | '12h' = '24h'
): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const datePart = dateFormat === 'yyyy-mm-dd' ? `${yyyy}-${mm}-${dd}` : `${dd}-${mm}-${yyyy}`;
  const timePart = d.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: clockFormat === '12h',
  });
  return `${datePart} ${timePart}`;
}

export function playAlertBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // Ignorar si el navegador bloquea autoplay de audio
  }
}
