import {
  MEMORY_BASE_MATCH_POINTS,
  MEMORY_DECK,
  MEMORY_MAX_STREAK_BONUS_STEPS,
  MEMORY_PRESETS,
  MEMORY_REVEAL_MS,
  MEMORY_STREAK_STEP_POINTS,
  type MemoryCard,
  type MemoryFlipResult,
  type MemoryLeaderboardEntry,
  type MemoryPlayerState,
  type MemoryPresetId,
  type MemoryPublicCard,
  type MemoryPublicState,
  type MemorySettledFlip,
  type MemoryState
} from '../memory';
import { mulberry32 } from './board';

export interface CreateMemoryOptions {
  preset: MemoryPresetId;
  revealMs?: number;
  seed?: number;
  now?: number;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function emptyPlayerState(): MemoryPlayerState {
  return {
    score: 0,
    matches: 0,
    attempts: 0,
    streak: 0,
    bestStreak: 0,
    openIndices: [],
    cooldownUntil: null,
    mismatchPair: null
  };
}

function clonePlayerState(player: MemoryPlayerState): MemoryPlayerState {
  return {
    score: player.score,
    matches: player.matches,
    attempts: player.attempts,
    streak: player.streak,
    bestStreak: player.bestStreak,
    openIndices: [...player.openIndices],
    cooldownUntil: player.cooldownUntil,
    mismatchPair: player.mismatchPair ? [player.mismatchPair[0], player.mismatchPair[1]] : null
  };
}

/**
 * Pure, transport-agnostic competitive Memory (Concentration) game creator.
 * No turns: everyone plays simultaneously on the shared board, gated only by
 * each player's own mismatch reveal cooldown.
 */
export function createMemory(options: CreateMemoryOptions): MemoryState {
  const def = MEMORY_PRESETS[options.preset];
  const revealMs =
    typeof options.revealMs === 'number' && Number.isFinite(options.revealMs) && options.revealMs > 0
      ? Math.round(options.revealMs)
      : MEMORY_REVEAL_MS;
  const seed =
    typeof options.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : Math.floor(Math.random() * 0xffffffff) >>> 0;
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const random = mulberry32(seed);

  // Pick a random subset of distinct deck entries for this round so smaller
  // boards stay varied across games.
  const deckIndices = shuffled(
    MEMORY_DECK.map((entry) => entry.id),
    random
  ).slice(0, def.pairs);

  const pairIds: number[] = [];
  for (const id of deckIndices) {
    pairIds.push(id, id);
  }
  const dealt = shuffled(pairIds, random);

  const cards: MemoryCard[] = dealt.map((pairId, index) => ({
    index,
    pairId,
    matchedBy: null,
    matchedAt: null
  }));

  return {
    preset: def.id,
    cols: def.cols,
    rows: def.rows,
    pairs: def.pairs,
    matchedPairs: 0,
    revealMs,
    seed,
    cards,
    players: {},
    finished: false,
    startedAt: now,
    endedAt: null
  };
}

export function ensureMemoryPlayer(state: MemoryState, playerId: string): MemoryPlayerState {
  const existing = state.players[playerId];
  if (existing) return existing;
  const created = emptyPlayerState();
  state.players[playerId] = created;
  return created;
}

/**
 * Flips back any player's mismatched pair whose cooldown has elapsed.
 * Returns the list of settled pairs so the server can broadcast crisp deltas.
 */
export function settleExpiredMemoryFlips(state: MemoryState, now: number): MemorySettledFlip[] {
  const settled: MemorySettledFlip[] = [];
  for (const [playerId, player] of Object.entries(state.players)) {
    if (player.cooldownUntil !== null && now >= player.cooldownUntil) {
      if (player.mismatchPair) {
        settled.push({
          playerId,
          indices: [player.mismatchPair[0], player.mismatchPair[1]]
        });
      }
      player.openIndices = [];
      player.mismatchPair = null;
      player.cooldownUntil = null;
    }
  }
  return settled;
}

/** Earliest active mismatch cooldown expiration timestamp, or null if none. */
export function getNextMemoryExpiry(state: MemoryState): number | null {
  let earliest: number | null = null;
  for (const player of Object.values(state.players)) {
    if (player.cooldownUntil === null) continue;
    if (earliest === null || player.cooldownUntil < earliest) {
      earliest = player.cooldownUntil;
    }
  }
  return earliest;
}

function findCardHolder(state: MemoryState, index: number): string | null {
  for (const [playerId, player] of Object.entries(state.players)) {
    if (player.openIndices.includes(index)) return playerId;
  }
  return null;
}

/**
 * Flips one card for a player on the shared board.
 * Enforces server-authoritative card ownership (no two players can hold the
 * same face-up card) and per-player mismatch cooldowns.
 */
export function flipMemoryCard(
  state: MemoryState,
  playerId: string,
  index: number,
  now: number
): MemoryFlipResult {
  // Always settle expired cooldowns first so cards flip back on time even
  // without a background timer tick.
  settleExpiredMemoryFlips(state, now);

  if (state.finished) {
    return { ok: false, reason: 'finished' };
  }
  if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) {
    return { ok: false, reason: 'invalid' };
  }

  const player = ensureMemoryPlayer(state, playerId);

  if (player.cooldownUntil !== null && now < player.cooldownUntil) {
    return { ok: false, reason: 'cooldown', cooldownUntil: player.cooldownUntil };
  }

  const card = state.cards[index];
  if (card.matchedBy !== null) {
    return { ok: false, reason: 'matched' };
  }
  if (player.openIndices.includes(index)) {
    return { ok: false, reason: 'already_open' };
  }

  const holder = findCardHolder(state, index);
  if (holder !== null && holder !== playerId) {
    return { ok: false, reason: 'busy' };
  }

  // First card of the pair.
  if (player.openIndices.length === 0) {
    player.openIndices = [index];
    return { ok: true, outcome: 'first', index, pairId: card.pairId };
  }

  // Second card of the pair.
  const firstIndex = player.openIndices[0];
  const firstCard = state.cards[firstIndex];
  player.attempts += 1;

  if (firstCard.pairId === card.pairId) {
    firstCard.matchedBy = playerId;
    firstCard.matchedAt = now;
    card.matchedBy = playerId;
    card.matchedAt = now;

    player.openIndices = [];
    player.mismatchPair = null;
    player.cooldownUntil = null;
    player.matches += 1;
    player.streak += 1;
    if (player.streak > player.bestStreak) {
      player.bestStreak = player.streak;
    }

    const bonusSteps = Math.min(Math.max(0, player.streak - 1), MEMORY_MAX_STREAK_BONUS_STEPS);
    const points = MEMORY_BASE_MATCH_POINTS + bonusSteps * MEMORY_STREAK_STEP_POINTS;
    player.score += points;

    state.matchedPairs += 1;
    if (state.matchedPairs >= state.pairs) {
      state.finished = true;
      state.endedAt = now;
    }

    return {
      ok: true,
      outcome: 'match',
      indices: [firstIndex, index],
      pairId: card.pairId,
      points,
      streak: player.streak,
      finished: state.finished
    };
  }

  // Mismatch: keep both cards face-up until cooldown expires so everyone can see them.
  const cooldownUntil = now + state.revealMs;
  player.openIndices = [firstIndex, index];
  player.mismatchPair = [firstIndex, index];
  player.cooldownUntil = cooldownUntil;
  player.streak = 0;

  return {
    ok: true,
    outcome: 'mismatch',
    indices: [firstIndex, index],
    pairIds: [firstCard.pairId, card.pairId],
    cooldownUntil
  };
}

/**
 * Produces a client-safe snapshot with expired flips settled non-destructively.
 * Face-down cards ALWAYS have `pairId: null` so clients cannot peek at hidden cards.
 */
export function toPublicMemory(state: MemoryState, now: number): MemoryPublicState {
  const flippedByCard = new Map<number, string>();
  const players: Record<string, MemoryPlayerState> = {};

  for (const [playerId, raw] of Object.entries(state.players)) {
    const expired = raw.cooldownUntil !== null && now >= raw.cooldownUntil;
    const player = expired
      ? {
          ...clonePlayerState(raw),
          openIndices: [],
          cooldownUntil: null,
          mismatchPair: null
        }
      : clonePlayerState(raw);
    players[playerId] = player;
    for (const idx of player.openIndices) {
      flippedByCard.set(idx, playerId);
    }
  }

  const cards: MemoryPublicCard[] = state.cards.map((card) => {
    const flippedBy = card.matchedBy !== null ? null : (flippedByCard.get(card.index) ?? null);
    const visible = card.matchedBy !== null || flippedBy !== null;
    return {
      index: card.index,
      pairId: visible ? card.pairId : null,
      flippedBy,
      matchedBy: card.matchedBy
    };
  });

  return {
    preset: state.preset,
    cols: state.cols,
    rows: state.rows,
    pairs: state.pairs,
    matchedPairs: state.matchedPairs,
    revealMs: state.revealMs,
    cards,
    players,
    finished: state.finished,
    startedAt: state.startedAt,
    endedAt: state.endedAt
  };
}

export function getMemoryLeaderboard(state: MemoryState): MemoryLeaderboardEntry[] {
  return Object.entries(state.players)
    .map(([playerId, player]) => ({
      playerId,
      score: player.score,
      matches: player.matches,
      attempts: player.attempts,
      accuracy: player.attempts > 0 ? Math.round((player.matches / player.attempts) * 100) : 0,
      bestStreak: player.bestStreak
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.matches !== a.matches) return b.matches - a.matches;
      if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      return a.playerId.localeCompare(b.playerId);
    });
}
