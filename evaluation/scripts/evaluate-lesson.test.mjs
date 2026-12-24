import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateLesson } from "./evaluate-lesson.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const evaluatorPath = path.join(scriptDirectory, "evaluate-lesson.mjs");

const completeLesson = `
import { ChartLine, Explanation, Hint, Play, PredictionCheck, Question, Quiz, Reset, Step, useSimulationController } from "@mosaic/ui";
import { SimulationEngine } from "@mosaic/simulation";
const engine = new SimulationEngine({ initialState: {}, transitions: [], eventRules: [] });
export function Lesson() {
  useSimulationController({ engine });
  return <main>
    <Explanation>One</Explanation><Explanation>Two</Explanation>
    <Question /><PredictionCheck /><Hint /><Quiz />
    <ChartLine data={[]} dataKey="y" /><Play /><Step /><Reset />
    <details><summary>More</summary></details><p aria-live="polite" />
  </main>;
}`;

const has = (messages, text) => messages.some((message) => message.includes(text));

function runCli(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-evaluator-"));
  try {
    const file = path.join(directory, "lesson.tsx");
    if (source !== undefined) fs.writeFileSync(file, source);
    return spawnSync(process.execPath, [evaluatorPath, file], { encoding: "utf8" });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("a complete lesson passes with every used component reported", () => {
  const results = evaluateLesson(completeLesson);
  assert.deepEqual(results.criticalErrors, []);
  assert.deepEqual(results.warnings, []);
  assert.ok(has(results.architecture, "Declarative transitions"));
  assert.ok(has(results.architecture, "Declarative eventRules"));
  assert.ok(has(results.toolkit, "Simulation controls detected (Play, Step, Reset)"));
  assert.ok(has(results.toolkit, "visualization components detected (ChartLine)"));
  assert.ok(has(results.education, "✓ <Quiz> detected"));
  assert.ok(has(results.education, "- <Formula> not present"));
  assert.ok(has(results.learnerExperience, "Explanations: 2; prediction/question components: 2; hints: 1; quizzes: 1"));
  assert.ok(has(results.learnerExperience, "✓ Optional disclosure"));
  assert.ok(has(results.learnerExperience, "✓ Live feedback region"));
});

test("names in text, strings, comments, and unused imports are not counted", () => {
  const results = evaluateLesson(`
import { Pause, Quiz } from "@mosaic/ui";
// new SimulationEngine({ transitions: [] }) and useSimulationController() and <Hint />
const note = "<Formula /> Play Reset import x from 'recharts'";
export const Lesson = () => <p title="Graph">Step 1: visit each Node and Edge. Question the Timeline.</p>;
`);
  assert.ok(has(results.warnings, "Few simulation controls found (none)"));
  assert.ok(has(results.warnings, "No standard Mosaic visualization components"));
  assert.ok(has(results.warnings, "useSimulationController not detected"));
  assert.ok(has(results.criticalErrors, "SimulationEngine not detected"));
  assert.ok(!has(results.warnings, "recharts"));
  assert.ok(!has(results.architecture, "transitions"));
  assert.ok(results.education.every((message) => message.endsWith("not present")));
});

test("only components imported from Mosaic count, including aliases and namespaces", () => {
  const results = evaluateLesson(`
import { Step as NextStep } from "@mosaic/ui";
import * as Mosaic from "@mosaic/ui";
const Graph = () => null;
export const Lesson = () => <><NextStep /><Mosaic.Quiz /><Graph /></>;
`);
  assert.ok(has(results.warnings, "Few simulation controls found (Step)"));
  assert.ok(has(results.education, "✓ <Quiz> detected"));
  assert.ok(has(results.warnings, "No standard Mosaic visualization components"));
});

test("raw visualization imports and onStep are flagged for review", () => {
  const results = evaluateLesson(`
import { Line } from "recharts";
import { ReactFlow } from "@xyflow/react";
import { motion } from "framer-motion";
import { scaleLinear } from "d3-scale";
const options = { onStep({ state }) { return state; } };
`);
  for (const name of ["recharts", "@xyflow/react", "framer-motion", "d3", "onStep"]) assert.ok(has(results.warnings, name), name);
  assert.ok(!has(results.toolkit, "No raw third-party"));
});

test("the CLI reports status through its output and exit code", () => {
  const passed = runCli(completeLesson);
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /Status: PASSED \(Clean/);
  assert.match(passed.stdout, /do not score teaching quality/);

  const failed = runCli("export const Lesson = () => <p>SimulationEngine</p>;");
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /Status: FAILED/);

  const missing = runCli();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Lesson source file not found/);
});

test("the included lessons meet the critical requirements", () => {
  for (const name of ["BinarySearchLesson.tsx", "GradientDescentLesson.tsx"]) {
    const file = path.join(repositoryRoot, "apps/web/src", name);
    const results = evaluateLesson(fs.readFileSync(file, "utf8"), file);
    assert.deepEqual(results.criticalErrors, [], name);
  }
});
