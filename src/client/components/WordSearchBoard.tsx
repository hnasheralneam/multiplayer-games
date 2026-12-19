import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import {
  cellsAlongLine,
  type WordSearchCell,
  type WordSearchPublicState
} from '../../shared/wordsearch';
import { useCursorEmitter } from '../lib/cursors';
import { PresenceLayer } from './PresenceLayer';

export interface WordSearchPlayerMeta {
  name: string;
  color: string;
  avatar?: string;
}

export interface WordSearchBoardProps {
  state: WordSearchPublicState;
  players: Record<string, WordSearchPlayerMeta>;
  meId: string;
  disabled?: boolean;
  lockoutUntil?: number | null;
  serverOffset?: number;
  onClaim: (r1: number, c1: number, r2: number, c2: number) => void;
  onCursor?: (x: number, y: number) => void;
}

/**
 * Snaps a target cell `(r, c)` onto the nearest straight 8-direction ray
 * originating from `(anchorR, anchorC)` while staying inside the grid.
 */
function snapToLine(
  anchorR: number,
  anchorC: number,
  targetR: number,
  targetC: number,
  rows: number,
  cols: number
): WordSearchCell {
  const dr = targetR - anchorR;
  const dc = targetC - anchorC;
  if (dr === 0 && dc === 0) return { row: anchorR, col: anchorC };

  const absR = Math.abs(dr);
  const absC = Math.abs(dc);
  let stepR = 0;
  let stepC = 0;
  let steps = 0;

  if (absR >= absC * 2) {
    stepR = Math.sign(dr);
    stepC = 0;
    steps = absR;
  } else if (absC >= absR * 2) {
    stepR = 0;
    stepC = Math.sign(dc);
    steps = absC;
  } else {
    stepR = Math.sign(dr);
    stepC = Math.sign(dc);
    steps = Math.round((absR + absC) / 2);
  }

  // Clamp steps to grid bounds
  let maxSteps = steps;
  if (stepR > 0) maxSteps = Math.min(maxSteps, rows - 1 - anchorR);
  if (stepR < 0) maxSteps = Math.min(maxSteps, anchorR);
  if (stepC > 0) maxSteps = Math.min(maxSteps, cols - 1 - anchorC);
  if (stepC < 0) maxSteps = Math.min(maxSteps, anchorC);

  return {
    row: anchorR + stepR * maxSteps,
    col: anchorC + stepC * maxSteps
  };
}

function cellCenterPct(cell: WordSearchCell, rows: number, cols: number): { x: number; y: number } {
  return {
    x: ((cell.col + 0.5) / cols) * 100,
    y: ((cell.row + 0.5) / rows) * 100
  };
}

function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function WordSearchBoard({
  state,
  players,
  meId,
  disabled = false,
  lockoutUntil = null,
  serverOffset = 0,
  onClaim,
  onCursor
}: WordSearchBoardProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cursorHandlers = useCursorEmitter(onCursor, disabled);

  // Active pointer drag state
  const dragPointerId = useRef<number | null>(null);
  const [dragStart, setDragStart] = useState<WordSearchCell | null>(null);
  const [dragEnd, setDragEnd] = useState<WordSearchCell | null>(null);

  // Click-to-select fallback anchor (for tap-start then tap-end or keyboard)
  const [anchor, setAnchor] = useState<WordSearchCell | null>(null);
  const [hoverCell, setHoverCell] = useState<WordSearchCell | null>(null);

  // Reset local selection when the round changes or game becomes disabled
  useEffect(() => {
    setDragStart(null);
    setDragEnd(null);
    setAnchor(null);
    setHoverCell(null);
    dragPointerId.current = null;
  }, [state.id, disabled]);

  // Brief shake flash whenever lockoutUntil advances into the future
  const [shaking, setShaking] = useState(false);
  useEffect(() => {
    if (!lockoutUntil) {
      setShaking(false);
      return;
    }
    const remaining = lockoutUntil - (Date.now() + serverOffset);
    if (remaining <= 0) {
      setShaking(false);
      return;
    }
    setShaking(true);
    const timer = window.setTimeout(() => setShaking(false), 420);
    return () => window.clearTimeout(timer);
  }, [lockoutUntil, serverOffset]);

  const myColor = players[meId]?.color ?? 'var(--accent)';

  const cellFromPoint = useCallback(
    (clientX: number, clientY: number): WordSearchCell | null => {
      const el = gridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const relX = (clientX - rect.left) / rect.width;
      const relY = (clientY - rect.top) / rect.height;
      const col = Math.floor(relX * state.cols);
      const row = Math.floor(relY * state.rows);
      if (row < 0 || row >= state.rows || col < 0 || col >= state.cols) return null;
      return { row, col };
    },
    [state.cols, state.rows]
  );

  const locked = Boolean(lockoutUntil && Date.now() + serverOffset < lockoutUntil);
  const interactive = !disabled && !locked && !state.finished;

  // Claimed word capsules
  const claimedLines = useMemo(() => {
    const out: Array<{
      key: string;
      start: WordSearchCell;
      end: WordSearchCell;
      color: string;
      word: string;
    }> = [];
    for (const w of state.words) {
      if (w.claimedBy && w.start && w.end) {
        const color = players[w.claimedBy]?.color ?? 'var(--accent)';
        out.push({
          key: `${w.word ?? w.length}-${w.start.row}-${w.start.col}-${w.end.row}-${w.end.col}`,
          start: w.start,
          end: w.end,
          color,
          word: w.word ?? ''
        });
      }
    }
    return out;
  }, [state.words, players]);

  // Cells highlighted by the active selection (drag or anchor+hover)
  const activeStart = dragStart ?? anchor;
  const activeEnd = dragStart ? dragEnd : anchor && hoverCell ? snapToLine(anchor.row, anchor.col, hoverCell.row, hoverCell.col, state.rows, state.cols) : anchor;

  const activeCells = useMemo(() => {
    if (!activeStart || !activeEnd) return new Set<string>();
    const line = cellsAlongLine(activeStart.row, activeStart.col, activeEnd.row, activeEnd.col);
    if (!line) return new Set<string>();
    return new Set(line.map((c) => cellKey(c.row, c.col)));
  }, [activeStart, activeEnd]);

  const activePreviewText = useMemo(() => {
    if (!activeStart || !activeEnd) return '';
    const line = cellsAlongLine(activeStart.row, activeStart.col, activeEnd.row, activeEnd.col);
    if (!line) return '';
    return line.map((c) => state.grid[c.row]?.[c.col] ?? '').join('');
  }, [activeStart, activeEnd, state.grid]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) return;

    // If an anchor is already active from a prior tap, tapping a different cell claims immediately
    if (anchor && !dragStart) {
      if (anchor.row === cell.row && anchor.col === cell.col) {
        setAnchor(null);
        return;
      }
      const snapped = snapToLine(anchor.row, anchor.col, cell.row, cell.col, state.rows, state.cols);
      if (snapped.row !== anchor.row || snapped.col !== anchor.col) {
        onClaim(anchor.row, anchor.col, snapped.row, snapped.col);
        setAnchor(null);
        setHoverCell(null);
        return;
      }
    }

    dragPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    setDragStart(cell);
    setDragEnd(cell);
    setAnchor(null);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    cursorHandlers.onPointerMove(e);
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (dragPointerId.current === e.pointerId && dragStart) {
      if (cell) {
        const snapped = snapToLine(
          dragStart.row,
          dragStart.col,
          cell.row,
          cell.col,
          state.rows,
          state.cols
        );
        setDragEnd(snapped);
      }
      return;
    }
    if (anchor) {
      setHoverCell(cell);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragPointerId.current !== e.pointerId) return;
    dragPointerId.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (dragStart && dragEnd) {
      if (dragStart.row !== dragEnd.row || dragStart.col !== dragEnd.col) {
        onClaim(dragStart.row, dragStart.col, dragEnd.row, dragEnd.col);
        setAnchor(null);
      } else {
        // Short tap without drag: arm click-start / click-end anchor
        setAnchor(dragStart);
      }
    }
    setDragStart(null);
    setDragEnd(null);
  };

  const handlePointerCancel = () => {
    dragPointerId.current = null;
    setDragStart(null);
    setDragEnd(null);
  };

  const handleCellKeyDown = (r: number, c: number, key: string) => {
    if (!interactive) return;
    if (key === 'Escape') {
      setAnchor(null);
      setHoverCell(null);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      if (!anchor) {
        setAnchor({ row: r, col: c });
        setHoverCell({ row: r, col: c });
      } else if (anchor.row === r && anchor.col === c) {
        setAnchor(null);
        setHoverCell(null);
      } else {
        const snapped = snapToLine(anchor.row, anchor.col, r, c, state.rows, state.cols);
        onClaim(anchor.row, anchor.col, snapped.row, snapped.col);
        setAnchor(null);
        setHoverCell(null);
      }
    }
  };

  // Stroke width in SVG viewBox units (0..100) proportional to cell size
  const strokeWidthPct = Math.max(3.8, (0.72 / Math.max(state.rows, state.cols)) * 100);

  const gridStyle = {
    '--ws-rows': state.rows,
    '--ws-cols': state.cols,
    '--ws-me': myColor,
    aspectRatio: `${state.cols} / ${state.rows}`
  } as CSSProperties;

  return (
    <div className="ws-board-wrap">
      <div className="ws-selection-preview" aria-live="polite">
        {activePreviewText ? (
          <span className="ws-selection-pill" style={{ borderColor: myColor, color: myColor }}>
            {activePreviewText}
          </span>
        ) : (
          <span className="ws-selection-hint">
            {anchor ? 'Tap the end letter (Esc to cancel)' : 'Drag across a word to claim it'}
          </span>
        )}
      </div>

      <div
        ref={gridRef}
        className={[
          'ws-grid',
          disabled && 'ws-grid-disabled',
          locked && 'ws-grid-locked',
          shaking && 'ws-grid-shake'
        ]
          .filter(Boolean)
          .join(' ')}
        style={gridStyle}
        role="grid"
        aria-label={`Word search grid, ${state.rows} by ${state.cols}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={cursorHandlers.onPointerLeave}
      >
        {/* SVG capsule layer for claimed words + active drag line */}
        <svg
          className="ws-overlay"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {claimedLines.map((line) => {
            const p1 = cellCenterPct(line.start, state.rows, state.cols);
            const p2 = cellCenterPct(line.end, state.rows, state.cols);
            return (
              <line
                key={line.key}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={line.color}
                strokeWidth={strokeWidthPct}
                strokeLinecap="round"
                strokeOpacity={0.34}
                className="ws-claimed-line"
              />
            );
          })}
          {activeStart && activeEnd && (
            <line
              x1={cellCenterPct(activeStart, state.rows, state.cols).x}
              y1={cellCenterPct(activeStart, state.rows, state.cols).y}
              x2={cellCenterPct(activeEnd, state.rows, state.cols).x}
              y2={cellCenterPct(activeEnd, state.rows, state.cols).y}
              stroke={myColor}
              strokeWidth={strokeWidthPct}
              strokeLinecap="round"
              strokeOpacity={0.46}
              className="ws-active-line"
            />
          )}
        </svg>

        {state.grid.map((row, r) =>
          row.map((letter, c) => {
            const key = cellKey(r, c);
            const isSelected = activeCells.has(key);
            const isAnchor = anchor?.row === r && anchor?.col === c;
            return (
              <button
                key={key}
                type="button"
                role="gridcell"
                tabIndex={r === 0 && c === 0 ? 0 : -1}
                className={[
                  'ws-cell',
                  isSelected && 'ws-cell-active',
                  isAnchor && 'ws-cell-anchor'
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={`${letter} row ${r + 1} column ${c + 1}`}
                aria-pressed={isSelected}
                onKeyDown={(e) => handleCellKeyDown(r, c, e.key)}
                disabled={!interactive}
              >
                <span>{letter}</span>
              </button>
            );
          })
        )}

        {onCursor && <PresenceLayer />}
      </div>
    </div>
  );
}
