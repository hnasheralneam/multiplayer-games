import { z } from 'zod';
import { REACTIONS, type ClientMessage, type SoloReport } from '../shared/types';
import type { CreateInput } from './registry';

const gameEnum = z.enum([
  'minesweeper',
  'sudoku',
  'klondike',
  'freecell',
  'mahjong',
  'wordsearch',
  'memory'
]);

const settings = z.object({
  game: gameEnum,
  preset: z.enum(['cozy', 'classic', 'big']),
  boardShape: z.enum(['square', 'hex']).optional(),
  lives: z.number().int().min(1).max(5),
  maxPlayers: z.number().int().min(2).max(8),
  lateJoin: z.boolean(),
  sudokuDifficulty: z.enum(['easy', 'medium', 'hard', 'extra']),
  klondikeDraw: z.union([z.literal(1), z.literal(3)]),
  mahjongLayout: z.enum(['turtle', 'pyramid', 'cozy']),
  wordSearchPreset: z.enum(['cozy', 'classic', 'big']).optional(),
  wordSearchMode: z.enum(['list', 'hint']).optional(),
  memoryPreset: z.enum(['cozy', 'classic', 'large', 'huge', 'massive']).optional(),
  memoryRevealMs: z.union([z.literal(1500), z.literal(2500), z.literal(3500)]).optional()
});

const slot = z.object({
  zone: z.enum(['tableau', 'foundation', 'freecell']),
  index: z.number().int().min(0).max(7)
});

const join = z.object({
  t: z.literal('join'),
  code: z.string().min(1).max(200),
  name: z.string().max(80).optional(),
  avatar: z.string().max(16).optional(),
  token: z.string().max(200).optional(),
  spectate: z.boolean().optional()
});

const schema = z.discriminatedUnion('t', [
  join,
  z.object({ t: z.literal('profile'), name: z.string().max(80), avatar: z.string().max(16) }),
  z.object({ t: z.literal('settings') }).merge(settings),
  z.object({ t: z.literal('start') }),
  z.object({ t: z.literal('reveal'), i: z.number().int().nonnegative() }),
  z.object({ t: z.literal('flag'), i: z.number().int().nonnegative() }),
  z.object({ t: z.literal('chord'), i: z.number().int().nonnegative() }),
  z.object({ t: z.literal('flagChord'), i: z.number().int().nonnegative() }),
  z.object({
    t: z.literal('sudoku'),
    i: z.number().int().min(0).max(80),
    digit: z.number().int().min(0).max(9)
  }),
  z.object({
    t: z.literal('solitaire'),
    action: z.enum(['draw', 'recycle', 'move', 'auto', 'undo']),
    card: z.number().int().min(0).max(51).optional(),
    to: slot.optional()
  }),
  z.object({
    t: z.literal('mahjong'),
    action: z.enum(['match', 'shuffle', 'select']),
    a: z.number().int().min(0).max(143).optional(),
    b: z.number().int().min(0).max(143).optional(),
    i: z.number().int().min(0).max(143).nullable().optional()
  }),
  z.object({
    t: z.literal('wordsearch'),
    r1: z.number().int().min(0).max(20),
    c1: z.number().int().min(0).max(20),
    r2: z.number().int().min(0).max(20),
    c2: z.number().int().min(0).max(20)
  }),
  z.object({
    t: z.literal('memory'),
    index: z.number().int().min(0).max(120)
  }),
  z.object({ t: z.literal('react'), emoji: z.enum(REACTIONS) }),
  z.object({ t: z.literal('lobby') }),
  z.object({
    t: z.literal('cursor'),
    x: z.number().finite().min(-1).max(1),
    y: z.number().finite().min(-1).max(1)
  }),
  z.object({ t: z.literal('leave') }),
  z.object({ t: z.literal('close') })
]);

export function parseClientMessage(raw: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = schema.safeParse(value);
  if (!result.success) return null;
  return result.data as ClientMessage;
}

const soloReport = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('started'), game: gameEnum }),
  z.object({
    kind: z.literal('ended'),
    game: gameEnum,
    result: z.enum(['won', 'lost', 'abandoned']),
    durationMs: z.number().int().min(0).max(7 * 24 * 60 * 60 * 1000)
  })
]);

export function parseSoloReport(raw: unknown): SoloReport | null {
  const result = soloReport.safeParse(raw);
  return result.success ? result.data : null;
}

const createFields = {
  game: gameEnum,
  preset: z.enum(['cozy', 'classic', 'big']),
  boardShape: z.enum(['square', 'hex']),
  lives: z.number().int(),
  maxPlayers: z.number().int(),
  lateJoin: z.boolean(),
  klondikeDraw: z.union([z.literal(1), z.literal(3)]),
  mahjongLayout: z.enum(['turtle', 'pyramid', 'cozy']),
  wordSearchPreset: z.enum(['cozy', 'classic', 'big']),
  wordSearchMode: z.enum(['list', 'hint']),
  memoryPreset: z.enum(['cozy', 'classic', 'large', 'huge', 'massive']),
  memoryRevealMs: z.union([z.literal(1500), z.literal(2500), z.literal(3500)])
} as const;

export function parseCreateInput(raw: unknown): CreateInput {
  const source: Record<string, unknown> =
    raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const input: CreateInput = {};
  for (const key of Object.keys(createFields) as Array<keyof typeof createFields>) {
    const value = source[key];
    if (value === undefined) continue;
    const result = createFields[key].safeParse(value);
    if (result.success) {
      (input as Record<string, unknown>)[key] = result.data;
    }
  }
  return input;
}
