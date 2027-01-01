import { env } from '../config/env';
import { CommandStatus, CommandType } from '../types/models';

export interface CommandDispatchResult {
  status: CommandStatus;
  detail: string;
  mode: 'simulator' | 'traccar_live';
}

/**
 * Cliente HTTP hacia la API REST real de Traccar (puerto 8082).
 * Soporta tres modos configurables vía TRACCAR_MODE:
 *  - simulator: no realiza llamadas externas; responde instantáneamente (ideal para pruebas).
 *  - hybrid: usa Traccar real si el dispositivo tiene traccarDeviceId; si no, usa simulador.
 *  - live: siempre intenta comunicarse con Traccar real.
 */
export class TraccarClient {
  private getAuthHeader(): string | null {
    if (env.TRACCAR_TOKEN) {
      return `Bearer ${env.TRACCAR_TOKEN}`;
    }
    if (env.TRACCAR_EMAIL && env.TRACCAR_PASSWORD) {
      const encoded = Buffer.from(`${env.TRACCAR_EMAIL}:${env.TRACCAR_PASSWORD}`).toString('base64');
      return `Basic ${encoded}`;
    }
    return null;
  }

  async checkHealth(): Promise<{ reachable: boolean; mode: string; url: string; status?: number }> {
    if (env.TRACCAR_MODE === 'simulator') {
      return { reachable: true, mode: 'simulator', url: env.TRACCAR_URL };
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${env.TRACCAR_URL}/api/health`, { signal: controller.signal });
      clearTimeout(timeout);
      return { reachable: res.ok, mode: env.TRACCAR_MODE, url: env.TRACCAR_URL, status: res.status };
    } catch {
      return { reachable: false, mode: env.TRACCAR_MODE, url: env.TRACCAR_URL };
    }
  }

  async sendEngineCommand(
    traccarDeviceId: number | null,
    commandType: CommandType,
    customData?: string
  ): Promise<CommandDispatchResult> {
    if (env.TRACCAR_MODE === 'simulator' || (env.TRACCAR_MODE === 'hybrid' && !traccarDeviceId)) {
      const actionLabel =
        commandType === 'engineStop'
          ? 'Corte de motor (engineStop)'
          : commandType === 'engineStart'
          ? 'Encendido remoto / desbloqueo de moto (engineStart)'
          : commandType === 'engineResume'
          ? 'Reanudación de motor (engineResume)'
          : `Comando personalizado (${customData || 'custom'})`;
      return {
        status: 'sent',
        mode: 'simulator',
        detail: `${actionLabel} ejecutado en modo simulador (listo para conectar Traccar real con TRACCAR_MODE=hybrid/live).`,
      };
    }

    if (!traccarDeviceId) {
      return {
        status: 'failed',
        mode: 'traccar_live',
        detail: 'El dispositivo no tiene vinculado un traccarDeviceId en modo live.',
      };
    }

    const authHeader = this.getAuthHeader();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;

    const traccarCommand = commandType === 'engineStart' ? 'engineResume' : commandType;
    const payload: Record<string, unknown> = {
      deviceId: traccarDeviceId,
      type: traccarCommand,
      textChannel: false,
    };
    if (commandType === 'custom' && customData) {
      payload.attributes = { data: customData };
    }

    try {
      const res = await fetch(`${env.TRACCAR_URL}/api/commands/send`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (res.status === 202) {
        return {
          status: 'queued',
          mode: 'traccar_live',
          detail: 'Dispositivo offline en Traccar; comando encolado automáticamente en tc_commands_queue.',
        };
      }
      if (res.ok) {
        return {
          status: 'sent',
          mode: 'traccar_live',
          detail: `Comando ${commandType} enviado correctamente al GPS vía Traccar.`,
        };
      }
      const errText = await res.text().catch(() => '');
      return {
        status: 'failed',
        mode: 'traccar_live',
        detail: `Traccar respondió HTTP ${res.status}: ${errText || res.statusText}`,
      };
    } catch (err) {
      return {
        status: 'failed',
        mode: 'traccar_live',
        detail: `No se pudo conectar a Traccar (${env.TRACCAR_URL}): ${(err as Error).message}`,
      };
    }
  }
}
