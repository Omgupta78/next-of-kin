// Serves the local build: the family's site and each desk on its own address.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";

const { repo, ...origins } = JSON.parse(readFileSync("origins.json", "utf8")).local;
for (const [name, origin] of Object.entries(origins)) {
  const { hostname, port } = new URL(origin);
  spawn(process.execPath, ["vendor/agentify/scripts/serve_site.mjs", join("dist", "local", name), "--port", port, "--open-as", hostname], { stdio: "inherit" });
}
console.log(`Next of Kin: ${origins.site}/`);
