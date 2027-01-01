import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { CompanyRow, DeviceRow, User, toCompanyDTO, toDeviceDTO, toPublicUser } from '../types/models';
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

export function createAdminRouter(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db), requireAdmin);

  // KPIs globales del servidor
  router.get('/dashboard', (_req, res) => {
    const totalClients = db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE role = 'client'`)?.c || 0;
    const activeClients =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM users WHERE role = 'client' AND active = 1`)?.c || 0;
    const totalDevices = db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices`)?.c || 0;
    const onlineDevices =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE status = 'online'`)?.c || 0;
    const lockedDevices =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE engine_locked = 1`)?.c || 0;
    const pendingLockDevices =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM devices WHERE pending_lock = 1`)?.c || 0;
    const unreadNotifications =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM notifications WHERE is_read = 0`)?.c || 0;
    const activeSchedules =
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM lock_schedules WHERE enabled = 1`)?.c || 0;
    const totalPositions = db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM positions`)?.c || 0;
    const totalCompanies = db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM companies`)?.c || 0;

    res.json({
      totalCompanies,
      totalClients,
      activeClients,
      totalDevices,
      onlineDevices,
      lockedDevices,
      pendingLockDevices,
      unreadNotifications,
      activeSchedules,
      totalPositions,
    });
  });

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

  router.get('/companies', (_req, res) => {
    const rows = db.all<CompanyRow>(`
      SELECT c.*,
        (SELECT COUNT(*) FROM devices d WHERE d.company_id = c.id) AS vehicle_count,
        (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS user_count
      FROM companies c
      ORDER BY c.name ASC
    `);
    res.json(rows.map(toCompanyDTO));
  });

  router.post('/companies', (req, res) => {
    const parsed = createCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de empresa inválidos', details: parsed.error.flatten() });
      return;
    }

    const exists = db.get<{ id: number }>('SELECT id FROM companies WHERE lower(name) = ?', [
      parsed.data.name.trim().toLowerCase(),
    ]);
    if (exists) {
      res.status(409).json({ error: 'Ya existe una empresa registrada con ese nombre.' });
      return;
    }

    const now = new Date().toISOString();
    const inserted = db.run(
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
    res.status(201).json(toCompanyDTO(getCompanyJoined(inserted.lastInsertId)!));
  });

  router.put('/companies/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const existing = db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Empresa no encontrada.' });
      return;
    }
    const parsed = updateCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
      return;
    }

    db.run(
      `UPDATE companies SET name = ?, tax_id = ?, max_vehicles = ?, contact_email = ?, phone = ?, active = ? WHERE id = ?`,
      [
        parsed.data.name?.trim() ?? existing.name,
        parsed.data.taxId !== undefined ? parsed.data.taxId : existing.tax_id,
        parsed.data.maxVehicles ?? existing.max_vehicles,
        parsed.data.contactEmail !== undefined ? parsed.data.contactEmail || null : existing.contact_email,
        parsed.data.phone !== undefined ? parsed.data.phone : existing.phone,
        parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : existing.active,
        id,
      ]
    );
    res.json(toCompanyDTO(getCompanyJoined(id)!));
  });

  router.delete('/companies/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Empresa no encontrada.' });
      return;
    }
    db.run('DELETE FROM companies WHERE id = ?', [id]);
    res.status(204).send();
  });

  // Listar todos los usuarios + cantidad de dispositivos de cada uno y nombre de empresa
  router.get('/users', (_req, res) => {
    const users = db.all<User & { device_count: number }>(`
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
  });

  // Crear usuario / cliente
  router.post('/users', (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const exists = db.get<{ id: number }>('SELECT id FROM users WHERE lower(email) = ?', [email]);
    if (exists) {
      res.status(409).json({ error: 'Ese correo ya está registrado.' });
      return;
    }

    if (parsed.data.companyId) {
      const comp = db.get<{ id: number }>('SELECT id FROM companies WHERE id = ?', [parsed.data.companyId]);
      if (!comp) {
        res.status(404).json({ error: 'La empresa indicada no existe.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const inserted = db.run(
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

    const created = db.get<User>(
      `SELECT u.*, c.name AS company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.id = ?`,
      [inserted.lastInsertId]
    )!;
    res.status(201).json(toPublicUser(created));
  });

  // Actualizar usuario / cliente
  router.put('/users/:id', (req, res) => {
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

    const existing = db.get<User>('SELECT * FROM users WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const newEmail = parsed.data.email?.trim().toLowerCase() ?? existing.email;
    if (newEmail !== existing.email) {
      const dup = db.get<{ id: number }>('SELECT id FROM users WHERE lower(email) = ? AND id != ?', [newEmail, id]);
      if (dup) {
        res.status(409).json({ error: 'Otro usuario ya usa ese correo.' });
        return;
      }
    }

    const companyId = parsed.data.companyId !== undefined ? parsed.data.companyId : existing.company_id;
    const now = new Date().toISOString();
    db.run(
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

    const updated = db.get<User>(
      `SELECT u.*, c.name AS company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.id = ?`,
      [id]
    )!;
    res.json(toPublicUser(updated));
  });

  // Eliminar usuario (protege no borrarse a sí mismo)
  router.delete('/users/:id', (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) {
      res.status(400).json({ error: 'No puedes eliminar tu propia cuenta administradora.' });
      return;
    }
    const existing = db.get<User>('SELECT * FROM users WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    db.run('DELETE FROM users WHERE id = ?', [id]);
    res.status(204).send();
  });

  // Asignar / reasignar una moto a otro cliente y/o empresa (validando cupo max_vehicles)
  router.post('/devices/:deviceId/assign', (req, res) => {
    const deviceId = Number(req.params.deviceId);
    const parsed = assignDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos (ownerId requerido).' });
      return;
    }

    const device = db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [deviceId]);
    if (!device) {
      res.status(404).json({ error: 'Dispositivo no encontrado.' });
      return;
    }
    const newOwner = db.get<User>('SELECT * FROM users WHERE id = ?', [parsed.data.ownerId]);
    if (!newOwner) {
      res.status(404).json({ error: 'Cliente destino no encontrado.' });
      return;
    }

    const targetCompanyId =
      parsed.data.companyId !== undefined ? parsed.data.companyId : newOwner.company_id;

    if (targetCompanyId && targetCompanyId !== device.company_id) {
      const comp = db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [targetCompanyId]);
      if (!comp) {
        res.status(404).json({ error: 'Empresa destino no encontrada.' });
        return;
      }
      const currentCount =
        db.get<{ c: number }>('SELECT COUNT(*) AS c FROM devices WHERE company_id = ?', [targetCompanyId])?.c || 0;
      if (currentCount >= comp.max_vehicles) {
        res.status(409).json({
          error: `La empresa "${comp.name}" alcanzó su límite máximo de ${comp.max_vehicles} vehículos.`,
        });
        return;
      }
    }

    db.run('UPDATE devices SET owner_id = ?, company_id = ? WHERE id = ?', [
      newOwner.id,
      targetCompanyId ?? null,
      deviceId,
    ]);
    const updated = db.get<DeviceRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
       FROM devices d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN companies c ON c.id = d.company_id
       WHERE d.id = ?`,
      [deviceId]
    )!;
    res.json(toDeviceDTO(updated));
  });

  return router;
}
