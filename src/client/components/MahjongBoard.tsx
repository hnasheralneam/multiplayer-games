import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  MAHJONG_LAYOUTS,
  freeTileIndices,
  mahjongTileCols,
  mahjongTileLayers,
  mahjongTileRows,
  tileFamily,
  tileGlyph,
  tileLabel,
  tilesMatch,
  type MahjongTilePos
} from '../../shared/mahjong';
import type { PublicMahjong } from '../../shared/types';
import { useCursorEmitter } from '../lib/cursors';
import { classNames } from '../lib/format';
import { PresenceLayer } from './PresenceLayer';

const TILE_RATIO = 1.18;
const DEPTH_RATIO = 0.145;

interface Props {
  mahjong: PublicMahjong;
  selected: number | null;
  disabled?: boolean;
  selectionsByTile?: Map<number, Array<{ id: string; color: string; name: string; self?: boolean }>>;
  onSelect: (index: number | null) => void;
  onMatch: (a: number, b: number) => void;
  onCursor?: (x: number, y: number) => void;
}

function TileFace({ type }: { type: number }) {
  const family = tileFamily(type);
  if (family === 'circle' || family === 'bamboo') {
    const rank = (type % 9) + 1;
    return (
      <span
        className={`mj-face mj-face-${family} mj-face-rank${rank}`}
        aria-hidden="true"
      >
        {Array.from({ length: rank }, (_, pip) => (
          <i key={pip} className="mj-pip" />
        ))}
      </span>
    );
  }
  if (family === 'character') {
    return (
      <span className="mj-face mj-face-character" aria-hidden="true">
        <strong>{tileGlyph(type)}</strong>
        <span>萬</span>
      </span>
    );
  }
  if (family === 'dragon') {
    const variant = type - 31;
    return (
      <span
        className={classNames(
          'mj-face',
          'mj-face-dragon',
          variant === 0 && 'mj-face-dragon-red',
          variant === 1 && 'mj-face-dragon-green',
          variant === 2 && 'mj-face-whitedragon'
        )}
        aria-hidden="true"
      >
        {variant === 2 ? null : tileGlyph(type)}
      </span>
    );
  }
  return (
    <span className={`mj-face mj-face-${family}`} aria-hidden="true">
      <span className="mj-face-glyph">{tileGlyph(type)}</span>
    </span>
  );
}

export const MahjongBoard = memo(function MahjongBoard({
  mahjong,
  selected,
  disabled = false,
  selectionsByTile,
  onSelect,
  onMatch,
  onCursor
}: Props) {
  const layout = MAHJONG_LAYOUTS[mahjong.layout];
  const cursorHandlers = useCursorEmitter(onCursor, disabled);
  const cols = mahjongTileCols(mahjong.layout);
  const rows = mahjongTileRows(mahjong.layout);
  const maxLayer = mahjongTileLayers(mahjong.layout) - 1;
  const totalW = cols + (maxLayer + 1) * DEPTH_RATIO;
  const totalH = rows * TILE_RATIO + (maxLayer + 1) * DEPTH_RATIO;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [fitWidth, setFitWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const stage = boardRef.current?.parentElement;
    if (!stage) return;
    const aspect = totalW / totalH;
    const update = () => {
      const stageTop = stage.getBoundingClientRect().top + window.scrollY;
      const viewportH = window.visualViewport?.height ?? window.innerHeight;
      const availableH = Math.max(260, viewportH - stageTop - 108);
      const stageW = stage.clientWidth - 52;
      const width = Math.floor(Math.max(420, Math.min(stageW, availableH * aspect)));
      setFitWidth((prev) => (prev === width ? prev : width));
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
  }, [totalW, totalH]);

  const freeSet = useMemo(
    () => new Set(freeTileIndices(mahjong.layout, mahjong.tiles)),
    [mahjong.layout, mahjong.tiles]
  );

  const selectedType = selected !== null ? mahjong.tiles[selected] : -1;
  const [shakeIndex, setShakeIndex] = useState<number | null>(null);
  const shakeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shakeTimer.current) clearTimeout(shakeTimer.current);
    };
  }, []);

  const shake = (index: number) => {
    if (shakeTimer.current) return;
    setShakeIndex(index);
    shakeTimer.current = setTimeout(() => {
      shakeTimer.current = null;
      setShakeIndex(null);
    }, 340);
  };

  const clickTile = (index: number) => {
    if (disabled) return;
    if (!freeSet.has(index)) {
      shake(index);
      return;
    }
    if (selected === index) {
      onSelect(null);
      return;
    }
    if (selected !== null && selectedType >= 0 && tilesMatch(selectedType, mahjong.tiles[index])) {
      onMatch(selected, index);
      onSelect(null);
      return;
    }
    onSelect(index);
  };

  const tileStyle = (pos: MahjongTilePos, isSelected: boolean): CSSProperties => {
    const shift = (maxLayer - pos.l) * DEPTH_RATIO;
    const xUnits = shift + pos.x / 2;
    const yUnits = shift + (pos.y / 2) * TILE_RATIO;
    return {
      left: `${(xUnits / totalW) * 100}%`,
      top: `${(yUnits / totalH) * 100}%`,
      zIndex: pos.l * 1000 + (isSelected ? 950 : pos.y * 64 + pos.x)
    };
  };

  const boardStyle = {
    '--mj-cols': cols,
    '--mj-tile-w': `${(1 / totalW) * 100}%`,
    '--mj-tile-h': `${(TILE_RATIO / totalH) * 100}%`,
    '--mj-d': `${(DEPTH_RATIO / totalW) * 100}cqw`,
    aspectRatio: `${totalW} / ${totalH}`,
    width: fitWidth ? `${fitWidth}px` : undefined
  } as CSSProperties;

  return (
    <div
      ref={boardRef}
      className="mahjong-board"
      style={boardStyle}
      aria-label="Mahjongg board"
      onPointerMove={cursorHandlers.onPointerMove}
      onPointerLeave={cursorHandlers.onPointerLeave}
    >
      {mahjong.tiles.map((type, index) => {
        if (type < 0) return null;
        const pos = layout.positions[index];
        const free = freeSet.has(index);
        const isSelected = selected === index;
        const selectors = selectionsByTile?.get(index) ?? [];
        const others = selectors.filter((selector) => !selector.self);
        const remoteLabel =
          others.length > 0
            ? `, selected by ${others.map((selector) => selector.name).join(', ')}`
            : '';
        return (
          <button
            key={index}
            type="button"
            className={classNames(
              'mj-tile',
              `mj-tile-l${pos.l}`,
              isSelected && 'mj-tile-selected',
              shakeIndex === index && 'mj-tile-shake'
            )}
            style={tileStyle(pos, isSelected)}
            data-index={index}
            onClick={() => clickTile(index)}
            disabled={disabled}
            aria-disabled={!free}
            aria-label={`${tileLabel(type)}${free ? '' : ', covered'}${remoteLabel}`}
            aria-pressed={isSelected}
          >
            <TileFace type={type} />
            {selectors.length > 0 && (
              <span className="mj-tile-select-outlines" aria-hidden="true">
                {selectors.map((selector, ring) => {

                  const inset = 1 + ring * 5;
                  return (
                    <span
                      key={selector.id}
                      className="mj-tile-select-outline"
                      style={{
                        borderColor: selector.color,
                        inset: `${inset}px`,
                        borderRadius: Math.max(3, 7 - inset)
                      }}
                    />
                  );
                })}
              </span>
            )}
          </button>
        );
      })}
      {onCursor && <PresenceLayer />}
    </div>
  );
});
