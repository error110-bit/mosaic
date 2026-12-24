import { useEffect, useState } from "react";
import { ChoiceQuestion, ClusterStage, ExplainBack, LessonParts, PartLayout, useSimulationController } from "@mosaic/ui";
import type { ClusterMessage, ClusterServer, LessonPartProps } from "@mosaic/ui";
import { SimulationEngine } from "@mosaic/simulation";
import type { JsonValue, SimulationState } from "@mosaic/simulation";
import { CLIENTS, SAM, YOU, createCluster, majorityOf, stepCluster } from "./cluster";
import type { Cluster, Command, Controls, Message, Scenario } from "./cluster";
import { leaderOf, nameOf, raftSources, read, scripts } from "./script";
import type { PartScript } from "./script";
import "./RaftLesson.css";

const STAGE = { width: 480, height: 460, cutAt: 178 };
const NORMAL_SPEED = 40;
const SLOW_SPEED = 14;

/** The cluster, run by the engine. What the learner does to it is a parameter, so the engine stays in charge of the state. */
function useCluster(scenario: Scenario) {
  const [engine] = useState(() => new SimulationEngine({
    initialState: createCluster(scenario) as unknown as SimulationState,
    parameters: [{ name: "down", type: "array", value: [] }, { name: "isCut", type: "boolean", value: false }, { name: "commands", type: "array", value: [] }],
  }, {
    onStep: ({ state, parameters }) => stepCluster(state as unknown as Cluster, parameters as unknown as Controls) as unknown as SimulationState,
  }));
  const simulation = useSimulationController({ engine, initialSpeed: NORMAL_SPEED });
  const controls = simulation.parameters as unknown as Controls;
  return {
    ...simulation,
    controls,
    cluster: simulation.state as unknown as Cluster,
    setDown: (down: readonly number[]) => simulation.setParameter("down", [...down]),
    setCut: (isCut: boolean) => simulation.setParameter("isCut", isCut),
    save: (...commands: Command[]) => simulation.setParameter("commands", [...controls.commands, ...commands] as unknown as JsonValue),
  };
}
type Simulation = ReturnType<typeof useCluster>;

// ---- What the learner sees ----

const LABELS: Record<Message["kind"], (message: Message) => Pick<ClusterMessage, "label" | "tone">> = {
  ask: () => ({ label: "vote?", tone: "ask" }),
  vote: (message) => (message.kind === "vote" && message.isYes ? { label: "yes", tone: "yes" } : { label: "no", tone: "no" }),
  append: (message) => (message.kind === "append" && message.entries.length ? { label: message.entries.map(({ value }) => value).join(" "), tone: "data" } : { tone: "beat" }),
  ack: (message) => (message.kind === "ack" && message.isNews ? { label: "got it", tone: "yes" } : { tone: "beat" }),
  request: (message) => ({ label: message.kind === "request" ? String(message.value) : "", tone: "data" }),
  reply: (message) => ({ label: message.kind === "reply" ? `saved ${message.value}` : "", tone: "yes" }),
};
/** Answers to heartbeats carry no news, so leaving them out keeps the picture readable. */
const isWorthShowing = (message: Message) => message.kind !== "ack" || message.isNews;

function ClusterView({ simulation, hasSam = false, isYouHidden = false, onSelectServer }: { simulation: Simulation; hasSam?: boolean; isYouHidden?: boolean; onSelectServer?: (id: number) => void }) {
  const { cluster, controls } = simulation;
  const isAlone = cluster.servers.length === 1;
  const placeOf = (id: number) => (id < 0 ? CLIENTS[id] : cluster.servers[id]);

  const servers = cluster.servers.map((server): ClusterServer => {
    const isDown = controls.down.includes(server.id);
    const isWaiting = !isDown && (server.role === "follower" || server.role === "candidate");
    const last = server.log[server.commit - 1];
    return {
      id: server.id, x: server.x, y: server.y, name: nameOf(server),
      tone: isDown ? "down" : isAlone || server.role === "copy" ? "follower" : server.role,
      role: isDown ? "Unplugged" : isAlone || server.role === "copy" ? undefined : `${{ leader: "Leader", candidate: "Candidate", follower: "Follower" }[server.role]}, term ${server.term}`,
      value: last && String(last.value),
      timeLeft: isWaiting ? 1 - server.timer / server.timeout : undefined,
      entries: isAlone || server.role === "copy" ? [] : server.log.map((entry, index) => ({ label: String(entry.value), isSaved: index < server.commit })).slice(-4),
    };
  });
  const messages = cluster.messages.filter(isWorthShowing).flatMap((message): ClusterMessage[] => {
    const from = placeOf(message.from);
    const to = placeOf(message.to);
    const progress = Math.min(1, (cluster.tick - message.sentAt) / (message.arrivesAt - message.sentAt));
    const x = from.x + (to.x - from.x) * progress;
    const y = from.y + (to.y - from.y) * progress;
    // A message that cannot cross the cut stops there.
    const hasHitCut = message.isLost && (from.y < STAGE.cutAt ? y > STAGE.cutAt - 10 : y < STAGE.cutAt + 10);
    return hasHitCut ? [] : [{ id: message.id, x, y, ...LABELS[message.kind](message) }];
  });

  return (
    <div className="raft-stage">
      <ClusterStage
        width={STAGE.width}
        height={isAlone ? 300 : STAGE.height}
        cutAt={controls.isCut ? STAGE.cutAt : undefined}
        servers={servers}
        messages={messages}
        people={[...(isYouHidden ? [] : [{ id: YOU, ...CLIENTS[YOU], name: "You" }]), ...(hasSam ? [{ id: SAM, ...CLIENTS[SAM], name: "Sam" }] : [])]}
        onSelectServer={onSelectServer}
        selectLabel={({ id, name, role }) => `${controls.down.includes(id) ? "Plug in" : "Unplug"} server ${name}. ${role ?? ""}`}
        label="Servers and the messages between them"
      />
    </div>
  );
}

function PlaybackButtons({ simulation }: { simulation: Simulation }) {
  const isSlow = simulation.speed === SLOW_SPEED;
  return <>
    <button type="button" onClick={simulation.isPlaying ? simulation.pause : simulation.play}>{simulation.isPlaying ? "Pause" : "Play"}</button>
    <button type="button" aria-pressed={isSlow} onClick={() => simulation.setSpeed(isSlow ? NORMAL_SPEED : SLOW_SPEED)}>Slow motion</button>
  </>;
}

/** Turns a script into a part of the lesson: short steps the learner moves through. */
function scriptedPart(script: PartScript, index: number) {
  return function ScriptedPart(props: LessonPartProps) {
    const [runs, setRuns] = useState(0);
    const seeds = [script.scenario.seed ?? 1, ...(script.otherSeeds ?? [])];
    return <Run key={runs} {...props} script={script} number={index + 1} scenario={{ ...script.scenario, seed: seeds[runs % seeds.length] }} onRunAgain={() => setRuns(runs + 1)} />;
  };
}

function Run({ script, number, scenario, onRunAgain, onDone, nav }: LessonPartProps & { script: PartScript; number: number; scenario: Scenario; onRunAgain: () => void }) {
  const simulation = useCluster(scenario);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string>();
  const { cluster, play, pause } = simulation;
  const step = script.steps[index];
  const isLast = index === script.steps.length - 1;
  const isWatching = "watch" in step;
  const hasHappened = isWatching && step.until(cluster);

  const goOn = () => {
    setAnswer(undefined);
    setIndex((current) => Math.min(current + 1, script.steps.length - 1));
  };

  // Time only runs while there is something to watch.
  useEffect(() => { (isWatching ? play : pause)(); }, [isWatching, index, play, pause]);
  useEffect(() => { if (hasHappened) goOn(); }, [hasHappened]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isLast) onDone(); }, [isLast]);

  return (
    <PartLayout number={number} total={PARTS.length} title={script.title} sources={raftSources} refs={script.refs} visual={<ClusterView simulation={simulation} hasSam={script.hasSam} isYouHidden={script.isYouHidden} />}>
      <div className="raft-step" aria-live="polite">
        {"say" in step && <p key={index}>{read(step.say, cluster)}</p>}
        {isWatching && <p key={index}>{read(step.watch, cluster)}</p>}
        {"ask" in step && <ChoiceQuestion key={index} {...step.ask} value={answer} onAnswer={setAnswer} />}
      </div>
      {!isLast && <nav className="mosaic-story-nav" aria-label="This part">
        {isWatching && <PlaybackButtons simulation={simulation} />}
        {"ask" in step && <button type="button" className="is-primary" disabled={answer === undefined} onClick={goOn}>{answer === undefined ? "Answer to continue" : "Continue"}</button>}
        {"say" in step && (step.numbers
          ? step.numbers.map((value) => <button key={value} type="button" className="is-primary" onClick={() => { step.act?.(simulation, value); goOn(); }}>Save {value}</button>)
          : <button type="button" className="is-primary" onClick={() => { step.act?.(simulation, 0); goOn(); }}>{step.button ?? "Continue"}</button>)}
      </nav>}
      {isLast && <nav className="mosaic-story-nav" aria-label="This part"><button type="button" onClick={onRunAgain}>{script.otherSeeds ? "Run it again with new timers" : "Run it again"}</button></nav>}
      {nav}
    </PartLayout>
  );
}

/** The last part has no script. The learner breaks things, then explains the idea. */
function SandboxPart({ isDone, onDone, nav }: LessonPartProps) {
  const simulation = useCluster({ layout: "five", seed: 19 });
  const { cluster, controls, play, setDown, setCut, save } = simulation;
  const [answer, setAnswer] = useState<string | undefined>(isDone ? "two" : undefined);
  const nextNumber = (controls.commands.length % 9) + 1;
  const running = cluster.servers.length - controls.down.length;

  useEffect(() => { play(); }, [play]);

  const toggle = (id: number) => setDown(controls.down.includes(id) ? controls.down.filter((other) => other !== id) : [...controls.down, id]);

  return (
    <PartLayout number={8} total={PARTS.length} title="Break it yourself" sources={raftSources} refs={[{ sourceId: "etcd", section: "What is failure tolerance?" }, { sourceId: "paper", section: "5.1 Raft basics" }]} visual={<div className="raft-sandbox">
      <ClusterView simulation={simulation} hasSam={controls.isCut} onSelectServer={toggle} />
      <p role="status">{statusOf(cluster, controls)}</p>
    </div>}>
      <p>Everything is live now. <strong>Press a server</strong> to unplug it, and press it again to plug it back in.</p>
      <nav className="mosaic-story-nav" aria-label="Controls">
        <button type="button" className="is-primary" onClick={() => save({ client: YOU, value: nextNumber })}>Save {nextNumber}</button>
        <button type="button" onClick={() => setCut(!controls.isCut)}>{controls.isCut ? "Fix the cable" : "Cut the cable"}</button>
        <PlaybackButtons simulation={simulation} />
      </nav>
      <p className="mosaic-story-note"><strong>Your challenge:</strong> how many servers can you unplug before new numbers stop being saved? {running === cluster.servers.length ? "All five are running." : `${running} of 5 are running.`}</p>
      <ChoiceQuestion
        prompt="How many of the five can break while the others keep saving?"
        choices={[{ id: "one", label: "1" }, { id: "two", label: "2" }, { id: "three", label: "3" }, { id: "four", label: "4" }]}
        correctChoiceId="two"
        explanation="With two broken, three are left, and three is more than half of five. With three broken, the last two can never get enough votes or copies. They wait, instead of saving something they might lose."
        value={answer}
        onAnswer={setAnswer}
      />
      {answer !== undefined && <ExplainBack topic="Raft" isDone={isDone} onDone={onDone} points={[
        "Several servers keep copies, so nothing is lost when one breaks.",
        "They vote for one leader. It needs more than half of the votes.",
        "Every change goes to the leader, which sends it to the others. It's saved once more than half have it.",
        "If the leader goes quiet, the others choose a new one that has everything saved so far.",
        "If the network splits, only the side with more than half can save. The other side catches up later.",
      ]}>
        <p>Did you notice that "more than half" does all the work? Any two groups of more than half share at least one server, and that server remembers.</p>
      </ExplainBack>}
      {nav}
    </PartLayout>
  );
}

function statusOf(cluster: Cluster, controls: Controls): string {
  const leader = leaderOf(cluster);
  const event = cluster.lastEvent;
  const running = cluster.servers.length - controls.down.length;
  if (running < majorityOf(cluster)) return `Only ${running} of 5 are running. That isn't more than half, so nothing new can be saved.`;
  if (cluster.waiting.length > 0) return "Your number is waiting for a leader.";
  if (event?.kind === "candidate" && !leader) return `${nameOf({ id: event.server })} is asking for votes in term ${event.term}.`;
  if (event?.kind === "refused" && !leader) return `${nameOf({ id: event.server })} refused to vote, because the candidate's log is behind its own.`;
  if (event?.kind === "dropped") return `${nameOf({ id: event.server })} dropped ${event.value}, which was never saved, to match the leader.`;
  if (event?.kind === "stepped-down") return `${nameOf({ id: event.server })} saw a newer term and stopped leading.`;
  if (event?.kind === "committed" && leader) return `${event.value} is saved. More than half of the servers have it.`;
  return leader ? `${nameOf(leader)} leads term ${leader.term}.` : "No leader. The followers are waiting for a timer to run out.";
}

const PARTS = [...scripts.map(scriptedPart), SandboxPart];

export function RaftLesson() {
  return <LessonParts title="Raft: how computers agree" summary="Several servers keep the same data. Then one breaks, or the network splits. How do they still agree on what's true? Watch them work it out, then try to break them." review="unreviewed" parts={PARTS} />;
}
