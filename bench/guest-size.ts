// Payload of a built WebAssembly guest (kemiller2002/limen#19, WI-0046).
// Deterministic: bytes on disk, not timings. `npm run build:guests` writes
// dist-guests/guests/minimal/host/<guest>/; the .br and .gz files beside each
// asset are build sidecars, not the payload, and are skipped.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";

export type GuestPayload = { readonly files: number; readonly rawBytes: number; readonly brotliBytes: number; readonly wasmBytes: number };
export type GuestBudget = { readonly rawBytes: number; readonly brotliBytes: number; readonly wasmBytes: number; readonly maxFiles: number };
export type GuestBudgets = { readonly doc: string; readonly root: string; readonly guests: Readonly<Record<string, GuestBudget>> };

const isSidecar = (name: string): boolean => /\.(br|gz)$/.test(name);

const walk = async (directory: string): Promise<readonly string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(directory, entry.name)) : Promise.resolve(isSidecar(entry.name) ? [] : [join(directory, entry.name)]))));
  return nested.flat();
};

export const measureGuest = async (directory: string): Promise<GuestPayload> => {
  const bodies = await Promise.all((await walk(directory)).map(async (file) => ({ file, body: await readFile(file) })));
  return {
    files: bodies.length,
    rawBytes: bodies.reduce((total, { body }) => total + body.length, 0),
    brotliBytes: bodies.reduce((total, { body }) => total + brotliCompressSync(body).length, 0),
    wasmBytes: bodies.filter(({ file }) => file.endsWith(".wasm")).reduce((total, { body }) => total + body.length, 0),
  };
};

export const readGuestBudgets = async (root: string): Promise<GuestBudgets> => JSON.parse(await readFile(join(root, "bench/guest-budgets.json"), "utf8")) as GuestBudgets;

// Every way a payload can exceed its budget, named; empty when it is within it.
export const overBudget = (name: string, payload: GuestPayload, budget: GuestBudget): readonly string[] =>
  ([["rawBytes", payload.rawBytes, budget.rawBytes], ["brotliBytes", payload.brotliBytes, budget.brotliBytes], ["wasmBytes", payload.wasmBytes, budget.wasmBytes], ["files", payload.files, budget.maxFiles]] as const)
    .filter(([, actual, limit]) => actual > limit)
    .map(([metric, actual, limit]) => `${name}: ${metric} ${actual} exceeds the budget of ${limit}`);
