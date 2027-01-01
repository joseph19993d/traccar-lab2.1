import { AppDatabase } from './database';
import { hashPassword } from '../utils/auth';
import { computeBearingDegrees } from '../utils/geo';

interface SeedPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  battery: number;
  ignition: number;
  address: string;
}

/**
 * Genera una ruta urbana realista a partir de un punto inicial y waypoints.
 */
function buildRoute(waypoints: Array<[number, number, number, string]>): SeedPoint[] {
  const points: SeedPoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lat1, lng1, spd1, addr] = waypoints[i];
    const [lat2, lng2, spd2] = waypoints[i + 1];
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const lat = Number((lat1 + (lat2 - lat1) * t).toFixed(6));
      const lng = Number((lng1 + (lng2 - lng1) * t).toFixed(6));
      const speedKmh = Math.round(spd1 + (spd2 - spd1) * t);
      points.push({
        lat,
        lng,
        speedKmh,
        battery: Math.max(40, Math.round(98 - points.length * 0.4)),
        ignition: speedKmh > 0 ? 1 : 0,
        address: addr,
      });
    }
  }
  const last = waypoints[waypoints.length - 1];
  points.push({
    lat: last[0],
    lng: last[1],
    speedKmh: last[2],
    battery: 82,
    ignition: last[2] > 0 ? 1 : 0,
    address: last[3],
  });
  return points;
}

/**
 * Siembra datos demo iniciales si la base de datos está vacía:
 *  - 1 Administrador (acceso global)
 *  - 2 Clientes aislados (Carlos y Laura)
 *  - 3 Motos con rutas históricas realistas (Bogotá y Medellín)
 *  - Alarmas activas, notificaciones iniciales y un bloqueo programado nocturno
 */
export async function seedDatabase(db: AppDatabase): Promise<void> {
  const existing = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
  if (existing && existing.count > 0) return;

  const now = new Date();
  const isoNow = now.toISOString();

  // 0. Empresas demo (Multi-Empresa: cada empresa tiene un cupo máximo de vehículos)
  const emp1Res = await db.run(
    `INSERT INTO companies (name, tax_id, max_vehicles, contact_email, phone, active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    ['Domicilios Rápidos S.A.S.', '901.234.567-8', 25, 'flota@domiciliosrapidos.co', '+57 601 555 0100', isoNow]
  );
  const emp2Res = await db.run(
    `INSERT INTO companies (name, tax_id, max_vehicles, contact_email, phone, active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    ['MotoExpress Medellín', '900.987.654-3', 15, 'ops@motoexpress.co', '+57 604 555 0200', isoNow]
  );

  // 1. Usuarios demo
  const adminRes = await db.run(
    `INSERT INTO users (company_id, name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
     VALUES (NULL, ?, ?, ?, 'admin', ?, 'America/Bogota', 1, ?, ?)`,
    ['Administrador MotoTrack', 'admin@mototrack.gps', hashPassword('Admin1234!'), '+57 300 000 0001', isoNow, isoNow]
  );

  const carlosRes = await db.run(
    `INSERT INTO users (company_id, name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'client', ?, 'America/Bogota', 1, ?, ?)`,
    [emp1Res.lastInsertId, 'Carlos Méndez', 'carlos@cliente.gps', hashPassword('Cliente1234!'), '+57 310 555 1234', isoNow, isoNow]
  );

  const lauraRes = await db.run(
    `INSERT INTO users (company_id, name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'client', ?, 'America/Bogota', 1, ?, ?)`,
    [emp2Res.lastInsertId, 'Laura Gómez', 'laura@cliente.gps', hashPassword('Cliente1234!'), '+57 320 444 9876', isoNow, isoNow]
  );

  // 2. Rutas históricas realistas
  const routeBogota1 = buildRoute([
    [4.6097, -74.0817, 0, 'Plaza de Bolívar, Bogotá'],
    [4.6243, -74.0725, 38, 'Calle 26 con Carrera 13, Bogotá'],
    [4.6486, -74.0628, 48, 'Av. Caracas con Calle 57, Chapinero'],
    [4.6768, -74.0545, 52, 'Carrera 15 con Calle 93, Bogotá'],
    [4.6962, -74.0419, 34, 'Autopista Norte con Calle 116, Usaquén'],
    [4.7110, -74.0721, 28, 'Suba - Av. Suba con Calle 127, Bogotá'],
  ]);

  const routeBogota2 = buildRoute([
    [4.6533, -74.0836, 0, 'Estadio El Campín, Bogotá'],
    [4.6615, -74.0952, 42, 'Av. El Dorado con Carrera 50'],
    [4.6698, -74.1088, 55, 'Calle 26 con Av. Boyacá'],
    [4.6852, -74.1154, 18, 'Av. Boyacá con Calle 63, Engativá'],
    [4.6915, -74.1102, 0, 'Parqueadero Centro Comercial Titán, Bogotá'],
  ]);

  const routeMedellin = buildRoute([
    [6.2442, -75.5812, 0, 'Estación Estadio, Medellín'],
    [6.2355, -75.5754, 44, 'Av. Regional, Medellín'],
    [6.2191, -75.5698, 50, 'Sector Ciudad del Río, Medellín'],
    [6.2088, -75.5669, 30, 'Parque Lleras, El Poblado, Medellín'],
  ]);

  const insertDeviceWithRoute = async (params: {
    ownerId: number;
    companyId: number;
    uniqueId: string;
    name: string;
    plate: string;
    brand: string;
    model: string;
    speedLimit: number;
    geofence: [number, number, number];
    status: 'online' | 'offline';
    engineLocked: number;
    route: SeedPoint[];
  }) => {
    const last = params.route[params.route.length - 1];
    const prev = params.route[Math.max(0, params.route.length - 2)];
    const course = Math.round(computeBearingDegrees(prev.lat, prev.lng, last.lat, last.lng));
    const devRes = await db.run(
      `INSERT INTO devices (
        owner_id, company_id, traccar_device_id, unique_id, name, plate, brand, model, vehicle_type,
        plan_name, monthly_fee, billing_status, billing_action,
        status, engine_locked, pending_lock, speed_limit_kmh,
        geofence_lat, geofence_lng, geofence_radius_m,
        last_lat, last_lng, last_speed_kmh, last_course, last_battery, last_ignition,
        last_address, last_update, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'moto', 'Plan Pro Mensual', 45000, 'paid', 'warn_only', ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.ownerId,
        params.companyId,
        params.uniqueId,
        params.name,
        params.plate,
        params.brand,
        params.model,
        params.status,
        params.engineLocked,
        params.speedLimit,
        params.geofence[0],
        params.geofence[1],
        params.geofence[2],
        last.lat,
        last.lng,
        last.speedKmh,
        course,
        last.battery,
        last.ignition,
        last.address,
        isoNow,
        isoNow,
      ]
    );

    const deviceId = devRes.lastInsertId;
    const totalPts = params.route.length;
    for (let idx = 0; idx < totalPts; idx++) {
      const pt = params.route[idx];
      const ts = new Date(now.getTime() - (totalPts - 1 - idx) * 3 * 60 * 1000).toISOString();
      const next = params.route[Math.min(totalPts - 1, idx + 1)];
      const ptCourse =
        idx < totalPts - 1 ? Math.round(computeBearingDegrees(pt.lat, pt.lng, next.lat, next.lng)) : course;
      await db.run(
        `INSERT INTO positions (device_id, lat, lng, altitude, speed_kmh, course, battery, ignition, address, recorded_at)
         VALUES (?, ?, ?, 2600, ?, ?, ?, ?, ?, ?)`,
        [deviceId, pt.lat, pt.lng, pt.speedKmh, ptCourse, pt.battery, pt.ignition, pt.address, ts]
      );
    }

    // Reglas de alarma por defecto estilo plataforma profesional (con nombre claro)
    const defaultAlarms: Array<[string, string, number | null]> = [
      ['Exceso de Velocidad', 'overspeed', params.speedLimit],
      ['Salida de Zona Segura', 'geofence_exit', params.geofence[2]],
      ['Entrada a Zona Segura', 'geofence_enter', params.geofence[2]],
      ['Movimiento No Autorizado', 'unauthorized_movement', null],
      ['Batería Baja', 'low_battery', 20],
      ['Desconexión de Batería', 'power_cut', null],
      ['Encendido de Vehículo', 'ignition_on', null],
      ['Apagado de Vehículo', 'ignition_off', null],
      ['Alerta S.O.S', 'sos', null],
    ];
    for (const [name, type, threshold] of defaultAlarms) {
      await db.run(
        `INSERT INTO alarm_rules (device_id, name, type, enabled, threshold_value, notify_web, notify_push, created_at)
         VALUES (?, ?, ?, 1, ?, 1, 1, ?)`,
        [deviceId, name, type, threshold, isoNow]
      );
    }

    return deviceId;
  };

  // Motos de Carlos (Cliente 1 — Domicilios Rápidos S.A.S.)
  const moto1Id = await insertDeviceWithRoute({
    ownerId: carlosRes.lastInsertId,
    companyId: emp1Res.lastInsertId,
    uniqueId: '356938035643809',
    name: 'Yamaha MT-03',
    plate: 'ABC-12F',
    brand: 'Yamaha',
    model: 'MT-03 2024',
    speedLimit: 80,
    geofence: [4.6768, -74.0545, 7000],
    status: 'online',
    engineLocked: 0,
    route: routeBogota1,
  });

  const moto2Id = await insertDeviceWithRoute({
    ownerId: carlosRes.lastInsertId,
    companyId: emp1Res.lastInsertId,
    uniqueId: '356938035643810',
    name: 'Honda CB190R',
    plate: 'XYZ-89G',
    brand: 'Honda',
    model: 'CB190R 2023',
    speedLimit: 70,
    geofence: [4.6915, -74.1102, 5000],
    status: 'online',
    engineLocked: 1,
    route: routeBogota2,
  });

  // Moto de Laura (Cliente 2 — MotoExpress Medellín, aislada de Carlos)
  const moto3Id = await insertDeviceWithRoute({
    ownerId: lauraRes.lastInsertId,
    companyId: emp2Res.lastInsertId,
    uniqueId: '356938035643820',
    name: 'Suzuki Gixxer 250',
    plate: 'KLM-45H',
    brand: 'Suzuki',
    model: 'Gixxer SF 250',
    speedLimit: 75,
    geofence: [6.2191, -75.5698, 6000],
    status: 'online',
    engineLocked: 0,
    route: routeMedellin,
  });

  // Horario de bloqueo nocturno de ejemplo en la Yamaha MT-03 de Carlos
  await db.run(
    `INSERT INTO lock_schedules (
      device_id, name, lock_time, unlock_time, days_of_week, timezone, safe_max_speed_kmh, enabled, created_at
    ) VALUES (?, ?, '23:00', '05:30', ?, 'America/Bogota', 10, 1, ?)`,
    [
      moto1Id,
      'Bloqueo Nocturno Automático',
      JSON.stringify(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']),
      isoNow,
    ]
  );

  // Bitácora de comando inicial
  await db.run(
    `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
     VALUES (?, ?, 'engineStop', 'manual', 'sent', 'Motor bloqueado de forma preventiva desde la app web (modo simulador)', ?)`,
    [moto2Id, carlosRes.lastInsertId, isoNow]
  );

  // Notificaciones de bienvenida / ejemplo
  await db.run(
    `INSERT INTO notifications (user_id, device_id, type, severity, title, message, lat, lng, is_read, created_at)
     VALUES (?, ?, 'system', 'info', 'Plataforma MotoTrack lista', 'Tu moto Yamaha MT-03 está transmitiendo en línea. Puedes configurar geocercas y horarios de bloqueo.', 4.7110, -74.0721, 0, ?)`,
    [carlosRes.lastInsertId, moto1Id, isoNow]
  );
  await db.run(
    `INSERT INTO notifications (user_id, device_id, type, severity, title, message, lat, lng, is_read, created_at)
     VALUES (?, ?, 'engine_locked', 'warning', 'Motor bloqueado — Honda CB190R', 'La moto XYZ-89G se encuentra con corte de motor activo.', 4.6915, -74.1102, 0, ?)`,
    [carlosRes.lastInsertId, moto2Id, isoNow]
  );
  await db.run(
    `INSERT INTO notifications (user_id, device_id, type, severity, title, message, lat, lng, is_read, created_at)
     VALUES (?, ?, 'system', 'info', 'Bienvenida a MotoTrack GPS', 'Tu Suzuki Gixxer 250 (KLM-45H) está vinculada de forma privada a tu cuenta.', 6.2088, -75.5669, 0, ?)`,
    [lauraRes.lastInsertId, moto3Id, isoNow]
  );
  await db.run(
    `INSERT INTO notifications (user_id, device_id, type, severity, title, message, lat, lng, is_read, created_at)
     VALUES (?, ?, 'admin_info', 'info', 'Resumen inicial de flota', 'Sistema inicializado con 2 clientes y 3 motos activas. Usa el panel Admin o Swagger /docs para gestionar todo.', 4.7110, -74.0721, 0, ?)`,
    [adminRes.lastInsertId, moto1Id, isoNow]
  );

  // Medios de pago demo editables desde Admin -> Modo Profesional
  const existingMethods = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM payment_methods');
  if (!existingMethods || existingMethods.count === 0) {
    await db.run(
      `INSERT INTO payment_methods (name, type, account_holder, account_number, instructions, payment_url, enabled, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [
        'Nequi',
        'nequi',
        'MotoTrack GPS S.A.S.',
        '300 000 0000',
        'Envía el comprobante por WhatsApp indicando tu placa.',
        null,
        isoNow,
      ]
    );
    await db.run(
      `INSERT INTO payment_methods (name, type, account_holder, account_number, instructions, payment_url, enabled, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 2, ?)`,
      [
        'Bancolombia Ahorros',
        'bank',
        'MotoTrack GPS S.A.S.',
        '123-456789-00',
        'Transferencia PSE o corresponsal bancario. Envíamos confirmación al activar.',
        null,
        isoNow,
      ]
    );
  }
}
