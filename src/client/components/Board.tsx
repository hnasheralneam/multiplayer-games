import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import type { BoardShape, PublicPlayer } from '../../shared/types';
import { useCursorEmitter } from '../lib/cursors';
import { haptic } from '../lib/copy';
import { classNames } from '../lib/format';
import { IconFlag, IconMine } from './icons';
import { PresenceLayer } from './PresenceLayer';

export interface BoardProps {
  width: number;
  height: number;
  shape?: BoardShape;
  revealed: Map<number, number>;
  flags: Map<number, string>;
  players: Map<string, PublicPlayer>;
  meId?: string;
  mode: 'reveal' | 'flag';
  disabled: boolean;
  onReveal: (i: number) => void;
  onFlag: (i: number) => void;
  onChord: (i: number) => void;
  onFlagChord: (i: number) => void;
  onCursor?: (x: number, y: number) => void;
  recent: Map<number, string>;
  stale: number | null;
  mines?: Set<number> | null;
  final?: boolean;
  showCursors?: boolean;
}

export const cellRenderCounts = new Map<number, number>();

interface CellProps {
  i: number;
  row: number;
  col: number;
  hex: boolean;
  value: number | undefined;
  flagged: boolean;
  flagColor?: string;
  mine: boolean;
  wrongFlag: boolean;
  mode: 'reveal' | 'flag';
  disabled: boolean;
  focused: boolean;
  recentColor?: string;
  stale: boolean;
  onActivate: (i: number) => void;
  onFlag: (i: number) => void;
  onFlagChord: (i: number) => void;
  onFocus: (i: number) => void;
  onReveal: (i: number) => void;
}

const Cell = memo(function Cell({
  i,
  row,
  col,
  hex,
  value,
  flagged,
  flagColor,
  mine,
  wrongFlag,
  mode,
  disabled,
  focused,
  recentColor,
  stale,
  onActivate,
  onFlag,
  onFlagChord,
  onFocus,
  onReveal
}: CellProps) {
  cellRenderCounts.set(i, (cellRenderCounts.get(i) ?? 0) + 1);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);

  const revealed = value !== undefined;
  const exploded = value === -1;

  const clearTimer = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const secondary = () => {
    if (disabled) return;
    if (revealed) {
      if ((value ?? 0) > 0) onFlagChord(i);
    } else {
      onFlag(i);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    didLongPress.current = false;
    if (event.pointerType === 'mouse') return;

    clearTimer();
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      didLongPress.current = true;
      secondary();
      haptic(14);
    }, 340);
  };

  const onPointerUp = () => clearTimer();

  const handleClick = () => {
    if (disabled) return;
    if (didLongPress.current) {
      didLongPress.current = false;
      return;
    }
    onActivate(i);
  };

  const showMine = exploded || (mine && !revealed && !flagged);

  return (
    <button
      type="button"
      role="gridcell"
      className={classNames(
        'tile',
        hex && 'hex-tile',
        revealed ? 'tile-open' : 'tile-hidden',
        flagged && 'tile-flagged',
        exploded && 'tile-exploded',
        mine && !revealed && !flagged && 'tile-mine-revealed',
        wrongFlag && 'tile-wrong',
        stale && 'tile-stale'
      )}
      style={
        {
          '--ring': recentColor ?? 'transparent',
          '--flag-color': flagColor ?? '#8b95a7'
        } as CSSProperties
      }
      aria-label={
        exploded
          ? `Row ${row + 1}, column ${col + 1}, mine`
          : revealed
            ? `Row ${row + 1}, column ${col + 1}, ${value} adjacent ${value === 1 ? 'mine' : 'mines'}`
            : `Row ${row + 1}, column ${col + 1}, hidden${flagged ? ', flagged' : ''}`
      }
      aria-disabled={disabled}
      tabIndex={focused ? 0 : -1}
      data-n={revealed && value > 0 ? value : undefined}
      data-index={i}
      onFocus={() => onFocus(i)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onClick={handleClick}
      onContextMenu={(event) => {
        event.preventDefault();
        secondary();
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        if (!disabled && revealed && (value ?? 0) > 0) onActivate(i);
      }}
    >
      {showMine ? (
        <span className="tile-mine">
          <IconMine size={18} />
        </span>
      ) : flagged ? (
        <span className="tile-flag">
          <IconFlag size={18} />
          <i />
        </span>
      ) : revealed && value > 0 ? (
        <span className="tile-number">{value}</span>
      ) : null}
      {wrongFlag && <span className="tile-wrong-mark" aria-hidden="true">×</span>}
      {recentColor && <span className="tile-ring" aria-hidden="true" />}
      {!revealed && mode === 'flag' && !flagged && <span className="tile-mode-hint" aria-hidden="true" />}
    </button>
  );
});

export const Board = memo(function Board({
  width,
  height,
  shape = 'square',
  revealed,
  flags,
  players,
  meId,
  mode,
  disabled,
  onReveal,
  onFlag,
  onChord,
  onFlagChord,
  onCursor,
  recent,
  stale,
  mines,
  final = false,
  showCursors = true
}: BoardProps) {
  const [focusIndex, setFocusIndex] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const cursorHandlers = useCursorEmitter(onCursor, disabled);

  const hex = shape === 'hex';

  const moveFocus = (next: number) => {
    const clamped = Math.max(0, Math.min(width * height - 1, next));
    setFocusIndex(clamped);

    const el = boardRef.current?.querySelector<HTMLElement>(`[data-index="${clamped}"]`);
    if (el) {
      el.focus();
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  };

  const findSpatialTarget = (direction: 'left' | 'right' | 'up' | 'down'): number | null => {
    const row = Math.floor(focusIndex / width);
    const col = focusIndex % width;
    if (direction === 'left') return col > 0 ? focusIndex - 1 : null;
    if (direction === 'right') return col < width - 1 ? focusIndex + 1 : null;
    if (direction === 'up' && row === 0) return null;
    if (direction === 'down' && row === height - 1) return null;

    const board = boardRef.current;
    const current = board?.querySelector<HTMLElement>(`[data-index="${focusIndex}"]`);
    if (board && current) {
      const curRect = current.getBoundingClientRect();
      if (curRect.width > 0 && curRect.height > 0) {
        const curCx = curRect.left + curRect.width / 2;
        const curCy = curRect.top + curRect.height / 2;
        const targetRow = direction === 'up' ? row - 1 : row + 1;
        let bestIndex: number | null = null;
        let bestScore = Infinity;
        for (let c = Math.max(0, col - 2); c <= Math.min(width - 1, col + 2); c += 1) {
          const idx = targetRow * width + c;
          const el = board.querySelector<HTMLElement>(`[data-index="${idx}"]`);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const gap = direction === 'up' ? curCy - cy : cy - curCy;
          if (gap <= 0) continue;
          const score = gap + 2 * Math.abs(cx - curCx);
          if (score < bestScore) {
            bestScore = score;
            bestIndex = idx;
          }
        }
        if (bestIndex !== null) return bestIndex;
      }
    }

    return direction === 'up' ? focusIndex - width : focusIndex + width;
  };

  const latestRef = useRef({ revealed, flags, mode, onReveal, onFlag, onChord });
  latestRef.current = { revealed, flags, mode, onReveal, onFlag, onChord };

  const activate = useCallback((i: number) => {
    const latest = latestRef.current;
    const value = latest.revealed.get(i);
    if (value !== undefined) {
      if (value > 0) latest.onChord(i);
      return;
    }
    if (latest.flags.has(i)) {
      latest.onFlag(i);
      return;
    }
    if (latest.mode === 'flag') latest.onFlag(i);
    else latest.onReveal(i);
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'arrowright' || key === 'arrowup' || key === 'arrowdown') {
      const dir = key.slice(5) as 'left' | 'right' | 'up' | 'down';
      const target = findSpatialTarget(dir);
      if (target !== null) {
        event.preventDefault();
        moveFocus(target);
      }
    } else if (key === 'home') {
      event.preventDefault();
      moveFocus(focusIndex - (focusIndex % width));
    } else if (key === 'end') {
      event.preventDefault();
      moveFocus(focusIndex - (focusIndex % width) + width - 1);
    } else if (key === 'f') {
      event.preventDefault();
      if (!disabled && revealed.get(focusIndex) === undefined) onFlag(focusIndex);
    } else if (key === ' ' || key === 'enter') {
      event.preventDefault();
      if (!disabled) activate(focusIndex);
    }
  };

  return (
    <div className="board-frame">
      <div
        ref={boardRef}
        className={classNames('board', hex && 'board-hex', disabled && 'board-disabled')}
        style={{ '--cols': width, '--rows': height } as CSSProperties}
        role="grid"
        aria-label={`${hex ? 'Hexagonal Minesweeper' : 'Minesweeper'} board, ${width} by ${height}`}
        aria-rowcount={height}
        aria-colcount={width}
        onKeyDown={onKeyDown}
        onPointerMove={cursorHandlers.onPointerMove}
        onPointerLeave={cursorHandlers.onPointerLeave}
      >
        {Array.from({ length: height }, (_, row) => (
          <div className="board-row" role="row" key={row}>
            {Array.from({ length: width }, (_, col) => {
              const i = row * width + col;
              const value = revealed.get(i);
              const owner = flags.get(i);
              const mine = Boolean(mines?.has(i));
              const wrongFlag = final && Boolean(owner) && !mine;
              return (
                <Cell
                  key={i}
                  i={i}
                  row={row}
                  col={col}
                  hex={hex}
                  value={value}
                  flagged={owner !== undefined}
                  flagColor={owner ? players.get(owner)?.color : undefined}
                  mine={final && mine}
                  wrongFlag={wrongFlag}
                  mode={mode}
                  disabled={disabled}
                  focused={focusIndex === i}
                  recentColor={recent.get(i)}
                  stale={stale === i}
                  onActivate={activate}
                  onFlag={onFlag}
                  onFlagChord={onFlagChord}
                  onFocus={setFocusIndex}
                  onReveal={onReveal}
                />
              );
            })}
          </div>
        ))}
      </div>
      {showCursors && <PresenceLayer />}
    </div>
  );
});
