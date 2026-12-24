#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import schema from "../lesson-v0.1.schema.json" with { type: "json" };

const validateSchema = new Ajv2020({ allErrors: true, strict: true }).compile(schema);

/** Returns every problem as a readable string, so a person or an AI can fix them. */
export function validateLesson(lesson) {
  // 1. Shape. Later checks rely on it, so stop here if it is wrong.
  if (!validateSchema(lesson)) return (validateSchema.errors ?? []).map((error) => `${error.instancePath || "/"} ${error.message}`);

  // 2. Meaning: ids are unique, and everything referred to exists.
  const errors = [];
  const sources = collectIds(lesson.sources, "source", errors);
  const actors = collectIds(lesson.actors, "actor", errors);
  collectIds(lesson.scenes, "scene", errors);

  const usedSources = new Set();
  for (const scene of lesson.scenes) {
    const owner = `scene '${scene.id}'`;
    for (const { sourceId } of scene.sourceRefs) {
      usedSources.add(sourceId);
      if (!sources.has(sourceId)) errors.push(`${owner} references unknown source '${sourceId}'`);
    }
    const onStage = collectIds(scene.actors, `${owner} actor`, errors);
    for (const id of onStage) if (!actors.has(id)) errors.push(`${owner} references unknown actor '${id}'`);
    for (const message of scene.messages ?? []) {
      for (const id of [message.from, message.to]) if (!onStage.has(id)) errors.push(`${owner} message '${message.label}' uses '${id}', which is not on stage`);
      if (message.from === message.to) errors.push(`${owner} message '${message.label}' is sent from '${message.from}' to itself`);
    }
    if (scene.prediction) {
      const choices = collectIds(scene.prediction.choices, `${owner} choice`, errors);
      if (!choices.has(scene.prediction.correctChoiceId)) errors.push(`${owner} correctChoiceId '${scene.prediction.correctChoiceId}' is not one of its choices`);
    }
  }
  for (const id of sources) if (!usedSources.has(id)) errors.push(`source '${id}' is never used by a scene`);
  return errors;
}

function collectIds(items, kind, errors) {
  const ids = new Set();
  for (const { id } of items) {
    if (ids.has(id)) errors.push(`duplicate ${kind} id '${id}'`);
    ids.add(id);
  }
  return ids;
}

function main() {
  const target = process.argv[2];
  if (!target || !fs.existsSync(target)) {
    console.error("Usage: node packages/schemas/scripts/validate-lesson.mjs path/to/lesson.json");
    process.exit(2);
  }
  let lesson;
  try {
    lesson = JSON.parse(fs.readFileSync(target, "utf8"));
  } catch (error) {
    console.error(`Lesson is not valid JSON: ${error.message}`);
    process.exit(1);
  }
  const errors = validateLesson(lesson);
  if (errors.length) {
    console.error(`Lesson is invalid (${errors.length} issue${errors.length === 1 ? "" : "s"}):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(`Lesson is valid: ${target}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
