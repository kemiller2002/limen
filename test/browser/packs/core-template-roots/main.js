// A template with two root elements (#121) in Chromium. Before the fix the
// kernel mounted the first root and silently dropped the second: the GM ruling
// form never appeared and nothing was reported. Now start() reports a binding
// error naming the template and its roots, and does not dispatch Initialize.
import { BrowserKernel } from "../../../../dist/kernel/browser-kernel.js";

const dispatched = [];
const errors = [];
const engine = {
  start: async () => {},
  dispatch: async (message) => { dispatched.push(message.kind); return { view: { isGm: true, canStart: true }, effects: [], cancellations: [] }; },
};

const checks = [];
const expect = (name, ok, detail) => checks.push({ name, ok, detail: JSON.stringify(detail) });

const kernel = new BrowserKernel(engine, document, { report: (event) => { if (event.kind === "BridgeError") errors.push(event); } });
await kernel.start();

expect("a second root is a binding error naming the template and its roots", errors.length === 1 && errors[0].phase === "binding" && errors[0].detail.includes('data-if="isGm" template must contain exactly one root element, but has 2: <div>, <form>'), errors);
expect("Initialize is not dispatched when binding failed", dispatched.length === 0, dispatched);
expect("the kernel is faulted, not running with half a section", kernel.status === "faulted", kernel.status);
expect("nothing was mounted, so no form is half shown", document.getElementById("ruling-form") === null && document.querySelector('[role="group"]') === null, document.getElementById("gm").innerHTML.length);

window.__limenPackResult = { pack: "core-template-roots", checks };
