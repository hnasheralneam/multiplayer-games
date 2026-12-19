import {
  WORDSEARCH_LOCKOUT_MS,
  WORDSEARCH_PRESETS,
  WORDSEARCH_STREAK_WINDOW_MS,
  WORDSEARCH_THEMES,
  cellsAlongLine,
  scoreForWord,
  streakMultiplier,
  wordEndCell,
  type WordSearchClaimResult,
  type WordSearchDirection,
  type WordSearchLeaderboardEntry,
  type WordSearchMode,
  type WordSearchPlacedWord,
  type WordSearchPlayerScore,
  type WordSearchPresetId,
  type WordSearchPublicState,
  type WordSearchPublicWord,
  type WordSearchState
} from '../wordsearch';
import { mulberry32 } from './board';

/**
 * Weighted English letter frequency pool so random filler letters look natural
 * and create plausible decoys without giving away words by rarity.
 */
const FILLER_ALPHABET =
  'EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ';

function emptyPlayerScore(playerId: string): WordSearchPlayerScore {
  return {
    playerId,
    score: 0,
    wordsFound: 0,
    streak: 0,
    bestStreak: 0,
    longestWord: '',
    lastClaimAt: null,
    lockoutUntil: null
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function allowedDirections(
  allowDiagonal: boolean,
  allowBackwards: boolean
): WordSearchDirection[] {
  const dirs: WordSearchDirection[] = [
    { dRow: 0, dCol: 1 }, // E
    { dRow: 1, dCol: 0 } // S
  ];
  if (allowDiagonal) {
    dirs.push({ dRow: 1, dCol: 1 }); // SE
    if (allowBackwards) {
      dirs.push({ dRow: -1, dCol: 1 }); // NE
    } else {
      // Forward diagonal down-left is still left-to-right inverted; keep SE and NE?
      // To avoid backwards reading, only allow E, S, SE (and optionally SW? No, dCol < 0 reads right-to-left).
      // Allowing NE (dRow: -1, dCol: 1) reads left-to-right diagonally up.
      dirs.push({ dRow: -1, dCol: 1 });
    }
  }
  if (allowBackwards) {
    dirs.push({ dRow: 0, dCol: -1 }); // W
    dirs.push({ dRow: -1, dCol: 0 }); // N
    if (allowDiagonal) {
      dirs.push({ dRow: -1, dCol: -1 }); // NW
      dirs.push({ dRow: 1, dCol: -1 }); // SW
    }
  }
  return dirs;
}

function canPlaceWord(
  grid: string[][],
  word: string,
  row: number,
  col: number,
  dir: WordSearchDirection,
  allowOverlap: boolean
): { fits: boolean; overlaps: number } {
  const rows = grid.length;
  const cols = grid[0].length;
  const endR = row + dir.dRow * (word.length - 1);
  const endC = col + dir.dCol * (word.length - 1);
  if (endR < 0 || endR >= rows || endC < 0 || endC >= cols) {
    return { fits: false, overlaps: 0 };
  }
  let overlaps = 0;
  for (let i = 0; i < word.length; i += 1) {
    const r = row + dir.dRow * i;
    const c = col + dir.dCol * i;
    const existing = grid[r][c];
    if (existing !== '') {
      if (!allowOverlap || existing !== word[i]) {
        return { fits: false, overlaps: 0 };
      }
      overlaps += 1;
    }
  }
  return { fits: true, overlaps };
}

function writeWord(
  grid: string[][],
  word: string,
  row: number,
  col: number,
  dir: WordSearchDirection
): void {
  for (let i = 0; i < word.length; i += 1) {
    grid[row + dir.dRow * i][col + dir.dCol * i] = word[i];
  }
}

export interface CreateWordSearchOptions {
  id?: string;
  preset: WordSearchPresetId;
  mode?: WordSearchMode;
  themeId?: string;
  seed?: number;
  now?: number;
}

function pickTheme(themeId: string | undefined, random: () => number) {
  if (themeId) {
    const exact = WORDSEARCH_THEMES.find((t) => t.id === themeId);
    if (exact) return exact;
  }
  return WORDSEARCH_THEMES[Math.floor(random() * WORDSEARCH_THEMES.length)];
}

function tryPlaceAll(
  rows: number,
  cols: number,
  words: string[],
  dirs: WordSearchDirection[],
  allowOverlap: boolean,
  random: () => number
): { grid: string[][]; placed: WordSearchPlacedWord[] } | null {
  const grid: string[][] = Array.from({ length: rows }, () => Array<string>(cols).fill(''));
  const placed: WordSearchPlacedWord[] = [];

  // Place longest words first so they have the best chance of fitting cleanly.
  const ordered = [...words].sort((a, b) => b.length - a.length);

  for (const word of ordered) {
    const candidates: Array<{
      row: number;
      col: number;
      dir: WordSearchDirection;
      overlaps: number;
    }> = [];
    for (const dir of dirs) {
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const check = canPlaceWord(grid, word, row, col, dir, allowOverlap);
          if (check.fits) {
            candidates.push({ row, col, dir, overlaps: check.overlaps });
          }
        }
      }
    }
    if (candidates.length === 0) {
      return null;
    }

    // Prefer candidates that overlap matching letters when overlap is enabled.
    let chosen = candidates[Math.floor(random() * candidates.length)];
    if (allowOverlap) {
      const crossing = candidates.filter((c) => c.overlaps > 0);
      if (crossing.length > 0 && random() < 0.72) {
        chosen = crossing[Math.floor(random() * crossing.length)];
      }
    }

    writeWord(grid, word, chosen.row, chosen.col, chosen.dir);
    placed.push({
      word,
      row: chosen.row,
      col: chosen.col,
      dRow: chosen.dir.dRow,
      dCol: chosen.dir.dCol,
      claimedBy: null,
      claimedAt: null
    });
  }

  return { grid, placed };
}

/**
 * Generates a new solvable Word Search board for the requested preset.
 * Pure and deterministic when `seed` and `now` are provided.
 */
export function createWordSearch(options: CreateWordSearchOptions): WordSearchState {
  const def = WORDSEARCH_PRESETS[options.preset];
  const mode: WordSearchMode = options.mode ?? 'list';
  const seed = options.seed ?? Math.floor(Math.random() * 0xffffffff);
  const now = options.now ?? Date.now();
  const id = options.id ?? `ws-${seed.toString(36)}`;
  const random = mulberry32(seed);
  const theme = pickTheme(options.themeId, random);
  const dirs = allowedDirections(def.allowDiagonal, def.allowBackwards);

  const maxLen = Math.max(def.rows, def.cols);
  const eligible = Array.from(
    new Set(
      theme.words
        .map((w) => w.trim().toUpperCase())
        .filter((w) => /^[A-Z]+$/.test(w) && w.length >= 3 && w.length <= maxLen)
    )
  );

  let board: { grid: string[][]; placed: WordSearchPlacedWord[] } | null = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const selected = shuffled(eligible, random).slice(0, def.wordCount);
    const attemptResult = tryPlaceAll(
      def.rows,
      def.cols,
      selected,
      dirs,
      def.allowOverlap,
      random
    );
    if (attemptResult) {
      board = attemptResult;
      break;
    }
  }

  // Fallback: allow overlap with greedy placement so generation never throws.
  if (!board) {
    const selected = shuffled(eligible, random).slice(0, def.wordCount);
    const fallbackGrid: string[][] = Array.from({ length: def.rows }, () =>
      Array<string>(def.cols).fill('')
    );
    const fallbackPlaced: WordSearchPlacedWord[] = [];
    for (const word of selected.sort((a, b) => b.length - a.length)) {
      const dirsShuffled = shuffled(dirs, random);
      let placedOne = false;
      for (const dir of dirsShuffled) {
        if (placedOne) break;
        for (let row = 0; row < def.rows && !placedOne; row += 1) {
          for (let col = 0; col < def.cols && !placedOne; col += 1) {
            if (canPlaceWord(fallbackGrid, word, row, col, dir, true).fits) {
              writeWord(fallbackGrid, word, row, col, dir);
              fallbackPlaced.push({
                word,
                row,
                col,
                dRow: dir.dRow,
                dCol: dir.dCol,
                claimedBy: null,
                claimedAt: null
              });
              placedOne = true;
            }
          }
        }
      }
    }
    board = { grid: fallbackGrid, placed: fallbackPlaced };
  }

  // Fill empty cells with weighted random uppercase A-Z letters.
  for (let r = 0; r < def.rows; r += 1) {
    for (let c = 0; c < def.cols; c += 1) {
      if (board.grid[r][c] === '') {
        board.grid[r][c] = FILLER_ALPHABET[Math.floor(random() * FILLER_ALPHABET.length)];
      }
    }
  }

  // Present words alphabetically for a tidy word bank.
  board.placed.sort((a, b) => a.word.localeCompare(b.word));

  return {
    id,
    preset: options.preset,
    mode,
    theme: theme.id,
    themeLabel: theme.label,
    rows: def.rows,
    cols: def.cols,
    grid: board.grid,
    words: board.placed,
    scores: {},
    startedAt: now,
    finished: false
  };
}

function getOrCreateScore(state: WordSearchState, playerId: string): WordSearchPlayerScore {
  const existing = state.scores[playerId];
  if (existing) return existing;
  const created = emptyPlayerScore(playerId);
  state.scores[playerId] = created;
  return created;
}

function coordsMatchWord(
  w: WordSearchPlacedWord,
  r1: number,
  c1: number,
  r2: number,
  c2: number
): boolean {
  const end = wordEndCell(w);
  const forward = w.row === r1 && w.col === c1 && end.row === r2 && end.col === c2;
  const reverse = w.row === r2 && w.col === c2 && end.row === r1 && end.col === c1;
  return forward || reverse;
}

/**
 * Attempts to claim a word between (r1, c1) and (r2, c2) for `playerId`.
 * Mutates `state` in place and returns a discriminated result.
 */
export function claimWord(
  state: WordSearchState,
  playerId: string,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  now: number = Date.now()
): WordSearchClaimResult {
  if (state.finished) {
    return { ok: false, reason: 'finished' };
  }

  const playerScore = getOrCreateScore(state, playerId);
  if (playerScore.lockoutUntil !== null && now < playerScore.lockoutUntil) {
    return { ok: false, reason: 'locked_out', lockoutUntil: playerScore.lockoutUntil };
  }

  // Validate bounds and straight 8-direction line.
  const inBounds =
    r1 >= 0 &&
    r1 < state.rows &&
    c1 >= 0 &&
    c1 < state.cols &&
    r2 >= 0 &&
    r2 < state.rows &&
    c2 >= 0 &&
    c2 < state.cols;
  const line = inBounds ? cellsAlongLine(r1, c1, r2, c2) : null;
  if (!line || line.length < 2) {
    const lockoutUntil = now + WORDSEARCH_LOCKOUT_MS;
    playerScore.lockoutUntil = lockoutUntil;
    return { ok: false, reason: 'invalid', lockoutUntil };
  }

  // Match strictly against placed word coordinates (forward or reverse).
  const matched = state.words.find((w) => coordsMatchWord(w, r1, c1, r2, c2));
  if (!matched) {
    const lockoutUntil = now + WORDSEARCH_LOCKOUT_MS;
    playerScore.lockoutUntil = lockoutUntil;
    return { ok: false, reason: 'invalid', lockoutUntil };
  }

  if (matched.claimedBy !== null) {
    return { ok: false, reason: 'already_claimed' };
  }

  // Valid first claim!
  matched.claimedBy = playerId;
  matched.claimedAt = now;

  const withinStreak =
    playerScore.lastClaimAt !== null && now - playerScore.lastClaimAt <= WORDSEARCH_STREAK_WINDOW_MS;
  const nextStreak = withinStreak ? playerScore.streak + 1 : 1;
  const multiplier = streakMultiplier(nextStreak);
  const points = scoreForWord(matched.word.length, nextStreak);

  playerScore.streak = nextStreak;
  if (nextStreak > playerScore.bestStreak) {
    playerScore.bestStreak = nextStreak;
  }
  playerScore.lastClaimAt = now;
  playerScore.score += points;
  playerScore.wordsFound += 1;
  playerScore.lockoutUntil = null;
  if (matched.word.length > playerScore.longestWord.length) {
    playerScore.longestWord = matched.word;
  }

  const finished = state.words.every((w) => w.claimedBy !== null);
  if (finished) {
    state.finished = true;
    state.endedAt = now;
  }

  const start = { row: matched.row, col: matched.col };
  const end = wordEndCell(matched);

  return {
    ok: true,
    word: matched.word,
    start,
    end,
    points,
    streak: nextStreak,
    multiplier,
    finished,
    claimedAt: now
  };
}

/**
 * Converts internal engine state to a client-safe snapshot.
 * Unclaimed word coordinates are always stripped; in `'hint'` mode,
 * unclaimed word strings are also replaced with `null`.
 */
export function toPublicWordSearch(state: WordSearchState): WordSearchPublicState {
  const words: WordSearchPublicWord[] = state.words.map((w) => {
    const claimed = w.claimedBy !== null;
    if (claimed) {
      return {
        word: w.word,
        length: w.word.length,
        claimedBy: w.claimedBy,
        claimedAt: w.claimedAt,
        start: { row: w.row, col: w.col },
        end: wordEndCell(w)
      };
    }
    return {
      word: state.mode === 'hint' ? null : w.word,
      length: w.word.length,
      claimedBy: null,
      claimedAt: null
    };
  });

  const scores: Record<string, WordSearchPlayerScore> = {};
  for (const [id, entry] of Object.entries(state.scores)) {
    scores[id] = { ...entry };
  }

  return {
    id: state.id,
    preset: state.preset,
    mode: state.mode,
    theme: state.theme,
    themeLabel: state.themeLabel,
    rows: state.rows,
    cols: state.cols,
    grid: state.grid.map((row) => [...row]),
    words,
    scores,
    startedAt: state.startedAt,
    endedAt: state.endedAt,
    finished: state.finished
  };
}

/**
 * Returns players sorted by score descending, then wordsFound descending,
 * then bestStreak descending, then longestWord length descending.
 */
export function getWordSearchLeaderboard(
  state: Pick<WordSearchState, 'scores'>
): WordSearchLeaderboardEntry[] {
  return Object.values(state.scores)
    .map((s) => ({
      playerId: s.playerId,
      score: s.score,
      wordsFound: s.wordsFound,
      longestWord: s.longestWord,
      bestStreak: s.bestStreak
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.wordsFound !== a.wordsFound) return b.wordsFound - a.wordsFound;
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      if (b.longestWord.length !== a.longestWord.length) {
        return b.longestWord.length - a.longestWord.length;
      }
      return a.playerId.localeCompare(b.playerId);
    });
}
