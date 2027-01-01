import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { TraccarSyncService } from '../services/traccarSyncService';
import {
  AuditLogRow,
  CompanyRow,
  DeviceRow,
  User,
  toAuditLogDTO,
  toCompanyDTO,
  toDeviceDTO,
  toPublicUser,
} from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';
import { logAudit } from '../utils/audit';
import { hashPassword } from '../utils/auth';

const createCompanySchema = z.object({
  name: z.string().min(2).max(120),
  taxId: z.string().max(40).optional().nullable(),
  maxVehicles: z.number().int().min(1).max(10000).default(50),
  contactEmail: z.string().email().optional().nullable().or(z.literal('')),
  phone: z.string().max(40).optional().nullable(),
  active: z.boolean().optional(),
});

const updateCompanySchema = createCompanySchema.partial();

const createUserSchema = z.object({
  companyId: z.number().int().positive().nullable().optional(),
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  role: z.enum(['admin', 'client']).default('client'),
  phone: z.string().max(40).optional().nullable(),
  timezone: z.string().max(64).optional(),
  active: z.boolean().optional(),
});

const updateUserSchema = z.object({
  companyId: z.number().int().positive().nullable().optional(),
  name: z.string().min(2).max(120).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).max(128).optional(),
  role: z.enum(['admin', 'client']).optional(),
  phone: z.string().max(40).optional().nullable(),
  timezone: z.string().max(64).optional(),
  active: z.boolean().optional(),
});

const assignDeviceSchema = z.object({
  ownerId: z.number().int().positive(),
  companyId: z.number().int().positive().nullable().optional(),
});

export function createAdminRouter(db: AppDatabase, traccarSync?: TraccarSyncService): Router {
  const router = Router();
  router.use(requireAuth(db), requireAdmin);

  // Sincronización manual de dispositivos y posiciones desde Traccar real (por IMEI)
  router.post(
    '/traccar/sync',
    asyncHandler(async (_req, res) => {
      if (!traccarSync) {
        res.status(503).json({ error: 'Servicio de sincronización Traccar no disponible.' });
        return;
      }
      const result = await traccarSync.syncNow();
      res.json(result);
    })
  );

  // KPIs globales del servidor
  router.get(
    '/dashboard',
    asyncHandler(async (_req, res) => {
      const totalClients =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE role = 'client'`))?.c || 0;
      const activeClients =
        (
          await db.get<{ c: number }>(
            `SELECT COUNT(*) AS c FROM users WHERE role = 'client' AND active = 1`
          )
        )?.c || 0;
      const totalDevices = (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices`))?.c || 0;
      const onlineDevices =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE status = 'online'`))?.c || 0;
      const lockedDevices =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE engine_locked = 1`))?.c || 0;
      const pendingLockDevices =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE pending_lock = 1`))?.c || 0;
      const unreadNotifications =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM notifications WHERE is_read = 0`))?.c || 0;
      const activeSchedules =
        (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM lock_schedules WHERE enabled = 1`))?.c || 0;
      const totalPositions = (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM positions`))?.c || 0;
      const totalCompanies = (await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM companies`))?.c || 0;
      const expiredDevices =
        (
          await db.get<{ c: number }>(
            `SELECT COUNT(*) AS c FROM devices WHERE expires_at IS NOT NULL AND expires_at < ?`,
            [new Date().toISOString()]
          )
        )?.c || 0;

      res.json({
        totalCompanies,
        totalClients,
        activeClients,
        totalDevices,
        onlineDevices,
        lockedDevices,
        pendingLockDevices,
        expiredDevices,
        unreadNotifications,
        activeSchedules,
        totalPositions,
      });
    })
  );

  // =========================================================================
  // EMPRESAS (Multi-Empresa: cada empresa tiene un cupo máximo de vehículos)
  // =========================================================================
  const getCompanyJoined = (id: number) =>
    db.get<CompanyRow>(
      `SELECT c.*,
         (SELECT COUNT(*) FROM devices d WHERE d.company_id = c.id) AS vehicle_count,
         (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS user_count
       FROM companies c WHERE c.id = ?`,
      [id]
    );

  router.get(
    '/companies',
    asyncHandler(async (_req, res) => {
      const rows = await db.all<CompanyRow>(`
        SELECT c.*,
          (SELECT COUNT(*) FROM devices d WHERE d.company_id = c.id) AS vehicle_count,
          (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS user_count
        FROM companies c
        ORDER BY c.name ASC
      `);
      res.json(rows.map(toCompanyDTO));
    })
  );

  router.post(
    '/companies',
    asyncHandler(async (req, res) => {
      const parsed = createCompanySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos de empresa inválidos', details: parsed.error.flatten() });
        return;
      }

      const exists = await db.get<{ id: number }>(
        'SELECT id FROM companies WHERE lower(name) = ?',
        [parsed.data.name.trim().toLowerCase()]
      );
      if (exists) {
        res.status(409).json({ error: 'Ya existe una empresa registrada con ese nombre.' });
        return;
      }

      const now = new Date().toISOString();
      const inserted = await db.run(
        `INSERT INTO companies (name, tax_id, max_vehicles, contact_email, phone, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.data.name.trim(),
          parsed.data.taxId ?? null,
          parsed.data.maxVehicles ?? 50,
          parsed.data.contactEmail || null,
          parsed.data.phone ?? null,
          parsed.data.active === false ? 0 : 1,
          now,
        ]
      );
      res.status(201).json(toCompanyDTO((await getCompanyJoined(inserted.lastInsertId))!));
    })
  );

  router.put(
    '/companies/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const existing = await db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Empresa no encontrada.' });
        return;
      }
      const parsed = updateCompanySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const nextName = parsed.data.name?.trim() ?? existing.name;
      if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await db.get<{ id: number }>(
          'SELECT id FROM companies WHERE lower(name) = ? AND id != ?',
          [nextName.toLowerCase(), id]
        );
        if (dup) {
          res.status(409).json({ error: 'Ya existe otra empresa con ese nombre.' });
          return;
        }
      }

      await db.run(
        `UPDATE companies SET name = ?, tax_id = ?, max_vehicles = ?, contact_email = ?, phone = ?, active = ? WHERE id = ?`,
        [
          nextName,
          parsed.data.taxId !== undefined ? parsed.data.taxId : existing.tax_id,
          parsed.data.maxVehicles ?? existing.max_vehicles,
          parsed.data.contactEmail !== undefined ? parsed.data.contactEmail || null : existing.contact_email,
          parsed.data.phone !== undefined ? parsed.data.phone : existing.phone,
          parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : existing.active,
          id,
        ]
      );
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'company_update',
        targetType: 'company',
        targetId: id,
        detail: `Empresa actualizada: ${nextName} (cupo=${parsed.data.maxVehicles ?? existing.max_vehicles})`,
        ipAddress: req.ip,
      });
      res.json(toCompanyDTO((await getCompanyJoined(id))!));
    })
  );

  router.delete(
    '/companies/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Empresa no encontrada.' });
        return;
      }
      await db.run('DELETE FROM companies WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // Listar todos los usuarios + cantidad de dispositivos de cada uno y nombre de empresa
  router.get(
    '/users',
    asyncHandler(async (_req, res) => {
      const users = await db.all<User & { device_count: number }>(`
        SELECT u.*, c.name AS company_name,
          (SELECT COUNT(*) FROM devices d WHERE d.owner_id = u.id) AS device_count
        FROM users u
        LEFT JOIN companies c ON c.id = u.company_id
        ORDER BY u.role ASC, u.created_at DESC
      `);
      res.json(
        users.map((u) => ({
          ...toPublicUser(u),
          deviceCount: Number(u.device_count || 0),
        }))
      );
    })
  );

  // Crear usuario / cliente
  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.trim().toLowerCase();
      const exists = await db.get<{ id: number }>('SELECT id FROM users WHERE lower(email) = ?', [email]);
      if (exists) {
        res.status(409).json({ error: 'Ese correo ya está registrado.' });
        return;
      }

      if (parsed.data.companyId) {
        const comp = await db.get<{ id: number }>('SELECT id FROM companies WHERE id = ?', [
          parsed.data.companyId,
        ]);
        if (!comp) {
          res.status(404).json({ error: 'La empresa indicada no existe.' });
          return;
        }
      }

      const now = new Date().toISOString();
      const inserted = await db.run(
        `INSERT INTO users (company_id, name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.data.companyId ?? null,
          parsed.data.name.trim(),
          email,
          hashPassword(parsed.data.password),
          parsed.data.role,
          parsed.data.phone ?? null,
          parsed.data.timezone || 'America/Bogota',
          parsed.data.active === false ? 0 : 1,
          now,
          now,
        ]
      );

      const created = (await db.get<User>(
        `SELECT u.*, c.name AS company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.id = ?`,
        [inserted.lastInsertId]
      ))!;
      res.status(201).json(toPublicUser(created));
    })
  );

  // Actualizar usuario / cliente
  router.put(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.get<User>('SELECT * FROM users WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }

      const newEmail = parsed.data.email?.trim().toLowerCase() ?? existing.email;
      if (newEmail !== existing.email) {
        const dup = await db.get<{ id: number }>(
          'SELECT id FROM users WHERE lower(email) = ? AND id != ?',
          [newEmail, id]
        );
        if (dup) {
          res.status(409).json({ error: 'Otro usuario ya usa ese correo.' });
          return;
        }
      }

      const companyId = parsed.data.companyId !== undefined ? parsed.data.companyId : existing.company_id;
      const now = new Date().toISOString();
      await db.run(
        `UPDATE users SET
           company_id = ?, name = ?, email = ?, password_hash = ?, role = ?, phone = ?, timezone = ?, active = ?, updated_at = ?
         WHERE id = ?`,
        [
          companyId,
          parsed.data.name?.trim() ?? existing.name,
          newEmail,
          parsed.data.password ? hashPassword(parsed.data.password) : existing.password_hash,
          parsed.data.role ?? existing.role,
          parsed.data.phone !== undefined ? parsed.data.phone : existing.phone,
          parsed.data.timezone ?? existing.timezone,
          parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : existing.active,
          now,
          id,
        ]
      );

      const updated = (await db.get<User>(
        `SELECT u.*, c.name AS company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.id = ?`,
        [id]
      ))!;
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'user_update',
        targetType: 'user',
        targetId: id,
        detail: `Usuario actualizado: ${updated.email}${parsed.data.password ? ' (contraseña actualizada)' : ''}`,
        ipAddress: req.ip,
      });
      res.json(toPublicUser(updated));
    })
  );

  // Eliminar usuario (protege no borrarse a sí mismo)
  router.delete(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (id === req.user!.id) {
        res.status(400).json({ error: 'No puedes eliminar tu propia cuenta administradora.' });
        return;
      }
      const existing = await db.get<User>('SELECT * FROM users WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      await db.run('DELETE FROM users WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // Asignar / reasignar una moto a otro cliente y/o empresa (validando cupo max_vehicles)
  router.post(
    '/devices/:deviceId/assign',
    asyncHandler(async (req, res) => {
      const deviceId = Number(req.params.deviceId);
      const parsed = assignDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos (ownerId requerido).' });
        return;
      }

      const device = await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [deviceId]);
      if (!device) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }
      const newOwner = await db.get<User>('SELECT * FROM users WHERE id = ?', [parsed.data.ownerId]);
      if (!newOwner) {
        res.status(404).json({ error: 'Cliente destino no encontrado.' });
        return;
      }

      const targetCompanyId =
        parsed.data.companyId !== undefined ? parsed.data.companyId : newOwner.company_id;

      if (targetCompanyId && targetCompanyId !== device.company_id) {
        const comp = await db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [targetCompanyId]);
        if (!comp) {
          res.status(404).json({ error: 'Empresa destino no encontrada.' });
          return;
        }
        const currentCount =
          (
            await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM devices WHERE company_id = ?', [
              targetCompanyId,
            ])
          )?.c || 0;
        if (currentCount >= comp.max_vehicles) {
          res.status(409).json({
            error: `La empresa "${comp.name}" alcanzó su límite máximo de ${comp.max_vehicles} vehículos.`,
          });
          return;
        }
      }

      await db.run('UPDATE devices SET owner_id = ?, company_id = ? WHERE id = ?', [
        newOwner.id,
        targetCompanyId ?? null,
        deviceId,
      ]);
      const updated = (await db.get<DeviceRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.id = ?`,
        [deviceId]
      ))!;
      res.json(toDeviceDTO(updated));
    })
  );

  // Actualizar plan y fecha de vencimiento de suscripción de un vehículo
  router.put(
    '/devices/:id/subscription',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const schema = z.object({
        planName: z.string().max(60).nullable().optional(),
        expiresAt: z.string().max(40).nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      const existing = await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }

      const nextPlan = parsed.data.planName !== undefined ? parsed.data.planName : (existing.plan_name ?? null);
      const nextExpires =
        parsed.data.expiresAt !== undefined ? parsed.data.expiresAt : (existing.expires_at ?? null);

      if (nextExpires && Number.isNaN(Date.parse(nextExpires))) {
        res.status(400).json({ error: 'Fecha de vencimiento inválida (usa formato ISO).' });
        return;
      }

      await db.run('UPDATE devices SET plan_name = ?, expires_at = ? WHERE id = ?', [
        nextPlan,
        nextExpires,
        id,
      ]);
      const updated = (await db.get<DeviceRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.id = ?`,
        [id]
      ))!;
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'subscription_update',
        targetType: 'device',
        targetId: id,
        detail: `Suscripción ${existing.name}: plan=${nextPlan || 'ninguno'}, vence=${nextExpires || 'sin límite'}`,
        ipAddress: req.ip,
      });
      res.json(toDeviceDTO(updated));
    })
  );

  // Registro de auditoría de acciones sensibles (solo admin)
  router.get(
    '/audit-logs',
    asyncHandler(async (req, res) => {
      const rawLimit = Number(req.query.limit || 50);
      const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 50;
      const rows = await db.all<AuditLogRow>(
        `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`,
        [limit]
      );
      res.json(rows.map(toAuditLogDTO));
    })
  );

  return router;
}
