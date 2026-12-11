import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PublicRoom } from '../../shared/types';
import { GAME_META } from '../../shared/types';
import { fetchConfig } from '../lib/api';
import { copyText } from '../lib/copy';
import {
  IconCheck,
  IconCopy,
  IconLink,
  IconQR,
  IconShare,
  IconX
} from './icons';
import { QRCodeImage } from './ui';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function isPrivateHost(host: string): boolean {
  return (
    LOCAL_HOSTS.has(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local')
  );
}

export function InvitePanel({ room }: { room: PublicRoom }) {
  const [lanHost, setLanHost] = useState<string | null>(null);
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  const [showJoinScreen, setShowJoinScreen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    []
  );

  const localHost = LOCAL_HOSTS.has(window.location.hostname);

  useEffect(() => {
    if (!localHost) return;
    let cancelled = false;
    fetchConfig().then((config) => {
      if (!cancelled) setLanHost(config.lanHost);
    });
    return () => {
      cancelled = true;
    };
  }, [localHost]);

  const joinScreenRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showJoinScreen) return;
    // Mirror Modal: initial focus, a Tab trap, and focus restore on close —
    // the portal is a dialog, but without these keyboard users were stuck.
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        joinScreenRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      );
    const timer = window.setTimeout(() => focusables()[0]?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowJoinScreen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
      previous?.focus?.();
    };
  }, [showJoinScreen]);

  const port = window.location.port ? `:${window.location.port}` : '';
  const origin =
    localHost && lanHost
      ? `${window.location.protocol}//${lanHost}${port}`
      : window.location.origin;
  const url = `${origin}/r/${room.code}`;
  const host = room.players.find((player) => player.isHost);
  const roomName = host ? `${host.name}'s room` : `Room ${room.code}`;
  const isLan = window.location.protocol === 'http:' && isPrivateHost(window.location.hostname);
  const canShare = typeof navigator.share === 'function' && window.isSecureContext;
  const full = room.players.length >= room.settings.maxPlayers;

  const flash = (kind: 'link' | 'code') => {
    setCopied(kind);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(null), 2100);
  };

  const copy = async (text: string, kind: 'link' | 'code') => {
    const ok = await copyText(text);
    if (ok) {
      setFallback(null);
      flash(kind);
    } else {
      setFallback(text);
    }
  };

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await navigator.share({
        title: `${GAME_META[room.settings.game].label}, together`,
        text: `Join my ${GAME_META[room.settings.game].label} room`,
        url
      });
    } catch {
    } finally {
      setSharing(false);
    }
  };

  const joinScreen = showJoinScreen
    ? createPortal(
        <div
          ref={joinScreenRef}
          className="join-screen"
          role="dialog"
          aria-modal="true"
          aria-label="Join screen"
        >
          <button
            className="join-screen-close icon-button"
            onClick={() => setShowJoinScreen(false)}
            aria-label="Close join screen"
          >
            <IconX size={22} />
          </button>
          <span className="eyebrow">
            <span className="eyebrow-dot" /> Scan to join
          </span>
          <h2>{roomName}</h2>
          <div className="join-screen-qr">
            <QRCodeImage text={url} size={300} />
          </div>
          <div className="join-screen-code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
            {room.code.split('').map((character, index) => (
              <span key={index}>{character}</span>
            ))}
          </div>
          <p className="join-screen-note">Scan with your camera, or just say the code.</p>
          <div className="join-screen-url">{url}</div>
          {isLan && <span className="lan-chip">Same Wi-Fi as the host</span>}
          <button className="button button-primary" onClick={() => setShowJoinScreen(false)}>
            Done
          </button>
        </div>,
        document.body
      )
    : null;

  return (
    <section className="invite-panel" aria-label="Invite players">
      <div className="invite-body">
        <div className="invite-qr">
          <QRCodeImage text={url} size={142} />
        </div>

        <div className="invite-info">
          <div className="invite-code-row">
            <button
              className="invite-code"
              onClick={() => void copy(room.code, 'code')}
              aria-label={`Copy room code ${room.code}`}
              title="Copy the code"
            >
              {room.code.split('').map((character, index) => (
                <span key={index}>{character}</span>
              ))}
            </button>
            {copied === 'code' && <span className="invite-note">Code copied</span>}
          </div>

          <div className="invite-link-row">
            <div className="invite-link">
              <IconLink size={15} />
              <span>{url.replace(/^https?:\/\//, '')}</span>
            </div>
            <button className="button button-primary button-sm" onClick={() => void copy(url, 'link')}>
              {copied === 'link' ? <IconCheck size={16} /> : <IconCopy size={16} />}
              {copied === 'link' ? 'Copied' : 'Copy link'}
            </button>
          </div>

          <div className="invite-actions">
            <button className="button button-secondary button-sm" onClick={() => setShowJoinScreen(true)}>
              <IconQR size={16} /> Show join screen
            </button>
            {canShare && (
              <button
                className="button button-ghost button-sm"
                onClick={() => void share()}
                disabled={sharing}
              >
                <IconShare size={16} /> Share
              </button>
            )}
          </div>

          {full && (
            <p className="invite-note">Every seat is taken — the link revives if one opens.</p>
          )}
        </div>
      </div>

      {fallback && (
        <div className="copy-fallback" role="status">
          <label htmlFor="copy-fallback-input">Copy this by hand:</label>
          <input
            id="copy-fallback-input"
            value={fallback}
            readOnly
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
          />
          <span>Press ⌘C / Ctrl+C</span>
        </div>
      )}

      {joinScreen}
    </section>
  );
}
