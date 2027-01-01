import { Router } from 'express';
import { env } from '../config/env';
import { TraccarSyncService } from '../services/traccarSyncService';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Webhook receptor de posiciones y alarmas en tiempo real desde Traccar Server.
 * Compatible con forward.url (formato JSON oficial) de equipos VL03, WanWay y GL06.
 */
export function createWebhooksRouter(
  traccarSync: TraccarSyncService,
  webhookSecretOverride?: string
): Router {
  const router = Router();

  router.post(
    '/traccar',
    asyncHandler(async (req, res) => {
      const configuredSecret =
        webhookSecretOverride !== undefined ? webhookSecretOverride : env.TRACCAR_WEBHOOK_SECRET;

      if (configuredSecret) {
        const headerSecret =
          typeof req.headers['x-webhook-secret'] === 'string'
            ? req.headers['x-webhook-secret'].trim()
            : '';
        const authHeader =
          typeof req.headers.authorization === 'string' &&
          req.headers.authorization.startsWith('Bearer ')
            ? req.headers.authorization.slice(7).trim()
            : '';
        const querySecret = typeof req.query.secret === 'string' ? req.query.secret.trim() : '';

        const provided = headerSecret || authHeader || querySecret;
        if (!provided || provided !== configuredSecret) {
          res.status(401).json({ error: 'Webhook secret inválido o ausente.' });
          return;
        }
      }

      const result = await traccarSync.processWebhook(req.body);
      if (!result.valid) {
        res.status(400).json(result);
        return;
      }
      if (result.ignored) {
        res.status(202).json(result);
        return;
      }
      res.json(result);
    })
  );

  return router;
}
