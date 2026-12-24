import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { checkKnowledgeFile } from "../../../packages/schemas/scripts/check-knowledge.mjs";

// These files are plain TypeScript without React, so strip their types and load them directly.
function load(name, replaceImport = (code) => code) {
  const source = fs.readFileSync(new URL(`../src/raft/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return `data:text/javascript;base64,${Buffer.from(replaceImport(outputText)).toString("base64")}`;
}
const clusterUrl = load("cluster");
const { SAM, YOU, createCluster, stepCluster } = await import(clusterUrl);
const { raftSources, read, scripts } = await import(load("script", (code) => code.replace('"./cluster"', `"${clusterUrl}"`)));

const calm = { down: [], isCut: false, commands: [] };
function run(cluster, controls, until, limit = 4000) {
  for (let count = 0; count < limit; count += 1) {
    if (until(cluster)) return cluster;
    cluster = stepCluster(cluster, controls);
  }
  assert.fail(`never happened: ${until}`);
}
const leaders = (cluster) => cluster.servers.filter(({ role, isDown }) => role === "leader" && !isDown);
const values = (server) => server.log.slice(0, server.commit).map(({ value }) => value);

test("five equal servers elect one leader, whatever the timers", () => {
  for (let seed = 1; seed <= 100; seed += 1) {
    const cluster = run(createCluster({ layout: "five", seed }), calm, (now) => leaders(now).length > 0);
    assert.ok(leaders(cluster)[0].votes.length >= 3);
  }
});

test("a leader's heartbeats keep the others from starting an election", () => {
  let cluster = createCluster({ layout: "five", leader: 1 });
  for (let count = 0; count < 3000; count += 1) cluster = stepCluster(cluster, calm);
  assert.deepEqual(cluster.servers.map(({ term }) => term), [1, 1, 1, 1, 1]);
});

test("a number is committed by a majority, then by everyone, and the client is told", () => {
  const controls = { ...calm, commands: [{ client: YOU, value: 5 }] };
  let cluster = run(createCluster({ layout: "five", leader: 1 }), controls, (now) => now.servers[1].commit === 1);
  assert.ok(cluster.servers.filter(({ log }) => log.length === 1).length >= 3);
  cluster = run(cluster, controls, (now) => now.answers.length === 1 && now.servers.every(({ commit }) => commit === 1));
  assert.deepEqual(cluster.answers, controls.commands);
});

test("a new leader keeps saved numbers, and the old one catches up", () => {
  const commands = [{ client: YOU, value: 8 }];
  let cluster = run(createCluster({ layout: "five", leader: 1, saved: [5] }), { ...calm, down: [1] }, (now) => leaders(now).length === 1 && leaders(now)[0].id !== 1);
  cluster = run(cluster, { ...calm, down: [1], commands }, (now) => leaders(now)[0].commit === 2);
  cluster = run(cluster, { ...calm, commands }, (now) => now.servers.every(({ commit }) => commit === 2));
  for (const server of cluster.servers) assert.deepEqual(values(server), [5, 8]);
});

test("only the side with a majority can save during a network split", () => {
  const cut = { ...calm, isCut: true, commands: [{ client: SAM, value: 3 }, { client: YOU, value: 8 }] };
  let cluster = run(createCluster({ layout: "five", leader: 0, saved: [5] }), { ...calm, isCut: true }, (now) => leaders(now).length === 2);
  cluster = run(cluster, cut, (now) => now.answers.length > 0);
  for (let count = 0; count < 2000; count += 1) cluster = stepCluster(cluster, cut);
  assert.deepEqual(cluster.answers, [{ client: YOU, value: 8 }]);
  assert.deepEqual(values(cluster.servers[0]), [5]);
  cluster = run(cluster, { ...cut, isCut: false }, (now) => now.servers.every(({ commit }) => commit === 2));
  assert.equal(leaders(cluster).length, 1);
  for (const server of cluster.servers) assert.deepEqual(values(server), [5, 8]);
});

test("two of five saves nothing", () => {
  const controls = { ...calm, down: [2, 3, 4], commands: [{ client: YOU, value: 7 }] };
  let cluster = createCluster({ layout: "five", leader: 1 });
  for (let count = 0; count < 3000; count += 1) cluster = stepCluster(cluster, controls);
  assert.equal(cluster.answers.length, 0);
  assert.ok(cluster.servers.every(({ commit }) => commit === 0));
});

test("whatever breaks, no term has two leaders and saved numbers never change", () => {
  let random = 7;
  const pick = (limit) => { random = (random * 48271) % 2147483647; return random % limit; };
  let answered = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    let cluster = createCluster({ layout: "five", seed });
    let controls = calm;
    const leaderOf = new Map();
    let agreed = [];
    for (let tick = 0; tick < 4000; tick += 1) {
      if (tick % 80 === 0) {
        const id = pick(5);
        const change = pick(4);
        if (change === 0) controls = { ...controls, down: controls.down.includes(id) ? controls.down.filter((other) => other !== id) : [...controls.down, id] };
        if (change === 1) controls = { ...controls, isCut: !controls.isCut };
        if (change >= 2) controls = { ...controls, commands: [...controls.commands, { client: pick(2) ? YOU : SAM, value: tick }] };
      }
      cluster = stepCluster(cluster, controls);
      for (const { id, term } of leaders(cluster)) {
        assert.equal(leaderOf.get(term) ?? id, id, `two leaders in term ${term}`);
        leaderOf.set(term, id);
      }
      for (const server of cluster.servers) {
        const saved = values(server);
        const shared = Math.min(saved.length, agreed.length);
        assert.deepEqual(saved.slice(0, shared), agreed.slice(0, shared), "servers saved different numbers");
        if (saved.length > agreed.length) agreed = saved;
      }
    }
    for (const { value } of cluster.answers) assert.ok(agreed.includes(value), "a client was told about a lost number");
    answered += cluster.answers.length;
  }
  assert.ok(answered > 100, `the test should save plenty of numbers, not ${answered}`);
});

/** Plays one part the way the lesson does, and records what happened. */
function play(script, seed) {
  let controls = calm;
  const actions = {
    save: (...commands) => { controls = { ...controls, commands: [...controls.commands, ...commands] }; },
    setDown: (down) => { controls = { ...controls, down }; },
    setCut: (isCut) => { controls = { ...controls, isCut }; },
  };
  let cluster = createCluster({ ...script.scenario, seed });
  let ticks = 0;
  const elections = [];
  const texts = [];
  for (const step of script.steps) {
    if ("watch" in step) {
      texts.push(read(step.watch, cluster));
      const start = ticks;
      while (!step.until(cluster)) {
        cluster = stepCluster(cluster, controls);
        ticks += 1;
        assert.ok(ticks - start < 1500, `never happened: ${step.watch}`);
        for (const { role, id, term } of cluster.servers) if (role === "candidate" && !elections.includes(`${term}${id}`)) elections.push(`${term}${id}`);
      }
    } else if ("say" in step) {
      texts.push(read(step.say, cluster));
      step.act?.(actions, step.numbers?.[0] ?? 0);
    }
  }
  return { cluster, elections, texts: texts.join("\n") };
}

test("every scripted part plays out the way its words say", () => {
  // How many times a server becomes a candidate in each part. More would mean the timers clashed.
  const expected = [0, 0, 1, 3, 0, 1, 1];
  scripts.forEach((script, index) => {
    for (const seed of [script.scenario.seed ?? 1, ...(script.otherSeeds ?? [])]) {
      const { elections, texts, cluster } = play(script, seed);
      const name = `${script.title}, seed ${seed}`;
      assert.equal(elections.length, expected[index], name);
      assert.doesNotMatch(texts, /A server's|undefined|NaN/, name);
      if (index >= 4) assert.ok(cluster.servers.every(({ log, commit }) => log.length === commit), name);
    }
  });
});

test("the lesson only cites places its note takes facts from", () => {
  const { note } = checkKnowledgeFile(fileURLToPath(new URL("../../../knowledge/raft.md", import.meta.url)));
  assert.deepEqual(raftSources.map(({ id, url }) => [id, url]).sort(), note.sources.map(({ id, url }) => [id, url]).sort());
  for (const { title, refs } of scripts) for (const { sourceId, section } of refs) assert.ok(note.places.some(({ id, place }) => id === sourceId && place === section), `${title}: ${sourceId}, ${section}`);
});
