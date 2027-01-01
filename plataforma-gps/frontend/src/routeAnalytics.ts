import { RoutePoint } from './types';

export interface StopTimelineSegment {
  kind: 'stop';
  stopNumber: number;
  startIdx: number;
  endIdx: number;
  arrivedAt: string;
  departedAt: string;
  durationSeconds: number;
  lat: number;
  lng: number;
  address: string | null;
}

export interface TripTimelineSegment {
  kind: 'trip';
  tripNumber: number;
  startIdx: number;
  endIdx: number;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  distanceKm: number;
  maxSpeedKmh: number;
  startLat: number;
  startLng: number;
}

export type RouteTimelineSegment = StopTimelineSegment | TripTimelineSegment;

export interface RouteAnalytics {
  movingSeconds: number;
  stoppedSeconds: number;
  firstIgnitionAt: string | null;
  lastIgnitionOffAt: string | null;
  maxSpeedKmh: number;
  segments: RouteTimelineSegment[];
}

const SPEED_STOPS: Array<{ pct: number; rgb: [number, number, number] }> = [
  { pct: 0, rgb: [30, 27, 75] }, // #1e1b4b índigo oscuro
  { pct: 0.16, rgb: [37, 99, 235] }, // #2563eb azul
  { pct: 0.33, rgb: [6, 182, 212] }, // #06b6d4 cian
  { pct: 0.5, rgb: [34, 197, 94] }, // #22c55e verde
  { pct: 0.68, rgb: [234, 179, 8] }, // #eab308 amarillo
  { pct: 0.84, rgb: [249, 115, 22] }, // #f97316 naranja
  { pct: 1, rgb: [153, 27, 27] }, // #991b1b rojo intenso
];

export const SPEED_GRADIENT_CSS =
  'linear-gradient(90deg, #1e1b4b 0%, #2563eb 16%, #06b6d4 33%, #22c55e 50%, #eab308 68%, #f97316 84%, #991b1b 100%)';

export function speedToSpectrumColor(speedKmh: number, maxSpeedKmh: number): string {
  const denom = Math.max(maxSpeedKmh, 40);
  const ratio = Math.max(0, Math.min(1, speedKmh / denom));

  let lower = SPEED_STOPS[0];
  let upper = SPEED_STOPS[SPEED_STOPS.length - 1];
  for (let i = 0; i < SPEED_STOPS.length - 1; i++) {
    if (ratio >= SPEED_STOPS[i].pct && ratio <= SPEED_STOPS[i + 1].pct) {
      lower = SPEED_STOPS[i];
      upper = SPEED_STOPS[i + 1];
      break;
    }
  }

  const span = upper.pct - lower.pct || 1;
  const t = (ratio - lower.pct) / span;
  const r = Math.round(lower.rgb[0] + (upper.rgb[0] - lower.rgb[0]) * t);
  const g = Math.round(lower.rgb[1] + (upper.rgb[1] - lower.rgb[1]) * t);
  const b = Math.round(lower.rgb[2] + (upper.rgb[2] - lower.rgb[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDurationHm(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) return '< 1 min';
  const totalMin = Math.floor(sec / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  return `${hours} h ${mins} min`;
}

export function formatShortTime(
  iso: string | null | undefined,
  clockFormat: '24h' | '12h' = '24h'
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  if (clockFormat === '12h') {
    return d.toLocaleTimeString('es-CO', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Calcula métricas de conducción (en marcha, detenido, primer encendido, último apagado)
 * y genera la línea de tiempo alternada de Paradas y Viajes.
 */
export function analyzeRouteHistory(
  positions: RoutePoint[],
  stopMinSeconds = 180
): RouteAnalytics {
  if (!positions || positions.length === 0) {
    return {
      movingSeconds: 0,
      stoppedSeconds: 0,
      firstIgnitionAt: null,
      lastIgnitionOffAt: null,
      maxSpeedKmh: 0,
      segments: [],
    };
  }

  let movingSeconds = 0;
  let stoppedSeconds = 0;
  let maxSpeedKmh = 0;
  let firstIgnitionAt: string | null = null;
  let lastIgnitionOffAt: string | null = null;

  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    if (p.speedKmh > maxSpeedKmh) maxSpeedKmh = p.speedKmh;

    if (!firstIgnitionAt && (p.ignition || p.speedKmh > 0)) {
      firstIgnitionAt = p.recordedAt;
    }
    if (firstIgnitionAt && !p.ignition) {
      lastIgnitionOffAt = p.recordedAt;
    }

    if (i > 0) {
      const prev = positions[i - 1];
      const t1 = Date.parse(prev.recordedAt);
      const t2 = Date.parse(p.recordedAt);
      if (Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1) {
        const dtSec = (t2 - t1) / 1000;
        // Gaps mayores a 30 min se contabilizan como detenido para evitar inflar tiempo en marcha
        if (dtSec <= 1800 && (p.speedKmh > 2 || prev.speedKmh > 2)) {
          movingSeconds += dtSec;
        } else {
          stoppedSeconds += dtSec;
        }
      }
    }
  }

  if (!lastIgnitionOffAt && firstIgnitionAt && positions.length > 0) {
    lastIgnitionOffAt = positions[positions.length - 1].recordedAt;
  }

  // Agrupar rachas consecutivas de detenido (<= 2 km/h) vs en movimiento (> 2 km/h)
  const segments: RouteTimelineSegment[] = [];
  let stopNumber = 0;
  let tripNumber = 0;
  let runStart = 0;
  let runIsStop = positions[0].speedKmh <= 2;

  const flushRun = (startIdx: number, endIdx: number, isStop: boolean) => {
    const first = positions[startIdx];
    const last = positions[endIdx];
    const t1 = Date.parse(first.recordedAt);
    const t2 = Date.parse(last.recordedAt);
    const durSec = Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1 ? (t2 - t1) / 1000 : 0;

    if (isStop) {
      if (durSec >= stopMinSeconds || (startIdx === endIdx && stopMinSeconds <= 10)) {
        stopNumber += 1;
        segments.push({
          kind: 'stop',
          stopNumber,
          startIdx,
          endIdx,
          arrivedAt: first.recordedAt,
          departedAt: last.recordedAt,
          durationSeconds: durSec,
          lat: first.lat,
          lng: first.lng,
          address: first.address || last.address || null,
        });
      }
    } else {
      let distKm = 0;
      let segMax = first.speedKmh;
      for (let k = startIdx + 1; k <= endIdx; k++) {
        const a = positions[k - 1];
        const b = positions[k];
        distKm += haversineKm(a.lat, a.lng, b.lat, b.lng);
        if (b.speedKmh > segMax) segMax = b.speedKmh;
      }
      if (distKm >= 0.05 || durSec >= 30 || positions.length <= 20) {
        tripNumber += 1;
        segments.push({
          kind: 'trip',
          tripNumber,
          startIdx,
          endIdx,
          startedAt: first.recordedAt,
          endedAt: last.recordedAt,
          durationSeconds: durSec,
          distanceKm: Number(distKm.toFixed(1)),
          maxSpeedKmh: Math.round(segMax),
          startLat: first.lat,
          startLng: first.lng,
        });
      }
    }
  };

  for (let i = 1; i < positions.length; i++) {
    const isStop = positions[i].speedKmh <= 2;
    if (isStop !== runIsStop) {
      flushRun(runStart, i - 1, runIsStop);
      runStart = i;
      runIsStop = isStop;
    }
  }
  flushRun(runStart, positions.length - 1, runIsStop);

  return {
    movingSeconds,
    stoppedSeconds,
    firstIgnitionAt,
    lastIgnitionOffAt,
    maxSpeedKmh,
    segments,
  };
}
