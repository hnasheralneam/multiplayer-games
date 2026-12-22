import type { MahjongLayout } from './mahjong';
import type { MemoryLeaderboardEntry, MemoryPresetId, MemoryPublicState } from './memory';
import type {
  WordSearchLeaderboardEntry,
  WordSearchMode,
  WordSearchPresetId,
  WordSearchPublicState
} from './wordsearch';

export type { MahjongLayout, MemoryPresetId, WordSearchMode, WordSearchPresetId };

export const CODE_ALPHABET = '23456789BCDFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 4;

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;
export const AVATARS = ['🦦', '🐈', '🦊', '🐸', '🐙', '🦄', '🐝', '🦖'] as const;
export type Avatar = (typeof AVATARS)[number];

export const PLAYER_COLORS = [
  '#ff7a59',
  '#2dd4bf',
  '#818cf8',
  '#fbbf24',
  '#f472b6',
  '#4ade80',
  '#38bdf8',
  '#c084fc'
] as const;

export const PRESETS = {
  cozy: { label: 'Cozy', width: 9, height: 9, mines: 10, hint: 'A quick warm-up' },
  classic: { label: 'Classic', width: 16, height: 16, mines: 40, hint: 'The real thing' },
  big: { label: 'Big', width: 30, height: 16, mines: 99, hint: 'For a full table' }
} as const;

export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];
export const BOARD_SHAPES = ['square', 'hex'] as const;
export type BoardShape = (typeof BOARD_SHAPES)[number];
export const LIVES_OPTIONS = [1, 2, 3, 5] as const;

export const SOLITAIRE_VARIANTS = ['klondike', 'freecell'] as const;
export type SolitaireVariant = (typeof SOLITAIRE_VARIANTS)[number];

export const GAME_KINDS = [
  'minesweeper',
  'sudoku',
  'klondike',
  'freecell',
  'mahjong',
  'wordsearch',
  'memory'
] as const;
export type GameKind = (typeof GAME_KINDS)[number];

export const GAME_META: Record<
  GameKind,
  { label: string; kicker: string; blurb: string; solo: boolean }
> = {
  minesweeper: {
    label: 'Minesweeper',
    kicker: 'Co-op',
    blurb: 'One shared minefield and two shared lives. Flag, chord, and clear it together.',
    solo: false
  },
  sudoku: {
    label: 'Sudoku',
    kicker: 'Co-op',
    blurb: 'One shared 9×9 grid. Wrong digits turn red and anyone can fix them.',
    solo: false
  },
  klondike: {
    label: 'Klondike',
    kicker: 'Solitaire',
    blurb: 'Classic draw-and-build solitaire. One table, everyone can move the cards.',
    solo: true
  },
  freecell: {
    label: 'FreeCell',
    kicker: 'Solitaire',
    blurb: 'Every card is face up and four cells are free. Plan the whole board.',
    solo: true
  },
  mahjong: {
    label: 'Mahjongg',
    kicker: 'Solitaire',
    blurb: 'One shared stack of tiles. Match free pairs and clear the board together.',
    solo: true
  },
  wordsearch: {
    label: 'Word Search',
    kicker: 'Versus',
    blurb: 'Race to spot hidden words first on one shared grid. Build streaks and claim them.',
    solo: true
  },
  memory: {
    label: 'Memory',
    kicker: 'Versus',
    blurb: 'No turns. Flip two cards at a time — misses stay up briefly before flipping back.',
    solo: true
  }
};

/** Everything a "Play alone" round tells the server. Deliberately has no identifiers. */
export type SoloReport =
  | { kind: 'started'; game: GameKind }
  | { kind: 'ended'; game: GameKind; result: 'won' | 'lost' | 'abandoned'; durationMs: number };

export const GAME_ORDER: GameKind[] = [...GAME_KINDS];

export function isGameKind(value: string): value is GameKind {
  return (GAME_KINDS as readonly string[]).includes(value);
}

export function isSolitaireVariant(value: GameKind): value is SolitaireVariant {
  return (SOLITAIRE_VARIANTS as readonly string[]).includes(value);
}

export const KLONDIKE_DRAW_OPTIONS = [1, 3] as const;
export type KlondikeDraw = (typeof KLONDIKE_DRAW_OPTIONS)[number];

export function isKlondikeDraw(value: number): value is KlondikeDraw {
  return (KLONDIKE_DRAW_OPTIONS as readonly number[]).includes(value);
}

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣'
};

export const RANK_LABELS = [
  '',
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K'
] as const;

export function cardSuitIndex(card: number): number {
  return Math.floor(card / 13);
}

export function cardSuit(card: number): Suit {
  return SUITS[cardSuitIndex(card)] ?? 'spades';
}

export function cardRank(card: number): number {
  return (card % 13) + 1;
}

export function isRedCard(card: number): boolean {
  const suit = cardSuit(card);
  return suit === 'hearts' || suit === 'diamonds';
}

export function cardLabel(card: number): string {
  return `${RANK_LABELS[cardRank(card)] ?? '?'}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

export type SolitaireZone = 'tableau' | 'foundation' | 'freecell';

export interface SolitaireSlot {
  zone: SolitaireZone;
  index: number;
}

export const SUDOKU_DIFFICULTIES = {
  easy: { label: 'Easy', clues: 45 },
  medium: { label: 'Medium', clues: 36 },
  hard: { label: 'Hard', clues: 30 },
  extra: { label: 'Extra Hard', clues: 26 }
} as const;
export type SudokuDifficulty = keyof typeof SUDOKU_DIFFICULTIES;
export const SUDOKU_DIFFICULTY_IDS = Object.keys(SUDOKU_DIFFICULTIES) as SudokuDifficulty[];

export function isSudokuDifficulty(value: string): value is SudokuDifficulty {
  return (SUDOKU_DIFFICULTY_IDS as string[]).includes(value);
}

export function isPreset(value: string): value is PresetId {
  return (PRESET_IDS as string[]).includes(value);
}

export function isBoardShape(value: string): value is BoardShape {
  return (BOARD_SHAPES as readonly string[]).includes(value);
}

export function isAvatar(value: string): value is Avatar {
  return (AVATARS as readonly string[]).includes(value);
}

export function normalizeCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (cleaned.length !== CODE_LENGTH) return null;
  for (const char of cleaned) {
    if (!CODE_ALPHABET.includes(char)) return null;
  }
  return cleaned;
}

export function extractCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segment = url.pathname.split('/').filter(Boolean).pop() ?? '';
      return normalizeCode(segment);
    } catch {
      return null;
    }
  }
  return normalizeCode(trimmed);
}

export function codeIsValid(code: string): boolean {
  return normalizeCode(code) === code;
}

export interface RoomSettings {
  game: GameKind;
  preset: PresetId;
  boardShape: BoardShape;
  width: number;
  height: number;
  mines: number;
  lives: number;
  maxPlayers: number;
  lateJoin: boolean;
  sudokuDifficulty: SudokuDifficulty;
  klondikeDraw: KlondikeDraw;
  mahjongLayout: MahjongLayout;
  wordSearchPreset: WordSearchPresetId;
  wordSearchMode: WordSearchMode;
  memoryPreset: MemoryPresetId;
  memoryRevealMs: number;
}

export const REACTIONS = ['😂', '🔥', '👏', '😱', '💀', '🎉'] as const;
export type Reaction = (typeof REACTIONS)[number];

export type RoomStatus = 'lobby' | 'countdown' | 'playing' | 'results';

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: Avatar;
  color: string;
  isHost: boolean;
  connected: boolean;
  joinedAt: number;
  /** Running score across every round in this room. */
  points: number;
  /** What the last finished round added to it. */
  gained: number;
}

export interface PublicCell {
  i: number;
  n: number;
}

export interface PublicFlag {
  i: number;
  by: string;
}

export interface PublicRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  shape: BoardShape;
  width: number;
  height: number;
  mines: number;
  lives: number;
  revealed: PublicCell[];
  flags: PublicFlag[];
  firstClickDone: boolean;
}

export interface PlayerStats {
  playerId: string;
  name: string;
  avatar: Avatar;
  color: string;
  cells: number;
  flags: number;
  minesHit: number;
  share: number;
}

export interface RoundResult {
  game: 'minesweeper';
  shape?: BoardShape;
  result: 'won' | 'lost';
  endedAt: number;
  durationMs: number;
  livesLeft: number;
  startingLives: number;
  mines: number[];
  revealed: PublicCell[];
  flags: PublicFlag[];
  stats: PlayerStats[];
}

export interface PublicSudokuEntry {
  i: number;
  digit: number;
  by: string;
  wrong: boolean;
}

export interface PublicSudoku {
  id: string;
  startedAt: number;
  endedAt?: number;
  difficulty: SudokuDifficulty;
  givens: number[];
  entries: PublicSudokuEntry[];
}

export interface SudokuPlayerStats {
  playerId: string;
  name: string;
  avatar: Avatar;
  color: string;
  correct: number;
  wrong: number;
}

export interface SudokuResult {
  game: 'sudoku';
  result: 'won';
  endedAt: number;
  durationMs: number;
  difficulty: SudokuDifficulty;
  givens: number[];
  entries: PublicSudokuEntry[];
  solution: number[];
  stats: SudokuPlayerStats[];
}

export interface PublicSolitaire {
  id: string;
  startedAt: number;
  endedAt?: number;
  variant: SolitaireVariant;
  draw: KlondikeDraw;
  stock: number[];
  stockCount: number;
  waste: number[];
  foundations: number[][];
  tableau: number[][];
  faceDown: number[];
  freeCells: Array<number | null>;
  passes: number;
  moves: number;

  canUndo: boolean;
}

export interface SolitairePlayerStats {
  playerId: string;
  name: string;
  avatar: Avatar;
  color: string;
  moves: number;
}

export interface SolitaireResult {
  game: SolitaireVariant;
  result: 'won';
  endedAt: number;
  durationMs: number;
  variant: SolitaireVariant;
  draw: KlondikeDraw;
  moves: number;
  passes: number;
  stats: SolitairePlayerStats[];
}

export interface PublicMahjongSelection {
  i: number;
  by: string;
}

export interface PublicMahjong {
  id: string;
  startedAt: number;
  endedAt?: number;
  layout: MahjongLayout;

  tiles: number[];
  moves: number;
  shuffles: number;

  selections: PublicMahjongSelection[];
}

export interface MahjongPlayerStats {
  playerId: string;
  name: string;
  avatar: Avatar;
  color: string;
  matches: number;
}

export interface MahjongResult {
  game: 'mahjong';
  result: 'won';
  endedAt: number;
  durationMs: number;
  layout: MahjongLayout;
  moves: number;
  shuffles: number;
  stats: MahjongPlayerStats[];
}

export interface WordSearchPlayerStats extends WordSearchLeaderboardEntry {
  name: string;
  avatar: Avatar;
  color: string;
}

export interface WordSearchResult {
  game: 'wordsearch';
  result: 'won';
  endedAt: number;
  durationMs: number;
  preset: WordSearchPresetId;
  mode: WordSearchMode;
  themeLabel: string;
  totalWords: number;
  stats: WordSearchPlayerStats[];
}

export interface MemoryPlayerStats extends MemoryLeaderboardEntry {
  name: string;
  avatar: Avatar;
  color: string;
}

export interface MemoryResult {
  game: 'memory';
  result: 'won';
  endedAt: number;
  durationMs: number;
  preset: MemoryPresetId;
  totalPairs: number;
  revealMs: number;
  stats: MemoryPlayerStats[];
}

export type GameResult =
  | RoundResult
  | SudokuResult
  | SolitaireResult
  | MahjongResult
  | WordSearchResult
  | MemoryResult;

export interface PublicRoom {
  code: string;
  status: RoomStatus;
  hostId: string | null;
  settings: RoomSettings;
  players: PublicPlayer[];
  spectatorCount: number;
  createdAt: number;
  countdownEndsAt?: number;
  resultsEndsAt?: number;
  resumeAt?: number;
  paused?: boolean;
  pausedAt?: number;
  round?: PublicRound;
  sudoku?: PublicSudoku;
  solitaire?: PublicSolitaire;
  mahjong?: PublicMahjong;
  wordsearch?: WordSearchPublicState;
  memory?: MemoryPublicState;
  lastResult?: GameResult;
}

export interface You {
  id: string;
  name: string;
  avatar: Avatar;
  color: string;
  role: 'player' | 'spectator';
}

export type ErrorCode =
  | 'full'
  | 'not_found'
  | 'invalid_token'
  | 'settings_locked'
  | 'not_host'
  | 'bad_message'
  | 'rate_limited'
  | 'name_invalid'
  | 'replaced'
  | 'kicked'
  | 'closed'
  | 'resuming'
  | 'not_playing'
  | 'server_error';

export interface JoinMessage {
  t: 'join';
  code: string;
  name: string;
  avatar: Avatar;
  token?: string;
  spectate?: boolean;
}

export interface ProfileMessage {
  t: 'profile';
  name: string;
  avatar: Avatar;
}

export interface SettingsMessage {
  t: 'settings';
  game: GameKind;
  preset: PresetId;
  boardShape?: BoardShape;
  lives: number;
  maxPlayers: number;
  lateJoin: boolean;
  sudokuDifficulty: SudokuDifficulty;
  klondikeDraw: KlondikeDraw;
  mahjongLayout: MahjongLayout;
  wordSearchPreset?: WordSearchPresetId;
  wordSearchMode?: WordSearchMode;
  memoryPreset?: MemoryPresetId;
  memoryRevealMs?: number;
}

export interface StartMessage {
  t: 'start';
}

export interface RevealMessage {
  t: 'reveal';
  i: number;
}

export interface FlagMessageIn {
  t: 'flag';
  i: number;
}

export interface ChordMessage {
  t: 'chord';
  i: number;
}

export interface FlagChordMessage {
  t: 'flagChord';
  i: number;
}

export interface CursorMessageIn {
  t: 'cursor';
  x: number;
  y: number;
}

export interface LeaveMessage {
  t: 'leave';
}

export interface CloseRoomMessage {
  t: 'close';
}

export interface SudokuEntryMessage {
  t: 'sudoku';
  i: number;
  digit: number;
}

export interface SolitaireMessage {
  t: 'solitaire';
  action: 'draw' | 'recycle' | 'move' | 'auto' | 'undo';
  card?: number;
  to?: SolitaireSlot;
}

export interface MahjongMessage {
  t: 'mahjong';
  action: 'match' | 'shuffle' | 'select';

  a?: number;
  b?: number;

  i?: number | null;
}

export interface WordSearchClaimMessage {
  t: 'wordsearch';
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface MemoryFlipMessage {
  t: 'memory';
  index: number;
}

export interface ReactMessage {
  t: 'react';
  emoji: Reaction;
}

export interface ReturnLobbyMessage {
  t: 'lobby';
}

export type ClientMessage =
  | JoinMessage
  | ProfileMessage
  | SettingsMessage
  | StartMessage
  | RevealMessage
  | FlagMessageIn
  | ChordMessage
  | FlagChordMessage
  | CursorMessageIn
  | LeaveMessage
  | CloseRoomMessage
  | SudokuEntryMessage
  | SolitaireMessage
  | MahjongMessage
  | WordSearchClaimMessage
  | MemoryFlipMessage
  | ReactMessage
  | ReturnLobbyMessage;

export interface WelcomeMessage {
  t: 'welcome';
  room: PublicRoom;
  you: You;
  token?: string;
  serverNow: number;
  notice?: string;
}

export interface RoomMessage {
  t: 'room';
  room: PublicRoom;
  serverNow: number;
}

export interface CellsMessage {
  t: 'cells';
  cells: PublicCell[];
  by: string;
}

export interface FlagMessageOut {
  t: 'flag';
  i: number;
  on: boolean;
  by: string;
}

export interface FlagsMessage {
  t: 'flags';
  flags: Array<{ i: number; on: boolean; by: string }>;
}

export interface LifeMessage {
  t: 'life';
  lives: number;
  by: string;
  i: number;
}

export interface StaleMessage {
  t: 'stale';
  i: number;
}

export interface CursorMessageOut {
  t: 'cursor';
  id: string;
  x: number;
  y: number;
  leave?: boolean;
}

export interface SolitaireCardLocation {
  zone: 'stock' | 'waste' | 'tableau' | 'foundation' | 'freecell';
  index: number;
  position: number;
}

export interface SolitaireCardMove {
  card: number;
  from: SolitaireCardLocation;
  to: SolitaireCardLocation;
}

export interface SolitaireMoveMessage {
  t: 'solitaireMove';
  moves: SolitaireCardMove[];
  totalMoves: number;
  passes: number;

  canUndo: boolean;

  faceDown?: number[];
}

export interface MahjongMatchMessage {
  t: 'mahjongMatch';
  a: number;
  b: number;
}

export interface MahjongSelectMessage {
  t: 'mahjongSelect';
  by: string;
  i: number | null;
}

export interface MahjongShuffleMessage {
  t: 'mahjongShuffle';
  tiles: number[];
  shuffles: number;
}

export interface ErrorMessage {
  t: 'error';
  code: ErrorCode;
  message: string;
}

export interface SudokuCellMessage {
  t: 'sudokuCell';
  i: number;
  digit: number;
  by: string;
  wrong: boolean;
}

export interface WordSearchLockoutMessage {
  t: 'wordsearchLockout';
  by: string;
  lockoutUntil: number;
}

export interface WordSearchClaimOutMessage {
  t: 'wordsearchClaim';
  wordsearch: WordSearchPublicState;
  by: string;
  word: string;
  points: number;
  streak: number;
}

export interface MemoryStateMessage {
  t: 'memoryState';
  memory: MemoryPublicState;
}

export interface ReactionMessage {
  t: 'reaction';
  by: string;
  emoji: Reaction;
}

export interface ClosedMessage {
  t: 'closed';
  message: string;
}

export type ServerMessage =
  | WelcomeMessage
  | RoomMessage
  | CellsMessage
  | FlagMessageOut
  | FlagsMessage
  | LifeMessage
  | StaleMessage
  | CursorMessageOut
  | SolitaireMoveMessage
  | MahjongMatchMessage
  | MahjongSelectMessage
  | MahjongShuffleMessage
  | SudokuCellMessage
  | WordSearchClaimOutMessage
  | WordSearchLockoutMessage
  | MemoryStateMessage
  | ReactionMessage
  | ErrorMessage
  | ClosedMessage;

export interface PreviewResponse {
  room: PublicRoom;
  serverNow: number;
  secureContextHint?: string;
}
