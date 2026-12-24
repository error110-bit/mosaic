import { useState } from "react";
import {
  ChoiceQuestion,
  Explanation,
  Formula,
  LessonHeader,
  SourceList,
  useSimulationController,
} from "@mosaic/ui";
import type { LessonSource } from "@mosaic/ui";
import { SimulationEngine } from "@mosaic/simulation";
import type { SimulationState, ValidatedSimulationSpec } from "@mosaic/simulation";
import "./BinarySearchLesson.css";

const SORTED_ARRAY: readonly number[] = [3, 8, 15, 23, 38, 49, 62, 77, 85, 94];

function buildSimulationSpec(initialTarget: number): ValidatedSimulationSpec {
  return {
    initialState: {
      stepCount: 0,
      low: 0,
      high: SORTED_ARRAY.length - 1,
      mid: Math.floor((SORTED_ARRAY.length - 1) / 2),
      status: "searching",
      remaining: SORTED_ARRAY.length,
      lastAction: "Every number is still a possible answer.",
      comparisonResult: "pending",
    },
    parameters: [{ name: "target", type: "number", value: initialTarget }],
    eventRules: [
      {
        name: "target_found",
        condition: {
          expression: {
            type: "operation",
            operation: "equal",
            operands: [
              { type: "state", path: ["status"] },
              { type: "literal", value: "found" },
            ],
          },
        },
        payload: { type: "state", path: ["mid"] },
      },
      {
        name: "target_not_found",
        condition: {
          expression: {
            type: "operation",
            operation: "equal",
            operands: [
              { type: "state", path: ["status"] },
              { type: "literal", value: "not_found" },
            ],
          },
        },
        payload: { type: "state", path: ["stepCount"] },
      },
    ],
  };
}

export const binarySearchSources: readonly LessonSource[] = [
  { id: "nist", title: "NIST Dictionary of Algorithms: binary search", url: "https://xlinux.nist.gov/dads/HTML/binarySearch.html" },
  { id: "princeton", title: "Princeton, Algorithms (Sedgewick and Wayne)", url: "https://algs4.cs.princeton.edu/31elementary/" },
];

/** At most lg N + 1 comparisons, rounded down (Princeton, Proposition B). */
const mostChecks = (size: number) => Math.floor(Math.log2(size)) + 1;

interface Check {
  value: number;
  relation: "smaller than" | "larger than" | "equal to";
  remaining: number;
}

export function BinarySearchLesson() {
  const [engine] = useState(() => new SimulationEngine(buildSimulationSpec(77), {
    // The branch-and-bound search loop is intentionally kept as the engine's
    // escape hatch: it selects an array element and updates several related fields.
    onStep: ({ state, parameters }): SimulationState => {
      const target = Number(parameters.target);
      const low = Number(state.low);
      const high = Number(state.high);
      const stepCount = Number(state.stepCount) + 1;

      if (String(state.status) !== "searching") return state;
      if (low > high) {
        return {
          ...state,
          stepCount,
          status: "not_found",
          remaining: 0,
          comparisonResult: "not_found",
          lastAction: `The range is empty, so ${target} is not in this list.`,
        };
      }

      const mid = Math.floor((low + high) / 2);
      const middleValue = SORTED_ARRAY[mid];
      if (middleValue === target) {
        return {
          ...state,
          stepCount,
          mid,
          status: "found",
          remaining: 1,
          comparisonResult: "equal",
          lastAction: `${middleValue} is the target. We found it after ${stepCount} ${stepCount === 1 ? "comparison" : "comparisons"}.`,
        };
      }

      if (middleValue < target) {
        const nextLow = mid + 1;
        const remaining = Math.max(0, high - nextLow + 1);
        return {
          ...state,
          stepCount,
          low: nextLow,
          mid,
          status: remaining === 0 ? "not_found" : "searching",
          remaining,
          comparisonResult: "less",
          lastAction: `${middleValue} is smaller than ${target}. Because the list is sorted, every number to its left is smaller too. We can remove those numbers and keep the right side.`,
        };
      }

      const nextHigh = mid - 1;
      const remaining = Math.max(0, nextHigh - low + 1);
      return {
        ...state,
        stepCount,
        high: nextHigh,
        mid,
        status: remaining === 0 ? "not_found" : "searching",
        remaining,
        comparisonResult: "greater",
        lastAction: `${middleValue} is larger than ${target}. Because the list is sorted, every number to its right is larger too. We can remove those numbers and keep the left side.`,
      };
    },
  }));
  const simulation = useSimulationController({ engine });
  const [isPicking, setIsPicking] = useState(true);
  const [guess, setGuess] = useState<string>();
  const [checks, setChecks] = useState<readonly Check[]>([]);
  const [quizAnswer, setQuizAnswer] = useState<string>();

  const size = SORTED_ARRAY.length;
  const low = Number(simulation.state.low);
  const high = Number(simulation.state.high);
  const lastMid = Number(simulation.state.mid);
  const status = String(simulation.state.status);
  const target = Number(simulation.parameters.target);
  const finished = status !== "searching";
  const found = status === "found";
  const mid = Math.floor((low + high) / 2);
  const middle = SORTED_ARRAY[mid];
  const remaining = finished ? (found ? 1 : 0) : high - low + 1;

  const pick = (value: number) => {
    simulation.reset();
    simulation.setParameter("target", value);
    setGuess(undefined);
    setChecks([]);
    setIsPicking(false);
  };
  const check = () => {
    const { state } = simulation.step();
    setChecks([...checks, { value: middle, relation: middle === target ? "equal to" : middle < target ? "smaller than" : "larger than", remaining: Number(state.remaining) }]);
    setGuess(undefined);
  };
  const pickAgain = () => {
    simulation.reset();
    setChecks([]);
    setGuess(undefined);
    setIsPicking(true);
  };

  const stateOf = (index: number) => {
    if (isPicking) return "is-choice";
    if (found) return index === lastMid ? "is-found" : "is-out";
    if (finished || index < low || index > high) return "is-out";
    return index === mid ? "is-middle" : "";
  };
  const spoken: Record<string, string> = { "is-choice": "choose this number", "is-found": "found", "is-out": "ruled out", "is-middle": "middle", "": "still possible" };

  return (
    <article className="mosaic-story">
      <LessonHeader title="Find a number by halving" summary="Checking every number one by one is slow. If the list is in order, you can throw away half of it with a single look. That is binary search." review="unreviewed" />

      <div className="mosaic-story-body">
        <div className="bs-stage">
          <p className="bs-target">{isPicking ? "Pick a number to find" : <>Looking for <strong>{target}</strong></>}</p>

          <div className="bs-board">
            <div className="bs-track" role="group" aria-label="Numbers in order, smallest to largest">
              {SORTED_ARRAY.map((value, index) => {
                const state = stateOf(index);
                return <button key={value} type="button" className={`bs-tile ${state}`} disabled={!isPicking} onClick={() => pick(value)} aria-label={`${value}, ${spoken[state]}`}>{value}</button>;
              })}
            </div>
            {!isPicking && !finished && <div className="bs-range" style={{ left: `${low * 100 / size}%`, width: `${(high - low + 1) * 100 / size}%` }}>{remaining} possible</div>}
          </div>

          <ol className="bs-bars" aria-label="Numbers left after each check">
            <li><span>Start</span><i style={{ width: "100%" }} /><b>{size}</b></li>
            {checks.map((item, index) => <li key={index}><span>Check {index + 1}</span><i style={{ width: `${item.remaining * 100 / size}%` }} /><b>{item.remaining}</b></li>)}
          </ol>
        </div>

        <section className="mosaic-story-text" aria-label="Explanation">
          {isPicking ? <>
            <Explanation title="Pick a number">
              <p>These ten numbers are sorted from smallest to largest. Choose any one on the board, and see how few looks it takes to find it.</p>
            </Explanation>
            <nav className="mosaic-story-nav" aria-label="Lesson steps"><button type="button" onClick={() => pick(50)}>Try 50, which isn't there</button></nav>
          </> : !finished ? <>
            <Explanation title={checks.length === 0 ? "Look in the middle" : "Look in the middle of what's left"}>
              <p>{checks.length === 0 ? "" : `${checks[checks.length - 1].value} was ${checks[checks.length - 1].relation} ${target}, so that whole side is gone. `}The middle number is now <strong>{middle}</strong>.{(high - low) % 2 === 1 && " With an even count, we use the left one of the two middle numbers."}</p>
            </Explanation>
            <ChoiceQuestion
              key={checks.length}
              prompt={`Where could ${target} be?`}
              choices={[{ id: "smaller", label: `Left of ${middle}` }, { id: "same", label: `It is ${middle}` }, { id: "larger", label: `Right of ${middle}` }]}
              correctChoiceId={middle === target ? "same" : middle < target ? "larger" : "smaller"}
              explanation={middle === target ? `${middle} is the number we want.` : `${middle} is ${middle < target ? "smaller" : "larger"} than ${target}, and the list is in order. So ${middle} and everything to its ${middle < target ? "left" : "right"} can go.`}
              value={guess}
              onAnswer={setGuess}
            />
            <nav className="mosaic-story-nav" aria-label="Lesson steps">
              <button type="button" onClick={pickAgain}>Change number</button>
              <button type="button" className="is-primary" onClick={check} disabled={guess === undefined}>{guess === undefined ? "Answer to continue" : middle === target ? "Finish" : "Rule them out"}</button>
            </nav>
          </> : <>
            <div role="status"><Explanation title={found ? `Found ${target}` : `${target} isn't in the list`}>
              <p>{found ? `It took ${checks.length} ${checks.length === 1 ? "check" : "checks"}.` : `After ${checks.length} checks, there is nowhere left to look.`} Going one by one from the left would have taken {found ? lastMid + 1 : SORTED_ARRAY.findIndex((value) => value > target) + 1 || size}.</p>
            </Explanation></div>
            <ol className="mosaic-transcript" aria-label="Checks made">
              {checks.map((item, index) => <li key={index}>{item.value} is {item.relation} {target}</li>)}
            </ol>
            <nav className="mosaic-story-nav" aria-label="Lesson steps">
              {found && <button type="button" onClick={() => pick(50)}>Try 50, which isn't there</button>}
              <button type="button" className="is-primary" onClick={pickAgain}>Pick another number</button>
            </nav>
          </>}
          <SourceList sources={binarySearchSources} refs={[{ sourceId: "nist", section: "Definition" }, { sourceId: "princeton", section: "3.1, Binary search" }]} />
        </section>
      </div>

      {finished && <section className="bs-wrap-up" aria-label="What you learned">
        <div>
          <h2>Bigger lists barely take longer</h2>
          <p>Each check removes about half of what is left. Doubling the list adds only one more check.</p>
          <dl className="bs-growth">
            {[10, 1_000, 1_000_000].map((count) => <div key={count}><dt>{count.toLocaleString("en")} numbers</dt><dd>{mostChecks(count)} checks at most</dd><i style={{ width: `${mostChecks(count) * 100 / 20}%` }} /></div>)}
          </dl>
          <Formula label="Most checks needed for n numbers" expression="Most checks for n numbers = log₂(n) + 1, rounded down" />
          <SourceList sources={binarySearchSources} refs={[{ sourceId: "princeton", section: "3.1, Proposition B" }]} />
        </div>
        <ChoiceQuestion
          prompt="What would happen if the numbers were not in order?"
          choices={[{ id: "same", label: "It would still work" }, { id: "slower", label: "It would work, but more slowly" }, { id: "miss", label: "It could throw away the half with the answer" }]}
          correctChoiceId="miss"
          explanation="We can only rule out a side because the order tells us everything there is too small or too large. Without order, the number could be anywhere."
          value={quizAnswer}
          onAnswer={setQuizAnswer}
        />
      </section>}
    </article>
  );
}
