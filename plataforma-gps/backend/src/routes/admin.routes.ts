import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { DeviceRow, User, toDeviceDTO, toPublicUser } from '../types/models';
import { hashPassword } from '../utils/auth';

const createUserSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  role: z.enum(['admin', 'client']).default('client'),
  phone: z.string().max(40).optional().nullable(),
  timezone: z.string().max(64).optional(),
  active: z.boolean().optional(),
});

const updateUserSchema = z.object({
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

    res.json({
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

  // Listar todos los usuarios + cantidad de dispositivos de cada uno
  router.get('/users', (_req, res) => {
    const users = db.all<User & { device_count: number }>(`
      SELECT u.*, (SELECT COUNT(*) FROM devices d WHERE d.owner_id = u.id) AS device_count
      FROM users u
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

    const now = new Date().toISOString();
    const inserted = db.run(
      `INSERT INTO users (name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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

    const created = db.get<User>('SELECT * FROM users WHERE id = ?', [inserted.lastInsertId])!;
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

    const now = new Date().toISOString();
    db.run(
      `UPDATE users SET
         name = ?, email = ?, password_hash = ?, role = ?, phone = ?, timezone = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      [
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

    const updated = db.get<User>('SELECT * FROM users WHERE id = ?', [id])!;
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

  // Asignar / reasignar una moto a otro cliente
  router.post('/devices/:deviceId/assign', (req, res) => {
    const deviceId = Number(req.params.deviceId);
    const parsed = assignDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'ownerId inválido.' });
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

    db.run('UPDATE devices SET owner_id = ? WHERE id = ?', [newOwner.id, deviceId]);
    const updated = db.get<DeviceRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email
       FROM devices d JOIN users u ON u.id = d.owner_id WHERE d.id = ?`,
      [deviceId]
    )!;
    res.json(toDeviceDTO(updated));
  });

  return router;
}
