export type WordSearchPresetId = 'cozy' | 'classic' | 'big';

export type WordSearchMode = 'list' | 'hint';

export interface WordSearchPresetDef {
  id: WordSearchPresetId;
  label: string;
  hint: string;
  rows: number;
  cols: number;
  wordCount: number;
  allowDiagonal: boolean;
  allowBackwards: boolean;
  allowOverlap: boolean;
}

export const WORDSEARCH_PRESETS: Record<WordSearchPresetId, WordSearchPresetDef> = {
  cozy: {
    id: 'cozy',
    label: 'Cozy',
    hint: '10×10 · 8 words · no backwards',
    rows: 10,
    cols: 10,
    wordCount: 8,
    allowDiagonal: true,
    allowBackwards: false,
    allowOverlap: false
  },
  classic: {
    id: 'classic',
    label: 'Classic',
    hint: '12×12 · 12 words · diagonals & backwards',
    rows: 12,
    cols: 12,
    wordCount: 12,
    allowDiagonal: true,
    allowBackwards: true,
    allowOverlap: false
  },
  big: {
    id: 'big',
    label: 'Big',
    hint: '15×15 · 18 words · overlapping',
    rows: 15,
    cols: 15,
    wordCount: 18,
    allowDiagonal: true,
    allowBackwards: true,
    allowOverlap: true
  }
};

export const WORDSEARCH_PRESET_IDS = Object.keys(WORDSEARCH_PRESETS) as WordSearchPresetId[];

export function isWordSearchPresetId(value: string): value is WordSearchPresetId {
  return (WORDSEARCH_PRESET_IDS as string[]).includes(value);
}

export const WORDSEARCH_MODE_IDS: WordSearchMode[] = ['list', 'hint'];

export function isWordSearchMode(value: string): value is WordSearchMode {
  return (WORDSEARCH_MODE_IDS as string[]).includes(value);
}

export const WORDSEARCH_MODE_LABELS: Record<WordSearchMode, { label: string; hint: string }> = {
  list: {
    label: 'Word list',
    hint: 'See every word to find'
  },
  hint: {
    label: 'Hidden list',
    hint: 'Category and word lengths only'
  }
};

/** Window in ms for keeping a player's streak alive between claims. */
export const WORDSEARCH_STREAK_WINDOW_MS = 10_000;

/** Cooldown lockout in ms after dragging an invalid word or line. */
export const WORDSEARCH_LOCKOUT_MS = 1_500;

export interface WordSearchThemeDef {
  id: string;
  label: string;
  words: readonly string[];
}

/**
 * Curated themed word banks. Every word is uppercase A-Z, 4-9 letters,
 * with enough variety per category to fill even the 18-word `big` preset.
 */
export const WORDSEARCH_THEMES: readonly WordSearchThemeDef[] = [
  {
    id: 'animals',
    label: 'Animals',
    words: [
      'BADGER', 'BEAVER', 'BOBCAT', 'BUFFALO', 'CHEETAH', 'COUGAR',
      'DOLPHIN', 'EAGLE', 'FALCON', 'GIRAFFE', 'HAMSTER', 'JAGUAR',
      'KANGAROO', 'LEMUR', 'LEOPARD', 'MEERKAT', 'OTTER', 'PANDA',
      'PANTHER', 'PENGUIN', 'RABBIT', 'RACCOON', 'TIGER', 'WALRUS', 'ZEBRA'
    ]
  },
  {
    id: 'food',
    label: 'Food',
    words: [
      'ALMOND', 'AVOCADO', 'BAGEL', 'BANANA', 'BISCUIT', 'BURRITO',
      'CHERRY', 'COOKIE', 'CUPCAKE', 'DONUT', 'GARLIC', 'LASAGNA',
      'MANGO', 'MUFFIN', 'NOODLE', 'OMELET', 'PANCAKE', 'PEPPER',
      'PICKLE', 'PRETZEL', 'RAVIOLI', 'SALMON', 'TACO', 'WAFFLE', 'YOGURT'
    ]
  },
  {
    id: 'space',
    label: 'Space',
    words: [
      'APOGEE', 'ASTEROID', 'AURORA', 'COMET', 'COSMOS', 'CRATER',
      'ECLIPSE', 'EQUINOX', 'GALAXY', 'GRAVITY', 'JUPITER', 'LUNAR',
      'MERCURY', 'METEOR', 'NEBULA', 'NEPTUNE', 'ORBIT', 'PLANET',
      'PULSAR', 'QUASAR', 'ROCKET', 'SATURN', 'SOLAR', 'STAR', 'VENUS'
    ]
  },
  {
    id: 'nature',
    label: 'Nature',
    words: [
      'ALPINE', 'BLOSSOM', 'CANYON', 'CEDAR', 'CLOVER', 'DESERT',
      'FOREST', 'GEYSER', 'GLACIER', 'GROVE', 'HARBOR', 'ISLAND',
      'JUNGLE', 'LAGOON', 'MEADOW', 'MOSS', 'PEBBLE', 'PETAL',
      'PINE', 'PRAIRIE', 'RIVER', 'SEQUOIA', 'SUMMIT', 'VALLEY', 'WILLOW'
    ]
  },
  {
    id: 'sports',
    label: 'Sports',
    words: [
      'ARCHERY', 'BOXING', 'CRICKET', 'CURLING', 'CYCLING', 'DIVING',
      'FENCING', 'GOALIE', 'HOCKEY', 'HURDLE', 'KARATE', 'KAYAK',
      'PADDLE', 'RALLY', 'ROWING', 'RUGBY', 'SPRINT', 'SQUASH',
      'STRIKE', 'SURFING', 'SWIM', 'TENNIS', 'TROPHY', 'VAULT', 'VOLLEY'
    ]
  },
  {
    id: 'travel',
    label: 'Travel',
    words: [
      'AIRPORT', 'ANCHOR', 'BRIDGE', 'CABIN', 'COMPASS', 'CRUISE',
      'CUSTOMS', 'EMBASSY', 'EXPRESS', 'FERRY', 'FLIGHT', 'HARBOR',
      'HOSTEL', 'ISLAND', 'JOURNEY', 'LUGGAGE', 'METRO', 'PASSPORT',
      'ROUTE', 'SAFARI', 'SUBWAY', 'TICKET', 'TOURIST', 'TRANSIT', 'VOYAGE'
    ]
  },
  {
    id: 'ocean',
    label: 'Ocean',
    words: [
      'ABYSS', 'ANCHOR', 'BARNACLE', 'BREAKER', 'CLAM', 'CONCH',
      'CORAL', 'CRAB', 'CURRENT', 'DOLPHIN', 'FIN', 'FOAM',
      'KELP', 'LAGOON', 'LOBSTER', 'MARLIN', 'NARWHAL', 'OCTOPUS',
      'OYSTER', 'PELICAN', 'REEF', 'SEAL', 'SHARK', 'SQUID', 'WHALE'
    ]
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    words: [
      'APRON', 'BLENDER', 'BOWL', 'COLANDER', 'CUTTING', 'GRATER',
      'KETTLE', 'LADLE', 'MIXER', 'MORTAR', 'OVEN', 'PEELER',
      'PITCHER', 'PLATTER', 'SAUCER', 'SIEVE', 'SKILLET', 'SPATULA',
      'SPOON', 'STOVE', 'TEAPOT', 'TIMER', 'TOASTER', 'TONGS', 'WHISK'
    ]
  }
];

export interface WordSearchDirection {
  dRow: -1 | 0 | 1;
  dCol: -1 | 0 | 1;
}

export interface WordSearchCell {
  row: number;
  col: number;
}

/** Server-side placed word record with full coordinates. */
export interface WordSearchPlacedWord {
  word: string;
  row: number;
  col: number;
  dRow: -1 | 0 | 1;
  dCol: -1 | 0 | 1;
  claimedBy: string | null;
  claimedAt: number | null;
}

/**
 * Client-safe word entry.
 * `start` and `end` are omitted until the word is claimed so clients cannot
 * inspect coordinates over the wire. In `'hint'` mode, `word` is also `null`
 * until claimed.
 */
export interface WordSearchPublicWord {
  word: string | null;
  length: number;
  claimedBy: string | null;
  claimedAt: number | null;
  start?: WordSearchCell;
  end?: WordSearchCell;
}

export interface WordSearchPlayerScore {
  playerId: string;
  score: number;
  wordsFound: number;
  streak: number;
  bestStreak: number;
  longestWord: string;
  lastClaimAt: number | null;
  lockoutUntil: number | null;
}

export interface WordSearchLeaderboardEntry {
  playerId: string;
  score: number;
  wordsFound: number;
  longestWord: string;
  bestStreak: number;
}

/** Internal engine state (server-only). */
export interface WordSearchState {
  id: string;
  preset: WordSearchPresetId;
  mode: WordSearchMode;
  theme: string;
  themeLabel: string;
  rows: number;
  cols: number;
  grid: string[][];
  words: WordSearchPlacedWord[];
  scores: Record<string, WordSearchPlayerScore>;
  startedAt: number;
  endedAt?: number;
  finished: boolean;
}

/** Public client-safe snapshot of a Word Search round. */
export interface WordSearchPublicState {
  id: string;
  preset: WordSearchPresetId;
  mode: WordSearchMode;
  theme: string;
  themeLabel: string;
  rows: number;
  cols: number;
  grid: string[][];
  words: WordSearchPublicWord[];
  scores: Record<string, WordSearchPlayerScore>;
  startedAt: number;
  endedAt?: number;
  finished: boolean;
}

export type WordSearchClaimResult =
  | {
      ok: true;
      word: string;
      start: WordSearchCell;
      end: WordSearchCell;
      points: number;
      streak: number;
      multiplier: number;
      finished: boolean;
      claimedAt: number;
    }
  | { ok: false; reason: 'already_claimed' }
  | { ok: false; reason: 'locked_out'; lockoutUntil: number }
  | { ok: false; reason: 'finished' }
  | { ok: false; reason: 'invalid'; lockoutUntil: number };

/** Delta event emitted when a player claims a word (for room/protocol reducers). */
export interface WordSearchClaimEvent {
  type: 'ws_claim';
  playerId: string;
  word: string;
  start: WordSearchCell;
  end: WordSearchCell;
  points: number;
  streak: number;
  multiplier: number;
  claimedAt: number;
  finished: boolean;
  endedAt?: number;
}

/** Delta event emitted when a player incurs a wrong-drag lockout. */
export interface WordSearchLockoutEvent {
  type: 'ws_lockout';
  playerId: string;
  lockoutUntil: number;
}

export type WordSearchEvent = WordSearchClaimEvent | WordSearchLockoutEvent;

/** End cell coordinate for a placed word. */
export function wordEndCell(
  word: Pick<WordSearchPlacedWord, 'row' | 'col' | 'dRow' | 'dCol' | 'word'>
): WordSearchCell {
  const len = word.word.length - 1;
  return {
    row: word.row + word.dRow * len,
    col: word.col + word.dCol * len
  };
}

/**
 * Returns every cell along a straight horizontal, vertical, or 45-degree
 * diagonal line from (r1, c1) to (r2, c2) inclusive, or `null` if the
 * endpoints do not lie on a valid 8-direction line.
 */
export function cellsAlongLine(
  r1: number,
  c1: number,
  r2: number,
  c2: number
): WordSearchCell[] | null {
  if (
    !Number.isInteger(r1) ||
    !Number.isInteger(c1) ||
    !Number.isInteger(r2) ||
    !Number.isInteger(c2)
  ) {
    return null;
  }
  const dr = r2 - r1;
  const dc = c2 - c1;
  const absDr = Math.abs(dr);
  const absDc = Math.abs(dc);
  if (dr !== 0 && dc !== 0 && absDr !== absDc) {
    return null;
  }
  const steps = Math.max(absDr, absDc);
  const stepR = steps === 0 ? 0 : Math.sign(dr);
  const stepC = steps === 0 ? 0 : Math.sign(dc);
  const cells: WordSearchCell[] = [];
  for (let i = 0; i <= steps; i += 1) {
    cells.push({ row: r1 + stepR * i, col: c1 + stepC * i });
  }
  return cells;
}

/** Streak multiplier for a given streak count (1-based). */
export function streakMultiplier(streak: number): number {
  if (streak >= 3) return 2;
  if (streak >= 2) return 1.5;
  return 1;
}

/** Deterministic score for finding a word of `length` at `streak`. */
export function scoreForWord(length: number, streak: number): number {
  const safeLen = Math.max(0, Math.floor(length));
  return Math.round(safeLen * 10 * streakMultiplier(streak));
}
