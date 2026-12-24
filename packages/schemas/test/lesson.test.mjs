import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { validateLesson } from "../scripts/validate-lesson.mjs";

const lessonsDirectory = new URL("../../../lessons/", import.meta.url);

function sampleLesson() {
  return {
    version: "0.1", id: "sample", title: "Sample", summary: "A sample.", review: "unreviewed",
    sources: [{ id: "notes", title: "Notes", url: "https://example.com/notes" }],
    actors: [
      { id: "a", label: "A", description: "First.", x: 20, y: 50 },
      { id: "b", label: "B", description: "Second.", x: 80, y: 50 },
    ],
    scenes: [{
      id: "hello", title: "Hello", caption: "A greets B.", sourceRefs: [{ sourceId: "notes", section: "Greetings" }],
      actors: [{ id: "a" }, { id: "b", state: "success" }],
      messages: [{ from: "a", to: "b", label: "Hi" }],
      prediction: { prompt: "What next?", choices: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }], correctChoiceId: "yes", explanation: "Because." },
    }],
  };
}

test("a source-backed lesson is valid", () => {
  assert.deepEqual(validateLesson(sampleLesson()), []);
});

test("every included lesson is valid and matches its folder name", () => {
  const folders = fs.readdirSync(lessonsDirectory, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  assert.ok(folders.length > 0);
  for (const { name } of folders) {
    const lesson = JSON.parse(fs.readFileSync(new URL(`${name}/lesson.json`, lessonsDirectory), "utf8"));
    assert.deepEqual(validateLesson(lesson), [], name);
    assert.equal(lesson.id, name);
  }
});

test("problems are reported as readable errors instead of being thrown", () => {
  const cases = [
    ["no sources", (lesson) => { lesson.sources = []; }, "/sources must NOT have fewer"],
    ["scene without sources", (lesson) => { delete lesson.scenes[0].sourceRefs; }, "'sourceRefs'"],
    ["null scene", (lesson) => { lesson.scenes[0] = null; }, "/scenes/0 must be object"],
    ["unknown source", (lesson) => { lesson.scenes[0].sourceRefs[0].sourceId = "missing"; }, "unknown source 'missing'"],
    ["unused source", (lesson) => { lesson.sources.push({ ...lesson.sources[0], id: "extra" }); }, "'extra' is never used"],
    ["unknown actor", (lesson) => { lesson.scenes[0].actors.push({ id: "ghost" }); }, "unknown actor 'ghost'"],
    ["actor not on stage", (lesson) => { lesson.scenes[0].actors.pop(); }, "'b', which is not on stage"],
    ["message to self", (lesson) => { lesson.scenes[0].messages[0].to = "a"; }, "to itself"],
    ["wrong answer id", (lesson) => { lesson.scenes[0].prediction.correctChoiceId = "maybe"; }, "'maybe' is not one of its choices"],
    ["duplicate scene", (lesson) => { lesson.scenes.push(lesson.scenes[0]); }, "duplicate scene id 'hello'"],
  ];
  for (const [name, breakLesson, expected] of cases) {
    const lesson = sampleLesson();
    breakLesson(lesson);
    const errors = validateLesson(lesson);
    assert.ok(errors.some((error) => error.includes(expected)), `${name}: ${JSON.stringify(errors)}`);
  }
  assert.ok(validateLesson(null).length > 0);
});
