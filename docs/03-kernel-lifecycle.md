# Kernel lifecycle

**What this answers:** exactly what happens from page load through an
interaction and back to the screen, verified step by step against
[`src/kernel/browser-kernel.ts`](../src/kernel/browser-kernel.ts).

---

## Startup, step by step

### 1. The browser loads the HTML

Ordinary parsing. The kernel is not involved. Whatever placeholder text your
markup contains is what is on screen at this moment.

### 2. The module script runs

```html
<script type="module" src="./dist/main.js"></script>
```

`type="module"` is deferred by default, so this runs after the document is
parsed — which is why `document.body` is guaranteed to exist in the next step.

### 3. The kernel is constructed

```ts
new BrowserKernel(transport, document, diagnostics?)
```

The constructor only stores its three arguments. Nothing is bound, nothing is
dispatched, no DOM is touched. Construction is inert; `start()` does the work.

The third argument is optional and defaults to a no-op
([`diagnostics.ts`](../src/kernel/diagnostics.ts)).

### 4. `start()` starts the transport

```ts
try {
  await this.transport.start();
} catch (error) {
  this.#diagnostics.report({ kind: "BridgeError", phase: "dispatch", detail: String(error) });
  return;                       // ← no binding, no Initialize
}
```

This is where a real WebAssembly transport would fetch and instantiate its
module. `DirectTypeScriptTransport.start()` is an empty async function, because
an in-process engine has nothing to load.

**If `start()` rejects, the kernel stops here.** No bindings are created, no
`Initialize` is dispatched, and the page stays at its placeholder content. The
failure is reported to diagnostics and nothing is thrown. A page that renders
placeholder text forever, with a `BridgeError` in diagnostics, means this.

### 5. The DOM is scanned once

```ts
this.#bindElement(this.document.body, this.#root, undefined);
```

A single recursive walk of `document.body` collects every binding into a
`Scope`:

| Found | Recorded as |
| --- | --- |
| `<template data-if="key">` | replaced by a comment anchor; template kept for later mounting |
| `<template data-each="key" data-key="field">` | replaced by a comment anchor; requires `data-key` or it throws |
| `data-event` | a DOM listener is attached now |
| `data-text` | a text binding |
| `data-bind-<attr>` | an attribute binding |

Two consequences worth knowing:

- **Binding happens exactly once.** Elements added to the DOM later by anything
  other than `data-if`/`data-each` are invisible to the kernel forever.
- **`<template>` elements are removed from the document** and replaced by
  comment anchors. Their content is inert until mounted.

### 6. A `popstate` listener is registered

```ts
window.addEventListener("popstate", () => {
  void this.#send({ kind: "LocationChanged", location: readLocation() });
});
```

From here on, a Back or Forward the user performs reaches the engine as
`LocationChanged`. It is registered before `Initialize` so no move can be
missed. An engine that does not route simply never reacts to it.

### 7. `Initialize` is dispatched

```ts
await this.#send({
  kind: "Initialize",
  protocolVersion: PROTOCOL_VERSION,   // 1
  capabilities: ["Http", "Storage", "Clipboard", "Navigation"],
  location: readLocation(),            // the URL the page was loaded at
});
```

`capabilities` tells the engine which effect kinds this kernel can actually
perform. An engine should refuse to request anything not listed. It is **not** a
permission check: a clipboard write can still be denied and `localStorage` can
still be unavailable, and those are reported in the effect's own outcome.

`location` is delivered once, here, so a routing engine can choose its first
state from the address bar instead of rendering a default and then correcting
itself — visible as a flash, and wrong if the default screen starts a fetch.

The engine's reply is an ordinary `EngineToBrowserMessage`, so the first paint
follows the same path as every later one — and **it may carry effects**.
[`examples/06-time-entries/`](../examples/06-time-entries/) issues its initial
`GET` right here, which is why the list loads with no user interaction.

### 8. The first projection is applied

The DOM now matches the engine's initial state. Startup is complete.

---

## The round trip

Every interaction after startup follows one path. There are no alternatives —
`#send()` is the only way a message reaches the engine.

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant D as DOM
    participant K as BrowserKernel
    participant E as Engine
    participant X as Network / Storage

    U->>D: clicks a button
    D->>K: DOM event fires on the bound listener
    Note over K: if the trigger is "submit",<br/>preventDefault() and reportValidity()<br/>then flush pending field edits
    K->>K: read .value if the element has one
    K->>E: dispatch Event { name, key?, value? }
    E->>E: eventToCommand → transition(state, command)
    E-->>K: { view, effects, cancellations }
    K->>D: apply view (text, attributes, mount/unmount, lists)
    K->>K: abort any cancelled in-flight effects
    K->>X: perform each requested effect
    X-->>K: response / throw / abort
    K->>K: classify: Success | Failure | Cancelled | OutcomeUnknown
    K->>E: dispatch EffectResult { correlationId, outcome }
    E-->>K: { view, effects, cancellations }
    K->>D: apply the new view
```

Note steps 10–15: an effect result is a **second, independent round trip**. It
is not a return value. This is why one click can repaint the screen twice —
once to show "Saving…", once to show the result.

### Ordering inside a single response

`#send()` does three things in a fixed order:

1. **Apply the view.** If this throws — a bound key missing from the projection,
   say — it is reported and the round trip stops. Effects are *not* performed.
2. **Process cancellations.** Each named `correlationId` has its
   `AbortController` aborted with reason `"cancelled"`.
3. **Perform effects**, all concurrently (`Promise.all`).

The order matters: the UI updates before slow work starts, so "Saving…" appears
immediately rather than after the network settles.

### Form submission has an extra step

When the trigger is `submit`, `#fire` does two things first:

```ts
if (el instanceof HTMLFormElement) {
  if (!el.reportValidity()) return;                       // native validation gates everything
  const edits = live.filter((entry) => contributesToSubmission(entry.element)).map((entry) => entry.read());
  for (const edit of edits) if (!await this.#send(edit)) return;
}
```

Native HTML validation runs before the engine hears anything. Then every bound
field inside the form that a native submission would include is dispatched
*before* the submit event, so a field edited but never blurred still reaches the
engine in time. All fields are read before the first is sent, because the
engine's answer to one can redraw the others; and if one cannot be sent, the
submit is not sent either. Like the browser's form data set, that is enabled inputs,
selects and textareas, with checkboxes and radios only when checked, and never
buttons — see [05 § the pending-field flush](05-events-and-dispatch.md#form-submission-the-pending-field-flush).

This is mechanism, not meaning: the kernel knows these bindings share a `<form>`
element, not that they form one logical draft.

---

## The error boundary

Every round trip passes through one `try`/`catch` chokepoint, `#send()`. Three
distinct failures are handled, and none of them throw:

| What failed | Reported as | What happens to the DOM |
| --- | --- | --- |
| `transport.dispatch()` rejected | `BridgeError { phase: "dispatch" }` | unchanged — last good view stays |
| The view is malformed | `BridgeError { phase: "projection" }` | unchanged — none of it is applied, and its effects do not run |
| `transport.start()` rejected | `BridgeError { phase: "dispatch" }` | never bound at all |

The middle row deserves care. A projection is applied **all or nothing**. The
kernel checks it completely before writing anything: every bound key, every
list, every row, and every section or row that would mount, against its
template. If any part would fail, none of it is written and its effects are
not run (kemiller2002/limen#50). Until that change, a projection that was
valid for the first three bindings and invalid for the fourth left the first
three applied. Projections should still be total — every key any binding names
should be present in every projection — because a malformed one changes
nothing at all.

Nothing here crashes the page, and nothing is guessed. The kernel never
substitutes a default for a missing view key.

---

## Effect execution in detail

### Http

```ts
const controller = new AbortController();
this.#controllers.set(effect.correlationId, controller);
const timer = window.setTimeout(() => controller.abort("timeout"), effect.timeoutMs);
const outcome = await this.#runHttp(effect, controller);
window.clearTimeout(timer);
this.#controllers.delete(effect.correlationId);
```

Classification is transport-level only — never business meaning:

| Situation | Outcome |
| --- | --- |
| Response received and `.json()` parsed | `Success { status, body }` — *any* status, including 500 |
| `fetch` threw, not aborted, for `GET`/`HEAD`/`OPTIONS`, or while the browser was offline | `Failure { reason: "network" }` |
| The request could not be built, so `fetch` was never called (malformed URL, illegal header, undecodable `xsrf` cookie), any method | `Failure { reason: "network" }` |
| `fetch` threw, not aborted, for `POST`/`PUT`/`PATCH`/`DELETE` while online | `OutcomeUnknown { reason: "connection-lost" }` (protocol 1.4; a 1.3 engine hears `timeout-after-dispatch`) |
| Body was not valid JSON | `Failure { reason: "invalid-response", status }` — the status rides along, since a response *did* arrive |
| Aborted with reason `"cancelled"` | `Cancelled` |
| Aborted with reason `"timeout"` | `OutcomeUnknown { reason: "timeout-after-dispatch" }` |

**A 404 or a 500 is a `Success`.** The kernel got a response; it does not decide
what a status code means. Your engine checks `outcome.status`.

**A timeout is never a `Failure`.** `fetch` may already have sent the request,
so the kernel cannot claim it did not happen.

**Nor is a lost connection on a write.** `fetch` throws the same `TypeError`
whether the request never left or the connection dropped after the server had
it. Chromium may even have resent it: a POST whose connection was reset reached
the test server twice before `fetch` rejected. A throw is a confident `Failure`
only when nothing can have changed: the method is safe, or `navigator.onLine`
was already `false`.

### Storage

Synchronous, so there is no controller, no timeout, and no cancellation. A
cancellation naming a completed Storage effect is a harmless no-op — by the time
a later response could name it, it has already finished and reported.

| Situation | Outcome |
| --- | --- |
| `getItem` returned a value | `Success { value }` |
| `getItem` found nothing | `Success { value: null }` — absent is normal, not a failure |
| `setItem`/`removeItem` completed | `Success { value: null }` |
| `QuotaExceededError` | `Failure { reason: "quota-exceeded" }` |
| Anything else threw | `Failure { reason: "unavailable" }` |

### Timing diagnostics

Every effect is measured and reported as
`EffectTiming { correlationId, durationMs }`. Request headers and bodies are
**never** included in any diagnostic event — headers commonly carry credentials.
That is enforced by test (`test/kernel.test.ts`: "a diagnostics sink never
receives request headers or body"). Preserve that invariant in your own sink.

---

## Status and shutdown

`kernel.status` reports the kernel's phase:

- `unstarted`, `starting`, `running`;
- `incompatible` (the handshake was refused);
- `faulted` (the transport could not start, `Initialize` failed, or a binding
  was refused at start);
- `disposed`.

It is the bridge's own state, never the application's. A host reads it after
`start()` to know whether the engine is available.

`kernel.dispose()` ends a kernel so another can take the page
(kemiller2002/limen#50):

- every listener the kernel registered is removed, because each carried one
  signal from the document's own window;
- every in-flight effect is aborted, and its result is never delivered, since
  the engine it belonged to is gone;
- the kernel sends nothing afterwards, including capability facts.

A kernel disposed while its transport is still starting never binds.
`dispose()` does not touch the DOM and decides nothing: restoring or replacing
the page is the host's policy ([44](44-fatal-fallback.md)). For a normal page
load you never call it; listeners live as long as the page.

### Never call `start()` twice

It re-binds the whole document and double-registers every listener, so each
event dispatches twice. In tests, trigger a later projection through a real
event round trip instead — see the `tick()` helper in
[`test/kernel.test.ts`](../test/kernel.test.ts).

---

## Related

- [05-events-and-dispatch.md](05-events-and-dispatch.md) — the inbound half in depth
- [06-rendering.md](06-rendering.md) — the outbound half in depth
- [07-effects-and-browser-interop.md](07-effects-and-browser-interop.md) — effects in depth
- [16-troubleshooting.md](16-troubleshooting.md) — when a step doesn't happen
