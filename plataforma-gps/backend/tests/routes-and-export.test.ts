import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Rutas históricas y descarga en GPX, KML, CSV y GeoJSON', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('retorna ruta histórica y estadísticas válidas (distancia > 0)', async () => {
    const res = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}/route`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(200);
    expect(res.body.positions.length).toBeGreaterThan(10);
    expect(res.body.summary.distanceKm).toBeGreaterThan(5);
    expect(res.body.summary.maxSpeedKmh).toBeGreaterThan(0);
  });

  it('exporta ruta en formato GPX válido', async () => {
    const res = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}/route/export?format=gpx`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('gpx+xml');
    expect(res.headers['content-disposition']).toContain('.gpx');
    expect(res.text).toContain('<gpx');
    expect(res.text).toContain('<trkpt');
  });

  it('exporta ruta en formato KML válido', async () => {
    const res = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}/route/export?format=kml`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('kml+xml');
    expect(res.text).toContain('<kml');
    expect(res.text).toContain('<LineString>');
  });

  it('exporta ruta en formato CSV válido', async () => {
    const res = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}/route/export?format=csv`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('latitude,longitude,speed_kmh');
  });

  it('exporta ruta en formato GeoJSON válido', async () => {
    const res = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}/route/export?format=geojson`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('FeatureCollection');
    expect(res.body.features[0].geometry.type).toBe('LineString');
  });
});
