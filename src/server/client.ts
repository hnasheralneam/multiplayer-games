import type { WebSocket } from 'ws';
import type { Client as EngineClient } from '../shared/engine/client';

/**
 * A WebSocket connection. The engine only sees the EngineClient half.
 * The object built in index.ts also implements the optional `sendText`
 * fast path (socket.send of pre-serialized JSON) used by room broadcasts.
 */
export interface Client extends EngineClient {
  ip: string;
  socket: WebSocket;
  joinedAt: number;
}
