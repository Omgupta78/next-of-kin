// The rule check as a tool. The page and the bridge both register it.
import { FACT_SCHEMA, FACTS } from "./protocol.js";
import { BANKS } from "./published.js";
import { KINDS, PAPERS, SOURCES, checkPapers, factsProblem, papersToBring, RULES_READ_ON } from "./rules.js";

export const checkAction = {
  name: "check_papers",
  description: "Check which papers an Indian bank, mutual fund or insurer may ask a family for after a death. Give the claim's facts and the papers they asked for. Returns a verdict for each paper with the rule, and what the rule itself lists. Use it for a question about a claim that is not in the case. Changes nothing.",
  effect: "read",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["kind", ...FACTS, "papers"],
    properties: {
      kind: { type: "string", enum: Object.keys(KINDS), description: "bank, coop (co-operative bank), fund (mutual fund or shares) or insurer." },
      ...FACT_SCHEMA,
      bank: { type: "string", enum: Object.keys(BANKS), description: `Only if it is one of these, to use the bank's own published limit: ${Object.entries(BANKS).map(([id, bank]) => `${id} is ${bank.name}`).join(", ")}.` },
      papers: { type: "array", maxItems: 21, items: { type: "string", enum: Object.keys(PAPERS) }, description: "What they asked for. Empty to see only the rule's list." },
    },
  },
  execute({ papers, bank, ...facts }) {
    if (bank) Object.assign(facts, { kind: "bank", limit: BANKS[bank].limit });
    const problem = factsProblem(facts);
    if (problem) return { ok: false, reason: problem };
    const check = checkPapers(facts, papers);
    const source = SOURCES[check.rule.source];
    return {
      ok: true,
      rule: { title: check.rule.title, source: source.name, paragraph: check.rule.para, link: source.url, checked: check.rule.status, readOn: RULES_READ_ON },
      papers: check.items.map(({ paper, verdict, why }) => ({ paper, label: PAPERS[paper].label, verdict, why })),
      bring: papersToBring(check).map((paper) => PAPERS[paper].label),
      ...(bank ? { bankPage: BANKS[bank].url } : {}),
      settleWithinDays: check.rule.days,
      note: "Information from the published rule, not legal advice.",
    };
  },
};
