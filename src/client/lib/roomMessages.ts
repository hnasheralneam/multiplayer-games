import type { ErrorCode, ServerMessage } from '../../shared/types';
import { removeCursor, retainCursors, setCursor, syncCursorPlayers } from './cursors';
import { pushReaction } from './reactions';
import { createSoundTrack } from './sound';
import type { RoomAction } from './roomReducer';

export interface MessageContext {
  dispatch: (action: RoomAction) => void;
  schedule: (fn: () => void, ms: number) => void;
  toast: (message: string) => void;
  saveToken: (token: string) => void;
  isJoined: () => boolean;

  onFatal: () => void;

  onWelcome?: () => void;
}

export function createMessageHandler(ctx: MessageContext): (message: ServerMessage) => void {
  let recentSeq = 0;
  let staleSeq = 0;
  const soundTrack = createSoundTrack(ctx.schedule);

  return function handleMessage(message: ServerMessage): void {
    soundTrack(message);
    switch (message.t) {
      case 'welcome': {
        if (message.token) ctx.saveToken(message.token);
        ctx.onWelcome?.();
        ctx.dispatch({
          type: 'welcome',
          room: message.room,
          you: message.you,
          offset: message.serverNow - Date.now(),
          notice: message.notice
        });
        syncCursorPlayers(message.room.players);
        retainCursors(message.room.players.map((player) => player.id));
        break;
      }
      case 'room': {
        ctx.dispatch({
          type: 'room',
          room: message.room,
          offset: message.serverNow - Date.now()
        });
        syncCursorPlayers(message.room.players);
        retainCursors(message.room.players.map((player) => player.id));
        break;
      }
      case 'cells': {
        recentSeq += 1;
        const seq = recentSeq;
        ctx.dispatch({ type: 'cells', cells: message.cells, by: message.by, seq });
        ctx.schedule(() => ctx.dispatch({ type: 'recentClear', seq }), 650);
        break;
      }
      case 'flag':
        ctx.dispatch({ type: 'flag', i: message.i, on: message.on, by: message.by });
        break;
      case 'flags':
        ctx.dispatch({
          type: 'flags',
          flags: message.flags.map((flag) => ({ i: flag.i, on: flag.on, by: flag.by }))
        });
        break;
      case 'life':
        ctx.dispatch({ type: 'life', lives: message.lives, by: message.by, i: message.i });
        break;
      case 'stale': {
        staleSeq += 1;
        const seq = staleSeq;
        ctx.dispatch({ type: 'stale', i: message.i, seq });
        ctx.schedule(() => ctx.dispatch({ type: 'staleClear', seq }), 360);
        break;
      }
      case 'sudokuCell': {
        recentSeq += 1;
        const seq = recentSeq;
        ctx.dispatch({
          type: 'sudokuCell',
          i: message.i,
          digit: message.digit,
          by: message.by,
          wrong: message.wrong,
          seq
        });
        ctx.schedule(() => ctx.dispatch({ type: 'sudokuRecentClear', seq }), 550);
        break;
      }
      case 'cursor':
        if (message.leave || message.x < 0 || message.y < 0) {
          removeCursor(message.id);
        } else {
          setCursor({ id: message.id, x: message.x, y: message.y });
        }
        break;
      case 'solitaireMove':
        ctx.dispatch({
          type: 'solitaireMove',
          moves: message.moves,
          totalMoves: message.totalMoves,
          passes: message.passes,
          canUndo: message.canUndo,
          faceDown: message.faceDown
        });
        break;
      case 'mahjongMatch':
        ctx.dispatch({ type: 'mahjongMatch', a: message.a, b: message.b });
        break;
      case 'mahjongSelect':
        ctx.dispatch({ type: 'mahjongSelect', by: message.by, i: message.i });
        break;
      case 'mahjongShuffle':
        ctx.dispatch({ type: 'mahjongShuffle', tiles: message.tiles, shuffles: message.shuffles });
        break;
      case 'wordsearchClaim': {
        recentSeq += 1;
        const seq = recentSeq;
        ctx.dispatch({
          type: 'wordsearchClaim',
          wordsearch: message.wordsearch,
          by: message.by,
          word: message.word,
          points: message.points,
          streak: message.streak,
          seq
        });
        ctx.schedule(() => ctx.dispatch({ type: 'wordsearchFeedbackClear', seq }), 1800);
        break;
      }
      case 'wordsearchLockout':
        ctx.dispatch({
          type: 'wordsearchLockout',
          by: message.by,
          lockoutUntil: message.lockoutUntil
        });
        break;
      case 'memoryState':
        ctx.dispatch({ type: 'memoryState', memory: message.memory });
        break;
      case 'reaction':
        pushReaction(message.by, message.emoji);
        break;
      case 'closed':
        ctx.dispatch({ type: 'fatal', code: 'closed', message: message.message });
        ctx.onFatal();
        break;
      case 'error': {
        const errorCode: ErrorCode = message.code;
        if (errorCode === 'not_found' || errorCode === 'replaced' || errorCode === 'kicked') {
          ctx.dispatch({ type: 'fatal', code: errorCode, message: message.message });
          ctx.onFatal();
          break;
        }
        if (errorCode === 'closed') {
          ctx.dispatch({ type: 'fatal', code: errorCode, message: message.message });
          ctx.onFatal();
          break;
        }
        if (!ctx.isJoined() && (errorCode === 'full' || errorCode === 'rate_limited')) {
          ctx.dispatch({ type: 'joinError', code: errorCode, message: message.message });
          break;
        }
        ctx.toast(message.message);
        break;
      }
      default:
        break;
    }
  };
}
