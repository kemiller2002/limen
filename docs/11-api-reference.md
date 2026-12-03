# API reference

**What this answers:** exact signatures, semantics, and failure modes of
everything a consumer uses.

Source of truth: [`src/protocol.ts`](https://github.com/kemiller2002/limen/blob/main/src/protocol.ts),
[`src/kernel/browser-kernel.ts`](https://github.com/kemiller2002/limen/blob/main/src/kernel/browser-kernel.ts),
[`src/kernel/diagnostics.ts`](https://github.com/kemiller2002/limen/blob/main/src/kernel/diagnostics.ts),
[`src/federation.ts`](https://github.com/kemiller2002/limen/blob/main/src/federation.ts),
[`src/index.ts`](https://github.com/kemiller2002/limen/blob/main/src/index.ts).

---

## Stability tiers

Know what you are allowed to depend on.

| Tier | What | Examples |
| --- | --- | --- |
| **Stable public interface** | The contract consumers build on. Changes are breaking. | `BrowserKernel`, `EngineTransport`, `SemanticEvent`, `ViewState`, `EffectRequest`, `EffectResult`, `EffectOutcome`, `StorageOutcome`, `ClipboardOutcome`, `NavigationOutcome`, `BrowserLocation`, `Capability`, `PROTOCOL_VERSION`, the six `data-*` attributes (`data-key` is a modifier of `data-each`, not a seventh) |
| **Supported extension point** | Designed to be implemented or supplied by you. | `EngineTransport`, `DiagnosticsSink`, `FederatedModuleTransport`, `FederationDiagnosticsSink` |
| **Optional, stable** | Supported, but not Core: never exported from the root, never needed to use Limen. | from `…/federation`: `ModuleFederation`, `ModuleManifest`, `FederationEnvelope`, `FEDERATION_PROTOCOL_VERSION`; from `…/capabilities/<name>`: each pack's provider |
| **Reference implementation** | Ships, but is this repo's demo. Do **not** build on it. | `DirectTypeScriptTransport`, `ReferenceEngine`, `project`, `State`, `Command`, `TransitionResult`, `EmailAddress` |
| **Internal** | Private; may change without notice. | every `#`-prefixed member of `BrowserKernel`, `Scope`/binding types, `TRIGGER_BY_TAG`, `BOOLEAN_PROPS` |
| **Experimental** | None currently. | — |
| **Deprecated** | None currently. | — |

### Stability and compatibility

- **Versioning**: semver. Currently `0.x`, so the protocol **may change in a
  minor release**. Pin an exact version if that matters to you.
- **`PROTOCOL_VERSION`** is `1`. The kernel sends it in `Initialize`; an engine
  should reject a version it does not understand. It is two lines, and worth
  writing so a future kernel cannot silently drive an engine that predates it:

  ```ts
  case "Initialize":
    if (message.protocolVersion !== PROTOCOL_VERSION) throw new Error("Unsupported protocol version");
    // …
  ```

  The throw surfaces as `BridgeError { phase: "dispatch" }` rather than
  crashing the page.
- **Federation compatibility is versioned independently** by
  `FEDERATION_PROTOCOL_VERSION` (currently `1`). A federation wire-format
  break does not by itself change the browser/engine protocol version.
- **No written breaking-change policy exists** for `0.x` beyond semver itself.
  That is a genuine gap, not an implied guarantee — see
  [DOCUMENTATION-AUDIT.md](https://github.com/kemiller2002/limen/blob/main/docs/DOCUMENTATION-AUDIT.md).
- **Browsers**: ES2022 modules, `fetch`, `AbortController`, `AbortSignal.reason`,
  `<template>`. Chrome/Edge 98+, Firefox 97+, Safari 15.4+.
- **Node** ≥ 22 to build and test. **TypeScript** ≥ 5.9 for the types.
- **Runtime dependencies**: none.

---

## Entry points

```ts
import { BrowserKernel } from "@echelon-foundry/limen";
import type { ViewState } from "@echelon-foundry/limen/protocol";
```

| Specifier | Contents |
| --- | --- |
| `@echelon-foundry/limen` | **Limen Core only** ([`src/index.ts`](https://github.com/kemiller2002/limen/blob/main/src/index.ts)): the kernel, the boundary messages, the four built-in effect families, the optional-capability seam, compatibility. Every name belongs to an approved export family of [`architecture/core.json`](https://github.com/kemiller2002/limen/blob/main/architecture/core.json); nothing it loads is optional code |
| `…/protocol` | the protocol types |
| `…/contract` | the generated Core codec (decoders and encoders) |
| `…/capabilities` | the optional-capability seam (`defineCapability`) |
| `…/kernel` | `BrowserKernel` alone |
| `…/capabilities/<name>` | an optional capability pack — see [24](https://github.com/kemiller2002/limen/blob/main/docs/24-contract-and-capabilities.md) |
| `…/reference-engine` | *optional, reference only:* `ReferenceEngine`, `project`, `DirectTypeScriptTransport` and the demo domain types |
| `…/federation` | *optional:* multi-engine manifests, envelopes, lifecycle and `ModuleFederation` |

Federation and the reference engine were exported from the root until
kemiller2002/limen#61; import them from their
subpaths (migration table in
[18](https://github.com/kemiller2002/limen/blob/main/docs/18-naming-and-compatibility.md#root-entrypoint-core-only)).

`moduleResolution` must be `"bundler"`, `"node16"`, or `"nodenext"`; older modes
do not read `exports`.

---

## `BrowserKernel`

The bridge. One per page.

```ts
class BrowserKernel {
  constructor(transport: EngineTransport, document: Document, diagnostics?: DiagnosticsSink);
  readonly transport: EngineTransport;
  readonly document: Document;
  readonly status: KernelStatus; // "unstarted" | "starting" | "running" | "incompatible" | "faulted" | "disposed"
  start(): Promise<void>;
  dispose(): void;
}
```

### `constructor(transport, document, diagnostics?)`

| Parameter | Type | Notes |
| --- | --- | --- |
| `transport` | `EngineTransport` | your engine. Required. |
| `document` | `Document` | normally the global `document`; injectable for tests. |
| `diagnostics` | `DiagnosticsSink` | optional. **Defaults to a no-op** — without it, bridge errors are silent. |

Construction is inert: nothing is bound, dispatched, or touched until `start()`.

### `start(): Promise<void>`

Performs, in order:

1. `await transport.start()` — **if this rejects, reports
   `BridgeError { phase: "dispatch" }` and returns. Nothing is bound.**
2. Recursively binds `document.body`, collecting all `data-*` bindings. **If a
   binding is malformed** — `data-each` without `data-key`, a `data-if` on a
   non-`<template>` element, a template with more than one root — it reports
   `BridgeError { phase: "binding" }` and returns without dispatching
   `Initialize`.
3. Registers one `popstate` listener on `window`, which sends
   `LocationChanged` whenever the browser moves through history on its own.
4. Dispatches `Initialize { protocolVersion: 1, capabilities: [...], location }`,
   where `location` is the URL the page was loaded at.

**Never rejects.** All failures go to diagnostics. The page stays at its
placeholder content, which is the visible symptom of a failure in step 1 or 2.

**Call exactly once.** A second call re-binds the document and double-registers
every listener, so each event dispatches twice.

```ts
const kernel = new BrowserKernel(createTransport(), document, {
  report(event) { if (event.kind === "BridgeError") console.error(event.phase, event.detail); },
});
await kernel.start();
```

**Common mistakes**: calling `start()` again to force a re-render (trigger a
real event instead); expecting a throw on failure (install a sink); binding
elements added to the DOM afterwards (only `data-if`/`data-each` add bindable
content later).

**`dispose()`** ends a kernel for a host that replaces it: it removes every
listener, aborts in-flight effects without delivering their results, and makes
the kernel silent. It does not touch the DOM. For a normal page load you never
call it. See
[03-kernel-lifecycle.md](https://github.com/kemiller2002/limen/blob/main/docs/03-kernel-lifecycle.md#status-and-shutdown).

---

## `EngineTransport`

The extension point. Implementing this is how you write an application.

```ts
interface EngineTransport {
  start(): Promise<void>;
  dispatch(message: BrowserToEngineMessage): Promise<EngineToBrowserMessage>;
}
```

### `start()`

Called once, first. Where a WebAssembly transport would fetch and instantiate
its module. For an in-process engine, an empty async function.

A rejection aborts kernel startup entirely.

### `dispatch(message)`

Called for **every** message: `Initialize`, each `Event`, and each
`EffectResult`. Must resolve to a complete `EngineToBrowserMessage`.

- Must return a **complete** `ViewState` every time — it is not a patch.
- May return effects, including from `Initialize`.
- A rejection is caught, reported as `BridgeError { phase: "dispatch" }`, and
  leaves the DOM unchanged.

```ts
export function createTransport(): EngineTransport {
  let state = initialState;
  return {
    async start(): Promise<void> {},
    async dispatch(message: BrowserToEngineMessage): Promise<EngineToBrowserMessage> {
      if (message.kind === "Event") state = transition(state, eventToCommand(message.event.name));
      return { view: project(state), effects: [], cancellations: [] };
    },
  };
}
```

**Common mistakes**: returning a partial view (bound keys must all be present);
performing effects yourself instead of requesting them; forgetting that
`Initialize` also needs a view.

---

## `ModuleFederation`

The application-engine composition layer for applications that need multiple
independently loaded engines or WASM binaries. It does not replace
`BrowserKernel`; it sits on the application side of the Limen boundary.

```ts
const federation = new ModuleFederation(
  [timeEntryTransport, billingTransport],
  {
    availableCapabilities: ["storage.write"],
    diagnostics: {
      report(event) {
        console.log(event);
      },
    },
  },
);

await federation.startAll();

await federation.exchange({
  protocolVersion: FEDERATION_PROTOCOL_VERSION,
  source: timeEntryModuleId,
  target: billingModuleId,
  correlationId,
  kind: "TransitionRequest",
  contract: submitContract,
  contractVersion: 1,
  capabilities: [],
  evidence: [],
  payload: { entryId: "TE-42" },
});
```

### `FEDERATION_PROTOCOL_VERSION`

Currently `1`. It versions the federation envelope/lifecycle contract and is
independent of the browser/engine `PROTOCOL_VERSION`. Like the wire types
below, it is generated from `contract/federation.contract.json`, which also
generates the F#, C# and Rust bindings.

### `ModuleManifest`

Declares a module's identity, semantic version, accepted/emitted contract
version ranges, required capabilities, dependencies and routes. Registration
rejects duplicate IDs and protocol/contract-range errors.

### `FederatedModuleTransport`

```ts
interface FederatedModuleTransport {
  readonly manifest: ModuleManifest;
  load(): Promise<void>;
  initialize(context: ModuleInitialization): Promise<void>;
  restore(snapshot: JsonValue | null): Promise<void>;
  activate(): Promise<void>;
  dispatch(envelope: FederationEnvelope): Promise<ModuleDispatchResult>;
  suspend(): Promise<void>;
  snapshot(): Promise<JsonValue | null>;
  unload(): Promise<void>;
}
```

Lifecycle is strict:
`load → initialize → restore → activate → suspend → snapshot → unload`.
A transport exception moves that module to `Faulted` and surfaces
`FederationError { code: "TransportFailure" }`. Limen does not guess whether
or how the module should recover.

### `FederationEnvelope`

A JSON-safe, versioned cross-module message. It carries source/optional target,
correlation and optional causation/idempotency information, message kind,
contract/version, optional expected state version, capabilities, evidence and
payload. It is the contract's `FederationEnvelope`, generated: the payload is
`unknown` until the receiving module narrows it by the contract the envelope
names. The generated strict decoder is `decodeFederationEnvelope`, in
`dist/federation/generated/federation.codec.js`.

The host decodes everything a module returns with the generated codec before
routing any of it. Output outside the contract is
`FederationError { code: "InvalidEnvelope" }`, and its message names the path,
for example `$.emitted[0].extra`. A manifest outside the contract is
`InvalidManifest`, and a wrong protocol version is still `ProtocolMismatch`.

Only `DomainEvent` may omit `target`. Untargeted domain events fan out to
active compatible consumers. Other kinds require an explicit target.

### `startAvailable(snapshots?)`

Starts as much of the registered module graph as can legally run. It preserves
dependency order, continues independent modules after a transport fault, and
returns:

```ts
type FederationStartReport = {
  active: readonly ModuleId[];
  faulted: readonly ModuleId[];
  blocked: readonly FederationStartupBlock[];
};
```

A blocked module remains unloaded. Reasons are `MissingDependency`,
`DependencyUnavailable`, `MissingCapability`, or `UnavailableState`.
Dependency cycles still reject because they are an invalid graph, not a runtime
availability condition.

Use `startAll()` when fail-fast startup is desired. Existing `startAll()`
semantics are unchanged.

### federation diagnostics

`FederationOptions.diagnostics` accepts a `FederationDiagnosticsSink`.
The default is `noopFederationDiagnostics`.

`ModuleFault` reports module identity, failed transport operation, previous
lifecycle state, and a payload-free envelope summary for dispatch failures.
`ModuleStartupBlocked` reports the mechanical reason a module was not started.
Diagnostic sink exceptions are swallowed so observability cannot become
federation control flow.

### `exchange(envelope, options?)`

Validates the source's emitted contract, the target's accepted contract, module
activity and source identity, then delivers emitted envelopes until the exchange
settles. A configurable delivery bound rejects cycles instead of allowing
unbounded message chatter.

The coordinator validates transport facts only. It never decides whether a
domain transition is legal.

### `FederationError`

Stable error codes currently include duplicate/unknown modules, protocol or
manifest errors, dependency/capability failures, illegal lifecycle order,
inactive modules, emitted/accepted contract mismatches, missing targets, source
identity violations, delivery-limit exhaustion, and `TransportFailure`.

For `TransportFailure`, the original transport exception is available as
`FederationError.cause`. It is deliberately not copied into
`FederationDiagnosticEvent`, where it could contain domain or sensitive data.

Full semantics and design rules:
[WASM federation](23-wasm-federation.md).

---

## Messages

### `BrowserToEngineMessage`

```ts
type Capability = "Http" | "Storage" | "Clipboard" | "Navigation";

type BrowserToEngineMessage =
  | { kind: "Initialize"; protocolVersion: 1; capabilities: readonly Capability[]; location: BrowserLocation; handshake?: HostHandshake }
  | { kind: "Event";           event:    SemanticEvent }
  | { kind: "EffectResult";    result:   EffectResult }
  | { kind: "LocationChanged"; location: BrowserLocation }
  | { kind: "CapabilityFact";  capability: CapabilityId; version: number; fact: unknown };
```

`capabilities` lists what the **kernel implements** — not what this browser will
permit. Availability and permission are reported per effect, in that effect's
own outcome. Do not use this list to pre-disable a control.

`LocationChanged` is the one message nobody requested: the browser moved on its
own (Back, Forward, a gesture). It is not an `EffectResult` because nothing
correlates it. An engine may ignore it; it simply will not react to Back.

**Failure behavior**: an engine whose `dispatch` throws on an unrecognised
message kind will break on a `LocationChanged` it did not expect. Handle it, or
return the current projection unchanged.

### `EngineToBrowserMessage`

```ts
type EngineToBrowserMessage = {
  readonly view:          ViewState;
  readonly effects:       readonly EffectRequest[];
  readonly cancellations: readonly CorrelationId[];
};
```

All three fields are required. Use `[]` for empty.

Applied in order: **view first**, then cancellations, then effects — all effects
concurrently. So the UI updates before slow work begins.

### `SemanticEvent`

```ts
type SemanticEvent = {
  readonly kind: "Event";
  readonly name:   string;   // the data-event value, verbatim
  readonly key?:   string;   // enclosing data-each item's key
  readonly value?: string;   // .value of an input/select/textarea
  readonly checked?: boolean;           // 1.2: checkbox / radio checked state
  readonly values?: readonly string[];  // 1.2: multi-select selected; checkbox group checked
  readonly submitter?: string;          // 1.2: name of the submitting button
};
```

`value` is always a string, even for `type="number"`. No element id, no DOM
node, no event object. The three 1.2 fields are sent only to an engine whose
handshake answered protocol 1.2 or later; a 1.1 or legacy engine receives
exactly the 1.1 shape.

---

## View types

```ts
type ViewPrimitive = string | number | boolean | readonly ViewItem[]; // an item field; a list from protocol 1.5
type ViewItem      = { readonly [field: string]: ViewPrimitive };
type ViewValue     = string | number | boolean | readonly ViewItem[];
type ViewState     = { readonly [key: string]: ViewValue };
```

From protocol 1.5 a `ViewItem` field may hold a list of `ViewItem`s, repeated
by a `data-each` inside a `data-each` row (#108); see
[06-rendering.md](https://github.com/kemiller2002/limen/blob/main/docs/06-rendering.md#nested-lists-protocol-15). The generated F#,
C# and Rust bindings express it as a fourth `ViewPrimitive` case, `Items`; the
name is kept so that existing engines building items from `Text`, `Number` and
`Flag` compile unchanged.

| Binding | Requires | If wrong |
| --- | --- | --- |
| `data-text` | a scalar | **throws** — `View value for "x" is missing or not scalar` |
| `data-bind-*` | a scalar | **throws** |
| `data-if` | anything | missing ⇒ falsy ⇒ **silently unmounted** |
| `data-each` | an array | **throws** — `requires an array view value` |

That asymmetry on `data-if` is the most common silent failure. See
[16-troubleshooting.md](16-troubleshooting.md).

---

## Effects

### `CorrelationId`

```ts
type CorrelationId = string & { readonly __correlationId: unique symbol };
```

A branded string — construct with `"load-1" as CorrelationId`. The brand exists
so an arbitrary string cannot be passed by accident.

### `HttpEffectRequest`

```ts
type HttpEffectRequest = {
  readonly kind: "Http";
  readonly correlationId: CorrelationId;
  readonly method: "GET" | "PUT" | "POST" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;      // pre-serialized; never interpreted
  readonly timeoutMs: number;  // required
  readonly response?: "json" | "text" | "base64" | "none";      // 1.3; absent = json
  readonly responseHeaders?: readonly string[];                 // 1.3
  readonly credentials?: "omit" | "same-origin" | "include";    // 1.3; absent = browser default
  readonly xsrf?: { readonly cookie: string; readonly header: string }; // 1.3; same-origin only
};
```

Headers merge over the kernel's `accept: application/json` (sent only for the
`json` representation); yours win. Headers, body, cookies and returned header
values are **never** included in diagnostics. The 1.3 options are in
[43-http-profiles.md](https://github.com/kemiller2002/limen/blob/main/docs/43-http-profiles.md).

### `StorageEffectRequest`

```ts
type StorageEffectRequest =
  | { kind: "Storage"; correlationId; operation: "get";    key: string }
  | { kind: "Storage"; correlationId; operation: "set";    key: string; value: string }
  | { kind: "Storage"; correlationId; operation: "remove"; key: string };
```

`localStorage` only.

### `EffectOutcome` (Http)

```ts
type EffectOutcome =
  | { kind: "Success";        status: number; body: unknown; headers?: Readonly<Record<string, string>> }
  | { kind: "Failure";        reason: "network" | "aborted" | "invalid-response" | "too-large"; status?: number }
  | { kind: "Cancelled" }
  | { kind: "OutcomeUnknown"; reason: "timeout-after-dispatch" | "connection-lost" };
```

| Outcome | Produced when |
| --- | --- |
| `Success` | a response arrived **and its body was read as the request asked** (`.json()` parsed, by default) — any status, including 500 |
| `Failure { too-large, status }` | a `text` or `base64` body passed `MAX_HTTP_TEXT_BYTES` (8 MiB) |
| `Failure { network }` | `fetch` threw and was not aborted, and nothing can have changed: the method is `GET`, `HEAD` or `OPTIONS`, or the browser was offline when the request was made. **No `status`** — nothing came back |
| `OutcomeUnknown { connection-lost }` | protocol 1.4: `fetch` threw for `POST`, `PUT`, `PATCH` or `DELETE` while the browser was online. The server may have it, possibly twice. A 1.3 engine hears `timeout-after-dispatch` instead |
| `Failure { invalid-response, status }` | a response arrived but would not decode. **Carries the status** |

> **`status` is present exactly when a response was received.** Its absence
> means nothing came back. This matters more than it looks: most servers return
> **HTML** error pages, so a 404 or 500 usually arrives as
> `Failure { invalid-response, status: 404 }` rather than as a `Success`. Without
> the status, that would be indistinguishable from a `200` carrying malformed
> JSON — and the first is often worth retrying while the second never is.
| `Failure { aborted }` | aborted for neither `"cancelled"` nor `"timeout"` |
| `Cancelled` | aborted with reason `"cancelled"` |
| `OutcomeUnknown` | aborted with reason `"timeout"` — **never a `Failure`** |

`body` is `unknown`: parsed, not validated. Narrow it yourself.

### `StorageOutcome`

```ts
type StorageOutcome =
  | { kind: "Success"; value: string | null }
  | { kind: "Failure"; reason: "unavailable" | "quota-exceeded" };
```

`value` is the read value for `get` (`null` = absent, a normal outcome);
`null`/unused for `set`/`remove`. No `OutcomeUnknown` — a single `localStorage`
call is atomic.

### `ClipboardEffectRequest`

*Available since 0.6.1.*

```ts
type ClipboardEffectRequest = {
  kind: "Clipboard";
  correlationId: CorrelationId;
  operation: "writeText";   // write-only; there is no readText
  text: string;             // never surfaced in a DiagnosticEvent
};
```

**Failure behavior**: `denied` (the browser refused this attempt — usually a
stale user gesture; a retry often works), `unavailable` (no Clipboard API in
this browser or context — a retry never works), `unknown`.

**Common mistake**: offering a retry for `unavailable`. Full guide:
[clipboard.md](https://github.com/kemiller2002/limen/blob/main/docs/clipboard.md).

### `ClipboardOutcome`

```ts
type ClipboardOutcome =
  | { kind: "Success" }
  | { kind: "Failure"; reason: "denied" | "unavailable" | "unknown" };
```

No payload on success, and no `OutcomeUnknown`: a refused write did not happen.

### `NavigationEffectRequest`

*Available since 0.6.1.*

```ts
type NavigationEffectRequest =
  | { kind: "Navigation"; correlationId; operation: "push";    url: string }
  | { kind: "Navigation"; correlationId; operation: "replace"; url: string }
  | { kind: "Navigation"; correlationId; operation: "back" }
  | { kind: "Navigation"; correlationId; operation: "forward" };
```

`url` must be same-origin; anything else is refused with `not-same-origin` and
the page does not move. No history state object is stored — the engine already
owns the state a URL stands for.

**Common mistake**: requesting a navigation in response to `LocationChanged`.
The browser has already moved; pushing again traps the user. Full guide:
[routing.md](https://github.com/kemiller2002/limen/blob/main/docs/routing.md).

### `NavigationOutcome`

```ts
type NavigationOutcome =
  | { kind: "Success"; location: BrowserLocation }   // push/replace
  | { kind: "Dispatched" }                           // back/forward: asked, not moved
  | { kind: "Failure"; reason: "unavailable" | "not-same-origin" };
```

`Dispatched` is not a weaker `Success`. `back`/`forward` only ask; the move
arrives later as `LocationChanged`, or never, if there was nowhere to go.

### `BrowserLocation`

*Available since 0.6.1.*

```ts
type BrowserLocation = {
  path:  string;   // "/invoices/42"       — always begins with "/"
  query: string;   // "?tab=history" or "" — leading "?" included
  hash:  string;   // "#totals" or ""      — leading "#" included
};
```

Split mechanically by the kernel and not interpreted further. The origin is
deliberately absent.

### `EffectResult`

```ts
type EffectResult =
  | { kind: "HttpResult";       correlationId: CorrelationId; outcome: EffectOutcome }
  | { kind: "StorageResult";    correlationId: CorrelationId; outcome: StorageOutcome }
  | { kind: "ClipboardResult";  correlationId: CorrelationId; outcome: ClipboardOutcome }
  | { kind: "NavigationResult"; correlationId: CorrelationId; outcome: NavigationOutcome }
  | { kind: "CapabilityResult"; correlationId: CorrelationId; capability: CapabilityId; version: number; outcome: CapabilityOutcome };
```

An effect kind the kernel does not implement produces **no result at all** — it
is reported as `BridgeError { phase: "effect" }`. An engine waiting on that
correlation id waits forever, which is why it is reported loudly.

---

## `DiagnosticsSink`

```ts
interface DiagnosticsSink { report(event: DiagnosticEvent): void; }

type DiagnosticEvent =
  | { kind: "BridgeError";  phase: "dispatch" | "binding" | "projection" | "effect" | "protocol"; detail: string }
  | { kind: "EffectTiming"; correlationId: CorrelationId; durationMs: number }
  | { kind: "Handshake";    verdict: HandshakeVerdict }    // reported once, after Initialize
  | { kind: "Hydration";    binding: string; adopted: number; discarded: readonly string[] };  // once per binding with server-rendered markup (docs/54)

const noopDiagnostics: DiagnosticsSink;   // the default
```

Bridge mechanism only — never domain meaning. `report` should not throw and
should be cheap. **Do not log raw effect objects**; headers carry credentials.

---

## Reference-only exports

```ts
class DirectTypeScriptTransport implements EngineTransport { … }
class ReferenceEngine { get state(): State; handle(m): EngineToBrowserMessage; }
function project(state: State): ViewState;
```

⚠️ **`DirectTypeScriptTransport` is hard-wired to this repository's demo domain**
(email availability). It understands exactly two event names — `emailChanged`
and `checkAvailability` — and throws on anything else. It is not a base class
and not a starting point. Write your own `EngineTransport`; it is about eight
lines ([02-getting-started.md](https://github.com/kemiller2002/limen/blob/main/docs/02-getting-started.md)).

`ReferenceEngine.handle()` also throws on a `StorageResult`, because its domain
never requests a Storage effect.

---

## The `data-*` vocabulary

The kernel's complete DOM surface.

| Attribute | Purpose | Notes |
| --- | --- | --- |
| `data-event="name"` | dispatch `SemanticEvent { name }` | trigger defaults by tag |
| `data-on="type"` | override the DOM event type | any type; no allow-list |
| `data-text="key"` | `textContent = view[key]` | throws if missing/non-scalar |
| `data-bind-<attr>="key"` | set attribute or property | see below |
| `data-if="key"` | mount/unmount a `<template>` | **`<template>` only**; exactly one root element (a second is a `binding` error); missing key ⇒ falsy |
| `data-each="key"` | repeat a `<template>` | **`<template>` only**; **requires `data-key`**; exactly one root element; may nest inside a row (1.5) |
| `data-key="field"` | item identity for `data-each` | must be stable and unique |

Default triggers: `<form>` → `submit` (with `preventDefault`);
`<input>`/`<select>`/`<textarea>` → `change`; everything else → `click`.

`data-bind-` targets: `disabled`, `checked`, `selected`, `hidden`, `open` are
set as **boolean properties**; `value` is set as a property and skipped if
unchanged; URL attributes (`href`, `src`, `action`, `formaction`, …) are written
only for `http:`, `https:`, `mailto:`, `tel:` or relative URLs, and otherwise
removed with a `projection` BridgeError that omits the value; `on*`, `style`,
`srcdoc`, `srcset`, `ping` and `is` are refused at `start()` with a `binding`
BridgeError, as is any `data-text`/`data-bind-*` on `<script>`, `<style>`,
`<iframe>`, `<object>`, `<embed>`, `<base>`, `<meta>`, `<link>` or SVG
animation elements (except page metadata: `content` on a descriptive
`<meta name>`, and `href` on `<link rel="canonical"|"alternate">`);
everything else uses `setAttribute`. `<head>` is bound like `<body>`. See
[29-binding-security.md](https://github.com/kemiller2002/limen/blob/main/docs/29-binding-security.md).

---

## Related

- [05-events-and-dispatch.md](https://github.com/kemiller2002/limen/blob/main/docs/05-events-and-dispatch.md) — the inbound half
- [06-rendering.md](https://github.com/kemiller2002/limen/blob/main/docs/06-rendering.md) — the outbound half
- [07-effects-and-browser-interop.md](https://github.com/kemiller2002/limen/blob/main/docs/07-effects-and-browser-interop.md) — effects
- [glossary.md](glossary.md) — terminology
