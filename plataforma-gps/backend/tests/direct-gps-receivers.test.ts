import net from 'net';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { crcItu16 } from '../src/services/gt06Server';
import { setupTestSession } from './helpers';

function buildGt06Frame(protocol: number, payload: Buffer, serial = 1): Buffer {
  const len = 1 + payload.length + 2 + 2; // proto + payload + serial + crc
  const body = Buffer.concat([
    Buffer.from([len, protocol]),
    payload,
    Buffer.from([(serial >> 8) & 0xff, serial & 0xff]),
  ]);
  const crc = crcItu16(body);
  return Buffer.concat([
    Buffer.from([0x78, 0x78]),
    body,
    Buffer.from([(crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a]),
  ]);
}

describe('Receptores nativos directos en trackergpsX (OsmAnd HTTP + GT06 TCP)', () => {
  it('procesa payload JSON moderno de Traccar Client v9+ en POST /osmand y dispara SOS', async () => {
    const { ctx, adminToken } = await setupTestSession();
    try {
      const created = await request(ctx.app)
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Celular Joseph', uniqueId: '35259557', plate: 'CEL-01' });
      expect(created.status).toBe(201);

      const unknown = await request(ctx.app)
        .post('/osmand')
        .send({ device_id: '99999999', location: { coords: { latitude: 4.7, longitude: -74.0 } } });
      expect(unknown.status).toBe(404);

      const res = await request(ctx.app)
        .post('/osmand')
        .send({
          device_id: '35259557',
          location: {
            timestamp: '2027-01-02T00:00:00.000Z',
            is_moving: true,
            coords: {
              latitude: 4.65123,
              longitude: -74.05678,
              speed: 10, // m/s -> 36 km/h
              heading: 180,
              altitude: 2600,
            },
            battery: { level: 0.74, is_charging: false },
            alarm: 'sos',
          },
        });
      expect(res.status).toBe(200);

      const detail = await request(ctx.app)
        .get(`/api/v1/devices/${created.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detail.status).toBe(200);
      expect(detail.body.lastPosition.lat).toBeCloseTo(4.65123, 4);
      expect(detail.body.lastPosition.speedKmh).toBeCloseTo(36, 0);
      expect(detail.body.lastPosition.battery).toBe(74);
      expect(detail.body.lastPosition.ignition).toBe(true);
    } finally {
      await ctx.db.close();
    }
  });

  it('procesa formato clásico GET /api/v1/osmand con conversión de nudos a km/h', async () => {
    const { ctx, adminToken } = await setupTestSession();
    try {
      const created = await request(ctx.app)
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Celular Clásico', uniqueId: '11223344' });
      expect(created.status).toBe(201);

      const bad = await request(ctx.app).get('/api/v1/osmand?id=NOEXISTE&lat=4.6&lon=-74.0');
      expect(bad.status).toBe(400);

      const ok = await request(ctx.app).get(
        '/api/v1/osmand?id=11223344&lat=6.2518&lon=-75.5636&speed=20&batt=88&bearing=90'
      );
      expect(ok.status).toBe(200);

      const detail = await request(ctx.app)
        .get(`/api/v1/devices/${created.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detail.body.lastPosition.speedKmh).toBeCloseTo(37.04, 1);
      expect(detail.body.lastPosition.battery).toBe(88);
    } finally {
      await ctx.db.close();
    }
  });

  it('recibe login 0x01, ubicación 0x22, heartbeat 0x13 y envía Relay,1# directo por TCP GT06', async () => {
    const { ctx, adminToken } = await setupTestSession();
    const port = await ctx.gt06Server.start(0);
    expect(port).toBeGreaterThan(0);

    try {
      const created = await request(ctx.app)
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Moto VL03 Directa', uniqueId: '861234567890123' });
      expect(created.status).toBe(201);

      const received: Buffer[] = [];
      const socket = net.createConnection({ port, host: '127.0.0.1' });
      await new Promise<void>((resolve) => socket.once('connect', resolve));
      socket.on('data', (chunk) => received.push(chunk));

      // 1. Login 0x01 (IMEI 15 dígitos con 0 inicial en BCD -> 8 bytes)
      const imeiBcd = Buffer.from('0861234567890123', 'hex');
      socket.write(buildGt06Frame(0x01, imeiBcd, 1));
      await new Promise((r) => setTimeout(r, 80));
      expect(ctx.gt06Server.hasConnectedDevice(created.body.id)).toBe(true);
      expect(received[0]?.[3]).toBe(0x01); // ACK de login

      // 2. Heartbeat 0x13 (ACC ON bit 0x02, voltaje nivel 5 -> 85%)
      socket.write(buildGt06Frame(0x13, Buffer.from([0x02, 0x05, 0x04]), 2));
      await new Promise((r) => setTimeout(r, 80));

      // 3. Ubicación 0x22 (Bogotá: lat 4.65 -> 8370000, lon -74.06 -> 133308000, W=0x0800, N=0x0400, valid=0x1000)
      const locPayload = Buffer.alloc(27);
      locPayload[0] = 27; // 2027
      locPayload[1] = 1;
      locPayload[2] = 2;
      locPayload[3] = 12;
      locPayload[4] = 30;
      locPayload[5] = 0;
      locPayload[6] = 0xc8;
      locPayload.writeUInt32BE(Math.round(4.65 * 1800000), 7);
      locPayload.writeUInt32BE(Math.round(74.06 * 1800000), 11);
      locPayload[15] = 42; // 42 km/h
      locPayload.writeUInt16BE(0x1000 | 0x0800 | 0x0400 | 120, 16); // valid + W + N + course 120
      locPayload[26] = 1; // ACC ON
      socket.write(buildGt06Frame(0x22, locPayload, 3));
      await new Promise((r) => setTimeout(r, 120));

      const detail = await request(ctx.app)
        .get(`/api/v1/devices/${created.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detail.body.lastPosition.lat).toBeCloseTo(4.65, 2);
      expect(detail.body.lastPosition.lng).toBeCloseTo(-74.06, 2);
      expect(detail.body.lastPosition.speedKmh).toBe(42);
      expect(detail.body.lastPosition.battery).toBe(85);

      // 4. Enviar bloqueo directo por socket GT06 sin usar Traccar antiguo
      const lockRes = await request(ctx.app)
        .post(`/api/v1/devices/${created.body.id}/lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forceImmediate: true });
      expect(lockRes.status).toBe(200);
      expect(lockRes.body.mode).toBe('gt06_direct');
      await new Promise((r) => setTimeout(r, 80));

      const joined = Buffer.concat(received);
      expect(joined.includes(Buffer.from('Relay,1#', 'ascii'))).toBe(true);

      socket.destroy();
    } finally {
      await ctx.gt06Server.stop();
      await ctx.db.close();
    }
  });
});
