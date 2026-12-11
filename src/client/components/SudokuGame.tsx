import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SUDOKU_DIFFICULTIES,
  type PublicRoom,
  type You
} from '../../shared/types';
import { GameHud, HudEndGame, HudMode, HudTimer } from './GameHud';
import { useNow } from './ui';
import { IconSudoku } from './icons';
import { SudokuBoard, type SudokuEntryView } from './SudokuBoard';

export interface SudokuGameProps {
  room: PublicRoom;
  you: You;
  connected: boolean;
  serverOffset: number;
  sudokuRecent: { i: number; seq: number } | null;
  onEntry: (i: number, digit: number) => void;
  onEndGame?: () => void;
}

function firstEmpty(givens: number[]): number | null {
  for (let i = 0; i < 81; i += 1) {
    if (!givens[i]) return i;
  }
  return null;
}

// Arrow vectors by key name (main block) plus numpad codes so the 4/6/8/2
// cluster steers even with NumLock off, where browsers report Home/End/
// Prior/Next; the diagonals move both axes. A digit in event.key always wins
// (that is NumLock ON), so numpad numbers still enter numbers.
const NAV_DIRS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowRight: [0, 1],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  Numpad8: [-1, 0],
  Numpad9: [-1, 1],
  Numpad6: [0, 1],
  Numpad3: [1, 1],
  Numpad2: [1, 0],
  Numpad1: [1, -1],
  Numpad4: [0, -1],
  Numpad7: [-1, -1]
};

function navDir(event: { key: string; code?: string }): [number, number] | null {
  if (/^[0-9]$/.test(event.key)) return null;
  if (NAV_DIRS[event.key]) return NAV_DIRS[event.key];
  if (event.code && NAV_DIRS[event.code]) return NAV_DIRS[event.code];
  return null;
}

function moveCell(from: number, dir: [number, number]): number {
  const row = Math.min(8, Math.max(0, Math.floor(from / 9) + dir[0]));
  const col = Math.min(8, Math.max(0, (from % 9) + dir[1]));
  return row * 9 + col;
}

export function SudokuGame({
  room,
  you,
  connected,
  serverOffset,
  sudokuRecent,
  onEntry,
  onEndGame
}: SudokuGameProps) {
  const sudoku = room.sudoku;
  // The HUD clock only displays whole seconds; 1 Hz keeps the memoized board
  // from re-rendering five times a second while idle.
  const now = useNow(1000);
  const serverNow = now + serverOffset;
  const [selected, setSelected] = useState<number | null>(null);
  const [notes, setNotes] = useState<Map<number, Set<number>>>(new Map());
  const [notesMode, setNotesMode] = useState(false);

  useEffect(() => {
    if (sudoku) {
      setSelected(firstEmpty(sudoku.givens));
      setNotes(new Map());
      setNotesMode(false);
    }
  }, [sudoku?.id]);

  // Set during render to the latest keydown logic; the window listener below
  // is registered once on mount and just forwards events to it.
  const keysRef = useRef<(event: globalThis.KeyboardEvent) => void>(() => {});

  // The keyboard works from anywhere on the page, not just when the board has
  // focus: clicking the number pad (or any button) moves focus away from the
  // stage, and keys would otherwise stop doing anything.
  useEffect(() => {
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => keysRef.current(event);
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, []);

  const entries = useMemo(() => {
    const map = new Map<number, SudokuEntryView>();
    for (const entry of sudoku?.entries ?? []) {
      map.set(entry.i, { digit: entry.digit, by: entry.by, wrong: entry.wrong });
    }
    return map;
  }, [sudoku?.entries]);

  const players = useMemo(
    () => new Map(room.players.map((player) => [player.id, player])),
    [room.players]
  );

  const resuming = Boolean(room.resumeAt && serverNow < room.resumeAt);
  // The board is memoized, so `choose` must keep one identity; the resuming
  // flag lives in a ref instead of a dependency.
  const resumingRef = useRef(resuming);
  resumingRef.current = resuming;
  const choose = useCallback((i: number) => {
    if (!resumingRef.current) setSelected(i);
  }, []);

  if (!sudoku) return null;

  const canPlay =
    connected && room.status === 'playing' && you.role === 'player' && !resuming;
  const endedAt = sudoku.endedAt ?? serverNow;
  const elapsed = Math.max(0, endedAt - sudoku.startedAt);
  const givensCount = sudoku.givens.filter(Boolean).length;
  const filled = givensCount + entries.size;
  const wrongCells = [...entries.values()].filter((entry) => entry.wrong).length;
  const remaining = 81 - filled;
  const selectedGiven = selected !== null && Boolean(sudoku.givens[selected]);
  const selectedEntry = selected !== null ? entries.get(selected) : undefined;
  // Correct numbers are final on the server; reflect that here so the pad and
  // erase never offer an action another player's point could hinge on.
  const selectedLocked = Boolean(selectedEntry && !selectedEntry.wrong);
  const selectedDigit =
    selected === null ? 0 : sudoku.givens[selected] || entries.get(selected)?.digit || 0;
  const selectedNotes = selected !== null ? notes.get(selected) : undefined;
  const final = room.status === 'results' && room.lastResult?.game === 'sudoku';

  const digitCounts = new Map<number, number>();
  for (let digit = 1; digit <= 9; digit += 1) digitCounts.set(digit, 0);
  for (const digit of sudoku.givens) {
    if (digit) digitCounts.set(digit, (digitCounts.get(digit) ?? 0) + 1);
  }
  for (const entry of entries.values()) {
    if (!entry.wrong) digitCounts.set(entry.digit, (digitCounts.get(entry.digit) ?? 0) + 1);
  }

  const toggleNote = (digit: number) => {
    if (!canPlay || selected === null || selectedGiven || entries.has(selected)) return;
    const cell = selected;
    setNotes((prev) => {
      const next = new Map(prev);
      const marks = new Set(next.get(cell) ?? []);
      if (marks.has(digit)) marks.delete(digit);
      else marks.add(digit);
      if (marks.size) next.set(cell, marks);
      else next.delete(cell);
      return next;
    });
  };

  const put = (digit: number) => {
    if (!canPlay || selected === null || selectedGiven || selectedLocked) return;
    const cell = selected;
    if (notesMode) {
      toggleNote(digit);
      return;
    }
    onEntry(cell, digit);
    setNotes((prev) => {
      if (!prev.has(cell)) return prev;
      const next = new Map(prev);
      next.delete(cell);
      return next;
    });
  };

  const erase = () => {
    if (!canPlay || selected === null || selectedGiven || selectedLocked) return;
    const cell = selected;
    if (entries.has(cell)) {
      onEntry(cell, 0);
      return;
    }
    setNotes((prev) => {
      if (!prev.has(cell)) return prev;
      const next = new Map(prev);
      next.delete(cell);
      return next;
    });
  };

  keysRef.current = (event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    // Leave the keys to text fields and open modals.
    const target = event.target as Element | null;
    if (
      target?.closest?.(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .modal-backdrop'
      )
    ) return;
    const dir = navDir(event);
    if (dir) {
      if (selected === null) return;
      event.preventDefault();
      setSelected(moveCell(selected, dir));
      return;
    }
    if (event.key === 'n' || event.key === 'N') {
      event.preventDefault();
      setNotesMode((mode) => !mode);
      return;
    }
    if (event.shiftKey && /^(Digit|Numpad)[1-9]$/.test(event.code)) {
      event.preventDefault();
      toggleNote(Number(event.code.slice(-1)));
      return;
    }
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      put(Number(event.key));
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
      event.preventDefault();
      erase();
    }
  };

  return (
    <section className={`sudoku-game ${final ? 'sudoku-game-final' : ''}`} aria-label="Sudoku">
      <GameHud
        left={
          <>
            <HudTimer seconds={elapsed / 1000} />
            <HudMode icon={<IconSudoku size={14} />}>
              Sudoku · {SUDOKU_DIFFICULTIES[sudoku.difficulty].label}
            </HudMode>
          </>
        }
        center={
          <span className="hud-progress" aria-live="polite">
            <strong>{filled}</strong>
            <span>/ 81</span>
            {wrongCells > 0 && <em>{wrongCells} red</em>}
          </span>
        }
        right={
          <>
            <span>{remaining} left</span>
            {onEndGame && you.id === room.hostId && <HudEndGame onClick={onEndGame} />}
          </>
        }
      />

      <div className="sudoku-layout">
        <div className="sudoku-stage">
          <SudokuBoard
            givens={sudoku.givens}
            entries={entries}
            notes={notes}
            players={players}
            selected={selected}
            onSelect={choose}
            recent={sudokuRecent?.i ?? null}
          />
          {resuming && (
            <div className="sudoku-overlay">
              <span>Board resuming…</span>
            </div>
          )}
          {final && (
            <div className="sudoku-overlay sudoku-solved">
              <span>Solved.</span>
            </div>
          )}
        </div>

        <aside className="sudoku-side" aria-label="Number pad">
          <div className="sudoku-side-head">
            <span>{selected === null ? 'Pick a cell' : selectedGiven ? 'Given' : selectedLocked ? 'Locked' : `Row ${Math.floor(selected / 9) + 1}, col ${(selected % 9) + 1}`}</span>
            <span className="sudoku-side-digit">{selectedDigit || '·'}</span>
          </div>
          <div className="sudoku-pad">
            {Array.from({ length: 9 }, (_, index) => {
              const digit = index + 1;
              const placed = digitCounts.get(digit) ?? 0;
              return (
                <button
                  key={digit}
                  type="button"
                  className={`sudoku-key ${placed >= 9 ? 'sudoku-key-done' : ''}`}
                  onClick={() => put(digit)}
                  disabled={
                    !canPlay ||
                    selected === null ||
                    selectedGiven ||
                    selectedLocked ||
                    (notesMode && entries.has(selected))
                  }
                  aria-label={notesMode ? `Toggle note ${digit}` : `Enter ${digit}`}
                >
                  <strong>{digit}</strong>
                  <span>{Math.max(0, 9 - placed)}</span>
                </button>
              );
            })}
          </div>
          <div className="sudoku-actions">
            <button
              type="button"
              className={`sudoku-erase ${notesMode ? 'sudoku-toggle-on' : ''}`}
              onClick={() => setNotesMode((mode) => !mode)}
              aria-pressed={notesMode}
            >
              Notes
            </button>
            <button
              type="button"
              className="sudoku-erase"
              onClick={erase}
              disabled={
                !canPlay ||
                selected === null ||
                selectedGiven ||
                selectedLocked ||
                (!entries.has(selected) && !(selectedNotes && selectedNotes.size > 0))
              }
            >
              Erase
            </button>
          </div>
          <p className="sudoku-help">
            Tap a cell or steer with the arrows (or numpad 2/4/6/8), then a number. Shift +
            number or N toggles pencil notes. Correct numbers lock and cannot be erased.
          </p>
          <div className="sudoku-legend">
            <span><i className="legend-dot legend-given" /> given</span>
            <span><i className="legend-dot legend-entry" /> filled</span>
            <span><i className="legend-dot legend-locked" /> locked · final</span>
            <span><i className="legend-dot legend-wrong" /> needs fixing</span>
          </div>
        </aside>
      </div>
    </section>
  );
}
