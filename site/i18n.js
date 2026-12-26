// English is written in the code. Hindi is looked up by the English sentence, so a missing
// line shows in English and never breaks the page. tests/hindi.test.mjs finds missing lines.
import { HI } from "./hi.js";

const KEY = "next-of-kin-language";
const saved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export let lang = "en";
if (typeof document !== "undefined") {
  const asked = new URLSearchParams(location.search).get("lang") || saved() || (navigator.language || "").slice(0, 2);
  if (asked === "hi") lang = "hi";
}

export function setLang(next) {
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice then lasts until the page closes.
  }
}

/** The sentence in the visitor's language. {names} are filled from vars; ₹ amounts are kept. */
export function t(text, vars = {}) {
  const amounts = [];
  const key = text.replace(/₹\d+(,\d+)*/g, (amount) => {
    amounts.push(amount);
    return "₹";
  });
  const line = (lang === "hi" && HI[key]) || key;
  return line.replace(/₹/g, () => amounts.shift() ?? "₹").replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "");
}
