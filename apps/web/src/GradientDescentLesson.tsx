import { useEffect, useState } from "react";
import { ChartLine, ChoiceQuestion, CurveExplorer, Explanation, Formula, LessonHeader, SourceList, useSimulationController } from "@mosaic/ui";
import type { LessonSource } from "@mosaic/ui";
import { SimulationEngine } from "@mosaic/simulation";
import type { SimulationState, ValidatedSimulationSpec } from "@mosaic/simulation";
import "./GradientDescentLesson.css";

export const gradientDescentSources: readonly LessonSource[] = [
  { id: "book", title: "Deep Learning (Goodfellow, Bengio and Courville)", url: "https://www.deeplearningbook.org/contents/numerical.html" },
  { id: "google-descent", title: "Google ML Crash Course: Gradient descent", url: "https://developers.google.com/machine-learning/crash-course/linear-regression/gradient-descent" },
  { id: "google-rate", title: "Google ML Crash Course: Hyperparameters", url: "https://developers.google.com/machine-learning/crash-course/linear-regression/hyperparameters" },
];

const heightAt = (x: number) => x * x;
const slopeAt = (x: number) => 2 * x;
const EDGE = 5;
const CLOSE_ENOUGH = 0.06;
const RATES = [0.05, 0.2, 0.65, 1.05];
const FIRST_START = -4;
const FIRST_RATE = 0.2;

const spec: ValidatedSimulationSpec = {
  initialState: { x: FIRST_START, trail: [], status: "walking" },
  parameters: [
    { name: "start", type: "number", value: FIRST_START },
    { name: "rate", type: "number", value: FIRST_RATE },
  ],
};

const createEngine = () => new SimulationEngine(spec, {
  onStep: ({ state, parameters }): SimulationState => {
    if (state.status !== "walking") return state;
    const trail = state.trail as number[];
    const from = trail.length === 0 ? Number(parameters.start) : Number(state.x);
    const x = from - Number(parameters.rate) * slopeAt(from);
    return { x, trail: [...trail, from], status: Math.abs(x) < CLOSE_ENOUGH ? "arrived" : Math.abs(x) > EDGE ? "left" : "walking" };
  },
});

interface Walk {
  start: number;
  rates: readonly number[];
  steps: number;
  arrived: boolean;
}

const show = (value: number) => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2).replace("-", "−");
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function GradientDescentLesson() {
  const [engine] = useState(createEngine);
  const simulation = useSimulationController({ engine, initialSpeed: 1.6 });
  const [hasStarted, setHasStarted] = useState(false);
  const [guess, setGuess] = useState<string>();
  const [ratesUsed, setRatesUsed] = useState<readonly number[]>([]);
  const [walks, setWalks] = useState<readonly Walk[]>([]);
  const [quizAnswer, setQuizAnswer] = useState<string>();

  const { pause, isPlaying } = simulation;
  const start = Number(simulation.parameters.start);
  const rate = Number(simulation.parameters.rate);
  const trail = simulation.state.trail as number[];
  const status = String(simulation.state.status);
  const steps = trail.length;
  const x = steps === 0 ? start : Number(simulation.state.x);
  const next = x - rate * slopeAt(x);
  const goesLower = heightAt(next) < heightAt(x);
  const crosses = Math.sign(next) !== Math.sign(x);
  const isDone = status !== "walking";
  const isNearBottom = Math.abs(start) < 1;
  // A new step size gets a prediction before its first step.
  const needsGuess = !isDone && ratesUsed[ratesUsed.length - 1] !== rate;
  const heights = [...trail, x].map((position, step) => ({ step, height: Number(heightAt(position).toFixed(3)) }));

  useEffect(() => {
    if (!isDone) return;
    pause();
    setWalks((earlier) => [...earlier, { start, rates: ratesUsed, steps, arrived: status === "arrived" }]);
    // Record each finished walk once, when it finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDone]);

  const takeStep = () => {
    if (needsGuess) setRatesUsed([...ratesUsed, rate]);
    setGuess(undefined);
    simulation.step();
  };
  const chooseRate = (value: number) => {
    pause();
    setGuess(undefined);
    simulation.setParameter("rate", value);
  };
  /** Resetting the engine also resets its parameters, so put the learner's choices back. */
  const begin = (value: number, isStarted: boolean) => {
    pause();
    simulation.reset();
    simulation.setParameter("start", start);
    simulation.setParameter("rate", value);
    setGuess(undefined);
    setRatesUsed([]);
    setHasStarted(isStarted);
  };

  const rateButtons = (onPick: (value: number) => void) => (
    <div className="gd-rates" role="group" aria-label="Step size">
      {RATES.map((value) => <button key={value} type="button" aria-pressed={rate === value} onClick={() => onPick(value)}>{value}</button>)}
    </div>
  );

  return (
    <article className="mosaic-story">
      <LessonHeader title="Find the lowest point" summary="You're on a hillside in thick fog. You can't see the bottom, but you can feel which way the ground slopes. That is enough to get down, and it is how many AI models learn." review="unreviewed" />

      <div className="mosaic-story-body">
        <div className="gd-stage">
          <CurveExplorer
            evaluate={heightAt}
            slopeAt={slopeAt}
            xDomain={[-EDGE, EDGE]}
            yDomain={[0, EDGE * EDGE]}
            position={x}
            trail={trail}
            duration={isPlaying ? 0.45 : 0.8}
            onMove={hasStarted ? undefined : (value) => simulation.setParameter("start", Number(value.toFixed(1)))}
            label={hasStarted ? "Ball on the hillside" : "Starting place"}
            valueText={`Position ${show(x)}, height ${show(heightAt(x))}, slope ${show(slopeAt(x))}`}
          />
          <dl className="gd-readout">
            <div><dt>Position</dt><dd>{show(x)}</dd></div>
            <div><dt>Height</dt><dd>{show(heightAt(x))}</dd></div>
            <div className="is-slope"><dt>Slope</dt><dd>{show(slopeAt(x))}</dd></div>
          </dl>
        </div>

        <section className="mosaic-story-text" aria-label="Explanation">
          {!hasStarted ? <>
            <Explanation title="Choose where to start">
              <p>Drag the ball along the hill. The red line shows the slope under it. Notice how it flattens out near the bottom.</p>
            </Explanation>
            <nav className="mosaic-story-nav" aria-label="Lesson steps"><button type="button" className="is-primary" disabled={isNearBottom} onClick={() => begin(rate, true)}>{isNearBottom ? "Start a bit higher up" : "Start here"}</button></nav>
          </> : !isDone ? <>
            <div aria-live={isPlaying ? "off" : "polite"}>
              <Explanation title={steps === 0 ? "Step downhill" : `Step ${steps}`}>
                <p>{steps === 0
                  ? `The ground rises to the ${x > 0 ? "right" : "left"}, so downhill is to the ${x > 0 ? "left" : "right"}. How far you go is the step size times the slope.`
                  : <WhatHappened from={trail[steps - 1]} to={x} />}</p>
              </Explanation>
            </div>
            <div className="gd-choose"><h3>Step size</h3>{rateButtons(chooseRate)}</div>
            <Formula label="The next step" expression={<>{show(x)} − {rate} × {slopeAt(x) < 0 ? `(${show(slopeAt(x))})` : show(slopeAt(x))} = <strong>{guess === undefined && needsGuess ? "?" : show(next)}</strong></>} />
            {needsGuess && <ChoiceQuestion
              key={rate}
              prompt={`With step size ${rate}, where will the ball land?`}
              choices={[{ id: "lower", label: "Lower than now" }, { id: "higher", label: "Higher than now" }]}
              correctChoiceId={goesLower ? "lower" : "higher"}
              explanation={`It will land at ${show(next)}. ${crosses ? goesLower ? "That is past the bottom, but closer to it, so it ends up lower." : "That is past the bottom and farther away than before, so it ends up higher." : "That is closer to the bottom, on the same side."}`}
              value={guess}
              onAnswer={setGuess}
            />}
            <nav className="mosaic-story-nav" aria-label="Lesson steps">
              <button type="button" onClick={() => begin(rate, false)}>Move start</button>
              {!needsGuess && <button type="button" onClick={isPlaying ? pause : simulation.play}>{isPlaying ? "Pause" : "Keep going"}</button>}
              <button type="button" className="is-primary" disabled={(needsGuess && guess === undefined) || isPlaying} onClick={takeStep}>{needsGuess && guess === undefined ? "Answer to continue" : "Take a step"}</button>
            </nav>
          </> : <>
            <div role="status"><Explanation title={status === "arrived" ? `At the bottom in ${plural(steps, "step")}` : "The ball climbed off the hill"}>
              <p>{status === "arrived"
                ? "The ball is close enough to the lowest point to stop. The ground is nearly flat here, so any more steps would be tiny."
                : `After ${plural(steps, "step")}, the ball has gone past the edge. The steps pointed downhill, but they were so big that the ball kept landing higher on the other side.`}</p>
            </Explanation></div>
            <div className="gd-choose"><h3>Same start, different step size</h3>{rateButtons((value) => begin(value, true))}</div>
            <nav className="mosaic-story-nav" aria-label="Lesson steps"><button type="button" onClick={() => begin(rate, false)}>Move start</button></nav>
          </>}
          <SourceList sources={gradientDescentSources} refs={[{ sourceId: "book", section: "4.3, Gradient-Based Optimization" }, { sourceId: "google-rate", section: "Learning rate" }]} />
        </section>
      </div>

      {steps > 0 && <section className="gd-below" aria-label="How the walk is going">
        <div>
          <h2>Height after each step</h2>
          <ChartLine data={heights} dataKey="height" xDataKey="step" xLabel="Step" yLabel="Height" height={220} showGrid stroke="#a9782c" aria-label={`Height after each step, now ${show(heightAt(x))} after ${plural(steps, "step")}`} />
        </div>
        {walks.length > 0 && <div>
          <h2>Your walks</h2>
          <ul className="gd-walks">
            {walks.map((walk, index) => <li key={index}><span>Step size {walk.rates.join(", then ")}<small>from {show(walk.start)}</small></span><strong>{walk.arrived ? plural(walk.steps, "step") : "Never got there"}</strong></li>)}
          </ul>
        </div>}
      </section>}

      {walks.length > 0 && <section className="gd-below" aria-label="What you learned">
        <div>
          <h2>What this has to do with AI</h2>
          <p>When an AI model learns, the height is its <strong>loss</strong>: a number for how wrong it is. Its position is the model's settings, called weights. Gradient descent keeps nudging the weights downhill, so the model gets less wrong.</p>
          <p>The step size is called the <strong>learning rate</strong>. Too small, and learning takes very long. Too large, and it never settles.</p>
          <Formula label="Gradient descent" expression="new position = old position − step size × slope" />
          <SourceList sources={gradientDescentSources} refs={[{ sourceId: "google-descent", section: "Gradient descent" }, { sourceId: "google-rate", section: "Learning rate" }]} />
        </div>
        <ChoiceQuestion
          prompt="With a small step size, the ball's moves get shorter near the bottom. Why?"
          choices={[{ id: "tired", label: "The step size shrinks by itself" }, { id: "flat", label: "The slope gets flatter" }, { id: "end", label: "It knows the bottom is close" }]}
          correctChoiceId="flat"
          explanation="Each move is the step size times the slope. The step size stays the same, but the slope shrinks toward zero at the bottom."
          value={quizAnswer}
          onAnswer={setQuizAnswer}
        />
      </section>}
    </article>
  );
}

function WhatHappened({ from, to }: { from: number; to: number }) {
  const isLower = heightAt(to) < heightAt(from);
  const crossed = Math.sign(from) !== Math.sign(to);
  return <>The ball moved from {show(from)} to {show(to)}. {crossed ? isLower ? "It crossed the bottom but landed lower." : "It crossed the bottom and landed higher." : "It is lower than before."} The height went from {show(heightAt(from))} to {show(heightAt(to))}.</>;
}
