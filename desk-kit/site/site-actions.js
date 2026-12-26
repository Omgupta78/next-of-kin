// What the assistant can do on this desk's own page.
import { DESK } from "./desk.js";
import { page } from "./page.js";
import { FACT_SCHEMA, FACTS } from "./protocol.js";
import { PAPERS } from "./rules.js";

export function registerActions(actions) {
  actions.register({
    name: "get_claim_papers",
    description: `Give the papers ${DESK.name} asks for on one claim, and show them on the page. Call it once you know every fact. Changes nothing for real.`,
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, required: FACTS, properties: { ...FACT_SCHEMA, product: { ...FACT_SCHEMA.product, enum: DESK.products } } },
    execute(args) {
      const reply = page.show(args);
      return reply.ok ? { ...reply, papers: reply.papers.map(({ paper, note }) => ({ paper, label: PAPERS[paper].label, note })) } : reply;
    },
  });
}
