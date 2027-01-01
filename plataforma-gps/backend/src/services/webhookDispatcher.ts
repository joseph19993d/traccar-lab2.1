import crypto from 'crypto';
import { AppDatabase } from '../db/database';
import {
  WebhookDeliveryDTO,
  WebhookDeliveryRow,
  WebhookEventType,
  WebhookSubscriptionRow,
  toWebhookDeliveryDTO,
} from '../types/models';

export interface OutgoingWebhookEnvelope {
  id: string;
  event: WebhookEventType;
  timestamp: string;
  source: 'mototrack-gps';
  data: Record<string, unknown>;
}

/**
 * Despachador de webhooks salientes con firma HMAC-SHA256, encabezados estándar
 * y bitácora persistente de entregas — listo para conectar con n8n, Make o WhatsApp API.
 */
export class WebhookDispatcher {
  private fetchImpl: typeof fetch;
  private isMockFetch: boolean;

  constructor(private db: AppDatabase, fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch;
    this.isMockFetch = Boolean(fetchImpl);
  }

  /** Firma un cuerpo JSON crudo usando HMAC-SHA256. */
  static signPayload(rawBody: string, secret: string): string {
    return 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  }

  async emit(
    event: WebhookEventType,
    data: Record<string, unknown>
  ): Promise<WebhookDeliveryDTO[]> {
    const subs = await this.db.all<WebhookSubscriptionRow>(
      'SELECT * FROM webhook_subscriptions WHERE enabled = 1 ORDER BY id ASC'
    );
    const matching = subs.filter((s) => {
      try {
        const events = JSON.parse(s.events_json) as string[];
        return Array.isArray(events) && (events.includes('*') || events.includes(event));
      } catch {
        return false;
      }
    });

    if (matching.length === 0) return [];
    const results = await Promise.all(
      matching.map((sub) => this.deliverToSubscription(sub, event, data))
    );
    return results;
  }

  async sendTest(subscriptionId: number): Promise<WebhookDeliveryDTO | null> {
    const sub = await this.db.get<WebhookSubscriptionRow>(
      'SELECT * FROM webhook_subscriptions WHERE id = ?',
      [subscriptionId]
    );
    if (!sub) return null;
    return this.deliverToSubscription(sub, 'webhook.test', {
      message: 'Prueba de conexión exitosa desde MotoTrack GPS hacia n8n.',
      subscriptionId: sub.id,
      subscriptionName: sub.name,
      inboundPaymentEndpoint: '/api/v1/webhooks/n8n/payment',
      sampleReminder: {
        deviceName: 'Yamaha MT-03',
        plate: 'ABC-12F',
        clientName: 'Carlos Méndez',
        clientPhone: '+57 310 555 1234',
        amount: 45000,
        currency: 'COP',
        billingStatus: 'overdue',
      },
    });
  }

  private async deliverToSubscription(
    sub: WebhookSubscriptionRow,
    event: WebhookEventType,
    data: Record<string, unknown>
  ): Promise<WebhookDeliveryDTO> {
    const deliveryId = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const envelope: OutgoingWebhookEnvelope = {
      id: deliveryId,
      event,
      timestamp,
      source: 'mototrack-gps',
      data,
    };
    const rawBody = JSON.stringify(envelope);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'MotoTrack-GPS-Webhooks/1.0',
      'X-MotoTrack-Event': event,
      'X-MotoTrack-Delivery-Id': deliveryId,
      'X-MotoTrack-Timestamp': timestamp,
    };

    if (sub.secret && sub.secret.trim()) {
      headers['X-MotoTrack-Signature'] = WebhookDispatcher.signPayload(rawBody, sub.secret.trim());
    }

    if (sub.custom_headers_json) {
      try {
        const extra = JSON.parse(sub.custom_headers_json) as Record<string, unknown>;
        if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
          for (const [k, v] of Object.entries(extra)) {
            if (k && typeof v === 'string') headers[k] = v;
          }
        }
      } catch {
        // Ignorar JSON inválido en headers opcionales
      }
    }

    const startMs = Date.now();
    let statusCode: number | null = null;
    let success = false;
    let responseSnippet: string | null = null;
    let errorMessage: string | null = null;

    try {
      const fetchOpts: RequestInit = {
        method: 'POST',
        headers,
        body: rawBody,
      };
      if (!this.isMockFetch && typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
        fetchOpts.signal = AbortSignal.timeout(8000);
      }
      const res = await this.fetchImpl(sub.url, fetchOpts);
      statusCode = res.status;
      success = res.status >= 200 && res.status < 300;
      const text = await res.text().catch(() => '');
      responseSnippet = text ? text.slice(0, 500) : null;
      if (!success) {
        errorMessage = `HTTP ${res.status}${responseSnippet ? `: ${responseSnippet.slice(0, 140)}` : ''}`;
      }
    } catch (err) {
      errorMessage = (err as Error)?.message || 'Error de conexión al enviar webhook';
    }

    const durationMs = Math.max(0, Date.now() - startMs);
    const createdAt = new Date().toISOString();
    const inserted = await this.db.run(
      `INSERT INTO webhook_deliveries (
        subscription_id, event, url, status_code, success, duration_ms,
        payload_json, response_snippet, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sub.id,
        event,
        sub.url,
        statusCode,
        success ? 1 : 0,
        durationMs,
        rawBody.slice(0, 8000),
        responseSnippet,
        errorMessage,
        createdAt,
      ]
    );

    const row = await this.db.get<WebhookDeliveryRow>(
      'SELECT * FROM webhook_deliveries WHERE id = ?',
      [inserted.lastInsertId]
    );
    return toWebhookDeliveryDTO(
      row ?? {
        id: inserted.lastInsertId,
        subscription_id: sub.id,
        event,
        url: sub.url,
        status_code: statusCode,
        success: success ? 1 : 0,
        duration_ms: durationMs,
        payload_json: rawBody.slice(0, 8000),
        response_snippet: responseSnippet,
        error_message: errorMessage,
        created_at: createdAt,
      }
    );
  }
}
