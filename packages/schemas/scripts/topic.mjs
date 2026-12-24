#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkKnowledgeFile, linkErrors, listKnowledgeFiles } from "./check-knowledge.mjs";
import { validateLesson } from "./validate-lesson.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const FILLER = new Set("a an the and or of to in on is are do does how what why when i me my you your it its with for from about work works explain learn lesson teach understand make happens".split(" "));

// Compare word beginnings, so "vaccine" finds "vaccines" and "vaccination".
const wordsIn = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !FILLER.has(word));
const isSameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** Topics that share words with the question, best match first. */
export function findTopics(question, topics) {
  const wanted = [...new Set(wordsIn(question))];
  return topics
    .map((topic) => ({ ...topic, score: wanted.filter((word) => wordsIn(topic.text).some((other) => isSameWord(word, other))).length }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
}

/** A lesson may only cite sources and sections its topic note contains. */
export function compareWithNote(lesson, note) {
  const errors = [];
  if (lesson.review === "reviewed" && note.review !== "reviewed") errors.push('the lesson says "reviewed" but its note is unreviewed');
  if (lesson.scenes.filter((scene) => scene.prediction).length < 2) errors.push("ask at least two predictions");
  const noteSources = new Map(note.sources.map(({ id, url }) => [url, id]));
  for (const { id, url } of lesson.sources) if (!noteSources.has(url)) errors.push(`source '${id}' is not in the note: ${url}`);
  const urls = new Map(lesson.sources.map(({ id, url }) => [id, url]));
  for (const scene of lesson.scenes) {
    for (const { sourceId, section } of scene.sourceRefs) {
      const noteSource = noteSources.get(urls.get(sourceId));
      if (noteSource && !note.places.some(({ id, place }) => id === noteSource && place === section)) errors.push(`scene '${scene.id}' cites "${section}", but no fact in the note comes from there`);
    }
  }
  return errors;
}

/** Ids of the lessons written in code instead of JSON. */
const codedLessonIds = () => [...fs.readFileSync(path.join(root, "apps/web/src/lessons.tsx"), "utf8").matchAll(/^\s+id: "([a-z0-9-]+)"/gm)].map(([, id]) => id);
const storyLessonIds = () => fs.readdirSync(path.join(root, "lessons"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);
const lessonFile = (id) => path.join(root, "lessons", id, "lesson.json");

function allTopics() {
  const notes = listKnowledgeFiles().map((file) => {
    const { note } = checkKnowledgeFile(file);
    return { kind: "note", place: path.relative(root, file), title: `${note.title} (${note.review})`, text: [path.basename(file, ".md"), note.title, ...note.keywords].join(" ") };
  });
  const stories = storyLessonIds().map((id) => {
    const lesson = JSON.parse(fs.readFileSync(lessonFile(id), "utf8"));
    return { kind: "lesson", place: `lessons/${id}/lesson.json`, title: `${lesson.title} (${lesson.review})`, text: [id, lesson.title, lesson.summary, ...lesson.scenes.map((scene) => scene.title)].join(" ") };
  });
  const coded = codedLessonIds().map((id) => ({ kind: "lesson", place: "apps/web/src/lessons.tsx", title: id, text: id }));
  return [...notes, ...stories, ...coded];
}

function find(question) {
  const matches = findTopics(question, allTopics());
  if (!matches.length) {
    console.log(`Nothing about "${question}" yet. Search the web and draft a note.`);
    return;
  }
  console.log("These share words with the topic. Read them to see if they cover it:");
  for (const { kind, place, title } of matches) console.log(`- ${kind}: ${title}, ${place}`);
}

async function check(id) {
  const errors = [];
  const noteFile = path.join(root, "knowledge", `${id}.md`);
  let note;
  if (fs.existsSync(noteFile)) {
    const result = checkKnowledgeFile(noteFile);
    note = result.note;
    errors.push(...[...result.errors, ...await linkErrors(note)].map((error) => `note: ${error}`));
  } else errors.push(`note: knowledge/${id}.md does not exist`);

  if (fs.existsSync(lessonFile(id))) {
    try {
      const lesson = JSON.parse(fs.readFileSync(lessonFile(id), "utf8"));
      const problems = validateLesson(lesson);
      if (!problems.length) {
        if (lesson.id !== id) problems.push(`id is '${lesson.id}', but its folder is '${id}'`);
        if (note) problems.push(...compareWithNote(lesson, note));
      }
      errors.push(...problems.map((problem) => `lesson: ${problem}`));
    } catch (error) {
      errors.push(`lesson: not valid JSON, ${error.message}`);
    }
  } else if (codedLessonIds().includes(id)) console.log("This lesson is written in code. Also run evaluation/scripts/evaluate-lesson.mjs on it.");
  else errors.push(`lesson: lessons/${id}/lesson.json does not exist`);

  if (errors.length) {
    console.error(`✕ ${id}: ${errors.length} to fix\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    process.exitCode = 1;
  } else console.log(`✓ ${id}: checks pass. Now review it as a beginner.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const topic = rest.join(" ").trim();
  if (command === "find" && topic) find(topic);
  else if (command === "check" && /^[a-z0-9-]+$/.test(topic)) await check(topic);
  else {
    console.error('Usage:\n  npm run topic -- find "how vaccines work"\n  npm run topic -- check how-vaccines-work');
    process.exitCode = 2;
  }
}
