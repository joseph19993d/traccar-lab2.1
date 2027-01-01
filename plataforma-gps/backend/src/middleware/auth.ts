import { NextFunction, Request, Response } from 'express';
import { AppDatabase } from '../db/database';
import { DeviceRow, User, UserRole } from '../types/models';
import { verifyAccessToken } from '../utils/auth';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      deviceRow?: DeviceRow;
    }
  }
}

/**
 * Middleware de autenticación Bearer JWT (compatible con Web y futuro Android).
 */
export function requireAuth(db: AppDatabase) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token de autenticación requerido (Bearer JWT).' });
      return;
    }

    const token = header.slice(7).trim();
    let payload: ReturnType<typeof verifyAccessToken>;
    try {
      payload = verifyAccessToken(token);
    } catch {
      res.status(401).json({ error: 'Token inválido o expirado.' });
      return;
    }

    try {
      const user = await db.get<User>('SELECT * FROM users WHERE id = ?', [payload.sub]);
      if (!user || user.active !== 1) {
        res.status(401).json({ error: 'Cuenta no encontrada o deshabilitada.' });
        return;
      }
      req.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Middleware que exige rol de Administrador global.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'No autenticado.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Acceso denegado: solo el administrador puede realizar esta acción.' });
    return;
  }
  next();
}

/**
 * Middleware que carga el dispositivo y valida aislamiento estricto:
 *  - Admin puede acceder a cualquier dispositivo.
 *  - Cliente solo puede acceder a dispositivos donde owner_id === req.user.id.
 */
export function requireDeviceAccess(db: AppDatabase, paramName = 'id') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }

    const deviceId = Number(req.params[paramName] || req.body?.deviceId);
    if (!Number.isInteger(deviceId) || deviceId <= 0) {
      res.status(400).json({ error: 'ID de dispositivo inválido.' });
      return;
    }

    try {
      const device = await db.get<DeviceRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.id = ?`,
        [deviceId]
      );
      if (!device) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }

      if (req.user.role !== 'admin' && device.owner_id !== req.user.id) {
        res.status(403).json({ error: 'Acceso denegado: este dispositivo no pertenece a tu cuenta.' });
        return;
      }

      req.deviceRow = device;
      next();
    } catch (err) {
      next(err);
    }
  };
}
