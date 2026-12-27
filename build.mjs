// Builds the family's site and one site per desks/*.json into dist/<where>/.
//   node build.mjs          for this computer
//   node build.mjs live     for the addresses under "live" in origins.json
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import * as rules from "./site/rules.js";
import { BANKS, PUBLISHED_READ_ON } from "./site/published.js";
import { letterKey, replyKey } from "./site/protocol.js";

const where = process.argv[2] || "local";
const origins = JSON.parse(readFileSync("origins.json", "utf8"))[where];
if (!origins) throw new Error(`origins.json has no "${where}".`);
const read = (path) => readFileSync(path, "utf8");
const desks = readdirSync("desks").filter((name) => name.endsWith(".json")).map((name) => JSON.parse(read(join("desks", name))))
  .sort((a, b) => Object.keys(origins).indexOf(a.id) - Object.keys(origins).indexOf(b.id));
const network = (desk) => `${desk.id}_claim_desk`;
const networkUrl = (desk) => `${origins[desk.id]}/${network(desk)}`;
const json = (value) => JSON.stringify(value, null, 2);

const manifest = ({ brand, name, front, description, queries, peers = [], tools, color }) => ({
  brand,
  networks: [{ name, front_man: front, hocon: `./${name}.network.json`, description, tags: ["agentified-website"], sample_queries: queries }],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: peers,
  peer_policy: { mode: "closed", deny_origins: [], note: peers.length ? "Calls only the claims desks in allowed_peers, after the visitor agrees." : "Calls no other site." },
  agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network: name, front_man: front, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
  theme: { primary: color },
  linking: { protocol: "nsdeploy-link/v1", exports: [{ network: name, front_man: front, aliases: [name, front], url: name }], imports: [], link_updates: { mode: "browser-local" } },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: tools },
});

/** A module and every file it imports, however deep. */
function modulesFrom(path, found = new Set()) {
  if (found.has(path)) return found;
  found.add(path);
  for (const [, next] of read(path).matchAll(/^(?:import|export)\s[^;]*?from "(\.[^"]+)"/gm)) modulesFrom(join(dirname(path), next), found);
  return found;
}

/** Copy a site's folder, fill in its __TOKENS__, and build its network file. */
function buildSite({ out, from, extra, files, tokens, settings, hocon }) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(from, out, { recursive: true });
  for (const [path, target] of extra) cpSync(path, join(out, target), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(out, name), text);
  cpSync("shared/assistant.js", join(out, "assistant.js"));
  cpSync("shared/assistant.css", join(out, "assistant.css"));
  cpSync("vendor/agentify/runtime", join(out, "runtime"), { recursive: true });
  const all = { ASSISTANT: read("shared/assistant-section.html").trim(), ...tokens };
  for (const file of readdirSync(out)) {
    if (!/\.(html|js|json|hocon|css)$/.test(file)) continue;
    let text = read(join(out, file));
    for (const [name, value] of Object.entries(all)) text = text.replaceAll(`__${name}__`, () => value);
    const left = text.match(/__[A-Z][A-Z_]*__/);
    if (left) throw new Error(`${file}: nothing fills ${left[0]}.`);
    writeFileSync(join(out, file), text);
  }
  writeFileSync(join(out, "agent-manifest.json"), json(settings));
  // Other origins read these files, and frame only the bridge.
  writeFileSync(join(out, "_headers"), [
    "/*", "  Access-Control-Allow-Origin: *", "  X-Content-Type-Options: nosniff", "  Referrer-Policy: strict-origin-when-cross-origin",
    "/", "  Content-Security-Policy: frame-ancestors 'self'", "/index.html", "  Content-Security-Policy: frame-ancestors 'self'", "",
  ].join("\n"));
  // The skill's build names the network after its file.
  const built = join(out, `${settings.networks[0].name}.hocon`);
  if (hocon !== `${settings.networks[0].name}.hocon`) renameSync(join(out, hocon), built);
  execFileSync(process.execPath, ["vendor/agentify/scripts/build_network.mjs", built, "--manifest", join(out, "agent-manifest.json")], { stdio: "inherit" });
  // Another site waits 10 seconds for the bridge page. Its files import each other in a
  // long chain, which is too slow on a poor connection, so the page asks for all at once.
  const bridge = join(out, "bridge");
  const modules = modulesFrom(join(bridge, "bridge-actions.js"), modulesFrom(join(out, "runtime", "action-bridge.js")));
  const page = join(bridge, "action-bridge.html");
  const early = [...modules].map((path) => `<link rel="modulepreload" href="${relative(bridge, path).replaceAll("\\", "/")}">`);
  early.push('<link rel="preload" as="fetch" crossorigin href="agent-manifest.json">');
  writeFileSync(page, read(page).replace("<script", () => `${early.join("\n    ")}\n    <script`));
}

// Desks.
const { deskProblems } = await (async () => {
  // desk-rules.js expects rules.js and protocol.js beside it, as on a built desk.
  const dir = join("dist", ".check");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const path of ["site/rules.js", "site/protocol.js", "desk-kit/desk-rules.js"]) cpSync(path, join(dir, path.split("/")[1]));
  return import(`./dist/.check/desk-rules.js`);
})();
for (const desk of desks) {
  const problems = deskProblems(desk);
  if (!origins[desk.id]) problems.push(`origins.json has no "${where}" address for it.`);
  if (problems.length) throw new Error(`desks/${desk.id}.json\n- ${problems.join("\n- ")}`);
  const sample = desk.kind === "insurer" ? "a life policy of Rs 1200000" : `a ${rules.PRODUCTS[desk.products[0]].label} of Rs 400000`;
  const queries = [
    `My husband died. He had ${sample}, and I am the nominee. What do you need?`,
    `What papers do you want for ${sample} with no nominee, no will and two other heirs? I am the widow.`,
    "Can you tell me the status of my claim?",
  ];
  const out = join("dist", where, desk.id);
  buildSite({
    out,
    from: "desk-kit/site",
    extra: [["desk-kit/desk-rules.js", "desk-rules.js"], ["site/rules.js", "rules.js"], ["site/protocol.js", "protocol.js"], ["site/fonts", "fonts"]],
    files: { "desk.js": `// Written by build.mjs from desks/${desk.id}.json.\nexport const DESK = ${json(desk)};\nexport const FAMILY_ORIGIN = ${JSON.stringify(origins.site)};\n` },
    tokens: {
      ASSISTANT_HEADING: "Ask the claims desk", ASSISTANT_INTRO: "Its agent answers families here, and answers other sites' agents too.",
      ID: desk.id, NAME: desk.name, LINE: desk.line, COLOR: desk.color, COLOR_HEX: desk.color.slice(1), NETWORK: network(desk),
      FAMILY_URL: `${origins.site}/`, QUERIES: json(queries),
      PRODUCT_LINE: `Products here: ${desk.products.join(", ")}.`,
    },
    settings: manifest({
      brand: `${desk.name} claim desk`, name: network(desk), front: "counter_clerk", queries, color: desk.color,
      description: `Ask what papers ${desk.name} wants for a claim after a death.`, tools: ["get_claim_papers", "hand_in_objection"],
    }),
    hocon: "claim_desk.hocon",
  });
}

// The family's site.
const queries = [
  "Which of these papers can I refuse, and why?",
  "Ask every desk what it wants, then tell me which trips I can skip.",
  "My father died. His bank wants a surety and a succession certificate for Rs 6 lakh in savings, with no nominee. Is that allowed?",
  "Hand in the objection to Nilgai Bank.",
  "Can you claim his provident fund for me?",
];
const everyRule = () => {
  const found = new Map();
  const yesNo = [false, true];
  for (const [product, { kinds }] of Object.entries(rules.PRODUCTS)) for (const kind of kinds)
    for (const amount of [5000, 400000, 1200000, 5000000]) for (const nominee of yesNo) for (const joint of yesNo)
      for (const will of yesNo) for (const disputed of yesNo) {
        const rule = rules.ruleFor({ kind, product, amount, relation: "spouse", nominee, joint, otherHeirs: true, will, disputed });
        const key = `${kind} ${rule.title}${will && rule.oneOf.flat().includes("will_copy")}`;
        if (!found.has(key)) found.set(key, { kind, ...rule });
      }
  return [...found.values()];
};
const site = join("dist", where, "site");
buildSite({
  out: site,
  from: "site",
  extra: [],
  files: {
    "rules.json": json({
      about: "What Indian regulators let a bank, fund house or insurer ask a family for after a death. Information, not legal advice.",
      readOn: rules.RULES_READ_ON, license: "Apache-2.0", kinds: rules.KINDS, products: rules.PRODUCTS, places: rules.PLACES,
      papers: rules.PAPERS, sources: rules.SOURCES, limitsInRupees: rules.LIMITS, rules: everyRule(),
      publishedByBanks: { readOn: PUBLISHED_READ_ON, banks: BANKS },
    }),
  },
  tokens: {
    ASSISTANT_HEADING: "Ask in your own words", ASSISTANT_INTRO: "The assistant reads this page, asks the claims desks' own agents, and explains the rule.",
    DESKS: json(desks.map(({ id, name, kind }) => ({ id, name, kind, origin: origins[id] }))),
    REPO: origins.repo, QUERIES: json(queries),
    LINK_LABELS: json(Object.fromEntries(desks.map((desk) => [networkUrl(desk), desk.name]))),
    DESK_LINES: desks.map((desk) => `${desk.id} is ${desk.name} (${network(desk)})`).join("; ") + ".",
    REPLY_KEYS: json(desks.map((desk) => replyKey(desk.id))), LETTER_KEYS: json(desks.map((desk) => letterKey(desk.id))),
    MESSENGER_TOOLS: json(["website_get_questions", "website_write_objection", "website_file_desk_replies", ...desks.map(networkUrl)]),
  },
  settings: manifest({
    brand: "Next of Kin", name: "next_of_kin", front: "family_helper", queries, color: "#1b2a4a", peers: desks.map((desk) => origins[desk.id]),
    description: "Find out which papers a bank, fund or insurer may ask your family for after a death, and object to the rest.",
    tools: ["get_case", "check_papers", "set_family_facts", "set_holding", "record_demand", "start_own_case", "get_questions", "write_objection", "file_desk_replies"],
  }),
  hocon: "next_of_kin.hocon",
});
