import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  memoryCardFace,
  type MemoryPublicState
} from '../../shared/memory';
import { classNames } from '../lib/format';
import { useCursorEmitter } from '../lib/cursors';
import { PresenceLayer } from './PresenceLayer';

export interface MemoryPlayerInfo {
  id: string;
  name: string;
  color: string;
}

export interface MemoryBoardProps {
  memory: MemoryPublicState;
  youId: string;
  playersById: Map<string, MemoryPlayerInfo>;
  /** Estimated server timestamp (`Date.now() + serverOffset`). */
  nowMs: number;
  disabled?: boolean;
  inCooldown?: boolean;
  onFlip: (index: number) => void;
  onCursor?: (x: number, y: number) => void;
}

export function MemoryBoard({
  memory,
  youId,
  playersById,
  nowMs,
  disabled = false,
  inCooldown = false,
  onFlip,
  onCursor
}: MemoryBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [fitWidth, setFitWidth] = useState<number | null>(null);
  const cursorHandlers = useCursorEmitter(onCursor, disabled);

  const cols = memory.cols;
  const rows = memory.rows;
  const totalCards = cols * rows;

  // Map card index -> mismatch cooldownUntil for rendering red pulse + progress bar.
  const mismatchCooldownByCard = useMemo(() => {
    const map = new Map<number, number>();
    for (const player of Object.values(memory.players)) {
      if (!player.mismatchPair || player.cooldownUntil === null) continue;
      if (nowMs >= player.cooldownUntil) continue;
      map.set(player.mismatchPair[0], player.cooldownUntil);
      map.set(player.mismatchPair[1], player.cooldownUntil);
    }
    return map;
  }, [memory.players, nowMs]);

  // Fit the rectangular card grid inside the stage and viewport height so even
  // 8×8 (64) and 10×8 (80) boards remain comfortable without awkward scrolling.
  useLayoutEffect(() => {
    const stage = boardRef.current?.parentElement?.parentElement;
    if (!stage) return;
    const aspect = cols / rows;
    const update = () => {
      const style = getComputedStyle(stage);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const stageTop = stage.getBoundingClientRect().top + window.scrollY;
      const viewportH = window.visualViewport?.height ?? window.innerHeight;
      const compact = window.innerWidth <= 720;
      const availableH = Math.max(240, viewportH - stageTop - (compact ? 28 : 56));
      const stageW = Math.max(220, stage.clientWidth - padX);
      const maxCardW = totalCards >= 64 ? 92 : totalCards >= 36 ? 104 : 122;
      const gap = totalCards >= 64 ? 5 : totalCards >= 36 ? 6 : 8;
      const naturalMaxW = cols * maxCardW + (cols - 1) * gap;
      const fit = Math.floor(Math.min(stageW, availableH * aspect, naturalMaxW));
      setFitWidth((prev) => (prev === fit ? prev : fit));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [cols, rows, totalCards]);

  const boardStyle = {
    '--mem-cols': cols,
    '--mem-rows': rows,
    width: fitWidth ? `${fitWidth}px` : undefined
  } as CSSProperties;

  const densityClass =
    totalCards >= 64 ? 'mem-board-ultra' : totalCards >= 36 ? 'mem-board-dense' : '';

  return (
    <div className="mem-board-wrap">
      <div
        ref={boardRef}
        className={classNames('mem-board', densityClass)}
        style={boardStyle}
        role="grid"
        aria-label={`Memory board, ${cols} by ${rows}, ${memory.pairs - memory.matchedPairs} pairs remaining`}
        onPointerMove={cursorHandlers.onPointerMove}
        onPointerLeave={cursorHandlers.onPointerLeave}
      >
        {memory.cards.map((card) => {
          const isMatched = card.matchedBy !== null;
          const isFlipped = !isMatched && card.flippedBy !== null;
          const isRevealed = (isMatched || isFlipped) && card.pairId !== null;
          const face = isRevealed ? memoryCardFace(card.pairId!) : null;
          const ownerId = card.matchedBy ?? card.flippedBy;
          const owner = ownerId ? playersById.get(ownerId) : undefined;
          const isSelf = ownerId === youId;
          const isOtherFlipped = isFlipped && !isSelf;

          const mismatchUntil = mismatchCooldownByCard.get(card.index);
          const isMismatch = mismatchUntil !== undefined;
          const remainingRatio = isMismatch
            ? Math.max(0, Math.min(1, (mismatchUntil - nowMs) / Math.max(1, memory.revealMs)))
            : 0;

          const cardDisabled =
            disabled || isMatched || (isFlipped && !isSelf) || (inCooldown && !isSelf) || card.flippedBy === youId;

          const ariaLabel = isMatched && face
            ? `Card ${card.index + 1}, matched ${face.label}${owner ? ` by ${owner.name}` : ''}`
            : isFlipped && face
              ? `Card ${card.index + 1}, ${face.label}${isSelf ? ', flipped by you' : owner ? `, flipped by ${owner.name}` : ''}${isMismatch ? ', no match' : ''}`
              : `Card ${card.index + 1}, face down`;

          const cardStyle = owner
            ? ({ '--mem-owner': owner.color } as CSSProperties)
            : undefined;

          return (
            <button
              key={card.index}
              type="button"
              className={classNames(
                'mem-card',
                isFlipped && 'mem-card-flipped',
                isMatched && 'mem-card-matched',
                isSelf && isFlipped && 'mem-card-self',
                isOtherFlipped && 'mem-card-other',
                isMismatch && 'mem-card-mismatch'
              )}
              style={cardStyle}
              data-index={card.index}
              disabled={cardDisabled}
              aria-label={ariaLabel}
              aria-pressed={isFlipped}
              onClick={() => {
                if (cardDisabled) return;
                onFlip(card.index);
              }}
            >
              <span className="mem-card-inner">
                <span className="mem-face mem-face-back" aria-hidden="true">
                  <span className="mem-card-back-mark" />
                </span>
                <span className="mem-face mem-face-front" aria-hidden="true">
                  {face && <span className="mem-glyph">{face.glyph}</span>}
                  {owner && isOtherFlipped && (
                    <span
                      className="mem-owner-dot"
                      title={owner.name}
                    />
                  )}
                  {isMatched && (
                    <span className="mem-matched-check">✓</span>
                  )}
                  {isMismatch && (
                    <span className="mem-card-timer">
                      <span
                        className="mem-card-timer-fill"
                        style={{ transform: `scaleX(${remainingRatio})` }}
                      />
                    </span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
        {onCursor && <PresenceLayer />}
      </div>
    </div>
  );
}
