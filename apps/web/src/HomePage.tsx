import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { flushSync } from "react-dom";
import { findLessons, lessonHref, lessons } from "./lessons";

const tints = ["#c9dcec", "#cfe3d6", "#f1dfbb", "#dcd8ec", "#eed0ca"];

/** Lets tiles glide to their new places when the search changes. Older browsers just switch. */
function withTransition(update: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) update();
  else document.startViewTransition(() => flushSync(update));
}

export function HomePage({ isMissing }: { isMissing: boolean }) {
  const [request, setRequest] = useState("");
  const [shown, setShown] = useState(lessons);
  const [isPaused, setIsPaused] = useState(false);
  const topic = request.trim();
  const matches = findLessons(request);
  const isFiltered = shown.length < lessons.length;

  const search = (value: string) => {
    setRequest(value);
    const found = findLessons(value);
    const next = found.length > 0 ? found : lessons;
    if (next.map(({ id }) => id).join() !== shown.map(({ id }) => id).join()) withTransition(() => setShown(next));
  };
  const openBestMatch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (topic && matches.length > 0) window.location.hash = lessonHref(matches[0].id);
  };

  const tiles = shown.map((lesson, index) => (
    <li key={lesson.id} className="home-tile" style={{ "--tint": tints[lessons.indexOf(lesson) % tints.length], "--order": index + 1, "--from-x": `${index % 2 ? -60 : 60}px`, "--from-turn": `${index % 2 ? -6 : 6}deg`, viewTransitionName: `tile-${lesson.id}` } as CSSProperties}>
      <a href={lessonHref(lesson.id)}>
        {lesson.preview}
        <div><h2>{lesson.title}</h2><p>{lesson.summary}</p><p className="home-trust">{lesson.trust}</p></div>
      </a>
    </li>
  ));
  // The turning tiles sit between the second and third lessons, and step aside for a search.
  if (!isFiltered) tiles.splice(2, 0, <TurningTiles key="turns" />);

  return (
    <main className={`home ${isPaused ? "is-paused" : ""}`}>
      <ul className="home-mosaic">
        <li className="home-ask" style={{ "--order": 0 } as CSSProperties}>
          <h1>What do you want to understand?</h1>
          <p>Hard ideas, shown as they happen. Go step by step, make a guess, and see if you were right.</p>
          <form onSubmit={openBestMatch} role="search">
            <label htmlFor="topic">Topic</label>
            <div><input id="topic" value={request} onChange={(event) => search(event.target.value)} placeholder="How do websites load?" autoComplete="off" /><button type="submit">Find lesson</button></div>
          </form>
          <div role="status">
            {topic && matches.length === 0
              ? <p className="home-notice">There's no lesson on “{topic}” yet. Try one of these instead.</p>
              : isMissing && !topic && <p className="home-notice">That lesson doesn't exist. Here are the ones we have.</p>}
          </div>
        </li>
        {tiles}
      </ul>
      <button type="button" className="home-pause" onClick={() => setIsPaused(!isPaused)}>{isPaused ? "Play animations" : "Pause animations"}</button>
    </main>
  );
}

/** A small toy: every quarter circle turns when the pointer touches it. */
function TurningTiles() {
  const [turns, setTurns] = useState([0, 1, 3, 2, 2, 0, 1, 3, 0, 1]);
  const turn = (index: number) => setTurns((current) => current.map((value, position) => (position === index ? value + 1 : value)));
  return (
    <li className="home-turns" aria-hidden="true" style={{ "--order": 3, viewTransitionName: "turning-tiles" } as CSSProperties}>
      {turns.map((value, index) => <span key={index} onPointerEnter={() => turn(index)} style={{ "--turns": value, "--tint": tints[(index * 3 + 1) % tints.length] } as CSSProperties} />)}
    </li>
  );
}
