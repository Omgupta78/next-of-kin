import assert from "node:assert/strict";
import test from "node:test";
import { BANKS } from "../site/published.js";
import { readDemand } from "../site/read-demand.js";
import { Case } from "../site/case.js";
import { LIMITS, checkPapers } from "../site/rules.js";
import { checkAction } from "../site/check-action.js";

const facts = (more) => ({ kind: "bank", product: "savings", amount: 840000, relation: "spouse", nominee: false, joint: false, otherHeirs: true, will: false, disputed: false, ...more });
const verdict = (more, paper) => checkPapers(facts(more), [paper]).items[0].verdict;
const own = () => {
  const kase = new Case(["nilgai", "chinkara", "hornbill", "palash"].map((id) => ({ id, name: id, kind: id === "hornbill" ? "insurer" : id === "palash" ? "fund" : "bank" })));
  kase.startOwn();
  return kase;
};

test("a bank's own limit counts only when it is higher than RBI's", () => {
  assert.equal(verdict({ amount: 4000000 }, "surety"), "may-ask");
  assert.equal(verdict({ amount: 4000000, limit: BANKS.icici.limit }, "surety"), "barred");
  assert.equal(verdict({ limit: 500000 }, "surety"), "barred");
  for (const bank of Object.values(BANKS)) assert.ok(bank.limit >= LIMITS.bank && /^https:/.test(bank.url), bank.name);
});

test("the letter quotes the bank's own page only when that page backs the family", () => {
  const letter = (holding, papers) => {
    const kase = own();
    const { id } = kase.setHolding({ bank: "sbi", product: "savings", amount: 840000, ...holding });
    kase.recordDemand(id, papers);
    return kase.letter(kase.find(id));
  };
  assert.match(letter({}, ["surety"]), /To: The Manager, State Bank of India[\s\S]*Your own website asks for no third-party surety on claims up to ₹15,00,000: https:\/\/sbi/);
  assert.match(letter({ nominee: true }, ["indemnity"]), /Your own published list for a nominee does not include: indemnity bond\. See https/);
  assert.doesNotMatch(letter({ nominee: true }, ["noc"]), /Your own/, "some banks do ask a nominee for this one");
  assert.doesNotMatch(letter({}, ["succession_certificate"]), /Your own/);
});

test("an unknown bank is refused, and the bank's limit never goes to a desk", () => {
  const kase = own();
  assert.equal(kase.setHolding({ bank: "constructor", product: "savings", amount: 5 }).ok, false);
  const { id } = kase.setHolding({ bank: "icici", product: "savings", amount: 4000000 });
  assert.equal(kase.packet(kase.find(id)).facts.limit, undefined);
  const { papers, bankPage } = checkAction.execute({ ...facts({ amount: 4000000 }), bank: "icici", papers: ["surety"] });
  assert.equal(papers[0].verdict, "barred");
  assert.equal(bankPage, BANKS.icici.url);
});

const READS = [
  ["Please bring: claim form, death certificate (original), Aadhaar and PAN, and two sureties.", ["claim_form", "death_certificate", "id_proof", "surety"]],
  ["Succession certificate from court is mandatory. Indemnity bond on Rs 1,000 stamp paper.", ["succession_certificate", "indemnity"]],
  ["KYC, NOC from other heirs, legal heir certificate. No surety is needed.", ["id_proof", "noc", "legal_heir_certificate"]],
  ["No-objection letter from all heirs; surety not required up to 15 lakh", ["noc"]],
  ["Probate of the will or letter of administration", ["probate", "letters_of_administration"]],
  ["मृत्यु प्रमाण पत्र, आधार कार्ड, वारिस प्रमाण पत्र और दो ज़मानतदार लाइए", ["death_certificate", "id_proof", "legal_heir_certificate", "surety"]],
  ["उत्तराधिकार प्रमाण पत्र कोर्ट से लाना होगा। शपथ पत्र भी।", ["succession_certificate", "heir_affidavit"]],
  ["ज़मानत की ज़रूरत नहीं है, सिर्फ़ मृत्यु प्रमाण पत्र", ["death_certificate"]],
  ["Death certificate aur jamanatdar chahiye, affidavit nahi chahiye", ["death_certificate", "surety"]],
  ["We do not insist on a succession certificate, probate, or any indemnity from a nominee. Bring KYC.", ["id_proof"]],
  ["Aadhaar, claim form. We do not ask for surety, but bring the death certificate", ["id_proof", "claim_form", "death_certificate"]],
  ["Claim form, KYC, surety not required", ["claim_form", "id_proof"]],
  ["Come tomorrow with your brother.", []],
];
for (const [said, papers] of READS) {
  test(`reads: ${said.slice(0, 50)}`, () => assert.deepEqual(readDemand(said).sort(), [...papers].sort()));
}
test("a fund's affidavit is the affidavit with no-objection, and huge text is cut", () => {
  assert.deepEqual(readDemand("affidavit", "fund"), ["affidavit_noc"]);
  assert.deepEqual(readDemand("x ".repeat(200000)), []);
});
