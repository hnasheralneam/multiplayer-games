import { useCallback, useEffect, useState } from 'react';
import type { ClientMessage, PublicRoom, SolitaireSlot, You } from '../../shared/types';
import type { RoomState } from '../lib/roomReducer';
import { Game } from './Game';
import { MahjongGame } from './MahjongGame';
import { MemoryGame } from './MemoryGame';
import { SolitaireGame } from './SolitaireGame';
import { SudokuGame } from './SudokuGame';
import { WordSearchGame } from './WordSearchGame';

/** The end of a round stays on screen for a moment before the results replace it. */
export function useShowResults(room: PublicRoom | null): boolean {
  const [showResults, setShowResults] = useState(false);
  useEffect(() => {
    if (room?.status !== 'results') {
      setShowResults(false);
      return;
    }
    if (showResults) return;
    const timer = window.setTimeout(() => setShowResults(true), 1250);
    return () => window.clearTimeout(timer);
  }, [room?.status, room?.lastResult?.endedAt, showResults]);
  return showResults;
}

/** The board for whichever game is being played. */
export function GameTable({
  room,
  you,
  state,
  send,
  onEndGame
}: {
  room: PublicRoom;
  you: You;
  state: RoomState;
  send: (message: Exclude<ClientMessage, { t: 'join' }>) => void;
  onEndGame?: () => void;
}) {
  const isHost = room.hostId === you.id;
  const spectator = you.role === 'spectator';
  const sendReveal = useCallback((i: number) => send({ t: 'reveal', i }), [send]);
  const sendFlag = useCallback((i: number) => send({ t: 'flag', i }), [send]);
  const sendChord = useCallback((i: number) => send({ t: 'chord', i }), [send]);
  const sendFlagChord = useCallback((i: number) => send({ t: 'flagChord', i }), [send]);
  const sendCursor = useCallback((x: number, y: number) => send({ t: 'cursor', x, y }), [send]);
  const sendDraw = useCallback(() => send({ t: 'solitaire', action: 'draw' }), [send]);
  const sendRecycle = useCallback(() => send({ t: 'solitaire', action: 'recycle' }), [send]);
  const sendSolitaireMove = useCallback(
    (card: number, to: SolitaireSlot) => send({ t: 'solitaire', action: 'move', card, to }),
    [send]
  );
  const sendAuto = useCallback((card: number) => send({ t: 'solitaire', action: 'auto', card }), [send]);
  const sendUndo = useCallback(() => send({ t: 'solitaire', action: 'undo' }), [send]);
  const sendSudokuEntry = useCallback((i: number, digit: number) => send({ t: 'sudoku', i, digit }), [send]);
  const sendMahjongMatch = useCallback(
    (a: number, b: number) => send({ t: 'mahjong', action: 'match', a, b }),
    [send]
  );
  const sendMahjongShuffle = useCallback(() => send({ t: 'mahjong', action: 'shuffle' }), [send]);
  const sendMahjongSelect = useCallback(
    (i: number | null) => send({ t: 'mahjong', action: 'select', i }),
    [send]
  );

  return room.settings.game === 'sudoku' && room.sudoku ? (
    <SudokuGame
      room={room}
      you={you}
      connected={state.connection === 'open'}
      serverOffset={state.serverOffset}
      sudokuRecent={state.sudokuRecent}
      onEntry={sendSudokuEntry}
      onEndGame={onEndGame}
    />
  ) : room.solitaire ? (
    <SolitaireGame
      room={room}
      you={you}
      connected={state.connection === 'open'}
      serverOffset={state.serverOffset}
      onDraw={sendDraw}
      onRecycle={sendRecycle}
      onMove={sendSolitaireMove}
      onAuto={sendAuto}
      onUndo={sendUndo}
      onCursor={sendCursor}
      onEndGame={onEndGame}
    />
  ) : room.mahjong ? (
    <MahjongGame
      room={room}
      you={you}
      connected={state.connection === 'open'}
      serverOffset={state.serverOffset}
      onMatch={sendMahjongMatch}
      onShuffle={sendMahjongShuffle}
      onSelect={sendMahjongSelect}
      onCursor={sendCursor}
      onEndGame={onEndGame}
    />
  ) : room.wordsearch ? (
    <WordSearchGame
      state={room.wordsearch}
      players={Object.fromEntries(
        room.players.map((p) => [
          p.id,
          { id: p.id, name: p.name, avatar: p.avatar, color: p.color }
        ])
      )}
      meId={you.id}
      canPlay={!spectator && state.connection === 'open' && !room.paused}
      onClaim={(r1, c1, r2, c2) => send({ t: 'wordsearch', r1, c1, r2, c2 })}
      onEndGame={isHost ? onEndGame : undefined}
      onCursor={sendCursor}
      lockoutUntil={state.wordsearchLockouts[you.id] ?? null}
      serverOffset={state.serverOffset}
      pausedAt={room.pausedAt}
      feedback={
        state.wordsearchFeedback
          ? {
              kind: 'claim',
              text: `${room.players.find((p) => p.id === state.wordsearchFeedback?.by)?.name ?? 'Player'} found ${state.wordsearchFeedback.word} (+${state.wordsearchFeedback.points})`,
              at: state.wordsearchFeedback.seq
            }
          : null
      }
      resuming={Boolean(room.resumeAt && Date.now() + state.serverOffset < room.resumeAt)}
    />
  ) : room.memory ? (
    <MemoryGame
      memory={room.memory}
      players={room.players}
      you={you}
      hostId={room.hostId ?? ''}
      roomStatus={room.status}
      connected={state.connection === 'open'}
      serverOffset={state.serverOffset}
      pausedAt={room.pausedAt}
      resumeAt={room.resumeAt}
      onFlip={(index) => send({ t: 'memory', index })}
      onCursor={sendCursor}
      onEndGame={isHost ? onEndGame : undefined}
    />
  ) : (
    <Game
      room={room}
      you={you}
      connected={state.connection === 'open'}
      serverOffset={state.serverOffset}
      recent={state.recent}
      stale={state.stale}
      onReveal={sendReveal}
      onFlag={sendFlag}
      onChord={sendChord}
      onFlagChord={sendFlagChord}
      onCursor={sendCursor}
      onEndGame={onEndGame}
    />
  );
}
