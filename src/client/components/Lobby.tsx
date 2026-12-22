import { useState } from 'react';
import {
  BOARD_SHAPES,
  GAME_META,
  GAME_ORDER,
  KLONDIKE_DRAW_OPTIONS,
  PRESETS,
  PRESET_IDS,
  SUDOKU_DIFFICULTIES,
  SUDOKU_DIFFICULTY_IDS,
  isSolitaireVariant,
  type BoardShape,
  type GameKind,
  type KlondikeDraw,
  type MahjongLayout,
  type PresetId,
  type PublicRoom,
  type RoomSettings,
  type SudokuDifficulty,
  type You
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
import { InvitePanel } from './InvitePanel';
import { Avatar } from './ui';
import { hasScores } from './Party';
import { GameIcon } from './GameIcon';
import { IconCopy, IconCrown, IconGear, IconPencil } from './icons';

type MobileTab = 'players' | 'invite' | 'game';

export function Lobby({
  room,
  you,
  connected,
  onStart,
  onSettings,
  onProfile,
  onSettingsChange,
  onCopyCode,
  solo
}: {
  room: PublicRoom;
  you: You;
  connected: boolean;
  onStart: () => void;
  onSettings: () => void;
  onProfile: () => void;
  onSettingsChange: (settings: RoomSettings) => void;
  onCopyCode?: () => void;
  solo?: boolean;
}) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('game');

  const isHost = room.hostId === you.id;
  const scored = !solo && hasScores(room.players);
  const host = room.players.find((player) => player.isHost);
  const roomName = solo
    ? 'Solo table'
    : host
      ? `${host.name}'s room`
      : `Room ${room.code}`;
  const openSeats = Math.max(0, room.settings.maxPlayers - room.players.length);
  const emptyShown = solo ? 0 : Math.min(openSeats, 2);
  const game = room.settings.game;
  const sudoku = game === 'sudoku';
  const solitaire = isSolitaireVariant(game);
  const mahjong = game === 'mahjong';
  const wordsearch = game === 'wordsearch';
  const memory = game === 'memory';
  const wsPreset = WORDSEARCH_PRESETS[room.settings.wordSearchPreset];
  const memPreset = MEMORY_PRESETS[room.settings.memoryPreset];
  const gameMeta = GAME_META[game];
  const presetLabel =
    room.settings.preset === 'cozy' ? 'Cozy' : room.settings.preset === 'big' ? 'Big' : 'Classic';
  const difficulty = SUDOKU_DIFFICULTIES[room.settings.sudokuDifficulty];
  const duo = room.settings.maxPlayers === 2;
  const connectedCount = room.players.filter((player) => player.connected).length;
  const friendMissing = duo && room.players.length < 2;
  const friendOffline = duo && room.players.length >= 2 && connectedCount < 2;
  const duoWaiting = duo && (friendMissing || friendOffline);
  const startDisabled = !connected || room.players.length === 0 || (duo && connectedCount < 2);

  const hostHeading = duo && duoWaiting
    ? friendMissing
      ? 'Waiting for your friend.'
      : 'Your friend dropped.'
    : gameMeta.label;
  const startLabel = duo && duoWaiting
    ? 'Waiting for friend'
    : solitaire || mahjong || wordsearch || memory
      ? `Start ${gameMeta.label}`
      : sudoku
        ? 'Start Sudoku'
        : room.players.length > 1
          ? 'Start Minesweeper'
          : 'Start solo';

  const spec = sudoku
    ? 'One shared 9×9 grid'
    : game === 'klondike'
      ? '7 columns · unlimited redeals'
      : game === 'freecell'
        ? '8 columns · 4 free cells'
        : mahjong
          ? `${mahjongTileTotal(room.settings.mahjongLayout)} tiles · ${MAHJONG_LAYOUTS[room.settings.mahjongLayout].label.toLowerCase()} stack`
          : wordsearch
            ? `${wsPreset.rows}×${wsPreset.cols} · ${wsPreset.wordCount} words · ${WORDSEARCH_MODE_LABELS[room.settings.wordSearchMode].label}`
            : memory
              ? `${memPreset.cols}×${memPreset.rows} · ${memPreset.pairs} pairs · ${(room.settings.memoryRevealMs / 1000).toFixed(1)}s peek`
              : `${room.settings.boardShape === 'hex' ? 'Hex · ' : ''}${room.settings.mines} mines · ${room.settings.lives} shared ${room.settings.lives === 1 ? 'life' : 'lives'}`;

  const changeGame = (next: GameKind) => {
    if (!isHost || next === game) return;
    onSettingsChange({ ...room.settings, game: next });
  };

  const changePreset = (preset: PresetId) => {
    const chosen = PRESETS[preset];
    onSettingsChange({
      ...room.settings,
      preset,
      width: chosen.width,
      height: chosen.height,
      mines: chosen.mines
    });
  };

  const changeBoardShape = (boardShape: BoardShape) => {
    onSettingsChange({ ...room.settings, boardShape });
  };

  const changeDifficulty = (next: SudokuDifficulty) => {
    onSettingsChange({ ...room.settings, sudokuDifficulty: next });
  };

  const changeKlondikeDraw = (next: KlondikeDraw) => {
    onSettingsChange({ ...room.settings, klondikeDraw: next });
  };

  const changeMahjongLayout = (next: MahjongLayout) => {
    onSettingsChange({ ...room.settings, mahjongLayout: next });
  };

  const changeWordSearchPreset = (next: WordSearchPresetId) => {
    onSettingsChange({ ...room.settings, wordSearchPreset: next });
  };

  const changeWordSearchMode = (next: WordSearchMode) => {
    onSettingsChange({ ...room.settings, wordSearchMode: next });
  };

  const changeMemoryPreset = (next: MemoryPresetId) => {
    onSettingsChange({ ...room.settings, memoryPreset: next });
  };

  const changeMemoryRevealMs = (next: number) => {
    onSettingsChange({ ...room.settings, memoryRevealMs: next });
  };

  const changeSeats = (maxPlayers: number) => {
    onSettingsChange({ ...room.settings, maxPlayers });
  };

  const fewestSeats = Math.max(2, room.players.length);

  const switcher = (extraClass: string) => (
    <div
      className={`game-switcher ${extraClass}`}
      role="group"
      aria-label="Choose a game"
    >
      {GAME_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          className={`game-option ${game === id ? 'game-option-on' : ''}`}
          onClick={() => changeGame(id)}
          disabled={!isHost}
          aria-pressed={game === id}
          title={isHost ? `Switch to ${GAME_META[id].label}` : 'Only the host can change the game'}
        >
          <GameIcon game={id} size={17} />
          <span>{GAME_META[id].label}</span>
        </button>
      ))}
    </div>
  );

  const tabs: Array<{ id: MobileTab; label: string }> = [
    ...(solo ? [] : [{ id: 'invite', label: 'Invite' } as const]),
    { id: 'game', label: 'Game' }
  ];

  return (
    <div className="lobby" data-mobile-tab={mobileTab}>
      <div className="lobby-head">
        <h1>{roomName}</h1>
        {!solo &&
          (onCopyCode ? (
            <button
              type="button"
              className="room-code lobby-code"
              onClick={onCopyCode}
              aria-label={`Copy room code ${room.code}`}
            >
              <span>ROOM</span>
              <strong>{room.code}</strong>
              <IconCopy size={14} />
            </button>
          ) : (
            <span className="room-code lobby-code" aria-label={`Room code ${room.code}`}>
              <span>ROOM</span>
              <strong>{room.code}</strong>
            </span>
          ))}
      </div>

      <div className="lobby-players-row" aria-label="Players in this room">
        {room.players.map((player) => {
          const self = player.id === you.id;
          const content = (
            <>
              <Avatar
                avatar={player.avatar}
                color={player.color}
                size={32}
                connected={player.connected}
              />
              <span className="lobby-player-name">{player.name}</span>
              {scored && (
                <span className="lobby-player-points" title="Running score">
                  {player.points} {player.points === 1 ? 'pt' : 'pts'}
                </span>
              )}
              {self && <em className="lobby-player-you">you</em>}
              {player.isHost && (
                <span className="player-chip-host" title="Host">
                  <IconCrown size={14} />
                </span>
              )}
              {self && (
                <span className="lobby-player-edit" aria-hidden="true">
                  <IconPencil size={13} />
                </span>
              )}
            </>
          );
          return self ? (
            <button
              type="button"
              className="lobby-player-pill lobby-player-pill-self"
              key={player.id}
              onClick={onProfile}
              title="Edit your name and avatar"
              aria-label="Edit your name and avatar"
            >
              {content}
            </button>
          ) : (
            <div className="lobby-player-pill" key={player.id}>
              {content}
            </div>
          );
        })}

        {Array.from({ length: emptyShown }, (_, index) => (
          <div className="lobby-player-pill lobby-player-pill-empty" key={`empty-${index}`}>
            <span>Open seat</span>
          </div>
        ))}
      </div>

      {tabs.length > 1 && (
        <div className="lobby-tabs" role="tablist" aria-label="Lobby sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab.id}
              className={mobileTab === tab.id ? 'lobby-tab-on' : ''}
              onClick={() => setMobileTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="lobby-columns">
        <div className="panel lobby-games lobby-pane-players">
          {switcher('lobby-switcher-vertical')}
        </div>

        <aside className="lobby-side lobby-pane-game">
          {switcher('lobby-switcher-pane')}

          <section className="panel start-panel">
            {isHost ? (
              <>
                <div className="start-panel-head">
                  <h2>{hostHeading}</h2>
                  {!(duo && duoWaiting) && (
                    <p className="start-panel-blurb">{gameMeta.blurb}</p>
                  )}
                </div>

                <div className="quick-settings">
                  {sudoku ? (
                    <div className="quick-setting">
                      <span className="quick-setting-label">Difficulty</span>
                      <div className="quick-sizes" role="group" aria-label="Sudoku difficulty">
                        {SUDOKU_DIFFICULTY_IDS.map((id) => {
                          const option = SUDOKU_DIFFICULTIES[id];
                          return (
                            <button
                              key={id}
                              type="button"
                              className={`quick-size ${room.settings.sudokuDifficulty === id ? 'quick-size-on' : ''}`}
                              onClick={() => changeDifficulty(id)}
                              aria-pressed={room.settings.sudokuDifficulty === id}
                              disabled={!connected}
                            >
                              <strong>{option.label}</strong>
                              <span>{option.clues} clues</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : game === 'klondike' ? (
                    <div className="quick-setting">
                      <span className="quick-setting-label">Draw</span>
                      <div className="quick-sizes" role="group" aria-label="Klondike draw">
                        {KLONDIKE_DRAW_OPTIONS.map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={`quick-size ${room.settings.klondikeDraw === value ? 'quick-size-on' : ''}`}
                            onClick={() => changeKlondikeDraw(value)}
                            aria-pressed={room.settings.klondikeDraw === value}
                            disabled={!connected}
                          >
                            <strong>
                              {value} card{value === 1 ? '' : 's'}
                            </strong>
                            <span>{value === 1 ? 'Gentle' : 'Classic'}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : mahjong ? (
                    <div className="quick-setting">
                      <span className="quick-setting-label">Layout</span>
                      <div className="quick-sizes" role="group" aria-label="Mahjongg layout">
                        {MAHJONG_LAYOUT_IDS.map((id) => {
                          const option = MAHJONG_LAYOUTS[id];
                          return (
                            <button
                              key={id}
                              type="button"
                              className={`quick-size ${room.settings.mahjongLayout === id ? 'quick-size-on' : ''}`}
                              onClick={() => changeMahjongLayout(id)}
                              aria-pressed={room.settings.mahjongLayout === id}
                              disabled={!connected}
                            >
                              <strong>{option.label}</strong>
                              <span>{mahjongTileTotal(id)} tiles</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : wordsearch ? (
                    <>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Grid</span>
                        <div className="quick-sizes" role="group" aria-label="Word Search size">
                          {WORDSEARCH_PRESET_IDS.map((id) => {
                            const option = WORDSEARCH_PRESETS[id];
                            return (
                              <button
                                key={id}
                                type="button"
                                className={`quick-size ${room.settings.wordSearchPreset === id ? 'quick-size-on' : ''}`}
                                onClick={() => changeWordSearchPreset(id)}
                                aria-pressed={room.settings.wordSearchPreset === id}
                                disabled={!connected}
                              >
                                <strong>{option.label}</strong>
                                <span>
                                  {option.rows}×{option.cols} · {option.wordCount}w
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Word list</span>
                        <div className="quick-sizes" role="group" aria-label="Word Search mode">
                          {WORDSEARCH_MODE_IDS.map((id) => (
                            <button
                              key={id}
                              type="button"
                              className={`quick-size ${room.settings.wordSearchMode === id ? 'quick-size-on' : ''}`}
                              onClick={() => changeWordSearchMode(id)}
                              aria-pressed={room.settings.wordSearchMode === id}
                              disabled={!connected}
                            >
                              <strong>{WORDSEARCH_MODE_LABELS[id].label}</strong>
                              <span>{WORDSEARCH_MODE_LABELS[id].hint}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : memory ? (
                    <>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Pairs</span>
                        <div className="quick-sizes" role="group" aria-label="Memory size">
                          {MEMORY_PRESET_IDS.map((id) => {
                            const option = MEMORY_PRESETS[id];
                            return (
                              <button
                                key={id}
                                type="button"
                                className={`quick-size ${room.settings.memoryPreset === id ? 'quick-size-on' : ''}`}
                                onClick={() => changeMemoryPreset(id)}
                                aria-pressed={room.settings.memoryPreset === id}
                                disabled={!connected}
                              >
                                <strong>{option.label}</strong>
                                <span>{option.pairs} pairs</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Peek time</span>
                        <div className="quick-sizes" role="group" aria-label="Memory peek time">
                          {MEMORY_REVEAL_OPTIONS.map((ms) => (
                            <button
                              key={ms}
                              type="button"
                              className={`quick-size ${room.settings.memoryRevealMs === ms ? 'quick-size-on' : ''}`}
                              onClick={() => changeMemoryRevealMs(ms)}
                              aria-pressed={room.settings.memoryRevealMs === ms}
                              disabled={!connected}
                            >
                              <strong>{(ms / 1000).toFixed(1)}s</strong>
                              <span>cooldown</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : !solitaire ? (
                    <>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Shape</span>
                        <div className="quick-sizes" role="group" aria-label="Board shape">
                          {BOARD_SHAPES.map((shape) => (
                            <button
                              key={shape}
                              type="button"
                              className={`quick-size ${room.settings.boardShape === shape ? 'quick-size-on' : ''}`}
                              onClick={() => changeBoardShape(shape)}
                              aria-pressed={room.settings.boardShape === shape}
                              disabled={!connected}
                            >
                              <strong>{shape === 'hex' ? 'Hex' : 'Square'}</strong>
                              <span>{shape === 'hex' ? '6 neighbors' : '8 neighbors'}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="quick-setting">
                        <span className="quick-setting-label">Game size</span>
                        <div className="quick-sizes" role="group" aria-label="Game size">
                          {PRESET_IDS.map((id) => {
                            const preset = PRESETS[id];
                            return (
                              <button
                                key={id}
                                type="button"
                                className={`quick-size ${room.settings.preset === id ? 'quick-size-on' : ''}`}
                                onClick={() => changePreset(id)}
                                aria-pressed={room.settings.preset === id}
                                disabled={!connected}
                              >
                                <strong>{preset.label}</strong>
                                <span>
                                  {preset.width}×{preset.height}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : null}

                  {!solo && (
                    <div className="quick-setting quick-setting-row">
                      <span className="quick-setting-label">Seats</span>
                      <div className="seat-stepper" role="group" aria-label="Seat count">
                        <button
                          type="button"
                          onClick={() => changeSeats(room.settings.maxPlayers - 1)}
                          disabled={!connected || room.settings.maxPlayers <= fewestSeats}
                          aria-label="Fewer seats"
                        >
                          −
                        </button>
                        <span>{room.settings.maxPlayers}</span>
                        <button
                          type="button"
                          onClick={() => changeSeats(room.settings.maxPlayers + 1)}
                          disabled={!connected || room.settings.maxPlayers >= 8}
                          aria-label="More seats"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <p className="game-spec">{spec}</p>

                <button
                  className="button button-primary button-xl start-button"
                  onClick={onStart}
                  disabled={startDisabled}
                >
                  {startLabel}
                </button>
              </>
            ) : (
              <>
                <div className="waiting-heading">
                  <h2>{host ? `Waiting for ${host.name}.` : 'Waiting for the host.'}</h2>
                  <p className="waiting-copy">
                    {host ? `${host.name} picks the game and starts it.` : 'Not here yet.'}
                  </p>
                </div>
                <div className="waiting-stage" aria-hidden="true">
                  <div className="waiting-grid">
                    {Array.from({ length: 25 }, (_, i) => {
                      const row = Math.floor(i / 5);
                      const col = i % 5;
                      const delay = (row + col) * 0.14;
                      return (
                        <span
                          key={i}
                          className="waiting-tile"
                          style={{ ['--tile-delay' as string]: `${delay.toFixed(2)}s` }}
                        />
                      );
                    })}
                  </div>
                  <div className="waiting-emblem">
                    <span className="waiting-orbit">
                      <span className="waiting-orbit-dot" />
                    </span>
                    <span className="waiting-ripple" />
                    <span className="waiting-ripple waiting-ripple-late" />
                    <span className="waiting-badge" key={game}>
                      <GameIcon game={game} size={28} />
                    </span>
                  </div>
                </div>
              </>
            )}
          </section>
        </aside>
      </div>

      {!solo && (
        <div className="lobby-pane-invite lobby-invite-bottom">
          <InvitePanel room={room} />
        </div>
      )}

      {isHost && (!duo || connectedCount === 2) && (
        <div className="mobile-start-bar">
          <span>
            {solitaire
              ? `${gameMeta.label} · ${game === 'klondike' ? `draw ${room.settings.klondikeDraw}` : 'free cells'}`
              : mahjong
                ? `${gameMeta.label} · ${MAHJONG_LAYOUTS[room.settings.mahjongLayout].label}`
                : wordsearch
                  ? `${gameMeta.label} · ${wsPreset.label}`
                  : memory
                    ? `${gameMeta.label} · ${memPreset.pairs} pairs`
                    : sudoku
                      ? `Sudoku · ${difficulty.label}`
                      : `${presetLabel}${room.settings.boardShape === 'hex' ? ' Hex' : ''} · ${room.settings.width}×${room.settings.height}`}
          </span>
          <button className="button button-primary" onClick={onStart} disabled={startDisabled}>
            {startLabel}
          </button>
          <button
            className="icon-button mobile-size-button"
            onClick={onSettings}
            aria-label="Change game settings"
            title="Change game settings"
          >
            <IconGear size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
