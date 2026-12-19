import { describe, expect, it } from 'vitest';
import {
  MEMORY_DECK,
  MEMORY_PRESETS,
  MEMORY_PRESET_IDS,
  MEMORY_REVEAL_MS,
  isMemoryPresetId,
  type MemoryState
} from '../memory';
import {
  createMemory,
  flipMemoryCard,
  getMemoryLeaderboard,
  getNextMemoryExpiry,
  settleExpiredMemoryFlips,
  toPublicMemory
} from './memory';

function findPair(state: MemoryState, startPairIndex = 0): [number, number] {
  const byPair = new Map<number, number[]>();
  for (const card of state.cards) {
    if (card.matchedBy !== null) continue;
    const list = byPair.get(card.pairId) ?? [];
    list.push(card.index);
    byPair.set(card.pairId, list);
  }
  const pairs = [...byPair.values()].filter((list) => list.length === 2);
  const chosen = pairs[startPairIndex];
  return [chosen[0], chosen[1]];
}

function findMismatch(state: MemoryState): [number, number] {
  const first = state.cards.find((c) => c.matchedBy === null)!;
  const second = state.cards.find((c) => c.matchedBy === null && c.pairId !== first.pairId)!;
  return [first.index, second.index];
}

describe('memory presets and deck', () => {
  it('defines all 5 presets including 32 and 40 pairs', () => {
    expect(MEMORY_PRESET_IDS).toEqual(['cozy', 'classic', 'large', 'huge', 'massive']);
    expect(MEMORY_PRESETS.cozy.pairs).toBe(8);
    expect(MEMORY_PRESETS.classic.pairs).toBe(18);
    expect(MEMORY_PRESETS.large.pairs).toBe(24);
    expect(MEMORY_PRESETS.huge.pairs).toBe(32);
    expect(MEMORY_PRESETS.massive.pairs).toBe(40);
    expect(isMemoryPresetId('massive')).toBe(true);
    expect(isMemoryPresetId('unknown')).toBe(false);
  });

  it('has at least 48 unique emoji entries in MEMORY_DECK', () => {
    expect(MEMORY_DECK.length).toBeGreaterThanOrEqual(48);
    const glyphs = new Set(MEMORY_DECK.map((d) => d.glyph));
    const labels = new Set(MEMORY_DECK.map((d) => d.label));
    const ids = new Set(MEMORY_DECK.map((d) => d.id));
    expect(glyphs.size).toBe(MEMORY_DECK.length);
    expect(labels.size).toBe(MEMORY_DECK.length);
    expect(ids.size).toBe(MEMORY_DECK.length);
  });

  it('creates exact pair counts for every preset', () => {
    for (const preset of MEMORY_PRESET_IDS) {
      const def = MEMORY_PRESETS[preset];
      const state = createMemory({ preset, seed: 42, now: 1000 });
      expect(state.cols * state.rows).toBe(def.pairs * 2);
      expect(state.cards).toHaveLength(def.pairs * 2);
      expect(state.revealMs).toBe(MEMORY_REVEAL_MS);

      const counts = new Map<number, number>();
      for (const card of state.cards) {
        counts.set(card.pairId, (counts.get(card.pairId) ?? 0) + 1);
      }
      expect(counts.size).toBe(def.pairs);
      for (const count of counts.values()) {
        expect(count).toBe(2);
      }
    }
  });
});

describe('memory gameplay engine', () => {
  it('hides pairId for face-down cards in toPublicMemory', () => {
    const state = createMemory({ preset: 'cozy', seed: 10, now: 1000 });
    const pubBefore = toPublicMemory(state, 1000);
    expect(pubBefore.cards.every((c) => c.pairId === null)).toBe(true);

    const [a, b] = findPair(state);
    const first = flipMemoryCard(state, 'p1', a, 1050);
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.outcome).toBe('first');

    const pubMid = toPublicMemory(state, 1050);
    expect(pubMid.cards[a].pairId).toBe(state.cards[a].pairId);
    expect(pubMid.cards[a].flippedBy).toBe('p1');
    expect(pubMid.cards.filter((c) => c.pairId !== null)).toHaveLength(1);

    const second = flipMemoryCard(state, 'p1', b, 1100);
    expect(second.ok).toBe(true);
    if (second.ok && second.outcome === 'match') {
      expect(second.points).toBe(10);
      expect(second.streak).toBe(1);
    }

    const pubAfter = toPublicMemory(state, 1100);
    expect(pubAfter.cards[a].pairId).toBe(state.cards[a].pairId);
    expect(pubAfter.cards[b].pairId).toBe(state.cards[b].pairId);
    expect(pubAfter.cards[a].matchedBy).toBe('p1');
    expect(pubAfter.cards[a].flippedBy).toBeNull();
    expect(pubAfter.cards.filter((c) => c.pairId === null)).toHaveLength(state.cards.length - 2);
  });

  it('awards streak bonuses capped at +15 (3 steps)', () => {
    const state = createMemory({ preset: 'cozy', seed: 7, now: 0 });
    const expected = [10, 15, 20, 25, 25];
    for (let i = 0; i < expected.length; i += 1) {
      const [a, b] = findPair(state);
      flipMemoryCard(state, 'p1', a, i * 100);
      const res = flipMemoryCard(state, 'p1', b, i * 100 + 50);
      expect(res.ok && res.outcome === 'match').toBe(true);
      if (res.ok && res.outcome === 'match') {
        expect(res.points).toBe(expected[i]);
        expect(res.streak).toBe(i + 1);
      }
    }
    expect(state.players.p1.score).toBe(95);
    expect(state.players.p1.bestStreak).toBe(5);
  });

  it('keeps mismatched cards visible and blocks the player until cooldown expires', () => {
    const state = createMemory({ preset: 'cozy', seed: 99, revealMs: 2500, now: 1000 });
    const [a, b] = findMismatch(state);
    const other = state.cards.find((c) => c.index !== a && c.index !== b)!.index;

    flipMemoryCard(state, 'p1', a, 1000);
    const res = flipMemoryCard(state, 'p1', b, 1200);
    expect(res).toEqual({
      ok: true,
      outcome: 'mismatch',
      indices: [a, b],
      pairIds: [state.cards[a].pairId, state.cards[b].pairId],
      cooldownUntil: 3700
    });
    expect(getNextMemoryExpiry(state)).toBe(3700);

    // Still visible before expiry.
    const pubDuring = toPublicMemory(state, 3699);
    expect(pubDuring.cards[a].pairId).toBe(state.cards[a].pairId);
    expect(pubDuring.cards[b].pairId).toBe(state.cards[b].pairId);
    expect(pubDuring.players.p1.cooldownUntil).toBe(3700);

    // Blocked during cooldown.
    const blocked = flipMemoryCard(state, 'p1', other, 2000);
    expect(blocked).toEqual({ ok: false, reason: 'cooldown', cooldownUntil: 3700 });

    // Non-mutating public snapshot hides cards once cooldown has elapsed.
    const pubExpired = toPublicMemory(state, 3700);
    expect(pubExpired.cards[a].pairId).toBeNull();
    expect(pubExpired.cards[b].pairId).toBeNull();
    expect(pubExpired.players.p1.cooldownUntil).toBeNull();

    // Another player can act while p1 is cooling down, but cannot grab p1's open cards before expiry.
    const busy = flipMemoryCard(state, 'p2', a, 2500);
    expect(busy).toEqual({ ok: false, reason: 'busy' });

    const p2Flip = flipMemoryCard(state, 'p2', other, 2500);
    expect(p2Flip.ok).toBe(true);

    // Once cooldown reaches expiry, p1 can flip immediately again.
    const after = flipMemoryCard(state, 'p1', a, 3700);
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.outcome).toBe('first');
  });

  it('returns settled mismatch pairs from settleExpiredMemoryFlips', () => {
    const state = createMemory({ preset: 'cozy', seed: 12, revealMs: 1500, now: 0 });
    const [a, b] = findMismatch(state);
    flipMemoryCard(state, 'p1', a, 100);
    flipMemoryCard(state, 'p1', b, 200);

    expect(settleExpiredMemoryFlips(state, 1699)).toEqual([]);
    expect(settleExpiredMemoryFlips(state, 1700)).toEqual([
      { playerId: 'p1', indices: [a, b] }
    ]);
    expect(getNextMemoryExpiry(state)).toBeNull();
    expect(state.players.p1.openIndices).toEqual([]);
    expect(state.players.p1.mismatchPair).toBeNull();
    expect(state.players.p1.cooldownUntil).toBeNull();
  });

  it('prevents two players from claiming the same currently-flipped card', () => {
    const state = createMemory({ preset: 'cozy', seed: 5, now: 0 });
    flipMemoryCard(state, 'p1', 0, 10);
    expect(flipMemoryCard(state, 'p1', 0, 20)).toEqual({ ok: false, reason: 'already_open' });
    expect(flipMemoryCard(state, 'p2', 0, 20)).toEqual({ ok: false, reason: 'busy' });
  });

  it('finishes the round when the last pair is matched and rejects further flips', () => {
    const state = createMemory({ preset: 'cozy', seed: 3, now: 0 });
    for (let i = 0; i < state.pairs; i += 1) {
      const [a, b] = findPair(state);
      flipMemoryCard(state, 'p1', a, i * 10);
      const res = flipMemoryCard(state, 'p1', b, i * 10 + 5);
      expect(res.ok && res.outcome === 'match').toBe(true);
      if (i === state.pairs - 1 && res.ok && res.outcome === 'match') {
        expect(res.finished).toBe(true);
      }
    }
    expect(state.finished).toBe(true);
    expect(state.endedAt).not.toBeNull();
    expect(flipMemoryCard(state, 'p1', 0, 999)).toEqual({ ok: false, reason: 'finished' });
  });

  it('computes a sorted leaderboard with accuracy', () => {
    const state = createMemory({ preset: 'cozy', seed: 21, revealMs: 1000, now: 0 });
    const [p1a, p1b] = findPair(state, 0);
    const [p2a, p2b] = findPair(state, 1);
    const [p3a, p3b] = findPair(state, 2);

    // p1: 1 mismatch + 1 match = 10 pts, 50% accuracy
    flipMemoryCard(state, 'p1', p1a, 0);
    flipMemoryCard(state, 'p1', p2a, 10);
    flipMemoryCard(state, 'p1', p1a, 1020);
    flipMemoryCard(state, 'p1', p1b, 1030);

    // p2: 2 clean matches = 10 + 15 = 25 pts, 100% accuracy
    flipMemoryCard(state, 'p2', p2a, 1040);
    flipMemoryCard(state, 'p2', p2b, 1050);
    flipMemoryCard(state, 'p2', p3a, 1060);
    flipMemoryCard(state, 'p2', p3b, 1070);

    expect(getMemoryLeaderboard(state)).toEqual([
      {
        playerId: 'p2',
        score: 25,
        matches: 2,
        attempts: 2,
        accuracy: 100,
        bestStreak: 2
      },
      {
        playerId: 'p1',
        score: 10,
        matches: 1,
        attempts: 2,
        accuracy: 50,
        bestStreak: 1
      }
    ]);
  });
});
