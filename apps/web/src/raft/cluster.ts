/**
 * A small, slowed-down Raft cluster. One call to stepCluster moves time by one tick.
 * It follows the rules in the Raft paper (https://raft.github.io/raft.pdf), sections 5.1 to 5.5.
 * All state is plain JSON, and randomness comes from a seed, so every run can be repeated.
 */

export type Role = "leader" | "candidate" | "follower" | "copy";

export interface Entry { term: number; value: number; client: number }

export interface Server {
  id: number;
  x: number;
  y: number;
  /** "copy" is a server without Raft: it keeps the last number it hears. */
  role: Role;
  isDown: boolean;
  term: number;
  votedFor: number | null;
  votes: number[];
  log: Entry[];
  /** How many entries at the start of the log are committed. */
  commit: number;
  /** Ticks since the last heartbeat (or, for a leader, since it last sent one). */
  timer: number;
  timeout: number;
  /** For a leader: how many entries each server is believed to have, and is known to have. */
  next: number[];
  match: number[];
}

type Content =
  | { kind: "ask"; term: number; lastTerm: number; length: number }
  | { kind: "vote"; term: number; isYes: boolean }
  | { kind: "append"; term: number; before: number; beforeTerm: number; entries: Entry[]; commit: number }
  | { kind: "ack"; term: number; isYes: boolean; length: number; isNews: boolean }
  | { kind: "request"; value: number }
  | { kind: "reply"; value: number };

export type Message = Content & { id: number; from: number; to: number; sentAt: number; arrivesAt: number; isLost: boolean };

export interface Command { client: number; value: number }

export interface ClusterEvent { kind: "candidate" | "leader" | "refused" | "committed" | "stepped-down" | "dropped" | "down" | "up"; server: number; term: number; value?: number }

export interface Cluster {
  tick: number;
  seed: number;
  sent: number;
  /** How many of the learner's commands have been picked up. */
  received: number;
  /** Commands with no leader to go to yet. */
  waiting: Command[];
  servers: Server[];
  messages: Message[];
  answers: Command[];
  lastEvent: ClusterEvent | null;
}

/** What the learner controls. */
export interface Controls { down: readonly number[]; isCut: boolean; commands: readonly Command[] }

/** The learner, and a second person who appears in some parts. */
export const YOU = -1;
export const SAM = -2;
export const CLIENTS: Readonly<Record<number, { x: number; y: number }>> = { [YOU]: { x: 240, y: 232 }, [SAM]: { x: 240, y: 52 } };

export const HEARTBEAT = 60;
const TIMEOUT = [150, 300] as const;
const DISTANCE_PER_TICK = 8;

export const LAYOUTS = {
  one: [{ x: 240, y: 90 }],
  four: [{ x: 110, y: 100 }, { x: 370, y: 100 }, { x: 110, y: 330 }, { x: 370, y: 330 }],
  five: [{ x: 125, y: 92 }, { x: 355, y: 92 }, { x: 80, y: 272 }, { x: 240, y: 372 }, { x: 400, y: 272 }],
} as const;

export interface Scenario {
  layout: keyof typeof LAYOUTS;
  seed?: number;
  /** Start with this server already leading term 1. */
  leader?: number;
  /** Numbers already committed everywhere. */
  saved?: readonly number[];
  /** Set the first timeouts by hand. */
  timeouts?: readonly number[];
  hasRules?: boolean;
}

export function createCluster({ layout, seed = 1, leader, saved = [], timeouts, hasRules = true }: Scenario): Cluster {
  const places = LAYOUTS[layout];
  const cluster: Cluster = { tick: 0, seed, sent: 0, received: 0, waiting: [], servers: [], messages: [], answers: [], lastEvent: null };
  const term = leader === undefined ? 0 : 1;
  cluster.servers = places.map(({ x, y }, id) => ({
    id, x, y, term,
    role: !hasRules ? "copy" : id === leader ? "leader" : "follower",
    isDown: false,
    votedFor: leader ?? null,
    votes: [],
    log: saved.map((value) => ({ term, value, client: YOU })),
    commit: saved.length,
    timer: 0,
    timeout: timeouts?.[id] ?? randomTimeout(cluster),
    next: places.map(() => saved.length),
    match: places.map(() => saved.length),
  }));
  return cluster;
}

export const majorityOf = (cluster: Cluster) => Math.floor(cluster.servers.length / 2) + 1;
/** The cut runs between servers A and B (with Sam) and everyone else. */
const isUpperSide = (id: number) => id === 0 || id === 1 || id === SAM;
const isSplit = (controls: Controls, a: number, b: number) => controls.isCut && isUpperSide(a) !== isUpperSide(b);

export function stepCluster(previous: Cluster, controls: Controls): Cluster {
  const cluster = structuredClone(previous);
  cluster.tick += 1;
  updatePower(cluster, controls);

  cluster.waiting.push(...controls.commands.slice(cluster.received));
  cluster.received = controls.commands.length;
  cluster.waiting = cluster.waiting.filter((command) => !sendCommand(cluster, controls, command));

  const arrived = cluster.messages.filter(({ arrivesAt }) => arrivesAt <= cluster.tick);
  cluster.messages = cluster.messages.filter(({ arrivesAt }) => arrivesAt > cluster.tick);
  for (const message of arrived) if (!message.isLost && !isSplit(controls, message.from, message.to)) receive(cluster, controls, message);

  for (const server of cluster.servers) {
    if (server.isDown || server.role === "copy") continue;
    server.timer += 1;
    if (server.role === "leader") {
      if (server.timer >= HEARTBEAT) sendEntries(cluster, controls, server);
    } else if (server.timer >= server.timeout) startElection(cluster, controls, server);
  }
  return cluster;
}

function updatePower(cluster: Cluster, controls: Controls) {
  for (const server of cluster.servers) {
    const isDown = controls.down.includes(server.id);
    if (isDown === server.isDown) continue;
    server.isDown = isDown;
    // The term, vote and log are on disk, so they survive. The role does not.
    // (Real servers also relearn what is committed. Keeping it here makes the picture easier to follow.)
    if (server.role !== "copy") server.role = "follower";
    server.votes = [];
    restartTimer(cluster, server);
    note(cluster, isDown ? "down" : "up", server);
  }
}

/** Returns false when no server can take the command yet. */
function sendCommand(cluster: Cluster, controls: Controls, { client, value }: Command): boolean {
  const reachable = cluster.servers.filter((server) => !server.isDown && !isSplit(controls, client, server.id));
  const copies = reachable.filter(({ role }) => role === "copy");
  const leader = reachable.filter(({ role }) => role === "leader").sort((a, b) => b.term - a.term)[0];
  const targets = copies.length ? copies : leader ? [leader] : [];
  for (const { id } of targets) send(cluster, controls, client, id, { kind: "request", value });
  return targets.length > 0;
}

function receive(cluster: Cluster, controls: Controls, message: Message) {
  if (message.to < 0) {
    if (message.kind === "reply") cluster.answers.push({ client: message.to, value: message.value });
    return;
  }
  const server = cluster.servers[message.to];
  if (server.isDown) return;

  if (message.kind === "request") {
    if (server.role === "copy") {
      server.log = [{ term: 0, value: message.value, client: message.from }];
      server.commit = 1;
    } else if (server.role === "leader") {
      server.log.push({ term: server.term, value: message.value, client: message.from });
      server.match[server.id] = server.log.length;
      commitWhatIsSafe(cluster, controls, server);
      sendEntries(cluster, controls, server);
    } else cluster.waiting.push({ client: message.from, value: message.value });
    return;
  }
  if (message.kind === "reply") return;

  if (message.term > server.term) {
    if (server.role === "leader") note(cluster, "stepped-down", server);
    server.term = message.term;
    server.role = "follower";
    server.votedFor = null;
    server.votes = [];
  }
  const isCurrent = message.term === server.term;

  if (message.kind === "ask") {
    const last = server.log.at(-1)?.term ?? 0;
    const isUpToDate = message.lastTerm > last || (message.lastTerm === last && message.length >= server.log.length);
    const isFree = server.votedFor === null || server.votedFor === message.from;
    const isYes = isCurrent && isFree && isUpToDate;
    if (isYes) {
      server.votedFor = message.from;
      restartTimer(cluster, server);
    } else if (isCurrent && isFree) note(cluster, "refused", server);
    send(cluster, controls, server.id, message.from, { kind: "vote", term: server.term, isYes });
  } else if (message.kind === "vote") {
    if (server.role !== "candidate" || !isCurrent || !message.isYes || server.votes.includes(message.from)) return;
    server.votes.push(message.from);
    if (server.votes.length >= majorityOf(cluster)) becomeLeader(cluster, controls, server);
  } else if (message.kind === "append") {
    if (!isCurrent) {
      send(cluster, controls, server.id, message.from, { kind: "ack", term: server.term, isYes: false, length: 0, isNews: false });
      return;
    }
    server.role = "follower";
    restartTimer(cluster, server);
    const doesFit = server.log.length >= message.before && (message.before === 0 || server.log[message.before - 1].term === message.beforeTerm);
    const length = message.before + message.entries.length;
    if (doesFit) {
      message.entries.forEach((entry, offset) => {
        const index = message.before + offset;
        if (server.log[index] && server.log[index].term !== entry.term) {
          note(cluster, "dropped", server, server.log[index].value);
          server.log = server.log.slice(0, index);
        }
        server.log[index] ??= entry;
      });
      server.commit = Math.max(server.commit, Math.min(message.commit, length));
    }
    send(cluster, controls, server.id, message.from, { kind: "ack", term: server.term, isYes: doesFit, length: doesFit ? length : message.before, isNews: message.entries.length > 0 });
  } else if (message.kind === "ack") {
    if (server.role !== "leader" || !isCurrent) return;
    if (message.isYes) {
      server.match[message.from] = Math.max(server.match[message.from], message.length);
      server.next[message.from] = Math.max(server.next[message.from], server.match[message.from]);
      commitWhatIsSafe(cluster, controls, server);
    } else if (message.length <= server.next[message.from]) {
      // The follower's log does not fit there, so try one entry earlier.
      server.next[message.from] = Math.max(0, message.length - 1);
      sendEntriesTo(cluster, controls, server, message.from);
    }
  }
}

function startElection(cluster: Cluster, controls: Controls, server: Server) {
  server.term += 1;
  server.role = "candidate";
  server.votedFor = server.id;
  server.votes = [server.id];
  restartTimer(cluster, server);
  note(cluster, "candidate", server);
  if (server.votes.length >= majorityOf(cluster)) return becomeLeader(cluster, controls, server);
  for (const { id } of cluster.servers) if (id !== server.id) send(cluster, controls, server.id, id, { kind: "ask", term: server.term, lastTerm: server.log.at(-1)?.term ?? 0, length: server.log.length });
}

function becomeLeader(cluster: Cluster, controls: Controls, server: Server) {
  server.role = "leader";
  server.next = cluster.servers.map(() => server.log.length);
  server.match = cluster.servers.map(({ id }) => (id === server.id ? server.log.length : 0));
  note(cluster, "leader", server);
  sendEntries(cluster, controls, server);
}

/** With nothing new to send, this is a heartbeat. */
function sendEntries(cluster: Cluster, controls: Controls, leader: Server) {
  leader.timer = 0;
  for (const { id } of cluster.servers) if (id !== leader.id) sendEntriesTo(cluster, controls, leader, id);
}

function sendEntriesTo(cluster: Cluster, controls: Controls, leader: Server, id: number) {
  const before = leader.next[id];
  send(cluster, controls, leader.id, id, { kind: "append", term: leader.term, before, beforeTerm: leader.log[before - 1]?.term ?? 0, entries: leader.log.slice(before), commit: leader.commit });
}

/** Commits everything up to the newest entry of this term that a majority has. */
function commitWhatIsSafe(cluster: Cluster, controls: Controls, leader: Server) {
  for (let length = leader.log.length; length > leader.commit; length -= 1) {
    const copies = leader.match.filter((match) => match >= length).length;
    if (leader.log[length - 1].term !== leader.term || copies < majorityOf(cluster)) continue;
    const saved = leader.log.slice(leader.commit, length);
    leader.commit = length;
    for (const { value, client } of saved) {
      note(cluster, "committed", leader, value);
      send(cluster, controls, leader.id, client, { kind: "reply", value });
    }
  }
}

function send(cluster: Cluster, controls: Controls, from: number, to: number, content: Content) {
  const placeOf = (id: number) => (id < 0 ? CLIENTS[id] : cluster.servers[id]);
  const start = placeOf(from);
  const end = placeOf(to);
  const ticks = Math.max(1, Math.round(Math.hypot(end.x - start.x, end.y - start.y) / DISTANCE_PER_TICK));
  cluster.sent += 1;
  cluster.messages.push({ ...content, id: cluster.sent, from, to, sentAt: cluster.tick, arrivesAt: cluster.tick + ticks, isLost: isSplit(controls, from, to) });
}

function restartTimer(cluster: Cluster, server: Server) {
  server.timer = 0;
  server.timeout = randomTimeout(cluster);
}

function randomTimeout(cluster: Cluster): number {
  // mulberry32: a small generator that is random enough for timers.
  cluster.seed = (cluster.seed + 0x6d2b79f5) | 0;
  let value = Math.imul(cluster.seed ^ (cluster.seed >>> 15), 1 | cluster.seed);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  const fraction = ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  return Math.round(TIMEOUT[0] + fraction * (TIMEOUT[1] - TIMEOUT[0]));
}

function note(cluster: Cluster, kind: ClusterEvent["kind"], { id, term }: Server, value?: number) {
  cluster.lastEvent = { kind, server: id, term, ...(value === undefined ? {} : { value }) };
}
