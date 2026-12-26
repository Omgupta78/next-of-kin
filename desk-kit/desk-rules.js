// What one claim desk asks for, worked out from its desk.json. The desk's page, its bridge
// and the build's checks use this file.
import { PAPERS, PRODUCTS, KINDS, REFUSABLE, checkPapers, factsProblem, papersToBring } from "./rules.js";
import { FACTS, pickFacts } from "./protocol.js";

/** The mistakes in a desk.json, in words. Empty when it is fine. */
export function deskProblems(desk) {
  const problems = [];
  if (!/^[a-z][a-z0-9]{1,20}$/.test(desk.id || "")) problems.push("id: use 2 to 21 small letters and digits.");
  if (!desk.name) problems.push("name: give the institution's name.");
  if (!Object.hasOwn(KINDS, desk.kind)) problems.push(`kind: use one of ${Object.keys(KINDS).join(", ")}.`);
  if (!/^#[0-9a-f]{6}$/i.test(desk.color || "")) problems.push("color: use a hex colour such as #1F4E79.");
  for (const product of desk.products || []) if (!PRODUCTS[product]?.kinds.includes(desk.kind)) problems.push(`products: ${product} does not go with ${desk.kind}.`);
  if (!desk.products?.length) problems.push("products: list at least one.");
  const last = desk.lists?.at(-1);
  if (!last || Object.keys(last.when || {}).length || last.upTo !== undefined) problems.push("lists: the last one must have an empty \"when\" and no \"upTo\", so every claim gets an answer.");
  for (const { when, upTo, papers } of desk.lists || []) {
    if (!when) problems.push("lists: every list needs a \"when\", even an empty one.");
    if (upTo !== undefined && !(upTo > 0)) problems.push("lists: upTo is an amount in rupees.");
    for (const fact of Object.keys(when || {})) if (!FACTS.includes(fact)) problems.push(`lists: ${fact} is not a fact. Use ${FACTS.join(", ")}.`);
    if (!Object.keys(papers || {}).length) problems.push("lists: every list needs papers.");
    for (const paper of Object.keys(papers || {})) if (!Object.hasOwn(PAPERS, paper)) problems.push(`lists: ${paper} is not a known paper.`);
  }
  return problems;
}

/** The reply to one claim: the facts echoed back, and each paper with the desk's note. */
export function answer(desk, input) {
  const facts = pickFacts(input);
  const problem = factsProblem({ kind: desk.kind, ...facts });
  if (problem) return { ok: false, reason: problem };
  if (!desk.products.includes(facts.product)) return { ok: false, reason: `${desk.name} does not handle that product.` };
  const { papers } = desk.lists.find(({ when, upTo = Infinity }) => facts.amount <= upTo
    && Object.entries(when).every(([fact, value]) => facts[fact] === value));
  return { ok: true, facts, papers: Object.entries(papers).map(([paper, note]) => ({ paper, note })) };
}

/** What the desk still asks for once it accepts an objection: the rule's own list. */
export function afterWithdrawal(desk, facts, papers) {
  return papersToBring(checkPapers({ kind: desk.kind, ...facts }, papers)).map((paper) => ({ paper, note: "" }));
}

/** Every demand in a desk.json that the published rule does not support. */
export function overAsks(desk) {
  const found = new Map();
  const yesNo = [false, true];
  for (const product of desk.products) for (const amount of [5000, 400000, 1200000, 5000000]) for (const nominee of yesNo)
    for (const joint of yesNo) for (const otherHeirs of yesNo) for (const will of yesNo) {
      const facts = { product, amount, relation: "spouse", nominee, joint, otherHeirs, will, disputed: false };
      const { rule, items } = checkPapers({ kind: desk.kind, ...facts }, answer(desk, facts).papers.map((item) => item.paper));
      for (const item of items) if (REFUSABLE.includes(item.verdict)) found.set(`${item.paper} / ${rule.title}`, { paper: item.paper, case: rule.title, why: item.why });
    }
  return [...found.values()];
}
