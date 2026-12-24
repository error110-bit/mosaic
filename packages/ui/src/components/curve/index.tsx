import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

export * from "./fit.js";

const WIDTH = 480;
const HEIGHT = 300;
const PAD = 26;
const TANGENT = 58;
const CLEAR = 92;

export interface CurveExplorerProps {
  /** Height of the curve at x. */
  evaluate: (x: number) => number;
  /** Slope of the curve at x. */
  slopeAt: (x: number) => number;
  xDomain: [number, number];
  yDomain: [number, number];
  /** Where the ball is. It rolls along the curve when this changes. */
  position: number;
  /** Earlier positions, oldest first. Drawn as hops leading to the ball. */
  trail?: readonly number[];
  /** Lets the learner drag the ball, or move it with the arrow keys. */
  onMove?: (x: number) => void;
  moveStep?: number;
  duration?: number;
  /** Hides everything except the ground near the ball. Change it to false to lift the fog. */
  isFoggy?: boolean;
  label: string;
  valueText: string;
  className?: string;
}

/** A curve with a ball on it, its slope, and the path it took. */
export function CurveExplorer({ evaluate, slopeAt, xDomain, yDomain, position, trail = [], onMove, moveStep = 0.1, duration = 0.6, isFoggy, label, valueText, className }: CurveExplorerProps) {
  const reducedMotion = useReducedMotion();
  const fogId = `fog${useId().replace(/\W/g, "")}`;
  const isDragging = useRef(false);
  const [minX, maxX] = xDomain;
  const [minY, maxY] = yDomain;
  const clampX = (x: number) => Math.min(maxX, Math.max(minX, x));
  const toX = (x: number) => PAD + ((x - minX) / (maxX - minX)) * (WIDTH - PAD * 2);
  const toY = (y: number) => HEIGHT - PAD - ((y - minY) / (maxY - minY)) * (HEIGHT - PAD * 2);
  const pointAt = (x: number) => ({ x: toX(x), y: toY(evaluate(x)) });

  const current = useMotionValue(clampX(position));
  const isMovable = onMove !== undefined;
  useEffect(() => {
    const target = Math.min(maxX, Math.max(minX, position));
    if (isMovable || reducedMotion) {
      current.set(target);
      return;
    }
    const roll = animate(current, target, { duration, ease: "easeInOut" });
    return () => roll.stop();
  }, [position, isMovable, reducedMotion, duration, minX, maxX, current]);

  const tangentEnd = (x: number, direction: 1 | -1) => {
    const point = pointAt(x);
    const rise = -slopeAt(x) * ((toY(0) - toY(1)) / (toX(1) - toX(0)));
    const run = (TANGENT / Math.hypot(1, rise)) * direction;
    return { x: point.x + run, y: point.y + run * rise };
  };
  const ballX = useTransform(current, (x) => pointAt(x).x);
  const ballY = useTransform(current, (x) => pointAt(x).y);
  const startX = useTransform(current, (x) => tangentEnd(x, -1).x);
  const startY = useTransform(current, (x) => tangentEnd(x, -1).y);
  const endX = useTransform(current, (x) => tangentEnd(x, 1).x);
  const endY = useTransform(current, (x) => tangentEnd(x, 1).y);

  const curve = Array.from({ length: 81 }, (_, index) => pointAt(minX + ((maxX - minX) * index) / 80)).map(({ x, y }, index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const path = [...trail, position].map((x) => pointAt(clampX(x)));

  const moveTo = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const viewX = ((event.clientX - box.left) / box.width) * WIDTH;
    onMove?.(clampX(minX + ((viewX - PAD) / (WIDTH - PAD * 2)) * (maxX - minX)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!direction || !onMove) return;
    event.preventDefault();
    onMove(clampX(position + direction * moveStep));
  };

  return (
    <svg
      className={`mosaic-curve ${isMovable ? "is-movable" : ""} ${className ?? ""}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      onPointerDown={isMovable ? (event) => { isDragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); moveTo(event); } : undefined}
      onPointerMove={isMovable ? (event) => { if (isDragging.current) moveTo(event); } : undefined}
      onPointerUp={() => { isDragging.current = false; }}
      onPointerCancel={() => { isDragging.current = false; }}
    >
      <path className="mosaic-curve-ground" d={`M0 ${HEIGHT}V${pointAt(minX).y}${curve.replace("M", "L")}H${WIDTH}V${HEIGHT}Z`} aria-hidden="true" />
      <path className="mosaic-curve-line" d={curve} aria-hidden="true" />
      <g aria-hidden="true">
        {path.slice(1).map((to, index) => {
          const from = path[index];
          return <path key={index} className="mosaic-curve-hop" d={`M${from.x} ${from.y}Q${(from.x + to.x) / 2} ${Math.min(from.y, to.y) - 34} ${to.x} ${to.y}`} />;
        })}
        {path.slice(0, -1).map((point, index) => <circle key={index} className="mosaic-curve-step" cx={point.x} cy={point.y} r="5" />)}
        <motion.line className="mosaic-curve-slope" x1={startX} y1={startY} x2={endX} y2={endY} />
      </g>
      {isFoggy !== undefined && <g className={`mosaic-curve-fog ${isFoggy ? "" : "is-lifted"}`} aria-hidden="true">
        <radialGradient id={`${fogId}-edge`}><stop offset=".55" stopColor="#000" /><stop offset="1" stopColor="#fff" /></radialGradient>
        <mask id={fogId} maskUnits="userSpaceOnUse" x="0" y="0" width={WIDTH} height={HEIGHT}>
          <rect width={WIDTH} height={HEIGHT} fill="#fff" />
          <motion.circle cx={ballX} cy={ballY} r={CLEAR} fill={`url(#${fogId}-edge)`} />
        </mask>
        <rect width={WIDTH} height={HEIGHT} mask={`url(#${fogId})`} />
      </g>}
      <motion.circle
        className="mosaic-curve-ball"
        cx={ballX}
        cy={ballY}
        r="13"
        {...(isMovable
          ? { role: "slider", tabIndex: 0, "aria-label": label, "aria-valuemin": minX, "aria-valuemax": maxX, "aria-valuenow": Number(position.toFixed(2)), "aria-valuetext": valueText, onKeyDown }
          : { role: "img", "aria-label": `${label}. ${valueText}` })}
      />
    </svg>
  );
}
