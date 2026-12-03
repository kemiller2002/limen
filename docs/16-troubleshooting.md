# Troubleshooting

**What this answers:** symptom → cause → fix.

---

## First: install a diagnostics sink

The kernel's error boundary deliberately does not throw, and the default
diagnostics sink is a **no-op**. So a broken projection produces *no console
output at all*. If something silently does nothing, do this before anything
else:

```ts
const kernel = new BrowserKernel(transport, document, {
  report(event) {
    if (event.kind === "BridgeError") console.error(`[bridge:${event.phase}]`, event.detail);
    else console.debug(`[effect] ${event.correlationId} ${event.durationMs.toFixed(1)}ms`);
  },
});
```

Roughly half the entries below become self-diagnosing once this is in place.

---

## An event fires in the browser but the engine does nothing

Work down this list in order.

**1. Is the element actually bound?**
Bindings are collected once, during `start()`. Anything added to the DOM
afterwards by other means is invisible to the kernel forever. Only `data-if` and
`data-each` add bindable content later.

**2. Is the trigger the DOM event you think?**

| Element | Default |
| --- | --- |
| `<form>` | `submit` |
| `<input>`, `<select>`, `<textarea>` | `change` — **on blur, not per keystroke** |
| everything else | `click` |

"It only works after I click away" is the `change` default. Add `data-on="input"`.

**3. Is the attribute spelled right?** `data-event`, not `data-events` or
`data-on-click`. An unrecognized attribute is ignored silently — the kernel has
no allow-list to check it against.

**4. Did `start()` succeed at all?** If `transport.start()` rejected, **nothing
was bound**. The page sits at its placeholder content forever. Check diagnostics
for `BridgeError { phase: "dispatch" }`.

**5. Is `eventToCommand` throwing?** An unrecognized name throws by design. The
error boundary catches it and reports `BridgeError { phase: "dispatch" }` with
the message. Check the name matches the attribute exactly — it is
case-sensitive.

**6. Is native form validation blocking it?** For a `submit` trigger,
`reportValidity()` runs first and returns early if the form is invalid. A
`required` or `type="email"` field that fails silently stops the dispatch.

---

## The form submits and the page reloads

`data-event` is on the button instead of the `<form>`.

```html
<!-- wrong: the kernel never sees the submit, so preventDefault() never runs -->
<form><button type="submit" data-event="save">Save</button></form>

<!-- right -->
<form data-event="save"><button type="submit">Save</button></form>
```

`preventDefault()` is called only for the `submit` trigger, which only attaches
to the element carrying `data-event` — and that must be the form.

---

## State changes but the UI does not

**1. Is the key actually in the projection?**
A missing `data-text`/`data-bind-*` key throws
`View value for "x" is missing or not scalar`, reported as
`BridgeError { phase: "projection" }`. Note the knock-on effect: **the round
trip aborts, so its effects never run.** A "frozen" page with no network
activity is usually this.

**2. Did you bind the key you projected?** `data-text="statusText"` vs.
`statusText` in the projection — compare them character by character.

**3. Is it inside a `data-each` template?** Keys there resolve against the
**item**, not the top-level view. A top-level value is unreachable from inside a
row; project it onto every item.

**4. Are you asserting too early in a test?** Applying the response happens
after a microtask boundary. See
[09-testing-and-debugging.md](https://github.com/kemiller2002/limen/blob/main/docs/09-testing-and-debugging.md).

---

## `data-if` content never appears

**The most common silent failure in the whole system**, because of an asymmetry
worth memorizing:

| Binding | Missing key |
| --- | --- |
| `data-text`, `data-bind-*` | **throws** — loud |
| `data-if` | `Boolean(undefined)` = `false` — **silently unmounted** |

So a typo'd `data-if` *key* never errors. It just never shows.

**A misplaced `data-if` does error now.** If you wrote it on an ordinary
element rather than a `<template>`, you will see
`BridgeError { phase: "binding" }` with
`data-if="…" is only supported on a <template> element, but was found on <p>`,
and the page will stay at its placeholder content. Wrap it:

```html
<!-- wrong: silently did nothing before; a binding error now -->
<p data-if="hasError">Something went wrong.</p>

<!-- right -->
<template data-if="hasError"><p>Something went wrong.</p></template>
```

If the key is merely misspelled, work down this list:

1. Spell-check the key against the projection.
2. Confirm the value is actually truthy — `0` and `""` are falsy, so
   `data-if="count"` hides when the count is zero. Project an explicit
   `hasItems: count > 0` instead.
3. Confirm the template has **exactly one root element**. A second root, or
   text beside it, stops `start()` with a `binding` error
   (`template must contain exactly one root element, but has 2: <div>, <form>`);
   before 0.10 the extra roots were silently dropped. Zero roots throws when
   the section mounts.

---

## `data-each` renders nothing or throws

| Error | Cause |
| --- | --- |
| `data-each="x" requires data-key` | `data-key` missing — it is mandatory |
| `requires an array view value` | the key is absent or not an array |
| `data-each item missing key field "id"` | items lack the field named by `data-key` |
| `template must contain exactly one root element` | zero or multiple roots |

Project `[]` when empty — never omit the key.

**Nested `data-each` needs protocol 1.5.** From 0.10 an item field may hold a
list, repeated by a `data-each` inside the row. A 1.4 kernel's decoder refuses
it with `expected string | number | boolean, found array`: upgrade the kernel
and rebuild the engine against the 0.10 contract. Inside an inner row, keys
and events resolve against the inner item.

---

## Items lose focus or reorder wrongly

Unstable `data-key` values. Using the array index means every key changes when an
item is inserted, so reconciliation reuses the node for key `"0"` — now a
different item — and focus, caret, and uncommitted input land on the wrong row.

```ts
items: state.items.map((item, i) => ({ id: String(i), … })),   // wrong
items: state.items.map((item)    => ({ id: item.id,   … })),   // right
```

---

## My caret jumps while typing

`data-bind-value` writes the engine's value back into the input. The kernel
already skips a write when the value is unchanged, which handles the common
case — but if the engine *canonicalizes* (trims, lowercases, reformats) on every
keystroke, the value genuinely differs and the write moves the caret.

Options:

1. **Don't canonicalize per keystroke.** Store the raw text; normalize on
   commit. This is what the examples do.
2. **Drop `data-bind-value`** if the engine never needs to overwrite the field.
3. **Canonicalize on `change`** (blur), not `input`.

This is a known limitation, recorded in [USAGE.md](https://github.com/kemiller2002/limen/blob/main/docs/USAGE.md)'s "Known gaps".

---

## A checkbox always reports the same value

Known gap. `readValue()` returns `.value`, not `.checked`, so a checkbox always
reports its `value` attribute regardless of whether it is ticked.

Workarounds:

- Project and bind `data-bind-checked` for display, and model the toggle as a
  distinct event (`toggleThing`) whose meaning is "flip it" rather than "here is
  the new value".
- Use two radio inputs with different `value`s.

Recorded in [USAGE.md](https://github.com/kemiller2002/limen/blob/main/docs/USAGE.md)'s "Known gaps" and
[DOCUMENTATION-AUDIT.md](https://github.com/kemiller2002/limen/blob/main/docs/DOCUMENTATION-AUDIT.md).

---

## Fetch succeeds but the application never updates

**1. The stale-result guard is rejecting a valid result.** This is the usual
cause. Check that the `correlationId` in the effect request is the same one
stored in the state:

```ts
if (state.kind !== "Loading" || state.correlationId !== command.correlationId) {
  return still(state);    // ← is this firing when it shouldn't?
}
```

A common bug is generating a fresh correlation ID when building the effect but
storing a different one in the state.

**2. You are in the wrong state.** The guard also checks `state.kind`. If an
intervening event moved the state, the result no longer applies.

**3. The response was a `Success` you rejected.** Remember every response is
`Success`, including 404 and 500. Check `outcome.status` handling.

**4. Decoding returned `null`.** Log the raw `outcome.body` — it is `unknown`
and nothing validated it.

**5. It came back as `Cancelled`.** Something named its ID in `cancellations`.

---

## Everything happens twice

`start()` was called more than once. It re-binds the whole document and
double-registers every listener. Call it exactly once; there is no
`stop()`/`unbind()` to undo it.

---

## The page stays on placeholder text forever

One of two things happened, and the diagnostics sink tells you which:

| Reported | Cause |
| --- | --- |
| `BridgeError { phase: "dispatch" }` | `transport.start()` rejected. The kernel **returns before binding anything** — no bindings, no `Initialize`, no first projection. |
| `BridgeError { phase: "binding" }` | The markup is malformed — a `data-each` without `data-key`, a `data-if`/`data-each` on a non-`<template>` element, or a template with zero or several root elements. Binding stops and `Initialize` is never dispatched. |

Install a diagnostics sink to see which, and the message. In a WASM transport
the first row is where a failed module fetch or instantiation lands: check the
file is served, the path is right, and the MIME type is `application/wasm`.

---

## `npm run check` fails

| Message | Meaning |
| --- | --- |
| `forbidden browser dependency document` | `src/engine/**` references a browser API — move it behind an `EffectRequest` |
| `dynamic type escape` | the word `any` or `dynamic` appears in `src/engine/**` — including inside a comment or a string ⚠️ |
| `forbidden escape hatch` | `eval(`, `SetInnerHtml`, or `ExecuteScript` somewhere in `src/` |
| `broken link ->` | a Markdown link points at a nonexistent file |
| `orphaned` | a doc under `docs/` is not linked from any index |
| `Cannot find package 'jsdom'` | run `npm install` |

> ⚠️ The `any`/`dynamic` check is a **word-boundary regex over raw file text**
> (`/\b(any|dynamic)\b/`), not a type-aware analysis. It matches in comments and
> string literals too, so a comment reading "any of these" fails the build —
> rephrase it. It is case-sensitive and respects word boundaries, so `Any` and
> `company` are fine. Recorded as finding **N-2** in
> [DOCUMENTATION-AUDIT.md](https://github.com/kemiller2002/limen/blob/main/docs/DOCUMENTATION-AUDIT.md).

---

## Tests fail intermittently

Almost always the timing regimes. Asserting on **dispatch** is safe immediately;
asserting on **applied DOM state** needs `await flush()` first.

```ts
button.click();
assert.equal(transport.calls.length, 2);   // safe
await flush();
assert.equal(p.textContent, "Saving…");     // needed the flush
```

Also check you are not calling `start()` twice to force a re-render — use a real
event round trip.

---

## Types don't resolve from the package

`moduleResolution` must be `"bundler"`, `"node16"`, or `"nodenext"`. The package
uses the `exports` field, and older modes do not read it.

```json
{ "compilerOptions": { "moduleResolution": "bundler" } }
```

---

## `Unrecognized event: …` at runtime

`DirectTypeScriptTransport` is wired to this repository's demo domain and
understands only `emailChanged` and `checkAvailability`. It is a reference, not
a base class.

Write your own `EngineTransport` — about eight lines,
[02-getting-started.md](https://github.com/kemiller2002/limen/blob/main/docs/02-getting-started.md).

---

## An effect runs but the result never comes back

The engine sits in `Loading`/`Copying`/`Saving` forever. Nothing throws.

**Almost always**: the kernel could not run the effect at all. It reports
`BridgeError { phase: "effect" }` and sends **no result**, because there is no
outcome it could report honestly — so an engine awaiting that correlation id
waits forever.

1. Install a diagnostics sink (top of this document) and look for
   `phase: "effect"`. The detail names the effect.
2. `Unsupported effect kind: …` means the engine emitted a `kind` the kernel
   does not implement. The four are `Http`, `Storage`, `Clipboard`,
   `Navigation`. Check for a typo or a capability you assumed existed.
3. If the effect *did* run (you see `EffectTiming` for its correlation id), the
   result reached the engine and the engine discarded it — see the next entry.

## The result arrives but the state does not change

Your `transition` rejected it as stale. That is usually correct behavior, and
occasionally a bug in the correlation id.

1. Log the id the engine is waiting on and the id on the result. A mismatch
   means the state moved on — check whether it should have.
2. A result arriving in a state that no longer expects one (`Idle` receiving a
   `Loaded`) is *also* correctly ignored.
3. Minting a fresh id per request is required; reusing one across two in-flight
   requests makes the stale guard unable to tell them apart.

## A clipboard copy never succeeds

| What you see | Cause | Fix |
| --- | --- | --- |
| `Failure { reason: "unavailable" }` always | not a secure context (`http://` on a non-localhost host), or a browser with no Clipboard API | serve over `https://` or `localhost`; there is no code fix |
| `Failure { reason: "denied" }` always | no fresh user gesture — the copy runs after an `await` on a fetch, a timer, or a non-user event | copy what you already have, inside the click's own round trip |
| `denied` only in an iframe | missing `allow="clipboard-write"` | add it to the iframe |
| Nothing happens at all, no result | see "An effect runs but the result never comes back" | — |

`jsdom` has no Clipboard API, so tests hit `unavailable` unless they stub
`window.navigator.clipboard` — which is the intended way to reach the other
paths. See [clipboard.md](https://github.com/kemiller2002/limen/blob/main/docs/clipboard.md#testing-it).

## The Back button changes the URL but not the screen

Your engine is not handling `LocationChanged`.

1. Confirm the kernel is sending it: log every message the transport receives.
   The kernel registers its `popstate` listener inside `start()`, so an engine
   whose `start()` never completed will never see one.
2. Confirm your `dispatch` has a `LocationChanged` branch. TypeScript catches a
   missing case in an exhaustive `switch`; an `if/else` chain does not.
3. Confirm `parseRoute` recognises the URL you went back to. An unrecognised
   URL should produce a `NotFound` route, not nothing.

## Back becomes impossible — the page traps the user

You are requesting a navigation in response to `LocationChanged`. Back fires
`popstate`, your engine pushes the old URL again, and the stack never unwinds.

A browser-initiated move needs **no effect**: the address bar is already
correct. Only an application-initiated move pushes. See
[routing.md](https://github.com/kemiller2002/limen/blob/main/docs/routing.md#the-asymmetry-that-matters).

## A route works locally but 404s on GitHub Pages

1. **Are you using path routing?** A direct load of `/invoices/42` asks the host
   for a file that does not exist. Hash routing (`#/invoices/42`, the default
   in `@echelon-foundry/limen/routing`) has no such problem, which is why
   [examples/08-routing](https://github.com/kemiller2002/limen/blob/main/examples/08-routing/README.md) uses it.
2. **Did you capture the base path?** An app served from `/my-app/` must build
   URLs from `Initialize.location.path`, not from `/`. Forgetting this is the
   single most common cause.
3. **Test a direct load and a refresh**, not in-app navigation. In-app
   navigation works in both configurations and hides the problem.

## `Failure { reason: "not-same-origin" }`

The kernel refuses to navigate off the origin, and the page does not move.
Leaving the site ends the application and discards all engine state — use an
ordinary `<a href>`, which needs no capability.

If the URL *looks* same-origin, check for a missing base (`invoices/42` resolves
against the current directory) or a protocol-relative `//host/path`.

---

## Nothing loads from `file://`

ES modules require `http://`. Serve the directory:

```sh
python3 -m http.server 4173
```

---

## Still stuck

1. Trace the round trip — wrap the transport and log both directions
   ([09-testing-and-debugging.md](https://github.com/kemiller2002/limen/blob/main/docs/09-testing-and-debugging.md)).
2. Compare against the closest example; they are all verified by the test suite.
3. Open [`examples/kitchen-sink.html`](https://github.com/kemiller2002/limen/blob/main/examples/kitchen-sink.html) — it has
   deliberate buttons for a malformed projection and a thrown transport, so you
   can see what those failures look like.
4. Reduce to the smallest reproduction and check it against
   [13-anti-patterns.md](https://github.com/kemiller2002/limen/blob/main/docs/13-anti-patterns.md).
