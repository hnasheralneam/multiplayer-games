import { useEffect, useRef } from 'react';
import type { PublicPlayer, RoomStatus } from '../../shared/types';
import { Avatar, Logo, ThemeToggle } from './ui';
import { IconCopy, IconGear, IconUsers, IconX } from './icons';

export function RoomChrome({
  code,
  status,
  count,
  max,
  isHost,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onInvite,
  onCopyCode,
  onLeave,
  onCloseRoom,
  onReturnLobby,
  solo,
  players,
  centerSlotRef,
  sideSlotRef
}: {
  code: string;
  status: RoomStatus;
  count: number;
  max: number;
  isHost: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onInvite: () => void;
  onCopyCode: () => void;
  onLeave: () => void;
  onCloseRoom: () => void;
  onReturnLobby: () => void;
  solo?: boolean;
  players?: PublicPlayer[];
  centerSlotRef?: (el: HTMLDivElement | null) => void;
  sideSlotRef?: (el: HTMLDivElement | null) => void;
}) {

  const onCloseMenuRef = useRef(onCloseMenu);
  onCloseMenuRef.current = onCloseMenu;
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseMenuRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <header className="room-bar">
      <div className="room-bar-start">
        <Logo small />

        {!solo && status !== 'lobby' && (
          <button className="room-code" onClick={onCopyCode} aria-label={`Copy room code ${code}`}>
            <span>ROOM</span>
            <strong>{code}</strong>
            <IconCopy size={14} />
          </button>
        )}

        {!solo && status !== 'lobby' && players && players.length > 0 && (
          <div className="room-bar-players" aria-label="Players in this room">
            {players.map((player) => (
              <span
                className={`room-bar-player ${player.connected ? '' : 'room-bar-player-offline'}`}
                key={player.id}
                data-tip={player.isHost ? `${player.name} · host` : player.name}
                aria-label={player.isHost ? `${player.name}, host` : player.name}
              >
                <Avatar avatar={player.avatar} color={player.color} size={28} />
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="room-bar-middle">
        <div className="room-bar-hud" ref={centerSlotRef} />
      </div>

      <div className="room-bar-end">
        <div className="room-bar-info">
          <div className="room-bar-side" ref={sideSlotRef} />
          {!solo && (
            <span className="room-player-count">
              <IconUsers size={14} /> {count}/{max}
            </span>
          )}
        </div>

        <div className="room-bar-actions">
          <ThemeToggle />
          <button
            className={`icon-button ${menuOpen ? 'icon-button-on' : ''}`}
            onClick={onToggleMenu}
            aria-label="Room menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <IconX size={19} /> : <IconGear size={19} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <>
          <div className="menu-backdrop" onClick={onCloseMenu} />
          <div className="room-menu" role="menu">
            {!solo && (
              <button type="button" role="menuitem" onClick={onInvite}>
                Invite players
              </button>
            )}
            {isHost && status !== 'lobby' && (
              <button type="button" role="menuitem" onClick={onReturnLobby}>
                {status === 'countdown' ? 'Cancel the countdown' : 'Back to the lobby'}
              </button>
            )}
            {(!solo || (isHost && status !== 'lobby')) && <div className="menu-separator" />}
            <button type="button" role="menuitem" onClick={onLeave}>
              Leave room
            </button>
            {isHost && !solo && (
              <button type="button" role="menuitem" className="menu-danger" onClick={onCloseRoom}>
                Close room for everyone
              </button>
            )}
          </div>
        </>
      )}
    </header>
  );
}
