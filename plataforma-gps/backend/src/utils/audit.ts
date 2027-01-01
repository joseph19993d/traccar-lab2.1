import { AppDatabase } from '../db/database';

const IMAGE_DATA_URL_REGEX = /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_DATA_URL_LENGTH = 140_000;

export function isValidImageDataUrl(value: string): boolean {
  return value.length <= MAX_IMAGE_DATA_URL_LENGTH && IMAGE_DATA_URL_REGEX.test(value);
}

export interface AuditEntry {
  userId?: number | null;
  userName?: string | null;
  action: string;
  targetType: string;
  targetId?: number | null;
  detail?: string | null;
  ipAddress?: string | null;
}

/**
 * Registra una acción sensible en audit_logs sin interrumpir la respuesta principal si falla.
 */
export async function logAudit(db: AppDatabase, entry: AuditEntry): Promise<void> {
  try {
    await db.run(
      `INSERT INTO audit_logs (user_id, user_name, action, target_type, target_id, detail, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.userId ?? null,
        entry.userName ?? null,
        entry.action,
        entry.targetType,
        entry.targetId ?? null,
        entry.detail ?? null,
        entry.ipAddress ?? null,
        new Date().toISOString(),
      ]
    );
  } catch (err) {
    console.warn('[Audit] No se pudo registrar auditoría:', (err as Error).message);
  }
}
