# Events and dispatch

**What this answers:** how a click in the browser becomes a state change, every
step of the way, with nothing hand-waved.

---

## The complete path

```mermaid
flowchart TD
    A["User activates an element"] --> B["DOM event fires"]
    B --> C{"Is the trigger 'submit'?"}
    C -->|yes| D["preventDefault()<br/>reportValidity()"]
    D --> E{"Valid?"}
    E -->|no| Z["Stop. Nothing is dispatched."]
    E -->|yes| F["Flush pending change-bound<br/>fields in this form"]
    C -->|no| G
    F --> G["readValue(el) → .value, if any"]
    G --> H["SemanticEvent { name, key?, value? }"]
    H --> I["transport.dispatch()"]
    I --> J["eventToCommand(event) — YOUR code"]
    J --> K["transition(state, command) — YOUR code"]
    K --> L["{ view, effects, cancellations }"]
    L --> M["Kernel applies the view"]
```

Steps 1–9 are the kernel's. Steps 10–11 are yours. The kernel does not
participate in deciding what anything means.

---

## What an event is

```ts
type SemanticEvent = {
  readonly kind: "Event";
  readonly name:   string;   // the data-event attribute value, verbatim
  readonly key?:   string;   // the enclosing data-each item's key, if any
  readonly value?: string;   // the element's .value, for form controls
  // Protocol 1.2 — only to an engine that negotiated 1.2 or later:
  readonly checked?: boolean;            // checkbox / radio: is it checked
  readonly values?: readonly string[];   // multi-select: selected; checkbox group: checked (same name, same form)
  readonly submitter?: string;           // form submit: the submitting button's name
};
```

That is the entire payload: three optional strings, plus the state of the
control that `.value` alone cannot express. A checkbox's `.value` is its
static value (`"on"` by default) whether or not it is checked, which is why
1.2 adds `checked`. A 1.1 engine never receives the 1.2 fields: its strict
decoder would refuse a field it has never heard of, so the kernel sends them
only when the handshake says the engine speaks 1.2.

**There is no element id, no DOM node, no event object, no coordinates, no
modifier keys, no target reference.** The engine cannot know which element was
clicked, only which *name* was declared on it. This is deliberate: an engine
that knows about element ids is coupled to markup, and a change to the HTML
becomes a change to application logic.

### `name`

Whatever string you put in `data-event`. The kernel forwards it untouched and
never inspects it.

```html
<button data-event="addEntry">Add</button>
<!-- → SemanticEvent { kind: "Event", name: "addEntry" } -->
```

### `value`

Present only when the element is an `<input>`, `<select>`, or `<textarea>`.
`readValue()` returns `undefined` for everything else.

```ts
function readValue(el: HTMLElement): string | undefined {
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return el.value;
  return undefined;
}
```

Always a **string**, even for `type="number"` or `type="date"`. Converting and
validating is the engine's job:

```ts
const hours = Number(event.value ?? "");
if (!Number.isFinite(hours) || hours <= 0) { /* reject */ }
```

**Checkboxes and radios report `.value`, not `.checked`** — a known gap. See
[16-troubleshooting.md](16-troubleshooting.md#a-checkbox-always-reports-the-same-value).

### `key`

Present only when the event came from inside an instantiated `data-each` item.
It carries that item's key — the value of the field named by `data-key`.

```html
<template data-each="entries" data-key="id">
  <li>
    <button data-event="markProcessed">Mark processed</button>
  </li>
</template>
```

Clicking inside the row for entry `e1` sends
`{ name: "markProcessed", key: "e1" }`. This is the mechanism for "which one" —
there is no other.

---

## Which DOM event triggers a dispatch

The kernel picks a default from the tag name, and `data-on` overrides it.

```ts
const TRIGGER_BY_TAG = { FORM: "submit", INPUT: "change", SELECT: "change", TEXTAREA: "change" };
const trigger = el.getAttribute("data-on") ?? TRIGGER_BY_TAG[el.tagName] ?? "click";
```

| Element | Default trigger | Fires when |
| --- | --- | --- |
| `<form>` | `submit` | submitted (and `preventDefault()` is called for you) |
| `<input>`, `<select>`, `<textarea>` | `change` | the value is committed — **on blur**, not per keystroke |
| everything else (`<button>`, `<li>`, `<div>`, `<tr>`…) | `click` | clicked |

`data-on` accepts **any** DOM event type. There is no allow-list, because the
kernel just calls `addEventListener(trigger, …)`:

```html
<input data-event="search"  data-on="input">     <!-- every keystroke -->
<input data-event="commit"  data-on="blur">
<div   data-event="shortcut" data-on="keydown">
<video data-event="finished" data-on="ended">
```

**IME composition.** With `data-on="input"`, an `input` event fired while an
input method is composing (Japanese, Chinese, Korean, dead keys, and so on)
carries text the user has not committed. The kernel does not report it. It
reports the committed value once, at `compositionend`, and then every later
ordinary `input` as usual. The engine never sees half a character
([`test/ime.test.ts`](../test/ime.test.ts)).

### The `change` vs `input` distinction bites people

`data-on="input"` fires per keystroke. The default `change` fires on blur. If
your validation message "doesn't appear until I click away", this is why — and
the fix is `data-on="input"`, not engine code.

There is **no built-in debouncing** (ROADMAP item 16). `data-on="input"` on a
field that triggers a network effect will issue one request per keystroke. If
you need coalescing, the engine must implement it — by tracking a
`correlationId` and cancelling the previous request, not by adding a timer to
the kernel.

---

## Form submission: the pending-field flush

A real problem this solves: someone types into a field and presses Enter without
blurring. The field's `change` event has not fired. Without help, the engine
would submit a draft missing the last thing typed.

At bind time, every non-submit-triggered binding inside a `<form>` is registered
against that form:

```ts
const form = "form" in el ? (el as HTMLInputElement).form : null;
if (trigger !== "submit" && form !== null) {
  const pending = this.#flushable.get(form) ?? [];
  pending.push({ element: el, read: () => this.#read(el, name, itemKey, null) });
  this.#flushable.set(form, pending);
}
```

On submit, those that belong in the form's data set are all read, then sent
first, in order, each one awaited:

```ts
if (el instanceof HTMLFormElement) {
  if (!el.reportValidity()) return;
  const edits = live.filter((entry) => contributesToSubmission(entry.element)).map((entry) => entry.read());
  for (const edit of edits) if (!await this.#send(edit)) return;
}
```

So the engine receives `nameChanged`, `emailChanged`, *then* `submit` — each as
a separate round trip.

**Every field is read before any is sent.** The engine's answer to one field
redraws the others from its own state, so reading them one by one would lose
text typed but not yet reported. The values are those on the page when the form
was submitted, as in a native submission.

**If a field cannot be sent, the submit is not sent.** The engine would act on
a value the user has since changed. The failure is reported to diagnostics as a
`BridgeError`, and the user can submit again.

**What is flushed follows the browser's own form data set** (#80): exactly
the controls a native submission would send. An enabled `<input>`,
`<textarea>`, or `<select>` with a selection; a checkbox or radio **only when
it is checked**; never a button, and never a disabled control (including one
inside a disabled `<fieldset>`). So a radio group contributes its checked
value and nothing else, and a group with nothing checked contributes nothing.
The one difference from the browser: a field needs no `name` attribute,
because Limen identifies it by its `data-event`. The flush never sends an
unchecked radio — a control's own `change` still does (with `checked: false`
for a 1.2 engine), because that is the user acting on that control.

This uses the native `.form` association, so a field associated by the `form="…"`
attribute is included even if it sits outside the element. And it is purely
mechanical: the kernel knows these bindings share a form element, not that they
constitute one logical draft.

---

## Mapping events to commands

This is your code and it is the only place the open string vocabulary from HTML
becomes a closed, typed one.

```ts
export function eventToCommand(event: SemanticEvent, correlationId: CorrelationId): Command {
  switch (event.name) {
    case "emailChanged":      return { kind: "CommitEmail", value: event.value ?? "" };
    case "checkAvailability": return { kind: "CheckAvailability", capability: "Http", correlationId };
    default: throw new Error(`Unrecognized event: ${event.name}`);
  }
}
```

Three rules:

1. **Reject unknown names.** Throwing is correct. A `data-event` typo should be
   loud, not a silent no-op you discover in production. The kernel's error
   boundary catches the throw, reports `BridgeError { phase: "dispatch" }`, and
   keeps the page alive.
2. **Validate `key` before trusting it.** It came from the DOM.
   [`examples/05-multi-screen/`](../examples/05-multi-screen/) narrows it to a
   known screen name and throws otherwise.
3. **Default `value` explicitly.** `event.value ?? ""` — the property is absent
   for non-form elements.

### Naming events

Name them for **what the user intended**, not what the element is.

| Prefer | Avoid | Why |
| --- | --- | --- |
| `markProcessed` | `buttonClick` | survives the button becoming a menu item |
| `emailChanged` | `input3Change` | the engine shouldn't know about element numbering |
| `retryLoad` | `clickRetry` | describes intent, not mechanism |

Several elements may share a name — `load` and `retry` in
[`examples/03-fetch-data/`](../examples/03-fetch-data/) map to the same command,
because they *are* the same intent.

---

## Event origin reference

| Origin | Example | Arrives as | Typical result |
| --- | --- | --- | --- |
| DOM click | `<button data-event="save">` | `Event { name: "save" }` | state transition, maybe an effect |
| DOM input | `<input data-event="x" data-on="input">` | `Event { name, value }` | draft update |
| DOM change (blur) | `<input data-event="x">` | `Event { name, value }` | committed field |
| Form submit | `<form data-event="submit">` | flushes of the controls in the form data set, then `Event { name }` | validate and act |
| List item | `data-event` inside `data-each` | `Event { name, key }` | act on that item |
| Kernel startup | — | `Initialize { protocolVersion, capabilities, location }` | project initial view, maybe load |
| Http completion | engine requested it earlier | `EffectResult { HttpResult }` | record evidence |
| Storage completion | engine requested it earlier | `EffectResult { StorageResult }` | record evidence |
| Clipboard completion | engine requested it earlier | `EffectResult { ClipboardResult }` | record evidence |
| Navigation completion | engine requested it earlier | `EffectResult { NavigationResult }` | acknowledge, or record a failure |
| Browser history | user pressed Back or Forward | `LocationChanged { location }` | adopt the new route — and request **nothing** |
| Timers | **not supported** | — | ROADMAP item 16 |

`LocationChanged` is the only message nobody asked for. Every other row is
either a user action or the answer to a question the engine posed. It is not an
`EffectResult` because nothing correlates it — see [routing.md](routing.md).

The timers row is an honest gap, not an omission from this table.

---

## Timing: what is synchronous and what is not

This trips up tests constantly, so it is worth stating precisely.

- The **dispatch** happens synchronously inside the DOM event's own call chain.
  Immediately after `element.click()` returns, `transport.dispatch` has been
  called.
- **Applying the response** happens after a microtask boundary, because
  `dispatch` returns a promise.

In tests: asserting on *what was dispatched* is safe immediately; asserting on
*resulting DOM state* needs a yield first.

```ts
button.click();
assert.equal(transport.calls.length, 2);       // safe now
await flush();                                  // setTimeout(resolve, 0)
assert.equal(p.textContent, "Saving…");         // needs the yield
```

Getting this wrong produces tests that pass for the wrong reason or fail
flakily. See [09-testing-and-debugging.md](09-testing-and-debugging.md).

---

## Common mistakes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Nothing happens on click | element added to the DOM after `start()` | only `data-if`/`data-each` add bindable content later |
| Value is always `undefined` | `data-event` on a `<div>`, not a form control | put it on the input, or read from state instead |
| Fires only on blur | default `change` trigger | `data-on="input"` |
| `key` is `undefined` | element isn't inside a `data-each` instance | pass identity another way |
| Page submits and reloads | `data-event` is on the button, not the `<form>` | move it to the `<form>` — that's what triggers `preventDefault()` |
| Two events per click | `start()` was called twice | call it once |

---

## Related

- [03-kernel-lifecycle.md](03-kernel-lifecycle.md) — where dispatch sits in the round trip
- [04-state-model.md](04-state-model.md) — what commands do once they arrive
- [06-rendering.md](06-rendering.md) — the return journey
- [11-api-reference.md](11-api-reference.md) — exact type signatures
