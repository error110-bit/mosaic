import { useState } from "react";
import type { CSSProperties } from "react";
import type { ActorState, Lesson, LessonActor, LessonScene, LessonSource, ScenePrediction } from "@mosaic/schemas";
import { motion, useReducedMotion } from "framer-motion";

export type { Lesson, LessonActor, LessonScene, LessonSource, ScenePrediction } from "@mosaic/schemas";

/** Seconds each message spends travelling, and the pause before the next one leaves. */
const TRAVEL = 1.3;
const GAP = 0.35;

const stateLabels: Record<ActorState, string> = { idle: "Waiting", active: "Working", success: "Done", error: "Problem" };

export interface SceneStageProps {
  actors: readonly LessonActor[];
  scene: LessonScene;
  selectedActorId?: string;
  onSelectActor?: (id: string) => void;
}

/** Draws one scene: actors as tiles, and messages that travel between them in order. */
export function SceneStage({ actors, scene, selectedActorId, onSelectActor }: SceneStageProps) {
  const reducedMotion = useReducedMotion();
  const byId = new Map(actors.map((actor) => [actor.id, actor]));
  const messages = scene.messages ?? [];
  // Tiles only show their final state after the last message has landed.
  const settleDelay = reducedMotion ? 0 : messages.length * (TRAVEL + GAP);
  const routes = new Map(messages.map((message) => [[message.from, message.to].sort().join("|"), message]));

  return (
    <div className="mosaic-stage">
      <svg className="mosaic-stage-routes" aria-hidden="true">
        {[...routes].map(([key, { from, to }]) => {
          const start = byId.get(from);
          const end = byId.get(to);
          return start && end && <line key={key} x1={`${start.x}%`} y1={`${start.y}%`} x2={`${end.x}%`} y2={`${end.y}%`} />;
        })}
      </svg>

      {scene.actors.map(({ id, state = "idle", note }) => {
        const actor = byId.get(id);
        if (!actor) return null;
        return (
          <button key={id} type="button" className={`mosaic-actor is-${state}`} aria-pressed={selectedActorId === id} onClick={() => onSelectActor?.(id)} style={{ left: `${actor.x}%`, top: `${actor.y}%`, "--settle": `${settleDelay}s` } as CSSProperties}>
            <span className="mosaic-actor-label">{actor.label}</span>
            <motion.span className="mosaic-actor-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: settleDelay, duration: 0.3 }}>{note ?? stateLabels[state]}</motion.span>
          </button>
        );
      })}

      {!reducedMotion && messages.map((message, index) => {
        const from = byId.get(message.from);
        const to = byId.get(message.to);
        if (!from || !to) return null;
        // A lost message fades out before it gets there.
        const reach = message.lost ? 0.6 : 1;
        return (
          <motion.span
            key={index}
            className={`mosaic-message ${message.lost ? "is-lost" : ""}`}
            aria-hidden="true"
            initial={{ left: `${from.x}%`, top: `${from.y}%`, opacity: 0 }}
            animate={{ left: `${from.x + (to.x - from.x) * reach}%`, top: `${from.y + (to.y - from.y) * reach}%`, opacity: [0, 1, 1, 0] }}
            transition={{ delay: index * (TRAVEL + GAP), duration: TRAVEL, ease: "easeInOut", opacity: { delay: index * (TRAVEL + GAP), duration: TRAVEL, times: [0, 0.15, 0.85, 1] } }}
          >{message.label}</motion.span>
        );
      })}
    </div>
  );
}

export interface LessonHeaderProps {
  title: string;
  summary: string;
  review: Lesson["review"];
}

/** Names the lesson and says plainly whether a person has checked it. */
export function LessonHeader({ title, summary, review }: LessonHeaderProps) {
  return (
    <header className="mosaic-story-header">
      <h1>{title}</h1>
      <p>{summary}</p>
      <p className={`mosaic-review is-${review}`}>{review === "reviewed" ? "Checked against its sources by a person" : "Not yet checked by a person. Sources are listed with each step."}</p>
    </header>
  );
}

export interface ChoiceQuestionProps extends ScenePrediction {
  /** The chosen id, or undefined until the learner answers. */
  value?: string;
  onAnswer: (id: string) => void;
}

/** Asks one question, then marks the answer and explains why. */
export function ChoiceQuestion({ prompt, choices, correctChoiceId, explanation, value, onAnswer }: ChoiceQuestionProps) {
  const isAnswered = value !== undefined;
  return (
    <div className="mosaic-story-prediction">
      <h3>{prompt}</h3>
      <div role="group" aria-label={prompt}>
        {choices.map((choice) => {
          const result = !isAnswered ? "" : choice.id === correctChoiceId ? "is-correct" : choice.id === value ? "is-incorrect" : "";
          return <button key={choice.id} type="button" className={result} disabled={isAnswered} onClick={() => onAnswer(choice.id)}>{choice.label}</button>;
        })}
      </div>
      <div role="status">{isAnswered && <p><strong>{value === correctChoiceId ? "That's right." : "Not quite."}</strong> {explanation}</p>}</div>
    </div>
  );
}

export interface SourceListProps {
  sources: readonly LessonSource[];
  refs: LessonScene["sourceRefs"];
}

/** Links the exact places a step's facts come from. */
export function SourceList({ sources, refs }: SourceListProps) {
  return (
    <p className="mosaic-story-sources">Sources: {refs.map(({ sourceId, section }, index) => {
      const source = sources.find(({ id }) => id === sourceId);
      return source && <span key={`${sourceId}-${section}`}>{index > 0 && "; "}<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> ({section})</span>;
    })}</p>
  );
}

export interface ScenePlayerProps {
  lesson: Lesson;
  className?: string;
}

/** Plays a story lesson one scene at a time. The learner sets the pace and predicts before key moments. */
export function ScenePlayer({ lesson, className }: ScenePlayerProps) {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [replays, setReplays] = useState(0);
  const [answers, setAnswers] = useState<Readonly<Record<string, string>>>({});
  const [selectedActorId, setSelectedActorId] = useState<string>();

  const scene = lesson.scenes[sceneIndex];
  const { prediction, messages = [] } = scene;
  const answer = answers[scene.id];
  const isLast = sceneIndex === lesson.scenes.length - 1;
  const isBlocked = prediction !== undefined && answer === undefined;
  const actorsById = new Map(lesson.actors.map((actor) => [actor.id, actor]));
  const selectedActor = selectedActorId ? actorsById.get(selectedActorId) : undefined;

  const goTo = (index: number) => {
    setSceneIndex(index);
    setSelectedActorId(undefined);
  };
  const restart = () => {
    setAnswers({});
    goTo(0);
  };

  return (
    <article className={`mosaic-story ${className ?? ""}`}>
      <LessonHeader title={lesson.title} summary={lesson.summary} review={lesson.review} />

      <div className="mosaic-story-body">
        <div className="mosaic-story-visual">
          <SceneStage key={`${scene.id}-${replays}`} actors={lesson.actors} scene={scene} selectedActorId={selectedActorId} onSelectActor={(id) => setSelectedActorId(id === selectedActorId ? undefined : id)} />
          <p className="mosaic-actor-help" aria-live="polite">{selectedActor ? <><strong>{selectedActor.label}:</strong> {selectedActor.description}</> : "Select any tile to see what it does."}</p>
        </div>

        <section className="mosaic-story-text" aria-label="Explanation">
          <div aria-live="polite">
            <p className="mosaic-story-count">Step {sceneIndex + 1} of {lesson.scenes.length}</p>
            <h2>{scene.title}</h2>
            <p>{scene.caption}</p>
          </div>

          {messages.length > 0 && <ol className="mosaic-transcript" aria-label="Messages in this step">
            {messages.map((message, index) => <li key={index}><span>{actorsById.get(message.from)?.label} → {actorsById.get(message.to)?.label}</span> {message.label}{message.lost && " (no reply)"}</li>)}
          </ol>}

          {prediction && <ChoiceQuestion {...prediction} value={answer} onAnswer={(id) => setAnswers({ ...answers, [scene.id]: id })} />}

          <nav className="mosaic-story-nav" aria-label="Lesson steps">
            <button type="button" onClick={() => goTo(sceneIndex - 1)} disabled={sceneIndex === 0}>Back</button>
            {messages.length > 0 && <button type="button" onClick={() => setReplays(replays + 1)}>Replay</button>}
            {isLast
              ? <button type="button" className="is-primary" onClick={restart}>Start again</button>
              : <button type="button" className="is-primary" onClick={() => goTo(sceneIndex + 1)} disabled={isBlocked}>{isBlocked ? "Answer to continue" : "Next"}</button>}
          </nav>

          <SourceList sources={lesson.sources} refs={scene.sourceRefs} />
        </section>
      </div>
    </article>
  );
}
