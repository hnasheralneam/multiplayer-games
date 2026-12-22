import type { Avatar, GameKind, RoomSettings, SoloReport } from '../types';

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

      t: 'presence';
      roomId: string;
      playerId: string;
      kind: 'reconnect' | 'disconnect';
      at: number;
    }
  | {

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
    }
  | {
      t: 'solo';
      at: number;
      report: SoloReport;
    };

export type TelemetryLeaveReason = 'left' | 'timed_out' | 'room_closed' | 'server_restart';

export type TelemetryCloseReason = 'closed' | 'host_closed' | 'expired' | 'server_restart';

export type TelemetryRoundResult = 'won' | 'lost' | 'abandoned';

export interface TelemetryScore {
  playerId: string;
  name: string;
  score: Record<string, number>;
}

export interface TelemetrySink {
  emit(event: TelemetryEvent): void;
  close(): void;
}
