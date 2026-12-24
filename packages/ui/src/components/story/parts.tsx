import { useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import type { Lesson, LessonScene, LessonSource } from "@mosaic/schemas";
import { LessonHeader, SourceList } from "./index.js";

export interface LessonPartProps {
  /** True once the learner has finished this part, even if they came back to it. */
  isDone: boolean;
  onDone: () => void;
  /** Back and Next. Put them after the part's own controls. */
  nav: ReactNode;
}

export interface LessonPartsProps {
  title: string;
  summary: string;
  review: Lesson["review"];
  parts: readonly ComponentType<LessonPartProps>[];
}

/** A lesson made of interactive parts. Next appears when the current part is finished. */
export function LessonParts({ title, summary, review, parts }: LessonPartsProps) {
  const [part, setPart] = useState(0);
  const [doneParts, setDoneParts] = useState<readonly number[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const isDone = doneParts.includes(part);
  const Part = parts[part];

  const goTo = (index: number) => {
    setPart(index);
    // On a phone the button is below the picture, so bring the new picture into view.
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  };

  return (
    <article className="mosaic-story">
      <LessonHeader title={title} summary={summary} review={review} />
      <div ref={top}>
        <Part
          key={part}
          isDone={isDone}
          onDone={() => setDoneParts((done) => done.includes(part) ? done : [...done, part])}
          nav={(part > 0 || isDone) && <nav className="mosaic-story-nav" aria-label="Lesson parts">
            {part > 0 && <button type="button" onClick={() => goTo(part - 1)}>Back</button>}
            {isDone && (part < parts.length - 1
              ? <button type="button" className="is-primary" onClick={() => goTo(part + 1)}>Next</button>
              : <button type="button" className="is-primary" onClick={() => goTo(0)}>Start again</button>)}
          </nav>}
        />
      </div>
    </article>
  );
}

export interface PartLayoutProps {
  number: number;
  total: number;
  title: string;
  visual: ReactNode;
  sources: readonly LessonSource[];
  refs: LessonScene["sourceRefs"];
  children: ReactNode;
}

/** One part: the picture on one side, the words and sources on the other. */
export function PartLayout({ number, total, title, visual, sources, refs, children }: PartLayoutProps) {
  return (
    <div className="mosaic-story-body">
      <div className="mosaic-part-visual">{visual}</div>
      <section className="mosaic-story-text" aria-label="Explanation">
        <p className="mosaic-story-count">Part {number} of {total}</p>
        <h2 className="mosaic-part-title">{title}</h2>
        {children}
        <SourceList sources={sources} refs={refs} />
      </section>
    </div>
  );
}

export interface ExplainBackProps {
  /** What to explain, as in "explain <topic> to a friend". */
  topic: string;
  /** What a good explanation covers. Shown after the learner has written theirs. */
  points: readonly string[];
  children?: ReactNode;
  isDone: boolean;
  onDone: () => void;
}

/** Asks the learner to explain the idea in their own words, then shows what a good answer covers. */
export function ExplainBack({ topic, points, children, isDone, onDone }: ExplainBackProps) {
  const [words, setWords] = useState("");
  const isEmpty = words.trim() === "";
  return <>
    <label className="mosaic-explain"><strong>Now explain {topic} to a friend, in your own words</strong>
      <textarea rows={4} value={words} onChange={(event) => setWords(event.target.value)} />
      <small>This stays on your screen. Nobody else sees it.</small>
    </label>
    {isDone
      ? <div role="status" className="mosaic-explain-answer">
        <h3>Did you say something like this?</h3>
        <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
        {children}
      </div>
      : <nav className="mosaic-story-nav" aria-label="Check your explanation"><button type="button" className="is-primary" disabled={isEmpty} onClick={onDone}>{isEmpty ? "Write a sentence or two first" : "Compare my answer"}</button></nav>}
  </>;
}
