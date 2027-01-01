import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { AppDatabase } from '../db/database';
import { requireAuth } from '../middleware/auth';
import { AlarmEngine } from '../services/alarmEngine';
import { GpsSimulator, PositionService } from '../services/gpsSimulator';
import { LockScheduler } from '../services/lockScheduler';
import { DeviceRow } from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';

const simulatePositionSchema = z.object({
  deviceId: z.number().int().positive(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedKmh: z.number().min(0).max(300).default(0),
  battery: z.number().min(0).max(100).optional(),
  ignition: z.boolean().optional(),
  address: z.string().max(200).optional(),
  recordedAt: z.string().optional(),
});

const triggerAlarmSchema = z.object({
  deviceId: z.number().int().positive(),
  type: z.enum([
    'overspeed',
    'geofence_exit',
    'geofence_enter',
    'unauthorized_movement',
    'low_battery',
    'power_cut',
    'sos',
    'ignition_on',
    'ignition_off',
    'movement_start',
    'idle_time',
    'offline',
  ]),
  message: z.string().max(300).optional(),
});

/**
 * Endpoints dedicados para que el usuario y tests automatizados prueben
 * posiciones GPS, alarmas, bloqueo diferido y el scheduler por hora sin necesitar hardware.
 */
export function createTestRouter(
  db: AppDatabase,
  positionService: PositionService,
  alarmEngine: AlarmEngine,
  lockScheduler: LockScheduler,
  simulator: GpsSimulator
): Router {
  const router = Router();
  router.use(requireAuth(db), (req, res, next) => {
    if (!env.ALLOW_CLIENT_SANDBOX && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'El simulador está restringido a administradores en producción.' });
      return;
    }
    next();
  });

  const checkOwner = async (reqUser: { id: number; role: string }, deviceId: number) => {
    const device = await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [deviceId]);
    if (!device) return { errorStatus: 404, error: 'Dispositivo no encontrado.' };
    if (reqUser.role !== 'admin' && device.owner_id !== reqUser.id) {
      return { errorStatus: 403, error: 'Acceso denegado: dispositivo de otro cliente.' };
    }
    return { device };
  };

  router.post(
    '/simulate-position',
    asyncHandler(async (req, res) => {
      const parsed = simulatePositionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const check = await checkOwner(req.user!, parsed.data.deviceId);
      if (!check.device) {
        res.status(check.errorStatus!).json({ error: check.error });
        return;
      }

      const result = await positionService.ingest(parsed.data);
      res.status(201).json(result);
    })
  );

  router.post(
    '/trigger-alarm',
    asyncHandler(async (req, res) => {
      const parsed = triggerAlarmSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const check = await checkOwner(req.user!, parsed.data.deviceId);
      if (!check.device) {
        res.status(check.errorStatus!).json({ error: check.error });
        return;
      }

      const notif = await alarmEngine.triggerManualAlarm(
        check.device,
        parsed.data.type,
        parsed.data.message
      );
      res.status(201).json({ notification: notif });
    })
  );

  router.post(
    '/run-scheduler',
    asyncHandler(async (req, res) => {
      const iso = typeof req.body?.simulatedIsoDate === 'string' ? req.body.simulatedIsoDate : undefined;
      const referenceDate = iso ? new Date(iso) : new Date();
      if (Number.isNaN(referenceDate.getTime())) {
        res.status(400).json({ error: 'simulatedIsoDate no es una fecha ISO válida.' });
        return;
      }

      const actions = await lockScheduler.evaluateSchedules(referenceDate);
      res.json({
        evaluatedAt: referenceDate.toISOString(),
        actionsCount: actions.length,
        actions,
      });
    })
  );

  router.get('/simulator', (_req, res) => {
    res.json({ running: simulator.isRunning(), intervalMs: env.SIMULATOR_INTERVAL_MS });
  });

  router.post('/simulator', (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    if (enabled) {
      simulator.start(env.SIMULATOR_INTERVAL_MS);
    } else {
      simulator.stop();
    }
    res.json({ running: simulator.isRunning() });
  });

  return router;
}
