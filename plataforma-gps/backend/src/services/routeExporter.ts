import { DeviceDTO, PositionDTO } from '../types/models';
import { escapeCsv, escapeXml, haversineDistanceMeters } from '../utils/geo';

export interface RouteSummary {
  pointsCount: number;
  distanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  durationMinutes: number;
  startedAt: string | null;
  endedAt: string | null;
}

export function calculateRouteSummary(positions: PositionDTO[]): RouteSummary {
  if (positions.length === 0) {
    return {
      pointsCount: 0,
      distanceKm: 0,
      maxSpeedKmh: 0,
      avgSpeedKmh: 0,
      durationMinutes: 0,
      startedAt: null,
      endedAt: null,
    };
  }

  let totalMeters = 0;
  let maxSpeed = 0;
  let speedSum = 0;

  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    if (p.speedKmh > maxSpeed) maxSpeed = p.speedKmh;
    speedSum += p.speedKmh;
    if (i > 0) {
      const prev = positions[i - 1];
      totalMeters += haversineDistanceMeters(prev.lat, prev.lng, p.lat, p.lng);
    }
  }

  const startedAt = positions[0].recordedAt;
  const endedAt = positions[positions.length - 1].recordedAt;
  const durationMs = Math.max(0, new Date(endedAt).getTime() - new Date(startedAt).getTime());

  return {
    pointsCount: positions.length,
    distanceKm: Number((totalMeters / 1000).toFixed(2)),
    maxSpeedKmh: Number(maxSpeed.toFixed(1)),
    avgSpeedKmh: Number((speedSum / positions.length).toFixed(1)),
    durationMinutes: Math.round(durationMs / 60000),
    startedAt,
    endedAt,
  };
}

export function exportRouteToGpx(device: DeviceDTO, positions: PositionDTO[]): string {
  const safeName = escapeXml(`${device.name}${device.plate ? ` (${device.plate})` : ''}`);
  const trkpts = positions
    .map(
      (p) =>
        `      <trkpt lat="${p.lat}" lon="${p.lng}">\n` +
        `        <ele>${p.altitude}</ele>\n` +
        `        <time>${escapeXml(p.recordedAt)}</time>\n` +
        `        <extensions><speedKmh>${p.speedKmh}</speedKmh><battery>${p.battery}</battery></extensions>\n` +
        `      </trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoTrack GPS" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Ruta ${safeName}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>${safeName}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

export function exportRouteToKml(device: DeviceDTO, positions: PositionDTO[]): string {
  const safeName = escapeXml(`${device.name}${device.plate ? ` (${device.plate})` : ''}`);
  const coords = positions.map((p) => `${p.lng},${p.lat},${p.altitude}`).join(' ');
  const start = positions[0];
  const end = positions[positions.length - 1];

  const startMark = start
    ? `<Placemark><name>Inicio</name><Point><coordinates>${start.lng},${start.lat},${start.altitude}</coordinates></Point></Placemark>`
    : '';
  const endMark = end
    ? `<Placemark><name>Fin</name><Point><coordinates>${end.lng},${end.lat},${end.altitude}</coordinates></Point></Placemark>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Ruta ${safeName}</name>
    <Style id="routeStyle">
      <LineStyle><color>ff2563eb</color><width>4</width></LineStyle>
    </Style>
    <Placemark>
      <name>${safeName}</name>
      <styleUrl>#routeStyle</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coords}</coordinates>
      </LineString>
    </Placemark>
    ${startMark}
    ${endMark}
  </Document>
</kml>
`;
}

export function exportRouteToCsv(device: DeviceDTO, positions: PositionDTO[]): string {
  const header = [
    'device_name',
    'plate',
    'recorded_at',
    'latitude',
    'longitude',
    'speed_kmh',
    'course',
    'battery_pct',
    'ignition',
    'address',
  ].join(',');

  const rows = positions.map((p) =>
    [
      escapeCsv(device.name),
      escapeCsv(device.plate || ''),
      escapeCsv(p.recordedAt),
      escapeCsv(p.lat),
      escapeCsv(p.lng),
      escapeCsv(p.speedKmh),
      escapeCsv(p.course),
      escapeCsv(p.battery),
      escapeCsv(p.ignition ? 'ON' : 'OFF'),
      escapeCsv(p.address || ''),
    ].join(',')
  );

  // BOM UTF-8 (\uFEFF) para abrir tildes correctamente en Microsoft Excel
  return `\uFEFF${header}\n${rows.join('\n')}\n`;
}

export function exportRouteToGeoJson(device: DeviceDTO, positions: PositionDTO[]) {
  const summary = calculateRouteSummary(positions);
  return {
    type: 'FeatureCollection',
    properties: {
      deviceId: device.id,
      deviceName: device.name,
      plate: device.plate,
      ...summary,
    },
    features: [
      {
        type: 'Feature',
        properties: {
          kind: 'route_line',
          deviceName: device.name,
          distanceKm: summary.distanceKm,
        },
        geometry: {
          type: 'LineString',
          coordinates: positions.map((p) => [p.lng, p.lat, p.altitude]),
        },
      },
      ...positions.map((p) => ({
        type: 'Feature',
        properties: {
          id: p.id,
          speedKmh: p.speedKmh,
          course: p.course,
          battery: p.battery,
          ignition: p.ignition,
          address: p.address,
          recordedAt: p.recordedAt,
        },
        geometry: {
          type: 'Point',
          coordinates: [p.lng, p.lat],
        },
      })),
    ],
  };
}
