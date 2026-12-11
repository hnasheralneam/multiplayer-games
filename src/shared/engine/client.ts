import type { ServerMessage } from '../types';

export interface Client {
  id: string;
  roomCode?: string;
  playerId?: string;
  role?: 'player' | 'spectator';
  send(message: ServerMessage): void;

  sendText?(text: string): void;
  close(code?: number, reason?: string): void;
}
