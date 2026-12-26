import { test } from "node:test";
import assert from "node:assert/strict";
import { PAPERS, checkPapers, clockFor, factsProblem, letterFor, papersToBring, ruleFor, rupees } from "../site/rules.js";

const facts = (over = {}) => ({
  kind: "bank", product: "savings", amount: 840000, relation: "spouse",
  nominee: false, joint: false, otherHeirs: true, will: false, disputed: false, ...over,
});
const fund = (over = {}) => facts({ kind: "fund", product: "fund_statement", amount: 360000, ...over });
const verdicts = (f, papers) => Object.fromEntries(checkPapers(f, papers).items.map((i) => [i.paper, i.verdict]));

test("bank, no nominee, within the limit: court paper off the list, surety barred, heir certificate swappable", () => {
  assert.deepEqual(verdicts(facts(), ["claim_form", "indemnity", "noc", "surety", "succession_certificate", "legal_heir_certificate"]), {
    claim_form: "needed", indemnity: "needed", noc: "needed", surety: "barred",
    succession_certificate: "not-listed", legal_heir_certificate: "choice",
  });
});

test("the limit is inclusive and lower for a co-operative bank", () => {
  assert.equal(ruleFor(facts({ amount: 1500000 })).para, "10(a)");
  assert.equal(ruleFor(facts({ amount: 1500001 })).para, "10(b)");
  assert.equal(ruleFor(facts({ kind: "coop", amount: 500000 })).para, "10(a)");
  assert.equal(ruleFor(facts({ kind: "coop", amount: 500001 })).para, "10(b)");
});

test("above the limit a surety is allowed and a succession certificate has an easier route", () => {
  const check = checkPapers(facts({ amount: 2000000 }), ["surety", "succession_certificate"]);
  assert.deepEqual(check.items.map((i) => i.verdict), ["may-ask", "choice"]);
  assert.ok(papersToBring(check).includes("heir_affidavit"));
  assert.ok(!papersToBring(check).includes("succession_certificate"));
});

test("bank nominee or survivor: no bond, surety or court paper, whatever the amount", () => {
  for (const over of [{ nominee: true, amount: 90000000 }, { joint: true }]) {
    const got = verdicts(facts(over), ["indemnity", "surety", "succession_certificate", "probate", "claim_form"]);
    assert.deepEqual(got, { indemnity: "barred", surety: "barred", succession_certificate: "barred", probate: "barred", claim_form: "needed" });
  }
});

test("no other heirs means no no-objection letter", () => {
  assert.equal(verdicts(facts({ otherHeirs: false }), ["noc"]).noc, "not-listed");
});

test("an undisputed will: probate is on the list, surety is not allowed", () => {
  assert.deepEqual(verdicts(facts({ will: true }), ["probate", "surety", "indemnity"]), { probate: "needed", surety: "barred", indemnity: "may-ask" });
});

test("a dispute stops every check", () => {
  for (const f of [facts({ disputed: true }), fund({ disputed: true })]) {
    const check = checkPapers(f, ["surety", "succession_certificate"]);
    assert.equal(check.rule.status, "legal");
    assert.ok(check.items.every((i) => i.verdict === "unchecked"));
    assert.deepEqual(check.missing, []);
    assert.equal(letterFor({ facts: f, asked: ["surety"] }), "");
  }
});

test("an insurer's papers are never judged", () => {
  const f = facts({ kind: "insurer", product: "life_policy" });
  assert.ok(checkPapers(f, Object.keys(PAPERS)).items.every((i) => i.verdict === "unchecked"));
});

test("mutual fund limits", () => {
  assert.match(ruleFor(fund({ amount: 10000 })).title, /close family/);
  assert.doesNotMatch(ruleFor(fund({ amount: 10000, relation: "sibling" })).title, /close family/);
  assert.match(ruleFor(fund({ amount: 1000000 })).title, /10,00,000 or less/);
  assert.match(ruleFor(fund({ amount: 1000001 })).title, /more than/);
  assert.match(ruleFor(fund({ product: "demat", amount: 3000000 })).title, /30,00,000 or less/);
});

test("mutual fund: a surviving joint holder gives only the death certificate", () => {
  assert.deepEqual(verdicts(fund({ joint: true }), ["death_certificate", "id_proof", "indemnity"]), { death_certificate: "needed", id_proof: "barred", indemnity: "barred" });
});

test("papers they did not mention are listed", () => {
  assert.deepEqual(checkPapers(facts(), ["claim_form", "id_proof", "death_certificate"]).missing, ["indemnity", "noc", "heir_declaration"]);
});

test("every fact combination gives a rule whose papers all exist", () => {
  const yesNo = [true, false];
  for (const [kind, product] of [["bank", "savings"], ["coop", "fixed_deposit"], ["fund", "demat"], ["fund", "fund_statement"], ["insurer", "life_policy"]])
    for (const amount of [1, 10001, 600000, 99000000]) for (const nominee of yesNo) for (const joint of yesNo)
      for (const otherHeirs of yesNo) for (const will of yesNo) for (const disputed of yesNo) {
        const f = facts({ kind, product, amount, nominee, joint, otherHeirs, will, disputed });
        const { rule, items } = checkPapers(f, Object.keys(PAPERS));
        for (const p of [...rule.needed, ...rule.oneOf.flat(), ...Object.values(rule.instead).flat(), ...Object.keys(rule.barred), ...Object.keys(rule.may)]) assert.ok(PAPERS[p], p);
        assert.equal(items.length, Object.keys(PAPERS).length);
        assert.ok(items.every((i) => i.why));
      }
});

test("clock: 15 days, then interest at 10.25%", () => {
  assert.equal(clockFor(facts(), "", "2026-12-27"), null);
  const onTime = clockFor(facts(), "2026-12-20", "2026-12-27");
  assert.deepEqual([onTime.due, onTime.daysLeft, onTime.daysLate, onTime.interest], ["2027-01-04", 8, 0, null]);
  const late = clockFor(facts({ amount: 365000 }), "2026-12-05", "2026-12-30");
  assert.deepEqual([late.due, late.daysLate], ["2026-12-20", 10]);
  assert.deepEqual(late.interest, { percent: 10.25, rupees: 1025 });
  assert.equal(clockFor(facts(), "2026-11-01", "2026-12-27").interest, null, "the rate before 4 December is not known here");
  assert.equal(clockFor(fund(), "2026-12-01", "2026-12-27").days, 21);
});

test("the letter names each refused paper, its rule and the easier paper", () => {
  const letter = letterFor({ facts: facts(), asked: ["claim_form", "surety", "succession_certificate", "legal_heir_certificate"], institution: "Nilgai Bank", claimant: "Meera", deceased: "Anand", date: "27 December 2026" });
  for (const text of ["Nilgai Bank", "Third-party surety", "Succession certificate", "paragraph 10(a)", "declaration by someone who knows the family", "late Anand", "15 calendar days"]) assert.ok(letter.includes(text), text);
  assert.doesNotMatch(letter, /[Aa]sk them|You can/, "the letter speaks to the bank, not to the family");
  assert.equal(letterFor({ facts: facts(), asked: ["claim_form"] }), "");
});

test("bad facts are refused", () => {
  assert.equal(factsProblem(facts()), "");
  for (const over of [{ kind: "toString" }, { product: "life_policy" }, { amount: 1.5 }, { amount: 0 }, { relation: "x" }, { will: "no" }]) assert.ok(factsProblem(facts(over)));
  assert.throws(() => checkPapers(facts(), ["constructor"]), /Unknown paper/);
  assert.equal(rupees(840000), "₹8,40,000");
});
