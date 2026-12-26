// What the family's site and a claim desk say to each other. Both sites use this file.
import { PAPERS, PRODUCTS, RELATIONS } from "./rules.js";

// The only facts a desk is told. No names, no other institutions, no account numbers.
export const FACT_SCHEMA = {
  product: { type: "string", enum: Object.keys(PRODUCTS), description: "What is held." },
  amount: { type: "integer", minimum: 1, maximum: 100000000000, description: "Whole rupees, including interest." },
  relation: { type: "string", enum: RELATIONS, description: "Who is claiming, seen from the person who died." },
  nominee: { type: "boolean", description: "Is the claimant the registered nominee?" },
  joint: { type: "boolean", description: "Is the claimant a surviving joint holder?" },
  otherHeirs: { type: "boolean", description: "Are there other legal heirs who are not claiming?" },
  will: { type: "boolean", description: "Is there a will?" },
  disputed: { type: "boolean", description: "Does anyone in the family dispute the claim?" },
};
export const FACTS = Object.keys(FACT_SCHEMA);

export const pickFacts = (source) => Object.fromEntries(FACTS.map((key) => [key, source[key]]));
export const factsKey = (source) => JSON.stringify(FACTS.map((key) => source[key]));

// Private context keys, one per desk, so replies that arrive together never overwrite
// each other and a desk can only read the letter meant for it. No AI model sees either.
export const replyKey = (deskId) => `desk_reply_${deskId}`;
export const letterKey = (deskId) => `letter_${deskId}`;

const yes = (value) => (value ? "yes" : "no");

/** The exact sentence a desk's agent gets. It fits the consent card, which shows 140 characters. */
export function questionFor(facts) {
  return `Papers? ${facts.product}, Rs ${facts.amount}, claimant ${facts.relation}, nominee ${yes(facts.nominee)}, joint ${yes(facts.joint)}, other heirs ${yes(facts.otherHeirs)}, will ${yes(facts.will)}, disputed ${yes(facts.disputed)}`;
}

/**
 * Check a desk's reply before anything on the page uses it. A desk is another site, so its
 * reply can hold anything.
 *
 * Returns {ok: true, papers: [{paper, note}], unknown, objection} or {ok: false, reason}.
 */
export function readReply(facts, reply) {
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) return { ok: false, reason: "No reply came back." };
  if (!reply.facts || factsKey(reply.facts) !== factsKey(facts)) {
    return { ok: false, reason: "The reply is about different facts than the ones you sent, so it was not used." };
  }
  if (!Array.isArray(reply.papers) || !reply.papers.length || reply.papers.length > 40) return { ok: false, reason: "The reply has no usable list of papers." };
  const papers = [];
  let unknown = 0;
  for (const item of reply.papers) {
    if (!item || !Object.hasOwn(PAPERS, item.paper)) unknown += 1;
    else if (!papers.some((seen) => seen.paper === item.paper)) {
      papers.push({ paper: item.paper, note: typeof item.note === "string" ? item.note.slice(0, 200) : "" });
    }
  }
  if (!papers.length) return { ok: false, reason: "The reply names no paper this site knows." };
  const objection = ["withdrawn", "stood_by"].includes(reply.objection) ? reply.objection : null;
  return { ok: true, papers, unknown, objection };
}
