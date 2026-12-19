import { memo, type CSSProperties } from 'react';
import { GAME_META, isSolitaireVariant, type PublicRoom, type You } from '../../shared/types';
import { MAHJONG_LAYOUTS, mahjongTileTotal } from '../../shared/mahjong';
import { MEMORY_PRESETS } from '../../shared/memory';
import { WORDSEARCH_MODE_LABELS, WORDSEARCH_PRESETS } from '../../shared/wordsearch';
import { Avatar, useNow } from './ui';
import { IconCrown, IconFlag, IconSudoku } from './icons';
import { GameIcon } from './GameIcon';

const GhostBoard = memo(function GhostBoard({ count }: { count: number }) {
  return (
    <div className="ghost-board" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
});

export function Countdown({
  room,
  you,
  serverOffset,
  onCancel
}: {
  room: PublicRoom;
  you: You;
  serverOffset: number;
  onCancel?: () => void;
}) {
  const now = useNow(1000);
  const serverNow = now + serverOffset;
  const remaining = room.countdownEndsAt
    ? Math.max(0, Math.ceil((room.countdownEndsAt - serverNow) / 1000))
    : 3;
  const host = room.players.find((player) => player.isHost);
  const presetLabel =
    room.settings.preset === 'cozy' ? 'Cozy' : room.settings.preset === 'big' ? 'Big' : 'Classic';
  const sudoku = room.settings.game === 'sudoku';
  const solitaire = isSolitaireVariant(room.settings.game);
  const mahjong = room.settings.game === 'mahjong';
  const wordsearch = room.settings.game === 'wordsearch';
  const memory = room.settings.game === 'memory';
  const mahjongLayout = MAHJONG_LAYOUTS[room.settings.mahjongLayout];
  const wsPreset = WORDSEARCH_PRESETS[room.settings.wordSearchPreset];
  const memPreset = MEMORY_PRESETS[room.settings.memoryPreset];
  const ghostCols = sudoku
    ? 9
    : solitaire
      ? (room.settings.game === 'freecell' ? 8 : 7)
      : mahjong
        ? 12
        : wordsearch
          ? wsPreset.cols
          : memory
            ? memPreset.cols
            : room.settings.width;
  const ghostRows = sudoku
    ? 9
    : solitaire
      ? 4
      : mahjong
        ? 8
        : wordsearch
          ? wsPreset.rows
          : memory
            ? memPreset.rows
            : room.settings.height;
  const ghostCount = sudoku
    ? 81
    : solitaire
      ? ghostCols * ghostRows
      : mahjong
        ? Math.min(mahjongTileTotal(room.settings.mahjongLayout), 96)
        : wordsearch
          ? Math.min(wsPreset.rows * wsPreset.cols, 225)
          : memory
            ? memPreset.cols * memPreset.rows
            : Math.min(room.settings.width * room.settings.height, 480);
  const sudokuLabel =
    room.settings.sudokuDifficulty === 'easy'
      ? 'Easy'
      : room.settings.sudokuDifficulty === 'hard'
        ? 'Hard'
        : 'Medium';

  return (
    <div className="countdown" style={{ '--cols': ghostCols, '--rows': ghostRows } as CSSProperties}>
      <div className="countdown-stage">
        <GhostBoard count={ghostCount} />
        <div className="countdown-overlay">
          <span className="eyebrow">
            <GameIcon game={room.settings.game} size={15} />{' '}
            {host ? `${host.name} started the game` : 'Starting the game'}
          </span>
          <strong className="countdown-number" key={remaining}>
            {remaining > 0 ? remaining : 'Go'}
          </strong>
          <span className="countdown-sub">
            {sudoku
              ? `Sudoku · ${sudokuLabel} · one shared 9×9`
              : solitaire
                ? `${GAME_META[room.settings.game].label} · one shared table${room.settings.game === 'klondike' ? ` · draw ${room.settings.klondikeDraw}` : ' · all cards face up'}`
                : mahjong
                  ? `Mahjongg · ${mahjongLayout.label} · ${mahjongTileTotal(room.settings.mahjongLayout)} tiles`
                  : wordsearch
                    ? `Word Search · ${wsPreset.label} ${wsPreset.rows}×${wsPreset.cols} · ${WORDSEARCH_MODE_LABELS[room.settings.wordSearchMode].label}`
                    : memory
                      ? `Memory · ${memPreset.label} ${memPreset.cols}×${memPreset.rows} · ${memPreset.pairs} pairs`
                      : `${presetLabel}${room.settings.boardShape === 'hex' ? ' Hex' : ''} · ${room.settings.width}×${room.settings.height} · ${room.settings.lives} shared ${room.settings.lives === 1 ? 'life' : 'lives'}`}
          </span>
          <div className="countdown-players">
            {room.players.map((player) => (
              <span className="countdown-player" key={player.id}>
                <Avatar avatar={player.avatar} color={player.color} size={30} />
                {player.name}
                {player.isHost && <IconCrown size={12} />}
                {player.id === you.id && <em>you</em>}
              </span>
            ))}
          </div>
          <div className="countdown-tips">
            {sudoku ? (
              <>
                <span>
                  <IconSudoku size={16} /> Fill the grid together
                </span>
                <span>Red digits can be fixed</span>
              </>
            ) : solitaire ? (
              <>
                <span>
                  <GameIcon game={room.settings.game} size={16} /> Tap a card, then where it goes
                </span>
                <span>Double-tap sends it home</span>
              </>
            ) : mahjong ? (
              <>
                <span>
                  <GameIcon game="mahjong" size={16} /> Tap two matching free tiles
                </span>
                <span>Edge tiles only. Clear it together</span>
              </>
            ) : wordsearch ? (
              <>
                <span>
                  <GameIcon game="wordsearch" size={16} /> Drag a straight line to claim words
                </span>
                <span>First to find it wins the points</span>
              </>
            ) : memory ? (
              <>
                <span>
                  <GameIcon game="memory" size={16} /> No turns — flip two cards at once
                </span>
                <span>Misses stay up {(room.settings.memoryRevealMs / 1000).toFixed(1)}s before flipping back</span>
              </>
            ) : (
              <>
                <span>
                  <IconFlag size={16} /> Hold to flag
                </span>
                <span>First click is safe</span>
              </>
            )}
          </div>
          {onCancel && host?.id === you.id && (
            <button type="button" className="countdown-cancel" onClick={onCancel}>
              Cancel and go back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
