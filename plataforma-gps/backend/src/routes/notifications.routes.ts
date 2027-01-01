import { Router } from 'express';
import { AppDatabase } from '../db/database';
import { requireAuth } from '../middleware/auth';
import { NotificationRow, toNotificationDTO } from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';

export function createNotificationsRouter(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const onlyUnread = req.query.unread === 'true';
      const whereParts: string[] = [];
      const params: (string | number)[] = [];

      if (req.user!.role !== 'admin') {
        whereParts.push('n.user_id = ?');
        params.push(req.user!.id);
      }
      if (onlyUnread) {
        whereParts.push('n.is_read = 0');
      }

      const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';
      const rows = await db.all<NotificationRow>(
        `SELECT n.*, d.name AS device_name
         FROM notifications n
         LEFT JOIN devices d ON d.id = n.device_id
         ${whereSql}
         ORDER BY n.created_at DESC
         LIMIT 100`,
        params
      );
      res.json(rows.map(toNotificationDTO));
    })
  );

  router.patch(
    '/:id/read',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const notif = await db.get<NotificationRow>('SELECT * FROM notifications WHERE id = ?', [id]);
      if (!notif) {
        res.status(404).json({ error: 'Notificación no encontrada.' });
        return;
      }
      if (req.user!.role !== 'admin' && notif.user_id !== req.user!.id) {
        res.status(403).json({ error: 'Acceso denegado.' });
        return;
      }

      await db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
      const updated = (await db.get<NotificationRow>(
        `SELECT n.*, d.name AS device_name
         FROM notifications n LEFT JOIN devices d ON d.id = n.device_id WHERE n.id = ?`,
        [id]
      ))!;
      res.json(toNotificationDTO(updated));
    })
  );

  router.post(
    '/read-all',
    asyncHandler(async (req, res) => {
      if (req.user!.role === 'admin') {
        await db.run('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
      } else {
        await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [
          req.user!.id,
        ]);
      }
      res.json({ ok: true });
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const notif = await db.get<NotificationRow>('SELECT * FROM notifications WHERE id = ?', [id]);
      if (!notif) {
        res.status(404).json({ error: 'Notificación no encontrada.' });
        return;
      }
      if (req.user!.role !== 'admin' && notif.user_id !== req.user!.id) {
        res.status(403).json({ error: 'Acceso denegado.' });
        return;
      }
      await db.run('DELETE FROM notifications WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  return router;
}
