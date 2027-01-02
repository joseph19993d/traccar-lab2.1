import net from 'net';
import { AppDatabase } from '../db/database';
import { AlarmType, DeviceRow } from '../types/models';
import { AlarmEngine } from './alarmEngine';
import { PositionService } from './gpsSimulator';

/**
 * Tabla CRC-ITU (X25 / CCITT invertido) estándar del protocolo binario GT06
 * usado por Concox VL03, Waygo/WanWay y GL06/Gnxys.
 */
const CRC_TABLE = new Uint16Array([
  0x0000, 0x1189, 0x2312, 0x329b, 0x4624, 0x57ad, 0x6536, 0x74bf,
  0x8c48, 0x9dc1, 0xaf5a, 0xbed3, 0xca6c, 0xdbe5, 0xe97e, 0xf8f7,
  0x1081, 0x0108, 0x3393, 0x221a, 0x56a5, 0x472c, 0x75b7, 0x643e,
  0x9cc9, 0x8d40, 0xbfdb, 0xae52, 0xdaed, 0xcb64, 0xf9ff, 0xe876,
  0x2102, 0x308b, 0x0210, 0x1399, 0x6726, 0x76af, 0x4434, 0x55bd,
  0xad4a, 0xbcc3, 0x8e58, 0x9fd1, 0xeb6e, 0xfae7, 0xc87c, 0xd9f5,
  0x3183, 0x200a, 0x1291, 0x0318, 0x77a7, 0x662e, 0x54b5, 0x453c,
  0xbdcb, 0xac42, 0x9ed9, 0x8f50, 0xfbef, 0xea66, 0xd8fd, 0xc974,
  0x4204, 0x538d, 0x6116, 0x709f, 0x0420, 0x15a9, 0x2732, 0x36bb,
  0xce4c, 0xdfc5, 0xed5e, 0xfcd7, 0x8868, 0x99e1, 0xab7a, 0xbaf3,
  0x5285, 0x430c, 0x7197, 0x601e, 0x14a1, 0x0528, 0x37b3, 0x263a,
  0xdecd, 0xcf44, 0xfddf, 0xec56, 0x98e9, 0x8960, 0xbbfb, 0xaa72,
  0x6306, 0x728f, 0x4014, 0x519d, 0x2522, 0x34ab, 0x0630, 0x17b9,
  0xef4e, 0xfec7, 0xcc5c, 0xddd5, 0xa96a, 0xb8e3, 0x8a78, 0x9bf1,
  0x7387, 0x620e, 0x5095, 0x411c, 0x35a3, 0x242a, 0x16b1, 0x0738,
  0xffcf, 0xee46, 0xdcdd, 0xcd54, 0xb9eb, 0xa862, 0x9af9, 0x8b70,
  0x8408, 0x9581, 0xa71a, 0xb693, 0xc22c, 0xd3a5, 0xe13e, 0xf0b7,
  0x0840, 0x19c9, 0x2b52, 0x3adb, 0x4e64, 0x5fed, 0x6d76, 0x7cff,
  0x9489, 0x8500, 0xb79b, 0xa612, 0xd2ad, 0xc324, 0xf1bf, 0xe036,
  0x18c1, 0x0948, 0x3bd3, 0x2a5a, 0x5ee5, 0x4f6c, 0x7df7, 0x6c7e,
  0xa50a, 0xb483, 0x8618, 0x9791, 0xe32e, 0xf2a7, 0xc03c, 0xd1b5,
  0x2942, 0x38cb, 0x0a50, 0x1bd9, 0x6f66, 0x7eef, 0x4c74, 0x5dfd,
  0xb58b, 0xa402, 0x9699, 0x8710, 0xf3af, 0xe226, 0xd0bd, 0xc134,
  0x39c3, 0x284a, 0x1ad1, 0x0b58, 0x7fe7, 0x6e6e, 0x5cf5, 0x4d7c,
  0xc60c, 0xd785, 0xe51e, 0xf497, 0x8028, 0x91a1, 0xa33a, 0xb2b3,
  0x4a44, 0x5bcd, 0x6956, 0x78df, 0x0c60, 0x1de9, 0x2f72, 0x3efb,
  0xd68d, 0xc704, 0xf59f, 0xe416, 0x90a9, 0x8120, 0xb3bb, 0xa232,
  0x5ac5, 0x4b4c, 0x79d7, 0x685e, 0x1ce1, 0x0d68, 0x3ff3, 0x2e7a,
  0xe70e, 0xf687, 0xc41c, 0xd595, 0xa12a, 0xb0a3, 0x8238, 0x93b1,
  0x6b46, 0x7acf, 0x4854, 0x59dd, 0x2d62, 0x3ceb, 0x0e70, 0x1ff9,
  0xf78f, 0xe606, 0xd49d, 0xc514, 0xb1ab, 0xa022, 0x92b9, 0x8330,
  0x7bc7, 0x6a4e, 0x58d5, 0x495c, 0x3de3, 0x2c6a, 0x1ef1, 0x0f78,
]);

export function crcItu16(buf: Buffer): number {
  let fcs = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    fcs = (fcs >> 8) ^ CRC_TABLE[(fcs ^ buf[i]) & 0xff];
  }
  return (~fcs) & 0xffff;
}

export function decodeBcdImei(buf: Buffer): string {
  const hex = buf.toString('hex');
  return hex.length === 16 && hex.startsWith('0') ? hex.slice(1) : hex;
}

export function buildGt06Ack(protocol: number, serial: number): Buffer {
  const body = Buffer.from([0x05, protocol & 0xff, (serial >> 8) & 0xff, serial & 0xff]);
  const crc = crcItu16(body);
  return Buffer.concat([
    Buffer.from([0x78, 0x78]),
    body,
    Buffer.from([(crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a]),
  ]);
}

/**
 * Construye un paquete de comando GT06 (0x80) para enviar directamente al GPS
 * (ej. "Relay,1#", "Relay,0#", "DYD,123456#").
 */
export function buildGt06CommandPacket(commandText: string, serial = 1): Buffer {
  const cmdBuf = Buffer.from(commandText, 'ascii');
  const contentLen = 4 + cmdBuf.length; // server flag (4 bytes) + cmd
  const packetLen = 1 + 1 + contentLen + 2 + 2; // proto + lenByte + flag+cmd + serial + crc
  const header = Buffer.alloc(7);
  header[0] = packetLen & 0xff;
  header[1] = 0x80;
  header[2] = contentLen & 0xff;
  header.writeUInt32BE(0, 3); // server flag
  const serialBuf = Buffer.from([(serial >> 8) & 0xff, serial & 0xff]);
  const body = Buffer.concat([header, cmdBuf, serialBuf]);
  const crc = crcItu16(body);
  return Buffer.concat([
    Buffer.from([0x78, 0x78]),
    body,
    Buffer.from([(crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a]),
  ]);
}

export interface ParsedGt06Location {
  recordedAt: string;
  lat: number;
  lng: number;
  speedKmh: number;
  course: number;
  valid: boolean;
  ignition?: boolean;
}

/**
 * Parsea la sección GPS de paquetes GT06 0x12, 0x22, 0x16 y 0x26.
 */
export function parseGt06LocationPayload(protocol: number, payload: Buffer): ParsedGt06Location | null {
  if (payload.length < 18) return null;
  const year = 2000 + payload[0];
  const month = payload[1] - 1;
  const day = payload[2];
  const hour = payload[3];
  const minute = payload[4];
  const second = payload[5];
  const d = new Date(Date.UTC(year, month, day, hour, minute, second));
  const recordedAt = Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();

  // payload[6] = gpsInfoLen | satellites
  let lat = payload.readUInt32BE(7) / 1800000;
  let lng = payload.readUInt32BE(11) / 1800000;
  const speedKmh = payload[15];
  const flags = payload.readUInt16BE(16);

  const valid = (flags & 0x1000) !== 0;
  const isWest = (flags & 0x0800) !== 0;
  const isNorth = (flags & 0x0400) !== 0;
  const course = flags & 0x03ff;

  if (!isNorth) lat = -lat;
  if (isWest) lng = -lng;

  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

  let ignition: boolean | undefined;
  // Protocolo 0x22 incluye byte ACC después de LBS (offset variable: 26 si no hay 0x22 extendido corto)
  if ((protocol === 0x22 || protocol === 0x26) && payload.length >= 27) {
    ignition = payload[26] === 1;
  }

  return {
    recordedAt,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    speedKmh,
    course: course % 360,
    valid,
    ignition,
  };
}

function mapGt06AlarmByte(terminalInfo: number): AlarmType | null {
  const alarmCode = (terminalInfo >> 3) & 0x07;
  switch (alarmCode) {
    case 0x04:
      return 'sos';
    case 0x03:
      return 'low_battery';
    case 0x02:
      return 'power_cut';
    case 0x01:
      return 'unauthorized_movement';
    default:
      return null;
  }
}

interface ConnectedTracker {
  socket: net.Socket;
  uniqueId: string;
  serial: number;
  lastSeen: string;
}

/**
 * Servidor TCP GT06 nativo embebido en trackergpsX (puerto 5023 por defecto).
 * Permite recibir posiciones, ignición, batería y alarmas directamente de equipos físicos
 * (Concox VL03, Waygo/WanWay, GL06/Gnxys) y enviar comandos Relay,1# / Relay,0# sin
 * depender del Traccar antiguo.
 */
export class Gt06Server {
  private server: net.Server | null = null;
  private boundPort = 0;
  private connected = new Map<number, ConnectedTracker>();

  constructor(
    private db: AppDatabase,
    private positionService: PositionService,
    private alarmEngine: AlarmEngine
  ) {}

  isListening(): boolean {
    return this.server !== null && this.server.listening;
  }

  getPort(): number {
    return this.boundPort;
  }

  getConnectedCount(): number {
    return this.connected.size;
  }

  hasConnectedDevice(deviceId: number): boolean {
    const entry = this.connected.get(deviceId);
    return Boolean(entry && !entry.socket.destroyed);
  }

  sendCommand(deviceId: number, commandText: string): { sent: boolean; detail: string } {
    const entry = this.connected.get(deviceId);
    if (!entry || entry.socket.destroyed) {
      return { sent: false, detail: 'El GPS físico no está conectado directamente por TCP GT06 en este momento.' };
    }
    entry.serial = (entry.serial + 1) & 0xffff;
    const pkt = buildGt06CommandPacket(commandText, entry.serial || 1);
    entry.socket.write(pkt);
    return {
      sent: true,
      detail: `Comando "${commandText}" enviado directamente al GPS por socket TCP GT06 (${entry.uniqueId}).`,
    };
  }

  start(port = 5023): Promise<number> {
    if (this.server) return Promise.resolve(this.boundPort);
    return new Promise((resolve) => {
      const srv = net.createServer((socket) => this.handleSocket(socket));
      srv.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(
            `[GT06] Puerto ${port} ocupado por otro proceso. El API HTTP seguirá activo; libera el puerto o configura GT06_PORT.`
          );
        } else {
          console.warn(`[GT06] Error en servidor TCP:${port}:`, err.message);
        }
        this.server = null;
        this.boundPort = 0;
        resolve(0);
      });
      srv.listen(port, '0.0.0.0', () => {
        const addr = srv.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : port;
        this.server = srv;
        console.log(`  GT06 Directo: tcp://0.0.0.0:${this.boundPort} (VL03 / WanWay / GL06)`);
        resolve(this.boundPort);
      });
    });
  }

  stop(): Promise<void> {
    for (const entry of this.connected.values()) {
      entry.socket.destroy();
    }
    this.connected.clear();
    if (!this.server) return Promise.resolve();
    const srv = this.server;
    this.server = null;
    this.boundPort = 0;
    return new Promise((resolve) => {
      srv.close(() => resolve());
    });
  }

  private handleSocket(socket: net.Socket): void {
    let buffer: Buffer = Buffer.alloc(0);
    let deviceId: number | null = null;
    let uniqueId: string | null = null;
    let serial = 1;

    socket.setTimeout(10 * 60 * 1000);

    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      void this.drainBuffer(
        () => buffer,
        (next) => {
          buffer = next;
        },
        socket,
        {
          getDevice: () => ({ deviceId, uniqueId, serial }),
          setDevice: (id, uid, ser) => {
            deviceId = id;
            uniqueId = uid;
            serial = ser;
          },
        }
      ).catch((err) => {
        console.warn('[GT06] Error procesando trama:', (err as Error).message);
      });
    });

    const cleanup = () => {
      if (deviceId !== null) {
        const cur = this.connected.get(deviceId);
        if (cur && cur.socket === socket) {
          this.connected.delete(deviceId);
        }
      }
    };
    socket.on('close', cleanup);
    socket.on('timeout', () => {
      socket.destroy();
      cleanup();
    });
    socket.on('error', () => cleanup());
  }

  private async drainBuffer(
    getBuf: () => Buffer,
    setBuf: (b: Buffer) => void,
    socket: net.Socket,
    ctx: {
      getDevice: () => { deviceId: number | null; uniqueId: string | null; serial: number };
      setDevice: (id: number | null, uid: string | null, ser: number) => void;
    }
  ): Promise<void> {
    while (true) {
      const buf = getBuf();
      if (buf.length < 5) return;

      const isShort = buf[0] === 0x78 && buf[1] === 0x78;
      const isLong = buf[0] === 0x79 && buf[1] === 0x79;
      if (!isShort && !isLong) {
        // Descarta ruido hasta el próximo marcador 0x78 o 0x79
        let nextIdx = -1;
        for (let i = 1; i < buf.length - 1; i++) {
          if ((buf[i] === 0x78 && buf[i + 1] === 0x78) || (buf[i] === 0x79 && buf[i + 1] === 0x79)) {
            nextIdx = i;
            break;
          }
        }
        setBuf(nextIdx >= 0 ? buf.subarray(nextIdx) : Buffer.alloc(0));
        if (nextIdx < 0) return;
        continue;
      }

      const lenFieldSize = isShort ? 1 : 2;
      const length = isShort ? buf[2] : buf.readUInt16BE(2);
      const totalLen = 2 + lenFieldSize + length + 2; // start(2) + len + body(length) + stop(2)
      if (buf.length < totalLen) return;

      const frame = buf.subarray(0, totalLen);
      setBuf(buf.subarray(totalLen));

      const protoIdx = 2 + lenFieldSize;
      const protocol = frame[protoIdx];
      const payloadEnd = totalLen - 6; // antes de serial(2) + crc(2) + stop(2)
      const payload = frame.subarray(protoIdx + 1, Math.max(protoIdx + 1, payloadEnd));
      const frameSerial = frame.readUInt16BE(totalLen - 6);

      await this.handleFrame(protocol, payload, frameSerial, socket, ctx);
    }
  }

  private async handleFrame(
    protocol: number,
    payload: Buffer,
    frameSerial: number,
    socket: net.Socket,
    ctx: {
      getDevice: () => { deviceId: number | null; uniqueId: string | null; serial: number };
      setDevice: (id: number | null, uid: string | null, ser: number) => void;
    }
  ): Promise<void> {
    const state = ctx.getDevice();

    // 0x01: Login (IMEI BCD 8 bytes)
    if (protocol === 0x01 && payload.length >= 8) {
      const imei = decodeBcdImei(payload.subarray(0, 8));
      const device = await this.db.get<DeviceRow>('SELECT * FROM devices WHERE unique_id = ?', [imei]);
      if (!device) {
        console.warn(`[GT06] IMEI no registrado en trackergpsX: ${imei}`);
        return;
      }
      ctx.setDevice(device.id, imei, frameSerial);
      this.connected.set(device.id, {
        socket,
        uniqueId: imei,
        serial: frameSerial,
        lastSeen: new Date().toISOString(),
      });
      await this.db.run('UPDATE devices SET status = ? WHERE id = ?', ['online', device.id]);
      socket.write(buildGt06Ack(0x01, frameSerial));
      return;
    }

    if (state.deviceId === null) return;
    const entry = this.connected.get(state.deviceId);
    if (entry) entry.lastSeen = new Date().toISOString();

    // 0x13: Heartbeat / Estado (ignición + nivel de batería)
    if (protocol === 0x13) {
      if (payload.length >= 2) {
        const terminalInfo = payload[0];
        const voltageLevel = payload[1]; // 0..6
        const ignition = (terminalInfo & 0x02) !== 0;
        const batteryMap = [0, 10, 25, 45, 65, 85, 100];
        const battery = batteryMap[Math.min(6, Math.max(0, voltageLevel))];
        await this.db.run(
          'UPDATE devices SET status = ?, last_ignition = ?, last_battery = ? WHERE id = ?',
          ['online', ignition ? 1 : 0, battery, state.deviceId]
        );
      }
      socket.write(buildGt06Ack(0x13, frameSerial));
      return;
    }

    // 0x12 / 0x22: Posición GPS
    if (protocol === 0x12 || protocol === 0x22) {
      const loc = parseGt06LocationPayload(protocol, payload);
      if (loc && loc.lat !== 0 && loc.lng !== 0) {
        const existing = await this.db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [state.deviceId]);
        await this.positionService.ingest({
          deviceId: state.deviceId,
          lat: loc.lat,
          lng: loc.lng,
          altitude: 0,
          speedKmh: loc.speedKmh,
          course: loc.course,
          battery: existing?.last_battery ?? 100,
          ignition: loc.ignition ?? loc.speedKmh > 1,
          recordedAt: loc.recordedAt,
        });
      }
      return;
    }

    // 0x16 / 0x26: Posición GPS + Alarma
    if (protocol === 0x16 || protocol === 0x26) {
      const loc = parseGt06LocationPayload(protocol, payload);
      const existing = await this.db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [state.deviceId]);
      if (loc && loc.lat !== 0 && loc.lng !== 0) {
        await this.positionService.ingest({
          deviceId: state.deviceId,
          lat: loc.lat,
          lng: loc.lng,
          altitude: 0,
          speedKmh: loc.speedKmh,
          course: loc.course,
          battery: existing?.last_battery ?? 100,
          ignition: loc.ignition ?? loc.speedKmh > 1,
          recordedAt: loc.recordedAt,
        });
      }
      // En trama de alarma 0x16/0x26, terminalInfo suele estar en el byte length - 5
      const infoIdx = payload.length >= 26 ? payload.length - 5 : -1;
      if (infoIdx >= 0 && existing) {
        const alarm = mapGt06AlarmByte(payload[infoIdx]);
        if (alarm) {
          const refreshed =
            (await this.db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [state.deviceId])) || existing;
          await this.alarmEngine.triggerManualAlarm(refreshed, alarm);
        }
      }
      socket.write(buildGt06Ack(protocol, frameSerial));
    }
  }
}
