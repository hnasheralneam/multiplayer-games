import type { GameResult } from '../types';

const PLACE_POINTS = [3, 2, 1];
const TEAM_WIN_POINTS = 2;
const TOP_CONTRIBUTOR_BONUS = 1;

function rankedPoints(scores: Array<[string, number]>): Map<string, number> {
  const points = new Map<string, number>();
  for (const [id, score] of scores) {
    if (score <= 0) continue;
    // Ties share the better place.
    const ahead = scores.filter(([, other]) => other > score).length;
    if (ahead < PLACE_POINTS.length) points.set(id, PLACE_POINTS[ahead]);
  }
  return points;
}

function teamPoints(contributions: Array<[string, number]>, bonus: boolean): Map<string, number> {
  const helped = contributions.filter(([, amount]) => amount > 0);
  const best = Math.max(0, ...helped.map(([, amount]) => amount));
  return new Map(
    helped.map(([id, amount]) => [
      id,
      TEAM_WIN_POINTS + (bonus && helped.length > 1 && amount === best ? TOP_CONTRIBUTOR_BONUS : 0)
    ])
  );
}

/**
 * Points a finished round adds to the running score. Versus games pay 3/2/1 by
 * place. Co-op wins pay everyone who helped, plus one for the top contributor.
 */
export function roundPoints(result: GameResult): Map<string, number> {
  if (result.result !== 'won') return new Map();
  switch (result.game) {
    case 'wordsearch':
    case 'memory':
      return rankedPoints(result.stats.map((stat) => [stat.playerId, stat.score]));
    case 'minesweeper':
      return teamPoints(result.stats.map((stat) => [stat.playerId, stat.cells]), true);
    case 'sudoku':
      return teamPoints(result.stats.map((stat) => [stat.playerId, stat.correct]), true);
    case 'mahjong':
      return teamPoints(result.stats.map((stat) => [stat.playerId, stat.matches]), true);
    case 'klondike':
    case 'freecell':
      // No bonus: shuffling cards back and forth would win it.
      return teamPoints(result.stats.map((stat) => [stat.playerId, stat.moves]), false);
  }
}
