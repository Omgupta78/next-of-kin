// Tells an institution which papers on its own list the regulator's rule does not support.
//   node check-desk.mjs desks/nilgai.json
// Ends with 1 when it finds one, so it can run in a build.
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PAPERS } from "./site/rules.js";

if (!process.argv[2]) throw new Error("Usage: node check-desk.mjs desks/<name>.json");
const dir = mkdtempSync(join(tmpdir(), "desk-"));
cpSync("package.json", join(dir, "package.json"));
for (const path of ["site/rules.js", "site/protocol.js", "desk-kit/desk-rules.js"]) cpSync(path, join(dir, path.split("/")[1]));
const { deskProblems, overAsks } = await import(pathToFileURL(join(dir, "desk-rules.js")));

const desk = JSON.parse(readFileSync(process.argv[2], "utf8"));
const problems = deskProblems(desk);
for (const problem of problems) console.log(`Fix the file: ${problem}`);
if (!problems.length) {
  const found = overAsks(desk);
  for (const { paper, case: when, why } of found) console.log(`${PAPERS[paper].label}\n  When: ${when}\n  Why:  ${why}`);
  console.log(desk.kind === "insurer" ? "No verified paper rules for insurers, so nothing was checked." : `${desk.name}: ${found.length} demand${found.length === 1 ? "" : "s"} the rule does not support.`);
  if (found.length) process.exitCode = 1;
} else process.exitCode = 1;
