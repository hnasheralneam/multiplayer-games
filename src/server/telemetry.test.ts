import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '../shared/types';
import type { Client } from '../shared/engine/client';
import { newId } from '../shared/engine/crypto';
import { Room, defaultSettings, hashToken } from '../shared/engine/room';
import { SqliteTelemetry } from './telemetry';

interface TestClient extends Client {
  messages: ServerMessage[];
}

function testClient(): TestClient {
  const messages: ServerMessage[] = [];
  return {
    id: newId(),
    messages,
    send(message: ServerMessage) {
      messages.push(message);
    },
    close() {}
  };
}

function makeRoom(telemetry: SqliteTelemetry, overrides = {}): Room {
  return new Room(
    'K7QP',
    {
      ...defaultSettings(),
      preset: 'cozy',
      width: 9,
      height: 9,
      mines: 10,
      lives: 1,
      ...overrides
    },
    hashToken('host-token'),
    () => undefined,
    { telemetry, telemetryId: 'room-1' }
  );
}

function rows(sink: SqliteTelemetry, sql: string, ...params: unknown[]) {
  return sink.rows(sql, ...params);
}

describe('sqlite telemetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('records solo reports without creating a room', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    sink.emit({ t: 'solo', at: 1000, report: { kind: 'started', game: 'sudoku' } });
    sink.emit({
      t: 'solo',
      at: 5000,
      report: { kind: 'ended', game: 'sudoku', result: 'won', durationMs: 4000 }
    });
    expect(rows(sink, 'SELECT * FROM solo_events ORDER BY at')).toEqual([
      { at: 1000, kind: 'started', game: 'sudoku', result: null, duration_ms: null },
      { at: 5000, kind: 'ended', game: 'sudoku', result: 'won', duration_ms: 4000 }
    ]);
    expect(rows(sink, 'SELECT * FROM rooms')).toEqual([]);
    sink.close();
  });

  it('records the room, its seats, and a finished round', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    const room = makeRoom(sink);
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });

    expect(rows(sink, 'SELECT code, game, closed_at FROM rooms')).toEqual([
      { code: 'K7QP', game: 'minesweeper', closed_at: null }
    ]);
    expect(rows(sink, 'SELECT name, role, is_host FROM players ORDER BY name')).toEqual([
      { name: 'Maya', role: 'player', is_host: 1 },
      { name: 'Sam', role: 'player', is_host: 0 }
    ]);

    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    room.handleMessage(host, { t: 'reveal', i: 40 });
    vi.advanceTimersByTime(100);
    const mine = [...(room.round?.minesSet ?? [])][0];
    room.handleMessage(guest, { t: 'reveal', i: mine });

    const rounds = rows(sink, 'SELECT game, result, duration_ms, player_count FROM rounds');
    expect(rounds).toHaveLength(1);
    expect(rounds[0]).toMatchObject({ game: 'minesweeper', result: 'lost', player_count: 2 });
    expect(Number(rounds[0].duration_ms)).toBeGreaterThanOrEqual(100);

    const scores = rows(sink, 'SELECT name, rank, score_json FROM round_scores ORDER BY rank');
    expect(scores).toHaveLength(2);
    expect(JSON.parse(String(scores[0].score_json)).cells).toBeGreaterThan(0);

    room.destroy('Maya closed the room.', 'host_closed');
    expect(rows(sink, 'SELECT closed_at, close_reason FROM rooms')[0]).toEqual({
      closed_at: Date.now(),
      close_reason: 'host_closed'
    });
    expect(rows(sink, 'SELECT leave_reason FROM players ORDER BY leave_reason')).toEqual([
      { leave_reason: 'room_closed' },
      { leave_reason: 'room_closed' }
    ]);
    sink.close();
  });

  it('seats a dropped player through the blip instead of closing the seat', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    const room = makeRoom(sink);
    const host = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });

    room.disconnect(host);
    vi.advanceTimersByTime(1_000);
    const back = testClient();
    room.handleJoin(back, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });

    expect(rows(sink, 'SELECT kind FROM presence_events ORDER BY at')).toEqual([
      { kind: 'disconnect' },
      { kind: 'reconnect' }
    ]);
    expect(rows(sink, 'SELECT left_at FROM players')[0]).toEqual({ left_at: null });

    vi.advanceTimersByTime(91_000);
    const gone = testClient();
    room.handleJoin(gone, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.disconnect(gone);
    vi.advanceTimersByTime(91_000);
    room.sweep(Date.now());

    expect(rows(sink, 'SELECT name, leave_reason FROM players ORDER BY joined_at')).toEqual([
      { name: 'Maya', leave_reason: null },
      { name: 'Sam', leave_reason: 'timed_out' }
    ]);
    sink.close();
  });

  it('marks a round abandoned when the room dies mid-game', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    const room = makeRoom(sink);
    const host = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    room.handleMessage(host, { t: 'reveal', i: 40 });

    room.destroy('The server is restarting.', 'server_restart');

    expect(rows(sink, 'SELECT result, ended_at FROM rounds')).toEqual([
      { result: 'abandoned', ended_at: Date.now() }
    ]);
    expect(rows(sink, 'SELECT close_reason FROM rooms')[0]).toEqual({ close_reason: 'server_restart' });
    expect(rows(sink, 'SELECT leave_reason FROM players')[0]).toEqual({
      leave_reason: 'server_restart'
    });
    sink.close();
  });

  it('counts watchers as seats that come and go', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    const room = makeRoom(sink, { lateJoin: false });
    const host = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    const watcher = testClient();
    room.handleJoin(watcher, { t: 'join', code: 'K7QP', name: 'Ann', avatar: '🐙' });

    expect(rows(sink, 'SELECT name, role FROM players ORDER BY joined_at')).toEqual([
      { name: 'Maya', role: 'player' },
      { name: 'Watcher', role: 'spectator' }
    ]);
    room.disconnect(watcher);
    const watcherRow = rows(sink, "SELECT leave_reason FROM players WHERE role = 'spectator'")[0];
    expect(watcherRow.leave_reason).toBe('left');
    sink.close();
  });

  it('closes a watcher row when that same connection takes a seat', () => {
    const sink = new SqliteTelemetry({ file: ':memory:' });
    const room = makeRoom(sink, { maxPlayers: 2 });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊', token: 'host-token' });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });

    vi.advanceTimersByTime(5);
    const third = testClient();
    room.handleJoin(third, { t: 'join', code: 'K7QP', name: 'Ann', avatar: '🐙', spectate: true });
    vi.advanceTimersByTime(5);
    room.handleMessage(guest, { t: 'leave' });
    vi.advanceTimersByTime(5);
    room.handleJoin(third, { t: 'join', code: 'K7QP', name: 'Ann', avatar: '🐙' });

    expect(rows(sink, 'SELECT name, role, left_at IS NOT NULL AS closed FROM players ORDER BY joined_at')).toEqual([
      { name: 'Maya', role: 'player', closed: 0 },
      { name: 'Sam', role: 'player', closed: 1 },
      { name: 'Watcher', role: 'spectator', closed: 1 },
      { name: 'Ann', role: 'player', closed: 0 }
    ]);
    sink.close();
  });

  it('never lets a broken database reach the game', () => {
    const onError = vi.fn();
    const sink = new SqliteTelemetry({ file: ':memory:', onError });
    sink.close();
    const room = makeRoom(sink);
    const host = testClient();

    expect(() => room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊' })).not.toThrow();
    expect(room.players.size).toBe(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
