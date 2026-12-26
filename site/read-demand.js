// Turns what a branch wrote or said into papers this site can check: English, Hindi or both
// mixed. No AI and nothing leaves the page. The family sees the ticks before anything is saved.
// shortcut: fixed phrases, so an unusual wording is missed. Add the phrase when one turns up.

// Written without the Hindi dot (nukta), which people often leave out. The text loses it too.
const PHRASES = {
  claim_form: /claim (application|form)|application form|दावा (फॉर्म|फार्म|प्रपत्र)|क्लेम फॉर्म/,
  transmission_form: /transmission (request )?form/,
  id_proof: /\bkyc\b|aadh?aa?r|\bpan( card)?\b|(identity|\bid|address)( and address)? proof|proof of (identity|address)|officially valid doc|\bovd\b|identity doc|pehchan|आधार|पैन कार्ड|पहचान पत्र|केवाईसी/,
  bank_proof: /cancelled cheque|bank details|account details|कैंसल चेक|रद्द चेक/,
  relationship_proof: /proof of relation|relationship proof|रिश्ते का (प्रमाण|सबूत)/,
  statement_of_account: /statement of account|account statement/,
  cml: /client master|\bcml\b/,
  original_policy: /policy (document|bond|paper)|original policy|पॉलिसी (के )?(कागज|दस्तावेज|बॉन्ड)/,
  will_copy: /copy of (the )?will\b|\bwill copy|original will\b|वसीयत/,
  death_certificate: /death certificate|mrityu praman|मृत्यु प्रमाण|डेथ सर्टिफिकेट/,
  noc: /\bnoc\b|letter of disclaimer|disclaimer letter|अनापत्ति|एनओसी/,
  heir_declaration: /declaration|घोषणा/,
  indemnity: /indemnity|क्षतिपूर्ति|इंडेमनिटी|इन्डेमनिटी/,
  affidavit: /affidavit|half?nama|शपथ ?पत्र|हलफनामा/,
  family_settlement: /family settlement|पारिवारिक समझौत/,
  surety: /\bsuret(y|ies)\b|guarantor|\bjamanat|\bzamanat|जमानत|गारंटर/,
  legal_heir_certificate: /heir(ship)? certificate|varis (praman|certificate)|वारिस (होने का )?(प्रमाण|सर्टिफिकेट)|उत्तराधिकारी प्रमाण/,
  succession_certificate: /succession certificate|उत्तराधिकार प्रमाण|सक्सेशन सर्टिफिकेट/,
  probate: /probate|प्रोबेट/,
  letters_of_administration: /letters? of administration/,
};

const NOT_BEFORE = /(\bno|\bwithout|\bbina|बिना)\s+(?!.*\b(and|or|but)\b)(\S+\s+){0,3}$/;
// "shall not insist on A, B or C, or seek D": one "not" for a whole list.
const NOT_LISTED = /(\bnot (to )?(insist|ask|seek|obtain|require)\b|desist from).*?(?=\bbut\b|$)/g;
const NOT_AFTER = /^[^,]{0,45}(\bnot\b|\bnahin?\b|नहीं)/;

/** The papers a text asks for. kind decides what a plain "affidavit" means. */
export function readDemand(text, kind = "bank") {
  const plain = String(text).slice(0, 5000).normalize("NFD").replace(/\u093c/g, "").normalize("NFC").toLowerCase()
    .replace(/no[- ]objection( (letter|certificate))?/g, "noc").replace(/\s*\n\s*/g, "\n");
  const found = new Set();
  const sentences = plain.split(/[\n;•|]|[.।](?=\s)/).map((sentence) => sentence.replace(NOT_LISTED, ""));
  for (const clause of sentences.flatMap((sentence) => sentence.split(/,(?!\d)/))) {
    for (const [paper, phrase] of Object.entries(PHRASES)) {
      const match = phrase.exec(clause);
      if (!match) continue;
      if (NOT_BEFORE.test(clause.slice(0, match.index)) || NOT_AFTER.test(clause.slice(match.index + match[0].length))) continue;
      found.add(paper !== "affidavit" ? paper : kind === "fund" ? "affidavit_noc" : "heir_affidavit");
    }
  }
  return [...found];
}
