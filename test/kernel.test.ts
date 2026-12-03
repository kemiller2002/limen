import assert from "node:assert/strict";
import test from "node:test";
// Imported from dist, not src: BrowserKernel's own runtime import of
// PROTOCOL_VERSION from protocol.js only resolves once built (dist/protocol.js
// exists; src/protocol.js does not — src only has the .ts source). `pretest`
// builds first, so this is always fresh.
import { BrowserKernel } from "../dist/kernel/browser-kernel.js";
import type { DiagnosticEvent, DiagnosticsSink } from "../dist/kernel/diagnostics.js";
import { CORE_CONTRACT_IDENTITY, type BrowserToEngineMessage, type CorrelationId, type EffectOutcome, type EffectRequest, type EffectResult, type EngineToBrowserMessage, type EngineTransport } from "../dist/protocol.js";
import { decodeEngineResponse } from "../dist/hosts/dotnet-wasm-transport.js";
import { withClipboard, withDom, withFetch } from "./dom-helpers.ts";

function respond(overrides: Partial<EngineToBrowserMessage> = {}): EngineToBrowserMessage {
  return { view: {}, effects: [], cancellations: [], ...overrides };
}

type TransportHandler = (message: BrowserToEngineMessage, calls: readonly BrowserToEngineMessage[]) => EngineToBrowserMessage;

class ScriptedTransport implements EngineTransport {
  readonly calls: BrowserToEngineMessage[] = [];
  readonly handler: TransportHandler;
  constructor(handler: TransportHandler) {
    this.handler = handler;
  }
  async start(): Promise<void> {}
  async dispatch(message: BrowserToEngineMessage): Promise<EngineToBrowserMessage> {
    this.calls.push(message);
    return this.handler(message, this.calls);
  }
}

function collectDiagnostics(): { sink: DiagnosticsSink; events: DiagnosticEvent[] } {
  const events: DiagnosticEvent[] = [];
  return { events, sink: { report: (event) => { events.push(event); } } };
}

function deferredVoid(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

function deferredValue<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

// `start()` binds the DOM exactly once; a later projection can only arrive
// through a real event round-trip, never a second start() call. Dispatching
// that event is fire-and-forget from the DOM's perspective, so tests that
// assert on DOM state (as opposed to what was dispatched, which lands
// synchronously) need to yield past the pending microtasks first.
function flush(): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, 0); });
}

// ---------------------------------------------------------------------------
// WASM lifecycle — load, initialize, version-check
// ---------------------------------------------------------------------------

test("start() dispatches Initialize with the protocol version and applies the initial projection", async () => {
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ view: { statusText: "ready" } });
    return respond();
  });
  await withDom(`<p data-text="statusText"></p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal(transport.calls.length, 1);
    assert.deepEqual(transport.calls[0], {
      kind: "Initialize",
      protocolVersion: 1,
      // What the kernel implements — not what this browser will permit. jsdom
      // has no Clipboard API at all, and "Clipboard" is still announced; the
      // refusal shows up in that effect's outcome instead. See the
      // clipboard-unavailable test below.
      capabilities: ["Http", "Storage", "Clipboard", "Navigation"],
      // Delivered once, so an engine that routes can pick its first state from
      // the address bar instead of defaulting and then correcting itself.
      // `origin` rides along so an engine can compose an absolute, shareable
      // link to the current screen — Navigation and Clipboard used together.
      location: { origin: "http://localhost", path: "/", query: "", hash: "" },
      // Protocol 1.1+: the host's side of the compatibility handshake, at the
      // revision the kernel implements (1.2 adds form-control state, 1.3 the
      // Http profile, 1.4 connection-lost, 1.5 nested view lists). With no
      // optional capability registered, it offers only the core contract.
      handshake: { protocol: { major: 1, minor: 5 }, contract: { ...CORE_CONTRACT_IDENTITY }, capabilities: [] },
    });
    assert.equal(document.querySelector("p")!.textContent, "ready");
  });
});

test("a transport whose start() rejects is reported via diagnostics and never dispatches Initialize", async () => {
  const { sink, events } = collectDiagnostics();
  const transport: EngineTransport = {
    start: async () => { throw new Error("engine failed to load"); },
    dispatch: async () => { throw new Error("unreachable"); },
  };
  await withDom(`<p data-text="x"></p>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    assert.equal(events.length, 1);
    assert.equal(events[0]?.kind, "BridgeError");
    assert.equal(events[0]?.kind === "BridgeError" && events[0].phase, "dispatch");
  });
});

// ---------------------------------------------------------------------------
// Command dispatch, DOM event wiring, form value extraction
// ---------------------------------------------------------------------------

test("a click on a button dispatches a bare named event", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<button data-event="save">Save</button>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    document.querySelector("button")!.click();
    const last = transport.calls.at(-1);
    assert.equal(last?.kind, "Event");
    assert.deepEqual(last?.kind === "Event" && last.event, { kind: "Event", name: "save" });
  });
});

test("a change on an input dispatches the event carrying its value", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<input data-event="emailChanged">`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const input = document.querySelector("input")!;
    input.value = "person@example.com";
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    const last = transport.calls.at(-1);
    assert.deepEqual(last?.kind === "Event" && last.event, { kind: "Event", name: "emailChanged", value: "person@example.com" });
  });
});

test("data-on overrides the tag's default trigger", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<input data-event="typed" data-on="input">`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const input = document.querySelector("input")!;
    input.value = "s";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    const last = transport.calls.at(-1);
    assert.equal(last?.kind === "Event" && last.event.name, "typed");
  });
});

test("submitting a form dispatches its event and prevents native submission", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<form data-event="go"></form>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const form = document.querySelector("form")!;
    const submitEvent = new window.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(submitEvent);
    assert.equal(submitEvent.defaultPrevented, true);
    assert.equal(transport.calls.at(-1)?.kind === "Event" && (transport.calls.at(-1) as { kind: "Event" }).kind, "Event");
  });
});

test("an invalid form does not dispatch any event", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<form data-event="go"><input required></form>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const before = transport.calls.length;
    document.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(transport.calls.length, before);
  });
});

test("submitting a form flushes a pending change-bound field before its own event, in order", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<form data-event="go"><input data-event="fieldChanged"></form>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const initial = transport.calls.length;
    document.querySelector("input")!.value = "unblurred edit";
    document.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    const fired = transport.calls.slice(initial);
    assert.equal(fired.length, 2);
    assert.deepEqual(fired[0]?.kind === "Event" && fired[0].event, { kind: "Event", name: "fieldChanged", value: "unblurred edit" });
    assert.equal(fired[1]?.kind === "Event" && fired[1].event.name, "go");
  });
});

// Regression for finding P-1. #applyIf/#applyEach used to bind the cloned root
// while it was still detached, so `el.form` was null and the pending-field
// flush never registered — a conditionally-shown field edited without blurring
// was silently missing from the draft the engine saw on submit. Both now insert
// before binding.
test("a data-if field inside a form flushes before submit (P-1 regression)", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { show: true } }));
  await withDom(`<form data-event="go"><template data-if="show"><input data-event="fieldChanged"></template></form>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
    const initial = transport.calls.length;
    document.querySelector("input")!.value = "unblurred edit";
    document.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    const fired = transport.calls.slice(initial);
    assert.equal(fired.length, 2, "the conditionally-mounted field should flush before the form's own event");
    assert.deepEqual(fired[0]?.kind === "Event" && fired[0].event, { kind: "Event", name: "fieldChanged", value: "unblurred edit" });
    assert.equal(fired[1]?.kind === "Event" && fired[1].event.name, "go");
  });
});

test("a data-each field inside a form flushes before submit (P-1 regression)", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { rows: [{ id: "r1" }] } }));
  await withDom(`<form data-event="go"><template data-each="rows" data-key="id"><input data-event="rowChanged"></template></form>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
    const initial = transport.calls.length;
    document.querySelector("input")!.value = "row edit";
    document.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    const fired = transport.calls.slice(initial);
    assert.equal(fired.length, 2);
    assert.equal(fired[0]?.kind === "Event" && fired[0].event.key, "r1", "the row's key still travels with the flushed event");
  });
});

// A binding whose element has been unmounted must not keep firing. Before the
// fix, every remount pushed another callback onto the form's flush list and
// none were ever removed.
test("unmounting a data-if drops its pending-field binding instead of accumulating", async () => {
  let show = true;
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Event" && message.event.name === "toggle") show = !show;
    return respond({ view: { show } });
  });
  await withDom(
    `<form data-event="go"><template data-if="show"><input data-event="fieldChanged"></template></form><button data-event="toggle"></button>`,
    async (document) => {
      await new BrowserKernel(transport, document).start();
      await flush();
      // Toggle off, on, off, on — four remounts of the same conditional field.
      for (let i = 0; i < 4; i += 1) {
        document.querySelector("button")!.click();
        await flush();
      }
      assert.ok(document.querySelector("input"), "the field is mounted again");
      const initial = transport.calls.length;
      document.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      await flush();
      const fired = transport.calls.slice(initial);
      assert.equal(fired.length, 2, "exactly one field flush plus the form's own event — not one per past mount");
    },
  );
});

// ---------------------------------------------------------------------------
// Misplaced binding attributes — finding P-2
// ---------------------------------------------------------------------------

test("data-if on a non-template element is reported, not silently ignored (P-2)", async () => {
  const transport = new ScriptedTransport(() => respond());
  const { sink, events } = collectDiagnostics();
  await withDom(`<p data-if="ready">never appears</p>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const error = events.find((event) => event.kind === "BridgeError");
    assert.ok(error, "a BridgeError was reported");
    assert.equal(error.kind === "BridgeError" && error.phase, "binding");
    assert.match(error.kind === "BridgeError" ? error.detail : "", /only supported on a <template> element/);
    assert.match(error.kind === "BridgeError" ? error.detail : "", /<p>/);
    assert.equal(transport.calls.length, 0, "Initialize is not dispatched when binding failed");
  });
});

test("data-each on a non-template element is reported too (P-2)", async () => {
  const transport = new ScriptedTransport(() => respond());
  const { sink, events } = collectDiagnostics();
  await withDom(`<ul data-each="items" data-key="id"></ul>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const error = events.find((event) => event.kind === "BridgeError");
    assert.ok(error);
    assert.equal(error.kind === "BridgeError" && error.phase, "binding");
    assert.match(error.kind === "BridgeError" ? error.detail : "", /<ul>/);
  });
});

test("start() still resolves when a binding is malformed, rather than rejecting", async () => {
  const transport = new ScriptedTransport(() => respond());
  await withDom(`<template data-each="items"><li></li></template>`, async (document) => {
    // data-each without data-key throws inside binding; start() must absorb it.
    await assert.doesNotReject(() => new BrowserKernel(transport, document).start());
  });
});

// Regression for finding P-3. A response that arrives but will not decode used
// to report `Failure { invalid-response }` with no status, so a 500 returning an
// HTML error page was indistinguishable from a 200 returning malformed JSON —
// the first is often worth retrying, the second never is.
test("an undecodable response carries the status so the engine can classify it (P-3)", async () => {
  const outcomes: EffectOutcome[] = [];
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") {
      return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/err", timeoutMs: 1000 }] });
    }
    if (message.kind === "EffectResult" && message.result.kind === "HttpResult") outcomes.push(message.result.outcome);
    return respond();
  });
  const notJson = (status: number): Response => ({
    status,
    json: async () => { throw new Error("Unexpected token < in JSON"); },
  } as unknown as Response);

  await withFetch(async () => notJson(503), async () => {
    await withDom(`<p></p>`, async (document) => {
      await new BrowserKernel(transport, document).start();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      assert.deepEqual(outcomes[0], { kind: "Failure", reason: "invalid-response", status: 503 });
    });
  });
});

test("a network failure carries no status, because nothing came back (P-3)", async () => {
  const outcomes: EffectOutcome[] = [];
  const correlationId = withCorrelation("c2");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") {
      return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/gone", timeoutMs: 1000 }] });
    }
    if (message.kind === "EffectResult" && message.result.kind === "HttpResult") outcomes.push(message.result.outcome);
    return respond();
  });
  await withFetch(async () => { throw new Error("DNS failure"); }, async () => {
    await withDom(`<p></p>`, async (document) => {
      await new BrowserKernel(transport, document).start();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      assert.deepEqual(outcomes[0], { kind: "Failure", reason: "network" });
      assert.ok(!("status" in (outcomes[0] ?? {})), "absence of status is what distinguishes it");
    });
  });
});

test("clicking inside a data-each item includes that item's key", async () => {
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ view: { items: [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }] } });
    return respond();
  });
  await withDom(`<ul><template data-each="items" data-key="id"><li data-event="select"><span data-text="label"></span></li></template></ul>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const items = document.querySelectorAll("li");
    assert.equal(items.length, 2);
    items[1]!.dispatchEvent(new window.Event("click", { bubbles: true }));
    const last = transport.calls.at(-1);
    assert.deepEqual(last?.kind === "Event" && last.event, { kind: "Event", name: "select", key: "b" });
  });
});

// ---------------------------------------------------------------------------
// Projection rendering / rendering helpers
// ---------------------------------------------------------------------------

test("data-text sets textContent from the view", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { message: "hello" } }));
  await withDom(`<p data-text="message"></p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal(document.querySelector("p")!.textContent, "hello");
  });
});

test("data-bind-disabled toggles a boolean IDL property", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { busy: true } }));
  await withDom(`<button data-bind-disabled="busy"></button>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal(document.querySelector("button")!.disabled, true);
  });
});

test("data-bind-<attr> for a non-boolean attribute sets it via setAttribute, not a property", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { expanded: true } }));
  await withDom(`<div data-bind-aria-expanded="expanded"></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal(document.querySelector("div")!.getAttribute("aria-expanded"), "true");
  });
});

async function tick(document: Document): Promise<void> {
  document.querySelector('[data-event="tick"]')!.dispatchEvent(new window.Event("click", { bubbles: true }));
  await flush();
}

// WI-0044 (evidence: a keyed removal cost twice the mutations of an insertion).
test("removing a keyed row removes that row and moves no other", async () => {
  const lists = [["a", "b", "c", "d", "e"], ["a", "b", "d", "e"]];
  const transport = new ScriptedTransport((_message, calls) => respond({ view: { rows: (lists[Math.min(calls.length - 1, 1)] ?? []).map((id) => ({ id, name: id.toUpperCase() })) } }));
  await withDom(`<button data-event="tick">t</button><ul><template data-each="rows" data-key="id"><li data-text="name"></li></template></ul>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const before = Array.from(document.querySelectorAll("li"));
    const records: MutationRecord[] = [];
    const observer = new window.MutationObserver((batch) => { records.push(...batch); });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    await tick(document);
    observer.disconnect();
    const after = Array.from(document.querySelectorAll("li"));
    assert.deepEqual(after.map((row) => row.textContent), ["A", "B", "D", "E"]);
    assert.deepEqual(after, [before[0], before[1], before[3], before[4]], "every surviving row is the same node");
    assert.deepEqual(records.map((record) => [record.type, record.removedNodes.length, record.addedNodes.length]), [["childList", 1, 0]], "exactly one removal, no moves");
  });
});

// WI-0043 (evidence: a no-op list projection was one DOM mutation per row).
test("an unchanged projection writes nothing to the DOM, and a node changed outside the kernel is still corrected", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { message: "hello", label: "Save", link: "/home", rows: [{ id: "a", name: "A" }, { id: "b", name: "B" }] } }));
  await withDom(`<button data-event="tick">t</button><p data-text="message"></p><span data-bind-aria-label="label"></span><a data-bind-href="link">h</a><ul><template data-each="rows" data-key="id"><li data-text="name"></li></template></ul>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const records: MutationRecord[] = [];
    const observer = new window.MutationObserver((batch) => { records.push(...batch); });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    await tick(document);
    assert.deepEqual(records.splice(0).map((record) => record.type), [], "the same projection again changes nothing");
    // Something outside the kernel changes a bound node; the next projection puts it back.
    const paragraph = document.querySelector("p")!;
    paragraph.textContent = "tampered";
    document.querySelector("a")!.setAttribute("href", "/elsewhere");
    records.splice(0);
    await tick(document);
    observer.disconnect();
    assert.equal(paragraph.textContent, "hello");
    assert.equal(document.querySelector("a")!.getAttribute("href"), "/home");
    assert.equal(records.length > 0, true);
  });
});

// ---------------------------------------------------------------------------
// Adopting server-rendered markup (CA-0002, kemiller2002/limen#39)
// ---------------------------------------------------------------------------

// What the #38 renderer writes: the mounted root and each row right after
// their <template>, marked. Nested lists are inside the adopted root.
const RENDERED = `<button data-event="tick">t</button>` +
  `<template data-if="open"><section id="panel"><h2 data-text="title">x</h2><ul><template data-each="rows" data-key="id"><li><button data-event="pick" data-text="name">n</button></li></template></ul></section></template>` +
  `<section id="panel" data-limen-if="open"><h2 data-text="title">Fruit</h2><ul><template data-each="rows" data-key="id"><li><button data-event="pick" data-text="name">n</button></li></template>` +
  `<li data-limen-key="a"><button data-event="pick" data-text="name">Apple</button></li><li data-limen-key="b"><button data-event="pick" data-text="name">Banana</button></li></ul></section>`;

test("matching server-rendered markup is adopted in place: the same nodes, no copy, only the markers removed", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { open: true, title: "Fruit", rows: [{ id: "a", name: "Apple" }, { id: "b", name: "Banana" }] } }));
  const diagnostics = collectDiagnostics();
  await withDom(RENDERED, async (document) => {
    const panel = document.querySelector("#panel")!;
    const rows = Array.from(document.querySelectorAll("li"));
    const records: MutationRecord[] = [];
    const observer = new window.MutationObserver((batch) => { records.push(...batch); });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    await new BrowserKernel(transport, document, diagnostics.sink).start();
    await flush();
    observer.disconnect();
    assert.equal(document.querySelectorAll("#panel").length, 1);
    assert.equal(document.querySelector("#panel"), panel, "the rendered section is the mounted one");
    assert.deepEqual(Array.from(document.querySelectorAll("li")), rows, "every rendered row is its keyed instance");
    assert.equal(document.querySelectorAll("[data-limen-if], [data-limen-key]").length, 0);
    // Binding replaces each <template> with its anchor comment, as on any page;
    // beyond that, adoption only removes the markers.
    const added = records.flatMap((record) => Array.from(record.addedNodes)).filter((node) => node.nodeType === 1);
    const removed = records.flatMap((record) => Array.from(record.removedNodes)).filter((node) => node.nodeName !== "TEMPLATE");
    assert.deepEqual(added, []);
    assert.deepEqual(removed, []);
    assert.deepEqual([...new Set(records.filter((record) => record.type !== "childList").map((record) => record.attributeName))].sort(), ["data-limen-if", "data-limen-key"]);
    assert.deepEqual(diagnostics.events.filter((event) => event.kind === "Hydration"), [
      { kind: "Hydration", binding: "if:open", adopted: 1, discarded: [] },
      { kind: "Hydration", binding: "each:rows", adopted: 2, discarded: [] },
    ]);
    // An adopted row is bound like any other: its event carries its key.
    rows[1]!.querySelector("button")!.dispatchEvent(new window.Event("click", { bubbles: true }));
    const last = transport.calls.at(-1);
    assert.equal(last?.kind === "Event" && last.event.name === "pick" && last.event.key, "b");
  });
});

test("rendered markup the first projection does not show is removed, stale and duplicate rows too, and the difference is reported", async () => {
  let view: Record<string, unknown> = { open: true, title: "Fruit", rows: [{ id: "b", name: "Blueberry" }, { id: "c", name: "Cherry" }] };
  const transport = new ScriptedTransport(() => respond({ view }));
  const diagnostics = collectDiagnostics();
  const withDuplicate = `${RENDERED.slice(0, -"</ul></section>".length)}<li data-limen-key="b"><button data-event="pick" data-text="name">Banana again</button></li></ul></section>`;
  await withDom(withDuplicate, async (document) => {
    const banana = document.querySelector('[data-limen-key="b"]')!;
    await new BrowserKernel(transport, document, diagnostics.sink).start();
    await flush();
    assert.deepEqual(Array.from(document.querySelectorAll("li"), (row) => row.textContent), ["Blueberry", "Cherry"], "the projection corrects the text and adds the missing row");
    assert.equal(document.querySelector("li"), banana, "the first row with a listed key is adopted");
    assert.deepEqual(diagnostics.events.filter((event) => event.kind === "Hydration"), [
      { kind: "Hydration", binding: "if:open", adopted: 1, discarded: [] },
      { kind: "Hydration", binding: "each:rows", adopted: 1, discarded: ["a", "b"] },
    ]);
  });
  view = { open: false, title: "", rows: [] };
  const hidden = collectDiagnostics();
  await withDom(RENDERED, async (document) => {
    await new BrowserKernel(transport, document, hidden.sink).start();
    await flush();
    assert.equal(document.querySelector("#panel"), null, "a section the projection hides is not left behind");
    assert.deepEqual(hidden.events.filter((event) => event.kind === "Hydration"), [{ kind: "Hydration", binding: "if:open", adopted: 0, discarded: ["open"] }]);
  });
});

test("adoption happens on the first projection only; later mounts clone the template, and an unmarked page reports nothing", async () => {
  let view: Record<string, unknown> = { open: true, title: "Fruit", rows: [{ id: "a", name: "Apple" }] };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(RENDERED, async (document) => {
    const panel = document.querySelector("#panel")!;
    await new BrowserKernel(transport, document).start();
    await flush();
    view = { ...view, open: false };
    await tick(document);
    assert.equal(document.querySelector("#panel"), null);
    view = { ...view, open: true };
    await tick(document);
    assert.notEqual(document.querySelector("#panel"), panel, "a later mount is a fresh clone");
    assert.equal(document.querySelectorAll("#panel").length, 1);
  });
  const plain = collectDiagnostics();
  await withDom(`<button data-event="tick">t</button><template data-if="open"><section id="panel"></section></template><section id="panel">authored, not rendered</section>`, async (document) => {
    await new BrowserKernel(transport, document, plain.sink).start();
    await flush();
    assert.equal(document.querySelectorAll("#panel").length, 2, "an unmarked element is never adopted");
    assert.deepEqual(plain.events.filter((event) => event.kind === "Hydration"), []);
  });
});

test("data-bind-value only writes when the value actually differs, preserving caret position", async () => {
  let view: Record<string, unknown> = { draft: "hello" };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(`<input data-bind-value="draft"><button data-event="tick"></button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    await kernel.start();
    const input = document.querySelector("input")! as HTMLInputElement;
    assert.equal(input.value, "hello");
    input.setSelectionRange(2, 2);
    // Re-send the identical value: a real re-assignment would reset the caret to the end.
    view = { draft: "hello" };
    await tick(document);
    assert.equal(input.selectionStart, 2, "unchanged value must not re-assign .value");
    view = { draft: "hello world" };
    await tick(document);
    assert.equal(input.value, "hello world");
  });
});

test("data-if mounts on a true view key and unmounts on false", async () => {
  let view: Record<string, unknown> = { open: false };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(`<template data-if="open"><p id="panel">Open</p></template><button data-event="tick"></button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    await kernel.start();
    assert.equal(document.getElementById("panel"), null);
    view = { open: true };
    await tick(document);
    assert.equal(document.getElementById("panel")?.textContent, "Open");
    view = { open: false };
    await tick(document);
    assert.equal(document.getElementById("panel"), null);
  });
});

test("data-if content reapplies its own bindings on later projections while mounted", async () => {
  let view: Record<string, unknown> = { open: true, count: 1 };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(`<template data-if="open"><span id="count" data-text="count"></span></template><button data-event="tick"></button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    await kernel.start();
    assert.equal(document.getElementById("count")!.textContent, "1");
    view = { open: true, count: 2 };
    await tick(document);
    assert.equal(document.getElementById("count")!.textContent, "2");
  });
});

// ---------------------------------------------------------------------------
// List rendering (data-each) — add, remove, reorder with identity preservation
// ---------------------------------------------------------------------------

test("data-each renders one keyed instance per item and removes instances whose key disappears", async () => {
  let view: Record<string, unknown> = { items: [{ id: "1", label: "One" }, { id: "2", label: "Two" }] };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(`<ul><template data-each="items" data-key="id"><li data-text="label"></li></template></ul><button data-event="tick"></button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    await kernel.start();
    assert.deepEqual(Array.from(document.querySelectorAll("li")).map((li) => li.textContent), ["One", "Two"]);
    view = { items: [{ id: "2", label: "Two" }] };
    await tick(document);
    assert.deepEqual(Array.from(document.querySelectorAll("li")).map((li) => li.textContent), ["Two"]);
  });
});

test("data-each reorders by moving existing DOM nodes rather than recreating them", async () => {
  let view: Record<string, unknown> = { items: [{ id: "1", label: "One" }, { id: "2", label: "Two" }] };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(`<ul><template data-each="items" data-key="id"><li data-text="label"></li></template></ul><button data-event="tick"></button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    await kernel.start();
    const firstNodeBefore = document.querySelectorAll("li")[0]!;
    view = { items: [{ id: "2", label: "Two" }, { id: "1", label: "One" }] };
    await tick(document);
    const nodesAfter = Array.from(document.querySelectorAll("li"));
    assert.deepEqual(nodesAfter.map((li) => li.textContent), ["Two", "One"]);
    assert.equal(nodesAfter[1], firstNodeBefore, "the node for id=1 must be the same object, only moved");
  });
});

// ---------------------------------------------------------------------------
// Effect execution / Effect result return (Succeeded, Failed, Cancelled, OutcomeUnknown) / Network adapter
// ---------------------------------------------------------------------------

function withCorrelation(id: string): CorrelationId {
  return id as CorrelationId;
}

test("a successful fetch reports Success with the decoded body, uninterpreted", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 1000 }] });
    return respond();
  });
  const fetchImpl = (async () => ({ status: 200, json: async () => ({ available: true }) })) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const result = transport.calls.at(-1);
    assert.equal(result?.kind, "EffectResult");
    assert.deepEqual(result?.kind === "EffectResult" && result.result.outcome, { kind: "Success", status: 200, body: { available: true } });
  }));
});

test("a network-level fetch rejection reports Failure with reason network", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 1000 }] });
    return respond();
  });
  const fetchImpl = (async () => { throw new Error("dns failure"); }) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const result = transport.calls.at(-1);
    assert.deepEqual(result?.kind === "EffectResult" && result.result.outcome, { kind: "Failure", reason: "network" });
  }));
});

test("a response that fails to decode reports Failure with reason invalid-response, not network", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 1000 }] });
    return respond();
  });
  const fetchImpl = (async () => ({ status: 200, json: async () => { throw new Error("not json"); } })) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const result = transport.calls.at(-1);
    // The status rides along now (finding P-3): a response did arrive, it just
    // would not decode, and 200-with-broken-JSON must stay distinguishable from
    // a server that refused with an HTML error page.
    assert.deepEqual(result?.kind === "EffectResult" && result.result.outcome, { kind: "Failure", reason: "invalid-response", status: 200 });
  }));
});

test("a PUT effect with headers and a body reaches fetch with all three, headers merged over the default accept", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") {
      return respond({
        effects: [{
          kind: "Http",
          correlationId,
          method: "PUT",
          url: "/documents/42",
          headers: { authorization: "token secret-abc", accept: "application/vnd.github+json" },
          body: JSON.stringify({ content: "hello", sha: "abc123" }),
          timeoutMs: 1000,
        }],
      });
    }
    return respond();
  });
  let captured;
  const fetchImpl = (async (url, init) => {
    captured = { url, init };
    return { status: 200, json: async () => ({ ok: true }) };
  }) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal(captured.url, "/documents/42");
    assert.equal(captured.init.method, "PUT");
    assert.equal(captured.init.body, JSON.stringify({ content: "hello", sha: "abc123" }));
    assert.deepEqual(captured.init.headers, { accept: "application/vnd.github+json", authorization: "token secret-abc" });
  }));
});

test("a GET effect with no body omits the body from the fetch call entirely", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 1000 }] });
    return respond();
  });
  let captured;
  const fetchImpl = (async (url, init) => { captured = init; return { status: 200, json: async () => ({}) }; }) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.equal("body" in captured, false);
  }));
});

test("a diagnostics sink never receives request headers or body — only correlationId and timing", async () => {
  const { sink, events } = collectDiagnostics();
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") {
      return respond({ effects: [{ kind: "Http", correlationId, method: "POST", url: "/x", headers: { authorization: "token secret-abc" }, body: "top secret payload", timeoutMs: 1000 }] });
    }
    return respond();
  });
  const fetchImpl = (async () => ({ status: 200, json: async () => ({}) })) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const serialized = JSON.stringify(events);
    assert.equal(serialized.includes("secret"), false);
  }));
});

test("a timeout always reports OutcomeUnknown, never a confident Failure", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 15 }] });
    return respond();
  });
  const fetchImpl = ((_input: unknown, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error(String(init.signal?.reason))));
  })) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const result = transport.calls.at(-1);
    assert.deepEqual(result?.kind === "EffectResult" && result.result.outcome, { kind: "OutcomeUnknown", reason: "timeout-after-dispatch" });
  }));
});

test("an engine-requested cancellation on an in-flight effect reports Cancelled", async () => {
  const correlationId = withCorrelation("c1");
  const started = deferredVoid();
  const settled = deferredValue<EffectOutcome>();
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 5000 }] });
    if (message.kind === "Event" && message.event.name === "cancel") return respond({ cancellations: [correlationId] });
    if (message.kind === "EffectResult") { settled.resolve(message.result.outcome); return respond(); }
    return respond();
  });
  const fetchImpl = ((_input: unknown, init?: { signal?: AbortSignal }) => {
    started.resolve();
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error(String(init.signal?.reason))));
    });
  }) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<button data-event="cancel">Cancel</button>`, async (document) => {
    const kernel = new BrowserKernel(transport, document);
    const startPromise = kernel.start();
    await started.promise;
    document.querySelector("button")!.click();
    const outcome = await settled.promise;
    assert.deepEqual(outcome, { kind: "Cancelled" });
    await startPromise;
  }));
});

test("the kernel reports effect timing via diagnostics regardless of outcome", async () => {
  const { sink, events } = collectDiagnostics();
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/x", timeoutMs: 1000 }] });
    return respond();
  });
  const fetchImpl = (async () => ({ status: 200, json: async () => ({}) })) as typeof fetch;
  await withFetch(fetchImpl, () => withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const timing = events.find((event) => event.kind === "EffectTiming");
    assert.ok(timing);
    assert.equal(timing?.kind === "EffectTiming" && timing.correlationId, correlationId);
    assert.equal(timing?.kind === "EffectTiming" && typeof timing.durationMs === "number", true);
  }));
});

// ---------------------------------------------------------------------------
// Error boundary — bridge/WASM integration failures are reported, not thrown
// ---------------------------------------------------------------------------

test("a transport.dispatch() rejection is reported via diagnostics instead of throwing", async () => {
  const { sink, events } = collectDiagnostics();
  const transport: EngineTransport = {
    start: async () => {},
    dispatch: async () => { throw new Error("engine crashed"); },
  };
  await withDom(`<div></div>`, async (document) => {
    await assert.doesNotReject(new BrowserKernel(transport, document, sink).start());
    assert.equal(events.length, 1);
    assert.equal(events[0]?.kind === "BridgeError" && events[0].phase, "dispatch");
  });
});

test("a malformed projection is reported via diagnostics instead of throwing, and does not execute effects", async () => {
  const { sink, events } = collectDiagnostics();
  const transport = new ScriptedTransport(() =>
    // "message" is bound by data-text below but the view never provides it.
    respond({ view: {}, effects: [{ kind: "Http", correlationId: withCorrelation("c1"), method: "GET", url: "/x", timeoutMs: 1000 }] }),
  );
  await withDom(`<p data-text="message"></p>`, async (document) => {
    await assert.doesNotReject(new BrowserKernel(transport, document, sink).start());
    // The handshake verdict (a legacy engine here) is reported first, then the failure.
    assert.deepEqual(events[0], { kind: "Handshake", verdict: { kind: "Compatible", negotiation: { kind: "Legacy" } } });
    assert.equal(events.length, 2);
    assert.equal(events[1]?.kind === "BridgeError" && events[1].phase, "projection");
    // The malformed view must not be treated as a green light to run its effects.
    assert.equal(transport.calls.some((call) => call.kind === "EffectResult"), false);
  });
});

// ---------------------------------------------------------------------------
// Storage effect (get / set / remove)
// ---------------------------------------------------------------------------

test("a Storage set then get round-trips the same value", async () => {
  const key = "kernel-test-round-trip";
  const setId = withCorrelation("set-1");
  const getId = withCorrelation("get-1");
  const results = [];
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Storage", correlationId: setId, operation: "set", key, value: "hello" }] });
    if (message.kind === "EffectResult") {
      results.push(message.result);
      if (message.result.correlationId === setId) return respond({ effects: [{ kind: "Storage", correlationId: getId, operation: "get", key }] });
    }
    return respond();
  });
  await withDom(`<div></div>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    assert.deepEqual(results[0], { kind: "StorageResult", correlationId: setId, outcome: { kind: "Success", value: null } });
    assert.deepEqual(results[1], { kind: "StorageResult", correlationId: getId, outcome: { kind: "Success", value: "hello" } });
    assert.equal(window.localStorage.getItem(key), "hello");
  });
});

test("a Storage remove then get reports absence as value: null, not a failure", async () => {
  const key = "kernel-test-removed";
  const removeId = withCorrelation("remove-1");
  const getId = withCorrelation("get-1");
  const results = [];
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Storage", correlationId: removeId, operation: "remove", key }] });
    if (message.kind === "EffectResult") {
      results.push(message.result);
      if (message.result.correlationId === removeId) return respond({ effects: [{ kind: "Storage", correlationId: getId, operation: "get", key }] });
    }
    return respond();
  });
  await withDom(`<div></div>`, async (document) => {
    window.localStorage.setItem(key, "will be removed");
    await new BrowserKernel(transport, document).start();
    assert.deepEqual(results.at(-1), { kind: "StorageResult", correlationId: getId, outcome: { kind: "Success", value: null } });
  });
});

test("a Storage failure (e.g. quota exceeded) is classified, not thrown", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Storage", correlationId, operation: "set", key: "k", value: "v" }] });
    return respond();
  });
  await withDom(`<div></div>`, async (document) => {
    // localStorage supports direct key assignment (localStorage.foo = "bar"),
    // so jsdom proxies property *writes* on the instance through to storage
    // keys rather than letting them shadow real methods — patch the
    // prototype method instead, which is a plain, writable data property.
    const proto = Object.getPrototypeOf(window.localStorage);
    const realSetItem = proto.setItem;
    proto.setItem = () => { throw new window.DOMException("quota exceeded", "QuotaExceededError"); };
    try {
      await assert.doesNotReject(new BrowserKernel(transport, document).start());
    } finally {
      proto.setItem = realSetItem;
    }
    const result = transport.calls.at(-1);
    assert.deepEqual(result?.kind === "EffectResult" && result.result.outcome, { kind: "Failure", reason: "quota-exceeded" });
  });
});

test("a cancellation naming an already-completed Storage effect is a harmless no-op", async () => {
  const correlationId = withCorrelation("c1");
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Storage", correlationId, operation: "get", key: "absent" }] });
    if (message.kind === "Event" && message.event.name === "cancelStale") return respond({ cancellations: [correlationId] });
    return respond();
  });
  await withDom(`<button data-event="cancelStale"></button>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    // By now the Storage effect has already completed synchronously and its
    // correlationId was never registered in #controllers (there is nothing
    // async to abort) — naming it in a later cancellation must not throw.
    await assert.doesNotReject((async () => {
      document.querySelector("button").click();
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    })());
  });
});

// ---------------------------------------------------------------------------
// Clipboard capability
//
// Write-only by design (see ClipboardEffectRequest in src/protocol.ts). The
// three failure reasons exist because an engine answers them differently, so
// each is provoked here for real rather than asserted as a type.
// ---------------------------------------------------------------------------

// Requests one effect on Initialize and records every result that comes back.
function effectRunner(effects: readonly EffectRequest[]): { transport: ScriptedTransport; results: EffectResult[] } {
  const results: EffectResult[] = [];
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ effects });
    if (message.kind === "EffectResult") results.push(message.result);
    return respond();
  });
  return { transport, results };
}

const clipboardEffect = (text: string): EffectRequest => ({
  kind: "Clipboard",
  correlationId: "copy-1" as CorrelationId,
  operation: "writeText",
  text,
});

test("a Clipboard effect writes exactly the requested text and reports Success", async () => {
  const written: string[] = [];
  const { transport, results } = effectRunner([clipboardEffect("https://limen.example/invoices/42")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await withClipboard(async (text) => { written.push(text); }, async () => {
      await new BrowserKernel(transport, document).start();
      await flush();
    });
  });
  assert.deepEqual(written, ["https://limen.example/invoices/42"]);
  assert.deepEqual(results, [{ kind: "ClipboardResult", correlationId: "copy-1", outcome: { kind: "Success" } }]);
});

test("a clipboard write the browser refuses is reported as denied, not thrown", async () => {
  const { transport, results } = effectRunner([clipboardEffect("secret-ish")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await withClipboard(async () => { throw new window.DOMException("write blocked", "NotAllowedError"); }, async () => {
      await new BrowserKernel(transport, document).start();
      await flush();
    });
  });
  // "denied" rather than "unknown": the engine can honestly tell the user to
  // click again, because browsers grant the write while a gesture is fresh.
  assert.deepEqual(results, [{ kind: "ClipboardResult", correlationId: "copy-1", outcome: { kind: "Failure", reason: "denied" } }]);
});

test("a browser with no Clipboard API reports unavailable rather than hanging the engine", async () => {
  // No withClipboard here: jsdom genuinely has no navigator.clipboard, which
  // is the same situation as a non-secure context in a real browser.
  const { transport, results } = effectRunner([clipboardEffect("anything")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
  });
  assert.deepEqual(results, [{ kind: "ClipboardResult", correlationId: "copy-1", outcome: { kind: "Failure", reason: "unavailable" } }]);
});

test("the copied text never reaches diagnostics", async () => {
  const { sink, events } = collectDiagnostics();
  const { transport } = effectRunner([clipboardEffect("correct-horse-battery-staple")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await withClipboard(async () => {}, async () => {
      await new BrowserKernel(transport, document, sink).start();
      await flush();
    });
  });
  // Same rule as an Http header: whatever an application copies for its user
  // is the user's, and a bridge that logged it would make every consumer's
  // log a place secrets accumulate.
  assert.ok(events.length > 0, "expected at least the EffectTiming event");
  assert.ok(!JSON.stringify(events).includes("correct-horse-battery-staple"));
});

// ---------------------------------------------------------------------------
// Navigation capability
// ---------------------------------------------------------------------------

const navigate = (operation: "push" | "replace", url: string): EffectRequest =>
  ({ kind: "Navigation", correlationId: "nav-1" as CorrelationId, operation, url });

test("a Navigation push changes the URL and reports the resulting location", async () => {
  const { transport, results } = effectRunner([navigate("push", "/invoices/42?tab=history#totals")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
    assert.equal(window.location.pathname, "/invoices/42");
  });
  assert.deepEqual(results, [{
    kind: "NavigationResult",
    correlationId: "nav-1",
    // Split mechanically, never interpreted: the kernel does not know that
    // "/invoices/42" names an invoice.
    outcome: { kind: "Success", location: { origin: "http://localhost", path: "/invoices/42", query: "?tab=history", hash: "#totals" } },
  }]);
});

test("a Navigation replace leaves the history length alone, unlike push", async () => {
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    const before = window.history.length;
    const { transport } = effectRunner([navigate("replace", "/replaced")]);
    await new BrowserKernel(transport, document).start();
    await flush();
    assert.equal(window.location.pathname, "/replaced");
    assert.equal(window.history.length, before, "replace must not add a history entry");
  });
});

test("Back arrives as LocationChanged, not as the result of the effect that asked for it", async () => {
  const seen: BrowserToEngineMessage[] = [];
  const results: EffectResult[] = [];
  const transport = new ScriptedTransport((message) => {
    seen.push(message);
    if (message.kind === "Initialize") return respond({ effects: [navigate("push", "/second")] });
    if (message.kind === "EffectResult") {
      results.push(message.result);
      // Ask to go back only once the push has landed, so there is an entry to
      // go back to.
      if (message.result.kind === "NavigationResult" && message.result.outcome.kind === "Success") {
        return respond({ effects: [{ kind: "Navigation", correlationId: "nav-back" as CorrelationId, operation: "back" }] });
      }
    }
    return respond();
  });
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
    await flush();
    // back() only *asks*; the move itself is reported separately.
    assert.deepEqual(results.at(-1), { kind: "NavigationResult", correlationId: "nav-back", outcome: { kind: "Dispatched" } });
    const changed = seen.filter((message) => message.kind === "LocationChanged");
    assert.equal(changed.length, 1, "the browser's own move must reach the engine exactly once");
    assert.deepEqual(changed[0], { kind: "LocationChanged", location: { origin: "http://localhost", path: "/", query: "", hash: "" } });
  });
});

test("a cross-origin navigation is refused, and the page does not move", async () => {
  const { transport, results } = effectRunner([navigate("push", "https://elsewhere.example/steal")]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await new BrowserKernel(transport, document).start();
    await flush();
    assert.equal(window.location.origin, "http://localhost");
  });
  // Leaving the origin discards every piece of state the engine owns and
  // cannot be undone by a later transition. That is what <a href> is for.
  assert.deepEqual(results, [{ kind: "NavigationResult", correlationId: "nav-1", outcome: { kind: "Failure", reason: "not-same-origin" } }]);
});

test("an effect kind the kernel cannot run is reported, never silently dropped", async () => {
  const { sink, events } = collectDiagnostics();
  // Cast deliberately: TypeScript makes this unreachable, and the point of the
  // test is what happens when a hand-written or cross-language engine sends it
  // anyway. An effect that vanishes leaves the engine waiting forever, which
  // is the hardest Limen failure there is to diagnose.
  const bogus = { kind: "Geolocation", correlationId: "g-1" as CorrelationId } as unknown as EffectRequest;
  const { transport } = effectRunner([bogus]);
  await withDom(`<p>no bindings: these tests are about effects</p>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    await flush();
  });
  const errors = events.filter((event) => event.kind === "BridgeError");
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.kind === "BridgeError" && errors[0].phase, "effect");
  assert.ok(String(errors[0]?.kind === "BridgeError" && errors[0].detail).includes("Unsupported effect kind"));
  assert.ok(String(errors[0]?.kind === "BridgeError" && errors[0].detail).includes("Geolocation"));
});

// ---------------------------------------------------------------------------
// Checkboxes and radios
//
// `readValue()` returns `.value`, never `.checked`. That makes a checkbox and a
// radio behave differently in a way the recipes doc has to be right about, so
// both shapes it recommends are pinned here.
// ---------------------------------------------------------------------------

test("a checkbox reports its value attribute, not its checked state — so model the event as a toggle", async () => {
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") return respond({ view: { notifyEnabled: false } });
    return respond({ view: { notifyEnabled: true } });
  });
  await withDom(`<input type="checkbox" data-event="toggleNotify" data-bind-checked="notifyEnabled">`, async (document) => {
    await new BrowserKernel(transport, document).start();
    const box = document.querySelector("input")!;
    assert.equal(box.checked, false, "the projection drives .checked as a property");

    box.checked = true;
    box.dispatchEvent(new window.Event("change", { bubbles: true }));
    const last = transport.calls.at(-1);
    // "on" either way: the event carries no usable information about the tick,
    // which is exactly why the documented shape is "flip it", not "set it".
    assert.deepEqual(last?.kind === "Event" && last.event, { kind: "Event", name: "toggleNotify", value: "on" });

    await flush();
    assert.equal(box.checked, true, "the engine's answer is what sets it, not the click");
  });
});

test("a radio reports its own value, so one event name covers the whole group", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { isDaily: false, isWeekly: true } }));
  await withDom(
    `<input type="radio" name="freq" value="daily" data-event="selectFrequency" data-bind-checked="isDaily">
     <input type="radio" name="freq" value="weekly" data-event="selectFrequency" data-bind-checked="isWeekly">`,
    async (document) => {
      await new BrowserKernel(transport, document).start();
      const weekly = document.querySelectorAll("input")[1]!;
      weekly.checked = true;
      weekly.dispatchEvent(new window.Event("change", { bubbles: true }));
      const last = transport.calls.at(-1);
      assert.deepEqual(last?.kind === "Event" && last.event, { kind: "Event", name: "selectFrequency", value: "weekly" });
    },
  );
});

// ---------------------------------------------------------------------------
// Duplicate in-flight correlation ids (conformance negative vector, #32)
// ---------------------------------------------------------------------------

test("a second effect under a correlation id still in flight is refused, and the first still completes and can still be cancelled", async () => {
  const { sink, events } = collectDiagnostics();
  const correlationId = withCorrelation("dup");
  const gate = deferredValue<Response>();
  const fetched: string[] = [];
  const transport = new ScriptedTransport((message) => {
    if (message.kind === "Initialize") {
      return respond({ effects: [
        { kind: "Http", correlationId, method: "GET", url: "/first", timeoutMs: 10_000 },
        { kind: "Http", correlationId, method: "POST", url: "/second", timeoutMs: 10_000 },
      ] });
    }
    return respond();
  });
  await withFetch(async (url) => { fetched.push(String(url)); return gate.promise; }, async () => {
    await withDom(`<p></p>`, async (document) => {
      const started = new BrowserKernel(transport, document, sink).start();
      await flush();
      assert.deepEqual(fetched, ["/first"], "the duplicate never reached the network");
      assert.ok(events.some((event) => event.kind === "BridgeError" && event.phase === "protocol" && event.detail.includes("already in flight")));
      gate.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      await started;
      await flush();
      const results = transport.calls.filter((call) => call.kind === "EffectResult");
      assert.equal(results.length, 1, "exactly one answer for the one request that ran");
    });
  });
});

test("a correlation id may be reused once its earlier effect has completed", async () => {
  const correlationId = withCorrelation("again");
  const fetched: string[] = [];
  const transport = new ScriptedTransport((message, calls) => {
    if (message.kind === "Initialize") return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/one", timeoutMs: 1000 }] });
    if (message.kind === "EffectResult" && calls.filter((call) => call.kind === "EffectResult").length === 1) {
      return respond({ effects: [{ kind: "Http", correlationId, method: "GET", url: "/two", timeoutMs: 1000 }] });
    }
    return respond();
  });
  await withFetch(async (url) => { fetched.push(String(url)); return new Response("{}", { status: 200 }); }, async () => {
    await withDom(`<p></p>`, async (document) => {
      await new BrowserKernel(transport, document).start();
      await flush();
      await flush();
      assert.deepEqual(fetched, ["/one", "/two"]);
    });
  });
});

// ---------------------------------------------------------------------------
// Nested view lists (kemiller2002/limen#108, WI-0185): a ViewItem field may
// hold a list of ViewItems, repeated by a data-each inside a data-each row.
// Bindings, keys and events inside an inner row resolve against the innermost
// item.
// ---------------------------------------------------------------------------

const NESTED_PAGE = `
  <ol>
    <template data-each="questions" data-key="id">
      <li>
        <fieldset>
          <legend data-text="prompt"></legend>
          <template data-each="options" data-key="key">
            <label><input type="radio" data-event="answer" data-bind-checked="chosen"><span data-text="label"></span></label>
          </template>
        </fieldset>
      </li>
    </template>
  </ol>
  <button data-event="tick"></button>`;

type NestedOption = { key: string; label: string; chosen: boolean };
const question = (id: string, prompt: string, options: readonly NestedOption[]) => ({ id, prompt, options });
const option = (key: string, label: string, chosen = false): NestedOption => ({ key, label, chosen });

function nestedLabels(document: Document): string[][] {
  return Array.from(document.querySelectorAll("fieldset"), (fieldset) =>
    [fieldset.querySelector("legend")!.textContent ?? "", ...Array.from(fieldset.querySelectorAll("label span"), (span) => span.textContent ?? "")]);
}

test("a data-each inside a data-each row repeats the row's own list (GH-108)", async () => {
  const view = { questions: [question("q1", "Colour?", [option("q1:red", "Red"), option("q1:blue", "Blue")]), question("q2", "Size?", [option("q2:s", "Small")])] };
  const transport = new ScriptedTransport(() => respond({ view }));
  const { sink, events } = collectDiagnostics();
  await withDom(NESTED_PAGE, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    assert.deepEqual(events.filter((event) => event.kind === "BridgeError"), []);
    assert.deepEqual(nestedLabels(document), [["Colour?", "Red", "Blue"], ["Size?", "Small"]]);
    // Each inner row sits inside its own question's container, not beside it.
    assert.equal(document.querySelectorAll("li fieldset label").length, 3);
  });
});

test("an event from an inner row carries the inner item's key (GH-108)", async () => {
  const view = { questions: [question("q1", "Colour?", [option("q1:red", "Red"), option("q1:blue", "Blue")])] };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(NESTED_PAGE, async (document) => {
    await new BrowserKernel(transport, document).start();
    document.querySelectorAll("input")[1]!.dispatchEvent(new window.Event("change", { bubbles: true }));
    const last = transport.calls.at(-1);
    assert.equal(last?.kind === "Event" && last.event.name, "answer");
    assert.equal(last?.kind === "Event" && last.event.key, "q1:blue");
  });
});

test("an inner list adds, removes and reorders by key, keeping each row's node (GH-108)", async () => {
  let view: Record<string, unknown> = { questions: [question("q1", "Colour?", [option("a", "A"), option("b", "B"), option("c", "C")])] };
  const transport = new ScriptedTransport(() => respond({ view }));
  await withDom(NESTED_PAGE, async (document) => {
    await new BrowserKernel(transport, document).start();
    const [a, , c] = Array.from(document.querySelectorAll("label"));
    view = { questions: [question("q1", "Colour?", [option("c", "C", true), option("a", "A"), option("d", "D")])] };
    await tick(document);
    const after = Array.from(document.querySelectorAll("label"));
    assert.deepEqual(after.map((label) => label.textContent), ["C", "A", "D"]);
    assert.equal(after[0], c, "row c is the same node, moved");
    assert.equal(after[1], a, "row a is the same node");
    assert.equal(document.querySelectorAll("input")[0]!.checked, true, "inner bindings reapply against the inner item");
  });
});

// A WebAssembly engine's projection crosses as JSON and is decoded by the
// generated contract codec before the kernel sees it (src/hosts/
// dotnet-wasm-transport.ts). Until protocol 1.5 that decoder rejected an array
// in a ViewItem field, so an F#, C# or Rust engine could not send nested lists
// at all, and could not even construct one in its generated types.
test("a nested projection survives the generated wire decoder a WebAssembly transport uses (GH-108)", async () => {
  const view = { questions: [question("q1", "Colour?", [option("q1:red", "Red")])] };
  const wire = new ScriptedTransport(() => respond({ view }));
  const decoding: EngineTransport = {
    start: async () => {},
    dispatch: async (message) => decodeEngineResponse(JSON.stringify(await wire.dispatch(message)), "test engine"),
  };
  const { sink, events } = collectDiagnostics();
  await withDom(NESTED_PAGE, async (document) => {
    await new BrowserKernel(decoding, document, sink).start();
    assert.deepEqual(events.filter((event) => event.kind === "BridgeError").map((event) => event.kind === "BridgeError" && event.detail), []);
    assert.deepEqual(nestedLabels(document), [["Colour?", "Red"]]);
  });
});

test("a malformed inner list is refused before anything is written (GH-108)", async () => {
  let view: Record<string, unknown> = { questions: [question("q1", "Colour?", [option("a", "A")])] };
  const transport = new ScriptedTransport(() => respond({ view }));
  const { sink, events } = collectDiagnostics();
  await withDom(NESTED_PAGE, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    view = { questions: [{ id: "q1", prompt: "Changed?", options: [{ label: "no key" }] }] };
    await tick(document);
    const error = events.find((event) => event.kind === "BridgeError");
    assert.equal(error?.kind === "BridgeError" && error.phase, "projection");
    assert.match(error?.kind === "BridgeError" ? error.detail : "", /missing key field "key"/);
    assert.deepEqual(nestedLabels(document), [["Colour?", "A"]], "the outer row was not half updated");
  });
});

// ---------------------------------------------------------------------------
// A <template> mounts exactly one root element (WI-0185). A data-if whose
// template held a <div> of nested data-if templates followed by a <form>
// mounted the <div> and silently dropped the <form> — in Aevor it hid the GM
// ruling form. Extra roots are now a binding error at start(), as documented.
// ---------------------------------------------------------------------------

test("a data-if template with a second root element is a binding error, not a silent drop (WI-0185)", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { isGm: true, canStart: true } }));
  const { sink, events } = collectDiagnostics();
  await withDom(`
    <template data-if="isGm">
      <div role="group"><template data-if="canStart"><button>Start</button></template></div>
      <form id="ruling-form"><input></form>
    </template>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const error = events.find((event) => event.kind === "BridgeError");
    assert.equal(error?.kind === "BridgeError" && error.phase, "binding");
    assert.match(error?.kind === "BridgeError" ? error.detail : "", /data-if="isGm" template must contain exactly one root element, but has 2: <div>, <form>/);
    assert.equal(transport.calls.length, 0, "Initialize is not dispatched when binding failed");
  });
});

test("a second root in a nested template is refused at start(), before it could ever mount (WI-0185)", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { rows: [] } }));
  const { sink, events } = collectDiagnostics();
  await withDom(`
    <ul><template data-each="rows" data-key="id">
      <li><template data-if="open"><fieldset></fieldset><p>hint</p></template></li>
    </template></ul>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const error = events.find((event) => event.kind === "BridgeError");
    assert.equal(error?.kind === "BridgeError" && error.phase, "binding");
    assert.match(error?.kind === "BridgeError" ? error.detail : "", /data-if="open" template must contain exactly one root element, but has 2: <fieldset>, <p>/);
  });
});

test("text beside a template's root is refused too, rather than dropped (WI-0185)", async () => {
  const transport = new ScriptedTransport(() => respond());
  const { sink, events } = collectDiagnostics();
  await withDom(`<ul><template data-each="rows" data-key="id"><li>row</li> and a stray note</template></ul>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    const error = events.find((event) => event.kind === "BridgeError");
    assert.match(error?.kind === "BridgeError" ? error.detail : "", /data-each="rows" template must contain exactly one root element, but has text beside it/);
  });
});

test("a template with one root, comments and whitespace still binds (WI-0185)", async () => {
  const transport = new ScriptedTransport(() => respond({ view: { open: true } }));
  const { sink, events } = collectDiagnostics();
  await withDom(`<template data-if="open">
      <!-- a note -->
      <p id="only">shown</p>
    </template>`, async (document) => {
    await new BrowserKernel(transport, document, sink).start();
    assert.deepEqual(events.filter((event) => event.kind === "BridgeError"), []);
    assert.equal(document.getElementById("only")?.textContent, "shown");
  });
});
