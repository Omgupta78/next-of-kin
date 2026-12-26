// The family's page as tools. Names of people are never in a tool's input or result.
import { kase } from "./app.js";
import { checkAction } from "./check-action.js";
import { DESKS } from "./config.js";
import { FACT_SCHEMA, letterKey, replyKey } from "./protocol.js";
import { BANKS } from "./published.js";
import { KINDS, PAPERS } from "./rules.js";

const none = { type: "object", additionalProperties: false, properties: {} };
const holdingId = { type: "string", maxLength: 40, description: "The holding's id from website_get_case." };
const paperList = { type: "array", minItems: 1, maxItems: 21, items: { type: "string", enum: Object.keys(PAPERS) } };
const withCase = (result) => (result.ok ? { ...result, case: kase.forAssistant() } : result);

const ACTIONS = [
  checkAction,
  {
    name: "get_case",
    description: "Read the case on the page: the family's facts, each holding, what each institution asked for, the verdict on every paper with its rule, what is left to bring, and deadlines. Call it before you answer about the case, in every turn that needs it: the family can also change the page.",
    effect: "read",
    inputSchema: none,
    execute: () => kase.forAssistant(),
  },
  {
    name: "set_family_facts",
    description: "Change facts about the family that apply to every holding. Pass only what the visitor said. It never takes names.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { relation: FACT_SCHEMA.relation, otherHeirs: FACT_SCHEMA.otherHeirs, will: FACT_SCHEMA.will, disputed: FACT_SCHEMA.disputed },
    },
    execute: (args) => withCase(kase.setFamily(args)),
  },
  {
    name: "set_holding",
    description: "Add an institution that holds the person's money, or change one. To change one, pass its id and only what changes. To add one, leave id out and give name, kind, product and amount.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: holdingId,
        name: { type: "string", minLength: 1, maxLength: 60, description: "The institution's name, never a person's." },
        bank: { type: "string", enum: Object.keys(BANKS), description: "Only if it is one of these real banks. It fills in the name and kind, and uses the bank's own published limit." },
        kind: { type: "string", enum: Object.keys(KINDS), description: "coop is a co-operative bank. fund is a mutual fund or shares." },
        product: FACT_SCHEMA.product,
        amount: FACT_SCHEMA.amount,
        nominee: FACT_SCHEMA.nominee,
        joint: FACT_SCHEMA.joint,
        givenOn: { type: "string", format: "date", description: "The day the family gave them every paper, as YYYY-MM-DD." },
      },
    },
    execute: (args) => withCase(kase.setHolding(args)),
  },
  {
    name: "record_demand",
    description: "Save the papers a real branch told the family to bring, for one holding, and check them. Use only papers the visitor named.",
    effect: "write",
    inputSchema: { type: "object", additionalProperties: false, required: ["id", "papers"], properties: { id: holdingId, papers: paperList } },
    execute: (args) => withCase(kase.recordDemand(args.id, args.papers)),
  },
  {
    name: "get_questions",
    description: "Get the exact sentence to send each institution's claims desk. Send it unchanged: it holds every fact the desk needs and no name.",
    effect: "read",
    inputSchema: none,
    execute: () => ({ questions: kase.questions() }),
  },
  {
    name: "write_objection",
    description: "Write the objection letter for one desk and put it in private context for that desk. Then send the desk the sentence in result.ask, unchanged. You do not see the letter: it holds names.",
    effect: "read",
    slyData: { reads: [], writes: DESKS.map((desk) => letterKey(desk.id)) },
    inputSchema: { type: "object", additionalProperties: false, required: ["desk"], properties: { desk: { type: "string", enum: DESKS.map((desk) => desk.id) } } },
    execute({ desk }) {
      const holding = kase.state.holdings.find((entry) => entry.desk === desk);
      if (!holding?.demand) return { ok: false, reason: "Ask this desk for its papers first." };
      const packet = kase.packet(holding);
      if (!packet.text) return { ok: false, reason: `${holding.name} asks for nothing the rule does not support, so there is nothing to object to.` };
      return { ok: true, institution: holding.name, ask: "Please open your objection window. The family's letter comes as private context.", sly_data: { [letterKey(desk)]: packet } };
    },
  },
  {
    name: "file_desk_replies",
    description: "Check the desks' replies against what was asked, put them on the page, and return the verdicts. The replies arrive as private context, so this takes no input. Call it once, after the desks have answered.",
    effect: "write",
    slyData: { reads: DESKS.map((desk) => replyKey(desk.id)), writes: [] },
    inputSchema: none,
    execute(_args, { slyData = {} } = {}) {
      const filed = [];
      const refused = [];
      for (const desk of DESKS) {
        if (!Object.hasOwn(slyData, replyKey(desk.id))) continue;
        const result = kase.fileReply(desk.id, slyData[replyKey(desk.id)]);
        if (result.ok) filed.push(kase.holdingForAssistant(kase.find(result.id)));
        else refused.push(result.reason);
      }
      if (!filed.length && !refused.length) return { ok: false, reason: "No desk has replied yet." };
      return { ok: true, filed, refused, totals: kase.summary() };
    },
  },
  {
    name: "start_own_case",
    description: "Clear everything on the page and start an empty case for the visitor's own family. The browser asks them to confirm.",
    effect: "irreversible",
    inputSchema: none,
    execute: () => withCase(kase.startOwn()),
  },
];

export function registerActions(actions) {
  for (const action of ACTIONS) actions.register(action);
}
