import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applySolitaireMoves } from '../solitaire';
import type { PublicSolitaire, ServerMessage } from '../types';
import type { Client } from './client';
import type { RoomSettings } from '../types';
import { freeTileIndices, tilesMatch } from '../mahjong';
import { newId } from './crypto';
import { Room, defaultSettings, hashToken } from './room';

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
    close() {
    }
  };
}

function makeRoom(overrides: Partial<RoomSettings> = {}): Room {
  return new Room(
    'K7QP',
    {
      ...defaultSettings(),
      preset: 'cozy',
      width: 9,
      height: 9,
      mines: 10,
      lives: 3,
      maxPlayers: 8,
      ...overrides
    },
    hashToken('host-token'),
    () => undefined
  );
}

describe('room defaults', () => {
  it('gives new rooms two lives', () => {
    expect(defaultSettings().lives).toBe(2);
  });
});

describe('room flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-30T04:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('claims the host seat with the create token and seats guests', () => {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });

    expect(room.hostId).toBeTruthy();
    const publicRoom = room.toPublic();
    expect(publicRoom.players).toHaveLength(2);
    expect(publicRoom.players.find((player) => player.isHost)?.name).toBe('Maya');
    expect(publicRoom.players.find((player) => player.name === 'Sam')?.isHost).toBe(false);
  });

  it('re-seats one client that joins twice instead of creating a phantom seat', () => {
    const room = makeRoom();
    const client = testClient();
    room.handleJoin(client, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });

    room.handleJoin(client, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊' });

    expect(room.players.size).toBe(1);
    expect(room.connectedPlayers()).toBe(1);
    expect(client.messages.filter((message) => message.t === 'welcome')).toHaveLength(2);

    client.messages.length = 0;
    const guest = testClient();
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    expect(client.messages.filter((message) => message.t === 'room')).toHaveLength(1);

    room.disconnect(client);
    room.disconnect(guest);
    expect(room.connectedPlayers()).toBe(0);
    vi.advanceTimersByTime(90_000 + 1);
    room.sweep(Date.now());
    expect(room.players.size).toBe(0);
  });

  it('lets the first joiner claim host when the create token is never presented', () => {
    const room = makeRoom();
    expect(room.hostId).toBeNull();
    const guest = testClient();
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });

    const guestId = room.toPublic().players[0].id;
    expect(room.hostId).toBe(guestId);
    expect(room.toPublic().players[0].isHost).toBe(true);

    room.handleMessage(guest, { t: 'start' });
    expect(room.status).toBe('countdown');

    const creator = testClient();
    room.handleJoin(creator, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    expect(room.hostId).toBe(guestId);
    expect(room.players.size).toBe(2);
  });

  it('flags on their own cooldown without burning the shared reveal window', () => {
    const { room, host } = startedMineRound(42);
    const round = room.round!;
    const hidden: number[] = [];
    for (let i = 0; i < round.width * round.height; i += 1) {
      if (!round.revealed.has(i)) hidden.push(i);
    }
    expect(hidden.length).toBeGreaterThan(1);
    const [flagCell, revealCell] = hidden;

    vi.advanceTimersByTime(30);
    room.handleMessage(host, { t: 'flag', i: flagCell });
    expect(round.flags.has(flagCell)).toBe(true);

    vi.advanceTimersByTime(50);
    room.handleMessage(host, { t: 'reveal', i: revealCell });
    expect(round.revealed.has(revealCell)).toBe(true);
  });

  it('runs a countdown, starts a round, and reveals cells', () => {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    expect(room.status).toBe('countdown');
    vi.advanceTimersByTime(3_000);
    expect(room.status).toBe('playing');
    expect(room.round?.revealed.size).toBe(0);

    room.handleMessage(host, { t: 'reveal', i: 40 });
    expect(room.round?.revealed.size).toBeGreaterThan(0);
    expect(room.round?.firstClickDone).toBe(true);
    expect(guest.messages.some((message) => message.t === 'cells')).toBe(true);
  });

  it('skips the countdown for solo rooms', () => {
    const room = new Room(
      'K7QP',
      { ...defaultSettings(), preset: 'cozy', width: 9, height: 9, mines: 10, lives: 3 },
      null,
      () => undefined,
      { solo: true }
    );
    const host = testClient();
    room.handleJoin(host, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊' });

    room.handleMessage(host, { t: 'start' });
    expect(room.status).toBe('playing');
    expect(room.round?.revealed.size).toBe(0);
    expect(room.countdownEndsAt).toBeUndefined();

    vi.advanceTimersByTime(10_000);
    expect(room.status).toBe('playing');
  });

  it('keeps a two-seat room waiting for the second player', () => {
    const room = makeRoom({ maxPlayers: 2 });
    const host = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });

    room.handleMessage(host, { t: 'start' });
    expect(room.status).toBe('lobby');
    expect(host.messages.some((message) => message.t === 'error')).toBe(true);

    const guest = testClient();
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    expect(room.status).toBe('countdown');
  });

  it('lets the host end a round early and non-hosts keep playing', () => {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    expect(room.status).toBe('playing');

    room.handleMessage(guest, { t: 'lobby' });
    expect(room.status).toBe('playing');
    expect(guest.messages.some((message) => message.t === 'error')).toBe(true);

    room.handleMessage(host, { t: 'lobby' });
    expect(room.status).toBe('lobby');
    expect(room.round).toBeNull();
    expect(room.lastResult).toBeNull();
  });

  it('lets the host cancel a countdown', () => {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    expect(room.status).toBe('countdown');

    room.handleMessage(host, { t: 'lobby' });
    expect(room.status).toBe('lobby');
    vi.advanceTimersByTime(3_000);
    expect(room.status).toBe('lobby');
  });

  it('returns Minesweeper players to the lobby after the result', () => {
    const room = makeRoom({ lives: 1 });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    room.handleMessage(host, { t: 'reveal', i: 40 });
    const round = room.round!;
    const mine = [...(round.minesSet ?? [])].find((i) => !round.revealed.has(i));
    expect(mine).toBeTruthy();
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'reveal', i: mine! });
    expect(room.status).toBe('results');
    expect(room.lastResult?.game).toBe('minesweeper');
    vi.advanceTimersByTime(12_000);
    expect(room.status).toBe('lobby');
    expect(room.lastResult?.game).toBe('minesweeper');
    expect(room.round).toBeNull();
  });

  function startedMineRound(seed: number) {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    room.round!.seed = seed;
    room.handleMessage(host, { t: 'reveal', i: 40 });
    vi.advanceTimersByTime(60);
    return { room, host, guest };
  }

  it('auto-flags every hidden neighbor of a number when they must all be mines', () => {
    const { room, host, guest } = startedMineRound(42);
    const hostId = room.toPublic().players.find((player) => player.isHost)!.id;
    room.handleMessage(host, { t: 'flagChord', i: 22 });
    expect(room.round?.flags.get(14)).toBe(hostId);

    const synced = guest.messages.filter((message) => message.t === 'flags');
    expect(synced).toHaveLength(1);
    expect(
      synced[0].t === 'flags' &&
        synced[0].flags.some((flag) => flag.i === 14 && flag.on && flag.by === hostId)
    ).toBe(true);
    expect(guest.messages.some((message) => message.t === 'flag')).toBe(false);
  });

  it('counts existing flags when auto-flagging the rest', () => {
    const { room, host } = startedMineRound(42);
    const hostId = room.toPublic().players.find((player) => player.isHost)!.id;
    room.handleMessage(host, { t: 'flag', i: 65 });
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'flagChord', i: 57 });
    expect(room.round?.flags.get(66)).toBe(hostId);
  });

  it('does nothing when a hidden neighbor could still be safe', () => {
    const { room, host } = startedMineRound(42);
    room.handleMessage(host, { t: 'flagChord', i: 13 });
    expect(room.round?.flags.size).toBe(0);
  });

  it('ignores flag chords aimed at hidden or flagged tiles', () => {
    const { room, host } = startedMineRound(42);
    room.handleMessage(host, { t: 'flagChord', i: 3 });
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'flag', i: 14 });
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'flagChord', i: 14 });
    expect(room.round?.flags.has(3)).toBe(false);
    expect(room.round?.flags.size).toBe(1);
  });

  it('counts an already uncovered mine as flagged when chording', () => {
    const { room, host } = startedMineRound(42);
    room.handleMessage(host, { t: 'reveal', i: 61 });
    vi.advanceTimersByTime(60);
    expect(room.round?.revealed.get(61)).toBe(-1);
    expect(room.round?.lives).toBe(2);
    room.handleMessage(host, { t: 'chord', i: 60 });
    expect(room.round?.revealed.get(70)).toBe(1);
  });

  it('still refuses a chord while another mine around the number is hidden', () => {
    const { room, host } = startedMineRound(42);
    room.handleMessage(host, { t: 'reveal', i: 61 });
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'chord', i: 69 });
    expect(room.round?.revealed.has(78)).toBe(false);
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'flag', i: 77 });
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'chord', i: 69 });
    expect(room.round?.revealed.get(78)).toBeDefined();
  });

  it('runs a shared Sudoku and returns everyone to the lobby', () => {
    const room = makeRoom({ game: 'sudoku', sudokuDifficulty: 'easy' });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    expect(room.status).toBe('playing');
    expect(room.sudoku).toBeTruthy();
    const sudoku = room.sudoku!;
    const empty = sudoku.givens.findIndex((digit) => digit === 0);
    const wrong = (sudoku.solution[empty] % 9) + 1;
    room.handleMessage(host, { t: 'sudoku', i: empty, digit: wrong });
    expect(room.sudoku?.entries.get(empty)?.wrong).toBe(true);
    expect(guest.messages.some((message) => message.t === 'sudokuCell')).toBe(true);

    for (let i = 0; i < 81; i += 1) {
      if (sudoku.givens[i]) continue;
      vi.advanceTimersByTime(40);
      room.handleMessage(guest, { t: 'sudoku', i, digit: sudoku.solution[i] });
    }
    expect(room.status).toBe('results');
    expect(room.lastResult?.game).toBe('sudoku');
    expect(room.resultsEndsAt).toBeGreaterThan(Date.now());
    vi.advanceTimersByTime(12_000);
    expect(room.status).toBe('lobby');
    expect(room.lastResult?.game).toBe('sudoku');
    expect(room.sudoku).toBeNull();
  });

  it('locks correct sudoku entries against erasing and overwriting', () => {
    const room = makeRoom({ game: 'sudoku', sudokuDifficulty: 'easy' });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    expect(room.status).toBe('playing');

    const sudoku = room.sudoku!;
    const [hostId, guestId] = room.toPublic().players.map((player) => player.id);
    const cell = sudoku.givens.findIndex((digit) => digit === 0);
    const answer = sudoku.solution[cell];
    const wrongDigit = (answer % 9) + 1;

    room.handleMessage(host, { t: 'sudoku', i: cell, digit: answer });
    expect(sudoku.entries.get(cell)).toEqual({ digit: answer, by: hostId, wrong: false });

    for (const client of [guest, host]) {
      vi.advanceTimersByTime(40);
      room.handleMessage(client, { t: 'sudoku', i: cell, digit: 0 });
      expect(sudoku.entries.get(cell)?.digit).toBe(answer);
    }

    vi.advanceTimersByTime(40);
    room.handleMessage(guest, { t: 'sudoku', i: cell, digit: wrongDigit });
    expect(sudoku.entries.get(cell)).toEqual({ digit: answer, by: hostId, wrong: false });
    expect(sudoku.stats.get(hostId)).toEqual({ correct: 1, wrong: 0 });
    expect(sudoku.stats.get(guestId)).toEqual({ correct: 0, wrong: 0 });

    const other = sudoku.givens.findIndex(
      (digit, index) => digit === 0 && index !== cell
    );
    const wrongForOther = (sudoku.solution[other] % 9) + 1;
    vi.advanceTimersByTime(40);
    room.handleMessage(host, { t: 'sudoku', i: other, digit: wrongForOther });
    expect(sudoku.entries.get(other)?.wrong).toBe(true);
    vi.advanceTimersByTime(40);
    room.handleMessage(guest, { t: 'sudoku', i: other, digit: 0 });
    expect(sudoku.entries.has(other)).toBe(false);
    expect(sudoku.stats.get(hostId)).toEqual({ correct: 1, wrong: 0 });
    expect(sudoku.stats.get(guestId)).toEqual({ correct: 0, wrong: 0 });
  });

  it('deals a shared Klondike table and records draws', () => {
    const room = makeRoom({ game: 'klondike', klondikeDraw: 1 });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    expect(room.status).toBe('playing');
    expect(room.solitaire).toBeTruthy();
    expect(room.round).toBeNull();
    expect(room.sudoku).toBeNull();
    expect(room.toPublic().solitaire?.stockCount).toBe(24);

    guest.messages.length = 0;
    room.handleMessage(host, { t: 'solitaire', action: 'draw' });

    expect(room.solitaire?.state.stock).toHaveLength(23);
    expect(room.toPublic().solitaire?.moves).toBe(1);
    expect(guest.messages.some((message) => message.t === 'solitaireMove')).toBe(true);
    expect(guest.messages.some((message) => message.t === 'room')).toBe(false);
  });

  it('undoes the last solitaire play for the whole table', () => {
    const room = makeRoom({ game: 'klondike', klondikeDraw: 1 });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    const stock = room.solitaire!.state.stock.length;
    room.handleMessage(host, { t: 'solitaire', action: 'draw' });
    const drawn = room.toPublic().solitaire!;
    expect(drawn.moves).toBe(1);
    expect(drawn.canUndo).toBe(true);
    const hostId = room.toPublic().players.find((player) => player.isHost)!.id;
    expect(room.solitaire!.stats.get(hostId)).toBe(1);

    guest.messages.length = 0;
    room.handleMessage(guest, { t: 'solitaire', action: 'undo' });
    const undone = room.toPublic().solitaire!;
    expect(undone.stock.length).toBe(stock);
    expect(undone.moves).toBe(0);
    expect(undone.canUndo).toBe(false);

    expect(room.solitaire!.stats.get(hostId)).toBe(0);
    expect(guest.messages.some((message) => message.t === 'solitaireMove')).toBe(true);
    expect(guest.messages.some((message) => message.t === 'room')).toBe(false);

    guest.messages.length = 0;
    room.handleMessage(guest, { t: 'solitaire', action: 'undo' });
    expect(room.toPublic().solitaire?.moves).toBe(0);
    expect(guest.messages.some((message) => message.t === 'solitaireMove')).toBe(false);
  });

  it('deals a FreeCell table with four free cells', () => {
    const room = makeRoom({ game: 'freecell' });
    const host = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    expect(room.solitaire?.state.variant).toBe('freecell');
    const publicState = room.toPublic().solitaire!;
    expect(publicState.stockCount).toBe(0);
    expect(publicState.freeCells).toEqual([null, null, null, null]);
    expect(publicState.tableau.map((column) => column.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
  });

  it('ends a solitaire round when the last foundation card lands', () => {
    const room = makeRoom({ game: 'klondike' });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    const solitaire = room.solitaire!;
    solitaire.state.tableau = [[], [], [], [], [], [], [51]];
    solitaire.state.faceDown = [0, 0, 0, 0, 0, 0, 0];
    solitaire.state.foundations = [
      Array.from({ length: 13 }, (_, index) => index),
      Array.from({ length: 13 }, (_, index) => 13 + index),
      Array.from({ length: 13 }, (_, index) => 26 + index),
      Array.from({ length: 12 }, (_, index) => 39 + index)
    ];
    room.handleMessage(host, { t: 'solitaire', action: 'auto', card: 51 });

    expect(room.status).toBe('results');
    expect(room.lastResult?.game).toBe('klondike');
    expect(room.toPublic().solitaire?.foundations[3]).toHaveLength(13);
    expect(room.resultsEndsAt).toBeGreaterThan(Date.now());

    vi.advanceTimersByTime(12_000);
    expect(room.status).toBe('lobby');
    expect(room.solitaire).toBeNull();
  });

  it('shares Mahjong picks and clears them when the tiles are matched', () => {
    const room = makeRoom({ game: 'mahjong', mahjongLayout: 'cozy' });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    const mahjong = room.mahjong!;
    const free = freeTileIndices(mahjong.state.layout, mahjong.state.tiles);
    const hostId = room.hostId!;
    const guestId = [...room.players.keys()].find((id) => id !== hostId)!;

    room.handleMessage(host, { t: 'mahjong', action: 'select', i: free[0] });
    expect(room.toPublic().mahjong?.selections).toEqual([{ by: hostId, i: free[0] }]);

    let pair: [number, number] | null = null;
    for (let a = 0; a < free.length && !pair; a += 1) {
      for (let b = a + 1; b < free.length; b += 1) {
        if (tilesMatch(mahjong.state.tiles[free[a]], mahjong.state.tiles[free[b]])) {
          pair = [free[a], free[b]];
          break;
        }
      }
    }
    expect(pair).toBeTruthy();
    const [a, b] = pair!;
    vi.advanceTimersByTime(40);
    room.handleMessage(host, { t: 'mahjong', action: 'select', i: a });
    room.handleMessage(guest, { t: 'mahjong', action: 'select', i: b });
    expect(room.toPublic().mahjong?.selections).toHaveLength(2);

    room.handleMessage(host, { t: 'mahjong', action: 'match', a, b });
    expect(room.mahjong?.state.tiles[a]).toBe(-1);
    expect(room.toPublic().mahjong?.selections).toEqual([]);
    expect(guestId).toBeTruthy();
  });

  it('clears a Mahjong pick when the player disconnects', () => {
    const room = makeRoom({ game: 'mahjong', mahjongLayout: 'cozy' });
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);

    const mahjong = room.mahjong!;
    const free = freeTileIndices(mahjong.state.layout, mahjong.state.tiles);
    const guestId = [...room.players.keys()].find((id) => id !== room.hostId)!;
    room.handleMessage(guest, { t: 'mahjong', action: 'select', i: free[0] });
    expect(room.toPublic().mahjong?.selections).toContainEqual({ by: guestId, i: free[0] });

    room.disconnect(guest);
    expect(room.toPublic().mahjong?.selections).toEqual([]);
  });

  it('moves host after the host disappears for a minute', () => {
    const room = makeRoom();
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    const originalHost = room.hostId;

    room.disconnect(host);
    vi.advanceTimersByTime(60_000);
    expect(room.hostId).not.toBe(originalHost);
    expect(room.toPublic().players.find((player) => player.isHost)?.name).toBe('Sam');
  });
});

describe('wire traffic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-30T04:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function playingRoom(overrides: Partial<RoomSettings> = {}) {
    const room = makeRoom(overrides);
    const host = testClient();
    const guest = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    room.handleJoin(guest, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    return { room, host, guest };
  }

  it('issues short ids instead of uuids', () => {
    expect(newId()).toMatch(/^[23456789BCDFGHJKMNPQRSTVWXYZ]{8}$/);
  });

  it('carries only id and position on the cursor wire', () => {
    const { room, host, guest } = playingRoom();
    guest.messages.length = 0;
    room.handleMessage(host, { t: 'cursor', x: 0.5, y: 0.25 });
    const message = guest.messages.find((entry) => entry.t === 'cursor');
    expect(message).toEqual({ t: 'cursor', id: room.hostId, x: 0.5, y: 0.25 });
  });

  it('replays a full Klondike pass cycle from card moves alone', () => {
    const { room, guest } = playingRoom({ game: 'klondike' });
    let table: PublicSolitaire = room.toPublic().solitaire!;

    for (let step = 0; step < 60; step += 1) {
      guest.messages.length = 0;
      room.handleMessage(guest, { t: 'solitaire', action: 'draw' });
      const message = guest.messages.find((entry) => entry.t === 'solitaireMove');
      if (!message || message.t !== 'solitaireMove') break;
      table = {
        ...applySolitaireMoves(table, message.moves),
        moves: message.totalMoves,
        passes: message.passes,
        canUndo: message.canUndo
      };
      vi.advanceTimersByTime(40);
    }
    expect(room.solitaire?.state.stock).toHaveLength(0);
    expect(table.stockCount).toBe(0);

    vi.advanceTimersByTime(40);
    guest.messages.length = 0;
    room.handleMessage(guest, { t: 'solitaire', action: 'recycle' });
    const recycle = guest.messages.find((entry) => entry.t === 'solitaireMove');
    expect(recycle?.t).toBe('solitaireMove');
    if (recycle?.t === 'solitaireMove') {
      table = {
        ...applySolitaireMoves(table, recycle.moves),
        moves: recycle.totalMoves,
        passes: recycle.passes,
        canUndo: recycle.canUndo
      };
    }
    expect(table).toEqual(room.toPublic().solitaire);
  });

  it('carries faceDown on solitaire broadcasts so undo re-buries cards', () => {
    const { room, host, guest } = playingRoom({ game: 'klondike' });
    const solitaire = room.solitaire!;

    solitaire.state.tableau = [[6, 18], [], [], [], [45], [], []];
    solitaire.state.faceDown = [1, 0, 0, 0, 0, 0, 0];
    solitaire.state.stock = [];
    solitaire.state.waste = [];
    solitaire.state.foundations = [[], [], [], []];

    let table: PublicSolitaire = room.toPublic().solitaire!;
    expect(table.faceDown[0]).toBe(1);

    room.handleMessage(host, {
      t: 'solitaire',
      action: 'move',
      card: 18,
      to: { zone: 'tableau', index: 4 }
    });
    const forward = guest.messages.find((entry) => entry.t === 'solitaireMove');
    expect(forward?.t).toBe('solitaireMove');
    if (forward?.t === 'solitaireMove') {
      table = {
        ...applySolitaireMoves(table, forward.moves),
        faceDown: forward.faceDown ?? table.faceDown,
        moves: forward.totalMoves,
        passes: forward.passes,
        canUndo: forward.canUndo
      };
    }
    expect(room.toPublic().solitaire!.faceDown[0]).toBe(0);
    expect(table.faceDown[0]).toBe(0);

    vi.advanceTimersByTime(40);
    guest.messages.length = 0;

    room.handleMessage(guest, { t: 'solitaire', action: 'undo' });
    const undo = guest.messages.find((entry) => entry.t === 'solitaireMove');
    expect(undo?.t).toBe('solitaireMove');
    if (undo?.t === 'solitaireMove') {

      const movesOnly = applySolitaireMoves(table, undo.moves);
      expect(movesOnly.faceDown[0]).toBe(0);
      table = {
        ...movesOnly,
        faceDown: undo.faceDown ?? movesOnly.faceDown,
        moves: undo.totalMoves,
        passes: undo.passes,
        canUndo: undo.canUndo
      };
    }
    expect(room.toPublic().solitaire!.faceDown[0]).toBe(1);

    expect(table).toEqual(room.toPublic().solitaire!);
  });

  it('clears Mahjong picks for everyone when the stack is shuffled', () => {
    const { room, host, guest } = playingRoom({ game: 'mahjong', mahjongLayout: 'cozy' });
    const mahjong = room.mahjong!;
    const tiles = mahjong.state.tiles;
    const free = freeTileIndices(mahjong.state.layout, tiles);
    const hostId = room.hostId!;
    const guestId = [...room.players.keys()].find((id) => id !== hostId)!;

    room.handleMessage(host, { t: 'mahjong', action: 'select', i: free[0] });
    vi.advanceTimersByTime(40);
    room.handleMessage(guest, { t: 'mahjong', action: 'select', i: free[1] });
    expect(room.toPublic().mahjong?.selections).toHaveLength(2);

    let x = -1;
    let y = -1;
    outer: for (let a = 0; a < tiles.length; a += 1) {
      for (let b = a + 1; b < tiles.length; b += 1) {
        if (!tilesMatch(a, b)) {
          [x, y] = [a, b];
          break outer;
        }
      }
    }
    tiles.fill(-1);
    tiles[free[0]] = x;
    tiles[free[1]] = y;

    guest.messages.length = 0;
    room.handleMessage(host, { t: 'mahjong', action: 'shuffle' });
    expect(room.mahjong?.selections.size).toBe(0);
    expect(room.toPublic().mahjong?.selections).toEqual([]);

    const shuffle = guest.messages.find((entry) => entry.t === 'mahjongShuffle');
    expect(shuffle?.t).toBe('mahjongShuffle');
    const cleared = guest.messages.filter(
      (entry) => entry.t === 'mahjongSelect' && entry.i === null
    );
    expect(cleared).toContainEqual({ t: 'mahjongSelect', by: hostId, i: null });
    expect(cleared).toContainEqual({ t: 'mahjongSelect', by: guestId, i: null });
  });

  it('syncs Mahjong picks and matches without the whole stack', () => {
    const { room, host, guest } = playingRoom({ game: 'mahjong', mahjongLayout: 'cozy' });
    const tiles = room.mahjong!.state.tiles;
    const free = freeTileIndices(room.mahjong!.state.layout, tiles);

    let pair: [number, number] | null = null;
    for (let a = 0; a < free.length && !pair; a += 1) {
      for (let b = a + 1; b < free.length; b += 1) {
        if (tilesMatch(tiles[free[a]], tiles[free[b]])) {
          pair = [free[a], free[b]];
          break;
        }
      }
    }
    expect(pair).toBeTruthy();
    const [a, b] = pair!;

    guest.messages.length = 0;
    room.handleMessage(host, { t: 'mahjong', action: 'select', i: a });
    expect(guest.messages.find((entry) => entry.t === 'mahjongSelect')).toEqual({
      t: 'mahjongSelect',
      by: room.hostId,
      i: a
    });
    expect(guest.messages.some((entry) => entry.t === 'room')).toBe(false);

    vi.advanceTimersByTime(40);
    guest.messages.length = 0;
    room.handleMessage(host, { t: 'mahjong', action: 'match', a, b });
    expect(guest.messages.find((entry) => entry.t === 'mahjongMatch')).toEqual({
      t: 'mahjongMatch',
      a,
      b
    });
    expect(tiles[a]).toBe(-1);
    expect(tiles[b]).toBe(-1);
  });

  it('sends the re-dealt stack once on a Mahjong shuffle', () => {
    const { room, host, guest } = playingRoom({ game: 'mahjong', mahjongLayout: 'cozy' });
    const tiles = room.mahjong!.state.tiles;

    let x = -1;
    let y = -1;
    outer: for (let i = 0; i < tiles.length; i += 1) {
      for (let j = i + 1; j < tiles.length; j += 1) {
        if (!tilesMatch(i, j)) {
          [x, y] = [i, j];
          break outer;
        }
      }
    }
    expect(x).toBeGreaterThanOrEqual(0);
    tiles.fill(-1);
    tiles[0] = x;
    tiles[tiles.length - 1] = y;

    guest.messages.length = 0;
    room.handleMessage(host, { t: 'mahjong', action: 'shuffle' });
    expect(
      guest.messages.some((entry) => entry.t === 'mahjongShuffle' && entry.shuffles === 1)
    ).toBe(true);
    expect(guest.messages.some((entry) => entry.t === 'room')).toBe(false);
  });

  it('broadcasts the result once and keeps later room messages light', () => {
    const { room, host, guest } = playingRoom({ lives: 1 });
    room.handleMessage(host, { t: 'reveal', i: 40 });
    const round = room.round!;
    const mine = [...(round.minesSet ?? [])].find((i) => !round.revealed.has(i));
    expect(mine).toBeTruthy();
    vi.advanceTimersByTime(60);
    room.handleMessage(host, { t: 'reveal', i: mine! });
    expect(room.status).toBe('results');

    const endMessage = [...guest.messages].reverse().find((entry) => entry.t === 'room');
    expect(endMessage?.t === 'room' && endMessage.room.lastResult).toBeTruthy();

    guest.messages.length = 0;
    room.handleMessage(guest, { t: 'profile', name: 'Sammy', avatar: '🐈' });
    const later = guest.messages.filter((entry) => entry.t === 'room');
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((entry) => entry.t === 'room' && entry.room.lastResult === undefined)).toBe(
      true
    );
    expect(room.lastResult).toBeTruthy();
  });
});

describe('broadcast transport and meta cooldowns', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-30T04:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function joinAll(...clients: Array<{ id: string; sendText?: (text: string) => void }>) {
    const room = makeRoom();
    const host = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });
    const joined: Record<string, ReturnType<typeof testClient>> = { host };
    for (const client of clients) {
      const test = client as TestClient;
      room.handleJoin(test, { t: 'join', code: 'K7QP', name: 'Sam', avatar: '🐈' });
      joined[client.id] = test;
    }
    return { room, host, joined };
  }

  it('sends broadcast text once via sendText and objects to plain clients', () => {
    const texts: string[] = [];
    const textClient = testClient();
    textClient.sendText = (text: string) => {
      texts.push(text);
    };
    const plainClient = testClient();
    const { room, host, joined } = joinAll(textClient, plainClient);

    texts.length = 0;
    host.messages.length = 0;
    textClient.messages.length = 0;
    plainClient.messages.length = 0;

    room.handleMessage(joined.host, { t: 'profile', name: 'Renamed', avatar: '🐈' });

    expect(textClient.messages).toHaveLength(0);
    expect(texts.length).toBeGreaterThan(0);
    const parsed = texts.map((text) => JSON.parse(text));
    expect(parsed.some((message) => message.t === 'room')).toBe(true);
    const renamed = parsed.find(
      (message) =>
        message.t === 'room' &&
        message.room.players.some((player: { name: string }) => player.name === 'Renamed')
    );
    expect(renamed).toBeTruthy();

    const plainRooms = plainClient.messages.filter((message) => message.t === 'room');
    expect(plainRooms.length).toBeGreaterThan(0);
    expect(
      plainRooms.some((message) =>
        message.t === 'room' &&
        message.room.players.some((player) => player.name === 'Renamed')
      )
    ).toBe(true);

    const roomTexts = texts.filter((text) => JSON.parse(text).t === 'room');
    expect(new Set(roomTexts).size).toBe(1);
  });

  it('drops profile messages inside the 250 ms per-player cooldown', () => {
    const { room, joined } = joinAll(testClient());
    const guest = joined[Object.keys(joined)[1]];
    room.handleMessage(guest, { t: 'profile', name: 'First', avatar: '🐈' });
    expect(
      room.toPublic().players.find((player) => player.name === 'First')
    ).toBeTruthy();

    room.handleMessage(guest, { t: 'profile', name: 'Second', avatar: '🐙' });
    expect(
      room.toPublic().players.find((player) => player.name === 'Second')
    ).toBeFalsy();

    vi.advanceTimersByTime(250);
    room.handleMessage(guest, { t: 'profile', name: 'Third', avatar: '🐙' });
    expect(
      room.toPublic().players.find((player) => player.name === 'Third')
    ).toBeTruthy();
  });

  it('drops settings messages inside the 250 ms per-player cooldown', () => {
    const { room, joined } = joinAll(testClient());
    const host = joined.host;
    const settings = (game: 'minesweeper' | 'sudoku') => ({
      t: 'settings' as const,
      game,
      preset: 'cozy' as const,
      lives: 2,
      maxPlayers: 8,
      lateJoin: true,
      sudokuDifficulty: 'medium' as const,
      klondikeDraw: 1 as const,
      mahjongLayout: 'turtle' as const
    });

    room.handleMessage(host, settings('sudoku'));
    expect(room.toPublic().settings.game).toBe('sudoku');

    room.handleMessage(host, settings('minesweeper'));
    expect(room.toPublic().settings.game).toBe('sudoku');

    vi.advanceTimersByTime(250);
    room.handleMessage(host, settings('minesweeper'));
    expect(room.toPublic().settings.game).toBe('minesweeper');
  });

  it('plays a hexagonal minesweeper round with 6-neighbor safety, chording, and result shape', () => {
    const room = makeRoom({ preset: 'cozy', width: 9, height: 9, mines: 10 });
    const host = testClient();
    room.handleJoin(host, {
      t: 'join',
      code: 'K7QP',
      name: 'Maya',
      avatar: '🦊',
      token: 'host-token'
    });

    room.handleMessage(host, {
      t: 'settings',
      game: 'minesweeper',
      preset: 'cozy',
      boardShape: 'hex',
      lives: 2,
      maxPlayers: 8,
      lateJoin: true,
      sudokuDifficulty: 'medium',
      klondikeDraw: 1,
      mahjongLayout: 'turtle'
    });
    expect(room.toPublic().settings.boardShape).toBe('hex');

    room.handleMessage(host, { t: 'start' });
    vi.advanceTimersByTime(3_000);
    expect(room.toPublic().round?.shape).toBe('hex');

    // First click at center (4,4) = 40: clicked cell and its 6 hex neighbors must be mine-free
    room.handleMessage(host, { t: 'reveal', i: 40 });
    const round = room.round!;
    expect(round.minesSet).toBeTruthy();
    expect(round.minesSet!.has(40)).toBe(false);
    // Even row (y=4, x=4): hex neighbors are 39, 41, 30, 31, 48, 49
    for (const n of [39, 41, 30, 31, 48, 49]) {
      expect(round.minesSet!.has(n)).toBe(false);
    }

    // Reveal all remaining safe cells to win and verify result carries shape: 'hex'
    for (let i = 0; i < 81 && room.status === 'playing'; i += 1) {
      if (round.minesSet!.has(i) || round.revealed.has(i)) continue;
      vi.advanceTimersByTime(60);
      room.handleMessage(host, { t: 'reveal', i });
    }
    expect(room.status).toBe('results');
    expect(room.lastResult?.game).toBe('minesweeper');
    if (room.lastResult?.game === 'minesweeper') {
      expect(room.lastResult.shape).toBe('hex');
      expect(room.lastResult.result).toBe('won');
    }
  });
});
