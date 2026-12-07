import type { Avatar, GameKind, RoomSettings } from '../types';

/**
 * Lifecycle facts the room engine can report about itself. The engine only
 * knows this interface — it never imports a database, and solo tabs run with
 * no sink at all, so telemetry stays a server-side concern.
 */
export type TelemetryEvent =
  | {
      t: 'room_created';
      roomId: string;
      code: string;
      at: number;
      settings: RoomSettings;
    }
  | {
      t: 'player_joined';
      roomId: string;
      playerId: string;
      name: string;
      avatar: Avatar;
      role: 'player' | 'spectator';
      isHost: boolean;
      at: number;
    }
  | {
      /**
       * A connection came or went. The seat itself can outlive a blip: a
       * dropped player keeps their seat for a while and may rejoin it.
       */
      t: 'presence';
      roomId: string;
      playerId: string;
      kind: 'reconnect' | 'disconnect';
      at: number;
    }
  | {
      /** The seat is gone for good: left, timed out, or the room closed. */
      t: 'player_left';
      roomId: string;
      playerId: string;
      at: number;
      reason: TelemetryLeaveReason;
    }
  | {
      t: 'round_started';
      roomId: string;
      roundId: string;
      game: GameKind;
      at: number;
      playerCount: number;
      settings: RoomSettings;
      details: Record<string, string | number>;
    }
  | {
      t: 'round_ended';
      roomId: string;
      roundId: string;
      game: GameKind;
      at: number;
      startedAt: number;
      result: TelemetryRoundResult;
      scores: TelemetryScore[];
    }
  | {
      t: 'room_closed';
      roomId: string;
      at: number;
      lastActivityAt: number;
      reason: TelemetryCloseReason;
    };

export type TelemetryLeaveReason = 'left' | 'timed_out' | 'room_closed' | 'server_restart';

export type TelemetryCloseReason = 'closed' | 'host_closed' | 'expired' | 'server_restart';

export type TelemetryRoundResult = 'won' | 'lost' | 'abandoned';

/** One seat's numbers for one round, in whatever units that game uses. */
export interface TelemetryScore {
  playerId: string;
  name: string;
  score: Record<string, number>;
}

export interface TelemetrySink {
  emit(event: TelemetryEvent): void;
  close(): void;
}
