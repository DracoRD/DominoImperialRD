import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  BoardEndPreview,
  BoardSide,
  ChainDir,
  computeBoardLayoutWithEnds,
  DominoMatchState,
  DominoTile,
  getValidSides,
} from '../game/dominoEngine';
import { getSkinSpec, getTableThemeSpec } from '../game/catalog';
import { RealisticDominoFace } from './DominoTileButton';

export interface PlayOriginHint {
  tileId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDragDrop?: boolean;
  timestamp: number;
}

export interface DominoTable2DHandle {
  resolveDropSide: (clientX: number, clientY: number) => BoardSide | null;
}

interface DominoTable2DProps {
  gameState: 'title' | 'playing' | 'paused' | 'gameover';
  match: (DominoMatchState & { boneyardCount?: number }) | null;
  activeSkin: string;
  activeTableTheme: string;
  previewTile: DominoTile | null;
  isPreviewSelected: boolean;
  dragHoverSide?: BoardSide | null;
  isDraggingTile?: boolean;
  isMyTurn: boolean;
  mySeatIndex: number;
  canDrawFromBoneyard: boolean;
  playOriginHint?: PlayOriginHint | null;
  onSelectEnd: (side: BoardSide) => void;
  onDeselectTile?: () => void;
  onDrawBoneyard: () => void;
  onTileSettled?: (tileId: string, isDouble: boolean) => void;
}

interface FlyingTileState {
  key: string;
  firstHalfPip: number;
  secondHalfPip: number;
  skinId: string;
  isDouble: boolean;
  startX: number;
  startY: number;
  startW: number;
  startH: number;
  startRotDeg: number;
  endX: number;
  endY: number;
  endW: number;
  endH: number;
  endRotDeg: number;
}

function getSvgPipCoords(value: number): Array<[number, number]> {
  const c = 0.5;
  const lo = 0.24;
  const hi = 0.76;
  switch (value) {
    case 1:
      return [[c, c]];
    case 2:
      return [[lo, lo], [hi, hi]];
    case 3:
      return [[lo, lo], [c, c], [hi, hi]];
    case 4:
      return [[lo, lo], [hi, lo], [lo, hi], [hi, hi]];
    case 5:
      return [[lo, lo], [hi, lo], [c, c], [lo, hi], [hi, hi]];
    case 6:
      return [[lo, 0.21], [hi, 0.21], [lo, 0.5], [hi, 0.5], [lo, 0.79], [hi, 0.79]];
    default:
      return [];
  }
}

interface SvgDominoProps {
  x: number;
  y: number;
  width: number;
  height: number;
  orientation: 'horizontal' | 'vertical';
  firstHalfPip: number;
  secondHalfPip: number;
  skinId: string;
  isDouble?: boolean;
  isLatest?: boolean;
  isHidden?: boolean;
  isGhost?: boolean;
  isDragHover?: boolean;
  isClickable?: boolean;
  ghostSideLabel?: string;
  resultingEndPip?: number;
  onClick?: () => void;
  testId?: string;
}

function SvgDomino({
  x,
  y,
  width,
  height,
  orientation,
  firstHalfPip,
  secondHalfPip,
  skinId,
  isDouble = firstHalfPip === secondHalfPip,
  isLatest = false,
  isHidden = false,
  isGhost = false,
  isDragHover = false,
  isClickable = false,
  ghostSideLabel,
  resultingEndPip,
  onClick,
  testId,
}: SvgDominoProps) {
  const skin = getSkinSpec(skinId);
  const leftX = x - width / 2;
  const topY = y - height / 2;
  const isHoriz = orientation === 'horizontal';
  const gradId = `skin-grad-${skin.id}`;

  const firstCoords = getSvgPipCoords(firstHalfPip);
  const secondCoords = getSvgPipCoords(secondHalfPip);
  const isDarkSurface =
    skin.pattern === 'obsidian' ||
    skin.pattern === 'jade' ||
    skin.pattern === 'carey' ||
    skin.pattern === 'ruby' ||
    skin.pattern === 'sapphire' ||
    skin.pattern === 'carbon';
  const isLuxuryPattern = isDarkSurface;

  const lipColor = isDarkSurface ? '#06070a' : '#b2a68d';

  return (
    <g
      transform={`translate(${leftX}, ${topY})`}
      onClick={
        isClickable
          ? (e) => {
              e.stopPropagation();
              onClick?.();
            }
          : undefined
      }
      data-testid={testId}
      style={{
        cursor: isClickable ? 'pointer' : 'default',
        opacity: isHidden ? 0 : isGhost ? (isDragHover ? 1 : 0.94) : 1,
        transition: 'opacity 120ms ease-out',
      }}
    >
      {/* Generous invisible hit area for mobile touch targets on ghost endpoints */}
      {isGhost && isClickable && (
        <rect
          x={-0.32}
          y={-0.32}
          width={width + 0.64}
          height={height + 0.64}
          rx={0.22}
          fill="transparent"
        />
      )}

      {/* Soft table felt drop shadow */}
      {!isGhost && (
        <rect
          x={0.03}
          y={0.075}
          width={width}
          height={height}
          rx={0.095}
          fill="rgba(0,0,0,0.46)"
        />
      )}

      {/* Molded 3D lower slab thickness edge */}
      {!isGhost && (
        <rect
          x={0}
          y={0.042}
          width={width}
          height={height}
          rx={0.09}
          fill={lipColor}
          stroke="rgba(0,0,0,0.55)"
          strokeWidth={0.015}
        />
      )}

      {/* Main molded acrylic / stone domino body */}
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={0.09}
        fill={isGhost ? (isDragHover ? 'rgba(244,208,111,0.22)' : 'rgba(18,42,33,0.86)') : `url(#${gradId})`}
        stroke={
          isGhost
            ? isDragHover
              ? '#fff2b2'
              : '#f4d06f'
            : isLatest
              ? '#f4d06f'
              : isDouble
                ? skin.accentColor
                : isDarkSurface
                  ? 'rgba(255,255,255,0.2)'
                  : 'rgba(60,48,32,0.5)'
        }
        strokeWidth={isGhost ? (isDragHover ? 0.065 : 0.045) : isLatest ? 0.045 : isDouble ? 0.032 : 0.022}
        strokeDasharray={isGhost && !isDragHover ? '0.12 0.06' : undefined}
      />

      {/* Specular top-left studio lighting gloss */}
      {!isGhost && (
        <rect
          x={0.015}
          y={0.015}
          width={width - 0.03}
          height={height - 0.03}
          rx={0.075}
          fill="url(#tile-studio-sheen)"
          pointerEvents="none"
        />
      )}

      {/* Carbon weave texture overlay */}
      {!isGhost && skin.pattern === 'carbon' && (
        <rect
          x={0.02}
          y={0.02}
          width={width - 0.04}
          height={height - 0.04}
          rx={0.07}
          fill="url(#carbon-weave)"
          opacity={0.48}
        />
      )}

      {/* Inner beveled highlight rim */}
      {!isGhost && (
        <rect
          x={0.042}
          y={0.042}
          width={width - 0.084}
          height={height - 0.084}
          rx={0.06}
          fill="none"
          stroke={isLatest ? 'rgba(244,208,111,0.9)' : isDouble ? skin.accentColor : isDarkSurface ? skin.accentColor : 'rgba(255,255,255,0.72)'}
          strokeOpacity={isLatest ? 0.95 : isDouble ? 0.72 : isLuxuryPattern ? 0.45 : 0.6}
          strokeWidth={isDouble ? 0.024 : 0.018}
        />
      )}

      {/* Differentiated Double Framing: inlaid corner accents & collar */}
      {!isGhost && isDouble && (
        <>
          <circle cx={0.115} cy={0.115} r={0.024} fill={skin.accentColor} fillOpacity={0.85} />
          <circle cx={width - 0.115} cy={0.115} r={0.024} fill={skin.accentColor} fillOpacity={0.85} />
          <circle cx={0.115} cy={height - 0.115} r={0.024} fill={skin.accentColor} fillOpacity={0.85} />
          <circle cx={width - 0.115} cy={height - 0.115} r={0.024} fill={skin.accentColor} fillOpacity={0.85} />
        </>
      )}

      {/* Engraved center divider groove + metallic spinner pin */}
      {isHoriz ? (
        <>
          <line
            x1={0.985}
            y1={0.09}
            x2={0.985}
            y2={height - 0.09}
            stroke={isGhost ? '#f4d06f' : 'rgba(0,0,0,0.4)'}
            strokeWidth={0.022}
            strokeLinecap="round"
          />
          <line
            x1={1.012}
            y1={0.09}
            x2={1.012}
            y2={height - 0.09}
            stroke={isGhost ? '#f4d06f' : skin.accentColor}
            strokeWidth={0.026}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <line
            x1={0.09}
            y1={0.985}
            x2={width - 0.09}
            y2={0.985}
            stroke={isGhost ? '#f4d06f' : 'rgba(0,0,0,0.4)'}
            strokeWidth={0.022}
            strokeLinecap="round"
          />
          <line
            x1={0.09}
            y1={1.012}
            x2={width - 0.09}
            y2={1.012}
            stroke={isGhost ? '#f4d06f' : skin.accentColor}
            strokeWidth={0.026}
            strokeLinecap="round"
          />
        </>
      )}

      <circle
        cx={width / 2}
        cy={height / 2}
        r={isDouble ? 0.068 : 0.056}
        fill={isGhost ? '#f4d06f' : 'url(#spinner-pin-grad)'}
        stroke={isGhost ? 'none' : 'rgba(0,0,0,0.4)'}
        strokeWidth={0.015}
      />

      {/* First half recessed 3D pips */}
      {firstCoords.map(([px, py], idx) => (
        <g key={`f-${idx}`}>
          {!isGhost && (
            <>
              <circle
                cx={px}
                cy={py - 0.012}
                r={0.098}
                fill={isDarkSurface ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.28)'}
              />
              <circle
                cx={px}
                cy={py + 0.012}
                r={0.094}
                fill={isDarkSurface ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.75)'}
              />
            </>
          )}
          <circle
            cx={px}
            cy={py}
            r={0.088}
            fill={isGhost ? '#f4d06f' : skin.pipColor}
          />
          {!isGhost && (
            <circle cx={px - 0.024} cy={py - 0.024} r={0.02} fill="rgba(255,255,255,0.32)" />
          )}
        </g>
      ))}

      {/* Second half recessed 3D pips */}
      {secondCoords.map(([px, py], idx) => {
        const cx = isHoriz ? 1 + px : px;
        const cy = isHoriz ? py : 1 + py;
        return (
          <g key={`s-${idx}`}>
            {!isGhost && (
              <>
                <circle
                  cx={cx}
                  cy={cy - 0.012}
                  r={0.098}
                  fill={isDarkSurface ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.28)'}
                />
                <circle
                  cx={cx}
                  cy={cy + 0.012}
                  r={0.094}
                  fill={isDarkSurface ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.75)'}
                />
              </>
            )}
            <circle
              cx={cx}
              cy={cy}
              r={0.088}
              fill={isGhost ? '#f4d06f' : skin.pipColor}
            />
            {!isGhost && (
              <circle cx={cx - 0.024} cy={cy - 0.024} r={0.02} fill="rgba(255,255,255,0.32)" />
            )}
          </g>
        );
      })}

      {/* Ghost callout showing side & new resulting open pip */}
      {isGhost && isClickable && (
        <g transform={`translate(${width / 2}, ${height + 0.25})`}>
          <rect
            x={-0.68}
            y={-0.17}
            width={1.36}
            height={0.32}
            rx={0.14}
            fill={isDragHover ? '#f4d06f' : '#0b1814'}
            stroke="#f4d06f"
            strokeWidth={0.028}
          />
          <text
            x={0}
            y={0.055}
            textAnchor="middle"
            fill={isDragHover ? '#111513' : '#f4d06f'}
            fontSize="0.185"
            fontWeight="800"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            {isDragHover
              ? `SOLTAR → ${resultingEndPip ?? ''}`
              : `${ghostSideLabel || 'JUGAR'}${resultingEndPip !== undefined ? ` → ${resultingEndPip}` : ''}`}
          </text>
        </g>
      )}
    </g>
  );
}

function SvgSkinDefs({ usedSkinIds }: { usedSkinIds: string[] }) {
  return (
    <defs>
      <pattern id="carbon-weave" width="0.16" height="0.16" patternUnits="userSpaceOnUse">
        <rect width="0.08" height="0.08" fill="rgba(255,255,255,0.08)" />
        <rect x="0.08" y="0.08" width="0.08" height="0.08" fill="rgba(255,255,255,0.08)" />
      </pattern>
      <linearGradient id="tile-studio-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
        <stop offset="45%" stopColor="rgba(255,255,255,0.02)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.12)" />
      </linearGradient>
      <radialGradient id="spinner-pin-grad" cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#fff4c4" />
        <stop offset="55%" stopColor="#d4af37" />
        <stop offset="100%" stopColor="#6b4e16" />
      </radialGradient>
      {usedSkinIds.map((id) => {
        const s = getSkinSpec(id);
        return (
          <linearGradient key={id} id={`skin-grad-${s.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={s.bodyColor} />
            <stop offset="100%" stopColor={s.bodyColorEnd} />
          </linearGradient>
        );
      })}
    </defs>
  );
}

function getEndBadgeOffset(dir: ChainDir, edgeX: number, edgeY: number, distance = 0.42): { x: number; y: number } {
  switch (dir) {
    case 'R':
      return { x: edgeX + distance, y: edgeY };
    case 'L':
      return { x: edgeX - distance, y: edgeY };
    case 'D':
      return { x: edgeX, y: edgeY + distance };
    case 'U':
      return { x: edgeX, y: edgeY - distance };
  }
}

const TITLE_SHOWCASE_BOARD = [
  { tile: { id: '1-4', a: 1, b: 4 }, leftPip: 4, rightPip: 1, isDouble: false, placedBySeat: 0, chainIndex: -3 },
  { tile: { id: '3-1', a: 3, b: 1 }, leftPip: 1, rightPip: 3, isDouble: false, placedBySeat: 1, chainIndex: -2 },
  { tile: { id: '3-3', a: 3, b: 3 }, leftPip: 3, rightPip: 3, isDouble: true, placedBySeat: 0, chainIndex: -1 },
  { tile: { id: '6-6', a: 6, b: 6 }, leftPip: 6, rightPip: 6, isDouble: true, placedBySeat: 0, chainIndex: 0 },
  { tile: { id: '6-5', a: 6, b: 5 }, leftPip: 6, rightPip: 5, isDouble: false, placedBySeat: 1, chainIndex: 1 },
  { tile: { id: '5-2', a: 5, b: 2 }, leftPip: 5, rightPip: 2, isDouble: false, placedBySeat: 2, chainIndex: 2 },
  { tile: { id: '2-2', a: 2, b: 2 }, leftPip: 2, rightPip: 2, isDouble: true, placedBySeat: 3, chainIndex: 3 },
];

type ViewBoxTuple = [number, number, number, number];

const DominoTable2D = forwardRef<DominoTable2DHandle, DominoTable2DProps>(function DominoTable2D(
  {
    gameState,
    match,
    activeSkin,
    activeTableTheme,
    previewTile,
    isPreviewSelected,
    dragHoverSide = null,
    isDraggingTile = false,
    isMyTurn,
    mySeatIndex,
    canDrawFromBoneyard,
    playOriginHint = null,
    onSelectEnd,
    onDeselectTile,
    onDrawBoneyard,
    onTileSettled,
  },
  ref,
) {
  const theme = getTableThemeSpec(activeTableTheme);
  const boardSvgRef = useRef<SVGSVGElement | null>(null);
  const onTileSettledRef = useRef(onTileSettled);
  onTileSettledRef.current = onTileSettled;

  // Camera pan/zoom state (resets cleanly on new round/match)
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoomScale, setZoomScale] = useState<number>(1);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  // Flying tile animation state
  const [flyingTile, setFlyingTile] = useState<FlyingTileState | null>(null);
  const [hiddenBoardKey, setHiddenBoardKey] = useState<string | null>(null);
  const flyingElRef = useRef<HTMLDivElement | null>(null);
  const prevBoardSnapshotRef = useRef<{ roomCode: string; round: number; keys: string[] }>({
    roomCode: '',
    round: 0,
    keys: [],
  });

  // Track open end changes to highlight newly available numbers
  const prevEndsRef = useRef<{ roomCode: string; round: number; boardLen: number; left: number | null; right: number | null }>({
    roomCode: '',
    round: 0,
    boardLen: 0,
    left: null,
    right: null,
  });
  const [changedEnds, setChangedEnds] = useState<{ left: boolean; right: boolean; seq: number }>({
    left: false,
    right: false,
    seq: 0,
  });

  const layoutResult = useMemo(() => {
    if (!match || match.board.length === 0) {
      return { tiles: [], leftEnd: null, rightEnd: null };
    }
    return computeBoardLayoutWithEnds(match.board);
  }, [match]);

  const titleLayout = useMemo(() => computeBoardLayoutWithEnds(TITLE_SHOWCASE_BOARD), []);

  const usedSkinIds = useMemo(() => {
    const set = new Set<string>([activeSkin]);
    if (match) {
      for (const p of match.players) {
        if (p.activeSkin) set.add(p.activeSkin);
      }
    }
    return Array.from(set);
  }, [activeSkin, match]);

  const previewTargets = useMemo(() => {
    if (!match || !isMyTurn || !previewTile) {
      return {
        left: null as (BoardEndPreview & { resultingPip: number }) | null,
        right: null as (BoardEndPreview & { resultingPip: number }) | null,
        isFirstTile: false,
      };
    }
    if (match.board.length === 0) {
      return {
        left: {
          x: 0,
          y: 0,
          width: previewTile.a === previewTile.b ? 1 : 2,
          height: previewTile.a === previewTile.b ? 2 : 1,
          orientation: previewTile.a === previewTile.b ? ('vertical' as const) : ('horizontal' as const),
          firstHalfPip: previewTile.a,
          secondHalfPip: previewTile.b,
          resultingPip: previewTile.b,
        },
        right: null,
        isFirstTile: true,
      };
    }

    const validSides = getValidSides(previewTile, match.leftEnd, match.rightEnd, match.board.length);
    const leftPrev =
      validSides.includes('left') && layoutResult.leftEnd
        ? {
            ...layoutResult.leftEnd.previewForTile(previewTile),
            resultingPip: previewTile.a === match.leftEnd ? previewTile.b : previewTile.a,
          }
        : null;
    const rightPrev =
      validSides.includes('right') && layoutResult.rightEnd && match.leftEnd !== match.rightEnd
        ? {
            ...layoutResult.rightEnd.previewForTile(previewTile),
            resultingPip: previewTile.a === match.rightEnd ? previewTile.b : previewTile.a,
          }
        : validSides.includes('right') && !leftPrev && layoutResult.rightEnd
          ? {
              ...layoutResult.rightEnd.previewForTile(previewTile),
              resultingPip: previewTile.a === match.rightEnd ? previewTile.b : previewTile.a,
            }
          : null;

    return { left: leftPrev, right: rightPrev, isFirstTile: false };
  }, [match, isMyTurn, previewTile, layoutResult]);

  // Expose exact screen->SVG hit testing for drag-and-drop placement
  useImperativeHandle(
    ref,
    () => ({
      resolveDropSide(clientX: number, clientY: number): BoardSide | null {
        const svg = boardSvgRef.current;
        if (!svg) return null;
        const ctm = svg.getScreenCTM();
        if (!ctm) return null;
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const world = pt.matrixTransform(ctm.inverse());

        const candidates: Array<{ side: BoardSide; dist: number }> = [];
        const maxSnapDist = 2.35;

        if (previewTargets.left) {
          const d = Math.hypot(world.x - previewTargets.left.x, world.y - previewTargets.left.y);
          if (d <= maxSnapDist) candidates.push({ side: 'left', dist: d });
        }
        if (previewTargets.right) {
          const d = Math.hypot(world.x - previewTargets.right.x, world.y - previewTargets.right.y);
          if (d <= maxSnapDist) candidates.push({ side: 'right', dist: d });
        }

        if (candidates.length > 0) {
          candidates.sort((a, b) => a.dist - b.dist);
          return candidates[0].side;
        }

        // Fallback: if dragged cleanly above the bottom hand dock onto the table felt
        const rect = svg.getBoundingClientRect();
        const inTableArea =
          clientX >= rect.left - 24 &&
          clientX <= rect.right + 24 &&
          clientY >= rect.top - 24 &&
          clientY <= rect.bottom + 18;
        if (!inTableArea) return null;

        if (previewTargets.left && !previewTargets.right) return 'left';
        if (previewTargets.right && !previewTargets.left) return 'right';
        if (previewTargets.left && previewTargets.right) {
          const dL = Math.hypot(world.x - previewTargets.left.x, world.y - previewTargets.left.y);
          const dR = Math.hypot(world.x - previewTargets.right.x, world.y - previewTargets.right.y);
          return dL <= dR ? 'left' : 'right';
        }
        return null;
      },
    }),
    [previewTargets],
  );

  const latestTileId = useMemo(() => {
    if (!match || match.board.length === 0) return null;
    const lastAction = match.lastActionText || '';
    for (const placed of match.board) {
      const idToken = `[${placed.tile.a}|${placed.tile.b}]`;
      const revToken = `[${placed.tile.b}|${placed.tile.a}]`;
      if (lastAction.includes(idToken) || lastAction.includes(revToken)) {
        return `${placed.tile.id}_${placed.chainIndex}`;
      }
    }
    return null;
  }, [match]);

  // Reset camera pan/zoom smoothly on round change
  useEffect(() => {
    setPanOffset({ x: 0, y: 0 });
    setZoomScale(1);
  }, [match?.roomCode, match?.roundNumber]);

  // Highlight newly changed open end number whenever board updates
  useEffect(() => {
    if (!match) return;
    const prev = prevEndsRef.current;
    const isSameRound = prev.roomCode === match.roomCode && prev.round === match.roundNumber;
    if (isSameRound && match.board.length > prev.boardLen) {
      const leftChanged = prev.left !== match.leftEnd || prev.boardLen === 0;
      const rightChanged = prev.right !== match.rightEnd || prev.boardLen === 0;
      if (leftChanged || rightChanged) {
        setChangedEnds((c) => ({ left: leftChanged, right: rightChanged, seq: c.seq + 1 }));
      }
    } else if (!isSameRound || match.board.length === 0) {
      setChangedEnds({ left: false, right: false, seq: 0 });
    }
    prevEndsRef.current = {
      roomCode: match.roomCode,
      round: match.roundNumber,
      boardLen: match.board.length,
      left: match.leftEnd,
      right: match.rightEnd,
    };
  }, [match?.roomCode, match?.roundNumber, match?.board.length, match?.leftEnd, match?.rightEnd]);

  useEffect(() => {
    if (!changedEnds.left && !changedEnds.right) return;
    const t = setTimeout(() => {
      setChangedEnds((c) => ({ ...c, left: false, right: false }));
    }, 1600);
    return () => clearTimeout(t);
  }, [changedEnds.seq, changedEnds.left, changedEnds.right]);

  // Compute target viewBox (with responsive framing and user pan/zoom)
  const targetViewBox = useMemo<ViewBoxTuple>(() => {
    const rects: Array<{ x: number; y: number; width: number; height: number }> = [
      ...layoutResult.tiles.map((t) => ({ x: t.x, y: t.y, width: t.width, height: t.height })),
    ];
    // Include preview bounds only when selected or actively dragging so subtle hover never twitches camera
    if (isPreviewSelected || isDraggingTile) {
      if (previewTargets.left) rects.push(previewTargets.left);
      if (previewTargets.right) rects.push(previewTargets.right);
    }

    if (rects.length === 0) {
      return [-3.8 / zoomScale + panOffset.x, -2.3 / zoomScale + panOffset.y, 7.6 / zoomScale, 4.6 / zoomScale];
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const r of rects) {
      minX = Math.min(minX, r.x - r.width / 2);
      maxX = Math.max(maxX, r.x + r.width / 2);
      minY = Math.min(minY, r.y - r.height / 2);
      maxY = Math.max(maxY, r.y + r.height / 2);
    }

    const padX = 1.65;
    const padY = 1.5;
    minX -= padX;
    maxX += padX;
    minY -= padY;
    maxY += padY;

    const minWidth = 7.4;
    const minHeight = 4.6;
    const curW = maxX - minX;
    const curH = maxY - minY;
    const cx = (minX + maxX) / 2 + panOffset.x;
    const cy = (minY + maxY) / 2 + panOffset.y;
    const finalW = Math.max(curW, minWidth) / zoomScale;
    const finalH = Math.max(curH, minHeight) / zoomScale;

    return [cx - finalW / 2, cy - finalH / 2, finalW, finalH];
  }, [layoutResult, previewTargets, isPreviewSelected, isDraggingTile, panOffset, zoomScale]);

  // Smooth camera viewBox interpolation (zero abrupt jumps)
  const [animatedViewBox, setAnimatedViewBox] = useState<ViewBoxTuple>(targetViewBox);
  const currentViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
  const targetViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
  targetViewBoxRef.current = targetViewBox;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || panDragRef.current) {
      currentViewBoxRef.current = targetViewBox;
      setAnimatedViewBox(targetViewBox);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(48, Math.max(8, now - lastTs));
      lastTs = now;
      const cur = currentViewBoxRef.current;
      const tgt = targetViewBoxRef.current;
      const alpha = 1 - Math.exp(-0.014 * dt);

      const next: ViewBoxTuple = [
        cur[0] + (tgt[0] - cur[0]) * alpha,
        cur[1] + (tgt[1] - cur[1]) * alpha,
        cur[2] + (tgt[2] - cur[2]) * alpha,
        cur[3] + (tgt[3] - cur[3]) * alpha,
      ];

      const maxDiff = Math.max(
        Math.abs(tgt[0] - next[0]),
        Math.abs(tgt[1] - next[1]),
        Math.abs(tgt[2] - next[2]),
        Math.abs(tgt[3] - next[3]),
      );

      if (maxDiff < 0.005) {
        currentViewBoxRef.current = tgt;
        setAnimatedViewBox(tgt);
        return;
      }

      currentViewBoxRef.current = next;
      setAnimatedViewBox(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [targetViewBox]);

  // Launch realistic flight animation whenever a new tile is placed on the board
  useEffect(() => {
    if (!match || gameState === 'title') {
      prevBoardSnapshotRef.current = { roomCode: '', round: 0, keys: [] };
      setFlyingTile(null);
      setHiddenBoardKey(null);
      return;
    }

    const keys = match.board.map((b) => `${b.tile.id}_${b.chainIndex}`);
    const prev = prevBoardSnapshotRef.current;
    const sameRound =
      prev.roomCode === match.roomCode &&
      prev.round === match.roundNumber &&
      keys.length === prev.keys.length + 1;

    prevBoardSnapshotRef.current = {
      roomCode: match.roomCode,
      round: match.roundNumber,
      keys,
    };

    if (!sameRound) return;

    const prevSet = new Set(prev.keys);
    const addedKey = keys.find((k) => !prevSet.has(k));
    if (!addedKey) return;

    const placedTransform = layoutResult.tiles.find(
      (t) => `${t.tile.tile.id}_${t.tile.chainIndex}` === addedKey,
    );
    if (!placedTransform) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      onTileSettledRef.current?.(placedTransform.tile.tile.id, placedTransform.tile.isDouble);
      return;
    }

    const svg = boardSvgRef.current;
    if (!svg) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;

    const ptTL = svg.createSVGPoint();
    ptTL.x = placedTransform.x - placedTransform.width / 2;
    ptTL.y = placedTransform.y - placedTransform.height / 2;
    const screenTL = ptTL.matrixTransform(ctm);

    const ptBR = svg.createSVGPoint();
    ptBR.x = placedTransform.x + placedTransform.width / 2;
    ptBR.y = placedTransform.y + placedTransform.height / 2;
    const screenBR = ptBR.matrixTransform(ctm);

    const endW = Math.max(22, screenBR.x - screenTL.x);
    const endH = Math.max(22, screenBR.y - screenTL.y);
    const endX = (screenTL.x + screenBR.x) / 2;
    const endY = (screenTL.y + screenBR.y) / 2;

    // Resolve start position from user's hand/drag origin or opponent's seated badge
    let startX = window.innerWidth / 2;
    let startY = window.innerHeight - 96;
    let startW = Math.min(endW, endH) * 1.15;
    let startH = startW * 2;
    let startRotDeg = placedTransform.tile.placedBySeat === mySeatIndex ? -10 : 14;

    const seat = placedTransform.tile.placedBySeat;
    if (seat === mySeatIndex) {
      if (
        playOriginHint &&
        playOriginHint.tileId === placedTransform.tile.tile.id &&
        Date.now() - playOriginHint.timestamp < 3000
      ) {
        startX = playOriginHint.x;
        startY = playOriginHint.y;
        startW = playOriginHint.width;
        startH = playOriginHint.height;
        startRotDeg = playOriginHint.isDragDrop ? -6 : -12;
      } else {
        const handEl = document.querySelector(`[data-testid="hand-tile-${placedTransform.tile.tile.id}"]`);
        if (handEl) {
          const r = handEl.getBoundingClientRect();
          startX = r.left + r.width / 2;
          startY = r.top + r.height / 2;
          startW = r.width;
          startH = r.height;
        }
      }
    } else {
      const playerCount = match.players.length;
      const offset = (seat - mySeatIndex + playerCount) % playerCount;
      let seatTestId = 'seat-top';
      if (playerCount === 2) {
        seatTestId = 'seat-top';
      } else if (playerCount === 3) {
        seatTestId = offset === 1 ? 'seat-right' : 'seat-left';
      } else {
        seatTestId = offset === 1 ? 'seat-right' : offset === 2 ? 'seat-top' : 'seat-left';
      }
      const seatEl = document.querySelector(`[data-testid="${seatTestId}"]`);
      if (seatEl) {
        const r = seatEl.getBoundingClientRect();
        startX = r.left + r.width / 2;
        startY = r.top + r.height / 2;
      }
      startRotDeg = seatTestId === 'seat-left' ? -18 : seatTestId === 'seat-right' ? 18 : 8;
    }

    // Because RealisticDominoFace defaults to vertical (firstPip top, secondPip bottom),
    // rotating -90deg maps TOP -> LEFT (firstHalfPip) and BOTTOM -> RIGHT (secondHalfPip) cleanly!
    const isHoriz = placedTransform.orientation === 'horizontal';
    const endRotDeg = isHoriz ? -90 : 0;
    const ownerSkin = match.players[seat]?.activeSkin || activeSkin;

    setHiddenBoardKey(addedKey);
    setFlyingTile({
      key: addedKey,
      firstHalfPip: placedTransform.firstHalfPip,
      secondHalfPip: placedTransform.secondHalfPip,
      skinId: ownerSkin,
      isDouble: placedTransform.tile.isDouble,
      startX,
      startY,
      startW,
      startH,
      startRotDeg,
      endX,
      endY,
      endW: isHoriz ? endH : endW,
      endH: isHoriz ? endW : endH,
      endRotDeg,
    });
  }, [match, gameState, layoutResult, mySeatIndex, activeSkin, playOriginHint]);

  // Execute smooth GPU Web Animation on the flying tile element
  useEffect(() => {
    if (!flyingTile) return;
    const el = flyingElRef.current;
    if (!el) return;

    const dx = flyingTile.startX - flyingTile.endX;
    const dy = flyingTile.startY - flyingTile.endY;
    const scaleStartX = flyingTile.startW / Math.max(1, flyingTile.endW);
    const scaleStartY = flyingTile.startH / Math.max(1, flyingTile.endH);

    const anim = el.animate(
      [
        {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scaleStartX}, ${scaleStartY}) rotate(${flyingTile.startRotDeg}deg)`,
          opacity: 0.96,
        },
        {
          transform: `translate3d(${dx * 0.22}px, ${dy * 0.22 - 14}px, 0) scale(1.08) rotate(${(flyingTile.startRotDeg + flyingTile.endRotDeg) * 0.55}deg)`,
          opacity: 1,
          offset: 0.62,
        },
        {
          transform: `translate3d(0px, 0px, 0) scale(1, 1) rotate(${flyingTile.endRotDeg}deg)`,
          opacity: 1,
        },
      ],
      {
        duration: 255,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      },
    );

    const tileId = flyingTile.key.split('_')[0];
    const isDbl = flyingTile.isDouble;

    anim.onfinish = () => {
      setHiddenBoardKey(null);
      setFlyingTile(null);
      onTileSettledRef.current?.(tileId, isDbl);
    };

    const safety = setTimeout(() => {
      setHiddenBoardKey(null);
      setFlyingTile(null);
    }, 340);

    return () => {
      clearTimeout(safety);
      anim.cancel();
    };
  }, [flyingTile]);

  // Felt Pan Handlers (touch & mouse)
  const handleFeltPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || gameState !== 'playing') return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: panOffset.x,
      origY: panOffset.y,
      moved: false,
    };
  }, [gameState, panOffset]);

  const handleFeltPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || !boardSvgRef.current) return;
    const dxPx = e.clientX - drag.startX;
    const dyPx = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 7) return;
    drag.moved = true;

    const rect = boardSvgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const [, , vw, vh] = currentViewBoxRef.current;
    const scale = Math.max(vw / rect.width, vh / rect.height);
    const maxPan = 7;
    const nextX = Math.max(-maxPan, Math.min(maxPan, drag.origX - dxPx * scale));
    const nextY = Math.max(-maxPan, Math.min(maxPan, drag.origY - dyPx * scale));
    setPanOffset({ x: nextX, y: nextY });
  }, []);

  const handleFeltPointerUp = useCallback(() => {
    const drag = panDragRef.current;
    panDragRef.current = null;
    if (drag && !drag.moved && isPreviewSelected) {
      onDeselectTile?.();
    }
  }, [isPreviewSelected, onDeselectTile]);

  const viewBoxStr = `${animatedViewBox[0].toFixed(3)} ${animatedViewBox[1].toFixed(3)} ${animatedViewBox[2].toFixed(3)} ${animatedViewBox[3].toFixed(3)}`;
  const boneyardCount = match?.boneyardCount ?? match?.boneyard.length ?? 0;
  const hasManualCamera = Math.abs(panOffset.x) > 0.08 || Math.abs(panOffset.y) > 0.08 || Math.abs(zoomScale - 1) > 0.04;

  return (
    <div
      data-testid="domino-2d-viewport"
      className="fixed inset-0 w-full h-dvh overflow-hidden flex items-center justify-center p-1.5 sm:p-3 md:p-4"
      style={{ backgroundColor: '#080f0c' }}
    >
      {/* Outer Carved Wood Frame */}
      <div
        className="relative w-full h-full rounded-[20px] sm:rounded-[28px] p-2 sm:p-3.5 md:p-4 shadow-[inset_0_2px_22px_rgba(0,0,0,0.85)] overflow-hidden"
        style={{
          backgroundColor: theme.woodColorDark,
          backgroundImage:
            gameState !== 'title'
              ? `url(/src/assets/images/mahogany_wood_tile_1796370590434.jpg), linear-gradient(145deg, ${theme.woodColor} 0%, ${theme.woodColorDark} 100%)`
              : `linear-gradient(145deg, ${theme.woodColor} 0%, ${theme.woodColorDark} 100%)`,
          backgroundSize: gameState !== 'title' ? '360px 360px, 100% 100%' : '100% 100%',
        }}
      >
        {/* Ornate Corner Brass Medallions */}
        <span className="hidden sm:block absolute top-1.5 left-1.5 w-3 h-3 rounded-full border border-black/40" style={{ backgroundColor: theme.trimColor }} />
        <span className="hidden sm:block absolute top-1.5 right-1.5 w-3 h-3 rounded-full border border-black/40" style={{ backgroundColor: theme.trimColor }} />
        <span className="hidden sm:block absolute bottom-1.5 left-1.5 w-3 h-3 rounded-full border border-black/40" style={{ backgroundColor: theme.trimColor }} />
        <span className="hidden sm:block absolute bottom-1.5 right-1.5 w-3 h-3 rounded-full border border-black/40" style={{ backgroundColor: theme.trimColor }} />

        {/* Brass Inlay Rail + Baize Felt Surface */}
        <div
          className="relative w-full h-full rounded-[14px] sm:rounded-[20px] border-[2px] sm:border-[3px] overflow-hidden shadow-[inset_0_0_48px_rgba(0,0,0,0.6)]"
          style={{
            borderColor: theme.trimColor,
            backgroundColor: theme.feltColorEdge,
            backgroundImage: `radial-gradient(ellipse at 50% 45%, ${theme.feltColor} 0%, ${theme.feltColorEdge} 100%)`,
          }}
        >
          {/* Woven baize felt texture (lightweight during gameplay) */}
          {gameState !== 'title' && (
            <div
              className="absolute inset-0 pointer-events-none opacity-20"
              style={{
                backgroundImage: 'url(/src/assets/images/baize_felt_tile_1796370590490.jpg)',
                backgroundSize: '320px 320px',
              }}
            />
          )}

          {/* Subtle Inner Double-Line Casino Felt Trim */}
          <div
            className="absolute inset-2.5 sm:inset-4 rounded-[12px] border pointer-events-none opacity-25"
            style={{ borderColor: theme.trimColor }}
          />

          {/* Center Club Medallion Watermark on Felt */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.06]">
            <div
              className="w-48 h-48 sm:w-64 sm:h-64 rounded-full border-4 flex items-center justify-center font-display text-2xl sm:text-3xl font-bold tracking-widest uppercase text-center"
              style={{ borderColor: theme.trimColor, color: theme.trimColor }}
            >
              Dominó
              <br />
              Imperial
            </div>
          </div>

          {/* SCREEN 1: REALISTIC CLUB TABLETOP SHOWCASE (DESKTOP RIGHT HALF) */}
          {(gameState === 'title' || !match) && (
            <div className="hidden lg:flex absolute inset-0 items-center justify-end pointer-events-none pr-12">
              <div className="w-[52%] h-full flex flex-col items-center justify-center gap-4">
                <svg
                  viewBox="-6.5 -3.0 13 6.0"
                  className="w-full max-h-[60%] opacity-95"
                  preserveAspectRatio="xMidYMid meet"
                  aria-hidden="true"
                >
                  <SvgSkinDefs usedSkinIds={usedSkinIds} />
                  <g transform="translate(-4.7, -1.9)">
                    <circle cx="0" cy="0" r="0.45" fill={theme.trimColor} stroke="#0a0f0d" strokeWidth="0.06" />
                    <circle cx="0" cy="0" r="0.3" fill="none" stroke="#0a0f0d" strokeDasharray="0.12 0.08" strokeWidth="0.05" />
                    <circle cx="0.65" cy="0.35" r="0.45" fill={theme.feltColor} stroke={theme.trimColor} strokeWidth="0.06" />
                    <circle cx="0.65" cy="0.35" r="0.28" fill={theme.trimColor} fillOpacity="0.6" />
                  </g>
                  {titleLayout.tiles.map((item) => (
                    <SvgDomino
                      key={`title-${item.tile.tile.id}`}
                      x={item.x}
                      y={item.y}
                      width={item.width}
                      height={item.height}
                      orientation={item.orientation}
                      firstHalfPip={item.firstHalfPip}
                      secondHalfPip={item.secondHalfPip}
                      skinId={activeSkin}
                      isDouble={item.tile.isDouble}
                    />
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* SCREEN 2: PLAYING 2D OVERHEAD DOMINO BOARD (ADAPTIVE ACROSS PHONE / TABLET / PC) */}
          {gameState !== 'title' && match && (
            <div
              onPointerDown={handleFeltPointerDown}
              onPointerMove={handleFeltPointerMove}
              onPointerUp={handleFeltPointerUp}
              onPointerCancel={handleFeltPointerUp}
              style={{ touchAction: 'none' }}
              className="absolute inset-x-2 sm:inset-x-36 lg:inset-x-48 top-[132px] sm:top-24 bottom-[190px] sm:bottom-40 flex items-center justify-center cursor-grab active:cursor-grabbing"
            >
              <svg
                ref={boardSvgRef}
                viewBox={viewBoxStr}
                className="w-full h-full select-none"
                preserveAspectRatio="xMidYMid meet"
                data-testid="domino-board-svg"
              >
                <SvgSkinDefs usedSkinIds={usedSkinIds} />

                {match.board.length === 0 && !previewTargets.left && (
                  <g>
                    <rect
                      x={-1.25}
                      y={-0.65}
                      width={2.5}
                      height={1.3}
                      rx={0.14}
                      fill="rgba(13,24,21,0.38)"
                      stroke={theme.trimColor}
                      strokeOpacity={0.55}
                      strokeWidth={0.03}
                      strokeDasharray="0.14 0.08"
                    />
                    <text
                      x={0}
                      y={0.06}
                      textAnchor="middle"
                      fill="#f5efe6"
                      fillOpacity={0.78}
                      fontSize="0.24"
                      fontWeight="600"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      Mesa lista · Salida
                    </text>
                  </g>
                )}

                {layoutResult.tiles.map((item) => {
                  const ownerSkin = match.players[item.tile.placedBySeat]?.activeSkin || activeSkin;
                  const tileKey = `${item.tile.tile.id}_${item.tile.chainIndex}`;
                  return (
                    <SvgDomino
                      key={tileKey}
                      x={item.x}
                      y={item.y}
                      width={item.width}
                      height={item.height}
                      orientation={item.orientation}
                      firstHalfPip={item.firstHalfPip}
                      secondHalfPip={item.secondHalfPip}
                      skinId={ownerSkin}
                      isDouble={item.tile.isDouble}
                      isLatest={tileKey === latestTileId}
                      isHidden={tileKey === hiddenBoardKey}
                      testId={`board-tile-${item.tile.tile.id}`}
                    />
                  );
                })}

                {/* Always-visible Left & Right End Pip Indicators + Changed End Pop */}
                {match.board.length > 0 && (
                  <>
                    {layoutResult.leftEnd && !previewTargets.left && (() => {
                      const pos = getEndBadgeOffset(
                        layoutResult.leftEnd.dir,
                        layoutResult.leftEnd.edgeX,
                        layoutResult.leftEnd.edgeY,
                        changedEnds.left ? 0.48 : 0.4,
                      );
                      const isChanged = changedEnds.left;
                      return (
                        <g data-testid="board-end-left-badge">
                          {isChanged && (
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={0.34}
                              fill="rgba(244,208,111,0.22)"
                              stroke="#fff1b8"
                              strokeWidth={0.025}
                            />
                          )}
                          <circle
                            cx={pos.x}
                            cy={pos.y}
                            r={isChanged ? 0.25 : 0.21}
                            fill={isChanged ? '#f4d06f' : '#0b1814'}
                            stroke={isChanged ? '#fff5cb' : '#d4af37'}
                            strokeOpacity={isChanged ? 1 : isMyTurn ? 0.9 : 0.48}
                            strokeWidth={0.032}
                          />
                          <text
                            x={pos.x}
                            y={pos.y + 0.08}
                            textAnchor="middle"
                            fill={isChanged ? '#111513' : '#f4d06f'}
                            fontSize="0.22"
                            fontWeight="800"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {layoutResult.leftEnd.pip}
                          </text>
                        </g>
                      );
                    })()}

                    {layoutResult.rightEnd && !previewTargets.right && (() => {
                      const pos = getEndBadgeOffset(
                        layoutResult.rightEnd.dir,
                        layoutResult.rightEnd.edgeX,
                        layoutResult.rightEnd.edgeY,
                        changedEnds.right ? 0.48 : 0.4,
                      );
                      const isChanged = changedEnds.right;
                      return (
                        <g data-testid="board-end-right-badge">
                          {isChanged && (
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={0.34}
                              fill="rgba(244,208,111,0.22)"
                              stroke="#fff1b8"
                              strokeWidth={0.025}
                            />
                          )}
                          <circle
                            cx={pos.x}
                            cy={pos.y}
                            r={isChanged ? 0.25 : 0.21}
                            fill={isChanged ? '#f4d06f' : '#0b1814'}
                            stroke={isChanged ? '#fff5cb' : '#d4af37'}
                            strokeOpacity={isChanged ? 1 : isMyTurn ? 0.9 : 0.48}
                            strokeWidth={0.032}
                          />
                          <text
                            x={pos.x}
                            y={pos.y + 0.08}
                            textAnchor="middle"
                            fill={isChanged ? '#111513' : '#f4d06f'}
                            fontSize="0.22"
                            fontWeight="800"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {layoutResult.rightEnd.pip}
                          </text>
                        </g>
                      );
                    })()}
                  </>
                )}

                {previewTargets.left && (
                  <SvgDomino
                    x={previewTargets.left.x}
                    y={previewTargets.left.y}
                    width={previewTargets.left.width}
                    height={previewTargets.left.height}
                    orientation={previewTargets.left.orientation}
                    firstHalfPip={previewTargets.left.firstHalfPip}
                    secondHalfPip={previewTargets.left.secondHalfPip}
                    skinId={activeSkin}
                    isDouble={previewTargets.left.firstHalfPip === previewTargets.left.secondHalfPip}
                    isGhost
                    isDragHover={dragHoverSide === 'left'}
                    isClickable={isPreviewSelected || isDraggingTile}
                    ghostSideLabel={previewTargets.isFirstTile ? 'SALIDA' : 'IZQ'}
                    resultingEndPip={previewTargets.left.resultingPip}
                    onClick={() => onSelectEnd('left')}
                    testId="place-left"
                  />
                )}
                {previewTargets.right && (
                  <SvgDomino
                    x={previewTargets.right.x}
                    y={previewTargets.right.y}
                    width={previewTargets.right.width}
                    height={previewTargets.right.height}
                    orientation={previewTargets.right.orientation}
                    firstHalfPip={previewTargets.right.firstHalfPip}
                    secondHalfPip={previewTargets.right.secondHalfPip}
                    skinId={activeSkin}
                    isDouble={previewTargets.right.firstHalfPip === previewTargets.right.secondHalfPip}
                    isGhost
                    isDragHover={dragHoverSide === 'right'}
                    isClickable={isPreviewSelected || isDraggingTile}
                    ghostSideLabel="DER"
                    resultingEndPip={previewTargets.right.resultingPip}
                    onClick={() => onSelectEnd('right')}
                    testId="place-right"
                  />
                )}
              </svg>
            </div>
          )}

          {/* Camera Zoom / Re-center Controls for Long Chains */}
          {gameState !== 'title' && match && match.board.length > 0 && (
            <div className="pointer-events-auto absolute bottom-[188px] sm:bottom-48 left-2 sm:left-4 z-10 flex items-center gap-1 p-1 rounded-xl bg-[#0d1815]/88 border border-white/15 shadow-lg">
              <button
                type="button"
                aria-label="Alejar mesa"
                onClick={() => setZoomScale((z) => Math.max(0.68, Number((z - 0.14).toFixed(2))))}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#d5cec2] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Acercar mesa"
                onClick={() => setZoomScale((z) => Math.min(1.65, Number((z + 0.14).toFixed(2))))}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#d5cec2] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              {hasManualCamera && (
                <button
                  type="button"
                  data-testid="recenter-board-btn"
                  onClick={() => {
                    setPanOffset({ x: 0, y: 0 });
                    setZoomScale(1);
                  }}
                  className="px-2 h-7 rounded-lg flex items-center gap-1 text-[10px] font-semibold text-[#f4d06f] hover:bg-white/10 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">Centrar</span>
                </button>
              )}
            </div>
          )}

          {/* 2D Boneyard / Pozo Stack Widget */}
          {gameState !== 'title' && match && boneyardCount > 0 && (
            <button
              type="button"
              data-testid="draw-btn"
              disabled={!canDrawFromBoneyard}
              onClick={onDrawBoneyard}
              className={`pointer-events-auto absolute bottom-[188px] sm:bottom-auto sm:top-16 right-2 sm:right-5 z-10 flex items-center gap-2 px-3 py-1.5 sm:py-2 rounded-xl border text-xs font-semibold transition-all ${
                canDrawFromBoneyard
                  ? 'bg-[#d4af37] text-[#111513] border-[#fff2b2] shadow-[0_0_20px_rgba(244,208,111,0.45)] cursor-pointer hover:bg-[#e5c24f]'
                  : 'bg-[#0d1815]/88 text-[#d5cec2] border-white/15 cursor-default'
              }`}
            >
              <span className="inline-flex gap-0.5">
                <span className="w-2.5 h-4 rounded-xs bg-[#f5efe2] border border-[#19191b]/30" />
                <span className="w-2.5 h-4 rounded-xs bg-[#f5efe2] border border-[#19191b]/30 -ml-1.5" />
              </span>
              <span className="font-mono-num">
                Pozo: {boneyardCount}
                {canDrawFromBoneyard ? ' · Robar' : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Smooth GPU-Composited Flying Tile Layer */}
      {flyingTile && (
        <div
          ref={flyingElRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: flyingTile.endX - flyingTile.endW / 2,
            top: flyingTile.endY - flyingTile.endH / 2,
            width: flyingTile.endW,
            height: flyingTile.endH,
            zIndex: 45,
            pointerEvents: 'none',
            willChange: 'transform, opacity',
          }}
        >
          <RealisticDominoFace
            firstPip={flyingTile.firstHalfPip}
            secondPip={flyingTile.secondHalfPip}
            skinId={flyingTile.skinId}
            orientation="vertical"
            isDouble={flyingTile.isDouble}
            highlighted
          />
        </div>
      )}
    </div>
  );
});

export default DominoTable2D;
