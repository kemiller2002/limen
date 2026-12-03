import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { canonicalize, fingerprintOf, parseUnit } from "../tools/contract-gen/model.ts";
import { check, classify, render, withHeader } from "../tools/contract-gen/main.ts";
import { decodeBrowserToEngineMessage, decodeEffectRequest, decodeEngineHandshake, decodeEngineToBrowserMessage, decodeViewState } from "../dist/generated/core.codec.js";

const ROOT = new URL("..", import.meta.url).pathname;
const coreRaw = JSON.parse(await readFile(new URL("../contract/core.contract.json", import.meta.url), "utf8")) as Record<string, unknown>;

const unitWith = (types: unknown[]): unknown => ({ unit: "limen.test", role: "capability", version: 1, types });

// ---------------------------------------------------------------------------
// One source of truth, deterministically rendered
// ---------------------------------------------------------------------------

test("the core contract is well-formed", () => {
  const parsed = parseUnit(coreRaw, "contract/core.contract.json");
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
});

test("every generated binding on disk is exactly what the contract produces", async () => {
  assert.deepEqual(await check(ROOT), []);
});

test("two renders are byte-for-byte identical", async () => {
  const first = await render(ROOT);
  const second = await render(ROOT);
  assert.deepEqual(first, second);
});

test("the fingerprint ignores documentation but not wire shape", () => {
  const reworded = { ...coreRaw, doc: "Entirely different prose." };
  assert.equal(fingerprintOf(reworded), fingerprintOf(coreRaw));
  const types = coreRaw.types as Record<string, unknown>[];
  const widened = { ...coreRaw, types: types.map((type) => type.name === "HttpMethod" ? { ...type, values: [...(type.values as string[]), "HEAD"] } : type) };
  assert.notEqual(fingerprintOf(widened), fingerprintOf(coreRaw));
});

test("canonical form sorts keys and is independent of source formatting", () => {
  assert.equal(canonicalize({ b: 1, a: [2, { d: 3, c: 4 }], doc: "x" }), '{"a":[2,{"c":4,"d":3}],"b":1}');
});

test("the generated TypeScript binding carries the same fingerprint as the contract", async () => {
  const generated = await readFile(new URL("../src/generated/core.ts", import.meta.url), "utf8");
  assert.ok(generated.includes(fingerprintOf(coreRaw)));
});

// ---------------------------------------------------------------------------
// Malformed contracts are rejected before any binding is produced
// ---------------------------------------------------------------------------

const rejects = (raw: unknown, pattern: RegExp): void => {
  const parsed = parseUnit(raw, "fixture");
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.ok(parsed.errors.some((error) => pattern.test(error)), parsed.errors.join("\n"));
};

test("an unresolved type reference is rejected", () => {
  rejects(unitWith([{ name: "A", kind: "record", fields: [{ name: "b", type: "Missing" }] }]), /unresolved reference Missing/);
});

test("a shape-union whose variants share a JSON kind is rejected", () => {
  rejects(unitWith([{ name: "A", kind: "shape-union", variants: [{ name: "X", type: "int" }, { name: "Y", type: "number" }] }]), /share JSON kind number/);
});

test("a field named like another variant of its union is rejected; one named like its own variant is not", () => {
  // limen.media had { startCapture... } as "capture" beside other variants' capture fields: C# did not compile.
  rejects(unitWith([{ name: "A", kind: "union", tag: "operation", variants: [{ name: "capture", fields: [] }, { name: "stop", fields: [{ name: "capture", type: "string" }] }] }]), /field "capture" is named like another variant of A/);
  assert.equal(parseUnit(unitWith([{ name: "A", kind: "union", tag: "kind", variants: [{ name: "Event", fields: [{ name: "event", type: "string" }] }] }]), "fixture").ok, true);
});

test("a variant field that shadows the union tag is rejected", () => {
  rejects(unitWith([{ name: "A", kind: "union", tag: "kind", variants: [{ name: "X", fields: [{ name: "kind", type: "string" }] }] }]), /shadows tag/);
});

test("flattening a union with the same tag as its parent is rejected", () => {
  rejects(unitWith([
    { name: "Inner", kind: "union", tag: "kind", variants: [{ name: "X", fields: [] }] },
    { name: "Outer", kind: "union", tag: "kind", variants: [{ name: "Inner", flatten: "Inner" }] },
  ]), /different tag/);
});

test("a protocol unit is accepted and offers no capability; an unknown role is rejected (WI-0030)", async () => {
  const { emitTypeScriptTypes } = await import("../tools/contract-gen/emit-typescript.ts");
  const parsed = parseUnit({ unit: "limen.test", role: "protocol", version: 1, types: [{ name: "Id", kind: "brand", of: "string" }] }, "test");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.doesNotMatch(emitTypeScriptTypes(parsed.value), /CAPABILITY_OFFER/);
  rejects({ unit: "limen.test", role: "plugin", version: 1, types: [] }, /role must be "core", "capability" or "protocol"/);
});

test("a unit without a role is rejected", () => {
  rejects({ unit: "limen.test", version: 1, types: [] }, /role must be/);
});

test("an untyped operation/payload escape hatch cannot be expressed: unknown composite kinds fail", () => {
  rejects(unitWith([{ name: "A", kind: "record", fields: [{ name: "payload", type: { object: "any" } }] }]), /unknown composite type "object"/);
});

// ---------------------------------------------------------------------------
// Generated files are read-only: stale output and hand edits are told apart
// ---------------------------------------------------------------------------

const sampleUnit = (() => {
  const parsed = parseUnit(unitWith([{ name: "A", kind: "record", fields: [{ name: "b", type: "string" }] }]), "fixture.contract.json");
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  return parsed.value;
})();
const target = { unit: "limen.test", kind: "typescript-types", path: "out.ts", typesModule: undefined } as const;

test("an identical file is current", () => {
  const content = withHeader(sampleUnit, target, "export type A = { readonly b: string };\n");
  assert.equal(classify({ path: "out.ts", content }, content), undefined);
});

test("a missing file is reported as missing", () => {
  assert.deepEqual(classify({ path: "out.ts", content: "x" }, undefined), { kind: "missing", path: "out.ts" });
});

test("a hand edit to a generated file is reported as hand-edited", () => {
  const content = withHeader(sampleUnit, target, "export type A = { readonly b: string };\n");
  const edited = content.replace("readonly b: string", "readonly b: string; readonly c: number");
  assert.deepEqual(classify({ path: "out.ts", content }, edited), { kind: "hand-edited", path: "out.ts" });
});

test("output from an older contract, untouched since generation, is reported as stale", () => {
  const old = withHeader(sampleUnit, target, "export type A = { readonly b: number };\n");
  const current = withHeader(sampleUnit, target, "export type A = { readonly b: string };\n");
  assert.deepEqual(classify({ path: "out.ts", content: current }, old), { kind: "stale", path: "out.ts" });
});

test("a file whose header was stripped is reported as hand-edited", () => {
  const current = withHeader(sampleUnit, target, "export type A = { readonly b: string };\n");
  assert.deepEqual(classify({ path: "out.ts", content: current }, "export type A = { readonly b: string };\n"), { kind: "hand-edited", path: "out.ts" });
});

// ---------------------------------------------------------------------------
// The generated codec is strict: malformed and unknown wire data fail closed
// ---------------------------------------------------------------------------

test("a well-formed Initialize decodes", () => {
  const decoded = decodeBrowserToEngineMessage({ kind: "Initialize", protocolVersion: 1, capabilities: ["Http"], location: { origin: "https://a", path: "/", query: "", hash: "" } });
  assert.equal(decoded.ok, true);
});

test("an unknown message kind fails at the compatibility boundary, naming the path", () => {
  const decoded = decodeBrowserToEngineMessage({ kind: "Teleport" });
  assert.equal(decoded.ok, false);
  if (!decoded.ok) assert.deepEqual(decoded.error.path, "$.kind");
});

test("an unexpected field is corrupted wire data, not silently ignored", () => {
  const decoded = decodeEffectRequest({ kind: "Clipboard", correlationId: "c", operation: "writeText", text: "x", extra: 1 });
  assert.equal(decoded.ok, false);
  if (!decoded.ok) assert.equal(decoded.error.path, "$.extra");
});

test("a missing required field fails", () => {
  const decoded = decodeEffectRequest({ kind: "Http", correlationId: "c", method: "GET", url: "/x" });
  assert.equal(decoded.ok, false);
  if (!decoded.ok) assert.equal(decoded.error.path, "$.timeoutMs");
});

test("a flattened sub-union decodes by its own tag and rejects an unknown operation", () => {
  assert.equal(decodeEffectRequest({ kind: "Storage", correlationId: "c", operation: "get", key: "k" }).ok, true);
  const decoded = decodeEffectRequest({ kind: "Storage", correlationId: "c", operation: "clear" });
  assert.equal(decoded.ok, false);
  if (!decoded.ok) assert.equal(decoded.error.path, "$.operation");
});

test("an unknown enum value fails rather than becoming a string", () => {
  const decoded = decodeEffectRequest({ kind: "Http", correlationId: "c", method: "TRACE", url: "/x", timeoutMs: 1 });
  assert.equal(decoded.ok, false);
});

test("a view value is dispatched on its JSON shape and a nested object is rejected", () => {
  assert.equal(decodeViewState({ a: "x", b: 1, c: true, d: [{ id: "1", n: 2 }] }).ok, true);
  assert.equal(decodeViewState({ a: { nested: true } }).ok, false);
  assert.equal(decodeViewState({ d: [{ id: { deep: 1 } }] }).ok, false);
});

test("a non-integer where the contract says int fails", () => {
  assert.equal(decodeEngineHandshake({ kind: "Accepted", protocol: { major: 1.5, minor: 1 }, contract: { unit: "u", version: 1, fingerprint: "f" }, capabilities: [] }).ok, false);
});

test("an engine response with every optional absent decodes, and null where a list belongs fails", () => {
  assert.equal(decodeEngineToBrowserMessage({ view: {}, effects: [], cancellations: [] }).ok, true);
  assert.equal(decodeEngineToBrowserMessage({ view: {}, effects: null, cancellations: [] }).ok, false);
});

// WI-0045: the codec decodes lists and maps in one pass and renders a path only
// on failure. These pin that nothing observable changed: the first failure
// reported, its exact path, and the decoded values.
test("a list reports its first failing entry, with the path it always had", () => {
  const view = { rows: [{ id: 1 }, { id: {} }, { id: [] }] };
  assert.deepEqual(decodeViewState(view), { ok: false, error: { path: '$["rows"][1]["id"]', expected: "string | number | boolean | array", found: "object" } });
});

test("a map reports its first failing key in sorted order, quoted as JSON", () => {
  assert.deepEqual(decodeViewState({ z: {}, 'a"b': null }), { ok: false, error: { path: '$["a\\"b"]', expected: "string | number | boolean | array", found: "null" } });
});

test("a field path and a caller's path prefix are rendered exactly as before", () => {
  assert.deepEqual(decodeEngineToBrowserMessage({ view: {}, effects: [{ kind: "Storage", operation: "get", correlationId: "c", key: 1 }], cancellations: [] }, "$.response"),
    { ok: false, error: { path: "$.response.effects[0].key", expected: "string", found: "number" } });
  assert.deepEqual(decodeViewState({ a: {} }, () => "$.lazy"), { ok: false, error: { path: '$.lazy["a"]', expected: "string | number | boolean | array", found: "object" } });
});

test("a decoded view equals its input, and a __proto__ key stays an own entry", () => {
  const view = JSON.parse('{"b":[{"x":1,"y":"z"}],"a":true,"__proto__":"kept"}') as unknown;
  const decoded = decodeViewState(view);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.value, view);
  assert.equal(Object.getPrototypeOf(decoded.value), Object.prototype);
  assert.deepEqual(Object.keys(decoded.value), ["__proto__", "a", "b"]);
  assert.equal(Object.getOwnPropertyDescriptor(decoded.value, "__proto__")?.value, "kept");
});

// ---------------------------------------------------------------------------
// End to end: a contract edit without regeneration is caught in every language
// ---------------------------------------------------------------------------

const copyGenerationInputs = async (): Promise<string> => {
  const scratch = await mkdtemp(join(tmpdir(), "limen-contract-"));
  const targets = JSON.parse(await readFile(join(ROOT, "contract/targets.json"), "utf8")) as { units: string[]; outputs: { path: string }[] };
  await Promise.all([
    cp(join(ROOT, "contract"), join(scratch, "contract"), { recursive: true }),
    cp(join(ROOT, "architecture/layers.json"), join(scratch, "architecture/layers.json")),
    ...targets.units.filter((unit) => !unit.startsWith("contract/")).map((unit) => cp(join(ROOT, unit), join(scratch, unit))),
    ...targets.outputs.map((output) => cp(join(ROOT, output.path), join(scratch, output.path))),
  ]);
  return scratch;
};

test("changing the contract without regenerating makes every binding of that unit stale, in every language", async () => {
  const scratch = await copyGenerationInputs();
  try {
    const path = join(scratch, "contract/core.contract.json");
    const contract = JSON.parse(await readFile(path, "utf8")) as { types: { name: string; values?: string[] }[] };
    const widened = { ...contract, types: contract.types.map((type) => (type.name === "HttpMethod" ? { ...type, values: [...(type.values ?? []), "PROPFIND"] } : type)) };
    await writeFile(path, JSON.stringify(widened, null, 2));
    const findings = await check(scratch);
    const stale = findings.filter((finding) => finding.kind === "stale").map((finding) => finding.path).sort();
    assert.deepEqual(stale, [
      "guests/csharp/Limen.Contract/Generated/Core.cs",
      "guests/fsharp/Limen.Contract/Generated/Core.fs",
      "guests/rust/limen-contract/src/limen_core.rs",
      "src/generated/core.codec.ts",
      "src/generated/core.handshake.codec.ts",
      "src/generated/core.ts",
    ]);
    assert.equal(findings.length, stale.length, "only the changed unit's bindings are affected");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("a hand edit to a guest binding is caught as hand-edited", async () => {
  const scratch = await copyGenerationInputs();
  try {
    const path = join(scratch, "guests/rust/limen-contract/src/limen_core.rs");
    const source = await readFile(path, "utf8");
    await writeFile(path, source.replace("pub enum HttpMethod {", "pub enum HttpMethod {\n    Head,"));
    assert.deepEqual(await check(scratch), [{ kind: "hand-edited", path: "guests/rust/limen-contract/src/limen_core.rs" }]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("a copied generated file that no target produces is an orphan", async () => {
  const scratch = await copyGenerationInputs();
  try {
    await cp(join(scratch, "src/generated/core.ts"), join(scratch, "src/generated/core-copy.ts"));
    assert.deepEqual(await check(scratch), [{ kind: "orphan", path: "src/generated/core-copy.ts" }]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("every guest binding carries the same contract fingerprint as the TypeScript host", async () => {
  const fingerprint = fingerprintOf(coreRaw);
  for (const path of ["guests/fsharp/Limen.Contract/Generated/Core.fs", "guests/csharp/Limen.Contract/Generated/Core.cs", "guests/rust/limen-contract/src/limen_core.rs"]) {
    const source = await readFile(join(ROOT, path), "utf8");
    assert.ok(source.includes(`contract-fingerprint: ${fingerprint}`), `${path} header`);
    assert.ok(source.includes(`"${fingerprint}"`), `${path} constant`);
  }
});

// CA-0003: a codec target can be split. The handshake codec holds only what
// EngineHandshake needs; the full codec shares it instead of emitting it twice.
test("a split codec emits only the reachable decoders, and the sharing codec re-exports them", async () => {
  const { emitTypeScriptCodec } = await import("../tools/contract-gen/emit-typescript.ts");
  const parsed = parseUnit(JSON.parse(await readFile(new URL("../contract/core.contract.json", import.meta.url), "utf8")), "core");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const exported = (source: string): readonly string[] => [...source.matchAll(/^export const (decode\w+)/gm)].map((match) => match[1] ?? "").sort();
  const handshake = emitTypeScriptCodec(parsed.value, "./core.js", { roots: ["EngineHandshake"] });
  assert.deepEqual(exported(handshake), ["decodeCapabilityId", "decodeCapabilityOffer", "decodeContractIdentity", "decodeEngineHandshake", "decodeHandshakeRejection", "decodeProtocolRevision"]);
  assert.match(handshake, /^export const codecRuntime = /m);
  const whole = emitTypeScriptCodec(parsed.value, "./core.js");
  const shared = emitTypeScriptCodec(parsed.value, "./core.js", { shared: { module: "./core.handshake.codec.js", roots: ["EngineHandshake"] } });
  assert.deepEqual([...exported(shared), ...exported(handshake)].sort(), exported(whole), "together they emit every decoder exactly once");
  assert.match(shared, /^export \{ decodeCapabilityId, decodeProtocolRevision, decodeContractIdentity, decodeCapabilityOffer, decodeHandshakeRejection, decodeEngineHandshake \};$/m);
  assert.throws(() => emitTypeScriptCodec(parsed.value, "./core.js", { roots: ["NoSuchType"] }), /codec roots name no type of the unit: NoSuchType/);
});

test("roots and shared are refused outside a typescript-codec target, and together", async () => {
  const { parseTargets } = await import("../tools/contract-gen/targets.ts");
  const refused = (output: Record<string, unknown>): readonly string[] => {
    const parsed = parseTargets({ units: [], outputs: [output] });
    return parsed.ok ? [] : parsed.errors;
  };
  assert.match(refused({ unit: "limen.core", kind: "typescript-types", path: "a.ts", roots: ["EngineHandshake"] }).join("\n"), /typescript-codec targets only/);
  assert.match(refused({ unit: "limen.core", kind: "typescript-codec", path: "a.ts", roots: ["A"], shared: { module: "./b.js", roots: ["A"] } }).join("\n"), /not both/);
  assert.match(refused({ unit: "limen.core", kind: "typescript-codec", path: "a.ts", roots: [] }).join("\n"), /non-empty array/);
});

test("the kernel's handshake codec decodes exactly as the full codec does", async () => {
  const handshake = await import("../dist/generated/core.handshake.codec.js");
  const accepted = { kind: "Accepted", protocol: { major: 1, minor: 4 }, contract: { unit: "limen.core", version: 1, fingerprint: "f" }, capabilities: [{ id: "x", version: 1, fingerprint: "g" }] };
  const inputs: readonly unknown[] = [accepted, { ...accepted, protocol: { major: 1.5, minor: 1 } }, { ...accepted, extra: 1 }, { kind: "Rejected", reason: { kind: "ContractMismatch" } }, null];
  assert.deepEqual(inputs.map((input) => handshake.decodeEngineHandshake(input)), inputs.map((input) => decodeEngineHandshake(input)));
  assert.equal(handshake.decodeEngineHandshake, decodeEngineHandshake, "the full codec re-exports the same function");
});
