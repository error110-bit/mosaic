import assert from "node:assert/strict";
import test from "node:test";
import { checkKnowledgeFile, listKnowledgeFiles, readKnowledge } from "../scripts/check-knowledge.mjs";

const sample = `# Tides

Review: unreviewed
Keywords: sea, moon

## In short

The sea rises and falls.

## Facts

- The Moon pulls on the sea. [guide: Causes]
- This point is long
  and has two sources. [guide: Causes; atlas: Page 4]

## Common mix-ups

- "Only the Moon matters." The Sun pulls too. [guide: The Sun]

## Sources

- guide: [Tide guide](https://example.com/tides)
- atlas: [Sea atlas](https://example.com/atlas_(sea))
`;

test("a note with a source for every fact is valid", () => {
  const { note, errors } = readKnowledge(sample);
  assert.deepEqual(errors, []);
  assert.equal(note.title, "Tides");
  assert.deepEqual(note.keywords, ["sea", "moon"]);
  assert.equal(note.sources[1].url, "https://example.com/atlas_(sea)");
  assert.deepEqual(readKnowledge(sample.replaceAll("\n", "\r\n")).errors, []);
});

test("every included note is valid", () => {
  const files = listKnowledgeFiles();
  assert.ok(files.length > 0);
  for (const file of files) assert.deepEqual(checkKnowledgeFile(file).errors, [], file);
});

test("problems are reported in plain words", () => {
  const cases = [
    ["no title", "# Tides", "", "add a title"],
    ["unclear review", "Review: unreviewed", "Review: yes", 'add "Review: unreviewed"'],
    ["no keywords", "Keywords: sea, moon", "Keywords:", 'add "Keywords:"'],
    ["stray text", "Keywords: sea, moon", "Keywords: sea\nHello", "line 5: only the title"],
    ["unknown heading", "## In short", "## Intro", 'unknown heading "Intro"'],
    ["missing section", "The sea rises and falls.", "", '"In short" is missing or empty'],
    ["repeated heading", "## Common mix-ups", "## Facts", '"Facts" appears twice'],
    ["fact without source", " [guide: Causes]\n", "\n", "line 12: end this point with its source"],
    ["source without place", "[guide: The Sun]", "[guide]", '"guide" must name a source and a place'],
    ["unknown source", "[guide: The Sun]", "[blog: The Sun]", '"blog" is not in Sources'],
    ["unused source", "; atlas: Page 4", "", 'source "atlas" is never used'],
    ["repeated source", "- atlas:", "- guide:", 'source "guide" is listed twice'],
    ["insecure link", "https://example.com/tides", "http://example.com/tides", "write a source like"],
    ["point without a dash", "- The Moon", "The Moon", 'with "- "'],
  ];
  for (const [name, from, to, expected] of cases) {
    assert.ok(sample.includes(from), name);
    const { errors } = readKnowledge(sample.replace(from, to));
    assert.ok(errors.some((error) => error.includes(expected)), `${name}: ${JSON.stringify(errors)}`);
  }
  assert.ok(readKnowledge("").errors.length > 0);
});
