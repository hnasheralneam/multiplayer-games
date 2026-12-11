import type { ServerMessage } from '../types';

/**
 * A connected seat as the room engine sees it: an id, a join slot, and two
 * callbacks. Any transport can implement this — a WebSocket on the server,
 * a plain function pair in a solo tab.
 */
export interface Client {
  id: string;
  roomCode?: string;
  playerId?: string;
  role?: 'player' | 'spectator';
  send(message: ServerMessage): void;
  /**
   * Optional fast path for broadcasts: the transport accepts a message that
   * has already been JSON-stringified. `broadcast` uses it when present so
   * one message is serialized once for all recipients. The wire format is
   * identical to `send(JSON.stringify(message))`.
   */
  sendText?(text: string): void;
  close(code?: number, reason?: string): void;
}
