import { describe, expect, it } from 'vitest';
import {
  WORDSEARCH_LOCKOUT_MS,
  WORDSEARCH_PRESET_IDS,
  WORDSEARCH_PRESETS,
  WORDSEARCH_STREAK_WINDOW_MS,
  cellsAlongLine,
  scoreForWord,
  streakMultiplier,
  wordEndCell
} from '../wordsearch';
import {
  claimWord,
  createWordSearch,
  getWordSearchLeaderboard,
  toPublicWordSearch
} from './wordsearch';

describe('cellsAlongLine', () => {
  it('returns horizontal, vertical, and diagonal lines', () => {
    expect(cellsAlongLine(0, 0, 0, 3)).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 0, col: 3 }
    ]);
    expect(cellsAlongLine(3, 2, 0, 2)).toEqual([
      { row: 3, col: 2 },
      { row: 2, col: 2 },
      { row: 1, col: 2 },
      { row: 0, col: 2 }
    ]);
    expect(cellsAlongLine(1, 1, 3, 3)).toEqual([
      { row: 1, col: 1 },
      { row: 2, col: 2 },
      { row: 3, col: 3 }
    ]);
    expect(cellsAlongLine(3, 0, 1, 2)).toEqual([
      { row: 3, col: 0 },
      { row: 2, col: 1 },
      { row: 1, col: 2 }
    ]);
  });

  it('returns null for non-straight lines', () => {
    expect(cellsAlongLine(0, 0, 2, 1)).toBeNull();
    expect(cellsAlongLine(1, 2, 3, 5)).toBeNull();
    expect(cellsAlongLine(0.5, 0, 1.5, 0)).toBeNull();
  });
});

describe('scoreForWord / streakMultiplier', () => {
  it('applies length scaling and streak multipliers', () => {
    expect(streakMultiplier(1)).toBe(1);
    expect(streakMultiplier(2)).toBe(1.5);
    expect(streakMultiplier(3)).toBe(2);
    expect(streakMultiplier(5)).toBe(2);

    expect(scoreForWord(5, 1)).toBe(50);
    expect(scoreForWord(5, 2)).toBe(75);
    expect(scoreForWord(5, 3)).toBe(100);
    expect(scoreForWord(7, 2)).toBe(105);
  });
});

describe('createWordSearch', () => {
  for (const preset of WORDSEARCH_PRESET_IDS) {
    it(`generates a valid solvable grid for preset "${preset}"`, () => {
      const def = WORDSEARCH_PRESETS[preset];
      const state = createWordSearch({ preset, seed: 424242, now: 1000 });

      expect(state.rows).toBe(def.rows);
      expect(state.cols).toBe(def.cols);
      expect(state.grid).toHaveLength(def.rows);
      expect(state.grid.every((row) => row.length === def.cols)).toBe(true);
      expect(state.words).toHaveLength(def.wordCount);
      expect(state.finished).toBe(false);

      // Every cell is filled with a single uppercase A-Z letter.
      for (const row of state.grid) {
        for (const ch of row) {
          expect(ch).toMatch(/^[A-Z]$/);
        }
      }

      // Every placed word matches the grid letters along its stored direction.
      const cellOwners = new Map<string, string>();
      for (const placed of state.words) {
        for (let i = 0; i < placed.word.length; i += 1) {
          const r = placed.row + placed.dRow * i;
          const c = placed.col + placed.dCol * i;
          expect(state.grid[r][c]).toBe(placed.word[i]);
          const key = `${r},${c}`;
          const prev = cellOwners.get(key);
          if (prev !== undefined) {
            expect(prev).toBe(placed.word[i]);
          }
          cellOwners.set(key, placed.word[i]);
        }
        if (!def.allowBackwards) {
          expect(placed.dCol).toBeGreaterThanOrEqual(0);
          expect(placed.dRow === -1 ? placed.dCol === 1 : true).toBe(true);
        }
      }
    });
  }

  it('produces identical boards for the same seed', () => {
    const a = createWordSearch({ preset: 'classic', seed: 99, themeId: 'space', now: 1000 });
    const b = createWordSearch({ preset: 'classic', seed: 99, themeId: 'space', now: 1000 });
    expect(a.grid).toEqual(b.grid);
    expect(a.words).toEqual(b.words);
  });
});

describe('claimWord', () => {
  it('accepts forward and reverse claims and enforces first-claim-wins', () => {
    const state = createWordSearch({ preset: 'cozy', seed: 123, themeId: 'animals', now: 1000 });
    const first = state.words[0];
    const second = state.words[1];
    const firstEnd = wordEndCell(first);
    const secondEnd = wordEndCell(second);

    // Forward claim by Alice
    const res1 = claimWord(state, 'alice', first.row, first.col, firstEnd.row, firstEnd.col, 2000);
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.word).toBe(first.word);
      expect(res1.streak).toBe(1);
      expect(res1.multiplier).toBe(1);
      expect(res1.points).toBe(first.word.length * 10);
    }

    // Second player trying the same word gets already_claimed with no lockout
    const resDup = claimWord(state, 'bob', first.row, first.col, firstEnd.row, firstEnd.col, 2100);
    expect(resDup).toEqual({ ok: false, reason: 'already_claimed' });
    expect(state.scores.bob.lockoutUntil).toBeNull();

    // Reverse claim by Bob succeeds
    const res2 = claimWord(state, 'bob', secondEnd.row, secondEnd.col, second.row, second.col, 2200);
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.word).toBe(second.word);
      expect(res2.start).toEqual({ row: second.row, col: second.col });
      expect(res2.end).toEqual(secondEnd);
    }
  });

  it('applies lockout on invalid drags and clears it after expiry', () => {
    const state = createWordSearch({ preset: 'cozy', seed: 123, now: 1000 });
    const target = state.words[0];
    const end = wordEndCell(target);

    const invalid = claimWord(state, 'alice', 0, 0, 1, 2, 2000);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok && invalid.reason === 'invalid') {
      expect(invalid.lockoutUntil).toBe(2000 + WORDSEARCH_LOCKOUT_MS);
    } else {
      throw new Error('Expected invalid result');
    }

    // Even a valid word is rejected during lockout
    const locked = claimWord(
      state,
      'alice',
      target.row,
      target.col,
      end.row,
      end.col,
      2000 + WORDSEARCH_LOCKOUT_MS - 1
    );
    expect(locked).toEqual({
      ok: false,
      reason: 'locked_out',
      lockoutUntil: 2000 + WORDSEARCH_LOCKOUT_MS
    });

    // At exact expiry timestamp, claim is allowed again
    const after = claimWord(
      state,
      'alice',
      target.row,
      target.col,
      end.row,
      end.col,
      2000 + WORDSEARCH_LOCKOUT_MS
    );
    expect(after.ok).toBe(true);
  });

  it('tracks streak multipliers within the window and resets after expiry', () => {
    const state = createWordSearch({ preset: 'cozy', seed: 777, now: 0 });
    const [w1, w2, w3, w4] = state.words;

    const r1 = claimWord(state, 'p1', w1.row, w1.col, wordEndCell(w1).row, wordEndCell(w1).col, 1000);
    expect(r1.ok && r1.streak === 1 && r1.multiplier === 1).toBe(true);

    const r2 = claimWord(state, 'p1', w2.row, w2.col, wordEndCell(w2).row, wordEndCell(w2).col, 5000);
    expect(r2.ok && r2.streak === 2 && r2.multiplier === 1.5).toBe(true);

    const r3 = claimWord(state, 'p1', w3.row, w3.col, wordEndCell(w3).row, wordEndCell(w3).col, 14000);
    expect(r3.ok && r3.streak === 3 && r3.multiplier === 2).toBe(true);

    // Wait past the streak window
    const r4 = claimWord(
      state,
      'p1',
      w4.row,
      w4.col,
      wordEndCell(w4).row,
      wordEndCell(w4).col,
      14000 + WORDSEARCH_STREAK_WINDOW_MS + 1
    );
    expect(r4.ok && r4.streak === 1 && r4.multiplier === 1).toBe(true);
    expect(state.scores.p1.bestStreak).toBe(3);
  });

  it('marks round finished when the last word is claimed', () => {
    const state = createWordSearch({ preset: 'cozy', seed: 55, now: 1000 });
    state.words.forEach((w, idx) => {
      const end = wordEndCell(w);
      const res = claimWord(state, 'solo', w.row, w.col, end.row, end.col, 2000 + idx * 500);
      expect(res.ok).toBe(true);
      if (idx < state.words.length - 1) {
        expect(res.ok && res.finished).toBe(false);
        expect(state.finished).toBe(false);
      } else {
        expect(res.ok && res.finished).toBe(true);
        expect(state.finished).toBe(true);
        expect(state.endedAt).toBe(2000 + idx * 500);
      }
    });

    const extra = claimWord(state, 'solo', 0, 0, 0, 1, 99999);
    expect(extra).toEqual({ ok: false, reason: 'finished' });
  });
});

describe('toPublicWordSearch', () => {
  it('strips unclaimed coordinates and hides words in hint mode', () => {
    const listState = createWordSearch({ preset: 'cozy', seed: 10, mode: 'list', now: 1000 });
    const w0 = listState.words[0];
    const pubBefore = toPublicWordSearch(listState);
    expect(pubBefore.words[0].word).toBe(w0.word);
    expect(pubBefore.words[0].start).toBeUndefined();
    expect(pubBefore.words[0].end).toBeUndefined();

    const end = wordEndCell(w0);
    claimWord(listState, 'alice', w0.row, w0.col, end.row, end.col, 2000);
    const pubAfter = toPublicWordSearch(listState);
    expect(pubAfter.words[0].claimedBy).toBe('alice');
    expect(pubAfter.words[0].start).toEqual({ row: w0.row, col: w0.col });
    expect(pubAfter.words[0].end).toEqual(end);
    // Still-unclaimed words remain hidden
    expect(pubAfter.words[1].start).toBeUndefined();
    expect(pubAfter.words[1].end).toBeUndefined();

    const hintState = createWordSearch({ preset: 'cozy', seed: 10, mode: 'hint', now: 1000 });
    const hw0 = hintState.words[0];
    const hintBefore = toPublicWordSearch(hintState);
    expect(hintBefore.words[0].word).toBeNull();
    expect(hintBefore.words[0].length).toBe(hw0.word.length);

    claimWord(hintState, 'bob', hw0.row, hw0.col, wordEndCell(hw0).row, wordEndCell(hw0).col, 2000);
    const hintAfter = toPublicWordSearch(hintState);
    expect(hintAfter.words[0].word).toBe(hw0.word);
    expect(hintAfter.words[1].word).toBeNull();
  });
});

describe('getWordSearchLeaderboard', () => {
  it('sorts players by score, wordsFound, bestStreak, then longestWord', () => {
    const state = createWordSearch({ preset: 'cozy', seed: 88, now: 0 });
    const [w1, w2, w3] = state.words;

    claimWord(state, 'bob', w1.row, w1.col, wordEndCell(w1).row, wordEndCell(w1).col, 1000);
    claimWord(state, 'alice', w2.row, w2.col, wordEndCell(w2).row, wordEndCell(w2).col, 2000);
    claimWord(state, 'alice', w3.row, w3.col, wordEndCell(w3).row, wordEndCell(w3).col, 3000);

    const board = getWordSearchLeaderboard(state);
    expect(board.map((e) => e.playerId)).toEqual(['alice', 'bob']);
    expect(board[0].wordsFound).toBe(2);
    expect(board[0].bestStreak).toBe(2);
    expect(board[1].wordsFound).toBe(1);
    expect(board[0].score).toBeGreaterThan(board[1].score);
  });
});
