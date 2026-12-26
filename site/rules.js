// What Indian regulators let a bank, fund house or insurer ask a family for after a death.
// Plain data and plain functions: no page, no network, no AI. The family's site, every
// claim desk and check-desk.mjs all use this one file.
// It is information, not legal advice. Read the linked source before you rely on it.

/** The date these rules were last read against their sources. */
export const RULES_READ_ON = "2026-12-26";

const LAKH = 100000;

export const KINDS = {
  bank: "Bank",
  coop: "Co-operative bank",
  fund: "Mutual fund or shares",
  insurer: "Life insurer",
};

export const PRODUCTS = {
  savings: { label: "savings account", kinds: ["bank", "coop"] },
  fixed_deposit: { label: "fixed deposit", kinds: ["bank", "coop"] },
  fund_statement: { label: "fund units on statement", kinds: ["fund"] },
  demat: { label: "demat holding", kinds: ["fund"] },
  life_policy: { label: "life policy", kinds: ["insurer"] },
};

export const RELATIONS = ["spouse", "child", "parent", "sibling", "other"];

// Where the family has to go for each paper, easiest first. The order is the effort order.
export const PLACES = [
  { id: "home", label: "At home", note: "Papers you hold or can fill in" },
  { id: "town", label: "Municipal office", note: "Registrar of births and deaths" },
  { id: "notary", label: "Notary and stamp paper", note: "Signed statements by the family" },
  { id: "guarantor", label: "A guarantor", note: "An outsider who pledges their own money" },
  { id: "tehsil", label: "Tehsil office", note: "Revenue officer, often several visits" },
  { id: "court", label: "Civil court", note: "Months, a lawyer and court fees" },
];

export const PAPERS = {
  claim_form: { label: "Claim form", place: "home" },
  transmission_form: { label: "Transmission request form", place: "home" },
  id_proof: { label: "Claimant's ID and address proof", place: "home" },
  bank_proof: { label: "Claimant's bank details", place: "home" },
  relationship_proof: { label: "Proof of relationship", place: "home" },
  statement_of_account: { label: "Statement of account or certificate", place: "home" },
  cml: { label: "Client master list from the demat account", place: "home" },
  original_policy: { label: "Original policy document", place: "home" },
  will_copy: { label: "Copy of the will", place: "home" },
  death_certificate: { label: "Death certificate", place: "town" },
  noc: { label: "No-objection letter from other heirs", place: "notary" },
  heir_declaration: { label: "Declaration by someone who knows the family", place: "notary" },
  indemnity: { label: "Indemnity bond", place: "notary" },
  heir_affidavit: { label: "Sworn affidavit on who the heirs are", place: "notary" },
  affidavit_noc: { label: "Affidavit with no-objection of heirs", place: "notary" },
  family_settlement: { label: "Family settlement deed", place: "notary" },
  surety: { label: "Third-party surety", place: "guarantor" },
  legal_heir_certificate: { label: "Legal heir certificate", place: "tehsil" },
  succession_certificate: { label: "Succession certificate", place: "court" },
  probate: { label: "Probate of the will", place: "court" },
  letters_of_administration: { label: "Letters of administration", place: "court" },
};

export const SOURCES = {
  rbi: {
    name: "RBI (Settlement of Claims in respect of Deceased Customers of Banks) Directions, 2025",
    short: "RBI Directions 2025",
    url: "https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=12901&Mode=0",
  },
  sebi: {
    name: "SEBI circular of 23 July 2026 on transmission of securities, HO/38/13/11(14)2026-MIRSD-POD/I/17111/2026",
    short: "SEBI circular, 23 July 2026",
    url: "https://taxguru.in/sebi/sebi-simplifies-securities-transmission-framework-qtp.html",
  },
  irdai: {
    name: "IRDAI Master Circular on Protection of Policyholders' Interests, 5 September 2024",
    short: "IRDAI Master Circular 2024",
    url: "https://elpee.co.in/irdai-master-circular-on-protection-of-policyholders-interest-2024/",
  },
};

// Up to these amounts a claim without a nominee needs no court or revenue paper.
export const LIMITS = {
  bank: 15 * LAKH,
  coop: 5 * LAKH,
  fund_statement: { quick: 10000, simplified: 10 * LAKH },
  demat: { quick: 30000, simplified: 30 * LAKH },
};

/** RBI's Bank Rate since its policy of 4 December 2026. */
export const BANK_RATE = { percent: 6.25, from: "2026-12-04" };

const COURT = ["succession_certificate", "probate", "letters_of_administration"];

const RBI_NOMINEE = "The bank \"shall not insist on\" this from a nominee or survivor, whatever the amount.";
const RBI_SURETY = "The bank may not take a third-party surety bond for this claim.";
const SEBI_JOINT = "From a surviving joint holder the only paper allowed is the death certificate.";

/** Rupees the Indian way: 840000 becomes ₹8,40,000. */
export const rupees = (amount) => `₹${Math.round(amount).toLocaleString("en-IN")}`;

export const effort = (paper) => PLACES.findIndex((place) => place.id === PAPERS[paper].place);

/** The problem with a set of facts, or "" when they can be checked. */
export function factsProblem(facts) {
  if (!Object.hasOwn(KINDS, facts?.kind)) return "Say what kind of institution it is.";
  if (!PRODUCTS[facts.product]?.kinds.includes(facts.kind)) return "That product does not go with that kind of institution.";
  if (!Number.isInteger(facts.amount) || facts.amount < 1 || facts.amount > 1e11) return "Give the amount in whole rupees.";
  if (facts.limit !== undefined && !(Number.isInteger(facts.limit) && facts.limit > 0)) return "The bank's own limit must be whole rupees.";
  if (!RELATIONS.includes(facts.relation)) return "Say how the claimant is related.";
  for (const key of ["nominee", "joint", "otherHeirs", "will", "disputed"]) {
    if (typeof facts[key] !== "boolean") return `Answer yes or no: ${key}.`;
  }
  return "";
}

/**
 * The rule for one holding.
 *
 * facts: {kind, product, amount, relation, nominee, joint, otherHeirs, will, disputed, limit}
 * limit is optional: the bank's own published limit, used when it is higher than RBI's.
 * Returns {status, title, para, source, needed, oneOf, instead, barred, barAll, may,
 *   unchecked, days, clockFrom}. status is "checked", "clock" (only the deadline is
 *   checked) or "legal" (needs a lawyer; nothing is checked).
 * needed: papers the rule lists. oneOf: groups where any one paper is enough, easiest first.
 * instead: {paper: papers that do the same job with less effort}.
 */
export function ruleFor(facts) {
  const problem = factsProblem(facts);
  if (problem) throw new Error(problem);
  const { kind, product, amount, relation, nominee, joint, otherHeirs, will, disputed } = facts;
  const rule = {
    status: "checked", needed: [], oneOf: [], instead: {}, barred: {}, barAll: "", may: {},
    unchecked: ["bank_proof"],
  };

  if (kind === "insurer") {
    return {
      ...rule, status: "clock", source: "irdai", para: "",
      title: "Life policy: only the deadline is checked",
      days: 15, clockFrom: "you told the insurer (45 days if it must investigate)",
    };
  }

  const source = kind === "fund" ? "sebi" : "rbi";
  if (disputed) {
    return {
      ...rule, status: "legal", source, para: kind === "fund" ? "" : "11(b)",
      title: "The family disagrees, so the ordinary list does not apply",
      days: null, clockFrom: "",
    };
  }

  if (kind === "fund") {
    Object.assign(rule, { source, days: 21, clockFrom: "all papers were received" });
    if (joint) {
      return {
        ...rule, para: "7", title: "A joint holder survives",
        needed: ["death_certificate"], barAll: SEBI_JOINT, unchecked: [],
      };
    }
    rule.unchecked.push("id_proof");
    const base = ["transmission_form", "cml", "statement_of_account", "death_certificate"];
    if (nominee) return { ...rule, para: "4.1", title: "There is a nominee", needed: base };
    const limit = LIMITS[product];
    rule.para = "4.2";
    if (amount <= limit.quick && ["spouse", "child", "parent"].includes(relation)) {
      return {
        ...rule, title: `No nominee, ${rupees(limit.quick)} or less, close family`,
        needed: [...base, "relationship_proof"],
      };
    }
    if (amount <= limit.simplified) {
      const easier = ["indemnity", "affidavit_noc"];
      return {
        ...rule, title: `No nominee, ${rupees(limit.simplified)} or less`,
        needed: [...base, "indemnity"],
        oneOf: [["affidavit_noc", "family_settlement"]],
        instead: Object.fromEntries(COURT.map((paper) => [paper, easier])),
      };
    }
    return {
      ...rule, title: `No nominee, more than ${rupees(limit.simplified)}`,
      needed: [...base, "affidavit_noc", "indemnity"],
      oneOf: [will ? ["will_copy", "legal_heir_certificate"] : ["legal_heir_certificate"]],
      instead: Object.fromEntries(COURT.map((paper) => [paper, [will ? "will_copy" : "legal_heir_certificate", "indemnity"]])),
    };
  }

  // Banks.
  Object.assign(rule, { source, days: 15, clockFrom: "all papers were received" });
  const base = ["claim_form", "id_proof", "death_certificate"];
  if (nominee || joint) {
    return {
      ...rule, para: "9", title: nominee ? "There is a nominee" : "A joint holder survives",
      needed: base,
      barred: Object.fromEntries([...COURT, "indemnity", "surety"].map((paper) => [paper, RBI_NOMINEE])),
    };
  }
  if (will) {
    return {
      ...rule, para: "11(a)", title: "There is a will and nobody disputes it",
      needed: [...base, "will_copy"],
      oneOf: [["probate", "letters_of_administration"]],
      may: {
        indemnity: "The bank may ask for this if it acts on the will without probate.",
        noc: "The bank may ask for this if it acts on the will without probate.",
      },
      barred: { surety: RBI_SURETY },
    };
  }
  const noc = otherHeirs ? ["noc"] : [];
  const limit = Math.max(LIMITS[kind], facts.limit || 0);
  if (amount <= limit) {
    return {
      ...rule, para: "10(a)", title: `No nominee, ${rupees(limit)} or less`,
      needed: [...base, "indemnity", ...noc],
      oneOf: [["heir_declaration", "legal_heir_certificate"]],
      barred: { surety: RBI_SURETY },
    };
  }
  return {
    ...rule, para: "10(b)", title: `No nominee, more than ${rupees(limit)}`,
    needed: [...base, "indemnity", ...noc],
    oneOf: [["heir_affidavit", "legal_heir_certificate"]],
    instead: { succession_certificate: ["heir_affidavit", "indemnity", ...noc] },
    may: { surety: "Above the limit the bank may ask for a surety." },
  };
}

// The verdicts the family can act on.
export const REFUSABLE = ["barred", "not-listed"];

export const VERDICTS = {
  needed: { word: "Bring", meaning: "The rule lists this paper." },
  barred: { word: "Refuse", meaning: "The rule says they may not insist on this." },
  "not-listed": { word: "Refuse", meaning: "The rule's list does not include this." },
  choice: { word: "Swap", meaning: "An easier paper does the same job." },
  "may-ask": { word: "May ask", meaning: "The rule lets them ask for this." },
  unchecked: { word: "Not checked", meaning: "We have no verified rule for this paper." },
};

const list = (papers) => papers.map((paper) => PAPERS[paper].label.toLowerCase()).join(", ");

/**
 * Check what an institution asked for against the rule.
 *
 * Returns {rule, items: [{paper, verdict, why, instead}], missing}. missing holds papers
 * the rule lists that they did not mention, so the family is not surprised later.
 */
export function checkPapers(facts, asked) {
  const rule = ruleFor(facts);
  const papers = [...new Set(asked)];
  for (const paper of papers) {
    if (!Object.hasOwn(PAPERS, paper)) throw new Error(`Unknown paper: ${paper}`);
  }
  const items = papers.map((paper) => ({ paper, instead: [], ...verdictFor(rule, paper) }));
  const missing = rule.status !== "checked" ? [] : [
    ...rule.needed.filter((paper) => !papers.includes(paper)),
    ...rule.oneOf.filter((group) => !group.some((paper) => papers.includes(paper))
      // A court paper they asked for already covers what the group proves.
      && !papers.some((paper) => rule.instead[paper])).map((group) => group[0]),
  ];
  return { rule, items, missing };
}

function verdictFor(rule, paper) {
  if (rule.status === "legal") return { verdict: "unchecked", why: "The family disagrees about this claim. Speak to a lawyer first." };
  if (rule.status === "clock" || rule.unchecked.includes(paper)) return { verdict: "unchecked", why: VERDICTS.unchecked.meaning };
  if (rule.needed.includes(paper)) return { verdict: "needed", why: VERDICTS.needed.meaning };
  if (rule.barAll) return { verdict: "barred", why: rule.barAll };
  if (rule.barred[paper]) return { verdict: "barred", why: rule.barred[paper] };
  if (rule.instead[paper]) return { verdict: "choice", instead: rule.instead[paper], why: `You can give these instead: ${list(rule.instead[paper])}.` };
  const group = rule.oneOf.find((papers) => papers.includes(paper));
  if (group) {
    const easier = group[0];
    return effort(easier) < effort(paper)
      ? { verdict: "choice", instead: [easier], why: `You can give this instead: ${list([easier])}.` }
      : { verdict: "needed", group: group.length > 1 ? group : null, why: group.length > 1 ? `The rule asks for one of these: ${list(group)}.` : VERDICTS.needed.meaning };
  }
  if (rule.may[paper]) return { verdict: "may-ask", why: rule.may[paper] };
  return { verdict: "not-listed", why: "The rule's list for this claim does not include it." };
}

/** The papers left to bring once refusals and swaps are made. */
export function papersToBring(check) {
  const bring = new Set(check.missing);
  for (const item of check.items) {
    if (REFUSABLE.includes(item.verdict)) continue;
    for (const paper of item.verdict === "choice" ? item.instead : [item.paper]) bring.add(paper);
  }
  return [...bring].sort((a, b) => effort(a) - effort(b));
}

const DAY = 86400000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`);

/**
 * The deadline once the institution has everything it needs.
 *
 * Returns null without a date or a deadline. Interest is worked out only for banks and only
 * for dates since the Bank Rate last changed, because the rate depends on the date.
 */
export function clockFor(facts, givenOn, today) {
  const rule = ruleFor(facts);
  if (!givenOn || !rule.days) return null;
  const due = new Date(day(givenOn) + rule.days * DAY).toISOString().slice(0, 10);
  const daysLate = Math.max(0, Math.round((day(today) - day(due)) / DAY));
  const isBank = facts.kind === "bank" || facts.kind === "coop";
  const percent = BANK_RATE.percent + 4;
  return {
    days: rule.days, from: rule.clockFrom, due, daysLate,
    daysLeft: Math.max(0, Math.round((day(due) - day(today)) / DAY)),
    interest: isBank && daysLate > 0 && givenOn >= BANK_RATE.from
      ? { percent, rupees: Math.floor((facts.amount * percent * daysLate) / 36500) } : null,
    lateRule: isBank ? "If the delay is the bank's fault it owes interest at the Bank Rate plus 4% a year or more (RBI Directions, para 33)." : "",
  };
}

/** Where to complain when an institution stands by a demand the rule does not support. */
export function escalation(kind) {
  if (kind === "fund") return { name: "SEBI SCORES", url: "https://scores.sebi.gov.in", steps: "Complain to the fund house in writing first, then on SCORES." };
  if (kind === "insurer") return { name: "Bima Bharosa", url: "https://bimabharosa.irdai.gov.in", steps: "Complain to the insurer in writing first, then on Bima Bharosa." };
  return {
    name: "RBI Ombudsman", url: "https://cms.rbi.org.in",
    steps: "Complain to the bank in writing. If it does not reply in 30 days, or you are not satisfied, complain to the RBI Ombudsman within 90 days. It is free. Helpline 14448.",
  };
}

/**
 * The objection letter: every refused or swapped paper with its rule.
 * ownPage(papers) can add a line from the institution's own website.
 * Returns "" when there is nothing to object to.
 */
export function letterFor({ facts, asked, institution, claimant, deceased, date, ownPage = () => "" }) {
  const check = checkPapers(facts, asked);
  const refused = check.items.filter((item) => REFUSABLE.includes(item.verdict));
  const swapped = check.items.filter((item) => item.verdict === "choice");
  if (!refused.length && !swapped.length) return "";
  const { rule } = check;
  const source = SOURCES[rule.source];
  const para = rule.para ? `, paragraph ${rule.para}` : "";
  const lines = [
    `To: The Manager, ${institution}`,
    `Date: ${date}`,
    `Subject: Claim on the ${PRODUCTS[facts.product].label} of the late ${deceased || "[name]"}`,
    "",
    `I am the ${facts.relation === "other" ? "claimant" : facts.relation} of the late ${deceased || "[name]"}. The amount is ${rupees(facts.amount)}. This claim falls under ${source.name}${para}: ${rule.title.charAt(0).toLowerCase()}${rule.title.slice(1)}.`,
  ];
  if (refused.length) {
    lines.push("", "Please withdraw your request for:");
    for (const item of refused) lines.push(`- ${PAPERS[item.paper].label}. ${item.why}`);
  }
  const backing = ownPage(refused.map((item) => item.paper));
  if (backing) lines.push("", backing);
  if (swapped.length) {
    lines.push("", "I will give an easier paper that the rule accepts:");
    for (const item of swapped) lines.push(`- In place of the ${PAPERS[item.paper].label.toLowerCase()}: ${list(item.instead)}.`);
  }
  lines.push("", "I will bring:");
  for (const paper of papersToBring(check)) lines.push(`- ${PAPERS[paper].label}`);
  lines.push(
    "", `Please confirm in writing. If you still need any paper above, name the rule that requires it.${rule.days ? ` The rule gives you ${rule.days} calendar days to settle once you have the papers.` : ""}`,
    "", claimant || "[your name]",
  );
  return lines.join("\n");
}
