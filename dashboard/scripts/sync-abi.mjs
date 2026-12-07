// Copies the TrafficLedger ABI from the Foundry build output into the dashboard
// and extracts the names of `enum Status` from the Solidity source, because the
// ABI only knows the enum as uint8 and does not contain its member names.
//
//   npm run abi                 -> fails if the build output is missing
//   node sync-abi.mjs --if-present -> keeps the existing copy if it is missing
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const artifact = join(repo, "out/TrafficLedger.sol/TrafficLedger.json");
const source = join(repo, "src/TrafficLedger.sol");
const outDir = join(here, "../src/generated");
const abiOut = join(outDir, "TrafficLedger.abi.json");
const statusOut = join(outDir, "statuses.json");
const optional = process.argv.includes("--if-present");

function writeIfChanged(file, content) {
  if (existsSync(file) && readFileSync(file, "utf8") === content) return false;
  writeFileSync(file, content);
  return true;
}

mkdirSync(outDir, { recursive: true });

if (!existsSync(artifact)) {
  if (optional && existsSync(abiOut)) {
    console.warn(`[abi] ${artifact} not found, keeping existing copy (run \`forge build\` to refresh)`);
    process.exit(0);
  }
  console.error(`[abi] ${artifact} not found. Run \`forge build\` in the repository root first.`);
  process.exit(1);
}

const { abi } = JSON.parse(readFileSync(artifact, "utf8"));
const abiChanged = writeIfChanged(abiOut, JSON.stringify(abi, null, 2) + "\n");

let statuses = [];
if (existsSync(source)) {
  const sol = readFileSync(source, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const match = sol.match(/enum\s+Status\s*\{([^}]*)\}/);
  if (match) statuses = match[1].split(",").map((s) => s.trim()).filter(Boolean);
}
if (statuses.length === 0) console.warn("[abi] could not find `enum Status` in src/TrafficLedger.sol; statuses will show as numbers");
const statusChanged = writeIfChanged(statusOut, JSON.stringify(statuses, null, 2) + "\n");

console.log(
  `[abi] ${abi.length} ABI entries${abiChanged ? " (updated)" : ""}, ` +
    `statuses: ${statuses.join(", ") || "none"}${statusChanged ? " (updated)" : ""}`,
);
