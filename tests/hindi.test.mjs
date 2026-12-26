import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HI } from "../site/hi.js";
import { setLang, t } from "../site/i18n.js";
import { KINDS, PAPERS, PLACES, PRODUCTS, SOURCES, VERDICTS, checkPapers, clockFor, escalation } from "../site/rules.js";

const key = (text) => text.replace(/₹\d+(,\d+)*/g, "₹");
const needed = new Set();
const need = (text) => text && needed.add(key(text));

// Every sentence written in the page's code and markup.
const app = readFileSync("site/app.js", "utf8");
for (const [, text] of app.matchAll(/(?<![=(]\s?")"((?:[^"\\\n]|\\.)*)"/g)) {
  if (/[a-z{].*[ ].*/i.test(text) && !/^(\.|#|\w+-\w|[a-z]+ [a-z-]+$)|noopener|numeric|\bbutton$/.test(text) && !/^[a-z-]+( [a-z-]+)*$/.test(text)) need(text);
}
const html = readFileSync("site/index.html", "utf8") + readFileSync("shared/assistant-section.html", "utf8");
for (const [, text] of html.matchAll(/ data-t>([^<]+)</g)) if (!text.startsWith("__")) need(text.trim());

// Every sentence the rules can produce.
for (const table of [KINDS]) Object.values(table).forEach(need);
for (const table of [PRODUCTS, PAPERS, PLACES]) for (const entry of Object.values(table)) [entry.label, entry.note].forEach(need);
for (const { short } of Object.values(SOURCES)) need(short);
for (const { word } of Object.values(VERDICTS)) need(word);
for (const [product, { kinds }] of Object.entries(PRODUCTS)) for (const kind of kinds) {
  need(escalation(kind).steps);
  for (const amount of [5000, 400000, 9000000]) for (let bits = 0; bits < 16; bits += 1) {
    const facts = { kind, product, amount, relation: "spouse", otherHeirs: true, nominee: !!(bits & 1), joint: !!(bits & 2), will: !!(bits & 4), disputed: !!(bits & 8) };
    const check = checkPapers(facts, Object.keys(PAPERS));
    need(check.rule.title);
    need(clockFor(facts, "2026-12-05", "2026-12-27")?.lateRule);
    for (const item of check.items) if (item.verdict !== "choice" && !item.group) need(item.why);
  }
}

test("every line on the page has Hindi", () => {
  assert.deepEqual([...needed].filter((text) => !HI[text]), []);
  assert.ok(needed.size > 180, `${needed.size} lines`);
});
test("every Hindi line keeps the English line's blanks and amounts", () => {
  const blanks = (text) => (text.match(/\{\w+\}|₹/g) || []).sort();
  for (const [en, hi] of Object.entries(HI)) if (!en.startsWith("Ask all")) assert.deepEqual(blanks(hi), blanks(en), en);
});
test("amounts and names are filled in, and a missing line stays English", () => {
  setLang("hi");
  assert.equal(t("No nominee, ₹15,00,000 or less"), "नॉमिनी नहीं, ₹15,00,000 या कम");
  assert.equal(t("Hand it to {name}", { name: "Nilgai ₹5" }), "Nilgai ₹5 को दें");
  assert.equal(t("Nobody wrote this one."), "Nobody wrote this one.");
  setLang("en");
});
