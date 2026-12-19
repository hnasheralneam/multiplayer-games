import { useEffect, useMemo, useState } from 'react';
import {
  MEMORY_PRESETS,
  type MemoryPublicState
} from '../../shared/memory';
import { classNames } from '../lib/format';
import { GameHud, HudEndGame, HudLiveTimer, HudMode } from './GameHud';
import { MemoryBoard, type MemoryPlayerInfo } from './MemoryBoard';
import { useResuming } from './ui';
import '../memory.css';

export interface MemoryGameProps {
  memory: MemoryPublicState;
  players: Array<MemoryPlayerInfo & { role?: string }>;
  you: { id: string; name: string; color: string; role: string };
  hostId: string;
  roomStatus: 'lobby' | 'countdown' | 'playing' | 'results';
  connected: boolean;
  serverOffset: number;
  pausedAt?: number;
  resumeAt?: number;
  onFlip: (index: number) => void;
  onCursor?: (x: number, y: number) => void;
  onEndGame?: () => void;
}

export function MemoryGame({
  memory,
  players,
  you,
  hostId,
  roomStatus,
  connected,
  serverOffset,
  pausedAt,
  resumeAt,
  onFlip,
  onCursor,
  onEndGame
}: MemoryGameProps) {
  const resuming = useResuming(resumeAt, serverOffset);
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffset);

  const hasActiveCooldown = useMemo(() => {
    const serverNow = Date.now() + serverOffset;
    return Object.values(memory.players).some(
      (p) => p.cooldownUntil !== null && p.cooldownUntil > serverNow
    );
  }, [memory.players, serverOffset]);

  // Smoothly animate mismatch cooldown bars and automatically unlock your
  // controls the moment `cooldownUntil` expires.
  useEffect(() => {
    setNowMs(Date.now() + serverOffset);
    if (!hasActiveCooldown) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffset);
    }, 60);
    return () => window.clearInterval(id);
  }, [hasActiveCooldown, serverOffset, memory.players]);

  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players]
  );

  const leaderboard = useMemo(() => {
    const entries = players
      .filter((p) => p.role !== 'spectator' || Boolean(memory.players[p.id]))
      .map((p) => {
        const stats = memory.players[p.id];
        return {
          player: p,
          score: stats?.score ?? 0,
          matches: stats?.matches ?? 0,
          attempts: stats?.attempts ?? 0,
          streak: stats?.streak ?? 0,
          cooldownUntil: stats?.cooldownUntil ?? null
        };
      });
    entries.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.matches !== a.matches) return b.matches - a.matches;
      return a.player.name.localeCompare(b.player.name);
    });
    return entries;
  }, [players, memory.players]);

  const preset = MEMORY_PRESETS[memory.preset];
  const yourState = memory.players[you.id];
  const yourCooldownUntil = yourState?.cooldownUntil ?? null;
  const yourCooldownLeft =
    yourCooldownUntil !== null ? Math.max(0, yourCooldownUntil - nowMs) : 0;
  const inCooldown = yourCooldownLeft > 0;
  const cooldownRatio =
    inCooldown ? Math.min(1, yourCooldownLeft / Math.max(1, memory.revealMs)) : 0;

  const pairsLeft = Math.max(0, memory.pairs - memory.matchedPairs);
  const paused = Boolean(pausedAt) && roomStatus === 'playing';
  const final = memory.finished || roomStatus === 'results';
  const canPlay =
    connected && roomStatus === 'playing' && !memory.finished && you.role === 'player' && !resuming;

  const revealSeconds = (memory.revealMs / 1000).toFixed(1).replace(/\.0$/, '');

  return (
    <section
      className={classNames('mem-game', final && 'mem-game-final')}
      aria-label="Memory"
    >
      <GameHud
        left={
          <>
            {paused && <span className="live-pill">PAUSED</span>}
            {memory.startedAt !== undefined && (
              <HudLiveTimer
                startedAt={memory.startedAt}
                endedAt={memory.endedAt ?? undefined}
                pausedAt={paused ? pausedAt : undefined}
                serverOffset={serverOffset}
              />
            )}
            <HudMode>
              Memory · {preset.label} ({memory.cols}×{memory.rows})
            </HudMode>
          </>
        }
        center={
          <span className="hud-progress" aria-live="polite">
            <strong>{memory.matchedPairs}</strong>
            <span>
              /{memory.pairs}
              <span className="hud-verbose"> pairs</span>
            </span>
          </span>
        }
        right={
          <>
            <span className="hud-verbose">
              {pairsLeft} {pairsLeft === 1 ? 'pair' : 'pairs'} left
            </span>
            {onEndGame && you.id === hostId && <HudEndGame onClick={onEndGame} />}
          </>
        }
      />

      <div className="mem-strip">
        <div className="mem-scores" aria-label="Scoreboard">
          {leaderboard.map(({ player, score, matches, streak, cooldownUntil }) => {
            const isSelf = player.id === you.id;
            const cooling = cooldownUntil !== null && cooldownUntil > nowMs;
            return (
              <div
                key={player.id}
                className={classNames(
                  'mem-score-pill',
                  isSelf && 'mem-score-pill-self',
                  cooling && 'mem-score-pill-cooldown'
                )}
              >
                <span
                  className="mem-score-dot"
                  style={{ background: player.color }}
                  aria-hidden="true"
                />
                <span className="mem-score-name">{player.name}</span>
                <span className="mem-score-val">{score}</span>
                <span className="mem-score-meta">
                  {matches}p
                </span>
                {streak >= 2 && (
                  <span className="mem-score-streak" title={`${streak} in a row`}>
                    🔥{streak}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {inCooldown ? (
          <div className="mem-cooldown-status" role="status" aria-live="polite">
            <span>Cooling down… {(yourCooldownLeft / 1000).toFixed(1)}s</span>
            <span className="mem-cooldown-track" aria-hidden="true">
              <span
                className="mem-cooldown-fill"
                style={{ transform: `scaleX(${cooldownRatio})` }}
              />
            </span>
          </div>
        ) : (
          <span className="mem-hint">
            No turns. Race to match pairs. Misses stay open {revealSeconds}s before flipping back.
          </span>
        )}
      </div>

      <div className="mem-stage">
        <MemoryBoard
          memory={memory}
          youId={you.id}
          playersById={playersById}
          nowMs={nowMs}
          disabled={!canPlay}
          inCooldown={inCooldown}
          onFlip={onFlip}
          onCursor={onCursor}
        />

        {resuming && (
          <div className="mem-overlay">
            <span>Table resuming…</span>
          </div>
        )}
        {final && (
          <div className="mem-overlay mem-overlay-done">
            <span>All pairs matched!</span>
          </div>
        )}
      </div>
    </section>
  );
}
