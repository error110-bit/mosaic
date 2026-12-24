import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChoiceQuestion, CurveExplorer, Explanation, Formula, LessonHeader, LineFit, SourceList, useSimulationController } from "@mosaic/ui";
import type { LessonScene, LessonSource } from "@mosaic/ui";
import { SimulationEngine } from "@mosaic/simulation";
import type { SimulationState } from "@mosaic/simulation";
import "./GradientDescentLesson.css";

export const gradientDescentSources: readonly LessonSource[] = [
  { id: "loss", title: "Google ML Crash Course: Loss", url: "https://developers.google.com/machine-learning/crash-course/linear-regression/loss" },
  { id: "descent", title: "Google ML Crash Course: Gradient descent", url: "https://developers.google.com/machine-learning/crash-course/linear-regression/gradient-descent" },
  { id: "rate", title: "Google ML Crash Course: Hyperparameters", url: "https://developers.google.com/machine-learning/crash-course/linear-regression/hyperparameters" },
  { id: "book", title: "Deep Learning (Goodfellow, Bengio and Courville)", url: "https://www.deeplearningbook.org/contents/numerical.html" },
];

/** Made-up homes: size in hundreds of square metres, price in hundreds of thousands of dollars. */
const HOMES = [[0.3, 1], [0.8, 2.8], [0.9, 2.2], [1.1, 3.8], [1.5, 4.2]] as const;

interface Hill {
  heightAt: (x: number) => number;
  slopeAt: (x: number) => number;
  top: number;
}

/** The average squared miss for each guess. For these homes it works out as (guess − 3)² + 0.152. */
const errorHill: Hill = {
  heightAt: (guess) => HOMES.reduce((sum, [size, price]) => sum + (guess * size - price) ** 2, 0) / HOMES.length,
  slopeAt: (guess) => HOMES.reduce((sum, [size, price]) => sum + 2 * size * (guess * size - price), 0) / HOMES.length,
  top: 9.5,
};

/** A hill with a deep dip near 0.8 and a shallower one at 5. */
const bumpyHill: Hill = {
  heightAt: (x) => 0.1 * (x - 3) ** 4 - 0.9 * (x - 3) ** 2 + 0.4 * (x - 3) + 3.6,
  slopeAt: (x) => 0.4 * (x - 3) ** 3 - 1.8 * (x - 3) + 0.4,
  top: 5.4,
};
const HILLTOP = 3.2;

const LOWEST = 0;
const HIGHEST = 6;
const FIRST_GUESS = 1;
const FLAT_ENOUGH = 0.12;
const RATES = [0.05, 0.2, 0.65, 1.05];
const PART_COUNT = 5;

const show = (value: number) => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2).replace("-", "−");
const inBrackets = (value: number) => (value < 0 ? `(${show(value)})` : show(value));
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const dollars = (guess: number) => `$${Math.round(guess * 1000).toLocaleString("en-US")}`;

/** One ball on one hill. The engine owns where it is, the path it took, and whether it has stopped. */
function useWalk(hill: Hill, firstStart: number, firstRate: number, speed: number) {
  const [engine] = useState(() => new SimulationEngine({
    initialState: { x: firstStart, trail: [], status: "walking" },
    parameters: [{ name: "start", type: "number", value: firstStart }, { name: "rate", type: "number", value: firstRate }],
  }, {
    onStep: ({ state, parameters }): SimulationState => {
      if (state.status !== "walking") return state;
      const trail = state.trail as number[];
      const from = trail.length === 0 ? Number(parameters.start) : Number(state.x);
      const x = from - Number(parameters.rate) * hill.slopeAt(from);
      return { x, trail: [...trail, from], status: x < LOWEST || x > HIGHEST ? "left" : Math.abs(hill.slopeAt(x)) < FLAT_ENOUGH ? "arrived" : "walking" };
    },
  }));
  const simulation = useSimulationController({ engine, initialSpeed: speed });
  const { pause } = simulation;
  const start = Number(simulation.parameters.start);
  const rate = Number(simulation.parameters.rate);
  const trail = simulation.state.trail as number[];
  const status = String(simulation.state.status);
  const x = trail.length === 0 ? start : Number(simulation.state.x);

  useEffect(() => { if (status !== "walking") pause(); }, [status, pause]);

  /** Resetting the engine also resets its parameters, so set them again. */
  const restart = (from: number, stepSize: number) => {
    pause();
    simulation.reset();
    simulation.setParameter("start", from);
    simulation.setParameter("rate", stepSize);
  };
  return { ...simulation, x, rate, trail, status, steps: trail.length, slope: hill.slopeAt(x), next: x - rate * hill.slopeAt(x), restart };
}

interface PartProps {
  /** True once the learner has finished this part, even if they came back to it. */
  isDone: boolean;
  onDone: () => void;
  /** Back and Next, shown after the part's own controls. */
  nav: ReactNode;
}

export function GradientDescentLesson() {
  const [part, setPart] = useState(0);
  const [doneParts, setDoneParts] = useState<readonly number[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const isDone = doneParts.includes(part);
  const Part = [GuessPart, HillPart, FogPart, StepSizePart, BumpyPart][part];

  const goTo = (index: number) => {
    setPart(index);
    // On a phone the button is below the picture, so bring the new picture into view.
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  };

  return (
    <article className="mosaic-story">
      <LessonHeader title="What is gradient descent?" summary="It's how many AI models learn: start with a bad guess, feel which way is downhill, and take small steps until the guess is good. You'll do each part of that yourself." review="unreviewed" />
      <div ref={top}>
        <Part
          key={part}
          isDone={isDone}
          onDone={() => setDoneParts((done) => done.includes(part) ? done : [...done, part])}
          nav={(part > 0 || isDone) && <nav className="mosaic-story-nav" aria-label="Lesson parts">
            {part > 0 && <button type="button" onClick={() => goTo(part - 1)}>Back</button>}
            {isDone && (part < PART_COUNT - 1
              ? <button type="button" className="is-primary" onClick={() => goTo(part + 1)}>Next</button>
              : <button type="button" className="is-primary" onClick={() => goTo(0)}>Start again</button>)}
          </nav>}
        />
      </div>
    </article>
  );
}

function PartLayout({ number, title, visual, refs, children }: { number: number; title: string; visual: ReactNode; refs: LessonScene["sourceRefs"]; children: ReactNode }) {
  return (
    <div className="mosaic-story-body">
      <div className="gd-visual">{visual}</div>
      <section className="mosaic-story-text" aria-label="Explanation">
        <p className="mosaic-story-count">Part {number} of {PART_COUNT}</p>
        <h2 className="gd-title">{title}</h2>
        {children}
        <SourceList sources={gradientDescentSources} refs={refs} />
      </section>
    </div>
  );
}

function Homes({ guess, duration }: { guess: number; duration?: number }) {
  return (
    <div className="gd-homes">
      <LineFit points={HOMES} rise={guess} xMax={1.65} yMax={5.5} xLabel="Size of home" yLabel="Price" duration={duration} label={`Five homes and a line that predicts ${dollars(guess)} per square metre. Error ${show(errorHill.heightAt(guess))}.`} />
    </div>
  );
}

function Readout({ items }: { items: readonly { label: string; value: string; isSlope?: boolean }[] }) {
  return <dl className="gd-readout">{items.map(({ label, value, isSlope }) => <div key={label} className={isSlope ? "is-slope" : undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

const guessItem = (guess: number) => ({ label: "Guess", value: show(guess) });
const errorItem = (guess: number) => ({ label: "Error (height)", value: show(errorHill.heightAt(guess)) });
const slopeItem = (slope: number) => ({ label: "Slope", value: show(slope), isSlope: true });
const describe = (guess: number) => `Guess ${show(guess)}, error ${show(errorHill.heightAt(guess))}, slope ${show(errorHill.slopeAt(guess))}`;

/** The update rule, with every number named. */
function Rule({ x, rate, slope, result }: { x: number; rate: number; slope: number; result: string }) {
  const term = (value: string, name: string) => <span className="gd-term"><b>{value}</b><small>{name}</small></span>;
  return <Formula label="The next guess" expression={<span className="gd-rule">{term(show(x), "guess")}<i>−</i>{term(String(rate), "step size")}<i>×</i>{term(inBrackets(slope), "slope")}<i>=</i>{term(result, "new guess")}</span>} />;
}

/** Part 1: feel what "less wrong" means before any hill appears. */
function GuessPart({ isDone, onDone, nav }: PartProps) {
  const [guess, setGuess] = useState(FIRST_GUESS);
  const error = errorHill.heightAt(guess);
  const change = (value: number) => {
    setGuess(value);
    if (errorHill.heightAt(value) < 0.3) onDone();
  };
  return (
    <PartLayout number={1} title="Start with a bad guess" refs={[{ sourceId: "loss", section: "Types of loss" }]} visual={<>
      <Homes guess={guess} />
      <Readout items={[{ label: "Price per m²", value: dollars(guess) }, { label: "Error", value: show(error) }]} />
    </>}>
      <p>Each dot is a home (made up for this lesson). The line guesses a home's price from its size, using one number: the <strong>price per square metre</strong>.</p>
      <label className="gd-slider"><strong>Change the guess</strong>
        <input type="range" min={LOWEST} max={HIGHEST} step={0.1} value={guess} aria-valuetext={`${dollars(guess)} per square metre, error ${show(error)}`} onChange={(event) => change(Number(event.target.value))} />
      </label>
      <p>The dashed lines are the misses. Square each miss, then take the average, and you get one number for how wrong the guess is: the <strong>error</strong>. Squaring makes big misses count more, and stops a miss above the line from cancelling one below it.</p>
      <div role="status">{isDone
        ? <p className="gd-note">You got the error below 0.30. It never reaches zero, because no straight line from zero touches all five dots. The best guess is just the least wrong one.</p>
        : <p className="gd-note"><strong>Your turn:</strong> get the error below 0.30.</p>}</div>
      {nav}
    </PartLayout>
  );
}

/** Part 2: the hill is a picture of every guess and its error. */
function HillPart({ isDone, onDone, nav }: PartProps) {
  const [guess, setGuess] = useState(FIRST_GUESS);
  const [answer, setAnswer] = useState<string | undefined>(isDone ? "bottom" : undefined);
  return (
    <PartLayout number={2} title="Turn the error into a hill" refs={[{ sourceId: "descent", section: "Convergence and convex functions" }]} visual={<div className="gd-pair">
      <div className="gd-stage">
        <CurveExplorer evaluate={errorHill.heightAt} slopeAt={errorHill.slopeAt} xDomain={[LOWEST, HIGHEST]} yDomain={[0, errorHill.top]} position={guess} onMove={(value) => setGuess(Number(value.toFixed(2)))} label="Your guess" valueText={describe(guess)} />
        <Readout items={[guessItem(guess), errorItem(guess)]} />
      </div>
      <Homes guess={guess} />
    </div>}>
      <p>Every possible guess has an error. Put the guesses from left to right, and make the ground as high as each guess's error. You get this hill.</p>
      <p><strong>Drag the ball</strong> and watch the line. The ball and the line are the same guess, drawn two ways. (Guess 1.00 means $1,000 per square metre.)</p>
      <ChoiceQuestion
        prompt="Where is the ball when the line fits the dots best?"
        choices={[{ id: "left", label: "At the far left" }, { id: "steep", label: "Where the hill is steepest" }, { id: "bottom", label: "At the lowest point" }]}
        correctChoiceId="bottom"
        explanation="Height is error, so the lowest point is the least wrong guess. Finding a good guess now means getting the ball to the bottom."
        value={answer}
        onAnswer={(id) => { setAnswer(id); onDone(); }}
      />
      {nav}
    </PartLayout>
  );
}

/** Part 3: build the rule one idea at a time, seeing only the ground near the ball. */
function FogPart({ onDone, nav }: PartProps) {
  const walk = useWalk(errorHill, FIRST_GUESS, 0.2, 1.2);
  const [stage, setStage] = useState<"direction" | "sign" | "leap" | "walk">("direction");
  const [direction, setDirection] = useState<string>();
  const [sign, setSign] = useState<string>();
  const { x, slope, steps, trail } = walk;
  const hasArrived = walk.status === "arrived";
  const isLeaping = stage === "leap";
  const shownX = isLeaping ? x - slope : x;

  // Report the finish once, when the ball reaches the bottom.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (hasArrived) onDone(); }, [hasArrived]);

  const step = (label: string, onClick: () => void, isBlocked = false) => <nav className="mosaic-story-nav" aria-label="This part"><button type="button" className="is-primary" disabled={isBlocked} onClick={onClick}>{isBlocked ? "Answer to continue" : label}</button></nav>;

  return (
    <PartLayout number={3} title="Find the way down in fog" refs={[{ sourceId: "book", section: "4.3, Gradient-Based Optimization" }, { sourceId: "descent", section: "Gradient descent" }]} visual={<div className="gd-stage">
      <CurveExplorer evaluate={errorHill.heightAt} slopeAt={errorHill.slopeAt} xDomain={[LOWEST, HIGHEST]} yDomain={[0, errorHill.top]} position={shownX} trail={isLeaping ? [x] : trail} duration={isLeaping ? 1.4 : 0.7} isFoggy={!hasArrived} label="Ball on the hill" valueText={describe(shownX)} />
      <Readout items={[guessItem(shownX), errorItem(shownX), slopeItem(errorHill.slopeAt(shownX))]} />
    </div>}>
      {stage === "direction" && <>
        <p>With one number, you could try every guess. Real AI models have far too many numbers for that, so the computer never sees the whole hill. It only knows the ground under the ball.</p>
        <p>The red line shows how that ground tilts. That tilt is the <strong>slope</strong>.</p>
        <ChoiceQuestion
          prompt="Which way should the ball go?"
          choices={[{ id: "left", label: "Left, to a smaller guess" }, { id: "right", label: "Right, to a bigger guess" }]}
          correctChoiceId="right"
          explanation="The ground falls to the right. The slope says so too: a minus sign means the ground falls as you go right, and a bigger number means it's steeper."
          value={direction}
          onAnswer={setDirection}
        />
        {step("Continue", () => setStage("sign"), direction === undefined)}
      </>}
      {stage === "sign" && <>
        <p>A computer can't look at the red line. It only has two numbers: the guess, <strong>{show(x)}</strong>, and the slope, <strong>{show(slope)}</strong>.</p>
        <ChoiceQuestion
          prompt="What moves the ball to the right?"
          choices={[{ id: "add", label: `Add the slope: ${show(x)} + ${inBrackets(slope)}` }, { id: "subtract", label: `Subtract the slope: ${show(x)} − ${inBrackets(slope)}` }]}
          correctChoiceId="subtract"
          explanation="Taking away a negative number makes the guess bigger, so the ball goes right. On the other side of the hill the slope is positive, so subtracting moves it left. Subtracting always points downhill."
          value={sign}
          onAnswer={setSign}
        />
        {step("Try it", () => setStage("leap"), sign === undefined)}
      </>}
      {stage === "leap" && <>
        <Explanation title="Too far!">
          <p>{show(x)} − {inBrackets(slope)} = {show(shownX)}. The direction was right, but the ball jumped over the bottom and landed just as high on the other side.</p>
        </Explanation>
        <p>So we only use a small part of the slope. That part is called the <strong>step size</strong>. Let's use 0.2.</p>
        {step("Go back and use small steps", () => setStage("walk"))}
      </>}
      {stage === "walk" && !hasArrived && <>
        <p>{steps === 0 ? "Here is the whole rule. The computer repeats it again and again." : <WhatHappened from={trail[steps - 1]} to={x} />}</p>
        <Rule x={x} rate={walk.rate} slope={slope} result={show(walk.next)} />
        <nav className="mosaic-story-nav" aria-label="Move the ball">
          {steps > 0 && <button type="button" onClick={walk.isPlaying ? walk.pause : walk.play}>{walk.isPlaying ? "Pause" : "Keep going"}</button>}
          <button type="button" className="is-primary" disabled={walk.isPlaying} onClick={walk.step}>Take a step</button>
        </nav>
      </>}
      {hasArrived && <div role="status"><Explanation title={`You reached the bottom in ${plural(steps, "step")}`}>
        <p>You never saw the hill, only the slope under the ball. That was enough.</p>
        <p>This is <strong>gradient descent</strong>. "Gradient" is another word for the slope, and "descent" means going down. The rule is:</p>
        <p className="gd-note"><strong>new guess = guess − step size × slope</strong></p>
      </Explanation></div>}
      {nav}
    </PartLayout>
  );
}

interface Attempt {
  rate: number;
  steps: number;
  arrived: boolean;
}

/** Part 4: the learner's one choice, the step size, decides whether it works. */
function StepSizePart({ isDone, onDone, nav }: PartProps) {
  const walk = useWalk(errorHill, FIRST_GUESS, 0.05, 2.5);
  const [prediction, setPrediction] = useState<string>();
  const [attempts, setAttempts] = useState<readonly Attempt[]>([{ rate: 0.2, steps: 7, arrived: true }]);
  const [flatAnswer, setFlatAnswer] = useState<string>();
  const { x, rate, next, steps, trail, status } = walk;
  const isOver = status !== "walking";
  const isLower = errorHill.heightAt(next) < errorHill.heightAt(x);
  const crosses = (next - 3) * (x - 3) < 0;
  const resultOf = (value: number) => {
    const attempt = attempts.find((earlier) => earlier.rate === value);
    return !attempt ? "Not tried" : attempt.arrived ? plural(attempt.steps, "step") : "Never";
  };
  const hasTriedAll = attempts.length === RATES.length;

  useEffect(() => {
    if (isOver) setAttempts((earlier) => earlier.some((attempt) => attempt.rate === rate) ? earlier : [...earlier, { rate, steps, arrived: status === "arrived" }]);
  }, [isOver, rate, steps, status]);

  const choose = (value: number) => {
    setPrediction(undefined);
    walk.restart(FIRST_GUESS, value);
  };

  return (
    <PartLayout number={4} title="How big should a step be?" refs={[{ sourceId: "rate", section: "Learning rate" }]} visual={<div className="gd-pair">
      <div className="gd-stage">
        <CurveExplorer evaluate={errorHill.heightAt} slopeAt={errorHill.slopeAt} xDomain={[LOWEST, HIGHEST]} yDomain={[0, errorHill.top]} position={x} trail={trail} duration={walk.isPlaying ? 0.35 : 0.7} label="Ball on the hill" valueText={describe(x)} />
        <Readout items={[guessItem(x), errorItem(x), slopeItem(walk.slope)]} />
      </div>
      <Homes guess={Math.min(HIGHEST, Math.max(LOWEST, x))} duration={walk.isPlaying ? 0.35 : 0.7} />
    </div>}>
      <p>The slope tells the ball which way to go. The step size is up to you, and in AI it's called the <strong>learning rate</strong>. Every try starts from the same bad guess. How many steps does each one need?</p>
      <div className="gd-choose">
        <h3>Step size</h3>
        <div className="gd-rates" role="group" aria-label="Step size">
          {RATES.map((value) => <button key={value} type="button" aria-pressed={rate === value} onClick={() => choose(value)}>{value}<small>{resultOf(value)}</small></button>)}
        </div>
      </div>
      {isOver
        ? <div role="status"><Explanation title={status === "arrived" ? `At the bottom in ${plural(steps, "step")}` : "The ball climbed off the hill"}>
          <p>{status === "left"
            ? "Every step pointed the right way, but each one was so big that the ball landed higher on the other side. The error grew instead of shrinking."
            : rate < 0.1 ? "It works, but it's slow. In a big AI model, every step takes a lot of computing." : rate > 0.5 ? "It jumped back and forth over the bottom, but each landing was lower, so it still got there." : "A steady walk down, on one side of the hill."}</p>
        </Explanation></div>
        : <>
          <Rule x={x} rate={rate} slope={walk.slope} result={steps === 0 && prediction === undefined ? "?" : show(next)} />
          {steps === 0 && <ChoiceQuestion
            key={rate}
            prompt={`With step size ${rate}, where will the ball land?`}
            choices={[{ id: "lower", label: "Lower than now" }, { id: "higher", label: "Higher than now" }]}
            correctChoiceId={isLower ? "lower" : "higher"}
            explanation={`It will land at ${show(next)}. ${crosses ? isLower ? "That's past the bottom, but closer to it, so it's lower." : "That's past the bottom and farther away than before, so it's higher." : "That's closer to the bottom, on the same side."}`}
            value={prediction}
            onAnswer={setPrediction}
          />}
          <nav className="mosaic-story-nav" aria-label="Move the ball">
            <button type="button" disabled={steps === 0 && prediction === undefined} onClick={walk.isPlaying ? walk.pause : walk.play}>{walk.isPlaying ? "Pause" : "Keep going"}</button>
            <button type="button" className="is-primary" disabled={(steps === 0 && prediction === undefined) || walk.isPlaying} onClick={walk.step}>Take a step</button>
          </nav>
        </>}
      {isOver && !hasTriedAll && <p className="gd-note">Now pick one you haven't tried.</p>}
      {hasTriedAll && isOver && <ChoiceQuestion
        prompt="With a small step size, the ball moves less and less near the bottom. Why?"
        choices={[{ id: "size", label: "The step size shrinks" }, { id: "flat", label: "The slope gets flatter" }, { id: "knows", label: "It knows the bottom is close" }]}
        correctChoiceId="flat"
        explanation="Each move is the step size times the slope. The step size stays the same, but the slope shrinks toward zero at the bottom."
        value={flatAnswer}
        onAnswer={(id) => { setFlatAnswer(id); onDone(); }}
      />}
      {(isOver || isDone) && nav}
    </PartLayout>
  );
}

/** Part 5: the limit of the method, then the learner explains the whole idea. */
function BumpyPart({ isDone, onDone, nav }: PartProps) {
  const walk = useWalk(bumpyHill, 5.7, 0.1, 2.5);
  const [prediction, setPrediction] = useState<string>();
  const [hasSetOff, setHasSetOff] = useState(false);
  const [dips, setDips] = useState<readonly string[]>([]);
  const [words, setWords] = useState("");
  const { x, trail, status } = walk;
  const isOver = status === "arrived";
  const dip = x < HILLTOP ? "left" : "right";
  const hasSeenBoth = dips.length === 2;
  const isTooFlat = !hasSetOff && Math.abs(walk.slope) < 0.3;
  const canDrag = !hasSetOff && prediction !== undefined;

  useEffect(() => {
    if (isOver) setDips((seen) => seen.includes(dip) ? seen : [...seen, dip]);
  }, [isOver, dip]);

  const setOff = () => {
    setHasSetOff(true);
    walk.play();
  };
  const moveBall = () => {
    setHasSetOff(false);
    walk.restart(dip === "right" ? 1.8 : 5.7, 0.1);
  };

  return (
    <PartLayout number={5} title="Some hills have more than one dip" refs={[{ sourceId: "descent", section: "Convergence and convex functions" }, { sourceId: "book", section: "4.3, Gradient-Based Optimization" }]} visual={<div className="gd-stage">
      <CurveExplorer evaluate={bumpyHill.heightAt} slopeAt={bumpyHill.slopeAt} xDomain={[LOWEST, HIGHEST]} yDomain={[0, bumpyHill.top]} position={x} trail={trail} duration={0.35} onMove={canDrag ? (value) => walk.setParameter("start", Number(value.toFixed(2))) : undefined} label={canDrag ? "Starting place" : "Ball on the bumpy hill"} valueText={`Guess ${show(x)}, error ${show(bumpyHill.heightAt(x))}`} />
      <Readout items={[guessItem(x), { label: "Error (height)", value: show(bumpyHill.heightAt(x)) }, slopeItem(walk.slope)]} />
    </div>}>
      {!hasSeenBoth && <>
        <p>Our home prices made a hill with one dip, so the ball always ended in the same place. Bigger AI models can have bumpy hills like this one.</p>
        <ChoiceQuestion
          prompt="If two balls start in different places, will they end in the same place?"
          choices={[{ id: "yes", label: "Yes, both find the lowest point" }, { id: "no", label: "No, it depends where they start" }]}
          correctChoiceId="no"
          explanation="Each ball only feels the slope under it, so it stops in whichever dip it rolls into. Try it: send a ball into each dip."
          value={prediction}
          onAnswer={setPrediction}
        />
        {prediction !== undefined && <>
          <div role="status">{isOver && <p className="gd-note">{dip === "right" ? "It stopped here, but the other dip is lower. The ground is flat, so the ball has no reason to move." : "This is the deeper dip. The ball didn't know that. It started on the right side."}</p>}</div>
          <nav className="mosaic-story-nav" aria-label="Move the ball">
            {isOver
              ? <button type="button" className="is-primary" onClick={moveBall}>Start on the other side</button>
              : <button type="button" className="is-primary" disabled={hasSetOff || isTooFlat} onClick={setOff}>{isTooFlat ? "Drag it somewhere steeper" : hasSetOff ? "Rolling down" : "Drag the ball, then let it go"}</button>}
          </nav>
        </>}
      </>}
      {hasSeenBoth && <>
        <Explanation title="Same rule, two endings">
          <p>Gradient descent finds <em>a</em> low point, not always <em>the lowest</em> one. In large AI models, people usually accept that, as long as the error is low enough.</p>
        </Explanation>
        <label className="gd-explain"><strong>Now explain gradient descent to a friend, in your own words</strong>
          <textarea rows={4} value={words} onChange={(event) => setWords(event.target.value)} />
          <small>This stays on your screen. Nobody else sees it.</small>
        </label>
        {isDone
          ? <div role="status" className="gd-answer">
            <h3>Did you say something like this?</h3>
            <ul>
              <li>You have a guess, and a number for how wrong it is.</li>
              <li>The slope tells you which way makes it less wrong.</li>
              <li>You take a small step that way, and repeat until the ground is flat.</li>
              <li>If the steps are too big, it can get worse. If they're too small, it's slow.</li>
            </ul>
            <p>An AI model does this with all its numbers at once. The numbers are called <strong>weights</strong>, the error is called the <strong>loss</strong>, and the gradient is the list of slopes, one for each weight.</p>
          </div>
          : <nav className="mosaic-story-nav" aria-label="Check your explanation"><button type="button" className="is-primary" disabled={words.trim() === ""} onClick={onDone}>{words.trim() === "" ? "Write a sentence or two first" : "Compare my answer"}</button></nav>}
      </>}
      {nav}
    </PartLayout>
  );
}

function WhatHappened({ from, to }: { from: number; to: number }) {
  return <>The guess moved from {show(from)} to {show(to)}, and the error fell from {show(errorHill.heightAt(from))} to {show(errorHill.heightAt(to))}. The ground is flatter here, so the next step is smaller.</>;
}
