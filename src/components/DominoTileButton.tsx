import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { BoardSide, DominoTile } from '../game/dominoEngine';
import { getSkinSpec } from '../game/catalog';

interface DominoTileButtonProps {
  tile: DominoTile;
  skinId: string;
  playable: boolean;
  validSides?: BoardSide[];
  sameEnds?: boolean;
  boardEmpty?: boolean;
  selected: boolean;
  isDragging?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onHoverChange?: (hovered: boolean) => void;
  onDragStart?: (tile: DominoTile, clientX: number, clientY: number, rect: DOMRect) => void;
  onDragMove?: (clientX: number, clientY: number) => void;
  onDragEnd?: (tile: DominoTile, clientX: number, clientY: number) => void;
}

export function getPipPositions(n: number): Array<[number, number]> {
  switch (n) {
    case 1:
      return [[50, 50]];
    case 2:
      return [[24, 24], [76, 76]];
    case 3:
      return [[24, 24], [50, 50], [76, 76]];
    case 4:
      return [[24, 24], [76, 24], [24, 76], [76, 76]];
    case 5:
      return [[24, 24], [76, 24], [50, 50], [24, 76], [76, 76]];
    case 6:
      return [[24, 21], [76, 21], [24, 50], [76, 50], [24, 79], [76, 79]];
    default:
      return [];
  }
}

function PipHalfSvg({
  value,
  pipColor,
  isDarkSurface,
  halfClassName,
}: {
  value: number;
  pipColor: string;
  isDarkSurface: boolean;
  halfClassName: string;
}) {
  const pips = getPipPositions(value);
  return (
    <svg viewBox="0 0 100 100" className={halfClassName} aria-hidden="true">
      {pips.map(([cx, cy], idx) => (
        <g key={idx}>
          {/* Recessed drilled pip cavity shadow */}
          <circle
            cx={cx}
            cy={cy - 1.4}
            r={12.4}
            fill={isDarkSurface ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.28)'}
          />
          {/* Subtle lower bevel catchlight */}
          <circle
            cx={cx}
            cy={cy + 1.5}
            r={12.1}
            fill={isDarkSurface ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.72)'}
          />
          {/* Main lacquered pip */}
          <circle cx={cx} cy={cy} r={11.1} fill={pipColor} />
          {/* Tiny upper gloss speck */}
          <circle
            cx={cx - 3.2}
            cy={cy - 3.2}
            r={2.5}
            fill="rgba(255,255,255,0.34)"
          />
        </g>
      ))}
    </svg>
  );
}

export interface RealisticDominoFaceProps {
  firstPip: number;
  secondPip: number;
  skinId: string;
  orientation?: 'vertical' | 'horizontal';
  selected?: boolean;
  highlighted?: boolean;
  isDouble?: boolean;
  className?: string;
}

export function RealisticDominoFace({
  firstPip,
  secondPip,
  skinId,
  orientation = 'vertical',
  selected = false,
  highlighted = false,
  isDouble = firstPip === secondPip,
  className = '',
}: RealisticDominoFaceProps) {
  const skin = getSkinSpec(skinId);
  const isDarkSurface =
    skin.pattern === 'obsidian' ||
    skin.pattern === 'jade' ||
    skin.pattern === 'carey' ||
    skin.pattern === 'ruby' ||
    skin.pattern === 'sapphire' ||
    skin.pattern === 'carbon';
  const isHoriz = orientation === 'horizontal';

  const slabEdgeColor = isDarkSurface ? '#07090c' : '#b7ad96';
  const highlightRim = isDarkSurface ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.88)';
  const grooveShadow = isDarkSurface ? 'rgba(0,0,0,0.75)' : 'rgba(65,54,38,0.42)';

  return (
    <div
      style={{
        background: `linear-gradient(155deg, ${skin.bodyColor} 0%, ${skin.bodyColorEnd} 100%)`,
        borderColor: selected || highlighted ? '#f4d06f' : isDarkSurface ? 'rgba(255,255,255,0.22)' : '#cbc1aa',
        boxShadow: selected
          ? `0 6px 0 ${slabEdgeColor}, 0 18px 34px rgba(244,208,111,0.42), inset 0 1.5px 1px ${highlightRim}`
          : `0 4px 0 ${slabEdgeColor}, 0 10px 20px rgba(0,0,0,0.52), inset 0 1.5px 1px ${highlightRim}`,
      }}
      className={`relative flex ${isHoriz ? 'flex-row' : 'flex-col'} items-center justify-between w-full h-full rounded-[9px] sm:rounded-[11px] border-2 p-[3px] sm:p-1 overflow-hidden ${className}`}
    >
      {/* Subtle porcelain / resin surface sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            skin.pattern === 'carbon'
              ? 'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0 3px, rgba(0,0,0,0.06) 3px 6px), linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.14) 100%)'
              : 'linear-gradient(135deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.02) 45%, rgba(0,0,0,0.11) 100%)',
        }}
      />

      {/* Inner beveled border frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2.5px] rounded-[6px] sm:rounded-[8px] border"
        style={{
          borderColor: selected || isDouble ? `${skin.accentColor}88` : isDarkSurface ? `${skin.accentColor}44` : 'rgba(130,115,90,0.18)',
        }}
      />

      {/* Double subtle corner accents for visual distinction */}
      {isDouble && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 left-1 w-1 h-1 rounded-full opacity-75"
            style={{ backgroundColor: skin.accentColor }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 right-1 w-1 h-1 rounded-full opacity-75"
            style={{ backgroundColor: skin.accentColor }}
          />
        </>
      )}

      <PipHalfSvg
        value={firstPip}
        pipColor={skin.pipColor}
        isDarkSurface={isDarkSurface}
        halfClassName={isHoriz ? 'w-1/2 h-full relative z-10' : 'w-full h-1/2 relative z-10'}
      />

      {/* Carved center divider + metallic spinner pin */}
      <div
        aria-hidden="true"
        className={`relative shrink-0 z-10 flex items-center justify-center ${
          isHoriz ? 'h-[82%] w-[3px]' : 'w-[82%] h-[3px]'
        } rounded-full`}
        style={{
          background: isHoriz
            ? `linear-gradient(90deg, ${grooveShadow} 0%, ${skin.accentColor} 50%, ${highlightRim} 100%)`
            : `linear-gradient(180deg, ${grooveShadow} 0%, ${skin.accentColor} 50%, ${highlightRim} 100%)`,
        }}
      >
        <span
          className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-black/35 shadow-sm"
          style={{
            background: `radial-gradient(circle at 32% 32%, #fff3c4 0%, ${skin.accentColor} 60%, #5c4314 100%)`,
          }}
        />
      </div>

      <PipHalfSvg
        value={secondPip}
        pipColor={skin.pipColor}
        isDarkSurface={isDarkSurface}
        halfClassName={isHoriz ? 'w-1/2 h-full relative z-10' : 'w-full h-1/2 relative z-10'}
      />
    </div>
  );
}

export default function DominoTileButton({
  tile,
  skinId,
  playable,
  validSides = [],
  sameEnds = false,
  boardEmpty = false,
  selected,
  isDragging = false,
  disabled,
  onClick,
  onHoverChange,
  onDragStart,
  onDragMove,
  onDragEnd,
}: DominoTileButtonProps) {
  const skin = getSkinSpec(skinId);
  const pointerDownPosRef = useRef<{ x: number; y: number; rect: DOMRect } | null>(null);
  const didDragRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  let sideLabel: string | null = null;
  if (playable && !boardEmpty && validSides.length > 0) {
    if (validSides.length === 2 && !sameEnds) {
      sideLabel = 'I · D';
    } else if (validSides[0] === 'left') {
      sideLabel = 'IZQ';
    } else {
      sideLabel = 'DER';
    }
  }

  const isDouble = tile.a === tile.b;

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || !playable || e.button > 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY, rect };
    didDragRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const start = pointerDownPosRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dist = Math.hypot(dx, dy);
    if (!didDragRef.current && dist >= 9) {
      didDragRef.current = true;
      onDragStart?.(tile, e.clientX, e.clientY, start.rect);
    }
    if (didDragRef.current) {
      onDragMove?.(e.clientX, e.clientY);
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (start && didDragRef.current) {
      suppressNextClickRef.current = true;
      onDragEnd?.(tile, cancelled ? -9999 : e.clientX, cancelled ? -9999 : e.clientY);
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
    didDragRef.current = false;
  };

  return (
    <button
      type="button"
      onClick={() => {
        if (suppressNextClickRef.current) {
          suppressNextClickRef.current = false;
          return;
        }
        onClick();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onFocus={() => onHoverChange?.(true)}
      onBlur={() => onHoverChange?.(false)}
      disabled={disabled || !playable}
      aria-pressed={selected}
      aria-label={`Ficha ${tile.a}-${tile.b}${isDouble ? ' doble' : ''}${playable ? ', jugada válida' : ', no disponible'}`}
      data-testid={`hand-tile-${tile.id}`}
      data-playable={playable ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      style={{
        touchAction: playable && !disabled ? 'none' : 'auto',
      }}
      className={`group relative shrink-0 w-[42px] h-[82px] sm:w-[56px] sm:h-[112px] md:w-[62px] md:h-[124px] rounded-[11px] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-[#f4d06f] select-none ${
        isDragging
          ? 'opacity-25 scale-90 -translate-y-2'
          : selected
            ? '-translate-y-4 sm:-translate-y-5 scale-[1.07] z-20 cursor-grab active:cursor-grabbing rounded-[11px] animate-tile-selected'
            : playable
              ? 'hover:-translate-y-2.5 hover:scale-[1.03] cursor-grab active:cursor-grabbing'
              : 'opacity-45 cursor-not-allowed translate-y-1 saturate-75'
      }`}
    >
      {sideLabel && !isDragging && (
        <span
          className={`absolute -top-3 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold leading-none whitespace-nowrap shadow transition-colors ${
            selected
              ? 'bg-[#f4d06f] text-[#111513] border border-[#fff5c7]'
              : 'bg-[#0d1815] text-[#f4d06f] border border-[#d4af37]/75'
          }`}
        >
          {sideLabel}
        </span>
      )}

      {selected && !isDragging && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-[14px] ring-2 ring-[#f4d06f]/85"
          style={{ boxShadow: `0 0 18px ${skin.accentColor}66` }}
        />
      )}

      <RealisticDominoFace
        firstPip={tile.a}
        secondPip={tile.b}
        skinId={skinId}
        orientation="vertical"
        selected={selected}
        isDouble={isDouble}
      />
    </button>
  );
}
