import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GAME_META,
  type PublicRoom,
  type Reaction,
  type RoomSettings,
  type SolitaireSlot,
  type You
} from '../../shared/types';
import { ApiError, createRoom, fetchRoom, type Preview } from '../lib/api';
import { copyText } from '../lib/copy';
import { statusLabel } from '../lib/format';
import { navigate, Link } from '../lib/router';
import {
  clearToken,
  loadProfile,
  loadSoloRoom,
  removeRecent,
  saveProfile,
  saveToken,
  touchRecent,
  type Profile
} from '../lib/storage';
import { useRoomSocket } from '../lib/useRoomSocket';
import { useRoomLocal } from '../lib/useRoomLocal';
import { Countdown } from '../components/Countdown';
import { Game } from '../components/Game';
import { HudSlotContext } from '../components/GameHud';
import { InvitePanel } from '../components/InvitePanel';
import { Lobby } from '../components/Lobby';
import { MahjongGame } from '../components/MahjongGame';
import { MemoryGame } from '../components/MemoryGame';
import { WordSearchGame } from '../components/WordSearchGame';
import { ReactionLayer } from '../components/Party';
import { ProfileModal } from '../components/ProfileModal';
import { Results } from '../components/Results';
import { SolitaireGame } from '../components/SolitaireGame';
import { SudokuGame } from '../components/SudokuGame';
import { RoomChrome } from '../components/RoomChrome';
import { SettingsSheet } from '../components/SettingsSheet';
import { StateScreen } from '../components/StateScreen';
import { IconArrow, IconEye, IconMine, IconRefresh, IconUsers } from '../components/icons';
import { Modal, Spinner, Toast } from '../components/ui';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function JoiningRoom({
  code,
  onCancel,
  onReload
}: {
  code: string;
  onCancel: () => void;
  onReload: () => void;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 7000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <StateScreen
      logo
      spinner
      title={`Joining ${code}…`}
      body={slow ? 'This is taking longer than usual.' : 'Pulling up a chair.'}
      actions={
        slow ? (
          <>
            <button className="button button-secondary" onClick={onCancel}>
              Back home
            </button>
            <button className="button button-ghost" onClick={onReload}>
              <IconRefresh size={16} /> Reload
            </button>
          </>
        ) : undefined
      }
    />
  );
}

function FatalRoom({
  code,
  fatal,
  busy,
  error,
  onCreate
}: {
  code: string;
  fatal: { code: string; message: string };
  busy: boolean;
  error: string | null;
  onCreate: () => void;
}) {
  const heading =
    fatal.code === 'not_found'
      ? 'That room is gone.'
      : fatal.code === 'replaced'
        ? "You're in another tab."
        : fatal.code === 'kicked'
          ? 'You were removed.'
          : fatal.code === 'closed'
            ? 'The room closed.'
            : 'Something broke.';
  return (
    <StateScreen
      eyebrow={`Room ${code}`}
      title={heading}
      body={fatal.message}
      error={error}
      actions={
        <>
          <button className="button button-primary button-xl" onClick={onCreate} disabled={busy}>
            {busy ? <Spinner label="Creating" /> : <IconMine size={18} />} Start a new room
          </button>
          <Link className="button button-secondary button-xl" to="/join">
            Join with a code
          </Link>
        </>
      }
      home
    />
  );
}

function ConnectionBanner({ connection }: { connection: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (connection === 'open') return;
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [connection]);

  if (connection === 'open') return null;
  return (
    <div className="connection-banner" role="status">
      <Spinner label="Reconnecting" />
      <span>{connection === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}</span>
      {slow && (
        <button className="text-button" onClick={() => window.location.reload()}>
          Reload
        </button>
      )}
    </div>
  );
}

export function RoomPage({ code }: { code: string }) {
  const solo = useMemo(() => loadSoloRoom(code), [code]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewState, setPreviewState] = useState<'loading' | 'ready' | 'missing' | 'error'>(
    () => (solo ? 'ready' : 'loading')
  );
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [joining, setJoining] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [hudCenterSlot, setHudCenterSlot] = useState<HTMLDivElement | null>(null);
  const [hudSideSlot, setHudSideSlot] = useState<HTMLDivElement | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const autoJoined = useRef(false);
  const spectateFallback = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentTracked = useRef(false);

  const online = useOnline();
  const socketTransport = useRoomSocket(code);
  const localTransport = useRoomLocal(code, solo);
  const { state, connect, send, disconnect } = solo ? localTransport : socketTransport;
  const room = state.room;
  const you = state.you;
  const isHost = Boolean(room && you && room.hostId === you.id);

  const notify = useCallback((message: string) => {
    setLocalToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setLocalToast(null), 3200);
  }, []);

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
  const sendReact = useCallback((emoji: Reaction) => send({ t: 'react', emoji }), [send]);
  const sendStart = useCallback(() => send({ t: 'start' }), [send]);
  const sendLobby = useCallback(() => send({ t: 'lobby' }), [send]);
  const returnToLobby = useCallback(() => {
    setMenuOpen(false);
    send({ t: 'lobby' });
  }, [send]);

  const openSettingsSheet = useCallback(() => setSettingsOpen(true), []);
  const openProfileModal = useCallback(() => setProfileOpen(true), []);
  const openInvitePanel = useCallback(() => {
    setMenuOpen(false);
    setInviteOpen(true);
  }, []);
  const openCloseDialog = useCallback(() => {
    setMenuOpen(false);
    setCloseOpen(true);
  }, []);
  const toggleMenu = useCallback(() => setMenuOpen((value) => !value), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeInvitePanel = useCallback(() => setInviteOpen(false), []);
  const closeSettingsSheet = useCallback(() => setSettingsOpen(false), []);
  const closeProfileModal = useCallback(() => setProfileOpen(false), []);
  const closeCloseDialog = useCallback(() => setCloseOpen(false), []);
  const closeEndDialog = useCallback(() => setEndOpen(false), []);
  const askEndGame = useCallback(() => setEndOpen(true), []);

  const hudSlotValue = useMemo(
    () => ({ center: hudCenterSlot, side: hudSideSlot }),
    [hudCenterSlot, hudSideSlot]
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);

      if (navTimer.current) clearTimeout(navTimer.current);
    };
  }, []);

  useEffect(() => {
    if (solo) return;
    let cancelled = false;
    setPreviewState('loading');
    setPreviewMessage(null);
    fetchRoom(code)
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        setPreviewState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.code === 'not_found') {
          clearToken(code);
          removeRecent(code);
          setPreview(null);
          setPreviewState('missing');
          return;
        }
        setPreview(null);
        setPreviewState('error');
        setPreviewMessage(error instanceof Error ? error.message : 'Could not reach the room.');
      });
    return () => {
      cancelled = true;
    };
  }, [code, reloadKey, solo]);

  useEffect(() => {
    if (previewState !== 'ready' || autoJoined.current) return;
    if (state.joined || state.fatal) return;
    autoJoined.current = true;
    saveProfile(profile);
    setJoining(true);
    connect({ name: profile.name, avatar: profile.avatar });
  }, [previewState, state.joined, state.fatal, connect, profile]);

  useEffect(() => {
    if (state.joined || state.fatal || state.joinError?.code !== 'full') return;
    if (spectateFallback.current) return;
    spectateFallback.current = true;
    setJoining(true);
    notify('This room is full. You are watching until a seat opens.');
    connect({ name: profile.name, avatar: profile.avatar, spectate: true });
  }, [state.joined, state.fatal, state.joinError, connect, profile, notify]);

  useEffect(() => {
    if (state.joined || state.fatal) {
      setJoining(false);
      return;
    }
    if (state.joinError && state.joinError.code !== 'full') setJoining(false);
  }, [state.joined, state.joinError, state.fatal]);

  useEffect(() => {
    if (!state.fatal) return;
    if (state.fatal.code === 'not_found' || state.fatal.code === 'closed') {
      clearToken(code);
      removeRecent(code);
    }
  }, [state.fatal, code]);

  useEffect(() => {
    if (!state.joined || !room || !you) return;
    if (!recentTracked.current) {
      recentTracked.current = true;
      const host = room.players.find((player) => player.isHost);
      touchRecent(code, host ? `${host.name}'s room` : `${GAME_META[room.settings.game].label} room`);
    }
    if (you.role === 'player') {
      const next = { name: you.name, avatar: you.avatar };
      if (next.name !== profile.name || next.avatar !== profile.avatar) {
        setProfile(next);
        saveProfile(next);
      }
    }
  }, [state.joined, room, you, code, profile.name, profile.avatar]);

  useEffect(() => {
    if (room) {
      const gameName = GAME_META[room.settings.game].label;
      document.title = `${room.code} · ${statusLabel(room.status)} · ${gameName}`;
    } else {
      document.title = `${code} · Games, together`;
    }
  }, [room, code]);

  useEffect(() => {
    if (room?.status !== 'results') {
      setShowResults(false);
      return;
    }
    if (showResults) return;
    const timer = window.setTimeout(() => setShowResults(true), 1250);
    return () => window.clearTimeout(timer);
  }, [room?.status, room?.lastResult?.endedAt, showResults]);

  useEffect(() => {
    if (state.joinError && state.room) notify(state.joinError.message);
  }, [state.joinError]);

  useEffect(() => {
    if (room && room.status !== 'lobby' && room.status !== 'results') {
      setProfileOpen(false);
      setSettingsOpen(false);
    }
    setEndOpen(false);
  }, [room?.status]);

  const createNew = async () => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await createRoom();
      saveToken(result.code, result.token);
      saveProfile(profile);
      touchRecent(result.code, 'Your room');
      navigate(`/r/${result.code}`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not create a room.');
      setActionBusy(false);
    }
  };

  const join = (nextProfile: Profile) => {
    setProfile(nextProfile);
    saveProfile(nextProfile);
    setJoining(true);
    connect({ name: nextProfile.name, avatar: nextProfile.avatar });
  };

  const leave = useCallback(() => {
    send({ t: 'leave' });
    if (navTimer.current) clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      disconnect();
      navigate('/');
    }, 90);
  }, [send, disconnect]);

  const saveProfileAndSend = useCallback(
    (next: Profile) => {
      setProfile(next);
      saveProfile(next);
      send({ t: 'profile', name: next.name, avatar: next.avatar });
    },
    [send]
  );

  const applySettings = useCallback(
    (next: RoomSettings) => {
      send({
        t: 'settings',
        game: next.game,
        preset: next.preset,
        boardShape: next.boardShape,
        lives: next.lives,
        maxPlayers: next.maxPlayers,
        lateJoin: next.lateJoin,
        sudokuDifficulty: next.sudokuDifficulty,
        klondikeDraw: next.klondikeDraw,
        mahjongLayout: next.mahjongLayout,
        wordSearchPreset: next.wordSearchPreset,
        wordSearchMode: next.wordSearchMode,
        memoryPreset: next.memoryPreset,
        memoryRevealMs: next.memoryRevealMs
      });
    },
    [send]
  );

  const copyCode = useCallback(async () => {
    const ok = await copyText(code);
    notify(ok ? `Code ${code} copied.` : `Copy failed. The code is ${code}.`);
  }, [code, notify]);

  const closeRoom = useCallback(() => {
    send({ t: 'close' });
    setCloseOpen(false);
    if (navTimer.current) clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      disconnect();
      navigate('/');
    }, 260);
  }, [send, disconnect]);

  const endGame = useCallback(() => {
    setEndOpen(false);
    send({ t: 'lobby' });
  }, [send]);

  if (state.fatal) {
    return (
      <FatalRoom
        code={code}
        fatal={state.fatal}
        busy={actionBusy}
        error={actionError}
        onCreate={() => void createNew()}
      />
    );
  }

  if (room && you) {
    const spectator = you.role === 'spectator';
    const wideBoard =
      (room.status !== 'lobby' &&
        room.settings.game === 'minesweeper' &&
        room.settings.width > room.settings.height * 1.5) ||
      (room.status !== 'lobby' && room.solitaire !== null) ||
      (room.status !== 'lobby' && room.mahjong !== null) ||
      (room.status !== 'lobby' && room.wordsearch !== null) ||
      (room.status !== 'lobby' && room.memory !== null);
    const canTakeSeat =
      spectator &&
      room.players.length < room.settings.maxPlayers &&
      (room.status !== 'playing' || room.settings.lateJoin);
    const full = room.players.length >= room.settings.maxPlayers;
    const content =
      room.status === 'lobby' ? (
        <Lobby
          room={room}
          you={you}
          connected={state.connection === 'open'}
          onStart={sendStart}
          onSettings={openSettingsSheet}
          onProfile={openProfileModal}
          onSettingsChange={applySettings}
          onCopyCode={() => void copyCode()}
          solo={Boolean(solo)}
        />
      ) : room.status === 'countdown' ? (
        <Countdown
          room={room}
          you={you}
          serverOffset={state.serverOffset}
          onCancel={sendLobby}
        />
      ) : room.status === 'results' && showResults ? (
        <Results
          room={room}
          you={you}
          connected={state.connection === 'open'}
          serverOffset={state.serverOffset}
          onLobby={sendLobby}
          onInvite={openInvitePanel}
          onLeave={leave}
          solo={Boolean(solo)}
        />
      ) : room.settings.game === 'sudoku' && room.sudoku ? (
        <SudokuGame
          room={room}
          you={you}
          connected={state.connection === 'open'}
          serverOffset={state.serverOffset}
          sudokuRecent={state.sudokuRecent}
          onEntry={sendSudokuEntry}
          onEndGame={askEndGame}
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
          onEndGame={askEndGame}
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
          onEndGame={askEndGame}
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
          onEndGame={isHost ? askEndGame : undefined}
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
          onEndGame={isHost ? askEndGame : undefined}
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
          onEndGame={askEndGame}
        />
      );

    return (
      <div className="room-page">
        <RoomChrome
          code={room.code}
          status={room.status}
          count={room.players.length}
          max={room.settings.maxPlayers}
          isHost={isHost}
          menuOpen={menuOpen}
          onToggleMenu={toggleMenu}
          onCloseMenu={closeMenu}
          onInvite={openInvitePanel}
          onCopyCode={() => void copyCode()}
          onLeave={leave}
          onCloseRoom={openCloseDialog}
          onReturnLobby={returnToLobby}
          onReact={solo || spectator ? undefined : sendReact}
          solo={Boolean(solo)}
          players={room.players}
          centerSlotRef={setHudCenterSlot}
          sideSlotRef={setHudSideSlot}
        />

        {!online && !solo && (
          <div className="offline-banner" role="alert">
            You're offline. The board is safe, we'll reconnect you.
          </div>
        )}
        {online && state.connection !== 'open' && (
          <ConnectionBanner connection={state.connection} />
        )}

        {spectator && (
          <div className="spectator-bar">
            <span className="spectator-copy">
              <IconEye size={16} /> Watching
              {full
                ? ` · ${room.players.length}/${room.settings.maxPlayers} seats full`
                : ` · ${room.players.length}/${room.settings.maxPlayers} seats taken`}
            </span>
            {canTakeSeat ? (
              <button className="button button-primary button-sm" onClick={() => join(profile)}>
                <IconUsers size={15} /> Take a seat
              </button>
            ) : (
              <span className="spectator-note">
                {full ? 'A seat opens when someone leaves.' : "You'll get a seat when the round ends."}
              </span>
            )}
          </div>
        )}

        <main
          className={`room-main ${wideBoard ? 'room-main-wide' : ''} ${
            (room.status === 'results' && showResults) || room.status === 'countdown'
              ? 'room-main-center'
              : ''
          }`}
        >
          <HudSlotContext.Provider value={hudSlotValue}>
            {content}
          </HudSlotContext.Provider>
        </main>

        <Modal open={inviteOpen} onClose={closeInvitePanel} title="Invite players" wide>
          <InvitePanel room={room} />
        </Modal>

        <SettingsSheet
          open={settingsOpen}
          onClose={closeSettingsSheet}
          settings={room.settings}
          playerCount={room.players.length}
          onApply={applySettings}
          solo={Boolean(solo)}
        />

        <ProfileModal
          open={profileOpen}
          onClose={closeProfileModal}
          profile={profile}
          onSave={saveProfileAndSend}
        />

        <Modal open={closeOpen} onClose={closeCloseDialog} title="Close this room?" className="confirm-modal">
          <div className="confirm-body">
            <p>
              This ends the room for everyone. There is no score to save, but the code stops
              working immediately.
            </p>
            <div className="confirm-actions">
              <button className="button button-secondary" onClick={closeCloseDialog}>
                Keep playing
              </button>
              <button className="button button-danger" onClick={closeRoom}>
                Close room
              </button>
            </div>
          </div>
        </Modal>

        <Modal open={endOpen} onClose={closeEndDialog} title="End this game?" className="confirm-modal">
          <div className="confirm-body">
            <p>
              Everyone goes back to the lobby and this board is discarded. The round doesn't
              count for anything.
            </p>
            <div className="confirm-actions">
              <button className="button button-secondary" onClick={closeEndDialog}>
                Keep playing
              </button>
              <button className="button button-danger" onClick={endGame}>
                End game
              </button>
            </div>
          </div>
        </Modal>

        <ReactionLayer players={room.players} />
        <Toast message={localToast ?? state.toast?.message ?? null} />
      </div>
    );
  }

  if (previewState === 'loading') {
    return (
      <StateScreen
        logo
        spinner
        title={`Finding room ${code}…`}
        body="Checking who is already at the table."
      />
    );
  }
  if (previewState === 'missing') {
    return (
      <StateScreen
        eyebrow="Room not found"
        title={`No room with code ${code}.`}
        body="The code may have a typo, or the room closed after everyone left. Rooms stick around for a day after the last player."
        error={actionError}
        actions={
          <>
            <Link className="button button-primary button-xl" to="/join">
              Try another code <IconArrow size={18} />
            </Link>
            <button
              className="button button-secondary button-xl"
              onClick={() => void createNew()}
              disabled={actionBusy}
            >
              {actionBusy ? <Spinner label="Creating" /> : <IconMine size={18} />} Create a new
              room
            </button>
          </>
        }
        home
      />
    );
  }
  if (previewState === 'error') {
    return (
      <StateScreen
        eyebrow="No signal"
        title="Can't reach that room."
        body={previewMessage ?? 'The room did not answer.'}
        hint="If the host is running the game on a laptop, everyone needs to be on the same Wi-Fi."
        error={actionError}
        actions={
          <>
            <button
              className="button button-primary button-xl"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              <IconRefresh size={18} /> Try again
            </button>
            <button
              className="button button-secondary button-xl"
              onClick={() => void createNew()}
              disabled={actionBusy}
            >
              Create a new room
            </button>
          </>
        }
        home
      />
    );
  }
  if (joining) {
    return (
      <JoiningRoom
        code={code}
        onCancel={() => {
          disconnect();
          navigate('/');
        }}
        onReload={() => window.location.reload()}
      />
    );
  }

  if (state.joinError && state.joinError.code !== 'full') {
    return (
      <StateScreen
        eyebrow={`Room ${code}`}
        title="Couldn't take a seat."
        body={state.joinError.message}
        actions={
          <>
            <button
              className="button button-primary button-xl"
              onClick={() => {
                setJoining(true);
                connect({ name: profile.name, avatar: profile.avatar });
              }}
              disabled={actionBusy}
            >
              <IconRefresh size={18} /> Try again
            </button>
            <button
              className="button button-secondary button-xl"
              onClick={() => void createNew()}
              disabled={actionBusy}
            >
              Start a new room
            </button>
          </>
        }
        home
      />
    );
  }

  if (preview) {
    return (
      <JoiningRoom
        code={code}
        onCancel={() => {
          disconnect();
          navigate('/');
        }}
        onReload={() => window.location.reload()}
      />
    );
  }

  return (
    <StateScreen
      logo
      spinner
      title={`Finding room ${code}…`}
      body="Checking who is already at the table."
    />
  );
}
