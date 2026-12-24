import { motion, useReducedMotion } from "framer-motion";

const WIDTH = 400;
const HEIGHT = 300;
const LEFT = 34;
const BOTTOM = 34;
const PAD = 14;

export interface LineFitProps {
  /** The dots, as [x, y] pairs. */
  points: readonly (readonly [number, number])[];
  /** How much the line rises for each 1 of x. The line starts at zero. */
  rise: number;
  xMax: number;
  yMax: number;
  xLabel: string;
  yLabel: string;
  /** Seconds the line takes to swing to a new rise. Use 0 while the learner is dragging. */
  duration?: number;
  /** Describes the picture for screen readers. */
  label: string;
}

/** Dots, a line through zero, and how far the line misses each dot. */
export function LineFit({ points, rise, xMax, yMax, xLabel, yLabel, duration = 0, label }: LineFitProps) {
  const transition = { duration: useReducedMotion() ? 0 : duration, ease: "easeInOut" as const };
  const toX = (x: number) => LEFT + (x / xMax) * (WIDTH - LEFT - PAD);
  const toY = (y: number) => HEIGHT - BOTTOM - (y / yMax) * (HEIGHT - BOTTOM - PAD);
  // Stop the line at the edge of the picture, whichever edge it reaches first.
  const endX = rise * xMax > yMax ? yMax / rise : xMax;
  const end = { x2: toX(endX), y2: toY(rise * endX) };

  return (
    <svg className="mosaic-fit" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
      <path className="mosaic-fit-axes" d={`M${LEFT} ${PAD}V${HEIGHT - BOTTOM}H${WIDTH - PAD}`} />
      <text x={(LEFT + WIDTH - PAD) / 2} y={HEIGHT - 11} textAnchor="middle">{xLabel}</text>
      <text transform={`translate(21 ${(PAD + HEIGHT - BOTTOM) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
      {points.map(([x, y]) => {
        const miss = { y2: toY(Math.min(yMax, rise * x)) };
        return <motion.line key={x} className="mosaic-fit-miss" x1={toX(x)} x2={toX(x)} y1={toY(y)} initial={miss} animate={miss} transition={transition} />;
      })}
      <motion.line className="mosaic-fit-line" x1={toX(0)} y1={toY(0)} initial={end} animate={end} transition={transition} />
      {points.map(([x, y]) => <circle key={x} className="mosaic-fit-dot" cx={toX(x)} cy={toY(y)} r="7" />)}
    </svg>
  );
}
