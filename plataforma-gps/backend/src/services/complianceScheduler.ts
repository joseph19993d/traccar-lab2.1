import { AppDatabase } from '../db/database';
import {
  DeviceRow,
  LegalDocType,
  PicoPlacaConfigRow,
  VehicleDocumentRow,
  toPicoPlacaConfigDTO,
  toVehicleDocumentDTO,
} from '../types/models';
import { AlarmEngine } from './alarmEngine';
import { PicoPlacaService } from './picoPlacaService';
import { WebhookDispatcher } from './webhookDispatcher';

const DOC_LABELS: Record<LegalDocType, string> = {
  soat: 'SOAT',
  tecnomecanica: 'Revisión Tecnomecánica',
  licencia: 'Licencia de Conducción',
  poliza: 'Póliza Todo Riesgo / Seguro',
  impuesto: 'Impuesto Vehicular',
  otro: 'Documento del Vehículo',
};

interface DocJoinRow extends VehicleDocumentRow {
  owner_id: number;
  owner_name?: string;
  owner_phone?: string | null;
}

export interface ComplianceCheckResult {
  checkedDocuments: number;
  documentsNotified: number;
  checkedPicoPlaca: number;
  picoPlacaNotified: number;
}

/**
 * Evaluador automático de:
 *  - Documentos legales (SOAT, Tecnomecánica, Licencia, Póliza, Impuesto): avisos a los 30, 15, 7, 1 días y vencido (0).
 *  - Alerta diaria de Pico y Placa (Colombia) + alerta en tiempo real al detectar movimiento en horario restringido.
 */
export class ComplianceScheduler {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private db: AppDatabase,
    private alarmEngine: AlarmEngine,
    private webhookDispatcher: WebhookDispatcher,
    private picoPlacaService: PicoPlacaService
  ) {}

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateAll(new Date());
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async evaluateAll(referenceDate: Date = new Date()): Promise<ComplianceCheckResult> {
    const docRows = await this.db.all<DocJoinRow>(
      `SELECT vd.*, d.owner_id, d.name AS device_name, d.plate AS device_plate,
              u.name AS owner_name, u.phone AS owner_phone
       FROM vehicle_documents vd
       JOIN devices d ON d.id = vd.device_id
       JOIN users u ON u.id = d.owner_id`
    );

    let documentsNotified = 0;

    for (const row of docRows) {
      const dto = toVehicleDocumentDTO(row, referenceDate);
      const milestones = [...new Set([...dto.notifyDays, 0])].sort((a, b) => a - b); // ej. [0, 1, 7, 15, 30]
      // Buscar el hito más estricto que ya alcanzamos (daysLeft <= m)
      const hitMilestone = milestones.find((m) => dto.daysLeft <= m);
      if (hitMilestone === undefined) continue;

      const prevMilestone =
        row.last_notified_milestone !== null && row.last_notified_milestone !== undefined
          ? Number(row.last_notified_milestone)
          : null;

      // Solo notificar si aún no notificamos este hito (o uno más cercano al vencimiento)
      if (prevMilestone !== null && prevMilestone <= hitMilestone) continue;

      await this.db.run(
        `UPDATE vehicle_documents SET last_notified_milestone = ?, updated_at = ? WHERE id = ?`,
        [hitMilestone, referenceDate.toISOString(), row.id]
      );

      const label = dto.title || DOC_LABELS[dto.docType] || 'Documento';
      const isExpired = dto.daysLeft < 0;
      const severity = isExpired || dto.daysLeft <= 7 ? 'critical' : 'warning';
      const timingText = isExpired
        ? `venció hace ${Math.abs(dto.daysLeft)} día(s)`
        : dto.daysLeft === 0
        ? 'vence HOY'
        : `vence en ${dto.daysLeft} día(s)`;

      const title = isExpired
        ? `${label} VENCIDO — ${dto.deviceName || 'Vehículo'}`
        : `${label} próximo a vencer (${timingText}) — ${dto.deviceName || 'Vehículo'}`;
      const message = `${label}${dto.documentNumber ? ` N.º ${dto.documentNumber}` : ''} de ${
        dto.deviceName || 'tu vehículo'
      }${dto.devicePlate ? ` (${dto.devicePlate})` : ''} ${timingText} (fecha: ${dto.expiresAt}).`;

      await this.alarmEngine.createNotification({
        userId: row.owner_id,
        deviceId: row.device_id,
        type: 'document_expiring',
        severity,
        title,
        message,
      });

      void this.webhookDispatcher.emit('compliance.document_expiring', {
        documentId: dto.id,
        deviceId: dto.deviceId,
        deviceName: dto.deviceName ?? null,
        plate: dto.devicePlate ?? null,
        clientName: row.owner_name ?? null,
        clientPhone: row.owner_phone ?? null,
        docType: dto.docType,
        docLabel: label,
        documentNumber: dto.documentNumber,
        expiresAt: dto.expiresAt,
        daysLeft: dto.daysLeft,
        milestone: hitMilestone,
        isExpired,
      });

      documentsNotified += 1;
    }

    // Evaluar alerta diaria de Pico y Placa para dispositivos habilitados
    const ppRows = await this.db.all<
      PicoPlacaConfigRow & {
        owner_id: number;
        device_name: string;
        device_plate: string | null;
        vehicle_type: DeviceRow['vehicle_type'];
        owner_name?: string;
        owner_phone?: string | null;
      }
    >(
      `SELECT pp.*, d.owner_id, d.name AS device_name, d.plate AS device_plate, d.vehicle_type,
              u.name AS owner_name, u.phone AS owner_phone
       FROM pico_placa_configs pp
       JOIN devices d ON d.id = pp.device_id
       JOIN users u ON u.id = d.owner_id
       WHERE pp.enabled = 1 AND pp.notify_morning = 1`
    );

    let picoPlacaNotified = 0;

    for (const row of ppRows) {
      const cfg = toPicoPlacaConfigDTO(row);
      const evalRes = await this.picoPlacaService.evaluateForDevice({
        plate: row.device_plate,
        vehicleType: row.vehicle_type,
        config: cfg,
        referenceDate,
      });

      if (!evalRes.restrictedToday) continue;
      if (row.last_alert_date === evalRes.dateStr) continue;

      await this.db.run(
        `UPDATE pico_placa_configs SET last_alert_date = ?, updated_at = ? WHERE id = ?`,
        [evalRes.dateStr, referenceDate.toISOString(), row.id]
      );

      await this.alarmEngine.createNotification({
        userId: row.owner_id,
        deviceId: row.device_id,
        type: 'pico_placa_today',
        severity: evalRes.restrictedNow ? 'critical' : 'warning',
        title: `Pico y Placa HOY — ${row.device_name}${row.device_plate ? ` (${row.device_plate})` : ''}`,
        message: evalRes.reason,
      });

      void this.webhookDispatcher.emit('compliance.pico_placa', {
        trigger: 'daily_reminder',
        deviceId: row.device_id,
        deviceName: row.device_name,
        plate: row.device_plate,
        clientName: row.owner_name ?? null,
        clientPhone: row.owner_phone ?? null,
        city: evalRes.city,
        cityLabel: evalRes.cityLabel,
        hours: evalRes.hoursLabel,
        dateStr: evalRes.dateStr,
        reason: evalRes.reason,
      });

      picoPlacaNotified += 1;
    }

    return {
      checkedDocuments: docRows.length,
      documentsNotified,
      checkedPicoPlaca: ppRows.length,
      picoPlacaNotified,
    };
  }

  /**
   * Alerta crítica en tiempo real cuando un vehículo se mueve o enciende en horario de Pico y Placa.
   */
  async checkMovementRestriction(params: {
    device: DeviceRow;
    speedKmh: number;
    ignition: boolean;
    referenceDate?: Date;
  }): Promise<boolean> {
    if (params.speedKmh <= 5 && !params.ignition) return false;
    const row = await this.db.get<PicoPlacaConfigRow>(
      'SELECT * FROM pico_placa_configs WHERE device_id = ? AND enabled = 1 AND notify_on_movement = 1',
      [params.device.id]
    );
    if (!row) return false;

    const cfg = toPicoPlacaConfigDTO(row);
    const evalRes = await this.picoPlacaService.evaluateForDevice({
      plate: params.device.plate,
      vehicleType: params.device.vehicle_type,
      config: cfg,
      referenceDate: params.referenceDate ?? new Date(),
    });

    if (!evalRes.restrictedNow) return false;
    if (row.last_movement_alert_date === evalRes.dateStr) return false;

    await this.db.run(
      `UPDATE pico_placa_configs SET last_movement_alert_date = ?, updated_at = ? WHERE id = ?`,
      [evalRes.dateStr, new Date().toISOString(), row.id]
    );

    await this.alarmEngine.createNotification({
      userId: params.device.owner_id,
      deviceId: params.device.id,
      type: 'pico_placa_movement',
      severity: 'critical',
      title: `¡Movimiento en Pico y Placa! — ${params.device.name}`,
      message: `${evalRes.reason} Detectado en movimiento (${params.speedKmh} km/h).`,
      lat: params.device.last_lat,
      lng: params.device.last_lng,
    });

    void this.webhookDispatcher.emit('compliance.pico_placa', {
      trigger: 'movement_detected',
      deviceId: params.device.id,
      deviceName: params.device.name,
      plate: params.device.plate,
      speedKmh: params.speedKmh,
      city: evalRes.city,
      cityLabel: evalRes.cityLabel,
      hours: evalRes.hoursLabel,
      dateStr: evalRes.dateStr,
      reason: evalRes.reason,
    });

    return true;
  }
}
