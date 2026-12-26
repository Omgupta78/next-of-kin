// What this desk shares with other sites' agents: one read for anyone, and one write for
// the family's site. Each runs on this desk's own origin.
import { DESK } from "../desk.js";
import { answer } from "../desk-rules.js";
import { FACT_SCHEMA, FACTS, replyKey } from "../protocol.js";
import { objectionAction } from "./objection-window.js";

export function registerActions(actions) {
  actions.register({
    name: "get_claim_papers",
    description: `Give the papers ${DESK.name} asks for on one claim. Pass every fact exactly as the caller stated it.`,
    effect: "read",
    availability: "bridge",
    // The list is public: a person can read it on the page. So any site may ask.
    callerOrigins: ["*"],
    slyData: { reads: [], writes: [replyKey(DESK.id)] },
    inputSchema: { type: "object", additionalProperties: false, required: FACTS, properties: { ...FACT_SCHEMA, product: { ...FACT_SCHEMA.product, enum: DESK.products } } },
    execute(args) {
      const reply = answer(DESK, args);
      if (!reply.ok) return reply;
      // The model gets the names of the papers. The full reply, with the desk's own notes,
      // travels as private context, so no model can change it or be steered by it.
      return { ok: true, papers: reply.papers.map((item) => item.paper), sly_data: { [replyKey(DESK.id)]: reply } };
    },
  });
  actions.register(objectionAction());
}
