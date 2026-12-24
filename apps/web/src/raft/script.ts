import type { LessonScene, LessonSource, ScenePrediction } from "@mosaic/ui";
import { SAM, YOU } from "./cluster";
import type { Cluster, Command, Scenario, Server } from "./cluster";

// The story of parts 1 to 7. It has no React in it, so a test can play every part and check the words against the cluster.

export const raftSources: readonly LessonSource[] = [
  { id: "paper", title: "In Search of an Understandable Consensus Algorithm (Ongaro and Ousterhout)", url: "https://raft.github.io/raft.pdf" },
  { id: "mit", title: "MIT 6.5840 lecture notes: Raft", url: "https://pdos.csail.mit.edu/6.824/notes/l-raft.txt" },
  { id: "etcd", title: "etcd FAQ", url: "https://etcd.io/docs/v3.5/faq/" },
];

export const nameOf = (server: Pick<Server, "id"> | undefined) => (server ? "ABCDE"[server.id] : "A server");
export const leaderOf = ({ servers }: Cluster) => servers.filter(({ role, isDown }) => role === "leader" && !isDown).sort((a, b) => b.term - a.term)[0];
export const candidateOf = ({ servers }: Cluster) => servers.find(({ role }) => role === "candidate");
const doAllHave = ({ servers }: Cluster, length: number) => servers.every(({ commit, log }) => commit === length && log.length === length);

/** What a step may do to the cluster. */
export interface Actions {
  save: (...commands: Command[]) => void;
  setDown: (down: readonly number[]) => void;
  setCut: (isCut: boolean) => void;
}

type Text = string | ((cluster: Cluster) => string);
export type Step =
  /** Time stands still while the learner reads. The button (or a number) may do something to the cluster. */
  | { say: Text; button?: string; numbers?: readonly number[]; act?: (actions: Actions, value: number) => void }
  | { ask: ScenePrediction }
  /** Time runs until something happens. */
  | { watch: Text; until: (cluster: Cluster) => boolean };

export interface PartScript {
  title: string;
  refs: LessonScene["sourceRefs"];
  scenario: Scenario;
  /** Other random timers for running the part again. All seeds are chosen so the elections match the words, and a test checks them. */
  otherSeeds?: readonly number[];
  hasSam?: boolean;
  /** Leaves the learner out of the picture when they have nothing to send. */
  isYouHidden?: boolean;
  steps: readonly Step[];
}

export const read = (text: Text, cluster: Cluster) => (typeof text === "string" ? text : text(cluster));

const NUMBERS = [3, 5, 8] as const;
const saveMine = (cluster: Actions, value: number) => cluster.save({ client: YOU, value });

const oneScript: PartScript = {
  title: "One computer isn't enough",
  refs: [{ sourceId: "paper", section: "1 Introduction" }],
  scenario: { layout: "one", leader: 0 },
  steps: [
    { say: "A is a server: a computer that keeps things for you. This one keeps a number. Pick one to save.", numbers: NUMBERS, act: saveMine },
    { watch: "Your number travels to the server. The server stores it, then tells you it's saved.", until: ({ answers }) => answers.length === 1 },
    { say: ({ answers }) => `Your ${answers[0].value} is saved. Now see what happens when something breaks.`, button: "Unplug the server", act: ({ setDown }) => setDown([0]) },
    { watch: "The server stops.", until: ({ servers }) => servers[0].isDown },
    { ask: { prompt: "You want your number back. Where can you get it?", choices: [{ id: "server", label: "From the server" }, { id: "nowhere", label: "Nowhere, for now" }], correctChoiceId: "nowhere", explanation: "The only copy was on that server. Until someone fixes it, nobody can read the number." } },
    { say: "So we keep copies on several servers. If one stops, the others can carry on. But copies bring a new problem." },
  ],
};

const copiesScript: PartScript = {
  title: "Copies can disagree",
  refs: [{ sourceId: "mit", section: "Replicated state machine" }, { sourceId: "paper", section: "1 Introduction" }],
  scenario: { layout: "five", hasRules: false },
  hasSam: true,
  steps: [
    { say: "Now there are five servers, and two people use them: you and Sam. You save 5. At the same moment, Sam saves 8. Each server simply keeps the last number it hears.", button: "Send both numbers", act: ({ save }) => save({ client: YOU, value: 5 }, { client: SAM, value: 8 }) },
    { watch: "Both numbers go to every server. Some servers are closer to you, and some are closer to Sam.", until: ({ messages, received }) => received === 2 && messages.length === 0 },
    { ask: { prompt: "Look at the numbers now. Which one is saved?", choices: [{ id: "five", label: "5" }, { id: "eight", label: "8" }, { id: "unclear", label: "There's no clear answer" }], correctChoiceId: "unclear", explanation: "A and B heard Sam first and you last, so they kept 5. The others heard you first, so they kept 8. Same messages, different order." } },
    { say: "The copies only stay the same if every server makes the same changes in the same order. Getting computers to agree like this is called consensus." },
    { say: "Raft is a set of rules for reaching consensus. Its main idea is simple: the servers choose one leader, and every change goes through it. The leader decides the order." },
  ],
};

const electionScript: PartScript = {
  title: "Choose a leader",
  refs: [{ sourceId: "paper", section: "5.1 Raft basics" }, { sourceId: "paper", section: "5.2 Leader election" }],
  scenario: { layout: "five", seed: 19 },
  otherSeeds: [25, 35, 38],
  isYouHidden: true,
  steps: [
    { say: "Nobody is in charge yet, so all five servers are followers. The ring around each one is a timer. Each timer is set to a different, random length." },
    { ask: { prompt: "Who will try to become the leader?", choices: [{ id: "a", label: "A, because it's first" }, { id: "timer", label: "Whoever's timer runs out first" }, { id: "all", label: "All of them together" }], correctChoiceId: "timer", explanation: "A timer that runs out means \"I've waited long enough and heard from no leader\". The random lengths make it likely that one server gets there first." } },
    { watch: "The timers are running. Watch the rings.", until: (cluster) => candidateOf(cluster) !== undefined },
    { say: (cluster) => `${nameOf(candidateOf(cluster))}'s timer ran out first, so it becomes a candidate. It votes for itself and asks the others for their votes. It also starts term 1. A term is a round with at most one leader, and terms are numbered so servers can tell old news from new.` },
    { watch: "The questions are on their way. Watch for the answers.", until: (cluster) => (candidateOf(cluster)?.votes.length ?? 0) >= 2 },
    { ask: { prompt: "The candidate now has 2 votes out of 5, counting its own. How many does it need to win?", choices: [{ id: "two", label: "2" }, { id: "three", label: "3" }, { id: "five", label: "5" }], correctChoiceId: "three", explanation: "It needs more than half. Each server votes only once per term, so two candidates can never both get more than half." } },
    { watch: "Waiting for one more vote.", until: (cluster) => leaderOf(cluster) !== undefined },
    { say: (cluster) => `${nameOf(leaderOf(cluster))} has three votes, so it's the leader of term ${leaderOf(cluster)?.term}. But the other timers are still running. What stops the next one from starting an election too?` },
    { watch: "The leader sends a small message to everyone, again and again. Watch what it does to the rings.", until: ({ servers, tick, messages }) => servers.every(({ role, timer }) => role === "leader" || (role === "follower" && timer > 0 && timer < 55)) && messages.every(({ kind }) => kind === "append" || kind === "ack") && tick > 0 },
    { say: "Those messages are called heartbeats. Each one restarts the follower's timer. As long as they keep coming, nobody starts an election." },
  ],
};

const tieScript: PartScript = {
  title: "What if two ask at once?",
  refs: [{ sourceId: "paper", section: "5.2 Leader election" }, { sourceId: "mit", section: "Leader election" }],
  scenario: { layout: "four", timeouts: [70, 70, 260, 280], seed: 3 },
  isYouHidden: true,
  steps: [
    { say: "Here are four servers. By bad luck, A and B have timers that run out at the same moment." },
    { watch: "Both are about to ask for votes.", until: ({ servers }) => servers[0].role === "candidate" && servers[1].role === "candidate" },
    { watch: "A and B each vote for themselves. C and D vote for whoever asks them first.", until: ({ messages, tick }) => tick > 75 && messages.length === 0 },
    { ask: { prompt: "A and B have two votes each. That isn't more than half of four. What happens now?", choices: [{ id: "share", label: "A and B lead together" }, { id: "stuck", label: "They stay stuck" }, { id: "again", label: "They wait, then hold a new election" }], correctChoiceId: "again", explanation: "Nobody wins this term. Each candidate waits for a new random time, so they are unlikely to clash again." } },
    { watch: "New timers, new random lengths.", until: (cluster) => leaderOf(cluster) !== undefined },
    { say: (cluster) => `This time ${nameOf(leaderOf(cluster))} asked first and won term ${leaderOf(cluster)?.term}. A tie like this is called a split vote. Random timers make ties rare, and quick to fix.` },
  ],
};

const saveScript: PartScript = {
  title: "Save a number safely",
  refs: [{ sourceId: "paper", section: "5.3 Log replication" }],
  scenario: { layout: "five", leader: 1, seed: 5 },
  steps: [
    { say: "B is the leader. You send your number to B, and B makes sure the others get it. Pick a number.", numbers: NUMBERS, act: saveMine },
    { watch: "Your number travels to the leader.", until: ({ servers }) => servers[1].log.length === 1 },
    { say: "B writes the number in its log, the list of changes below each server. The dashed edge means it isn't safe yet, so B sends it to everyone else." },
    { ask: { prompt: "When can B safely tell you \"it's saved\"?", choices: [{ id: "now", label: "Right now" }, { id: "half", label: "When more than half have it" }, { id: "all", label: "When all five have it" }], correctChoiceId: "half", explanation: "If B told you now and then broke, your number could be lost. If B waited for all five, one broken server would hold everyone up. More than half is enough." } },
    { watch: "The copies go out. Each server writes the number down and answers \"got it\".", until: ({ servers }) => servers[1].commit === 1 },
    { say: "Three of five servers have it, counting B. The number is now committed, which means safe, so its edge turns solid. B tells you it's saved." },
    { watch: "The followers don't know yet that it's safe. The next heartbeat tells them.", until: (cluster) => doAllHave(cluster, 1) && cluster.answers.length === 1 },
    { say: "Now all five servers agree. Every change goes this way: to the leader, out to the others, safe with more than half." },
  ],
};

const brokenLeaderScript: PartScript = {
  title: "Unplug the leader",
  refs: [{ sourceId: "paper", section: "5.2 Leader election" }, { sourceId: "paper", section: "5.4.1 Election restriction" }, { sourceId: "mit", section: "Leader election" }, { sourceId: "paper", section: "5.5 Follower and candidate crashes" }],
  scenario: { layout: "five", leader: 1, saved: [5], seed: 6 },
  steps: [
    { ask: { prompt: "B is the leader, and 5 is saved everywhere. What happens if B breaks?", choices: [{ id: "lost", label: "The number is lost" }, { id: "wait", label: "Everything waits for B" }, { id: "new", label: "Another server takes over" }], correctChoiceId: "new", explanation: "The heartbeats stop. You already know what a follower does when it hears nothing." } },
    { say: "Try it.", button: "Unplug B", act: ({ setDown }) => setDown([1]) },
    { watch: "No more heartbeats, so nothing restarts the timers.", until: (cluster) => candidateOf(cluster) !== undefined },
    { say: (cluster) => `${nameOf(candidateOf(cluster))} heard nothing, so it starts term 2 and asks for votes. It still needs three votes, because more than half always means half of all five servers, even the broken one.` },
    { watch: "The four working servers vote.", until: (cluster) => leaderOf(cluster) !== undefined },
    { say: (cluster) => `${nameOf(leaderOf(cluster))} leads now, and the 5 is still there. That isn't luck. A server won't vote for a candidate whose log is behind its own, so a server that missed a saved number can't win.` },
    { say: "The new leader works just like the old one. Save another number.", numbers: [2, 7, 9], act: saveMine },
    { watch: "The new leader copies it to the others. B gets nothing, because it's unplugged.", until: (cluster) => leaderOf(cluster)?.commit === 2 && cluster.answers.length === 1 },
    { say: "Saved, with one server broken. Now B has an old log. What will it do when it comes back?", button: "Plug B back in", act: ({ setDown }) => setDown([]) },
    { watch: "B starts up as a follower and waits to hear from a leader.", until: (cluster) => doAllHave(cluster, 2) },
    { say: (cluster) => `B heard from ${nameOf(leaderOf(cluster))} in term ${leaderOf(cluster)?.term}, which is newer than its own term 1. So B follows ${nameOf(leaderOf(cluster))} and copies the number it missed.` },
  ],
};

const cutScript: PartScript = {
  title: "Cut the network in two",
  refs: [{ sourceId: "mit", section: "Leader election" }, { sourceId: "paper", section: "5.1 Raft basics" }, { sourceId: "paper", section: "5.3 Log replication" }],
  scenario: { layout: "five", leader: 0, saved: [5], seed: 3 },
  hasSam: true,
  steps: [
    { say: "This is the hardest test. All five servers work, but the cable between them breaks. A and B can't reach C, D and E.", button: "Cut the cable", act: ({ setCut }) => setCut(true) },
    { watch: "A's heartbeats can't get across. Watch the timers of C, D and E.", until: ({ servers }) => servers.slice(2).some(({ role }) => role === "leader") },
    { say: (cluster) => `Now there are two leaders! ${nameOf(leaderOf(cluster))} won term ${leaderOf(cluster)?.term} with three votes. A still thinks it leads, because it can't hear the others. This sounds dangerous.` },
    { ask: { prompt: "Sam sends 3 to the upper side. You send 8 to the lower side. Which number gets saved?", choices: [{ id: "both", label: "Both" }, { id: "three", label: "Only the 3" }, { id: "eight", label: "Only the 8" }], correctChoiceId: "eight", explanation: "A number needs more than half of all five servers. The lower side has three. The upper side has only two." } },
    { say: "Check it.", button: "Send both numbers", act: ({ save }) => save({ client: SAM, value: 3 }, { client: YOU, value: 8 }) },
    { watch: "Both leaders try to save their number.", until: ({ servers, answers }) => answers.length === 1 && servers[1].log.length === 2 && servers.slice(2).every(({ commit }) => commit === 2) },
    { say: "Your 8 is saved. Sam's 3 is stuck with a dashed edge, and Sam never gets an answer. So the two sides can't save different things.", button: "Fix the cable", act: ({ setCut }) => setCut(false) },
    { watch: "The two sides can hear each other again.", until: (cluster) => doAllHave(cluster, 2) && cluster.servers.filter(({ role }) => role === "leader").length === 1 },
    { say: "A heard about the newer term, saw that its own term was old, and became a follower. A and B dropped the 3 and copied the 8. Nobody had told Sam the 3 was saved, so no promise was broken. Sam can send it again." },
  ],
};

export const scripts: readonly PartScript[] = [oneScript, copiesScript, electionScript, tieScript, saveScript, brokenLeaderScript, cutScript];
