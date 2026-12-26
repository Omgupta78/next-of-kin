// The window where a family hands in an objection and, in this demo, the clerk answers it.
// It opens on the desk's own site. A real desk would send the letter to its server and
// answer later.
import { DESK, FAMILY_ORIGIN } from "../desk.js";
import { afterWithdrawal, answer } from "../desk-rules.js";
import { letterKey, replyKey } from "../protocol.js";
import { PAPERS, REFUSABLE, SOURCES, checkPapers } from "../rules.js";

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export function objectionAction() {
  return {
    name: "hand_in_objection",
    description: `Open ${DESK.name}'s objection window, where the family reads their letter and hands it in. The letter arrives as private context, so this takes no input. Returns once the desk has answered or the family has cancelled.`,
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: [FAMILY_ORIGIN],
    confirmsInWindow: true,
    slyData: { reads: [letterKey(DESK.id)], writes: [replyKey(DESK.id)] },
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: start,
  };
}

/** Check the letter here too: the desk does not trust the caller's own check. */
export function objectionProblem(letter) {
  const reply = answer(DESK, letter?.facts || {});
  if (!reply.ok || typeof letter.text !== "string" || !letter.text || letter.text.length > 8000) return "No letter came with this request.";
  const asked = reply.papers.map((item) => item.paper);
  const items = checkPapers({ kind: DESK.kind, ...reply.facts }, asked).items;
  return items.some((item) => item.verdict === "choice" || REFUSABLE.includes(item.verdict)) ? "" : "Our list for this claim has nothing the rule does not support.";
}

function start(_args, context) {
  const letter = context?.slyData?.[letterKey(DESK.id)];
  const problem = objectionProblem(letter);
  if (problem) return { ok: false, reason: problem };
  return new Promise((resolve) => showFamily(letter, resolve));
}

function draw(...children) {
  let main = document.querySelector("main");
  if (!main) {
    document.title = `Objection to ${DESK.name}`;
    document.documentElement.lang = "en";
    document.body.style.setProperty("--desk", DESK.color);
    for (const file of ["../fonts/font.css", "../desk.css"]) {
      document.head.append(element("link", { rel: "stylesheet", href: new URL(file, import.meta.url).href }));
    }
    main = element("main", { className: "window" });
    document.body.append(
      element("p", { className: "fiction", textContent: `${DESK.name} is not a real institution. This is a demo.` }),
      element("header", { className: "band" }, element("p", { className: "name", textContent: DESK.name })),
      main,
    );
  }
  main.replaceChildren(...children);
  const heading = main.querySelector("h1");
  heading.tabIndex = -1;
  heading.focus();
}

const actions = (...buttons) => element("div", { className: "actions" }, ...buttons.map(([textContent, onclick, className = ""]) => (
  element("button", { type: "button", textContent, onclick, className })
)));

function showFamily(letter, resolve) {
  draw(
    element("p", { className: "role", textContent: "You are the family" }),
    element("h1", { textContent: "Hand in this objection?" }),
    element("p", { textContent: "Read the letter. The claims desk gets it when you hand it in." }),
    element("pre", { className: "letter", textContent: letter.text, tabIndex: 0 }),
    actions(
      ["Hand it in", () => showClerk(letter, resolve)],
      ["Cancel", () => resolve({ ok: false, reason: "The family cancelled. Nothing was handed in." }), "secondary"],
    ),
  );
}

function showClerk(letter, resolve) {
  const reply = answer(DESK, letter.facts);
  const asked = reply.papers.map((item) => item.paper);
  const { rule, items } = checkPapers({ kind: DESK.kind, ...reply.facts }, asked);
  const finish = (objection, papers) => {
    const words = objection === "withdrawn" ? "The desk withdrew the demands." : "The desk stood by its demands.";
    draw(element("h1", { textContent: words }), element("p", { textContent: "This window closes now. Next of Kin shows the answer." }));
    resolve({
      ok: true, outcome: objection, papers: papers.map((item) => item.paper),
      sly_data: { [replyKey(DESK.id)]: { ok: true, facts: reply.facts, papers, objection } },
    });
  };
  draw(
    element("p", { className: "role clerk", textContent: `Demo: you are now the claims clerk at ${DESK.name}` }),
    element("h1", { textContent: "A family objects to our list" }),
    element("p", { textContent: `This desk runs the same open rules as the family. ${SOURCES[rule.source].short}${rule.para ? `, paragraph ${rule.para}` : ""} says:` }),
    element("ul", { className: "why" }, ...items.filter((item) => item.verdict === "choice" || REFUSABLE.includes(item.verdict)).map((item) => (
      element("li", {}, element("strong", { textContent: PAPERS[item.paper].label }), `. ${item.verdict === "choice"
        ? `The rule accepts something easier: ${item.instead.map((paper) => PAPERS[paper].label.toLowerCase()).join(", ")}.` : item.why}`)
    ))),
    element("p", { textContent: "What does the clerk do?" }),
    actions(
      ["Withdraw the demands", () => finish("withdrawn", afterWithdrawal(DESK, reply.facts, asked))],
      ["Stand by them", () => finish("stood_by", reply.papers), "secondary"],
    ),
  );
}
