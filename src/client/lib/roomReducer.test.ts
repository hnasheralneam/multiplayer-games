import { describe, expect, it } from 'vitest';
import { roomReducer, initialRoomState, type RoomState } from './roomReducer';
import type { PublicRoom, RoundResult, You } from '../../shared/types';

const result: RoundResult = {
  game: 'minesweeper',
  result: 'won',
  endedAt: 1_000,
  durationMs: 500,
  livesLeft: 2,
  startingLives: 2,
  mines: [7],
  revealed: [{ i: 0, n: 0 }],
  flags: [{ i: 7, by: 'p1' }],
  stats: []
};

function room(overrides: Partial<PublicRoom> = {}): PublicRoom {
  return {
    code: 'K7QP',
    status: 'playing',
    hostId: 'p1',
    settings: {
      game: 'minesweeper',
      preset: 'cozy',
      width: 9,
      height: 9,
      mines: 10,
      lives: 2,
      maxPlayers: 8,
      lateJoin: true,
      sudokuDifficulty: 'medium',
      klondikeDraw: 1,
      mahjongLayout: 'turtle'
    },
    players: [],
    spectatorCount: 0,
    createdAt: 0,
    ...overrides
  };
}

function welcome(state: RoomState, publicRoom: PublicRoom): RoomState {
  const you: You = { id: 'p1', name: 'Maya', avatar: '🦊', color: '#ff7a59', role: 'player' };
  return roomReducer(state, { type: 'welcome', room: publicRoom, you, offset: 0 });
}

describe('roomReducer result retention', () => {
  it('keeps the result through lighter room messages during results', () => {
    let state = welcome(initialRoomState, room({ status: 'results', lastResult: result }));
    expect(state.room?.lastResult).toBeTruthy();

    state = roomReducer(state, { type: 'room', room: room({ status: 'results' }), offset: 0 });
    expect(state.room?.lastResult).toBeTruthy();
    expect(state.room?.status).toBe('results');
  });

  it('drops the result once the room leaves the results screen', () => {
    let state = welcome(initialRoomState, room({ status: 'results', lastResult: result }));
    state = roomReducer(state, { type: 'room', room: room({ status: 'lobby' }), offset: 0 });
    expect(state.room?.lastResult).toBeUndefined();
  });
});

describe('roomReducer mahjong deltas', () => {
  function playingMahjong() {
    return welcome(
      initialRoomState,
      room({
        mahjong: {
          id: 'm1',
          startedAt: 0,
          layout: 'cozy',
          tiles: [1, 2, 2, 1],
          moves: 0,
          shuffles: 0,
          selections: []
        }
      })
    );
  }

  it('applies a match and drops picks on the cleared tiles', () => {
    let state = playingMahjong();
    state = roomReducer(state, { type: 'mahjongSelect', by: 'p1', i: 2 });
    expect(state.room?.mahjong?.selections).toEqual([{ by: 'p1', i: 2 }]);

    state = roomReducer(state, { type: 'mahjongMatch', a: 0, b: 3 });
    expect(state.room?.mahjong?.tiles).toEqual([-1, 2, 2, -1]);
    expect(state.room?.mahjong?.moves).toBe(1);

    state = roomReducer(state, { type: 'mahjongMatch', a: 1, b: 2 });
    expect(state.room?.mahjong?.tiles).toEqual([-1, -1, -1, -1]);
    expect(state.room?.mahjong?.selections).toEqual([]);
  });

  it('replaces the stack on a shuffle and drops every pick', () => {
    let state = playingMahjong();
    state = roomReducer(state, { type: 'mahjongSelect', by: 'p1', i: 0 });
    state = roomReducer(state, { type: 'mahjongSelect', by: 'p2', i: 3 });
    expect(state.room?.mahjong?.selections).toHaveLength(2);

    state = roomReducer(state, { type: 'mahjongShuffle', tiles: [2, 1, 1, 2], shuffles: 1 });
    expect(state.room?.mahjong?.tiles).toEqual([2, 1, 1, 2]);
    expect(state.room?.mahjong?.shuffles).toBe(1);
    expect(state.room?.mahjong?.selections).toEqual([]);
  });
});

describe('roomReducer solitaire faceDown', () => {
  function stateWithSolitaire(
    tableau: number[][],
    faceDown: number[]
  ): RoomState {
    return welcome(
      initialRoomState,
      room({
        solitaire: {
          id: 's1',
          startedAt: 0,
          variant: 'klondike',
          draw: 1,
          stock: [],
          stockCount: 0,
          waste: [],
          foundations: [[], [], [], []],
          tableau,
          faceDown,
          freeCells: [null, null, null, null],
          passes: 0,
          moves: 1,
          canUndo: true
        }
      })
    );
  }

  it('applies the faceDown array carried on the wire', () => {
    // Post-move state: the 6♥ sits on the 7♣, the 7♠ is flipped up. Undo
    // re-buries it — card moves alone cannot express that.
    let state = roomReducer(stateWithSolitaire([[6], [], [], [], [45, 18], [], []], [0, 0, 0, 0, 0, 0, 0]), {
      type: 'solitaireMove',
      moves: [
        {
          card: 18,
          from: { zone: 'tableau', index: 4, position: 1 },
          to: { zone: 'tableau', index: 0, position: 1 }
        }
      ],
      totalMoves: 0,
      passes: 0,
      canUndo: false,
      faceDown: [1, 0, 0, 0, 0, 0, 0]
    });
    expect(state.room?.solitaire?.faceDown).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(state.room?.solitaire?.tableau[0]).toEqual([6, 18]);
    expect(state.room?.solitaire?.tableau[4]).toEqual([45]);
  });

  it('keeps the clamped faceDown when the wire omits it', () => {
    // Forward direction: removing the 6♥ from under itself clamps fd down,
    // and an old-style message without faceDown keeps that clamped value.
    const state = roomReducer(stateWithSolitaire([[6, 18], [], [], [], [45], [], []], [1, 0, 0, 0, 0, 0, 0]), {
      type: 'solitaireMove',
      moves: [
        {
          card: 18,
          from: { zone: 'tableau', index: 0, position: 1 },
          to: { zone: 'tableau', index: 4, position: 1 }
        }
      ],
      totalMoves: 1,
      passes: 0,
      canUndo: true
    });
    expect(state.room?.solitaire?.faceDown).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(state.room?.solitaire?.tableau[0]).toEqual([6]);
  });
});
