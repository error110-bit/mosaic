import type { KeyboardEvent, ReactNode } from "react";

const RADIUS = 38;
const RING = 46;

export interface ClusterServer {
  id: number;
  x: number;
  y: number;
  name: string;
  /** Its job right now, in words. Shown above it. */
  role?: string;
  tone: "leader" | "candidate" | "follower" | "down";
  /** The newest number it has saved. */
  value?: string;
  /** Time left before it acts, from 1 (full) to 0. Drawn as a ring. */
  timeLeft?: number;
  /** Its list of changes, oldest first. Changes that are not safe yet have a dashed edge. */
  entries?: readonly { label: string; isSaved: boolean }[];
}

export interface ClusterMessage {
  id: number;
  x: number;
  y: number;
  /** Leave empty for a plain signal, such as a heartbeat. */
  label?: string;
  tone: "ask" | "yes" | "no" | "data" | "beat";
}

export interface ClusterStageProps {
  width: number;
  height: number;
  servers: readonly ClusterServer[];
  messages: readonly ClusterMessage[];
  people?: readonly { id: number; x: number; y: number; name: string }[];
  /** Draws a broken network at this height. */
  cutAt?: number;
  /** Makes the servers into buttons. The label says what pressing one does. */
  onSelectServer?: (id: number) => void;
  selectLabel?: (server: ClusterServer) => string;
  label: string;
  children?: ReactNode;
}

/** Servers on a network, the messages between them, and what each one has stored. */
export function ClusterStage({ width, height, servers, messages, people = [], cutAt, onSelectServer, selectLabel, label }: ClusterStageProps) {
  return (
    <svg className="mosaic-cluster" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={label}>
      <g aria-hidden="true">
        {servers.flatMap((from, index) => servers.slice(index + 1).map((to) => <line key={`${from.id}-${to.id}`} className="mosaic-cluster-cable" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />))}
        {cutAt !== undefined && <path className="mosaic-cluster-cut" d={`M0 ${cutAt}${Array.from({ length: 24 }, (_, index) => `L${((index + 1) * width) / 24} ${cutAt + (index % 2 ? 7 : -7)}`).join("")}`} />}
      </g>

      {/* Under the servers, so a message never hides who sent it. */}
      <g aria-hidden="true">
        {messages.map(({ id, x, y, label: text, tone }) => {
          const wide = text ? Math.max(28, text.length * 9 + 14) : 0;
          return <g key={id} className={`mosaic-cluster-message is-${tone}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            {text ? <><rect x={-wide / 2} y="-13" width={wide} height="26" rx="13" /><text y="5.5">{text}</text></> : <circle r="6" />}
          </g>;
        })}
      </g>

      {people.map(({ id, x, y, name }) => <g key={id} className="mosaic-cluster-person" transform={`translate(${x} ${y})`}>
        <rect x="-30" y="-17" width="60" height="34" rx="17" />
        <text y="6">{name}</text>
      </g>)}

      {servers.map((server) => {
        const { id, x, y, name, role, tone, value, timeLeft, entries = [] } = server;
        const press = onSelectServer && (() => onSelectServer(id));
        return (
          <g
            key={id}
            className={`mosaic-cluster-server is-${tone}`}
            transform={`translate(${x} ${y})`}
            {...(press
              ? { role: "button", tabIndex: 0, "aria-label": selectLabel?.(server) ?? name, onClick: press, onKeyDown: (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); press(); } } }
              : { role: "img", "aria-label": [`Server ${name}`, role, value && `has saved ${value}`].filter(Boolean).join(", ") })}
          >
            {timeLeft !== undefined && <>
              <circle className="mosaic-cluster-ring" r={RING} />
              <circle className="mosaic-cluster-ring is-left" r={RING} pathLength="1" strokeDasharray={`${Math.max(0, timeLeft)} 1`} transform="rotate(-90)" />
            </>}
            <circle className="mosaic-cluster-body" r={RADIUS} />
            {tone === "leader" && <circle className="mosaic-cluster-crown" r={RADIUS - 6} />}
            <text className="mosaic-cluster-name" y={value === undefined ? 7 : -9}>{name}</text>
            {value !== undefined && <text className="mosaic-cluster-value" y="19">{value}</text>}
            {role && <text className="mosaic-cluster-role" y={-RING - 9}>{role}</text>}
            <g transform={`translate(${-(entries.length * 28 - 4) / 2} ${RING + 7})`}>
              {entries.map((entry, index) => <g key={index} className={`mosaic-cluster-entry ${entry.isSaved ? "is-saved" : ""}`} transform={`translate(${index * 28} 0)`}>
                <rect width="24" height="24" rx="5" />
                <text x="12" y="17.5">{entry.label}</text>
              </g>)}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
