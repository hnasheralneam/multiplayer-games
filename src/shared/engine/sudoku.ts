import { randInt } from './crypto';
import { SUDOKU_DIFFICULTIES, type SudokuDifficulty } from '../types';
import { mulberry32 } from './board';

export interface SudokuPuzzle {
  difficulty: SudokuDifficulty;
  givens: number[];
  solution: number[];
}

function shuffleInPlace<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function popcount(value: number): number {
  let count = 0;
  let v = value;
  while (v) {
    v &= v - 1;
    count += 1;
  }
  return count;
}

function fullSolution(random: () => number): number[] {
  const digits = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
  const bands = shuffleInPlace([0, 1, 2], random);
  const stacks = shuffleInPlace([0, 1, 2], random);
  const rowOrder = bands.flatMap((band) =>
    shuffleInPlace([0, 1, 2], random).map((row) => band * 3 + row)
  );
  const colOrder = stacks.flatMap((stack) =>
    shuffleInPlace([0, 1, 2], random).map((col) => stack * 3 + col)
  );
  const grid = new Array<number>(81).fill(0);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const pattern = (rowOrder[r] * 3 + Math.floor(rowOrder[r] / 3) + colOrder[c]) % 9;
      grid[r * 9 + c] = digits[pattern];
    }
  }
  return grid;
}

const ROW_OF = new Int8Array(81);
const COL_OF = new Int8Array(81);
const BOX_OF = new Int8Array(81);
for (let i = 0; i < 81; i += 1) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  ROW_OF[i] = r;
  COL_OF[i] = c;
  BOX_OF[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

export function countSolutions(
  grid: number[],
  limit = 2
): { count: number; solution: number[] | null } {
  const work = grid.slice();
  const rowMasks = new Int32Array(9);
  const colMasks = new Int32Array(9);
  const boxMasks = new Int32Array(9);
  const empties = new Int8Array(81);
  let emptyCount = 0;

  for (let i = 0; i < 81; i += 1) {
    const digit = work[i];
    if (!digit) {
      empties[emptyCount++] = i;
      continue;
    }
    const bit = 1 << digit;
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const b = BOX_OF[i];
    if (rowMasks[r] & bit || colMasks[c] & bit || boxMasks[b] & bit) {
      return { count: 0, solution: null };
    }
    rowMasks[r] |= bit;
    colMasks[c] |= bit;
    boxMasks[b] |= bit;
  }

  let count = 0;
  let solution: number[] | null = null;

  const search = (depth: number): boolean => {
    if (depth === emptyCount) {
      count += 1;
      if (!solution) solution = work.slice();
      return count >= limit;
    }

    let bestPos = depth;
    let bestMask = 0;
    let bestCount = 10;
    for (let k = depth; k < emptyCount; k += 1) {
      const idx = empties[k];
      const used = rowMasks[ROW_OF[idx]] | colMasks[COL_OF[idx]] | boxMasks[BOX_OF[idx]];
      const mask = ~used & 0x3fe;
      if (mask === 0) return false;
      const options = popcount(mask);
      if (options < bestCount) {
        bestPos = k;
        bestMask = mask;
        bestCount = options;
        if (options === 1) break;
      }
    }

    const best = empties[bestPos];
    empties[bestPos] = empties[depth];
    empties[depth] = best;

    const r = ROW_OF[best];
    const c = COL_OF[best];
    const b = BOX_OF[best];
    let mask = bestMask;
    while (mask) {
      const bit = mask & -mask;
      const digit = 31 - Math.clz32(bit);
      work[best] = digit;
      rowMasks[r] |= bit;
      colMasks[c] |= bit;
      boxMasks[b] |= bit;
      const done = search(depth + 1);
      work[best] = 0;
      rowMasks[r] ^= bit;
      colMasks[c] ^= bit;
      boxMasks[b] ^= bit;
      if (done) {
        empties[depth] = empties[bestPos];
        empties[bestPos] = best;
        return true;
      }
      mask ^= bit;
    }
    empties[depth] = empties[bestPos];
    empties[bestPos] = best;
    return false;
  };

  search(0);
  return { count, solution };
}

export function generateSudoku(
  difficulty: SudokuDifficulty,
  seed = randInt(0, 2 ** 31 - 1)
): SudokuPuzzle {
  const random = mulberry32(seed);
  const solution = fullSolution(random);
  const puzzle = solution.slice();
  const targetClues = SUDOKU_DIFFICULTIES[difficulty].clues;
  const indices = shuffleInPlace([...Array(81).keys()], random);
  let clues = 81;

  const rowLeft = new Array<number>(9).fill(9);
  const colLeft = new Array<number>(9).fill(9);
  const boxLeft = new Array<number>(9).fill(9);

  for (const index of indices) {
    if (clues <= targetClues) break;
    const row = Math.floor(index / 9);
    const col = index % 9;
    const box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
    if (rowLeft[row] === 1 || colLeft[col] === 1 || boxLeft[box] === 1) continue;
    const backup = puzzle[index];
    puzzle[index] = 0;
    const unique = countSolutions(puzzle, 2).count === 1;
    if (unique) {
      clues -= 1;
      rowLeft[row] -= 1;
      colLeft[col] -= 1;
      boxLeft[box] -= 1;
    } else {
      puzzle[index] = backup;
    }
  }

  return { difficulty, givens: puzzle, solution };
}

export function isSudokuSolved(
  givens: number[],
  entries: Map<number, { digit: number }>,
  solution: number[]
): boolean {
  for (let i = 0; i < 81; i += 1) {
    const value = givens[i] || entries.get(i)?.digit || 0;
    if (value !== solution[i]) return false;
  }
  return true;
}
