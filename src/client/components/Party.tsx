import { useEffect, useRef, useState } from 'react';
import { REACTIONS, type PublicPlayer, type Reaction } from '../../shared/types';
import { useReactions } from '../lib/reactions';
import { IconSmile } from './icons';
import { Avatar } from './ui';

export function ReactionPicker({ onReact }: { onReact: (emoji: Reaction) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Stays open while reacting so people can tap several, and closes on any tap elsewhere.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="reaction-picker" ref={rootRef}>
      <button
        type="button"
        className={`icon-button ${open ? 'icon-button-on' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-label="React"
        aria-expanded={open}
      >
        <IconSmile size={19} />
      </button>
      {open && (
        <div className="reaction-tray" role="group" aria-label="Send a reaction">
          {REACTIONS.map((emoji) => (
            <button key={emoji} type="button" onClick={() => onReact(emoji)} aria-label={`React ${emoji}`}>
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReactionLayer({ players }: { players: PublicPlayer[] }) {
  const reactions = useReactions();
  return (
    <div className="reaction-layer" aria-hidden="true">
      {reactions.map((reaction) => {
        const player = players.find((item) => item.id === reaction.by);
        return (
          <span className="reaction-float" key={reaction.seq} style={{ left: `${reaction.x}%` }}>
            <span className="reaction-emoji">{reaction.emoji}</span>
            {player && (
              <span className="reaction-name" style={{ borderColor: player.color }}>
                {player.name}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

export function hasScores(players: PublicPlayer[]): boolean {
  return players.some((player) => player.points > 0);
}

export function Scoreboard({ players, meId }: { players: PublicPlayer[]; meId?: string }) {
  const ranked = [...players].sort((a, b) => b.points - a.points);
  return (
    <ol className="scoreboard" aria-label="Running score">
      {ranked.map((player) => (
        <li key={player.id}>
          <span className="scoreboard-place">
            {player.points > 0 && 1 + ranked.filter((other) => other.points > player.points).length}
          </span>
          <Avatar avatar={player.avatar} color={player.color} size={26} />
          <span className="scoreboard-name">
            {player.name}
            {player.id === meId && <em>you</em>}
          </span>
          {player.gained > 0 && <span className="scoreboard-gained">+{player.gained}</span>}
          <strong>{player.points}</strong>
        </li>
      ))}
    </ol>
  );
}
