import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const knowledgeDirectory = fileURLToPath(new URL("../../../knowledge/", import.meta.url));

const REQUIRED = ["In short", "Facts", "Common mix-ups", "Sources"];
const OPTIONAL = ["Ways to show it"];
const LISTS = ["Facts", "Common mix-ups", "Ways to show it", "Sources"];
const NEEDS_SOURCES = ["Facts", "Common mix-ups"];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Reads a topic note. Returns what it says, and every problem found, with line numbers. */
export function readKnowledge(text) {
  const errors = [];
  const note = { title: "", review: "", keywords: [], sources: [], places: [] };
  const sections = new Map();
  let section;

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    const at = `line ${index + 1}`;
    if (!line) return;
    if (line.startsWith("## ")) {
      const name = line.slice(3).trim();
      if (![...REQUIRED, ...OPTIONAL].includes(name)) errors.push(`${at}: unknown heading "${name}"`);
      if (sections.has(name)) errors.push(`${at}: heading "${name}" appears twice`);
      section = { name, items: [] };
      sections.set(name, section);
    } else if (!section) {
      const field = /^(Review|Keywords):\s*(.*)$/.exec(line);
      if (line.startsWith("# ")) note.title = line.slice(2).trim();
      else if (field?.[1] === "Review") note.review = field[2];
      else if (field) note.keywords = field[2].split(",").map((word) => word.trim()).filter(Boolean);
      else errors.push(`${at}: only the title, "Review:" and "Keywords:" go before the first heading`);
    } else if (LISTS.includes(section.name)) {
      if (line.startsWith("- ")) section.items.push({ text: line.slice(2).trim(), at });
      // A long point may continue on the next line.
      else if (section.items.length && /^\s/.test(raw)) section.items.at(-1).text += ` ${line}`;
      else errors.push(`${at}: start each point in "${section.name}" with "- "`);
    } else section.items.push({ text: line, at });
  });

  if (!note.title) errors.push('add a title on the first line, like "# Gradient descent"');
  if (!["reviewed", "unreviewed"].includes(note.review)) errors.push('add "Review: unreviewed", or "Review: reviewed" once a person has checked every fact');
  if (!note.keywords.length) errors.push('add "Keywords:" with at least one word');
  for (const name of REQUIRED) if (!sections.get(name)?.items.length) errors.push(`"${name}" is missing or empty`);

  for (const { text: item, at } of sections.get("Sources")?.items ?? []) {
    const match = /^([^:\s]+): \[(.+)\]\((https:\/\/\S+)\)$/.exec(item);
    if (!match || !SLUG.test(match[1]) || !URL.canParse(match[3])) {
      errors.push(`${at}: write a source like "- book: [Title](https://example.com)"`);
      continue;
    }
    if (note.sources.some(({ id }) => id === match[1])) errors.push(`${at}: source "${match[1]}" is listed twice`);
    note.sources.push({ id: match[1], title: match[2], url: match[3] });
  }

  const used = new Set();
  for (const name of NEEDS_SOURCES) {
    for (const { text: item, at } of sections.get(name)?.items ?? []) {
      const refs = /^\S.*\s\[([^\]]+)\]$/.exec(item)?.[1].split(";") ?? [];
      if (!refs.length) errors.push(`${at}: end this point with its source, like "[book: Chapter 4]"`);
      for (const ref of refs) {
        const [, id, place] = /^\s*([^:\s]+):\s*(\S.*)$/.exec(ref) ?? [];
        if (!place) errors.push(`${at}: "${ref.trim()}" must name a source and a place in it, like "book: Chapter 4"`);
        else if (!note.sources.some((source) => source.id === id)) errors.push(`${at}: "${id}" is not in Sources`);
        else note.places.push({ id, place });
        used.add(id);
      }
    }
  }
  for (const { id } of note.sources) if (!used.has(id)) errors.push(`source "${id}" is never used`);
  return { note, errors };
}

/** Every topic note in the folder, by file name. */
export function listKnowledgeFiles(directory = knowledgeDirectory) {
  return fs.readdirSync(directory).filter((name) => name.endsWith(".md") && name !== "README.md").sort().map((name) => path.join(directory, name));
}

export function checkKnowledgeFile(file) {
  const { note, errors } = readKnowledge(fs.readFileSync(file, "utf8"));
  if (!SLUG.test(path.basename(file, ".md"))) errors.unshift("name the file with lowercase letters, numbers and hyphens");
  return { note, errors };
}

/** Says why a link can't be used, or nothing if it opens. */
async function linkProblem(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; link-checker)" } });
    await response.body?.cancel();
    return response.ok ? undefined : `answered ${response.status}`;
  } catch (error) {
    return error.name === "TimeoutError" ? "took too long to answer" : "could not be reached";
  }
}

export async function linkErrors(note) {
  const problems = await Promise.all(note.sources.map(async ({ id, url }) => [id, url, await linkProblem(url)]));
  return problems.filter(([, , problem]) => problem).map(([id, url, problem]) => `source "${id}" ${problem}: ${url}`);
}

async function main() {
  const args = process.argv.slice(2);
  const withLinks = args.includes("--links");
  const chosen = args.filter((arg) => arg !== "--links");
  const missing = chosen.filter((file) => !fs.existsSync(file));
  if (missing.length) {
    console.error(`File not found: ${missing.join(", ")}`);
    process.exit(2);
  }
  const files = chosen.length ? chosen : listKnowledgeFiles();
  const results = await Promise.all(files.map(async (file) => {
    const { note, errors } = checkKnowledgeFile(file);
    if (withLinks) errors.push(...await linkErrors(note));
    return { file, note, errors };
  }));

  for (const { file, note, errors } of results) {
    const name = path.relative(process.cwd(), file);
    if (errors.length) console.error(`✕ ${name}\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    else console.log(`✓ ${name}: ${note.title} (${note.review}, ${note.sources.length} source${note.sources.length === 1 ? "" : "s"}${withLinks ? ", links open" : ""})`);
  }
  if (results.some(({ errors }) => errors.length)) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
