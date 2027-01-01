import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAuth } from '../middleware/auth';
import { User, toPublicUser } from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';
import { isValidImageDataUrl } from '../utils/audit';
import {
  hashPassword,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../utils/auth';

const loginSchema = z.object({
  email: z.string().email('Correo inválido'),
  password: z.string().min(1, 'Contraseña requerida'),
});

const registerSchema = z.object({
  name: z.string().min(2, 'Nombre muy corto').max(120),
  email: z.string().email('Correo inválido'),
  password: z.string().min(6, 'Mínimo 6 caracteres').max(128),
  phone: z.string().max(40).optional().nullable(),
  timezone: z.string().max(64).optional(),
});

const updateProfileSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  phone: z.string().max(40).optional().nullable(),
  timezone: z.string().max(64).optional(),
  avatarData: z
    .string()
    .max(140000)
    .refine(isValidImageDataUrl, 'Formato de imagen inválido (usa WebP, JPEG o PNG)')
    .nullable()
    .optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6).max(128).optional(),
});

export function createAuthRouter(db: AppDatabase): Router {
  const router = Router();
  const auth = requireAuth(db);

  const getUserJoinedByEmail = (email: string) =>
    db.get<User>(
      `SELECT u.*, c.name AS company_name
       FROM users u LEFT JOIN companies c ON c.id = u.company_id
       WHERE lower(u.email) = ?`,
      [email]
    );

  const getUserJoinedById = (id: number) =>
    db.get<User>(
      `SELECT u.*, c.name AS company_name
       FROM users u LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ?`,
      [id]
    );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.trim().toLowerCase();
      const user = await getUserJoinedByEmail(email);
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        res.status(401).json({ error: 'Credenciales incorrectas.' });
        return;
      }
      if (user.active !== 1) {
        res.status(403).json({ error: 'Tu cuenta se encuentra desactivada. Contacta al administrador.' });
        return;
      }

      const accessToken = signAccessToken(user);
      const refreshToken = signRefreshToken(user);
      res.json({ accessToken, refreshToken, user: toPublicUser(user) });
    })
  );

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.trim().toLowerCase();
      const exists = await db.get<{ id: number }>('SELECT id FROM users WHERE lower(email) = ?', [email]);
      if (exists) {
        res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
        return;
      }

      const now = new Date().toISOString();
      // Registro público SIEMPRE crea rol 'client' por seguridad
      const inserted = await db.run(
        `INSERT INTO users (name, email, password_hash, role, phone, timezone, active, created_at, updated_at)
         VALUES (?, ?, ?, 'client', ?, ?, 1, ?, ?)`,
        [
          parsed.data.name.trim(),
          email,
          hashPassword(parsed.data.password),
          parsed.data.phone ?? null,
          parsed.data.timezone || 'America/Bogota',
          now,
          now,
        ]
      );

      const user = (await db.get<User>('SELECT * FROM users WHERE id = ?', [inserted.lastInsertId]))!;
      const accessToken = signAccessToken(user);
      const refreshToken = signRefreshToken(user);
      res.status(201).json({ accessToken, refreshToken, user: toPublicUser(user) });
    })
  );

  router.post(
    '/refresh',
    asyncHandler(async (req, res) => {
      const token = String(req.body?.refreshToken || '');
      if (!token) {
        res.status(400).json({ error: 'refreshToken requerido.' });
        return;
      }
      let payload: ReturnType<typeof verifyRefreshToken>;
      try {
        payload = verifyRefreshToken(token);
      } catch {
        res.status(401).json({ error: 'Refresh token inválido o expirado.' });
        return;
      }
      const user = await getUserJoinedById(payload.sub);
      if (!user || user.active !== 1) {
        res.status(401).json({ error: 'Usuario no válido o inactivo.' });
        return;
      }
      res.json({
        accessToken: signAccessToken(user),
        refreshToken: signRefreshToken(user),
        user: toPublicUser(user),
      });
    })
  );

  router.get(
    '/me',
    auth,
    asyncHandler(async (req, res) => {
      const user = await getUserJoinedById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      res.json(toPublicUser(user));
    })
  );

  router.put(
    '/me',
    auth,
    asyncHandler(async (req, res) => {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const user = await getUserJoinedById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }

      let passwordHash = user.password_hash;
      if (parsed.data.newPassword) {
        if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
          res.status(400).json({ error: 'La contraseña actual no es correcta.' });
          return;
        }
        passwordHash = hashPassword(parsed.data.newPassword);
      }

      const now = new Date().toISOString();
      await db.run(
        `UPDATE users SET name = ?, phone = ?, timezone = ?, avatar_data = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
        [
          parsed.data.name?.trim() ?? user.name,
          parsed.data.phone !== undefined ? parsed.data.phone : user.phone,
          parsed.data.timezone ?? user.timezone,
          parsed.data.avatarData !== undefined ? parsed.data.avatarData : (user.avatar_data ?? null),
          passwordHash,
          now,
          user.id,
        ]
      );

      const updated = (await getUserJoinedById(user.id))!;
      res.json(toPublicUser(updated));
    })
  );

  return router;
}
