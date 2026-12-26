// The desk's own page: the same list its agent gives, for a person to read.
import { DESK } from "./desk.js";
import { answer } from "./desk-rules.js";
import { PAPERS, PRODUCTS, RELATIONS } from "./rules.js";

const CHECKS = {
  nominee: "The claimant is the registered nominee",
  joint: "The claimant is a surviving joint holder",
  otherHeirs: "There are other legal heirs",
  will: "There is a will",
  disputed: "Someone in the family disputes the claim",
};

/** The form's facts. The assistant changes them through the same object. */
export const page = {
  facts: { product: DESK.products[0], amount: 500000, relation: "spouse", nominee: false, joint: false, otherHeirs: true, will: false, disputed: false },
  show(facts) {
    const reply = answer(DESK, facts);
    if (!reply.ok) return reply;
    page.facts = reply.facts;
    render(reply);
    return reply;
  },
};

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function render(reply) {
  const form = document.querySelector("#facts");
  for (const [name, value] of Object.entries(reply.facts)) {
    const field = form.elements[name];
    if (field.type === "checkbox") field.checked = value;
    else field.value = value;
  }
  document.querySelector("#papers").replaceChildren(...reply.papers.map(({ paper, note }) => (
    element("li", {}, PAPERS[paper].label, ...(note ? [element("small", { textContent: note })] : []))
  )));
}

function build() {
  const form = document.querySelector("#facts");
  const options = (names, label) => names.map((value) => element("option", { value, textContent: label(value) }));
  form.append(
    element("label", {}, "What is held", element("select", { name: "product" }, ...options(DESK.products, (id) => PRODUCTS[id].label))),
    element("label", {}, "Amount in rupees", element("input", { name: "amount", type: "number", min: 1, step: 1, required: true })),
    element("label", {}, "The claimant is the", element("select", { name: "relation" }, ...options(RELATIONS, (id) => (id === "other" ? "other relative" : id)))),
    ...Object.entries(CHECKS).map(([name, label]) => element("label", { className: "check" }, element("input", { name, type: "checkbox" }), label)),
  );
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("change", () => {
    if (!form.reportValidity()) return;
    const facts = {};
    for (const name of Object.keys(page.facts)) {
      const field = form.elements[name];
      facts[name] = field.type === "checkbox" ? field.checked : name === "amount" ? Number(field.value) : field.value;
    }
    page.show(facts);
  });
  page.show(page.facts);
}

if (typeof document !== "undefined") build();
