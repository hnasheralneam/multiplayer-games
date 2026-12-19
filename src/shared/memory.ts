export type MemoryPresetId = 'cozy' | 'classic' | 'large' | 'huge' | 'massive';

export interface MemoryPresetDef {
  id: MemoryPresetId;
  label: string;
  hint: string;
  cols: number;
  rows: number;
  pairs: number;
}

export const MEMORY_PRESETS: Record<MemoryPresetId, MemoryPresetDef> = {
  cozy: {
    id: 'cozy',
    label: 'Cozy',
    hint: '4×4 · 8 pairs',
    cols: 4,
    rows: 4,
    pairs: 8
  },
  classic: {
    id: 'classic',
    label: 'Classic',
    hint: '6×6 · 18 pairs',
    cols: 6,
    rows: 6,
    pairs: 18
  },
  large: {
    id: 'large',
    label: 'Large',
    hint: '8×6 · 24 pairs',
    cols: 8,
    rows: 6,
    pairs: 24
  },
  huge: {
    id: 'huge',
    label: 'Huge',
    hint: '8×8 · 32 pairs',
    cols: 8,
    rows: 8,
    pairs: 32
  },
  massive: {
    id: 'massive',
    label: 'Massive',
    hint: '10×8 · 40 pairs',
    cols: 10,
    rows: 8,
    pairs: 40
  }
};

export const MEMORY_PRESET_IDS = Object.keys(MEMORY_PRESETS) as MemoryPresetId[];

export function isMemoryPresetId(value: string): value is MemoryPresetId {
  return (MEMORY_PRESET_IDS as string[]).includes(value);
}

/** Default reveal & per-player cooldown duration (ms) for a mismatched pair. */
export const MEMORY_REVEAL_MS = 2500;

/** Curated reveal/cooldown presets for lobby configuration. */
export const MEMORY_REVEAL_OPTIONS = [1500, 2500, 3500] as const;

export const MEMORY_BASE_MATCH_POINTS = 10;
export const MEMORY_STREAK_STEP_POINTS = 5;
export const MEMORY_MAX_STREAK_BONUS_STEPS = 3;

export interface MemoryDeckEntry {
  id: number;
  glyph: string;
  label: string;
  group: 'animal' | 'food' | 'nature' | 'object' | 'craft';
}

/**
 * 52 distinct, single-codepoint emoji icons grouped cleanly with strong
 * visual contrast on both light and dark backgrounds.
 */
export const MEMORY_DECK: readonly MemoryDeckEntry[] = [
  // Animals (10)
  { id: 0, glyph: '🦊', label: 'Fox', group: 'animal' },
  { id: 1, glyph: '🐙', label: 'Octopus', group: 'animal' },
  { id: 2, glyph: '🐸', label: 'Frog', group: 'animal' },
  { id: 3, glyph: '🦉', label: 'Owl', group: 'animal' },
  { id: 4, glyph: '🐳', label: 'Whale', group: 'animal' },
  { id: 5, glyph: '🦋', label: 'Butterfly', group: 'animal' },
  { id: 6, glyph: '🐢', label: 'Turtle', group: 'animal' },
  { id: 7, glyph: '🐧', label: 'Penguin', group: 'animal' },
  { id: 8, glyph: '🐝', label: 'Bee', group: 'animal' },
  { id: 9, glyph: '🦁', label: 'Lion', group: 'animal' },

  // Food (10)
  { id: 10, glyph: '🍓', label: 'Strawberry', group: 'food' },
  { id: 11, glyph: '🥑', label: 'Avocado', group: 'food' },
  { id: 12, glyph: '🍕', label: 'Pizza', group: 'food' },
  { id: 13, glyph: '🍩', label: 'Donut', group: 'food' },
  { id: 14, glyph: '🍉', label: 'Watermelon', group: 'food' },
  { id: 15, glyph: '🍋', label: 'Lemon', group: 'food' },
  { id: 16, glyph: '🥨', label: 'Pretzel', group: 'food' },
  { id: 17, glyph: '🍄', label: 'Mushroom', group: 'food' },
  { id: 18, glyph: '🍒', label: 'Cherries', group: 'food' },
  { id: 19, glyph: '🥐', label: 'Croissant', group: 'food' },

  // Nature & Space (10)
  { id: 20, glyph: '🌙', label: 'Crescent moon', group: 'nature' },
  { id: 21, glyph: '⚡', label: 'Lightning bolt', group: 'nature' },
  { id: 22, glyph: '🌈', label: 'Rainbow', group: 'nature' },
  { id: 23, glyph: '🌻', label: 'Sunflower', group: 'nature' },
  { id: 24, glyph: '🔥', label: 'Flame', group: 'nature' },
  { id: 25, glyph: '🌵', label: 'Cactus', group: 'nature' },
  { id: 26, glyph: '🍀', label: 'Clover', group: 'nature' },
  { id: 27, glyph: '🪐', label: 'Ringed planet', group: 'nature' },
  { id: 28, glyph: '💎', label: 'Gem', group: 'nature' },
  { id: 29, glyph: '🌊', label: 'Wave', group: 'nature' },

  // Objects (12)
  { id: 30, glyph: '🎸', label: 'Guitar', group: 'object' },
  { id: 31, glyph: '🚀', label: 'Rocket', group: 'object' },
  { id: 32, glyph: '🎈', label: 'Balloon', group: 'object' },
  { id: 33, glyph: '⚓', label: 'Anchor', group: 'object' },
  { id: 34, glyph: '🔑', label: 'Key', group: 'object' },
  { id: 35, glyph: '🎲', label: 'Die', group: 'object' },
  { id: 36, glyph: '🧭', label: 'Compass', group: 'object' },
  { id: 37, glyph: '🎯', label: 'Target', group: 'object' },
  { id: 38, glyph: '🪁', label: 'Kite', group: 'object' },
  { id: 39, glyph: '🧩', label: 'Puzzle piece', group: 'object' },
  { id: 40, glyph: '🔔', label: 'Bell', group: 'object' },
  { id: 41, glyph: '👑', label: 'Crown', group: 'object' },

  // Fun & Craft (10)
  { id: 42, glyph: '⚽', label: 'Soccer ball', group: 'craft' },
  { id: 43, glyph: '🏆', label: 'Trophy', group: 'craft' },
  { id: 44, glyph: '🎨', label: 'Palette', group: 'craft' },
  { id: 45, glyph: '🎧', label: 'Headphones', group: 'craft' },
  { id: 46, glyph: '🚲', label: 'Bicycle', group: 'craft' },
  { id: 47, glyph: '⏳', label: 'Hourglass', group: 'craft' },
  { id: 48, glyph: '🧲', label: 'Magnet', group: 'craft' },
  { id: 49, glyph: '🥁', label: 'Drum', group: 'craft' },
  { id: 50, glyph: '🎻', label: 'Violin', group: 'craft' },
  { id: 51, glyph: '🧸', label: 'Teddy bear', group: 'craft' }
];

export function memoryCardFace(pairId: number): MemoryDeckEntry {
  return MEMORY_DECK[Math.abs(pairId) % MEMORY_DECK.length];
}

export interface MemoryCard {
  index: number;
  pairId: number;
  matchedBy: string | null;
  matchedAt: number | null;
}

export interface MemoryPublicCard {
  index: number;
  /** Only populated when matched or currently flipped face-up by a player. */
  pairId: number | null;
  flippedBy: string | null;
  matchedBy: string | null;
}

export interface MemoryPlayerState {
  score: number;
  matches: number;
  attempts: number;
  streak: number;
  bestStreak: number;
  openIndices: number[];
  cooldownUntil: number | null;
  mismatchPair: [number, number] | null;
}

export interface MemoryLeaderboardEntry {
  playerId: string;
  score: number;
  matches: number;
  attempts: number;
  accuracy: number;
  bestStreak: number;
}

export interface MemoryState {
  preset: MemoryPresetId;
  cols: number;
  rows: number;
  pairs: number;
  matchedPairs: number;
  revealMs: number;
  seed: number;
  cards: MemoryCard[];
  players: Record<string, MemoryPlayerState>;
  finished: boolean;
  startedAt: number;
  endedAt: number | null;
}

export interface MemoryPublicState {
  id?: number;
  preset: MemoryPresetId;
  cols: number;
  rows: number;
  pairs: number;
  matchedPairs: number;
  revealMs: number;
  cards: MemoryPublicCard[];
  players: Record<string, MemoryPlayerState>;
  finished: boolean;
  startedAt?: number;
  endedAt?: number | null;
}

export type MemoryFlipFailureReason =
  | 'finished'
  | 'invalid'
  | 'matched'
  | 'already_open'
  | 'busy'
  | 'cooldown';

export type MemoryFlipResult =
  | { ok: false; reason: MemoryFlipFailureReason; cooldownUntil?: number }
  | { ok: true; outcome: 'first'; index: number; pairId: number }
  | {
      ok: true;
      outcome: 'match';
      indices: [number, number];
      pairId: number;
      points: number;
      streak: number;
      finished: boolean;
    }
  | {
      ok: true;
      outcome: 'mismatch';
      indices: [number, number];
      pairIds: [number, number];
      cooldownUntil: number;
    };

export interface MemorySettledFlip {
  playerId: string;
  indices: [number, number];
}
