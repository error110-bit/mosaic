import assert from "node:assert/strict";
import test from "node:test";
import { compareWithNote, findTopics } from "../scripts/topic.mjs";

const topics = [
  { title: "Gradient descent", text: "gradient-descent learning rate slope" },
  { title: "Vaccines", text: "how vaccines work immune system" },
];
const titles = (question) => findTopics(question, topics).map(({ title }) => title);

test("finds topics by meaningful words, best match first", () => {
  assert.deepEqual(titles("How does a vaccine work?"), ["Vaccines"]);
  assert.deepEqual(titles("the slope of my immune system vaccines"), ["Vaccines", "Gradient descent"]);
  assert.deepEqual(titles("how does it work"), []);
  assert.deepEqual(titles("black holes"), []);
});

function sample() {
  const scene = { id: "one", sourceRefs: [{ sourceId: "guide", section: "Causes" }], prediction: {} };
  return {
    note: { review: "unreviewed", sources: [{ id: "tides", url: "https://example.com/a" }], places: [{ id: "tides", place: "Causes" }] },
    lesson: { review: "unreviewed", sources: [{ id: "guide", url: "https://example.com/a" }], scenes: [scene, { ...scene, id: "two" }] },
  };
}

test("a lesson may only cite what its note contains", () => {
  const { lesson, note } = sample();
  assert.deepEqual(compareWithNote(lesson, note), []);
  const cases = [
    [(broken) => { broken.lesson.sources[0].url = "https://example.com/b"; }, "is not in the note"],
    [(broken) => { broken.lesson.scenes[1].sourceRefs[0] = { sourceId: "guide", section: "History" }; }, 'cites "History"'],
    [(broken) => { delete broken.lesson.scenes[0].prediction; }, "at least two predictions"],
    [(broken) => { broken.lesson.review = "reviewed"; }, "its note is unreviewed"],
  ];
  for (const [breakIt, expected] of cases) {
    const broken = structuredClone(sample());
    breakIt(broken);
    const errors = compareWithNote(broken.lesson, broken.note);
    assert.ok(errors.some((error) => error.includes(expected)), `${expected}: ${JSON.stringify(errors)}`);
  }
});
