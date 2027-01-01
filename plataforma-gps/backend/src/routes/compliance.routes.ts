import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAuth } from '../middleware/auth';
import { ComplianceScheduler } from '../services/complianceScheduler';
import { PICO_PLACA_CITY_CATALOG, PicoPlacaService } from '../services/picoPlacaService';
import {
  DeviceRow,
  LEGAL_DOC_TYPES,
  PICO_PLACA_CITIES,
  PicoPlacaConfigRow,
  VehicleDocumentRow,
  toPicoPlacaConfigDTO,
  toVehicleDocumentDTO,
} from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';
import { logAudit } from '../utils/audit';

const ALLOWED_DOC_DATA_URL = /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i;

const documentCreateSchema = z.object({
  deviceId: z.number().int().positive(),
  docType: z.enum(LEGAL_DOC_TYPES),
  title: z.string().max(120).nullable().optional(),
  documentNumber: z.string().max(80).nullable().optional(),
  issuer: z.string().max(120).nullable().optional(),
  issuedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD')
    .nullable()
    .optional(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de vencimiento inválida (YYYY-MM-DD)'),
  fileData: z
    .string()
    .max(280000)
    .refine((v) => ALLOWED_DOC_DATA_URL.test(v), 'Solo imágenes WebP, JPEG o PNG')
    .nullable()
    .optional(),
  fileName: z.string().max(160).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  notifyDays: z.array(z.number().int().min(0).max(365)).min(1).max(10).optional(),
});

const documentUpdateSchema = documentCreateSchema.omit({ deviceId: true }).partial();

const picoPlacaSchema = z.object({
  enabled: z.boolean().optional(),
  city: z.enum(PICO_PLACA_CITIES).optional(),
  exempt: z.boolean().optional(),
  exemptReason: z.string().max(180).nullable().optional(),
  customDays: z.array(z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'])).optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm').optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm').optional(),
  notifyMorning: z.boolean().optional(),
  notifyOnMovement: z.boolean().optional(),
});

export function createComplianceRouter(
  db: AppDatabase,
  picoPlacaService: PicoPlacaService,
  complianceScheduler: ComplianceScheduler
): Router {
  const router = Router();
  const auth = requireAuth(db);

  async function canAccessDevice(userId: number, role: string, deviceId: number): Promise<DeviceRow | null> {
    const dev = await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [deviceId]);
    if (!dev) return null;
    if (role === 'admin' || dev.owner_id === userId) return dev;
    return null;
  }

  // =========================================================================
  // DOCUMENTOS LEGALES (SOAT, Tecnomecánica, Licencia, Póliza, Impuesto)
  // =========================================================================
  router.get(
    '/documents',
    auth,
    asyncHandler(async (req, res) => {
      const deviceIdFilter = req.query.deviceId ? Number(req.query.deviceId) : null;
      let rows: VehicleDocumentRow[];

      if (req.user!.role === 'admin') {
        rows =
          deviceIdFilter && Number.isInteger(deviceIdFilter) && deviceIdFilter > 0
            ? await db.all<VehicleDocumentRow>(
                `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
                 FROM vehicle_documents vd
                 JOIN devices d ON d.id = vd.device_id
                 WHERE vd.device_id = ?
                 ORDER BY vd.expires_at ASC`,
                [deviceIdFilter]
              )
            : await db.all<VehicleDocumentRow>(
                `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
                 FROM vehicle_documents vd
                 JOIN devices d ON d.id = vd.device_id
                 ORDER BY vd.expires_at ASC`
              );
      } else {
        rows =
          deviceIdFilter && Number.isInteger(deviceIdFilter) && deviceIdFilter > 0
            ? await db.all<VehicleDocumentRow>(
                `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
                 FROM vehicle_documents vd
                 JOIN devices d ON d.id = vd.device_id
                 WHERE d.owner_id = ? AND vd.device_id = ?
                 ORDER BY vd.expires_at ASC`,
                [req.user!.id, deviceIdFilter]
              )
            : await db.all<VehicleDocumentRow>(
                `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
                 FROM vehicle_documents vd
                 JOIN devices d ON d.id = vd.device_id
                 WHERE d.owner_id = ?
                 ORDER BY vd.expires_at ASC`,
                [req.user!.id]
              );
      }

      res.json(rows.map((r) => toVehicleDocumentDTO(r)));
    })
  );

  router.post(
    '/documents',
    auth,
    asyncHandler(async (req, res) => {
      const parsed = documentCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos del documento inválidos', details: parsed.error.flatten() });
        return;
      }
      const device = await canAccessDevice(req.user!.id, req.user!.role, parsed.data.deviceId);
      if (!device) {
        res.status(403).json({ error: 'No tienes acceso a este vehículo.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const notifyDays = parsed.data.notifyDays ?? [30, 15, 7, 1];
      const inserted = await db.run(
        `INSERT INTO vehicle_documents (
          device_id, doc_type, title, document_number, issuer, issued_at, expires_at,
          file_data, file_name, notes, notify_days_json, last_notified_milestone,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [
          device.id,
          parsed.data.docType,
          parsed.data.title?.trim() || null,
          parsed.data.documentNumber?.trim() || null,
          parsed.data.issuer?.trim() || null,
          parsed.data.issuedAt ?? null,
          parsed.data.expiresAt,
          parsed.data.fileData ?? null,
          parsed.data.fileName?.trim() || null,
          parsed.data.notes?.trim() || null,
          JSON.stringify(notifyDays),
          nowIso,
          nowIso,
        ]
      );

      const row = (await db.get<VehicleDocumentRow>(
        `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
         FROM vehicle_documents vd
         JOIN devices d ON d.id = vd.device_id
         WHERE vd.id = ?`,
        [inserted.lastInsertId]
      ))!;

      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'document_create',
        targetType: 'device',
        targetId: device.id,
        detail: `Documento ${parsed.data.docType} agregado en ${device.name} (vence ${parsed.data.expiresAt})`,
        ipAddress: req.ip,
      });

      res.status(201).json(toVehicleDocumentDTO(row));
    })
  );

  router.put(
    '/documents/:id',
    auth,
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<VehicleDocumentRow>(
        'SELECT * FROM vehicle_documents WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Documento no encontrado.' });
        return;
      }
      const device = await canAccessDevice(req.user!.id, req.user!.role, existing.device_id);
      if (!device) {
        res.status(403).json({ error: 'No tienes permiso para editar este documento.' });
        return;
      }

      const parsed = documentUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const nextExpires = parsed.data.expiresAt ?? existing.expires_at;
      const resetMilestone = nextExpires.slice(0, 10) !== existing.expires_at.slice(0, 10);
      const nowIso = new Date().toISOString();

      await db.run(
        `UPDATE vehicle_documents SET
           doc_type = ?, title = ?, document_number = ?, issuer = ?,
           issued_at = ?, expires_at = ?, file_data = ?, file_name = ?,
           notes = ?, notify_days_json = ?, last_notified_milestone = ?, updated_at = ?
         WHERE id = ?`,
        [
          parsed.data.docType ?? existing.doc_type,
          parsed.data.title !== undefined ? parsed.data.title?.trim() || null : existing.title,
          parsed.data.documentNumber !== undefined
            ? parsed.data.documentNumber?.trim() || null
            : existing.document_number,
          parsed.data.issuer !== undefined ? parsed.data.issuer?.trim() || null : existing.issuer,
          parsed.data.issuedAt !== undefined ? parsed.data.issuedAt : existing.issued_at,
          nextExpires,
          parsed.data.fileData !== undefined ? parsed.data.fileData : existing.file_data,
          parsed.data.fileName !== undefined
            ? parsed.data.fileName?.trim() || null
            : existing.file_name,
          parsed.data.notes !== undefined ? parsed.data.notes?.trim() || null : existing.notes,
          parsed.data.notifyDays ? JSON.stringify(parsed.data.notifyDays) : existing.notify_days_json,
          resetMilestone ? null : existing.last_notified_milestone,
          nowIso,
          id,
        ]
      );

      const updated = (await db.get<VehicleDocumentRow>(
        `SELECT vd.*, d.name AS device_name, d.plate AS device_plate
         FROM vehicle_documents vd
         JOIN devices d ON d.id = vd.device_id
         WHERE vd.id = ?`,
        [id]
      ))!;
      res.json(toVehicleDocumentDTO(updated));
    })
  );

  router.delete(
    '/documents/:id',
    auth,
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<VehicleDocumentRow>(
        'SELECT * FROM vehicle_documents WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Documento no encontrado.' });
        return;
      }
      const device = await canAccessDevice(req.user!.id, req.user!.role, existing.device_id);
      if (!device) {
        res.status(403).json({ error: 'No tienes permiso para eliminar este documento.' });
        return;
      }
      await db.run('DELETE FROM vehicle_documents WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // =========================================================================
  // PICO Y PLACA (COLOMBIA — con API pública de festivos + validación)
  // =========================================================================
  router.get(
    '/pico-placa',
    auth,
    asyncHandler(async (req, res) => {
      const devices =
        req.user!.role === 'admin'
          ? await db.all<DeviceRow>('SELECT * FROM devices ORDER BY id ASC')
          : await db.all<DeviceRow>('SELECT * FROM devices WHERE owner_id = ? ORDER BY id ASC', [
              req.user!.id,
            ]);

      const cfgRows = await db.all<PicoPlacaConfigRow>('SELECT * FROM pico_placa_configs');
      const cfgByDev = new Map(cfgRows.map((c) => [c.device_id, toPicoPlacaConfigDTO(c)]));

      const now = new Date();
      const tomorrow = new Date(now.getTime() + 86_400_000);
      const holidays = await picoPlacaService.getColombianHolidays(now.getUTCFullYear());

      const items = [];
      for (const d of devices) {
        const cfg = cfgByDev.get(d.id) ?? {
          deviceId: d.id,
          enabled: false,
          city: 'bogota' as const,
          exempt: false,
          exemptReason: null,
          customDays: [],
          startTime: '06:00',
          endTime: '21:00',
          notifyMorning: true,
          notifyOnMovement: true,
          lastAlertDate: null,
          lastMovementAlertDate: null,
          updatedAt: null,
        };
        const [today, tomorrowStatus] = await Promise.all([
          picoPlacaService.evaluateForDevice({
            plate: d.plate,
            vehicleType: d.vehicle_type,
            config: cfg,
            referenceDate: now,
          }),
          picoPlacaService.evaluateForDevice({
            plate: d.plate,
            vehicleType: d.vehicle_type,
            config: cfg,
            referenceDate: tomorrow,
          }),
        ]);
        items.push({
          deviceId: d.id,
          deviceName: d.name,
          plate: d.plate,
          vehicleType: d.vehicle_type,
          iconKey: d.icon_key || 'moto_urban',
          iconColor: d.icon_color ?? null,
          config: cfg,
          today,
          tomorrow: tomorrowStatus,
        });
      }

      res.json({
        holidaySource: holidays.source,
        holidaysCount: holidays.dates.size,
        cities: PICO_PLACA_CITY_CATALOG,
        items,
      });
    })
  );

  router.put(
    '/pico-placa/:deviceId',
    auth,
    asyncHandler(async (req, res) => {
      const deviceId = Number(req.params.deviceId);
      const device = await canAccessDevice(req.user!.id, req.user!.role, deviceId);
      if (!device) {
        res.status(403).json({ error: 'No tienes acceso a este vehículo.' });
        return;
      }

      const parsed = picoPlacaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Configuración inválida', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.get<PicoPlacaConfigRow>(
        'SELECT * FROM pico_placa_configs WHERE device_id = ?',
        [deviceId]
      );
      const nowIso = new Date().toISOString();

      if (existing) {
        await db.run(
          `UPDATE pico_placa_configs SET
             enabled = ?, city = ?, exempt = ?, exempt_reason = ?, custom_days_json = ?,
             start_time = ?, end_time = ?, notify_morning = ?, notify_on_movement = ?,
             last_alert_date = NULL, updated_at = ?
           WHERE device_id = ?`,
          [
            parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
            parsed.data.city ?? existing.city,
            parsed.data.exempt !== undefined ? (parsed.data.exempt ? 1 : 0) : existing.exempt,
            parsed.data.exemptReason !== undefined
              ? parsed.data.exemptReason?.trim() || null
              : existing.exempt_reason,
            parsed.data.customDays
              ? JSON.stringify(parsed.data.customDays)
              : existing.custom_days_json,
            parsed.data.startTime ?? existing.start_time,
            parsed.data.endTime ?? existing.end_time,
            parsed.data.notifyMorning !== undefined
              ? parsed.data.notifyMorning
                ? 1
                : 0
              : existing.notify_morning,
            parsed.data.notifyOnMovement !== undefined
              ? parsed.data.notifyOnMovement
                ? 1
                : 0
              : existing.notify_on_movement,
            nowIso,
            deviceId,
          ]
        );
      } else {
        await db.run(
          `INSERT INTO pico_placa_configs (
            device_id, enabled, city, exempt, exempt_reason, custom_days_json,
            start_time, end_time, notify_morning, notify_on_movement,
            last_alert_date, last_movement_alert_date, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
          [
            deviceId,
            parsed.data.enabled ? 1 : 0,
            parsed.data.city ?? 'bogota',
            parsed.data.exempt ? 1 : 0,
            parsed.data.exemptReason?.trim() || null,
            parsed.data.customDays ? JSON.stringify(parsed.data.customDays) : null,
            parsed.data.startTime ?? '06:00',
            parsed.data.endTime ?? '21:00',
            parsed.data.notifyMorning === false ? 0 : 1,
            parsed.data.notifyOnMovement === false ? 0 : 1,
            nowIso,
          ]
        );
      }

      const savedRow = (await db.get<PicoPlacaConfigRow>(
        'SELECT * FROM pico_placa_configs WHERE device_id = ?',
        [deviceId]
      ))!;
      const cfg = toPicoPlacaConfigDTO(savedRow);
      const today = await picoPlacaService.evaluateForDevice({
        plate: device.plate,
        vehicleType: device.vehicle_type,
        config: cfg,
      });

      res.json({ config: cfg, today });
    })
  );

  // Ejecutar manualmente revisión de documentos (30/15/7/1d) y alertas diarias de Pico y Placa
  router.post(
    '/check',
    auth,
    asyncHandler(async (_req, res) => {
      const result = await complianceScheduler.evaluateAll(new Date());
      res.json(result);
    })
  );

  return router;
}
