import { describe, expect, it } from 'vitest';
import { dealSolitaire, type SolitaireState } from '../../shared/engine/solitaire';
import { makeContext, searchDfs, solveSolitaire } from './solitaireSolver';
import { autoPlaySafe, playMove } from '../../shared/solitaire';
import type { SolitaireSlot } from '../../shared/types';

// Dealt games are limited by nodes, not time, so a slow or busy machine gets the same verdict.
const DEALT_GAME_LIMITS = { budgetMs: Infinity, maxNodes: 20_000 };
const DEALT_GAME_TIMEOUT_MS = 60_000;

function bareState(overrides: Partial<SolitaireState> = {}): SolitaireState {
  return {
    variant: 'freecell',
    draw: 1,
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], [], []],
    faceDown: [0, 0, 0, 0, 0, 0, 0, 0],
    freeCells: [null, null, null, null],
    passes: 0,
    ...overrides
  };
}

function cloneState(state: SolitaireState): SolitaireState {
  return {
    ...state,
    stock: state.stock.slice(),
    waste: state.waste.slice(),
    foundations: state.foundations.map((pile) => pile.slice()),
    tableau: state.tableau.map((column) => column.slice()),
    faceDown: state.faceDown.slice(),
    freeCells: state.freeCells.slice()
  };
}

function foundationRun(suitIndex: number, throughRank: number): number[] {
  return Array.from({ length: throughRank }, (_, index) => suitIndex * 13 + index);
}

function legalSingleMoves(state: SolitaireState): number {
  const cards = new Set<number>();
  for (const column of state.tableau) {
    const top = column[column.length - 1];
    if (top !== undefined) cards.add(top);
  }
  for (const cell of state.freeCells) {
    if (cell !== null) cards.add(cell);
  }
  const slots: SolitaireSlot[] = [];
  for (let index = 0; index < state.tableau.length; index += 1) {
    slots.push({ zone: 'tableau', index });
  }
  for (let index = 0; index < 4; index += 1) {
    slots.push({ zone: 'foundation', index });
    slots.push({ zone: 'freecell', index });
  }
  let count = 0;
  for (const card of cards) {
    for (const slot of slots) {
      if (playMove(cloneState(state), card, slot)) count += 1;
    }
  }
  return count;
}

function kingsOverQueens(): SolitaireState {
  return {
    variant: 'klondike',
    draw: 1,
    stock: [],
    waste: [],
    foundations: [
      foundationRun(0, 12),
      foundationRun(1, 12),
      foundationRun(2, 12),
      foundationRun(3, 12)
    ],
    tableau: [[12], [25], [38], [51], [], [], []],
    faceDown: [0, 0, 0, 0, 0, 0, 0],
    freeCells: [null, null, null, null],
    passes: 0
  };
}

describe('searchDfs depth limit', () => {
  it('reports unknown when the depth limit prunes the only win', () => {

    const verdict = searchDfs(kingsOverQueens(), makeContext(5000, 400_000), 0);
    expect(verdict).toBe('unknown');
  });

  it('still proves solvable positions and exhausts stuck ones', () => {

    expect(searchDfs(kingsOverQueens(), makeContext(5000, 400_000), 4)).toBe('solvable');

    const stuck: SolitaireState = {
      ...kingsOverQueens(),
      foundations: [
        foundationRun(0, 10),
        foundationRun(1, 10),
        foundationRun(2, 10),
        foundationRun(3, 10)
      ],
      tableau: [[12], [25], [38], [51], [3], [42], [4], [43]].slice(0, 7),
      faceDown: [0, 0, 0, 0, 0, 0, 0]
    };

    expect(searchDfs(stuck, makeContext(5000, 400_000), 60)).toBe('unsolvable');
  });
});

describe('solveSolitaire', () => {
  it('solves a one-move-away FreeCell position', () => {
    const state = bareState({
      foundations: [
        foundationRun(0, 12),
        foundationRun(1, 12),
        foundationRun(2, 12),
        foundationRun(3, 12)
      ],
      tableau: [[12], [25], [38], [51]]
    });
    expect(solveSolitaire(state, { budgetMs: 4000 })).toBe('solvable');
  });

  it('solves a one-move-away Klondike position', () => {
    const state: SolitaireState = {
      ...bareState(),
      variant: 'klondike',
      foundations: [
        foundationRun(0, 12),
        foundationRun(1, 12),
        foundationRun(2, 12),
        foundationRun(3, 12)
      ],
      tableau: [[12], [25], [38], [51], [], [], []],
      faceDown: [0, 0, 0, 0, 0, 0, 0]
    };
    expect(solveSolitaire(state, { budgetMs: 4000 })).toBe('solvable');
  });

  it('proves a fully stuck FreeCell position unsolvable', () => {

    const state = bareState({
      foundations: [
        foundationRun(0, 10),
        foundationRun(1, 10),
        foundationRun(2, 10),
        foundationRun(3, 10)
      ],
      tableau: [[12], [25], [38], [51], [3], [42], [4], [43]],
      freeCells: [14, 27, 1, 40]
    });
    expect(legalSingleMoves(state)).toBe(0);
    expect(autoPlaySafe(state)).toBe(false);
    expect(solveSolitaire(state, { budgetMs: 4000 })).toBe('unsolvable');
  });

  it('solves a freshly dealt FreeCell game', () => {
    const state = dealSolitaire('freecell', 12345);
    expect(solveSolitaire(state, DEALT_GAME_LIMITS)).toBe('solvable');
  }, DEALT_GAME_TIMEOUT_MS);

  it('solves an early Klondike draw-1 position', () => {
    const state = dealSolitaire('klondike', 2, 1);
    expect(solveSolitaire(state, DEALT_GAME_LIMITS)).toBe('solvable');
  }, DEALT_GAME_TIMEOUT_MS);
});

describe('searchBestFirst encoded-heap rework (B7)', () => {

  it('verdicts dealt FreeCell games identically to the reference', () => {
    expect(solveSolitaire(dealSolitaire('freecell', 55), DEALT_GAME_LIMITS)).toBe('solvable');
    expect(solveSolitaire(dealSolitaire('freecell', 12), DEALT_GAME_LIMITS)).toBe('solvable');

    expect(solveSolitaire(dealSolitaire('freecell', 2024), DEALT_GAME_LIMITS)).toBe('solvable');
  }, DEALT_GAME_TIMEOUT_MS);

  it('verdicts dealt Klondike games identically to the reference', () => {
    expect(solveSolitaire(dealSolitaire('klondike', 12, 1), DEALT_GAME_LIMITS)).toBe('solvable');
    expect(solveSolitaire(dealSolitaire('klondike', 777, 3), DEALT_GAME_LIMITS)).toBe('solvable');
    expect(solveSolitaire(dealSolitaire('klondike', 31337, 1), DEALT_GAME_LIMITS)).toBe('solvable');
  }, DEALT_GAME_TIMEOUT_MS);

  it('round-trips occupied free cells through the encoded heap payload', () => {

    const state = bareState({
      foundations: [
        foundationRun(0, 12),
        foundationRun(1, 12),
        foundationRun(2, 12),
        foundationRun(3, 12)
      ],
      tableau: [[12], [25], [38], [], [], [], [], []],
      freeCells: [null, 51, null, null]
    });
    expect(solveSolitaire(state, { budgetMs: 4000 })).toBe('solvable');
  });
});
