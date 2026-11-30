// The guest payload budget (kemiller2002/limen#19, WI-0046): the measuring and
// comparing code, on a synthetic tree, and the budget file's shape. The real
// payload is checked by `npm run check:guest-budget` in CI, after the guests
// are built; this runs in `npm test`, which does not need the .NET workload.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { measureGuest, overBudget, readGuestBudgets } from "../bench/guest-size.ts";

test("the payload counts every file but not the .br and .gz sidecars, and reports wasm bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "limen-guest-"));
  try {
    await mkdir(join(directory, "_framework"));
    await writeFile(join(directory, "_framework/a.wasm"), Buffer.alloc(1000, 1));
    await writeFile(join(directory, "_framework/a.wasm.br"), Buffer.alloc(50));
    await writeFile(join(directory, "_framework/a.wasm.gz"), Buffer.alloc(60));
    await writeFile(join(directory, "main.js"), "x".repeat(200));
    const payload = await measureGuest(directory);
    assert.equal(payload.files, 2);
    assert.equal(payload.rawBytes, 1200);
    assert.equal(payload.wasmBytes, 1000);
    assert.ok(payload.brotliBytes > 0 && payload.brotliBytes < 1200);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a payload over any budgeted metric is named, and one within them is not", () => {
  const budget = { rawBytes: 100, brotliBytes: 50, wasmBytes: 80, maxFiles: 4 };
  assert.deepEqual(overBudget("g", { files: 4, rawBytes: 100, brotliBytes: 50, wasmBytes: 80 }, budget), []);
  const over = overBudget("g", { files: 5, rawBytes: 101, brotliBytes: 51, wasmBytes: 81 }, budget);
  assert.equal(over.length, 4);
  assert.match(over[0] ?? "", /^g: rawBytes 101 exceeds the budget of 100$/);
});

test("the guest budget file budgets the F# and C# guests with every metric", async () => {
  const budgets = await readGuestBudgets(process.cwd());
  assert.deepEqual(Object.keys(budgets.guests).sort(), ["csharp", "fsharp"]);
  Object.values(budgets.guests).forEach((budget) => {
    [budget.rawBytes, budget.brotliBytes, budget.wasmBytes, budget.maxFiles].forEach((value) => { assert.ok(Number.isInteger(value) && value > 0); });
  });
  // The untrimmed F# guest was 26 MB: a budget near that would not be one.
  assert.ok((budgets.guests.fsharp?.rawBytes ?? Infinity) < 8 * 1024 * 1024);
});
