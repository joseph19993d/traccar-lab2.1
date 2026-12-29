import { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyAccessToken } from '../utils/auth';
import { UserRole } from '../types/models';

interface AuthenticatedClient {
  socket: WebSocket;
  userId: number;
  role: UserRole;
}

/**
 * Hub WebSocket en tiempo real (/ws?token=<JWT>).
 * Aislamiento de seguridad:
 *  - Los eventos de un dispositivo solo se entregan a su dueño (ownerId) y a los Administradores.
 *  - Sirve tanto para la aplicación Web React como para la futura app Android.
 */
export class WsHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<AuthenticatedClient>();

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (socket, req) => {
      try {
        const url = new URL(req.url || '/ws', 'http://localhost');
        const token = url.searchParams.get('token');
        if (!token) {
          socket.close(4001, 'Token JWT requerido');
          return;
        }
        const payload = verifyAccessToken(token);
        const client: AuthenticatedClient = {
          socket,
          userId: payload.sub,
          role: payload.role,
        };
        this.clients.add(client);

        socket.send(
          JSON.stringify({
            event: 'connected',
            data: { userId: payload.sub, role: payload.role, timestamp: new Date().toISOString() },
          })
        );

        socket.on('close', () => {
          this.clients.delete(client);
        });
        socket.on('error', () => {
          this.clients.delete(client);
        });
      } catch {
        socket.close(4002, 'Token JWT invalido o expirado');
      }
    });
  }

  broadcastToDeviceSubscribers(ownerId: number, event: string, data: unknown): void {
    const message = JSON.stringify({ event, data, timestamp: new Date().toISOString() });
    for (const client of this.clients) {
      if (client.socket.readyState === WebSocket.OPEN) {
        if (client.role === 'admin' || client.userId === ownerId) {
          client.socket.send(message);
        }
      }
    }
  }

  broadcastToUser(userId: number, event: string, data: unknown): void {
    const message = JSON.stringify({ event, data, timestamp: new Date().toISOString() });
    for (const client of this.clients) {
      if (client.socket.readyState === WebSocket.OPEN && client.userId === userId) {
        client.socket.send(message);
      }
    }
  }

  getConnectedCount(): number {
    return this.clients.size;
  }

  close(): void {
    for (const client of this.clients) {
      client.socket.close();
    }
    this.clients.clear();
    this.wss?.close();
  }
}
