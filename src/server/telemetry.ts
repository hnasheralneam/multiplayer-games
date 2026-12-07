import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { TelemetryEvent, TelemetrySink } from '../shared/engine/telemetry';

/**
 * A type-only import of `node:sqlite` costs nothing at runtime, and the module
 * itself is loaded through require below. Writing
 * `import { DatabaseSync } from 'node:sqlite'` would read better, but the
 * bundler that builds `dist/server` rewrites that specifier to bare "sqlite",
 * which Node cannot resolve, and the production server dies at import time.
 * Requiring it by string keeps the specifier intact, and a Node build without
 * the builtin fails in openTelemetry() instead of crashing the room server.
 */
const nodeRequire = createRequire(import.meta.url);

function loadSqlite(): typeof import('node:sqlite') {
  return nodeRequire('node:sqlite') as typeof import('node:sqlite');
}

/**
 * Room lifecycle history in a single SQLite file. Nothing here is read by the
 * game: the server only writes, and you ask questions afterwards with
 * `sqlite3 data/telemetry.db`.
 *
 * Timestamps are epoch milliseconds (UTC) in every table.
 *
 *   rooms           one row per room instance. Codes get reused, so the
 *                   primary key is a server-side uuid, not the four letters.
 *   players         one row per seat or watcher: the name and avatar they
 *                   picked at join, joined_at / left_at, and why it ended.
 *                   A later rename shows up on the round scores instead.
 *   presence_events connect and drop blips in between. A seat survives a
 *                   short disconnect, so time connected comes from here,
 *                   while joined_at -> left_at is how long the seat lasted.
 *   rounds          one row per game played. Inserted at the start, so a
 *                   crashed round stays visible with ended_at NULL.
 *   round_scores    one row per seat per finished round, in that game's units.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS rooms (
  id               TEXT PRIMARY KEY,
  code             TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  closed_at        INTEGER,
  last_activity_at INTEGER,
  close_reason     TEXT,
  game             TEXT NOT NULL,
  preset           TEXT NOT NULL,
  width            INTEGER NOT NULL,
  height           INTEGER NOT NULL,
  mines            INTEGER NOT NULL,
  lives            INTEGER NOT NULL,
  max_players      INTEGER NOT NULL,
  late_join        INTEGER NOT NULL,
  sudoku_difficulty TEXT NOT NULL,
  klondike_draw    INTEGER NOT NULL,
  mahjong_layout   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rooms_created_idx ON rooms(created_at);
CREATE INDEX IF NOT EXISTS rooms_code_idx ON rooms(code);

CREATE TABLE IF NOT EXISTS players (
  room_id      TEXT NOT NULL,
  player_id    TEXT NOT NULL,
  name         TEXT NOT NULL,
  avatar       TEXT NOT NULL,
  role         TEXT NOT NULL,
  is_host      INTEGER NOT NULL,
  joined_at    INTEGER NOT NULL,
  left_at      INTEGER,
  leave_reason TEXT,
  PRIMARY KEY (room_id, player_id)
);
CREATE INDEX IF NOT EXISTS players_joined_idx ON players(joined_at);

CREATE TABLE IF NOT EXISTS presence_events (
  room_id   TEXT NOT NULL,
  player_id TEXT NOT NULL,
  kind      TEXT NOT NULL,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS presence_at_idx ON presence_events(at);
CREATE INDEX IF NOT EXISTS presence_room_idx ON presence_events(room_id, player_id);

CREATE TABLE IF NOT EXISTS rounds (
  room_id       TEXT NOT NULL,
  id            TEXT NOT NULL,
  game          TEXT NOT NULL,
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER,
  duration_ms   INTEGER,
  result        TEXT,
  player_count  INTEGER NOT NULL,
  settings_json TEXT NOT NULL,
  details_json  TEXT NOT NULL,
  PRIMARY KEY (room_id, id)
);
CREATE INDEX IF NOT EXISTS rounds_started_idx ON rounds(started_at);
CREATE INDEX IF NOT EXISTS rounds_game_idx ON rounds(game);

CREATE TABLE IF NOT EXISTS round_scores (
  room_id    TEXT NOT NULL,
  round_id   TEXT NOT NULL,
  player_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  rank       INTEGER NOT NULL,
  score_json TEXT NOT NULL,
  PRIMARY KEY (room_id, round_id, player_id)
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const SCHEMA_VERSION = '1';

/** Relative paths resolve against the server's working directory. */
export const DEFAULT_DB_FILE = 'data/telemetry.db';

/** Everything the sink writes, prepared once at open. */
interface Statements {
  roomInsert: StatementSync;
  roomClose: StatementSync;
  playerInsert: StatementSync;
  playerLeave: StatementSync;
  presence: StatementSync;
  roundInsert: StatementSync;
  roundEnd: StatementSync;
  roundEndInsert: StatementSync;
  scoreInsert: StatementSync;
  scoreDelete: StatementSync;
}

export interface TelemetryOpenOptions {
  /** Path to the database file, or ':memory:' for tests. */
  file: string;
  /** Called the first time a write fails, so a broken disk cannot spam. */
  onError?: (error: unknown) => void;
}

export class SqliteTelemetry implements TelemetrySink {
  private readonly db: DatabaseSync;
  private readonly sql: Statements;
  private readonly onError: (error: unknown) => void;
  private reported = false;

  constructor(options: TelemetryOpenOptions) {
    const sqlite = loadSqlite();
    this.onError = options.onError ?? defaultOnError;
    if (options.file !== ':memory:') {
      mkdirSync(path.dirname(path.resolve(options.file)), { recursive: true });
    }
    this.db = new sqlite.DatabaseSync(options.file);
    // WAL keeps writes cheap; NORMAL still survives a process kill. A network
    // mount cannot hold WAL, so fall back to the default journal quietly.
    try {
      this.db.exec('PRAGMA journal_mode = WAL');
    } catch {
      this.db.exec('PRAGMA journal_mode = DELETE');
    }
    this.db.exec('PRAGMA synchronous = NORMAL');
    this.db.exec(SCHEMA);
    this.db
      .prepare(`INSERT OR IGNORE INTO meta(key, value) VALUES ('schema_version', ?)`)
      .run(SCHEMA_VERSION);
    this.sql = {
      roomInsert: this.db.prepare(
        `INSERT OR IGNORE INTO rooms
           (id, code, created_at, game, preset, width, height, mines, lives,
            max_players, late_join, sudoku_difficulty, klondike_draw, mahjong_layout)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      roomClose: this.db.prepare(
        `UPDATE rooms SET closed_at = ?, last_activity_at = ?, close_reason = ?
          WHERE id = ? AND closed_at IS NULL`
      ),
      playerInsert: this.db.prepare(
        `INSERT OR IGNORE INTO players
           (room_id, player_id, name, avatar, role, is_host, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ),
      playerLeave: this.db.prepare(
        `UPDATE players SET left_at = ?, leave_reason = ?
          WHERE room_id = ? AND player_id = ? AND left_at IS NULL`
      ),
      presence: this.db.prepare(
        `INSERT INTO presence_events(room_id, player_id, kind, at) VALUES (?, ?, ?, ?)`
      ),
      roundInsert: this.db.prepare(
        `INSERT OR IGNORE INTO rounds
           (room_id, id, game, started_at, player_count, settings_json, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ),
      roundEnd: this.db.prepare(
        `UPDATE rounds SET ended_at = ?, duration_ms = ?, result = ?
          WHERE room_id = ? AND id = ?`
      ),
      roundEndInsert: this.db.prepare(
        `INSERT OR IGNORE INTO rounds
           (room_id, id, game, started_at, ended_at, duration_ms, result,
            player_count, settings_json, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', '{}')`
      ),
      scoreDelete: this.db.prepare('DELETE FROM round_scores WHERE room_id = ? AND round_id = ?'),
      scoreInsert: this.db.prepare(
        `INSERT OR REPLACE INTO round_scores(room_id, round_id, player_id, name, rank, score_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
    };
    this.reconcile();
  }

  /**
   * A process that died took its rooms with it. Close anything still open so
   * "rooms open right now" never grows, and mark unfinished rounds abandoned.
   */
  private reconcile(): void {
    const open = this.db
      .prepare('SELECT id, created_at FROM rooms WHERE closed_at IS NULL')
      .all() as Array<{ id: string; created_at: number }>;
    if (open.length === 0) return;
    const lastSeen = this.db.prepare(
      `SELECT MAX(ts) AS ts FROM (
         SELECT MAX(at) AS ts FROM presence_events WHERE room_id = ?1
         UNION ALL SELECT MAX(started_at) FROM rounds WHERE room_id = ?1
         UNION ALL SELECT MAX(ended_at) FROM rounds WHERE room_id = ?1
         UNION ALL SELECT MAX(joined_at) FROM players WHERE room_id = ?1
         UNION ALL SELECT MAX(left_at) FROM players WHERE room_id = ?1
       )`
    );
    this.db.exec('BEGIN');
    try {
      for (const room of open) {
        const seen = lastSeen.get(room.id) as { ts: number | null } | undefined;
        const closedAt = Math.max(room.created_at, seen?.ts ?? room.created_at);
        this.sql.roomClose.run(closedAt, closedAt, 'crash', room.id);
      }
      this.db.exec(
        `UPDATE players
            SET left_at = (SELECT closed_at FROM rooms WHERE rooms.id = players.room_id),
                leave_reason = 'crash'
          WHERE left_at IS NULL
            AND room_id IN (SELECT id FROM rooms WHERE close_reason = 'crash')`
      );
      this.db.exec(
        `UPDATE rounds SET result = 'abandoned'
          WHERE result IS NULL AND room_id IN (SELECT id FROM rooms WHERE close_reason = 'crash')`
      );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  emit(event: TelemetryEvent): void {
    try {
      this.write(event);
    } catch (error) {
      if (this.reported) return;
      this.reported = true;
      this.onError(error);
    }
  }

  /**
   * Read access for diagnostics and tests. The game itself never reads back.
   */
  rows(sql: string, ...params: unknown[]): Record<string, unknown>[] {
    return this.db.prepare(sql).all(...(params as never[]));
  }

  close(): void {
    try {
      if (this.db.isOpen) this.db.close();
    } catch (error) {
      this.onError(error);
    }
  }

  private write(event: TelemetryEvent): void {
    switch (event.t) {
      case 'room_created':
        this.sql.roomInsert.run(
          event.roomId,
          event.code,
          event.at,
          event.settings.game,
          event.settings.preset,
          event.settings.width,
          event.settings.height,
          event.settings.mines,
          event.settings.lives,
          event.settings.maxPlayers,
          event.settings.lateJoin ? 1 : 0,
          event.settings.sudokuDifficulty,
          event.settings.klondikeDraw,
          event.settings.mahjongLayout
        );
        return;
      case 'player_joined':
        this.sql.playerInsert.run(
          event.roomId,
          event.playerId,
          event.name,
          event.avatar,
          event.role,
          event.isHost ? 1 : 0,
          event.at
        );
        return;
      case 'presence':
        this.sql.presence.run(event.roomId, event.playerId, event.kind, event.at);
        return;
      case 'player_left':
        this.sql.playerLeave.run(event.at, event.reason, event.roomId, event.playerId);
        return;
      case 'round_started':
        this.sql.roundInsert.run(
          event.roomId,
          event.roundId,
          event.game,
          event.at,
          event.playerCount,
          JSON.stringify(event.settings),
          JSON.stringify(event.details)
        );
        return;
      case 'round_ended': {
        const durationMs = Math.max(0, event.at - event.startedAt);
        const ended = this.sql.roundEnd.run(
          event.at,
          durationMs,
          event.result,
          event.roomId,
          event.roundId
        ).changes;
        if (!ended) {
          this.sql.roundEndInsert.run(
            event.roomId,
            event.roundId,
            event.game,
            event.startedAt,
            event.at,
            durationMs,
            event.result,
            event.scores.length
          );
        }
        this.sql.scoreDelete.run(event.roomId, event.roundId);
        event.scores.forEach((score, index) => {
          this.sql.scoreInsert.run(
            event.roomId,
            event.roundId,
            score.playerId,
            score.name,
            index + 1,
            JSON.stringify(score.score)
          );
        });
        return;
      }
      case 'room_closed':
        this.sql.roomClose.run(event.at, event.lastActivityAt, event.reason, event.roomId);
        return;
    }
  }
}

function defaultOnError(error: unknown): void {
  console.error('[telemetry] write failed; game telemetry is paused:', error);
}

/**
 * The database file TELEMETRY_DB points at, or null when telemetry is off.
 * Exported so the boot banner can say where the history is going.
 */
export function telemetryFile(env: NodeJS.ProcessEnv = process.env): string | null {
  const setting = (env.TELEMETRY_DB ?? DEFAULT_DB_FILE).trim();
  if (/^(off|none|false|0)$/i.test(setting)) return null;
  return setting;
}

/**
 * Opens the sink named by TELEMETRY_DB. Any failure disables telemetry rather
 * than taking the room server with it.
 */
export function openTelemetry(env: NodeJS.ProcessEnv = process.env): TelemetrySink | undefined {
  const file = telemetryFile(env);
  if (!file) return undefined;
  try {
    return new SqliteTelemetry({ file });
  } catch (error) {
    console.error(
      '[telemetry] could not open the database at',
      file,
      '- continuing without it:',
      error
    );
    return undefined;
  }
}
