import { useEffect, useMemo, useState } from 'react';
import {
  WORDSEARCH_MODE_LABELS,
  WORDSEARCH_PRESETS,
  type WordSearchPublicState
} from '../../shared/wordsearch';
import { getWordSearchLeaderboard } from '../../shared/engine/wordsearch';
import { GameHud, HudEndGame, HudLiveTimer, HudMode } from './GameHud';
import { WordSearchBoard, type WordSearchPlayerMeta } from './WordSearchBoard';
import '../wordsearch.css';

export interface WordSearchFeedback {
  kind: 'claim' | 'already_claimed' | 'invalid' | 'locked_out';
  text: string;
  at: number;
}

export interface WordSearchGameProps {
  /** Public client-safe Word Search state (coordinates stripped for unclaimed words). */
  state: WordSearchPublicState;
  /** Map of playerId -> display metadata (`name`, `color`, optional `avatar`). */
  players: Record<string, WordSearchPlayerMeta>;
  /** Local player id. */
  meId: string;
  /** Whether the local client is connected and allowed to claim. */
  canPlay: boolean;
  /** Server-host end game callback (optional). */
  onEndGame?: () => void;
  /** Called when the local player drags or clicks a straight line of cells. */
  onClaim: (r1: number, c1: number, r2: number, c2: number) => void;
  /** Optional cursor emitter callback for live presence layer. */
  onCursor?: (x: number, y: number) => void;
  /** Optional local lockout timestamp (ms, server clock). Defaults to `state.scores[meId]?.lockoutUntil`. */
  lockoutUntil?: number | null;
  /** Server clock offset in ms (`serverNow - Date.now()`). */
  serverOffset?: number;
  /** Optional paused timestamp (ms, server clock) to freeze HUD timer. */
  pausedAt?: number;
  /** Optional transient status message (e.g. "+60 TIGER · 1.5x" or "Already found!"). */
  feedback?: WordSearchFeedback | null;
  /** Show an overlay when the game is resuming from pause. */
  resuming?: boolean;
}

export function WordSearchGame({
  state,
  players,
  meId,
  canPlay,
  onEndGame,
  onClaim,
  onCursor,
  lockoutUntil,
  serverOffset = 0,
  pausedAt,
  feedback,
  resuming = false
}: WordSearchGameProps) {
  const effectiveLockout = lockoutUntil ?? state.scores[meId]?.lockoutUntil ?? null;
  const [lockoutLeftMs, setLockoutLeftMs] = useState(0);

  useEffect(() => {
    if (!effectiveLockout) {
      setLockoutLeftMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, effectiveLockout - (Date.now() + serverOffset));
      setLockoutLeftMs(left);
      return left;
    };
    if (tick() <= 0) return;
    const timer = window.setInterval(() => {
      if (tick() <= 0) window.clearInterval(timer);
    }, 80);
    return () => window.clearInterval(timer);
  }, [effectiveLockout, serverOffset]);

  // Build live leaderboard including every known player (even with 0 points yet)
  const leaderboard = useMemo(() => {
    const scored = getWordSearchLeaderboard(state);
    const seen = new Set(scored.map((e) => e.playerId));
    const extras = Object.keys(players)
      .filter((id) => !seen.has(id))
      .map((playerId) => ({
        playerId,
        score: 0,
        wordsFound: 0,
        longestWord: '',
        bestStreak: 0
      }));
    return [...scored, ...extras];
  }, [state, players]);

  const totalWords = state.words.length;
  const foundWords = state.words.filter((w) => w.claimedBy !== null).length;
  const preset = WORDSEARCH_PRESETS[state.preset];
  const modeLabel = WORDSEARCH_MODE_LABELS[state.mode];
  const isPaused = Boolean(pausedAt) && !state.finished;

  return (
    <section className={`ws-game ${state.finished ? 'ws-game-final' : ''}`} aria-label="Word Search">
      <GameHud
        left={
          <>
            {isPaused && <span className="live-pill">PAUSED</span>}
            <HudLiveTimer
              startedAt={state.startedAt}
              endedAt={state.endedAt}
              pausedAt={isPaused ? pausedAt : undefined}
              serverOffset={serverOffset}
            />
            <HudMode>
              Word Search · {preset.label}
            </HudMode>
          </>
        }
        center={
          <span className="hud-progress" aria-live="polite">
            <strong>{foundWords}</strong>
            <span>
              /{totalWords}
              <span className="hud-verbose"> words</span>
            </span>
          </span>
        }
        right={
          <>
            <span className="hud-verbose">{state.themeLabel}</span>
            {onEndGame && <HudEndGame onClick={onEndGame} />}
          </>
        }
      />

      {/* Compact live scoreboard strip */}
      <div className="ws-scoreboard" role="list" aria-label="Live scores">
        {leaderboard.map((entry, idx) => {
          const meta = players[entry.playerId];
          const color = meta?.color ?? 'var(--accent)';
          const name = meta?.name ?? 'Player';
          const scoreState = state.scores[entry.playerId];
          const streak = scoreState?.streak ?? 0;
          const isMe = entry.playerId === meId;
          return (
            <div
              key={entry.playerId}
              role="listitem"
              className={`ws-score-chip ${isMe ? 'ws-score-chip-me' : ''}`}
              style={{ borderColor: idx === 0 && entry.score > 0 ? color : undefined }}
            >
              <span className="ws-score-dot" style={{ backgroundColor: color }} aria-hidden="true" />
              <span className="ws-score-name">{name}</span>
              <strong className="ws-score-pts">{entry.score}</strong>
              {streak >= 2 && (
                <span className="ws-streak-badge" title={`Active streak: ${streak}`}>
                  {streak >= 3 ? '2×' : '1.5×'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Transient feedback / lockout banner */}
      <div className="ws-status-bar" aria-live="polite">
        {lockoutLeftMs > 0 ? (
          <span className="ws-status-pill ws-status-lockout">
            Cooldown {(lockoutLeftMs / 1000).toFixed(1)}s
          </span>
        ) : feedback ? (
          <span className={`ws-status-pill ws-status-${feedback.kind}`}>{feedback.text}</span>
        ) : (
          <span className="ws-status-hint">
            Category: <strong>{state.themeLabel}</strong> · {modeLabel.label}
          </span>
        )}
      </div>

      <div className="ws-layout">
        <div className="ws-stage">
          <WordSearchBoard
            state={state}
            players={players}
            meId={meId}
            disabled={!canPlay || resuming || isPaused}
            lockoutUntil={effectiveLockout}
            serverOffset={serverOffset}
            onClaim={onClaim}
            onCursor={onCursor}
          />
          {resuming && (
            <div className="ws-overlay-msg">
              <span>Table resuming…</span>
            </div>
          )}
          {state.finished && (
            <div className="ws-overlay-msg ws-overlay-done">
              <span>All words found!</span>
            </div>
          )}
        </div>

        <aside className="ws-sidebar" aria-label="Word bank">
          <div className="ws-sidebar-head">
            <span className="ws-theme-badge">{state.themeLabel}</span>
            <span className="ws-count-badge">
              {foundWords}/{totalWords}
            </span>
          </div>

          <ul className="ws-word-list">
            {state.words.map((w, index) => {
              const claimed = w.claimedBy !== null;
              const claimer = claimed && w.claimedBy ? players[w.claimedBy] : undefined;
              const claimColor = claimer?.color ?? 'var(--accent)';
              return (
                <li
                  key={`${w.word ?? 'hidden'}-${index}`}
                  className={[
                    'ws-word-item',
                    claimed && 'ws-word-claimed',
                    !claimed && w.word === null && 'ws-word-hidden'
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span
                    className="ws-word-dot"
                    style={claimed ? { backgroundColor: claimColor } : undefined}
                    aria-hidden="true"
                  />
                  {w.word !== null ? (
                    <span className="ws-word-text">{w.word}</span>
                  ) : (
                    <span className="ws-word-blanks" aria-label={`${w.length} letters`}>
                      {'•'.repeat(w.length)}
                      <small>{w.length}</small>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="ws-sidebar-note">
            No turns. Race to find each word first. Back-to-back finds within 10s build a
            1.5× or 2× streak. Wrong drags trigger a brief cooldown.
          </p>
        </aside>
      </div>
    </section>
  );
}
