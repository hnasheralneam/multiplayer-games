import { useEffect, useRef, useState } from 'react';
import {
  BOARD_SHAPES,
  GAME_META,
  KLONDIKE_DRAW_OPTIONS,
  LIVES_OPTIONS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PRESETS,
  PRESET_IDS,
  SUDOKU_DIFFICULTIES,
  SUDOKU_DIFFICULTY_IDS,
  isSolitaireVariant,
  type BoardShape,
  type KlondikeDraw,
  type MahjongLayout,
  type PresetId,
  type RoomSettings,
  type SudokuDifficulty
} from '../../shared/types';
import { MAHJONG_LAYOUTS, MAHJONG_LAYOUT_IDS, mahjongTileTotal } from '../../shared/mahjong';
import {
  MEMORY_PRESETS,
  MEMORY_PRESET_IDS,
  MEMORY_REVEAL_OPTIONS,
  type MemoryPresetId
} from '../../shared/memory';
import {
  WORDSEARCH_MODE_IDS,
  WORDSEARCH_MODE_LABELS,
  WORDSEARCH_PRESETS,
  WORDSEARCH_PRESET_IDS,
  type WordSearchMode,
  type WordSearchPresetId
} from '../../shared/wordsearch';
import { Modal } from './ui';
import { IconCheck } from './icons';

export function SettingsSheet({
  open,
  onClose,
  settings,
  playerCount,
  onApply,
  solo
}: {
  open: boolean;
  onClose: () => void;
  settings: RoomSettings;
  playerCount: number;
  onApply: (settings: RoomSettings) => void;
  solo?: boolean;
}) {
  const [preset, setPreset] = useState<PresetId>(settings.preset);
  const [boardShape, setBoardShape] = useState<BoardShape>(settings.boardShape);
  const [lives, setLives] = useState(settings.lives);
  const [maxPlayers, setMaxPlayers] = useState(settings.maxPlayers);
  const [lateJoin, setLateJoin] = useState(settings.lateJoin);
  const [difficulty, setDifficulty] = useState<SudokuDifficulty>(settings.sudokuDifficulty);
  const [klondikeDraw, setKlondikeDraw] = useState<KlondikeDraw>(settings.klondikeDraw);
  const [mahjongLayout, setMahjongLayout] = useState<MahjongLayout>(settings.mahjongLayout);
  const [wordSearchPreset, setWordSearchPreset] = useState<WordSearchPresetId>(
    settings.wordSearchPreset
  );
  const [wordSearchMode, setWordSearchMode] = useState<WordSearchMode>(settings.wordSearchMode);
  const [memoryPreset, setMemoryPreset] = useState<MemoryPresetId>(settings.memoryPreset);
  const [memoryRevealMs, setMemoryRevealMs] = useState<number>(settings.memoryRevealMs);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setPreset(settings.preset);
      setBoardShape(settings.boardShape);
      setLives(settings.lives);
      setMaxPlayers(settings.maxPlayers);
      setLateJoin(settings.lateJoin);
      setDifficulty(settings.sudokuDifficulty);
      setKlondikeDraw(settings.klondikeDraw);
      setMahjongLayout(settings.mahjongLayout);
      setWordSearchPreset(settings.wordSearchPreset);
      setWordSearchMode(settings.wordSearchMode);
      setMemoryPreset(settings.memoryPreset);
      setMemoryRevealMs(settings.memoryRevealMs);
    }
    wasOpen.current = open;
  }, [open, settings]);

  const apply = () => {
    const chosen = PRESETS[preset];
    onApply({
      game: settings.game,
      preset,
      boardShape,
      width: chosen.width,
      height: chosen.height,
      mines: chosen.mines,
      lives,
      maxPlayers,
      lateJoin,
      sudokuDifficulty: difficulty,
      klondikeDraw,
      mahjongLayout,
      wordSearchPreset,
      wordSearchMode,
      memoryPreset,
      memoryRevealMs
    });
    onClose();
  };

  const sudoku = settings.game === 'sudoku';
  const solitaire = isSolitaireVariant(settings.game);
  const mahjong = settings.game === 'mahjong';
  const wordsearch = settings.game === 'wordsearch';
  const memory = settings.game === 'memory';
  const title = sudoku
    ? 'Sudoku settings'
    : solitaire
      ? `${GAME_META[settings.game].label} settings`
      : mahjong
        ? 'Mahjongg settings'
        : wordsearch
          ? 'Word Search settings'
          : memory
            ? 'Memory settings'
            : 'Minesweeper settings';

  const lowestSeats = Math.max(MIN_PLAYERS, playerCount);

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="settings-body">
        {sudoku ? (
          <section className="settings-section">
            <div className="settings-label">
              <span>Difficulty</span>
              <span className="settings-hint">More clues make the shared grid easier.</span>
            </div>
            <div className="segmented">
              {SUDOKU_DIFFICULTY_IDS.map((id) => (
                <button
                  type="button"
                  key={id}
                  className={difficulty === id ? 'segmented-on' : ''}
                  onClick={() => setDifficulty(id)}
                  aria-pressed={difficulty === id}
                >
                  {SUDOKU_DIFFICULTIES[id].label} · {SUDOKU_DIFFICULTIES[id].clues}
                </button>
              ))}
            </div>
          </section>
        ) : mahjong ? (
          <section className="settings-section">
            <div className="settings-label">
              <span>Layout</span>
              <span className="settings-hint">
                Bigger stacks take longer; every deal is guaranteed solvable.
              </span>
            </div>
            <div className="segmented">
              {MAHJONG_LAYOUT_IDS.map((id) => (
                <button
                  type="button"
                  key={id}
                  className={mahjongLayout === id ? 'segmented-on' : ''}
                  onClick={() => setMahjongLayout(id)}
                  aria-pressed={mahjongLayout === id}
                >
                  {MAHJONG_LAYOUTS[id].label} · {mahjongTileTotal(id)}
                </button>
              ))}
            </div>
          </section>
        ) : wordsearch ? (
          <>
            <section className="settings-section">
              <div className="settings-label">
                <span>Grid size</span>
                <span className="settings-hint">Bigger grids pack more words and allow overlaps.</span>
              </div>
              <div className="segmented">
                {WORDSEARCH_PRESET_IDS.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className={wordSearchPreset === id ? 'segmented-on' : ''}
                    onClick={() => setWordSearchPreset(id)}
                    aria-pressed={wordSearchPreset === id}
                  >
                    {WORDSEARCH_PRESETS[id].label} · {WORDSEARCH_PRESETS[id].rows}×{WORDSEARCH_PRESETS[id].cols}
                  </button>
                ))}
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-label">
                <span>Word list</span>
                <span className="settings-hint">List shows every word; Lengths hides them until claimed.</span>
              </div>
              <div className="segmented">
                {WORDSEARCH_MODE_IDS.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className={wordSearchMode === id ? 'segmented-on' : ''}
                    onClick={() => setWordSearchMode(id)}
                    aria-pressed={wordSearchMode === id}
                  >
                    {WORDSEARCH_MODE_LABELS[id].label}
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : memory ? (
          <>
            <section className="settings-section">
              <div className="settings-label">
                <span>Board size</span>
                <span className="settings-hint">Goes all the way up to 10×8 (40 pairs).</span>
              </div>
              <div className="segmented">
                {MEMORY_PRESET_IDS.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className={memoryPreset === id ? 'segmented-on' : ''}
                    onClick={() => setMemoryPreset(id)}
                    aria-pressed={memoryPreset === id}
                  >
                    {MEMORY_PRESETS[id].label} · {MEMORY_PRESETS[id].pairs}p
                  </button>
                ))}
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-label">
                <span>Peek cooldown</span>
                <span className="settings-hint">How long a mismatched pair stays visible before flipping back.</span>
              </div>
              <div className="segmented">
                {MEMORY_REVEAL_OPTIONS.map((ms) => (
                  <button
                    type="button"
                    key={ms}
                    className={memoryRevealMs === ms ? 'segmented-on' : ''}
                    onClick={() => setMemoryRevealMs(ms)}
                    aria-pressed={memoryRevealMs === ms}
                  >
                    {(ms / 1000).toFixed(1)}s
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : solitaire ? (
          <section className="settings-section">
            <div className="settings-label">
              <span>{settings.game === 'klondike' ? 'Draw' : 'Deal'}</span>
              <span className="settings-hint">
                {settings.game === 'klondike'
                  ? 'How many cards come off the stock at a time.'
                  : 'FreeCell always deals all 52 cards face up, with four free cells.'}
              </span>
            </div>
            {settings.game === 'klondike' ? (
              <div className="segmented">
                {KLONDIKE_DRAW_OPTIONS.map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={klondikeDraw === value ? 'segmented-on' : ''}
                    onClick={() => setKlondikeDraw(value)}
                    aria-pressed={klondikeDraw === value}
                  >
                    {value} card{value === 1 ? '' : 's'} · {value === 1 ? 'gentle' : 'classic'}
                  </button>
                ))}
              </div>
            ) : (
              <p className="settings-hint settings-solo-note">
                Every card is visible from the first tap. Four free cells hold a single card
                each, and the eight columns build down in alternating colors.
              </p>
            )}
          </section>
        ) : (
          <>
            <section className="settings-section">
              <div className="settings-label">
                <span>Shape</span>
                <span className="settings-hint">
                  Hex tiles have six neighbors instead of eight.
                </span>
              </div>
              <div className="segmented">
                {BOARD_SHAPES.map((shape) => (
                  <button
                    type="button"
                    key={shape}
                    className={boardShape === shape ? 'segmented-on' : ''}
                    onClick={() => setBoardShape(shape)}
                    aria-pressed={boardShape === shape}
                  >
                    {shape === 'hex' ? 'Hex · 6 neighbors' : 'Square · 8 neighbors'}
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-section">
              <div className="settings-label">
                <span>Board</span>
                <span className="settings-hint">The board is built when the round starts.</span>
              </div>
              <div className="preset-grid">
                {PRESET_IDS.map((id) => {
                  const item = PRESETS[id];
                  return (
                    <button
                      type="button"
                      key={id}
                      className={`preset-card ${preset === id ? 'preset-on' : ''}`}
                      onClick={() => setPreset(id)}
                      aria-pressed={preset === id}
                    >
                      <span className="preset-art" data-preset={id} aria-hidden="true" />
                      <span className="preset-name">
                        {item.label}
                        {preset === id && <IconCheck size={15} />}
                      </span>
                      <span className="preset-meta">
                        {item.width}×{item.height} · {item.mines} mines
                      </span>
                      <span className="preset-hint">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="settings-section">
              <div className="settings-label">
                <span>Shared lives</span>
                <span className="settings-hint">Every mine costs the table one heart.</span>
              </div>
              <div className="segmented">
                {LIVES_OPTIONS.map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={lives === value ? 'segmented-on' : ''}
                    onClick={() => setLives(value)}
                    aria-pressed={lives === value}
                  >
                    {value} {value === 1 ? 'life' : 'lives'}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {!solo && (
          <section className="settings-section">
            <div className="settings-label">
              <span>Seats</span>
              <span className="settings-hint">At least {lowestSeats} for this table.</span>
            </div>
            <div className="seat-options">
              {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, index) => index + MIN_PLAYERS).map(
                (value) => (
                  <button
                    type="button"
                    key={value}
                    className={maxPlayers === value ? 'seat-on' : ''}
                    disabled={value < lowestSeats}
                    onClick={() => setMaxPlayers(value)}
                    aria-pressed={maxPlayers === value}
                  >
                    {value}
                  </button>
                )
              )}
            </div>
          </section>
        )}

        {!solo && (
          <section className="settings-section settings-inline">
            <div>
              <span className="settings-label-text">Allow late join</span>
              <span className="settings-hint">
                Friends can jump into a round that is already running.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={lateJoin}
              className={`switch ${lateJoin ? 'switch-on' : ''}`}
              onClick={() => setLateJoin((value) => !value)}
            >
              <span />
            </button>
          </section>
        )}

        <div className="settings-actions">
          <button className="button button-ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" type="button" onClick={apply}>
            Save settings
          </button>
        </div>
      </div>
    </Modal>
  );
}
