// Fails when a built WebAssembly guest's payload exceeds bench/guest-budgets.json
// (WI-0046, kemiller2002/limen#19). Run after `npm run build:guests`; a guest
// that was not built is a failure, so CI cannot pass by skipping the build.
//   --print   print the measurements as JSON and exit 0 (to set a budget)

import { existsSync } from "node:fs";
import { join } from "node:path";
import { measureGuest, overBudget, readGuestBudgets } from "../bench/guest-size.ts";

const ROOT = process.cwd();
const budgets = await readGuestBudgets(ROOT);
const measured = await Promise.all(Object.entries(budgets.guests).map(async ([name, budget]) => {
  const directory = join(ROOT, budgets.root, name);
  return { name, budget, directory, payload: existsSync(directory) ? await measureGuest(directory) : undefined };
}));

if (process.argv.includes("--print")) {
  console.log(JSON.stringify(Object.fromEntries(measured.map(({ name, payload }) => [name, payload])), null, 2));
  process.exit(0);
}

const problems = measured.flatMap(({ name, budget, directory, payload }) => (payload === undefined ? [`${name}: ${directory} is not built; run npm run build:guests`] : overBudget(name, payload, budget)));
measured.forEach(({ name, payload }) => { if (payload !== undefined) console.log(`  ${name}: ${payload.files} files, ${payload.rawBytes} raw, ${payload.brotliBytes} brotli, ${payload.wasmBytes} wasm`); });
if (problems.length > 0) {
  problems.forEach((problem) => { console.error(`FAIL  ${problem}`); });
  console.error("Raising a guest budget needs its own work item saying what grew and why (bench/guest-budgets.json).");
  process.exit(1);
}
console.log("Guest payloads are within bench/guest-budgets.json.");
