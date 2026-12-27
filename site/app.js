// The family's page. It draws the case and sends changes to it; the rules live elsewhere.
import { Case } from "./case.js";
import { DESKS } from "./config.js";
import { askDesk, handIn } from "./ask.js";
import { confirmDialog } from "./assistant.js";
import { lang, setLang, t } from "./i18n.js";
import { pickFacts, questionFor } from "./protocol.js";
import { BANKS, PUBLISHED_READ_ON } from "./published.js";
import { readDemand } from "./read-demand.js";
import {
  KINDS, PAPERS, PLACES, PRODUCTS, REFUSABLE, RELATIONS, RULES_READ_ON, SOURCES, VERDICTS, effort, escalation, papersToBring, rupees,
} from "./rules.js";

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** The case on this page. The assistant's tools use the same one. */
export const kase = new Case(DESKS, storage);

const $ = (selector) => document.querySelector(selector);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== ""));
  return node;
};
const button = (textContent, onclick, className = "") => el("button", { type: "button", textContent, onclick, className });
const deskOf = (holding) => DESKS.find((desk) => desk.id === holding.desk);
const count = (n, one, many = `${one}s`) => t(`{n} ${n === 1 ? one : many}`, { n });
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
const word = (n) => (lang === "en" && WORDS[n]) || String(n);
const longDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });
const join = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")}${t(" and ")}${items.at(-1)}`);
// Labels sit mid-sentence in lower case, but KYC and ID stay as they are.
const label = (paper) => t(PAPERS[paper].label);
const inline = (paper) => (lang === "en" ? PAPERS[paper].label.toLowerCase() : label(paper));
const list = (papers) => papers.map(inline).join(", ");
const sourceName = (rule) => `${t(SOURCES[rule.source].short)}${rule.para ? t(", paragraph {para}", { para: rule.para }) : ""}`;
const outside = (href, text) => el("a", { href, target: "_blank", rel: "noopener", textContent: text });

function whyText(item) {
  if (item.verdict === "choice") return t(item.instead.length > 1 ? "You can give these instead: {papers}." : "You can give this instead: {papers}.", { papers: list(item.instead) });
  return item.group ? t("The rule asks for one of these: {papers}.", { papers: list(item.group) }) : t(item.why);
}
const asking = new Set();
const fresh = new Set();

function notice(text) {
  const box = $("#notice");
  box.textContent = text;
  box.hidden = !text;
}

// ---- the headline ----------------------------------------------------------------------

// Each trip a refusal or swap saves.
const TRIPS = { court: "no civil court", guarantor: "no guarantor", tehsil: "no tehsil office", notary: "no notary", town: "no municipal office" };

function drawHero() {
  const totals = kase.summary();
  const { sample, holdings } = kase.state;
  const desks = holdings.filter((holding) => holding.desk);
  let headline = t("After a death, every office asks for different papers. Find out which ones you can refuse.");
  let sub = sample
    ? t("Here is an example family with money in four places. Ask all four offices what they want, and see each bank and fund paper checked against the regulator's rule.")
    : t("Add each bank, fund or insurer. Then enter what they told you to bring, and see what the rule says.");
  if (totals.answered) {
    const can = totals.refuse && totals.swap ? "You can refuse {refuse} and swap {swap} for something easier."
      : totals.refuse ? "You can refuse {refuse}." : totals.swap ? "You can swap {swap} for something easier." : "All of them are on the rule's list, or outside what we check.";
    headline = `${t(totals.answered === 1 ? "{n} office asked for {papers}." : "{n} offices asked for {papers}.", { n: word(totals.answered), papers: count(totals.asked, "paper") })} ${t(can, totals)}`;
    const saved = PLACES.map((place) => place.id).reverse().filter((id) => totals.placesSaved.includes(id) && TRIPS[id]).map((id) => t(TRIPS[id]));
    const dropped = totals.dropped ? ` ${t(totals.dropped === 1 ? "One demand has been withdrawn after you objected." : "{n} demands have been withdrawn after you objected.", { n: word(totals.dropped) })}` : "";
    sub = `${saved.length ? t("That means {list}.", { list: join(saved) }) : t("No trip can be skipped yet.")}${dropped}`;
  }
  $("#headline").textContent = headline;
  $("#subline").textContent = sub;
  const ask = desks.length ? button(asking.size ? t("Asking") : totals.answered ? t("Ask them again") : desks.length === 1 ? t("Ask the office") : t("Ask all {n} offices", { n: word(desks.length).toLowerCase() }), askAll, totals.answered ? "secondary" : "") : null;
  if (ask) ask.disabled = asking.size > 0;
  $("#hero-actions").replaceChildren(...[
    ask,
    !sample ? button(t("Add an institution"), () => holdingForm(), desks.length ? "secondary" : "") : null,
    sample ? button(t("Use my own family's details"), () => startOwn(), "secondary") : button(t("Show the example again"), showSample, "secondary"),
  ].filter(Boolean));
  $("#finding").hidden = !sample || totals.answered > 0;
  drawPiles();
}

// One pile per office, topped by a question mark until it answers. A paper the family can refuse or swap is pulled out of its pile.
function drawPiles() {
  $("#piles").replaceChildren(...kase.state.holdings.slice(0, 5).map((holding) => {
    const check = kase.check(holding);
    const slips = holding.demand ? check.items.map(({ paper, verdict }) => ({ paper, verdict })) : papersToBring(check).map((paper) => ({ paper, verdict: "blank" }));
    slips.sort((a, b) => effort(b.paper) - effort(a.paper));
    const name = BANKS[holding.bank]?.short || holding.name.match(/^\S{1,3} \S+|^\S+/)[0];
    return el("div", { className: `pile${fresh.has(holding.id) ? " fresh" : ""}` },
      holding.demand ? null : el("i", { className: "slip unknown", textContent: "?" }),
      ...slips.map(({ paper, verdict }) => el("i", { className: `slip ${verdict}`, textContent: ["barred", "not-listed", "choice"].includes(verdict) ? label(paper) : "" })),
      el("b", { textContent: name }));
  }));
}

function drawFamily() {
  const { family, sample } = kase.state;
  const who = family.claimant || t("The claimant");
  const late = family.deceased ? t("the late {name}", { name: family.deceased }) : t("the person who died");
  $("#family-text").textContent = [
    sample ? t("This is an example, not a real family.") : "",
    family.relation === "other" ? t("{who} is claiming from {late}.", { who, late }) : t("{who} is claiming as the {relation} of {late}.", { who, late, relation: t(family.relation) }),
    family.otherHeirs ? t("There are other heirs.") : t("There are no other heirs."),
    family.will ? t("There is a will.") : t("There is no will."),
    family.disputed ? t("Someone in the family disputes the claim, so nothing here can be checked. Speak to a lawyer first.") : t("Nobody disputes the claim."),
  ].filter(Boolean).join(" ");
  $("#family-actions").replaceChildren(button(t("Change these facts"), familyForm, "link"));
}

// ---- the ledger ------------------------------------------------------------------------

/** What one cell says: {word, className} for a paper at one institution, or null. */
function cellFor(holding, check, bring, paper) {
  const item = check.items.find((entry) => entry.paper === paper);
  if (item) return { word: t(VERDICTS[item.verdict].word), className: item.verdict };
  if (holding.objection?.dropped.includes(paper)) return { word: t("Withdrawn"), className: "dropped" };
  if (!bring.includes(paper)) return null;
  if (!holding.demand) return { word: t("On the rule's list"), className: "listed" };
  if (check.items.some((entry) => entry.verdict === "choice" && entry.instead.includes(paper))) return { word: t("Give this instead"), className: "instead" };
  return { word: t("Also bring"), className: "also" };
}

function drawGrid() {
  const { holdings } = kase.state;
  $("#papers").hidden = $("#offices").hidden = holdings.length === 0;
  const columns = holdings.map((holding) => {
    const check = kase.check(holding);
    return { holding, check, bring: papersToBring(check) };
  });
  const head = el("tr", {}, el("th", { scope: "col", textContent: t("Paper") }), ...columns.map(({ holding }) => {
    const facts = `${rupees(holding.amount)}, ${t(holding.joint ? "joint holder" : holding.nominee ? "nominee named" : "no nominee")}`;
    return el("th", { scope: "col" }, el("strong", { textContent: holding.name }), el("small", { textContent: facts }),
      asking.has(holding.id) ? el("small", { className: "asking", textContent: t("Asking") }) : button(t("Edit"), () => holdingForm(holding), "link"));
  }));
  const body = el("tbody");
  for (const place of [...PLACES].reverse()) {
    const rows = [];
    for (const paper of Object.keys(PAPERS)) {
      if (PAPERS[paper].place !== place.id) continue;
      const cells = columns.map((column) => cellFor(column.holding, column.check, column.bring, paper));
      if (!cells.some(Boolean)) continue;
      rows.push(el("tr", {}, el("th", { scope: "row", textContent: label(paper) }), ...cells.map((cell, index) => {
        if (!cell) return el("td");
        const { holding } = columns[index];
        const open = button(cell.word, () => explain(columns[index], paper));
        open.setAttribute("aria-label", `${cell.word}. ${label(paper)}, ${holding.name}. ${t("Read why")}`);
        return el("td", { className: `${cell.className}${fresh.has(holding.id) ? " fresh" : ""}` }, open);
      })));
    }
    if (rows.length) body.append(el("tr", { className: "place" }, el("th", { colSpan: columns.length + 1, scope: "colgroup" }, t(place.label), el("small", { textContent: t(place.note) }))), ...rows);
  }
  $("#grid").replaceChildren(el("thead", {}, head), body);
  fresh.clear();
}

function explain({ holding, check }, paper) {
  const item = check.items.find((entry) => entry.paper === paper);
  const { rule } = check;
  const note = holding.demand?.papers.find((entry) => entry.paper === paper)?.note;
  let why = item ? `${whyText(item)}${item.verdict === "not-listed" ? ` ${t("Ask them which rule needs it.")}` : ""}` : "";
  if (!item) {
    why = holding.objection?.dropped.includes(paper) ? t("You objected, and they withdrew this demand.")
      : !holding.demand ? t("The rule lists this paper. We do not know yet what they will ask for.")
        : check.missing.includes(paper) ? t("They did not mention it, but the rule lists it. Bring it so they cannot send you back.") : t("The rule accepts this in place of a harder paper they asked for.");
  }
  const close = button(t("Close"), () => dialog.close());
  const dialog = showDialog(label(paper),
    el("p", { textContent: holding.name }),
    el("p", { className: rule.status === "checked" ? "rule" : "quote", textContent: why }),
    rule.status === "checked" ? el("p", { className: "quote" }, `${t(rule.title)}. `, outside(SOURCES[rule.source].url, sourceName(rule)), `${t(" (opens in a new tab)")}.`) : null,
    note ? el("p", { className: "quote", textContent: `${t("Their note")}: "${note}"` }) : null,
    el("div", { className: "actions" }, close));
}

function drawKey() {
  const rows = [["bring", t("Bring"), t("the rule lists it")], ["refuse", t("Refuse"), t("the rule does not allow it, or does not list it")], ["swap", t("Swap"), t("an easier paper does the same job")], ["", t("Not checked"), t("we have no verified rule for it")]];
  $("#key").replaceChildren(...rows.map(([className, name, meaning]) => el("div", {}, el("dt", { className, textContent: name }), el("dd", { textContent: meaning }))));
}

// ---- each office -----------------------------------------------------------------------

function drawOffices() {
  $("#office-list").replaceChildren(...kase.state.holdings.map((holding) => {
    const check = kase.check(holding);
    const { rule } = check;
    const refused = check.items.filter((item) => REFUSABLE.includes(item.verdict));
    const swapped = check.items.filter((item) => item.verdict === "choice");
    const letter = kase.letter(holding);
    const desk = deskOf(holding);
    const entry = el("article", { className: "office" }, el("h3", { textContent: holding.name }));
    const say = (textContent, className = "") => entry.append(el("p", { textContent, className }));

    if (rule.status === "legal") say(t("The family disagrees about this claim, so the ordinary list does not apply. Speak to a lawyer first."));
    else if (!holding.demand) say(desk ? t("Not asked yet.") : t("Enter what they told you to bring, and we check it."));
    else if (rule.status === "clock") say(t("They ask for {papers}. We have no verified list for life insurers, so we check only the deadline.", { papers: count(check.items.length, "paper") }));
    else if (!letter && !holding.objection) say(t("They ask for {papers}, and the rule supports all of them.", { papers: count(check.items.length, "paper") }), "good");
    else if (refused.length || swapped.length) {
      say([
        refused.length ? t("Refuse the {papers}.", { papers: join(refused.map((item) => inline(item.paper))) }) : "",
        swapped.length ? t("Swap the {papers} for an easier paper.", { papers: join(swapped.map((item) => inline(item.paper))) }) : "",
      ].filter(Boolean).join(" "));
    }
    if (holding.objection?.outcome === "withdrawn" && holding.objection.dropped.length) say(t("They withdrew {demands}. Bring the {papers} that are left.", { demands: count(holding.objection.dropped.length, "demand"), papers: count(papersToBring(check).length, "paper") }), "good");
    if (letter && rule.status === "checked") entry.append(el("p", { className: "rule" }, `${t(rule.title)}. ${sourceName(rule)}. `, refused[0] ? whyText(refused[0]) : swapped[0] ? whyText(swapped[0]) : ""));
    if (holding.bank) entry.append(bankNote(holding, check));
    if (holding.objection?.outcome === "stood_by") {
      const next = escalation(holding.kind);
      entry.append(el("p", { className: "late", textContent: t("They stood by their demands.") }), el("p", {}, `${t(next.steps)} `, outside(next.url, next.name), `${t(" (opens in a new tab)")}.`));
    }

    const clock = kase.clock(holding);
    if (clock) {
      const start = t(rule.status === "clock" ? "You sent the claim on {date}." : "You gave the papers on {date}.", { date: longDate(holding.givenOn) });
      say(clock.daysLate
        ? `${start} ${t("The {days} days ended on {date}, so they are {late} late.", { days: clock.days, date: longDate(clock.due), late: count(clock.daysLate, "day") })}`
        : `${start} ${t("They must settle by {date}.", { date: longDate(clock.due) })}`, clock.daysLate ? "late" : "");
      if (clock.interest) say(`${t(clock.lateRule)} ${t("So far that is about {amount} at {percent}%.", { amount: rupees(clock.interest.rupees), percent: clock.interest.percent })}`);
      else if (clock.daysLate && clock.lateRule) say(t(clock.lateRule));
      if (clock.daysLate && rule.status === "clock") say(`${t("The clock starts on the day you told the insurer (45 days if it must investigate).")} ${t(escalation(holding.kind).steps)}`);
    }

    if (letter) {
      const details = el("details", {}, el("summary", { textContent: t("Read the objection letter") }), lang === "hi" ? el("p", { className: "quote", textContent: t("The letter is in English, because the office must act on it.") }) : null, el("pre", { className: "letter", textContent: letter }),
        el("div", { className: "actions" }, button(t("Copy the letter"), async (event) => {
          try {
            await navigator.clipboard.writeText(letter);
            event.target.textContent = t("Copied");
          } catch {
            event.target.textContent = t("Could not copy. Select the text instead.");
          }
        }, "secondary"), button(t("Print the letter"), () => printLetter(entry, details), "secondary")));
      entry.append(details);
    }
    entry.append(el("div", { className: "actions" }, ...[
      letter && desk && holding.demand.from === "desk" ? button(holding.objection ? t("Object again") : t("Hand it to {name}", { name: holding.name }), () => object(holding, desk), holding.objection ? "secondary" : "") : null,
      button(holding.demand ? t("Change what they asked for") : t("Enter what they told me"), () => demandForm(holding), holding.demand || desk ? "secondary" : ""),
    ].filter(Boolean)));
    return entry;
  }));
}

/** What a real bank's own pages say about this claim. */
function bankNote(holding, check) {
  const bank = BANKS[holding.bank];
  const limit = rupees(bank.limit);
  const older = bank.older && check.items.some((item) => item.paper === "surety" && REFUSABLE.includes(item.verdict));
  return el("p", {}, t("The bank's own limit for a claim without court papers or a surety is {limit}.", { limit }), " ", outside(bank.url, t("See its page")), ".",
    ...(older ? [" ", t("Its website also still has an older page that asks for sureties above {amount}. If they show you that one, show them the newer page.", { amount: rupees(bank.older.suretyAbove) }), " ", outside(bank.older.url, t("See the older page")), "."] : []));
}

function drawBanks() {
  const said = (bank) => (bank.updated ? t("Updated {date}", { date: longDate(bank.updated) }) : bank.edition ? t("Policy for {years}", { years: bank.edition }) : t("No date on the page"));
  $("#bank-rows").replaceChildren(...Object.entries(BANKS).map(([id, bank]) => el("li", {},
    el("strong", { textContent: bank.name }), el("span", { className: "limit", textContent: rupees(bank.limit) }),
    el("span", {}, `${said(bank)}. `, outside(bank.url, t("See its page"))), button(t("Check a claim here"), () => useBank(id), "link"))));
  $("#banks-read").textContent = t("Read on {date}. We list only banks whose page we could read in full. This site is not connected to any of them, and a branch may still act differently.", { date: longDate(PUBLISHED_READ_ON) });
  const { older, updated } = BANKS.sbi;
  $("#two-answers").replaceChildren(...[
    [BANKS.sbi.url, updated, "On a claim of ₹8,40,000: no surety."],
    [older.url, older.updated, "On a claim of ₹8,40,000: one or two sureties."],
  ].map(([url, date, answer]) => el("li", {}, el("strong", { textContent: t(answer) }), el("span", {}, `${t("Updated {date}", { date: longDate(date) })}. `, outside(url, t("See its page"))))));
}

async function useBank(bank) {
  if (kase.state.sample && !await startOwn(false)) return;
  holdingForm(null, bank);
}

function printLetter(entry, details) {
  details.open = true;
  entry.classList.add("print");
  document.body.classList.add("printing");
  window.addEventListener("afterprint", () => {
    entry.classList.remove("print");
    document.body.classList.remove("printing");
  }, { once: true });
  window.print();
}

// ---- talking to the desks --------------------------------------------------------------

async function askAll() {
  const holdings = kase.state.holdings.filter((holding) => holding.desk);
  const sent = el("ul", { className: "sent" }, ...holdings.map((holding) => el("li", {}, el("strong", { textContent: `${holding.name} (${new URL(deskOf(holding).origin).host})` }), el("q", { textContent: questionFor(kase.facts(holding)) }))));
  const go = await confirmDialog({
    title: holdings.length === 1 ? t("Ask this office?") : t("Ask these {n} offices?", { n: word(holdings.length).toLowerCase() }),
    sentence: t("Each one gets only its own line below. No names are sent, and none of them hears about the others."),
    body: [sent],
    confirm: t("Ask them"),
    decline: t("Don't ask"),
  });
  if (!go) return;
  notice("");
  for (const holding of holdings) asking.add(holding.id);
  draw();
  const problems = [];
  await Promise.all(holdings.map(async (holding) => {
    try {
      const reply = await askDesk(deskOf(holding), pickFacts(kase.facts(holding)));
      if (reply?.ok === false) problems.push(`${holding.name}: ${reply.reason}`);
      else {
        asking.delete(holding.id);
        fresh.add(holding.id);
        const filed = kase.fileReply(holding.desk, reply);
        if (!filed.ok) problems.push(filed.reason);
      }
    } catch (error) {
      console.error(error);
      problems.push(t("{name} did not answer. Try again, or enter what they told you.", { name: holding.name }));
    } finally {
      asking.delete(holding.id);
    }
  }));
  draw();
  notice(problems.join(" "));
}

async function object(holding, desk) {
  notice("");
  try {
    const reply = await handIn(desk, kase.packet(holding));
    if (reply?.ok === false) {
      notice(reply.reason);
      return;
    }
    fresh.add(holding.id);
    const filed = kase.fileReply(desk.id, reply);
    if (!filed.ok) notice(filed.reason);
  } catch (error) {
    console.error(error);
    notice(t("{name}'s window closed before it answered. Nothing changed here.", { name: holding.name }));
  }
}

// ---- forms -----------------------------------------------------------------------------

function showDialog(title, ...children) {
  const heading = el("h2", { textContent: title, tabIndex: -1, autofocus: true });
  const dialog = el("dialog", {}, heading, ...children);
  dialog.setAttribute("aria-label", title);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** A form in a dialog. save(form) returns {ok} or {ok: false, reason}, shown in place. */
function formDialog(title, fields, save, extra = null) {
  const error = el("p", { className: "error", role: "alert", hidden: true });
  const form = el("form", {}, ...fields.filter(Boolean), error, el("div", { className: "actions" }, el("button", { textContent: t("Save") }), button(t("Cancel"), () => dialog.close(), "secondary"), extra));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = save(form);
    if (result.ok) dialog.close();
    else Object.assign(error, { textContent: t(result.reason), hidden: false });
  });
  const dialog = showDialog(title, form);
  return dialog;
}

const field = (label, control) => el("label", {}, t(label), control);
const check = (label, name, checked) => el("label", { className: "check" }, el("input", { type: "checkbox", name, checked }), t(label));
const select = (name, value, options) => {
  const control = el("select", { name }, ...options.map(([key, label]) => el("option", { value: key, textContent: t(label) })));
  control.value = value;
  return control;
};

function familyForm() {
  const { family } = kase.state;
  formDialog(t("The family"), [
    field("Name of the person who died", el("input", { name: "deceased", value: family.deceased, maxLength: 80, autocomplete: "off" })),
    field("Name of the person claiming", el("input", { name: "claimant", value: family.claimant, maxLength: 80, autocomplete: "off" })),
    el("p", { className: "quote", textContent: t("Names are used only in your letters. The assistant never gets them.") }),
    field("The person claiming is their", select("relation", family.relation, RELATIONS.map((id) => [id, id === "other" ? "other relative" : id]))),
    check("There are other legal heirs who are not claiming", "otherHeirs", family.otherHeirs),
    check("There is a will", "will", family.will),
    check("Someone in the family disputes the claim, or there is a court order", "disputed", family.disputed),
  ], ({ elements }) => kase.setFamily({
    deceased: elements.deceased.value, claimant: elements.claimant.value, relation: elements.relation.value,
    otherHeirs: elements.otherHeirs.checked, will: elements.will.checked, disputed: elements.disputed.checked,
  }));
}

function holdingForm(holding = null, startBank = "") {
  const bank = select("bank", holding?.bank || startBank, [["", "None of these"], ...Object.entries(BANKS).map(([id, entry]) => [id, entry.name])]);
  const name = el("input", { name: "name", value: holding?.name || BANKS[startBank]?.name || "", required: true, maxLength: 60, autocomplete: "off" });
  const kind = select("kind", holding?.kind || "bank", Object.entries(KINDS));
  const product = el("select", { name: "product" });
  const fill = () => {
    const options = Object.entries(PRODUCTS).filter(([, entry]) => entry.kinds.includes(kind.value));
    product.replaceChildren(...options.map(([value, entry]) => el("option", { value, textContent: t(entry.label) })));
  };
  fill();
  if (holding) product.value = holding.product;
  kind.addEventListener("change", () => {
    if (kind.value !== "bank") bank.value = "";
    fill();
  });
  bank.addEventListener("change", () => {
    if (!bank.value) return;
    name.value = BANKS[bank.value].name;
    kind.value = "bank";
    fill();
  });
  name.addEventListener("input", () => { bank.value = ""; });
  const today = new Date();
  const remove = holding ? button(t("Remove"), () => {
    kase.removeHolding(holding.id);
    dialog.close();
  }, "secondary") : null;
  const dialog = formDialog(holding ? holding.name : t("Add an institution"), [
    holding?.desk ? null : field("Is it one of these? We have read their own published rules", bank),
    field("Name", name),
    field("What it is", kind),
    field("What they hold", product),
    field("Amount in rupees, with interest", el("input", { name: "amount", type: "number", min: 1, step: 1, required: true, value: holding?.amount || "" })),
    check("The person claiming is the registered nominee", "nominee", holding?.nominee || false),
    check("The person claiming is a surviving joint holder", "joint", holding?.joint || false),
    field("Day you gave them every paper (for an insurer, the day you claimed)", el("input", { name: "givenOn", type: "date", value: holding?.givenOn || "", max: new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10) })),
  ], ({ elements }) => kase.setHolding({
    ...(holding ? { id: holding.id } : {}), name: elements.name.value, bank: bank.value, kind: elements.kind.value, product: elements.product.value,
    amount: Number(elements.amount.value), nominee: elements.nominee.checked, joint: elements.joint.checked, givenOn: elements.givenOn.value,
  }), remove);
}

function demandForm(holding) {
  const asked = kase.asked(holding);
  const papers = Object.keys(PAPERS).sort((a, b) => effort(a) - effort(b));
  const ticks = papers.map((paper) => [paper, check(PAPERS[paper].label, paper, asked.includes(paper))]);
  const found = el("p", { className: "quote", role: "status" });
  const said = el("textarea", { rows: 3, maxLength: 5000, placeholder: t("Death certificate, Aadhaar, succession certificate and two sureties") });
  said.addEventListener("input", () => {
    const read = readDemand(said.value, holding.kind);
    for (const [paper, tick] of ticks) tick.querySelector("input").checked = read.includes(paper);
    found.textContent = !said.value.trim() ? "" : read.length ? t("Found {papers}. Check the ticks below.", { papers: count(read.length, "paper") }) : t("No paper found in this text. Tick them below.");
  });
  formDialog(t("What did {name} ask for?", { name: holding.name }), [
    field("Paste their message, or type what they said. English or Hindi", said),
    el("p", { className: "quote", textContent: t("This is read on your page. It is not sent anywhere.") }), found,
    ...PLACES.map((place) => el("fieldset", {}, el("legend", { textContent: t(place.label) }), ...ticks.filter(([paper]) => PAPERS[paper].place === place.id).map(([, tick]) => tick))),
  ], ({ elements }) => kase.recordDemand(holding.id, papers.filter((paper) => elements[paper].checked)));
}

async function startOwn(askFamily = true) {
  const go = await confirmDialog({
    title: t("Start with your own family?"), sentence: t("The example goes away and you get an empty case. It stays in this browser only."),
    confirm: t("Start mine"), decline: t("Keep the example"),
  });
  if (!go) return false;
  kase.startOwn();
  notice("");
  if (askFamily) familyForm();
  return true;
}

async function showSample() {
  const go = !kase.state.holdings.length || await confirmDialog({
    title: t("Replace your case with the example?"), sentence: t("Your own case is deleted from this browser."),
    confirm: t("Delete mine and show the example"), decline: t("Keep mine"),
  });
  if (go) kase.loadSample();
}

// ---- start -----------------------------------------------------------------------------

function draw() {
  drawHero();
  drawFamily();
  drawGrid();
  drawOffices();
}

// Everything that changes only with the language.
const written = [...document.querySelectorAll("[data-t]")].map((node) => [node, node.textContent.trim()]);
function drawWords() {
  document.documentElement.lang = lang === "hi" ? "hi" : "en-IN";
  for (const [node, text] of written) node.textContent = t(text);
  const other = lang === "hi" ? ["en", "English"] : ["hi", "हिन्दी"];
  $("#language").replaceChildren(Object.assign(button(other[1], () => {
    setLang(other[0]);
    drawWords();
    $("#language button").focus();
  }, "secondary"), { lang: other[0] }));
  drawKey();
  drawBanks();
  $("#read-on").textContent = longDate(RULES_READ_ON);
  $("#sources").replaceChildren(...Object.values(SOURCES).map((source) => el("li", {}, el("a", { href: source.url, textContent: source.name }), ` (${new URL(source.url).host.replace("www.", "")})`)));
  $("#desk-links").replaceChildren(t("Visit them: "), ...DESKS.flatMap((desk, index) => [index ? ", " : "", el("a", { href: `${desk.origin}/`, textContent: desk.name })]), ".");
  draw();
}

kase.addEventListener("change", draw);
drawWords();
