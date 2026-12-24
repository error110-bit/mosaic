import type { ReactNode } from "react";
import { ScenePlayer } from "@mosaic/ui";
import type { Lesson } from "@mosaic/ui";
import { BinarySearchLesson, binarySearchSources } from "./BinarySearchLesson";
import { RaftLesson } from "./raft/RaftLesson";
import { raftSources } from "./raft/script";
import { GradientDescentLesson, gradientDescentSources } from "./GradientDescentLesson";

export interface LessonEntry {
  id: string;
  title: string;
  summary: string;
  /** Extra words that should find this lesson. */
  keywords: string;
  /** How far the lesson's facts have been checked. */
  trust: string;
  preview: ReactNode;
  render: () => ReactNode;
}

const trustLabel = (sources: number, isReviewed: boolean) => `${sources} ${sources === 1 ? "source" : "sources"}, ${isReviewed ? "checked by a person" : "not yet checked by a person"}`;

/** Every lessons/<id>/lesson.json is picked up here, so adding a story lesson needs no code. */
const storyFiles = import.meta.glob<Lesson>("../../../lessons/*/lesson.json", { eager: true, import: "default" });

const storyLessons: LessonEntry[] = Object.values(storyFiles).map((lesson) => ({
  id: lesson.id,
  title: lesson.title,
  summary: lesson.summary,
  keywords: [...lesson.actors.map((actor) => actor.label), ...lesson.scenes.map((scene) => `${scene.title} ${scene.caption}`)].join(" "),
  trust: trustLabel(lesson.sources.length, lesson.review === "reviewed"),
  preview: <StoryPreview lesson={lesson} />,
  render: () => <ScenePlayer key={lesson.id} lesson={lesson} />,
}));

/** Lessons with their own simulation. */
const simulationLessons: LessonEntry[] = [
  {
    id: "raft",
    title: "Raft: how computers agree",
    summary: "Watch five servers vote for a leader and keep a number safe. Then unplug them, cut the network, and try to break it.",
    keywords: "consensus distributed systems leader election log replication term heartbeat majority quorum network partition split vote servers fault tolerance etcd",
    trust: trustLabel(raftSources.length, false),
    preview: <RaftPreview />,
    render: () => <RaftLesson />,
  },
  {
    id: "binary-search",
    title: "Find a number by halving",
    summary: "Pick a number, guess which half hides it, and watch the other half fall away. This is binary search.",
    keywords: "binary search sorted list array algorithm middle logarithm",
    trust: trustLabel(binarySearchSources.length, false),
    preview: <BinarySearchPreview />,
    render: () => <BinarySearchLesson />,
  },
  {
    id: "gradient-descent",
    title: "What is gradient descent?",
    summary: "Start with a bad guess, feel which way is downhill, and take small steps until it's good. Many AI models learn this way.",
    keywords: "gradient descent slope learning rate optimization loss machine learning training lowest point",
    trust: trustLabel(gradientDescentSources.length, false),
    preview: <GradientPreview />,
    render: () => <GradientDescentLesson />,
  },
];

export const lessons: readonly LessonEntry[] = [...storyLessons, ...simulationLessons];

export const lessonHref = (id: string) => `#/lessons/${id}`;

const fillerWords = new Set("a an the and or of to in on is are do does how what why when i me my you your it with for from about work works explain learn teach understand want happens".split(" "));
const wordsIn = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Ranks lessons by how many of the learner's words they contain. Titles count double. */
export function findLessons(request: string): readonly LessonEntry[] {
  const words = wordsIn(request).filter((word) => !fillerWords.has(word));
  if (words.length === 0) return lessons;
  const hits = (text: string) => {
    const available = wordsIn(text);
    return words.filter((word) => available.some((candidate) => candidate === word || (word.length >= 3 && candidate.startsWith(word)))).length;
  };
  return lessons
    .map((lesson) => ({ lesson, score: hits(lesson.title) * 2 + hits(`${lesson.summary} ${lesson.keywords}`) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .map(({ lesson }) => lesson);
}

/** Previews act out the idea. Their motion lives in shell.css and stops when the page is paused. */
function StoryPreview({ lesson }: { lesson: Lesson }) {
  const place = new Map(lesson.actors.map((actor) => [actor.id, { x: actor.x * 3.6, y: actor.y * 1.8 }]));
  const messages = lesson.scenes.flatMap((scene) => scene.messages ?? []);
  const routes = new Map(messages.map((message) => [[message.from, message.to].sort().join("|"), message]));
  // One packet follows the busiest scene, message by message.
  const journey = lesson.scenes.map((scene) => scene.messages ?? []).reduce((best, next) => (next.length > best.length ? next : best), []);
  const stops = journey.length > 0 ? [journey[0].from, ...journey.map((message) => message.to)].map((id) => place.get(id)!) : [];
  return (
    <svg viewBox="0 0 360 180" aria-hidden="true">
      {[...routes].map(([key, { from, to }]) => <line key={key} className="art-route" x1={place.get(from)!.x} y1={place.get(from)!.y} x2={place.get(to)!.x} y2={place.get(to)!.y} />)}
      {stops.length > 0 && <circle className="art-packet" r="9" style={{ offsetPath: `path("${stops.map(({ x, y }, index) => `${index ? "L" : "M"}${x} ${y}`).join("")}")` }} />}
      {lesson.actors.map(({ id }) => {
        const { x, y } = place.get(id)!;
        return <g key={id} transform={`translate(${x} ${y})`}><rect className="art-ink" x="-27" y="-20" width="54" height="40" rx="10" /><path className="art-detail" d="M-15 -8H15M-15 1H7M-15 10H-3" /></g>;
      })}
    </svg>
  );
}

/** Five servers. A signal from the one in the middle reaches each of the others in turn. */
function RaftPreview() {
  const others = [[64, 44], [296, 44], [64, 136], [296, 136]];
  return (
    <svg viewBox="0 0 360 180" aria-hidden="true">
      {others.map(([x, y]) => <line key={`${x}-${y}`} className="art-route" x1="180" y1="90" x2={x} y2={y} />)}
      <circle className="art-packet" r="9" style={{ offsetPath: `path("M180 90${others.map(([x, y]) => `L${x} ${y}L180 90`).join("")}")` }} />
      {others.map(([x, y]) => <circle key={`${x}-${y}`} className="art-ink" cx={x} cy={y} r="22" />)}
      <circle className="art-ink" cx="180" cy="90" r="32" />
      <path className="art-detail" d="M166 91L176 101L196 79" />
    </svg>
  );
}

/** A true search for 38: 23 is too small, 49 is too large, one number is left. */
function BinarySearchPreview() {
  return (
    <svg viewBox="0 0 360 180" aria-hidden="true">
      {[3, 8, 15, 23, 38, 49, 62, 77].map((value, index) => (
        <g key={value} className={index < 4 ? "art-ruled-out-first" : index > 4 ? "art-ruled-out-next" : "art-found"}>
          <rect className="art-ink" x={18 + index * 41} y="62" width="36" height="56" rx="10" />
          <text x={36 + index * 41} y="96" textAnchor="middle">{value}</text>
        </g>
      ))}
    </svg>
  );
}

function GradientPreview() {
  const curve = "M44 22Q180 296 316 22";
  return (
    <svg viewBox="0 0 360 180" aria-hidden="true">
      <path className="art-curve" d={curve} />
      <circle className="art-ball" r="14" style={{ offsetPath: `path("${curve}")` }} />
    </svg>
  );
}
