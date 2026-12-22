import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameResult, ServerMessage } from '../types';
import type { Client } from './client';
import { newId } from './crypto';
import { roundPoints } from './party';
import { Room, defaultSettings, hashToken } from './room';

function result(game: string, field: string, scores: Record<string, number>, outcome = 'won'): GameResult {
  const stats = Object.entries(scores).map(([playerId, score]) => ({ playerId, [field]: score }));
  return { game, result: outcome, stats } as unknown as GameResult;
}

describe('roundPoints', () => {
  it('pays versus games by place, sharing ties and skipping zero scores', () => {
    const points = roundPoints(result('memory', 'score', { a: 30, b: 30, c: 10, d: 5, e: 0 }));
    expect(Object.fromEntries(points)).toEqual({ a: 3, b: 3, c: 1 });
  });

  it('pays everyone who helped in a co-op win, plus a top contributor bonus', () => {
    const points = roundPoints(result('minesweeper', 'cells', { a: 40, b: 12, c: 0 }));
    expect(Object.fromEntries(points)).toEqual({ a: 3, b: 2 });
  });

  it('has no contributor bonus in solitaire', () => {
    const points = roundPoints(result('klondike', 'moves', { a: 90, b: 2 }));
    expect(Object.fromEntries(points)).toEqual({ a: 2, b: 2 });
  });

  it('pays nothing for a loss', () => {
    expect(roundPoints(result('minesweeper', 'cells', { a: 40, b: 12 }, 'lost')).size).toBe(0);
  });
});

interface TestClient extends Client {
  messages: ServerMessage[];
}

function testClient(): TestClient {
  const messages: ServerMessage[] = [];
  return { id: newId(), messages, send: (message) => messages.push(message), close() {} };
}

function join(room: Room, name: string, token?: string, spectate?: boolean) {
  const client = testClient();
  room.handleJoin(client, { t: 'join', code: 'K7QP', name, avatar: '🦊', token, spectate });
  const welcome = client.messages.find((message) => message.t === 'welcome');
  return { client, token: welcome?.t === 'welcome' ? welcome.token : undefined };
}

const reactions = (client: TestClient) => client.messages.filter((message) => message.t === 'reaction');
const score = (room: Room, name: string) =>
  room.toPublic().players.find((player) => player.name === name);

/** Everyone finds a card, then one player clears the board. */
function winMemory(room: Room, host: Client, winner: Client): void {
  room.handleMessage(host, { t: 'start' });
  vi.advanceTimersByTime(3000);
  const byPair = new Map<number, number[]>();
  for (const card of room.memory!.state.cards) {
    byPair.set(card.pairId, [...(byPair.get(card.pairId) ?? []), card.index]);
  }
  for (const index of [...byPair.values()].flat()) {
    vi.advanceTimersByTime(100);
    room.handleMessage(winner, { t: 'memory', index });
  }
  expect(room.status).toBe('results');
}

describe('party features in a room', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const makeRoom = () =>
    new Room(
      'K7QP',
      { ...defaultSettings(), game: 'memory', memoryPreset: 'cozy' },
      hashToken('host-token'),
      () => undefined
    );

  it('adds up points across rounds and clears the last gain when a round starts', () => {
    const room = makeRoom();
    const host = join(room, 'Maya', 'host-token');
    const guest = join(room, 'Sam');
    winMemory(room, host.client, guest.client);
    expect(score(room, 'Sam')).toMatchObject({ points: 3, gained: 3 });
    expect(score(room, 'Maya')).toMatchObject({ points: 0, gained: 0 });

    room.handleMessage(host.client, { t: 'lobby' });
    winMemory(room, host.client, host.client);
    expect(score(room, 'Sam')).toMatchObject({ points: 3, gained: 0 });
    expect(score(room, 'Maya')).toMatchObject({ points: 3, gained: 3 });
  });

  it('does not score a round played alone', () => {
    const room = makeRoom();
    const host = join(room, 'Maya', 'host-token');
    winMemory(room, host.client, host.client);
    expect(score(room, 'Maya')?.points).toBe(0);
  });

  it('restores a score after leaving, and after a seat times out', () => {
    const room = makeRoom();
    const host = join(room, 'Maya', 'host-token');
    const guest = join(room, 'Sam');
    winMemory(room, host.client, guest.client);
    room.handleMessage(host.client, { t: 'lobby' });

    room.handleMessage(guest.client, { t: 'leave' });
    expect(score(room, 'Sam')).toBeUndefined();
    const back = join(room, 'Sam', guest.token);
    expect(score(room, 'Sam')?.points).toBe(3);

    room.disconnect(back.client);
    vi.advanceTimersByTime(91_000);
    room.sweep(Date.now());
    expect(score(room, 'Sam')).toBeUndefined();
    join(room, 'Sam', back.token);
    expect(score(room, 'Sam')?.points).toBe(3);

    join(room, 'Stranger', 'made-up-token');
    expect(score(room, 'Stranger')?.points).toBe(0);
  });

  it('sends reactions to everyone, rate limits them, and refuses spectators', () => {
    const room = makeRoom();
    const host = join(room, 'Maya', 'host-token');
    const watcher = join(room, 'Watcher', undefined, true);
    room.handleMessage(host.client, { t: 'react', emoji: '🔥' });
    room.handleMessage(host.client, { t: 'react', emoji: '🔥' });
    expect(reactions(host.client)).toHaveLength(1);
    expect(reactions(watcher.client)).toEqual([
      { t: 'reaction', by: room.hostId, emoji: '🔥' }
    ]);

    vi.advanceTimersByTime(250);
    room.handleMessage(host.client, { t: 'react', emoji: '🎉' });
    room.handleMessage(watcher.client, { t: 'react', emoji: '🎉' });
    expect(reactions(host.client)).toHaveLength(2);
  });
});
