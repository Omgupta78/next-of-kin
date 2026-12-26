// What real banks publish about claims after a death, read from their own public pages.
// Only pages we read in full are here. This site is not connected to any of these banks.
import { PAPERS, rupees } from "./rules.js";

export const PUBLISHED_READ_ON = "2026-12-27";

// limit: up to this amount, in rupees, the bank says it settles a claim without a nominee
// with no court paper and no third-party surety. RBI lets a bank set a higher limit than its own.
export const BANKS = {
  sbi: {
    name: "State Bank of India", short: "SBI", limit: 1500000, updated: "2026-01-05",
    url: "https://sbi.bank.in/web/personal-banking/information-services/deceased-settlement",
    older: { url: "https://sbi.bank.in/web/faq-s/faq-deceased-accounts", updated: "2023-08-11", suretyAbove: 500000 },
  },
  icici: { name: "ICICI Bank", short: "ICICI", limit: 20000000, updated: "", url: "https://www.icici.bank.in/deceased-claim-policy-and-forms" },
  pnb: { name: "Punjab National Bank", short: "PNB", limit: 1500000, updated: "", url: "https://www.pnb.bank.in/Deceased-Claim-cases.html" },
  union: { name: "Union Bank of India", short: "Union", limit: 1500000, updated: "", edition: "2026-27", url: "https://www.unionbankofindia.bank.in/pdf/Death-Claim-2026-27.pdf" },
  uco: { name: "UCO Bank", short: "UCO", limit: 1500000, updated: "", edition: "2025-27", url: "https://www.uco.bank.in/documents/d/guest/deceased-claim-policy-revised-2025_27_v5-1" },
};

// None of these is on the list any of these banks publishes for a nominee.
const NOT_FOR_NOMINEE = ["indemnity", "surety", "succession_certificate", "probate", "letters_of_administration", "legal_heir_certificate"];

/** One sentence for the letter when the bank's own page backs the family, or "". */
export function ownPageLine(bankId, facts, refused) {
  const bank = BANKS[bankId];
  if (!bank || facts.will || facts.disputed) return "";
  if (facts.nominee) {
    const named = refused.filter((paper) => NOT_FOR_NOMINEE.includes(paper)).map((paper) => PAPERS[paper].label.toLowerCase());
    return named.length ? `Your own published list for a nominee does not include: ${named.join(", ")}. See ${bank.url}` : "";
  }
  return !facts.joint && refused.includes("surety") && facts.amount <= bank.limit
    ? `Your own website asks for no third-party surety on claims up to ${rupees(bank.limit)}: ${bank.url}` : "";
}
