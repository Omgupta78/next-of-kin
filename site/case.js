// The family's case: its facts, its holdings and what each institution asked for.
// No page code here, so the page, the assistant's tools and the tests share one set of rules.
import {
  KINDS, PAPERS, PRODUCTS, REFUSABLE, RELATIONS, SOURCES, checkPapers, clockFor, effort, escalation,
  factsProblem, letterFor, papersToBring,
} from "./rules.js";
import { BANKS, ownPageLine } from "./published.js";
import { factsKey, pickFacts, questionFor, readReply } from "./protocol.js";

const DAY = 86400000;
const MAX_HOLDINGS = 8;
const STORE_KEY = "next-of-kin-case-v1";

export const isoDay = (time) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const isDay = (text) => typeof text === "string" && /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text));
const refuse = (reason) => ({ ok: false, reason });
const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export class Case extends EventTarget {
  /**
   * :param desks: Institutions with a claim desk: {id, name, kind}.
   * :param store: Where the case is kept, such as localStorage, or null to keep nothing.
   * :param now: Gives the time, so tests can pin it.
   */
  constructor(desks, store = null, now = Date.now) {
    super();
    this.desks = desks;
    this.store = store;
    this.now = now;
    this.state = this.restore() || this.sample();
  }

  // ---- state -------------------------------------------------------------------------

  sample() {
    const holding = (id, product, amount, nominee, givenOn = "") => {
      const desk = this.desks.find((entry) => entry.id === id);
      return { id, desk: id, name: desk.name, kind: desk.kind, product, amount, nominee, joint: false, givenOn, demand: null, objection: null };
    };
    return {
      sample: true,
      family: { deceased: "Anand Deshmukh", claimant: "Meera Deshmukh", relation: "spouse", otherHeirs: true, will: false, disputed: false },
      holdings: [
        holding("nilgai", "savings", 840000, false),
        holding("chinkara", "fixed_deposit", 420000, true),
        holding("hornbill", "life_policy", 1200000, true, isoDay(this.now() - 19 * DAY)),
        holding("palash", "fund_statement", 360000, false),
      ],
    };
  }

  restore() {
    try {
      const saved = JSON.parse(this.store?.getItem(STORE_KEY) || "null");
      if (!saved?.family || !Array.isArray(saved.holdings)) return null;
      // A stored case from an older version, or one changed by hand, must still make sense.
      for (const holding of saved.holdings) {
        if (factsProblem({ ...holding, ...saved.family })) return null;
        if (holding.bank && !Object.hasOwn(BANKS, holding.bank)) return null;
        if (holding.demand && !holding.demand.papers.every(({ paper }) => Object.hasOwn(PAPERS, paper))) return null;
        if (holding.desk && !this.desks.some((desk) => desk.id === holding.desk)) return null;
      }
      return saved;
    } catch {
      return null;
    }
  }

  changed() {
    try {
      this.store?.setItem(STORE_KEY, JSON.stringify(this.state));
    } catch {
      // Private windows can refuse storage. The case then lasts until the page closes.
    }
    this.dispatchEvent(new Event("change"));
  }

  loadSample() {
    this.state = this.sample();
    this.changed();
    return { ok: true };
  }

  startOwn() {
    this.state = { sample: false, family: { deceased: "", claimant: "", relation: "spouse", otherHeirs: false, will: false, disputed: false }, holdings: [] };
    this.changed();
    return { ok: true };
  }

  find(id) {
    return this.state.holdings.find((holding) => holding.id === id);
  }

  facts(holding) {
    return { kind: holding.kind, ...pickFacts({ ...holding, ...this.state.family }), ...(holding.bank ? { limit: BANKS[holding.bank].limit } : {}) };
  }

  // ---- changes -----------------------------------------------------------------------

  /** Change facts about the family. Names only come from the page's own form. */
  setFamily(changes) {
    const family = { ...this.state.family };
    for (const key of ["otherHeirs", "will", "disputed"]) {
      if (changes[key] === undefined) continue;
      if (typeof changes[key] !== "boolean") return refuse(`Answer yes or no: ${key}.`);
      family[key] = changes[key];
    }
    if (changes.relation !== undefined) {
      if (!RELATIONS.includes(changes.relation)) return refuse("Say how you are related to the person who died.");
      family.relation = changes.relation;
    }
    for (const key of ["deceased", "claimant"]) if (changes[key] !== undefined) family[key] = text(changes[key], 80);
    const before = this.state.holdings.map((holding) => factsKey(this.facts(holding)));
    this.state.family = family;
    this.state.holdings.forEach((holding, index) => this.dropOldReply(holding, before[index]));
    this.changed();
    return { ok: true };
  }

  // A desk answered for the old facts, so its list no longer applies. What a branch told
  // the family stays: only they know if it still holds.
  dropOldReply(holding, before) {
    if (holding.demand?.from === "desk" && factsKey(this.facts(holding)) !== before) {
      holding.demand = null;
      holding.objection = null;
    }
  }

  /** Add a holding, or change the one with this id. */
  setHolding(input) {
    const old = input.id ? this.find(input.id) : null;
    if (input.id && !old) return refuse("There is no holding with that id.");
    if (!old && this.state.holdings.length >= MAX_HOLDINGS) return refuse(`This page holds up to ${MAX_HOLDINGS} institutions.`);
    const next = { ...(old || { id: `h${this.now().toString(36)}${this.state.holdings.length}`, demand: null, objection: null, nominee: false, joint: false, givenOn: "" }) };
    for (const key of ["kind", "product", "amount", "nominee", "joint"]) if (input[key] !== undefined) next[key] = input[key];
    if (input.name !== undefined) next.name = text(input.name, 60);
    if (input.bank !== undefined) {
      if (input.bank && !Object.hasOwn(BANKS, input.bank)) return refuse("We have not read that bank's published rules.");
      next.bank = input.bank;
      if (input.bank) Object.assign(next, { name: BANKS[input.bank].name, kind: "bank" });
    }
    if (!next.name) return refuse("Give the institution's name.");
    if (input.givenOn !== undefined) {
      if (input.givenOn && (!isDay(input.givenOn) || input.givenOn > isoDay(this.now()))) return refuse("The day you gave the papers must be today or earlier.");
      next.givenOn = input.givenOn;
    }
    const problem = factsProblem(this.facts(next));
    if (problem) return refuse(problem);
    const desk = this.desks.find((entry) => entry.name === next.name && entry.kind === next.kind);
    next.desk = desk ? desk.id : null;
    if (old) {
      const before = factsKey(this.facts(old));
      this.state.holdings[this.state.holdings.indexOf(old)] = next;
      if (next.desk !== old.desk) Object.assign(next, { demand: null, objection: null });
      this.dropOldReply(next, before);
    } else {
      this.state.holdings.push(next);
    }
    this.changed();
    return { ok: true, id: next.id };
  }

  removeHolding(id) {
    if (!this.find(id)) return refuse("There is no holding with that id.");
    this.state.holdings = this.state.holdings.filter((holding) => holding.id !== id);
    this.changed();
    return { ok: true };
  }

  /** Save what a real branch told the family to bring. */
  recordDemand(id, papers) {
    const holding = this.find(id);
    if (!holding) return refuse("There is no holding with that id.");
    const known = [...new Set(papers)].filter((paper) => Object.hasOwn(PAPERS, paper));
    if (!known.length) return refuse("Tick at least one paper they asked for.");
    holding.demand = { from: "branch", papers: known.map((paper) => ({ paper, note: "" })), unknown: 0, on: isoDay(this.now()) };
    holding.objection = null;
    this.changed();
    return { ok: true };
  }

  /** File a desk's reply, once it has been checked against what was asked. */
  fileReply(deskId, reply) {
    const holding = this.state.holdings.find((entry) => entry.desk === deskId);
    if (!holding) return refuse("No holding goes with that desk.");
    const read = readReply(pickFacts(this.facts(holding)), reply);
    if (!read.ok) return refuse(`${holding.name}: ${read.reason}`);
    if (read.objection) {
      if (!holding.demand) return refuse(`${holding.name}: you have no demand on file to object to.`);
      const objected = this.check(holding).items.filter((item) => item.verdict === "choice" || REFUSABLE.includes(item.verdict)).map((item) => item.paper);
      // A desk that "withdraws" can still list a refused paper. Then the objection stands.
      const dropped = objected.filter((paper) => !read.papers.some((item) => item.paper === paper));
      holding.objection = { outcome: read.objection, papers: objected, dropped, on: isoDay(this.now()) };
    } else {
      holding.objection = null;
    }
    holding.demand = { from: "desk", papers: read.papers, unknown: read.unknown, on: isoDay(this.now()) };
    this.changed();
    return { ok: true, id: holding.id };
  }

  // ---- answers -----------------------------------------------------------------------

  asked(holding) {
    return holding.demand ? holding.demand.papers.map((item) => item.paper) : [];
  }

  check(holding) {
    return checkPapers(this.facts(holding), this.asked(holding));
  }

  clock(holding) {
    return clockFor(this.facts(holding), holding.givenOn, isoDay(this.now()));
  }

  letter(holding) {
    const { claimant, deceased } = this.state.family;
    const date = new Date(this.now()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
    return letterFor({ facts: this.facts(holding), asked: this.asked(holding), institution: holding.name, claimant, deceased, date,
      ownPage: (refused) => ownPageLine(holding.bank, this.facts(holding), refused) });
  }

  /** What the hand-in window needs. It holds the names, so it never goes through a model. */
  packet(holding) {
    return { facts: pickFacts(this.facts(holding)), papers: this.asked(holding), text: this.letter(holding) };
  }

  questions() {
    return this.state.holdings.filter((holding) => holding.desk).map((holding) => ({
      desk: holding.desk, institution: holding.name, ask: questionFor(this.facts(holding)),
    }));
  }

  /** The totals the headline states. */
  summary() {
    const totals = { offices: this.state.holdings.length, answered: 0, asked: 0, refuse: 0, swap: 0, dropped: 0, placesSaved: [] };
    const wanted = new Set();
    const bring = new Set();
    for (const holding of this.state.holdings) {
      if (!holding.demand) continue;
      const check = this.check(holding);
      totals.answered += 1;
      totals.asked += check.items.length;
      totals.refuse += check.items.filter((item) => REFUSABLE.includes(item.verdict)).length;
      totals.swap += check.items.filter((item) => item.verdict === "choice").length;
      totals.dropped += holding.objection?.dropped.length || 0;
      for (const item of check.items) wanted.add(PAPERS[item.paper].place);
      for (const paper of holding.objection?.dropped || []) wanted.add(PAPERS[paper].place);
      for (const paper of papersToBring(check)) bring.add(PAPERS[paper].place);
    }
    totals.placesSaved = [...wanted].filter((place) => !bring.has(place));
    return totals;
  }

  /** The case as the assistant sees it: no names of people. */
  forAssistant() {
    const { relation, otherHeirs, will, disputed } = this.state.family;
    return {
      sample: this.state.sample,
      today: isoDay(this.now()),
      family: { relation, otherHeirs, will, disputed },
      note: "Names stay on the page. You do not get them.",
      totals: this.summary(),
      holdings: this.state.holdings.map((holding) => this.holdingForAssistant(holding)),
    };
  }

  holdingForAssistant(holding) {
    const check = this.check(holding);
    const clock = this.clock(holding);
    const label = (paper) => PAPERS[paper].label;
    return {
      id: holding.id, institution: holding.name, kind: KINDS[holding.kind], product: PRODUCTS[holding.product].label,
      amount: holding.amount, nominee: holding.nominee, joint: holding.joint, hasAgent: Boolean(holding.desk),
      ...(holding.bank ? { ownLimit: BANKS[holding.bank].limit, ownPage: BANKS[holding.bank].url } : {}),
      rule: { title: check.rule.title, source: SOURCES[check.rule.source].short, paragraph: check.rule.para, checked: check.rule.status },
      asked: holding.demand ? check.items.map((item) => ({
        paper: item.paper, label: label(item.paper), verdict: item.verdict, why: item.why,
      })) : `Not known. This institution has not been asked yet.${holding.desk ? " Call desk_messenger to ask it." : ""}`,
      // Before an answer this is only the rule's list. A model once reported it as the desk's own.
      [holding.demand ? "bring" : "listInTheRule"]: papersToBring(check).sort((a, b) => effort(a) - effort(b)).map(label),
      objection: holding.objection ? { outcome: holding.objection.outcome, dropped: holding.objection.dropped.map(label) } : null,
      deadline: clock ? { givenOn: holding.givenOn, due: clock.due, daysLate: clock.daysLate, interest: clock.interest, lateRule: clock.lateRule } : null,
      ifTheyRefuse: escalation(holding.kind).steps,
    };
  }
}
