import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { env } from '../../config/env.js';
import { authenticateToken } from '../../auth/principal-resolver.js';
import type { Principal } from '../../auth/principal.js';

let io: Server | null = null;

interface SocketData {
  principal: Principal;
  expiresAt?: number;
}

/**
 * Real-time channel.
 *
 * Security model: the CLIENT NEVER CHOOSES ITS ROOMS. On connect the server derives them from the
 * authenticated principal (read from the database):
 *   user:<id>       - the user's own events
 *   role:<ROLE>     - broadcast channels per role (e.g. role:ADMIN)
 *   shop:<shopId>   - one per shop the user owns
 * There is deliberately no "join" message, so a merchant cannot subscribe to another shop.
 * Sockets are closed when the access token expires (the client reconnects with a fresh one) and
 * immediately when the account is suspended (see disconnectUser).
 */
export function initWebSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
      credentials: true,
    },
    path: '/socket.io',
    maxHttpBufferSize: 100_000,
  });

  io.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) return next(new Error('Authentication required'));

      const { principal, identity } = await authenticateToken(token);
      (socket.data as SocketData).principal = principal;
      (socket.data as SocketData).expiresAt = identity.expiresAt;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const { principal, expiresAt } = socket.data as SocketData;

    socket.join(`user:${principal.id}`);
    for (const role of principal.roles) socket.join(`role:${role}`);
    for (const shopId of principal.shopIds) socket.join(`shop:${shopId}`);

    // Close the connection exactly when the token it was opened with expires.
    let expiryTimer: NodeJS.Timeout | undefined;
    if (expiresAt) {
      const ms = Math.max(0, expiresAt * 1000 - Date.now());
      expiryTimer = setTimeout(() => socket.disconnect(true), Math.min(ms, 2_147_000_000));
    }
    socket.on('disconnect', () => {
      if (expiryTimer) clearTimeout(expiryTimer);
    });
  });

  console.log('✅ WebSocket server initialized');
  return io;
}

export function getIO(): Server {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
}

/** Force-close every live socket of a user (suspension, forced logout). */
export function disconnectUser(userId: string): void {
  io?.in(`user:${userId}`).disconnectSockets(true);
}

/** Make a user's live sockets start receiving a shop's events (e.g. right after their shop is created). */
export function subscribeUserToShop(userId: string, shopId: string): void {
  io?.in(`user:${userId}`).socketsJoin(`shop:${shopId}`);
}

// ─── Event emission helpers ─────────────────────────────────────────────────

export function emitToUser(userId: string, event: string, data: unknown): void {
  io?.to(`user:${userId}`).emit(event, data);
}

export function emitToShop(shopId: string, event: string, data: unknown): void {
  io?.to(`shop:${shopId}`).emit(event, data);
}

export function emitToRole(role: string, event: string, data: unknown): void {
  io?.to(`role:${role}`).emit(event, data);
}

export function emitToAdmins(event: string, data: unknown): void {
  emitToRole('ADMIN', event, data);
}

export type WebSocketEvent =
  | 'ORDER_CREATED'
  | 'ORDER_STATUS_UPDATED'
  | 'SHOP_CREATED'
  | 'SHOP_STATUS_UPDATED'
  | 'INVENTORY_UPDATED'
  | 'PAYMENT_STATUS_UPDATED'
  | 'NOTIFICATION_CREATED';
