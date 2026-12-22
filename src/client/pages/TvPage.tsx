import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from 'react';
import { AVATARS, GAME_META, extractCode, type GameKind, type PublicRoom } from '../../shared/types';
import { Countdown } from '../components/Countdown';
import { GameIcon } from '../components/GameIcon';
import { HudSlotContext } from '../components/GameHud';
import { GameTable, useShowResults } from '../components/GameTable';
import { IconArrow, IconExpand, IconMuted, IconPlus, IconSound } from '../components/icons';
import { ReactionLayer, Scoreboard, hasScores } from '../components/Party';
import { Results } from '../components/Results';
import { StateScreen } from '../components/StateScreen';
import { Avatar, Logo, QRCodeImage, Spinner, ThemeToggle } from '../components/ui';
import { createRoom } from '../lib/api';
import { useJoinOrigin } from '../lib/joinOrigin';
import { Link, navigate } from '../lib/router';
import { toggleSound, useSound } from '../lib/sound';
import { useRoomSocket } from '../lib/useRoomSocket';

/** The TV is laid out at this width and scaled to the screen, so 720p and 4K match. */
const CANVAS_WIDTH = 1280;

/** Layout width per game. Boards fill it, then get scaled to the space available. */
const BOARD_WIDTH: Record<GameKind, number> = {
  minesweeper: 760,
  sudoku: 560,
  klondike: 932,
  freecell: 932,
  mahjong: 900,
  wordsearch: 860,
  memory: 640
};

const noop = (): void => undefined;

function useCanvas(): { scale: number; height: number } {
  const measure = () => {
    const scale = window.innerWidth / CANVAS_WIDTH;
    return { scale, height: window.innerHeight / scale };
  };
  const [canvas, setCanvas] = useState(measure);
  useEffect(() => {
    const update = () => setCanvas(measure());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return canvas;
}

/** Keeps the screen from sleeping. Browsers drop the lock whenever the page is hidden. */
function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Not allowed here, for example on battery saver. The TV still works.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

/** Scales its children to the largest size that fits. */
function FitBox({ width, maxScale = 4, children }: { width: number; maxScale?: number; children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<string>();

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const update = () => {
      const { offsetWidth: w, offsetHeight: h } = inner;
      if (!w || !h) return;
      const scale = Math.min(outer.clientWidth / w, outer.clientHeight / h, maxScale);
      const x = (outer.clientWidth - w * scale) / 2;
      const y = (outer.clientHeight - h * scale) / 2;
      setTransform(`translate(${x}px, ${y}px) scale(${scale})`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [width, maxScale]);

  return (
    <div className="tv-fit" ref={outerRef}>
      <div className="tv-fit-inner" ref={innerRef} style={{ width, transform }}>
        {children}
      </div>
    </div>
  );
}

function TvLobby({ room, origin }: { room: PublicRoom; origin: string }) {
  const host = room.players.find((player) => player.isHost);
  const meta = GAME_META[room.settings.game];
  return (
    <main className="tv-lobby">
      <section className="tv-join">
        <h1>Scan to play</h1>
        <QRCodeImage text={`${origin}/r/${room.code}`} size={300} />
        <p>
          or go to <strong>{origin.replace(/^https?:\/\//, '')}/join</strong>
        </p>
        <div className="tv-code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
          {room.code}
        </div>
      </section>

      <section className="tv-waiting">
        <div className="tv-game">
          <GameIcon game={room.settings.game} size={44} />
          <div>
            <h2>{meta.label}</h2>
            <p>{meta.blurb}</p>
          </div>
        </div>
        {hasScores(room.players) ? (
          <Scoreboard players={room.players} />
        ) : (
          <ul className="tv-players">
            {room.players.map((player) => (
              <li key={player.id}>
                <Avatar
                  avatar={player.avatar}
                  color={player.color}
                  size={44}
                  connected={player.connected}
                />
                {player.name}
              </li>
            ))}
          </ul>
        )}
        <p className="tv-hint">
          {host
            ? `${host.name} picks the game and starts it from their screen.`
            : 'The first person to join is the host.'}
        </p>
      </section>
    </main>
  );
}

export function TvPage({ code }: { code: string }) {
  const { state, connect } = useRoomSocket(code);
  const { room, you } = state;
  const canvas = useCanvas();
  const origin = useJoinOrigin();
  const sound = useSound();
  const showResults = useShowResults(room);
  const [center, setCenter] = useState<HTMLDivElement | null>(null);
  const [side, setSide] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(() => ({ center, side }), [center, side]);
  useWakeLock();

  useEffect(() => {
    connect({ name: 'TV', avatar: AVATARS[0], spectate: true });
  }, [connect]);

  useEffect(() => {
    document.title = `${code} · TV · Games, together`;
  }, [code]);

  if (state.fatal || state.joinError) {
    const problem = state.fatal ?? state.joinError;
    return (
      <StateScreen
        eyebrow={`Room ${code}`}
        title={state.fatal?.code === 'closed' ? 'The room closed.' : "Can't show that room."}
        body={problem?.message}
        actions={
          <Link className="button button-primary button-xl" to="/tv">
            Start again <IconArrow size={18} />
          </Link>
        }
      />
    );
  }

  if (!room || !you) {
    return <StateScreen logo spinner title={`Opening ${code}…`} body="Setting up the big screen." />;
  }

  const results = room.status === 'results' && showResults;
  const wide = room.settings.game === 'minesweeper' && room.settings.width > room.settings.height * 1.5;
  const width = results
    ? 580
    : room.status === 'countdown'
      ? 680
      : wide
        ? 1000
        : BOARD_WIDTH[room.settings.game];

  return (
    <div className="tv">
      <div
        className="tv-canvas"
        style={{ width: CANVAS_WIDTH, height: canvas.height, transform: `scale(${canvas.scale})` }}
      >
        <header className="tv-bar">
          <Logo small />
          <div className="tv-hud" ref={setCenter} />
          <div className="tv-hud" ref={setSide} />
          {state.connection !== 'open' && <Spinner label="Reconnecting" />}
          <button
            type="button"
            className="icon-button"
            onClick={toggleSound}
            aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
            aria-pressed={sound}
          >
            {sound ? <IconSound size={19} /> : <IconMuted size={19} />}
          </button>
          <ThemeToggle />
          {document.fullscreenEnabled && (
            <button
              type="button"
              className="icon-button"
              onClick={() =>
                void (document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen())
              }
              aria-label="Toggle full screen"
            >
              <IconExpand size={19} />
            </button>
          )}
        </header>

        {room.status === 'lobby' ? (
          <TvLobby room={room} origin={origin} />
        ) : (
          <main className="tv-play">
            <HudSlotContext.Provider value={slots}>
              <FitBox width={width} maxScale={results ? 1.25 : undefined}>
                {room.status === 'countdown' ? (
                  <Countdown room={room} you={you} serverOffset={state.serverOffset} />
                ) : results ? (
                  <Results
                    room={room}
                    you={you}
                    connected={state.connection === 'open'}
                    serverOffset={state.serverOffset}
                    onLobby={noop}
                    onInvite={noop}
                    onLeave={noop}
                  />
                ) : (
                  <GameTable room={room} you={you} state={state} send={noop} />
                )}
              </FitBox>
            </HudSlotContext.Provider>
            <aside className="tv-side">
              <Scoreboard players={room.players} />
              <div className="tv-side-join">
                <QRCodeImage text={`${origin}/r/${room.code}`} size={132} />
                <span>Join in</span>
                <strong>{room.code}</strong>
              </div>
            </aside>
          </main>
        )}
        <ReactionLayer players={room.players} />
      </div>
    </div>
  );
}

export function TvStart() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    document.title = 'TV mode · Games, together';
  }, []);

  const open = (event: FormEvent) => {
    event.preventDefault();
    const code = extractCode(value);
    if (code) navigate(`/tv/${code}`);
    else setError('Codes are four characters. Check the host screen and try again.');
  };

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      // The host token is dropped on purpose: whoever joins first becomes the host.
      const room = await createRoom();
      navigate(`/tv/${room.code}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create a room.');
      setCreating(false);
    }
  };

  return (
    <div className="site">
      <header className="site-header">
        <Logo />
        <nav className="site-nav">
          <Link to="/">Home</Link>
          <ThemeToggle />
        </nav>
      </header>
      <main className="join-page">
        <div className="join-card">
          <h1>Use this screen as the TV</h1>
          <p className="join-lede">
            The board goes up here, and everyone plays from their phone.
          </p>
          <button
            type="button"
            className="button button-primary button-xl"
            onClick={() => void create()}
            disabled={creating}
          >
            {creating ? <Spinner label="Creating room" /> : <IconPlus size={19} />} Create a room
          </button>
          <form onSubmit={open} className="join-form">
            <label htmlFor="tv-code" className="field-label">
              Or show a room that is already open
            </label>
            <input
              id="tv-code"
              className="code-input code-input-hero"
              value={value}
              onChange={(event) => {
                setValue(event.target.value.toUpperCase());
                setError(null);
              }}
              placeholder="K7QP"
              maxLength={200}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'tv-code-error' : undefined}
            />
            {error && (
              <p className="field-error" id="tv-code-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-secondary button-xl" type="submit">
              Show this room <IconArrow size={19} />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
