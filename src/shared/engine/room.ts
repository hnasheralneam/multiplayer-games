import { hashToken, newId, newToken, randInt } from './crypto';
import type { Client } from './client';
import type {
  TelemetryCloseReason,
  TelemetryEvent,
  TelemetryLeaveReason,
  TelemetryScore,
  TelemetrySink
} from './telemetry';

export { hashToken, newToken } from './crypto';
import {
  AVATARS,
  GAME_KINDS,
  KLONDIKE_DRAW_OPTIONS,
  LIVES_OPTIONS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  PRESETS,
  SUDOKU_DIFFICULTY_IDS,
  isBoardShape,
  isSolitaireVariant,
  type Avatar,
  type BoardShape,
  type ClientMessage,
  type ErrorCode,
  type GameKind,
  type GameResult,
  type JoinMessage,
  type MahjongPlayerStats,
  type MahjongResult,
  type MemoryPlayerStats,
  type MemoryResult,
  type PlayerStats,
  type PublicCell,
  type PublicFlag,
  type PublicMahjong,
  type PublicRoom,
  type PublicRound,
  type PublicSolitaire,
  type PublicSudoku,
  type PublicSudokuEntry,
  type Reaction,
  type RoomSettings,
  type RoomStatus,
  type RoundResult,
  type ServerMessage,
  type SolitairePlayerStats,
  type SolitaireResult,
  type SudokuDifficulty,
  type SudokuPlayerStats,
  type SudokuResult,
  type WordSearchPlayerStats,
  type WordSearchResult,
  type You
} from '../types';
import { randomName } from '../names';
import { isMahjongLayout, isTileFree } from '../mahjong';
import {
  mineAccounted,
  neighbors,
  placeMines,
  revealFrom,
  safeCellsRevealed,
  totalSafeCells
} from './board';
import { roundPoints } from './party';
import { generateSudoku, isSudokuSolved } from './sudoku';
import {
  autoMove,
  autoPlaySafe,
  dealSolitaire,
  diffSolitaire,
  drawStock,
  playMove,
  recycleWaste,
  solitaireWon,
  type SolitaireState
} from './solitaire';
import {
  dealMahjong,
  mahjongWon,
  playMatch,
  shuffleRemaining,
  type MahjongState
} from './mahjong';
import {
  MEMORY_REVEAL_MS,
  MEMORY_REVEAL_OPTIONS,
  isMemoryPresetId,
  type MemoryState
} from '../memory';
import {
  createMemory,
  ensureMemoryPlayer,
  flipMemoryCard,
  getMemoryLeaderboard,
  getNextMemoryExpiry,
  settleExpiredMemoryFlips,
  toPublicMemory
} from './memory';
import {
  isWordSearchMode,
  isWordSearchPresetId,
  type WordSearchState
} from '../wordsearch';
import {
  claimWord,
  createWordSearch,
  getWordSearchLeaderboard,
  toPublicWordSearch
} from './wordsearch';

const HOST_MIGRATION_MS = 60_000;
const LOBBY_SEAT_TTL_MS = 90_000;
const PLAYING_SEAT_TTL_MS = 5 * 60_000;
const COUNTDOWN_MS = 3_000;
const RESUME_MS = 2_000;
const ACTION_COOLDOWN_MS = 55;
const CURSOR_COOLDOWN_MS = 25;
const SELECT_COOLDOWN_MS = 35;

const META_COOLDOWN_MS = 250;
const REACTION_COOLDOWN_MS = 200;
const MAX_REMEMBERED_SCORES = 64;
const ROOM_TTL_MS = 24 * 60 * 60_000;
const RESULTS_RETURN_MS = 12_000;
const SUDOKU_ACTION_COOLDOWN_MS = 35;
const SOLITAIRE_HISTORY_LIMIT = 200;

function snapshotSolitaire(state: SolitaireState): SolitaireState {
  return {
    variant: state.variant,
    draw: state.draw,
    stock: [...state.stock],
    waste: [...state.waste],
    foundations: state.foundations.map((pile) => [...pile]),
    tableau: state.tableau.map((column) => [...column]),
    faceDown: [...state.faceDown],
    freeCells: [...state.freeCells],
    passes: state.passes
  };
}

interface Player {
  id: string;
  name: string;
  avatar: Avatar;
  color: string;
  tokenHash: string;
  client: Client | null;
  connected: boolean;
  joinedAt: number;

  leftAt?: number;
  removeAt?: number;
  lastActionAt: number;

  lastFlagAt: number;
  lastCursorAt: number;
  lastSelectAt: number;

  lastProfileAt: number;
  lastSettingsAt: number;
  lastReactionAt: number;

  points: number;
  gained: number;
}

interface RoundStats {
  cells: number;
  minesHit: number;
}

interface SudokuStats {
  correct: number;
  wrong: number;
}

interface SudokuRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  difficulty: SudokuDifficulty;
  givens: number[];
  solution: number[];
  entries: Map<number, { digit: number; by: string; wrong: boolean }>;
  stats: Map<string, SudokuStats>;
}

interface SolitaireRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  state: SolitaireState;
  moves: number;
  stats: Map<string, number>;

  history: Array<{ by: string; state: SolitaireState }>;
}

interface MahjongRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  state: MahjongState;
  moves: number;
  stats: Map<string, number>;
  selections: Map<string, number>;
}

interface WordSearchRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  state: WordSearchState;
}

interface MemoryRound {
  id: string;
  startedAt: number;
  endedAt?: number;
  state: MemoryState;
}

interface Round {
  id: string;
  seed: number;
  startedAt: number;
  endedAt?: number;
  shape: BoardShape;
  width: number;
  height: number;
  mines: number;
  lives: number;
  startingLives: number;
  minesSet: Set<number> | null;
  revealed: Map<number, number>;
  flags: Map<number, string>;
  firstClickDone: boolean;
  stats: Map<string, RoundStats>;
}

export function defaultSettings(): RoomSettings {
  const preset = PRESETS.classic;
  return {
    game: 'minesweeper',
    preset: 'classic',
    boardShape: 'square',
    width: preset.width,
    height: preset.height,
    mines: preset.mines,
    lives: 2,
    maxPlayers: 8,
    lateJoin: true,
    sudokuDifficulty: 'medium',
    klondikeDraw: 1,
    mahjongLayout: 'turtle',
    wordSearchPreset: 'classic',
    wordSearchMode: 'list',
    memoryPreset: 'classic',
    memoryRevealMs: MEMORY_REVEAL_MS
  };
}

export function sanitizeName(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>&]/g, '')
    .replace(/[^\p{L}\p{N} '._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

function ratio(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function resultScores(result: GameResult): TelemetryScore[] {
  switch (result.game) {
    case 'minesweeper':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: {
          cells: stat.cells,
          flags: stat.flags,
          minesHit: stat.minesHit,
          share: ratio(stat.share)
        }
      }));
    case 'sudoku':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: { correct: stat.correct, wrong: stat.wrong }
      }));
    case 'klondike':
    case 'freecell':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: { moves: stat.moves }
      }));
    case 'mahjong':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: { matches: stat.matches }
      }));
    case 'wordsearch':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: {
          score: stat.score,
          wordsFound: stat.wordsFound,
          bestStreak: stat.bestStreak
        }
      }));
    case 'memory':
      return result.stats.map((stat) => ({
        playerId: stat.playerId,
        name: stat.name,
        score: {
          score: stat.score,
          matches: stat.matches,
          attempts: stat.attempts
        }
      }));
  }
}

function roundDetails(settings: RoomSettings): Record<string, string | number> {
  switch (settings.game) {
    case 'sudoku':
      return { difficulty: settings.sudokuDifficulty };
    case 'klondike':
    case 'freecell':
      return { variant: settings.game, draw: settings.klondikeDraw };
    case 'mahjong':
      return { layout: settings.mahjongLayout };
    case 'wordsearch':
      return { preset: settings.wordSearchPreset, mode: settings.wordSearchMode };
    case 'memory':
      return { preset: settings.memoryPreset, revealMs: settings.memoryRevealMs };
    default:
      return {
        preset: settings.preset,
        shape: settings.boardShape,
        width: settings.width,
        height: settings.height,
        mines: settings.mines,
        lives: settings.lives
      };
  }
}

export class Room {
  readonly code: string;

  readonly id: string;
  readonly createdAt: number;
  settings: RoomSettings;
  status: RoomStatus = 'lobby';
  hostId: string | null = null;
  players = new Map<string, Player>();
  spectators = new Map<string, Client>();
  round: Round | null = null;
  sudoku: SudokuRound | null = null;
  solitaire: SolitaireRound | null = null;
  mahjong: MahjongRound | null = null;
  wordsearch: WordSearchRound | null = null;
  memory: MemoryRound | null = null;
  lastResult: GameResult | null = null;
  countdownEndsAt?: number;
  resultsEndsAt?: number;
  resumeAt?: number;
  pausedAt?: number;
  lastActivity: number;

  /** Scores of people whose seat is gone, by token, so coming back restores them. */
  private readonly formerPoints = new Map<string, number>();

  private pendingHostHash: string | null;
  private hostTimer?: ReturnType<typeof setTimeout>;
  private countdownTimer?: ReturnType<typeof setTimeout>;
  private resultsTimer?: ReturnType<typeof setTimeout>;
  private memoryTimer?: ReturnType<typeof setTimeout>;
  private onDestroy: (code: string) => void;
  private destroyed = false;

  constructor(
    code: string,
    settings: RoomSettings,
    pendingHostHash: string | null,
    onDestroy: (code: string) => void,
    opts: { solo?: boolean; telemetry?: TelemetrySink; telemetryId?: string } = {}
  ) {
    this.code = code;
    this.id = opts.telemetryId ?? newId();
    this.settings = settings;
    this.pendingHostHash = pendingHostHash;
    this.onDestroy = onDestroy;
    this.telemetry = opts.telemetry;
    this.solo = Boolean(opts.solo);
    this.createdAt = Date.now();
    this.lastActivity = this.createdAt;
    this.trace({ t: 'room_created', roomId: this.id, code, at: this.createdAt, settings });
  }

  private readonly solo: boolean;

  private readonly telemetry: TelemetrySink | undefined;

  private trace(event: TelemetryEvent): void {
    this.telemetry?.emit(event);
  }

  private touch(): void {
    this.lastActivity = Date.now();
  }

  connectedPlayers(): number {
    let count = 0;
    for (const player of this.players.values()) {
      if (player.connected) count += 1;
    }
    return count;
  }

  private sortedPlayers(): Player[] {
    return [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private hostPlayer(): Player | undefined {
    return this.hostId ? this.players.get(this.hostId) : undefined;
  }

  private playerFor(client: Client): Player | undefined {
    return client.playerId ? this.players.get(client.playerId) : undefined;
  }

  private isHost(client: Client): boolean {
    return Boolean(client.playerId && client.playerId === this.hostId);
  }

  toPublic(includeResult = true): PublicRoom {
    const players = this.sortedPlayers().map((player) => ({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      color: player.color,
      isHost: player.id === this.hostId,
      connected: player.connected,
      joinedAt: player.joinedAt,
      points: player.points,
      gained: player.gained
    }));

    let round: PublicRound | undefined;
    if (this.round) {
      const revealed: PublicCell[] = [...this.round.revealed.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([i, n]) => ({ i, n }));
      const flags: PublicFlag[] = [...this.round.flags.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([i, by]) => ({ i, by }));
      round = {
        id: this.round.id,
        startedAt: this.round.startedAt,
        endedAt: this.round.endedAt,
        shape: this.round.shape,
        width: this.round.width,
        height: this.round.height,
        mines: this.round.mines,
        lives: this.round.lives,
        revealed,
        flags,
        firstClickDone: this.round.firstClickDone
      };
    }

    let sudoku: PublicSudoku | undefined;
    if (this.sudoku) {
      const entries: PublicSudokuEntry[] = [...this.sudoku.entries.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([i, entry]) => ({ i, digit: entry.digit, by: entry.by, wrong: entry.wrong }));
      sudoku = {
        id: this.sudoku.id,
        startedAt: this.sudoku.startedAt,
        endedAt: this.sudoku.endedAt,
        difficulty: this.sudoku.difficulty,
        givens: [...this.sudoku.givens],
        entries
      };
    }

    let solitaire: PublicSolitaire | undefined;
    if (this.solitaire) {
      const state = this.solitaire.state;
      solitaire = {
        id: this.solitaire.id,
        startedAt: this.solitaire.startedAt,
        endedAt: this.solitaire.endedAt,
        variant: state.variant,
        draw: state.draw,
        stock: [...state.stock],
        stockCount: state.stock.length,
        waste: [...state.waste],
        foundations: state.foundations.map((pile) => [...pile]),
        tableau: state.tableau.map((column) => [...column]),
        faceDown: [...state.faceDown],
        freeCells: [...state.freeCells],
        passes: state.passes,
        moves: this.solitaire.moves,
        canUndo: this.solitaire.history.length > 0
      };
    }

    let mahjong: PublicMahjong | undefined;
    if (this.mahjong) {
      mahjong = {
        id: this.mahjong.id,
        startedAt: this.mahjong.startedAt,
        endedAt: this.mahjong.endedAt,
        layout: this.mahjong.state.layout,
        tiles: [...this.mahjong.state.tiles],
        moves: this.mahjong.moves,
        shuffles: this.mahjong.state.shuffles,
        selections: [...this.mahjong.selections.entries()]
          .sort((a, b) => a[1] - b[1])
          .map(([by, i]) => ({ by, i }))
      };
    }

    return {
      code: this.code,
      status: this.status,
      hostId: this.hostId,

      settings: { ...this.settings },
      players,
      spectatorCount: this.spectators.size,
      createdAt: this.createdAt,
      countdownEndsAt: this.countdownEndsAt,
      resultsEndsAt: this.resultsEndsAt,
      resumeAt: this.resumeAt,
      paused: Boolean(this.pausedAt),
      pausedAt: this.pausedAt,
      round,
      sudoku,
      solitaire,
      mahjong,
      wordsearch: this.wordsearch ? toPublicWordSearch(this.wordsearch.state) : undefined,
      memory: this.memory ? toPublicMemory(this.memory.state, Date.now()) : undefined,
      lastResult: includeResult ? this.lastResult ?? undefined : undefined
    };
  }

  private send(client: Client, message: ServerMessage): void {
    client.send(message);
  }

  private error(client: Client, code: ErrorCode, message: string): void {
    this.send(client, { t: 'error', code, message });
  }

  private broadcast(message: ServerMessage, except?: Client): void {

    let text: string | undefined;
    const deliver = (client: Client): void => {
      if (typeof client.sendText === 'function') {
        text ??= JSON.stringify(message);
        client.sendText(text);
      } else {
        client.send(message);
      }
    };
    for (const player of this.players.values()) {
      if (player.client && player.client !== except) deliver(player.client);
    }
    for (const spectator of this.spectators.values()) {
      if (spectator !== except) deliver(spectator);
    }
  }

  private broadcastRoom(except?: Client, includeResult = false): void {
    this.broadcast(
      { t: 'room', room: this.toPublic(includeResult), serverNow: Date.now() },
      except
    );
  }

  private sendWelcome(client: Client, player: Player | null, token?: string, notice?: string): void {
    const you: You = player
      ? {
          id: player.id,
          name: player.name,
          avatar: player.avatar,
          color: player.color,
          role: 'player'
        }
      : {
          id: client.id,
          name: 'Watcher',
          avatar: AVATARS[0],
          color: '#8b95a7',
          role: 'spectator'
        };
    client.send({
      t: 'welcome',
      room: this.toPublic(),
      you,
      token,
      serverNow: Date.now(),
      notice
    });
  }

  private uniqueName(raw: string, exceptId?: string): string {
    const base = sanitizeName(raw) || randomName();
    const taken = new Set(
      [...this.players.values()]
        .filter((player) => player.id !== exceptId)
        .map((player) => player.name.toLowerCase())
    );
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; n < 100; n += 1) {
      const suffix = ` ${n}`;
      const candidate = `${base.slice(0, 16 - suffix.length)}${suffix}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return base.slice(0, 12) + randInt(10, 99);
  }

  private colorForSeat(): string {
    const used = new Set([...this.players.values()].map((player) => player.color));
    return PLAYER_COLORS.find((color) => !used.has(color)) ?? PLAYER_COLORS[this.players.size % PLAYER_COLORS.length];
  }

  handleJoin(client: Client, message: JoinMessage): void {
    if (client.roomCode && client.roomCode !== this.code) {
      this.error(client, 'server_error', 'You are already in another room.');
      return;
    }

    const token = message.token?.trim() || null;
    const tokenHash = token ? hashToken(token) : null;
    const existing = tokenHash
      ? [...this.players.values()].find((player) => player.tokenHash === tokenHash)
      : undefined;

    if (existing) {
      if (existing.client && existing.client.id !== client.id) {
        existing.client.send({
          t: 'error',
          code: 'replaced',
          message: 'You opened this room in another tab.'
        });
        existing.client.close(4001, 'replaced');
      }
      client.roomCode = this.code;
      client.playerId = existing.id;
      client.role = 'player';
      this.markSpectatorLeft(client);
      existing.client = client;
      existing.connected = true;
      existing.removeAt = undefined;

      if (this.pendingHostHash && tokenHash === this.pendingHostHash) {
        this.hostId = existing.id;
        this.pendingHostHash = null;
      }
      if (this.hostId === existing.id) {
        if (this.hostTimer) clearTimeout(this.hostTimer);
        this.hostTimer = undefined;
      }

      this.resumeIfPaused();
      this.sendWelcome(client, existing);
      this.broadcastRoom(client);
      this.touch();
      this.trace({
        t: 'presence',
        roomId: this.id,
        playerId: existing.id,
        kind: 'reconnect',
        at: Date.now()
      });
      return;
    }

    const seated = this.playerFor(client);
    if (seated) {
      client.roomCode = this.code;
      client.playerId = seated.id;
      client.role = 'player';
      this.markSpectatorLeft(client);
      seated.client = client;
      seated.connected = true;
      seated.removeAt = undefined;

      this.resumeIfPaused();
      this.sendWelcome(client, seated);
      this.broadcastRoom(client);
      this.touch();
      this.trace({
        t: 'presence',
        roomId: this.id,
        playerId: seated.id,
        kind: 'reconnect',
        at: Date.now()
      });
      return;
    }

    if (message.spectate) {
      this.addSpectator(client);
      return;
    }

    if (this.status === 'playing' && !this.settings.lateJoin) {
      this.addSpectator(client, 'This round is already going. You are watching.');
      return;
    }

    if (this.players.size >= this.settings.maxPlayers) {
      this.error(client, 'full', `This room is full (${this.settings.maxPlayers}/${this.settings.maxPlayers}).`);
      return;
    }

    if (this.hostId && !this.players.has(this.hostId)) {
      this.hostId = null;
    }

    const isPendingHost = Boolean(
      token && tokenHash && this.pendingHostHash && tokenHash === this.pendingHostHash
    );
    const playerToken = isPendingHost && token ? token : newToken();
    const playerTokenHash = isPendingHost && tokenHash ? tokenHash : hashToken(playerToken);
    const player: Player = {
      id: newId(),
      name: this.uniqueName(message.name ?? ''),
      avatar: (message.avatar && (AVATARS as readonly string[]).includes(message.avatar)
        ? message.avatar
        : AVATARS[randInt(0, AVATARS.length)]) as Avatar,
      color: this.colorForSeat(),
      tokenHash: playerTokenHash,
      client,
      connected: true,
      joinedAt: Date.now(),
      lastActionAt: 0,
      lastFlagAt: 0,
      lastCursorAt: 0,
      lastSelectAt: 0,
      lastProfileAt: 0,
      lastSettingsAt: 0,
      lastReactionAt: 0,
      points: this.reclaimPoints(tokenHash),
      gained: 0
    };

    this.players.set(player.id, player);
    this.markSpectatorLeft(client);
    client.roomCode = this.code;
    client.playerId = player.id;
    client.role = 'player';

    if (!this.hostId) {
      if (isPendingHost && this.pendingHostHash === playerTokenHash) {
        this.hostId = player.id;
        this.pendingHostHash = null;
      } else if (!this.pendingHostHash) {
        this.hostId = player.id;
      } else {

        this.hostId = player.id;
        this.pendingHostHash = null;
      }
    }

    if (this.round && this.status === 'playing') {
      this.round.stats.set(player.id, { cells: 0, minesHit: 0 });
    } else if (this.sudoku && this.status === 'playing') {
      this.sudoku.stats.set(player.id, { correct: 0, wrong: 0 });
    } else if (this.solitaire && this.status === 'playing') {
      this.solitaire.stats.set(player.id, 0);
    } else if (this.mahjong && this.status === 'playing') {
      this.mahjong.stats.set(player.id, 0);
    } else if (this.memory && this.status === 'playing') {
      ensureMemoryPlayer(this.memory.state, player.id);
    }

    this.trace({
      t: 'player_joined',
      roomId: this.id,
      playerId: player.id,
      name: player.name,
      avatar: player.avatar,
      role: 'player',
      isHost: this.hostId === player.id,
      at: player.joinedAt
    });

    this.resumeIfPaused();
    this.sendWelcome(client, player, playerToken);
    this.broadcastRoom(client);
    this.touch();
  }

  private addSpectator(client: Client, notice?: string): void {
    this.spectators.set(client.id, client);
    client.roomCode = this.code;
    client.playerId = undefined;
    client.role = 'spectator';
    this.trace({
      t: 'player_joined',
      roomId: this.id,
      playerId: client.id,
      name: 'Watcher',
      avatar: AVATARS[0],
      role: 'spectator',
      isHost: false,
      at: Date.now()
    });
    this.sendWelcome(client, null, undefined, notice);
    this.broadcastRoom(client);
    this.touch();
  }

  handleMessage(client: Client, message: ClientMessage): void {
    if (message.t === 'join') {
      this.handleJoin(client, message);
      return;
    }
    if (message.t === 'leave') {
      this.handleLeave(client);
      return;
    }
    if (client.roomCode !== this.code) {
      this.error(client, 'server_error', 'Join a room first.');
      return;
    }
    if (message.t === 'cursor') {
      this.handleCursor(client, message.x, message.y);
      return;
    }
    if (client.role !== 'player') {
      this.error(client, 'not_playing', 'Spectators cannot do that.');
      return;
    }
    switch (message.t) {
      case 'profile':
        this.handleProfile(client, message.name, message.avatar);
        break;
      case 'settings':
        this.handleSettings(client, message);
        break;
      case 'start':
        this.handleStart(client);
        break;
      case 'reveal':
        this.handleReveal(client, message.i);
        break;
      case 'flag':
        this.handleFlag(client, message.i);
        break;
      case 'chord':
        this.handleChord(client, message.i);
        break;
      case 'flagChord':
        this.handleFlagChord(client, message.i);
        break;
      case 'sudoku':
        this.handleSudokuEntry(client, message.i, message.digit);
        break;
      case 'solitaire':
        this.handleSolitaireAction(client, message);
        break;
      case 'mahjong':
        this.handleMahjongAction(client, message);
        break;
      case 'wordsearch':
        this.handleWordSearchClaim(client, message);
        break;
      case 'memory':
        this.handleMemoryFlip(client, message);
        break;
      case 'react':
        this.handleReact(client, message.emoji);
        break;
      case 'lobby':
        this.handleReturnLobby(client);
        break;
      case 'close':
        this.handleClose(client);
        break;
      default:
        break;
    }
  }

  private handleReact(client: Client, emoji: Reaction): void {
    const player = this.playerFor(client);
    if (!player) return;
    const now = Date.now();
    if (now - player.lastReactionAt < REACTION_COOLDOWN_MS) return;
    player.lastReactionAt = now;
    this.broadcast({ t: 'reaction', by: player.id, emoji });
  }

  private rememberPoints(player: Player): void {
    if (player.points === 0) return;
    this.formerPoints.set(player.tokenHash, player.points);
    if (this.formerPoints.size > MAX_REMEMBERED_SCORES) {
      const oldest = this.formerPoints.keys().next();
      if (!oldest.done) this.formerPoints.delete(oldest.value);
    }
  }

  private reclaimPoints(tokenHash: string | null): number {
    if (!tokenHash) return 0;
    const points = this.formerPoints.get(tokenHash) ?? 0;
    this.formerPoints.delete(tokenHash);
    return points;
  }

  private awardPoints(): void {
    // A score only means something against someone else.
    const earned =
      this.lastResult && this.players.size > 1
        ? roundPoints(this.lastResult)
        : new Map<string, number>();
    for (const player of this.players.values()) {
      player.gained = earned.get(player.id) ?? 0;
      player.points += player.gained;
    }
  }

  private handleProfile(client: Client, name: string, avatar: string): void {
    const player = this.playerFor(client);
    if (!player) return;
    if (this.status !== 'lobby' && this.status !== 'results') {
      this.error(client, 'settings_locked', 'Names can change between rounds.');
      return;
    }
    const now = Date.now();
    if (now - player.lastProfileAt < META_COOLDOWN_MS) return;
    player.lastProfileAt = now;
    const clean = this.uniqueName(name, player.id);
    player.name = clean;
    if ((AVATARS as readonly string[]).includes(avatar)) player.avatar = avatar as Avatar;
    this.touch();
    this.broadcastRoom();
  }

  private handleSettings(client: Client, message: Extract<ClientMessage, { t: 'settings' }>): void {
    if (!this.isHost(client)) {
      this.error(client, 'not_host', 'Only the host can change the board.');
      return;
    }
    if (this.status !== 'lobby' && this.status !== 'results') {
      this.error(client, 'settings_locked', 'Finish this round before changing the board.');
      return;
    }
    if (!(LIVES_OPTIONS as readonly number[]).includes(message.lives)) {
      this.error(client, 'bad_message', 'That life count is not supported.');
      return;
    }
    if (message.maxPlayers < this.players.size) {
      this.error(client, 'bad_message', 'There are already that many players in the room.');
      return;
    }
    if (!(GAME_KINDS as readonly string[]).includes(message.game)) {
      this.error(client, 'bad_message', 'That game is not on the table.');
      return;
    }
    if (!(SUDOKU_DIFFICULTY_IDS as string[]).includes(message.sudokuDifficulty)) {
      this.error(client, 'bad_message', 'That Sudoku difficulty is not supported.');
      return;
    }
    if (!(KLONDIKE_DRAW_OPTIONS as readonly number[]).includes(message.klondikeDraw)) {
      this.error(client, 'bad_message', 'That Klondike draw is not supported.');
      return;
    }
    if (!isMahjongLayout(message.mahjongLayout)) {
      this.error(client, 'bad_message', 'That Mahjongg layout is not supported.');
      return;
    }
    const preset = PRESETS[message.preset];
    if (!preset) {
      this.error(client, 'bad_message', 'That board does not exist.');
      return;
    }
    const boardShape = message.boardShape ?? this.settings.boardShape;
    if (!isBoardShape(boardShape)) {
      this.error(client, 'bad_message', 'That board shape is not supported.');
      return;
    }

    const player = this.playerFor(client);
    if (player) {
      const now = Date.now();
      if (now - player.lastSettingsAt < META_COOLDOWN_MS) return;
      player.lastSettingsAt = now;
    }
    const wordSearchPreset = message.wordSearchPreset ?? this.settings.wordSearchPreset;
    const wordSearchMode = message.wordSearchMode ?? this.settings.wordSearchMode;
    const memoryPreset = message.memoryPreset ?? this.settings.memoryPreset;
    const memoryRevealMs = message.memoryRevealMs ?? this.settings.memoryRevealMs;
    if (!isWordSearchPresetId(wordSearchPreset)) {
      this.error(client, 'bad_message', 'That Word Search size is not supported.');
      return;
    }
    if (!isWordSearchMode(wordSearchMode)) {
      this.error(client, 'bad_message', 'That Word Search mode is not supported.');
      return;
    }
    if (!isMemoryPresetId(memoryPreset)) {
      this.error(client, 'bad_message', 'That Memory size is not supported.');
      return;
    }
    if (!(MEMORY_REVEAL_OPTIONS as readonly number[]).includes(memoryRevealMs)) {
      this.error(client, 'bad_message', 'That Memory reveal time is not supported.');
      return;
    }
    this.settings = {
      game: message.game,
      preset: message.preset,
      boardShape,
      width: preset.width,
      height: preset.height,
      mines: preset.mines,
      lives: message.lives,
      maxPlayers: Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, message.maxPlayers)),
      lateJoin: message.lateJoin,
      sudokuDifficulty: message.sudokuDifficulty,
      klondikeDraw: message.klondikeDraw,
      mahjongLayout: message.mahjongLayout,
      wordSearchPreset,
      wordSearchMode,
      memoryPreset,
      memoryRevealMs
    };
    this.touch();
    this.broadcastRoom();
  }

  private handleStart(client: Client): void {
    if (!this.isHost(client)) {
      this.error(client, 'not_host', 'Only the host can start.');
      return;
    }
    if (this.status !== 'lobby') {
      this.error(client, 'bad_message', 'Return to the lobby before starting another game.');
      return;
    }
    if (this.connectedPlayers() === 0) {
      this.error(client, 'bad_message', 'Nobody is connected.');
      return;
    }
    if (this.settings.maxPlayers === 2 && this.connectedPlayers() < 2) {
      this.error(client, 'bad_message', 'A two-seat room needs both players.');
      return;
    }
    if (this.solo) {
      this.status = 'countdown';
      this.beginRound();
      return;
    }
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    this.resultsTimer = undefined;
    this.resultsEndsAt = undefined;
    this.status = 'countdown';
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.touch();
    this.broadcastRoom();
    this.countdownTimer = setTimeout(() => this.beginRound(), COUNTDOWN_MS);
  }

  private beginRound(): void {
    for (const player of this.players.values()) player.gained = 0;
    this.countdownTimer = undefined;
    if (this.status !== 'countdown') return;
    if (this.connectedPlayers() === 0) {
      this.cancelCountdown();
      return;
    }
    const now = Date.now();
    if (this.settings.game === 'sudoku') {
      const puzzle = generateSudoku(this.settings.sudokuDifficulty);
      this.sudoku = {
        id: newId(),
        startedAt: now,
        difficulty: this.settings.sudokuDifficulty,
        givens: puzzle.givens,
        solution: puzzle.solution,
        entries: new Map(),
        stats: new Map(
          [...this.players.keys()].map((id) => [id, { correct: 0, wrong: 0 }] as const)
        )
      };
      this.round = null;
      this.solitaire = null;
      this.mahjong = null;
      this.wordsearch = null;
      this.memory = null;
    } else if (isSolitaireVariant(this.settings.game)) {
      this.solitaire = {
        id: newId(),
        startedAt: now,
        state: dealSolitaire(
          this.settings.game,
          randInt(0, 2 ** 31 - 1),
          this.settings.klondikeDraw
        ),
        moves: 0,
        stats: new Map([...this.players.keys()].map((id) => [id, 0] as const)),
        history: []
      };
      this.round = null;
      this.sudoku = null;
      this.mahjong = null;
      this.wordsearch = null;
      this.memory = null;
    } else if (this.settings.game === 'mahjong') {
      this.mahjong = {
        id: newId(),
        startedAt: now,
        state: dealMahjong(this.settings.mahjongLayout, randInt(0, 2 ** 31 - 1)),
        moves: 0,
        stats: new Map([...this.players.keys()].map((id) => [id, 0] as const)),
        selections: new Map()
      };
      this.round = null;
      this.sudoku = null;
      this.solitaire = null;
      this.wordsearch = null;
      this.memory = null;
    } else if (this.settings.game === 'wordsearch') {
      const wsId = newId();
      this.wordsearch = {
        id: wsId,
        startedAt: now,
        state: createWordSearch({
          id: wsId,
          preset: this.settings.wordSearchPreset,
          mode: this.settings.wordSearchMode,
          seed: randInt(0, 2 ** 31 - 1),
          now
        })
      };
      this.round = null;
      this.sudoku = null;
      this.solitaire = null;
      this.mahjong = null;
      this.memory = null;
    } else if (this.settings.game === 'memory') {
      const memId = newId();
      const memState = createMemory({
        preset: this.settings.memoryPreset,
        revealMs: this.settings.memoryRevealMs,
        seed: randInt(0, 2 ** 31 - 1),
        now
      });
      for (const id of this.players.keys()) {
        ensureMemoryPlayer(memState, id);
      }
      this.memory = {
        id: memId,
        startedAt: now,
        state: memState
      };
      this.round = null;
      this.sudoku = null;
      this.solitaire = null;
      this.mahjong = null;
      this.wordsearch = null;
    } else {
      const { width, height, mines, lives, boardShape } = this.settings;
      this.round = {
        id: newId(),
        seed: randInt(0, 2 ** 31 - 1),
        startedAt: now,
        shape: boardShape,
        width,
        height,
        mines,
        lives,
        startingLives: lives,
        minesSet: null,
        revealed: new Map(),
        flags: new Map(),
        firstClickDone: false,
        stats: new Map(
          [...this.players.keys()].map((id) => [id, { cells: 0, minesHit: 0 }] as const)
        )
      };
      this.sudoku = null;
      this.solitaire = null;
      this.mahjong = null;
      this.wordsearch = null;
      this.memory = null;
    }
    this.clearMemoryTimer();
    this.status = 'playing';
    this.lastResult = null;
    this.countdownEndsAt = undefined;
    this.resultsEndsAt = undefined;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    this.resultsTimer = undefined;
    const active =
      this.round ?? this.sudoku ?? this.solitaire ?? this.mahjong ?? this.wordsearch ?? this.memory;
    if (active) {
      this.trace({
        t: 'round_started',
        roomId: this.id,
        roundId: active.id,
        game: this.settings.game,
        at: active.startedAt,
        playerCount: this.players.size,
        settings: this.settings,
        details: roundDetails(this.settings)
      });
    }
    this.touch();
    this.broadcastRoom();
  }

  cancelCountdown(): void {
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    this.countdownTimer = undefined;
    if (this.status !== 'countdown') return;
    this.status = 'lobby';
    this.countdownEndsAt = undefined;
    this.broadcastRoom();
  }

  private resumeIfPaused(): void {
    if (!this.pausedAt || this.status !== 'playing') return;
    const active = this.round ?? this.sudoku ?? this.solitaire ?? this.mahjong;
    if (!active) return;
    const now = Date.now();
    active.startedAt += Math.max(0, now - this.pausedAt);
    this.pausedAt = undefined;
    this.resumeAt = now + RESUME_MS;
  }

  private activeRound(): Round | null {
    return this.status === 'playing' ? this.round : null;
  }

  private handleReveal(client: Client, i: number): void {
    const player = this.playerFor(client);
    const round = this.activeRound();
    if (!player || !round) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) {
      this.error(client, 'resuming', 'The board is resuming.');
      return;
    }
    if (now - player.lastActionAt < ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;
    if (!Number.isInteger(i) || i < 0 || i >= round.width * round.height) return;
    if (round.revealed.has(i)) {
      this.send(client, { t: 'stale', i });
      return;
    }
    if (round.flags.has(i)) {
      this.send(client, { t: 'stale', i });
      return;
    }

    if (!round.firstClickDone) {
      const exclude = new Set<number>([i, ...neighbors(i, round.width, round.height, round.shape)]);
      round.minesSet = placeMines(round.width, round.height, round.mines, round.seed, exclude);
      round.firstClickDone = true;
    }
    if (!round.minesSet) return;

    const outcome = revealFrom(
      {
        width: round.width,
        height: round.height,
        shape: round.shape,
        mines: round.minesSet,
        revealed: round.revealed,
        flags: round.flags
      },
      i
    );
    if (outcome.cells.length === 0) return;

    const stats = round.stats.get(player.id);
    if (stats) {
      stats.cells += outcome.cells.filter((cell) => cell.n >= 0).length;
      stats.minesHit += outcome.mineHits;
    }

    this.broadcast({ t: 'cells', cells: outcome.cells, by: player.id });
    this.touch();

    if (outcome.mineHits > 0) {
      round.lives = Math.max(0, round.lives - outcome.mineHits);
      this.broadcast({ t: 'life', lives: round.lives, by: player.id, i });
      if (round.lives <= 0) {
        this.endRound('lost');
        return;
      }
    }

    if (
      safeCellsRevealed({
        width: round.width,
        height: round.height,
        mines: round.minesSet,
        revealed: round.revealed,
        flags: round.flags
      }) === totalSafeCells(round.width, round.height, round.mines)
    ) {
      this.endRound('won');
      return;
    }
  }

  private handleFlag(client: Client, i: number): void {
    const player = this.playerFor(client);
    const round = this.activeRound();
    if (!player || !round) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;

    if (now - player.lastFlagAt < 10) return;
    player.lastFlagAt = now;
    if (!Number.isInteger(i) || i < 0 || i >= round.width * round.height) return;
    if (round.revealed.has(i)) {
      this.send(client, { t: 'stale', i });
      return;
    }
    const wasFlagged = round.flags.has(i);
    if (wasFlagged) {
      round.flags.delete(i);
    } else {
      round.flags.set(i, player.id);
    }
    this.touch();
    this.broadcast({ t: 'flag', i, on: !wasFlagged, by: player.id });
  }

  private handleChord(client: Client, i: number): void {
    const player = this.playerFor(client);
    const round = this.activeRound();
    if (!player || !round || !round.minesSet) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;
    if (now - player.lastActionAt < ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;
    if (!Number.isInteger(i) || i < 0 || i >= round.width * round.height) return;
    const n = round.revealed.get(i);
    if (n === undefined || n <= 0) return;
    const around = neighbors(i, round.width, round.height, round.shape);
    const accounted = around.filter((index) => mineAccounted(index, round.revealed, round.flags)).length;
    if (accounted !== n) return;

    const cells: PublicCell[] = [];
    let mineHits = 0;
    for (const index of around) {
      if (round.revealed.has(index) || round.flags.has(index)) continue;
      const outcome = revealFrom(
        {
          width: round.width,
          height: round.height,
          shape: round.shape,
          mines: round.minesSet,
          revealed: round.revealed,
          flags: round.flags
        },
        index
      );
      cells.push(...outcome.cells);
      mineHits += outcome.mineHits;
    }
    if (cells.length === 0) return;

    const stats = round.stats.get(player.id);
    if (stats) {
      stats.cells += cells.filter((cell) => cell.n >= 0).length;
      stats.minesHit += mineHits;
    }

    cells.sort((a, b) => a.i - b.i);
    this.broadcast({ t: 'cells', cells, by: player.id });
    this.touch();

    if (mineHits > 0) {
      round.lives = Math.max(0, round.lives - mineHits);
      const firstMine = cells.find((cell) => cell.n === -1);
      this.broadcast({ t: 'life', lives: round.lives, by: player.id, i: firstMine?.i ?? i });
      if (round.lives <= 0) {
        this.endRound('lost');
        return;
      }
    }

    if (
      safeCellsRevealed({
        width: round.width,
        height: round.height,
        mines: round.minesSet,
        revealed: round.revealed,
        flags: round.flags
      }) === totalSafeCells(round.width, round.height, round.mines)
    ) {
      this.endRound('won');
      return;
    }
  }

  private handleFlagChord(client: Client, i: number): void {
    const player = this.playerFor(client);
    const round = this.activeRound();
    if (!player || !round || !round.minesSet) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;
    if (now - player.lastActionAt < ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;
    if (!Number.isInteger(i) || i < 0 || i >= round.width * round.height) return;
    const n = round.revealed.get(i);
    if (n === undefined) return;
    const around = neighbors(i, round.width, round.height, round.shape);
    const accounted = around.filter((index) => mineAccounted(index, round.revealed, round.flags)).length;
    const hidden = around.filter((index) => !round.revealed.has(index) && !round.flags.has(index));
    if (hidden.length === 0 || n - accounted !== hidden.length) return;

    const flags: Array<{ i: number; on: boolean; by: string }> = [];
    for (const index of hidden) {
      round.flags.set(index, player.id);
      flags.push({ i: index, on: true, by: player.id });
    }

    this.broadcast({ t: 'flags', flags });
    this.touch();
  }

  private endRound(result: 'won' | 'lost'): void {
    const round = this.round;
    if (!round || this.status !== 'playing') return;
    const now = Date.now();
    round.endedAt = now;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.countdownEndsAt = undefined;
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    this.countdownTimer = undefined;

    const safeTotal = totalSafeCells(round.width, round.height, round.mines);

    const flagCounts = new Map<string, number>();
    for (const owner of round.flags.values()) {
      flagCounts.set(owner, (flagCounts.get(owner) ?? 0) + 1);
    }
    const stats: PlayerStats[] = this.sortedPlayers()
      .map((player) => {
        const stat = round.stats.get(player.id) ?? { cells: 0, minesHit: 0 };
        const flags = flagCounts.get(player.id) ?? 0;
        return {
          playerId: player.id,
          name: player.name,
          avatar: player.avatar,
          color: player.color,
          cells: stat.cells,
          flags,
          minesHit: stat.minesHit,
          share: safeTotal > 0 ? stat.cells / safeTotal : 0
        };
      })
      .sort((a, b) => b.cells - a.cells);

    this.status = 'results';
    this.sudoku = null;
    this.solitaire = null;
    this.mahjong = null;
    this.lastResult = {
      game: 'minesweeper',
      shape: round.shape,
      result,
      endedAt: now,
      durationMs: now - round.startedAt,
      livesLeft: round.lives,
      startingLives: round.startingLives,
      mines: [...(round.minesSet ?? [])].sort((a, b) => a - b),
      revealed: [...round.revealed.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([i, n]) => ({ i, n })),
      flags: [...round.flags.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([i, by]) => ({ i, by })),
      stats
    };
    this.finishRound(round);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private handleSudokuEntry(client: Client, i: number, digit: number): void {
    const player = this.playerFor(client);
    const sudoku =
      this.status === 'playing' && this.settings.game === 'sudoku' ? this.sudoku : null;
    if (!player || !sudoku) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;
    if (now - player.lastActionAt < SUDOKU_ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;
    if (!Number.isInteger(i) || i < 0 || i >= 81) return;
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) return;
    if (sudoku.givens[i] !== 0) return;

    if (digit === 0) {
      const existing = sudoku.entries.get(i);
      if (!existing) return;

      if (!existing.wrong) return;

      const stats = sudoku.stats.get(existing.by);
      if (stats) stats.wrong -= 1;
      if (!sudoku.entries.delete(i)) return;
      this.broadcast({ t: 'sudokuCell', i, digit: 0, by: player.id, wrong: false });
      this.touch();
      return;
    }

    const existing = sudoku.entries.get(i);
    if (existing) {

      if (!existing.wrong) return;
      const oldStats = sudoku.stats.get(existing.by);
      if (oldStats) oldStats.wrong -= 1;
    }
    const wrong = sudoku.solution[i] !== digit;
    sudoku.entries.set(i, { digit, by: player.id, wrong });
    const stats = sudoku.stats.get(player.id);
    if (stats) {
      if (wrong) stats.wrong += 1;
      else stats.correct += 1;
    }

    this.broadcast({ t: 'sudokuCell', i, digit, by: player.id, wrong });
    this.touch();

    if (isSudokuSolved(sudoku.givens, sudoku.entries, sudoku.solution)) {
      this.endSudoku();
    }
  }

  private endSudoku(): void {
    const sudoku = this.sudoku;
    if (!sudoku || this.status !== 'playing') return;
    const now = Date.now();
    sudoku.endedAt = now;
    this.status = 'results';
    this.round = null;
    this.solitaire = null;
    this.mahjong = null;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.countdownEndsAt = undefined;

    const stats: SudokuPlayerStats[] = this.sortedPlayers()
      .map((player) => {
        const stat = sudoku.stats.get(player.id) ?? { correct: 0, wrong: 0 };
        return {
          playerId: player.id,
          name: player.name,
          avatar: player.avatar,
          color: player.color,
          correct: stat.correct,
          wrong: stat.wrong
        };
      })
      .sort((a, b) => b.correct - a.correct);

    const entries: PublicSudokuEntry[] = [...sudoku.entries.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([i, entry]) => ({
        i,
        digit: entry.digit,
        by: entry.by,
        wrong: entry.wrong
      }));

    this.lastResult = {
      game: 'sudoku',
      result: 'won',
      endedAt: now,
      durationMs: now - sudoku.startedAt,
      difficulty: sudoku.difficulty,
      givens: sudoku.givens,
      entries,
      solution: sudoku.solution,
      stats
    };
    this.finishRound(sudoku);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private handleSolitaireAction(
    client: Client,
    message: Extract<ClientMessage, { t: 'solitaire' }>
  ): void {
    const player = this.playerFor(client);
    const solitaire =
      this.status === 'playing' && isSolitaireVariant(this.settings.game) ? this.solitaire : null;
    if (!player || !solitaire) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;
    if (now - player.lastActionAt < SUDOKU_ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;

    if (message.action === 'undo') {
      const entry = solitaire.history.pop();
      if (!entry) return;

      const before = snapshotSolitaire(solitaire.state);
      solitaire.state = entry.state;
      solitaire.moves = Math.max(0, solitaire.moves - 1);
      solitaire.stats.set(entry.by, Math.max(0, (solitaire.stats.get(entry.by) ?? 0) - 1));
      this.touch();
      this.broadcast({
        t: 'solitaireMove',
        moves: diffSolitaire(before, solitaire.state),
        totalMoves: solitaire.moves,
        passes: solitaire.state.passes,
        canUndo: solitaire.history.length > 0,

        faceDown: [...solitaire.state.faceDown]
      });
      return;
    }

    const state = solitaire.state;
    const snapshot = snapshotSolitaire(state);

    let applied = false;
    switch (message.action) {
      case 'draw':
        applied = drawStock(solitaire.state);
        break;
      case 'recycle':
        applied = recycleWaste(solitaire.state);
        break;
      case 'move':
        if (message.card === undefined || !message.to) return;
        applied = playMove(solitaire.state, message.card, message.to);
        break;
      case 'auto':
        if (message.card === undefined) return;
        applied = autoMove(solitaire.state, message.card);
        break;
      default:
        return;
    }
    if (!applied) return;
    solitaire.history.push({ by: player.id, state: snapshot });
    if (solitaire.history.length > SOLITAIRE_HISTORY_LIMIT) solitaire.history.shift();

    autoPlaySafe(solitaire.state);
    solitaire.moves += 1;
    solitaire.stats.set(player.id, (solitaire.stats.get(player.id) ?? 0) + 1);
    this.touch();

    if (solitaireWon(solitaire.state)) {
      this.endSolitaire();
      return;
    }
    this.broadcast({
      t: 'solitaireMove',
      moves: diffSolitaire(snapshot, state),
      totalMoves: solitaire.moves,
      passes: state.passes,
      canUndo: solitaire.history.length > 0,

      faceDown: [...state.faceDown]
    });
  }

  private endSolitaire(): void {
    const solitaire = this.solitaire;
    if (!solitaire || this.status !== 'playing') return;
    const now = Date.now();
    solitaire.endedAt = now;
    this.status = 'results';
    this.round = null;
    this.sudoku = null;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.countdownEndsAt = undefined;

    const stats: SolitairePlayerStats[] = this.sortedPlayers()
      .map((player) => ({
        playerId: player.id,
        name: player.name,
        avatar: player.avatar,
        color: player.color,
        moves: solitaire.stats.get(player.id) ?? 0
      }))
      .sort((a, b) => b.moves - a.moves);

    this.lastResult = {
      game: solitaire.state.variant,
      result: 'won',
      endedAt: now,
      durationMs: now - solitaire.startedAt,
      variant: solitaire.state.variant,
      draw: solitaire.state.draw,
      moves: solitaire.moves,
      passes: solitaire.state.passes,
      stats
    } satisfies SolitaireResult;
    this.finishRound(solitaire);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private handleMahjongAction(
    client: Client,
    message: Extract<ClientMessage, { t: 'mahjong' }>
  ): void {
    const player = this.playerFor(client);
    const mahjong =
      this.status === 'playing' && this.settings.game === 'mahjong' ? this.mahjong : null;
    if (!player || !mahjong) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) return;
    if (message.action === 'select') {
      this.handleMahjongSelect(player, mahjong, message.i);
      return;
    }
    if (now - player.lastActionAt < SUDOKU_ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;

    const state = mahjong.state;
    if (message.action === 'shuffle') {

      if (!shuffleRemaining(state, randInt(0, 2 ** 31 - 1))) return;

      const hadSelections = [...mahjong.selections.keys()];
      mahjong.selections.clear();
      this.touch();
      this.broadcast({ t: 'mahjongShuffle', tiles: [...state.tiles], shuffles: state.shuffles });
      for (const by of hadSelections) {
        this.broadcast({ t: 'mahjongSelect', by, i: null });
      }
      return;
    }

    if (message.a === undefined || message.b === undefined) return;
    if (!playMatch(state, message.a, message.b)) return;

    for (const [playerId, selected] of mahjong.selections) {
      if (state.tiles[selected] < 0) mahjong.selections.delete(playerId);
    }

    mahjong.moves += 1;
    mahjong.stats.set(player.id, (mahjong.stats.get(player.id) ?? 0) + 1);
    this.touch();

    if (mahjongWon(state)) {
      this.endMahjong();
      return;
    }
    this.broadcast({ t: 'mahjongMatch', a: message.a, b: message.b });
  }

  private handleMahjongSelect(
    player: Player,
    mahjong: MahjongRound,
    i: number | null | undefined
  ): void {
    const now = Date.now();
    if (now - player.lastSelectAt < SELECT_COOLDOWN_MS) return;
    player.lastSelectAt = now;

    if (i === null || i === undefined) {
      if (!mahjong.selections.delete(player.id)) return;
      this.touch();
      this.broadcast({ t: 'mahjongSelect', by: player.id, i: null });
      return;
    }
    if (!Number.isInteger(i) || i < 0 || i >= mahjong.state.tiles.length) return;
    if (!isTileFree(mahjong.state.layout, mahjong.state.tiles, i)) return;
    if (mahjong.selections.get(player.id) === i) return;
    mahjong.selections.set(player.id, i);
    this.touch();
    this.broadcast({ t: 'mahjongSelect', by: player.id, i });
  }

  private endMahjong(): void {
    const mahjong = this.mahjong;
    if (!mahjong || this.status !== 'playing') return;
    const now = Date.now();
    mahjong.endedAt = now;
    this.status = 'results';
    this.round = null;
    this.sudoku = null;
    this.solitaire = null;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.countdownEndsAt = undefined;

    const stats: MahjongPlayerStats[] = this.sortedPlayers()
      .map((player) => ({
        playerId: player.id,
        name: player.name,
        avatar: player.avatar,
        color: player.color,
        matches: mahjong.stats.get(player.id) ?? 0
      }))
      .sort((a, b) => b.matches - a.matches);

    this.lastResult = {
      game: 'mahjong',
      result: 'won',
      endedAt: now,
      durationMs: now - mahjong.startedAt,
      layout: mahjong.state.layout,
      moves: mahjong.moves,
      shuffles: mahjong.state.shuffles,
      stats
    } satisfies MahjongResult;
    this.finishRound(mahjong);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private clearMemoryTimer(): void {
    if (this.memoryTimer) clearTimeout(this.memoryTimer);
    this.memoryTimer = undefined;
  }

  private scheduleMemoryExpiry(): void {
    this.clearMemoryTimer();
    const memory = this.memory;
    if (!memory || this.status !== 'playing') return;
    const next = getNextMemoryExpiry(memory.state);
    if (next === null) return;
    const delay = Math.max(0, next - Date.now());
    this.memoryTimer = setTimeout(() => {
      this.memoryTimer = undefined;
      if (!this.memory || this.status !== 'playing') return;
      const now = Date.now();
      const settled = settleExpiredMemoryFlips(this.memory.state, now);
      if (settled.length > 0) {
        this.broadcast({ t: 'memoryState', memory: toPublicMemory(this.memory.state, now) });
      }
      this.scheduleMemoryExpiry();
    }, delay);
  }

  private handleWordSearchClaim(
    client: Client,
    message: Extract<ClientMessage, { t: 'wordsearch' }>
  ): void {
    const player = this.playerFor(client);
    const wordsearch =
      this.status === 'playing' && this.settings.game === 'wordsearch' ? this.wordsearch : null;
    if (!player || !wordsearch) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) {
      this.error(client, 'resuming', 'The board is resuming.');
      return;
    }
    if (now - player.lastActionAt < ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;

    const result = claimWord(
      wordsearch.state,
      player.id,
      message.r1,
      message.c1,
      message.r2,
      message.c2,
      now
    );
    if (!result.ok) {
      if (result.reason === 'invalid') {
        this.touch();
        this.broadcast({
          t: 'wordsearchLockout',
          by: player.id,
          lockoutUntil: result.lockoutUntil
        });
      }
      return;
    }

    this.touch();
    if (result.finished) {
      this.endWordSearch();
      return;
    }
    this.broadcast({
      t: 'wordsearchClaim',
      wordsearch: toPublicWordSearch(wordsearch.state),
      by: player.id,
      word: result.word,
      points: result.points,
      streak: result.streak
    });
  }

  private endWordSearch(): void {
    const wordsearch = this.wordsearch;
    if (!wordsearch || this.status !== 'playing') return;
    const now = Date.now();
    wordsearch.endedAt = now;
    this.status = 'results';
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.wordsearch = null;
    const byId = new Map(this.sortedPlayers().map((p) => [p.id, p]));
    const stats: WordSearchPlayerStats[] = getWordSearchLeaderboard(wordsearch.state).map(
      (entry) => {
        const player = byId.get(entry.playerId);
        return {
          ...entry,
          name: player?.name ?? 'Player',
          avatar: player?.avatar ?? AVATARS[0],
          color: player?.color ?? PLAYER_COLORS[0]
        };
      }
    );
    this.lastResult = {
      game: 'wordsearch',
      result: 'won',
      endedAt: now,
      durationMs: now - wordsearch.startedAt,
      preset: wordsearch.state.preset,
      mode: wordsearch.state.mode,
      themeLabel: wordsearch.state.themeLabel,
      totalWords: wordsearch.state.words.length,
      stats
    } satisfies WordSearchResult;
    this.finishRound(wordsearch);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private handleMemoryFlip(
    client: Client,
    message: Extract<ClientMessage, { t: 'memory' }>
  ): void {
    const player = this.playerFor(client);
    const memory =
      this.status === 'playing' && this.settings.game === 'memory' ? this.memory : null;
    if (!player || !memory) return;
    const now = Date.now();
    if (this.resumeAt && now < this.resumeAt) {
      this.error(client, 'resuming', 'The board is resuming.');
      return;
    }
    if (now - player.lastActionAt < ACTION_COOLDOWN_MS) return;
    player.lastActionAt = now;

    const result = flipMemoryCard(memory.state, player.id, message.index, now);
    if (!result.ok) {
      this.scheduleMemoryExpiry();
      return;
    }

    this.touch();
    if (result.outcome === 'match' && result.finished) {
      this.clearMemoryTimer();
      this.endMemory();
      return;
    }
    this.broadcast({ t: 'memoryState', memory: toPublicMemory(memory.state, now) });
    this.scheduleMemoryExpiry();
  }

  private endMemory(): void {
    const memory = this.memory;
    if (!memory || this.status !== 'playing') return;
    const now = Date.now();
    memory.endedAt = now;
    this.clearMemoryTimer();
    this.status = 'results';
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.memory = null;
    const byId = new Map(this.sortedPlayers().map((p) => [p.id, p]));
    const stats: MemoryPlayerStats[] = getMemoryLeaderboard(memory.state).map((entry) => {
      const player = byId.get(entry.playerId);
      return {
        ...entry,
        name: player?.name ?? 'Player',
        avatar: player?.avatar ?? AVATARS[0],
        color: player?.color ?? PLAYER_COLORS[0]
      };
    });
    this.lastResult = {
      game: 'memory',
      result: 'won',
      endedAt: now,
      durationMs: now - memory.startedAt,
      preset: memory.state.preset,
      totalPairs: memory.state.pairs,
      revealMs: memory.state.revealMs,
      stats
    } satisfies MemoryResult;
    this.finishRound(memory);
    this.touch();
    this.broadcastRoom(undefined, true);
  }

  private finishRound(ended: { id: string; startedAt: number }): void {
    this.awardPoints();
    this.traceRoundEnd(ended.id, ended.startedAt);
    this.scheduleResultsReturn();
  }

  private traceRoundEnd(roundId: string, startedAt: number): void {
    const result = this.lastResult;
    if (!result) return;
    this.trace({
      t: 'round_ended',
      roomId: this.id,
      roundId,
      game: result.game,
      at: result.endedAt,
      startedAt,
      result: result.result,
      scores: resultScores(result)
    });
  }

  private traceAbandonedRound(): void {
    if (!this.telemetry || this.status !== 'playing') return;
    const now = Date.now();
    if (this.round) {
      const round = this.round;

      const flagCounts = new Map<string, number>();
      for (const owner of round.flags.values()) {
        flagCounts.set(owner, (flagCounts.get(owner) ?? 0) + 1);
      }
      this.trace({
        t: 'round_ended',
        roomId: this.id,
        roundId: round.id,
        game: 'minesweeper',
        at: now,
        startedAt: round.startedAt,
        result: 'abandoned',
        scores: this.sortedPlayers().map((player) => {
          const stat = round.stats.get(player.id) ?? { cells: 0, minesHit: 0 };
          const flags = flagCounts.get(player.id) ?? 0;
          return {
            playerId: player.id,
            name: player.name,
            score: { cells: stat.cells, flags, minesHit: stat.minesHit }
          };
        })
      });
      return;
    }
    if (this.sudoku) {
      const sudoku = this.sudoku;
      this.trace({
        t: 'round_ended',
        roomId: this.id,
        roundId: sudoku.id,
        game: 'sudoku',
        at: now,
        startedAt: sudoku.startedAt,
        result: 'abandoned',
        scores: this.sortedPlayers().map((player) => {
          const stat = sudoku.stats.get(player.id) ?? { correct: 0, wrong: 0 };
          return {
            playerId: player.id,
            name: player.name,
            score: { correct: stat.correct, wrong: stat.wrong }
          };
        })
      });
      return;
    }
    if (this.wordsearch) {
      const ws = this.wordsearch;
      this.trace({
        t: 'round_ended',
        roomId: this.id,
        roundId: ws.id,
        game: 'wordsearch',
        at: now,
        startedAt: ws.startedAt,
        result: 'abandoned',
        scores: getWordSearchLeaderboard(ws.state).map((entry) => ({
          playerId: entry.playerId,
          name: this.players.get(entry.playerId)?.name ?? 'Player',
          score: { score: entry.score, wordsFound: entry.wordsFound }
        }))
      });
      return;
    }
    if (this.memory) {
      const mem = this.memory;
      this.trace({
        t: 'round_ended',
        roomId: this.id,
        roundId: mem.id,
        game: 'memory',
        at: now,
        startedAt: mem.startedAt,
        result: 'abandoned',
        scores: getMemoryLeaderboard(mem.state).map((entry) => ({
          playerId: entry.playerId,
          name: this.players.get(entry.playerId)?.name ?? 'Player',
          score: { score: entry.score, matches: entry.matches }
        }))
      });
      return;
    }
    const solitaire = this.solitaire;
    const mahjong = this.mahjong;
    const shared = solitaire ?? mahjong;
    if (!shared) return;
    this.trace({
      t: 'round_ended',
      roomId: this.id,
      roundId: shared.id,
      game: solitaire ? solitaire.state.variant : 'mahjong',
      at: now,
      startedAt: shared.startedAt,
      result: 'abandoned',
      scores: this.sortedPlayers().map((player) => {
        const value = shared.stats.get(player.id) ?? 0;
        const score: Record<string, number> = solitaire ? { moves: value } : { matches: value };
        return { playerId: player.id, name: player.name, score };
      })
    });
  }

  private scheduleResultsReturn(): void {
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    this.resultsEndsAt = Date.now() + RESULTS_RETURN_MS;
    this.resultsTimer = setTimeout(() => {
      this.resultsTimer = undefined;
      if (this.status === 'results') this.transitionToLobby(true);
    }, RESULTS_RETURN_MS);
  }

  private handleReturnLobby(client: Client): void {
    if (!this.isHost(client)) {
      this.error(client, 'not_host', 'Only the host can call everyone back to the lobby.');
      return;
    }
    if (this.status === 'lobby') return;
    this.transitionToLobby(this.status === 'results');
  }

  private transitionToLobby(keepResult: boolean): void {
    this.traceAbandonedRound();
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    this.resultsTimer = undefined;
    this.countdownTimer = undefined;
    this.resultsEndsAt = undefined;
    this.countdownEndsAt = undefined;
    this.pausedAt = undefined;
    this.resumeAt = undefined;
    this.round = null;
    this.sudoku = null;
    this.solitaire = null;
    this.mahjong = null;
    this.wordsearch = null;
    this.memory = null;
    this.clearMemoryTimer();
    if (!keepResult) this.lastResult = null;
    this.status = 'lobby';
    this.touch();
    this.broadcastRoom();
  }

  private handleCursor(client: Client, x: number, y: number): void {
    const player = this.playerFor(client);
    if (!player || this.status !== 'playing') return;
    const now = Date.now();
    if (now - player.lastCursorAt < CURSOR_COOLDOWN_MS) return;
    player.lastCursorAt = now;
    if (x < 0 || y < 0) {
      this.broadcast({ t: 'cursor', id: player.id, x: -1, y: -1, leave: true }, client);
      return;
    }
    this.broadcast({ t: 'cursor', id: player.id, x, y }, client);
  }

  private handleLeave(client: Client): void {
    if (client.role === 'spectator') {
      this.markSpectatorLeft(client);
      this.broadcastRoom(client);
      this.touch();
      return;
    }
    const player = this.playerFor(client);
    if (player) {
      this.removePlayer(player, true);
      client.close(4000, 'left');
    }
  }

  private removePlayer(player: Player, explicit: boolean): void {
    const wasHost = player.id === this.hostId;
    this.players.delete(player.id);
    this.rememberPoints(player);
    this.markLeft(player, explicit ? 'left' : 'timed_out');
    this.mahjong?.selections.delete(player.id);
    if (wasHost) {
      if (this.hostTimer) clearTimeout(this.hostTimer);
      this.hostTimer = undefined;
    }
    if (this.connectedPlayers() === 0) {
      if (this.status === 'countdown') {
        this.cancelCountdown();
      } else if (this.status === 'playing') {
        this.pausedAt = this.pausedAt ?? Date.now();
      }
    }
    if (this.players.size === 0) {
      this.traceAbandonedRound();
      this.hostId = null;
      this.status = 'lobby';
      this.round = null;
      this.sudoku = null;
      this.solitaire = null;
      this.mahjong = null;
      this.wordsearch = null;
      this.memory = null;
      this.clearMemoryTimer();
      this.lastResult = null;
      this.pausedAt = undefined;
      this.resumeAt = undefined;
      this.countdownEndsAt = undefined;
      this.resultsEndsAt = undefined;
      if (this.countdownTimer) clearTimeout(this.countdownTimer);
      this.countdownTimer = undefined;
      if (this.resultsTimer) clearTimeout(this.resultsTimer);
      this.resultsTimer = undefined;
    } else if (wasHost) {
      this.promoteHost();
    }
    this.broadcastRoom();
    if (explicit) this.touch();
  }

  disconnect(client: Client): void {
    if (this.destroyed) return;
    if (client.role === 'spectator') {
      if (this.markSpectatorLeft(client)) this.broadcastRoom(client);
      return;
    }
    const player = this.players.get(client.playerId ?? '');
    if (!player || !player.client || player.client.id !== client.id) return;
    player.client = null;
    player.connected = false;
    player.removeAt = Date.now() + (this.status === 'playing' ? PLAYING_SEAT_TTL_MS : LOBBY_SEAT_TTL_MS);
    this.mahjong?.selections.delete(player.id);
    this.trace({ t: 'presence', roomId: this.id, playerId: player.id, kind: 'disconnect', at: Date.now() });

    this.broadcast({ t: 'cursor', id: player.id, x: -1, y: -1, leave: true }, client);
    if (player.id === this.hostId) this.scheduleHostMigration();
    if (this.connectedPlayers() === 0) {
      if (this.status === 'countdown') {
        this.cancelCountdown();
      } else if (this.status === 'playing' && !this.pausedAt) {
        this.pausedAt = Date.now();
      }
    }
    this.broadcastRoom(client);
  }

  private scheduleHostMigration(): void {
    if (this.hostTimer) clearTimeout(this.hostTimer);
    this.hostTimer = setTimeout(() => {
      this.hostTimer = undefined;
      const host = this.hostPlayer();
      if (host?.connected) return;
      this.promoteHost();
    }, HOST_MIGRATION_MS);
  }

  private promoteHost(): void {
    const connected = this.sortedPlayers().filter((player) => player.connected);
    const next = connected[0] ?? this.sortedPlayers()[0];
    if (!next) {
      this.hostId = null;
      return;
    }
    this.hostId = next.id;
    this.broadcastRoom();
  }

  private handleClose(client: Client): void {
    if (!this.isHost(client)) {
      this.error(client, 'not_host', 'Only the host can close the room.');
      return;
    }
    const host = this.hostPlayer();
    this.destroy(`${host?.name ?? 'The host'} closed the room.`, 'host_closed');
  }

  destroy(message: string, reason: TelemetryCloseReason = 'closed'): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.traceAbandonedRound();
    if (this.hostTimer) clearTimeout(this.hostTimer);
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    this.hostTimer = undefined;
    this.countdownTimer = undefined;
    this.resultsTimer = undefined;
    const now = Date.now();
    const left: TelemetryLeaveReason = reason === 'server_restart' ? 'server_restart' : 'room_closed';
    for (const player of this.players.values()) {
      this.markLeft(player, left, now);
      if (player.client) {
        player.client.send({ t: 'closed', message });
        player.client.close(4003, 'closed');
      }
    }
    for (const spectator of [...this.spectators.values()]) {
      this.markSpectatorLeft(spectator, left);
      spectator.send({ t: 'closed', message });
      spectator.close(4003, 'closed');
    }
    this.trace({
      t: 'room_closed',
      roomId: this.id,
      at: now,
      lastActivityAt: this.lastActivity,
      reason
    });
    this.spectators.clear();
    this.onDestroy(this.code);
  }

  private markLeft(player: Player, reason: TelemetryLeaveReason, at = Date.now()): void {
    if (player.leftAt) return;
    player.leftAt = at;
    this.trace({ t: 'player_left', roomId: this.id, playerId: player.id, at, reason });
  }

  private markSpectatorLeft(client: Client, reason: TelemetryLeaveReason = 'left'): boolean {
    if (!this.spectators.delete(client.id)) return false;
    this.trace({ t: 'player_left', roomId: this.id, playerId: client.id, at: Date.now(), reason });
    return true;
  }

  sweep(now: number): void {
    let removed = false;
    for (const player of [...this.players.values()]) {
      if (!player.connected && player.removeAt && player.removeAt <= now) {
        const wasHost = player.id === this.hostId;
        this.players.delete(player.id);
        this.rememberPoints(player);
        this.markLeft(player, 'timed_out', now);
        removed = true;
        if (wasHost) {
          if (this.hostTimer) clearTimeout(this.hostTimer);
          this.hostTimer = undefined;
          this.promoteHost();
        }
      }
    }
    if (removed) {
      if (this.players.size === 0) {
        this.traceAbandonedRound();
        this.hostId = null;
        this.status = 'lobby';
        this.round = null;
        this.sudoku = null;
        this.solitaire = null;
        this.mahjong = null;
        this.lastResult = null;
        this.pausedAt = undefined;
        this.resumeAt = undefined;
        this.countdownEndsAt = undefined;
        this.resultsEndsAt = undefined;
        if (this.resultsTimer) clearTimeout(this.resultsTimer);
        this.resultsTimer = undefined;
      }
      this.broadcastRoom();
    }
    if (this.connectedPlayers() === 0 && this.status === 'countdown') {
      this.cancelCountdown();
    }
    if (this.connectedPlayers() === 0 && this.status === 'playing' && !this.pausedAt) {
      this.pausedAt = now;
      this.broadcastRoom();
    }
  }

  isExpired(now: number): boolean {
    if (this.players.size > 0) {
      return now - this.createdAt > 7 * 24 * 60 * 60_000;
    }
    return now - this.lastActivity > ROOM_TTL_MS;
  }

  roomSummary(): { code: string; players: number; connected: number; status: RoomStatus } {
    return {
      code: this.code,
      players: this.players.size,
      connected: this.connectedPlayers(),
      status: this.status
    };
  }
}
