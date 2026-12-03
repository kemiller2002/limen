// Protocol 1.5 nested view lists (#108) in Chromium: an engine projects a list
// whose items hold lists, the kernel repeats the inner list inside each outer
// row, a real click on an inner radio carries the inner item's key, and the
// inner list reorders by moving its rows. The projection crosses as JSON
// through the generated wire decoder, as a WebAssembly engine's does.
import { BrowserKernel } from "../../../../dist/kernel/browser-kernel.js";
import { decodeEngineResponse } from "../../../../dist/hosts/dotnet-wasm-transport.js";
import { CORE_CONTRACT_IDENTITY } from "../../../../dist/protocol.js";

const option = (question, key, label, chosen) => ({ key: `${question}:${key}`, label, group: question, chosen });
let questions = [
  { id: "q1", prompt: "Colour?", options: [option("q1", "red", "Red", false), option("q1", "blue", "Blue", false), option("q1", "green", "Green", false)] },
  { id: "q2", prompt: "Size?", options: [option("q2", "s", "Small", false), option("q2", "l", "Large", false)] },
];
const events = [];
const errors = [];
const engine = {
  start: async () => {},
  dispatch: async (message) => {
    if (message.kind === "Event") {
      events.push(message.event);
      // The engine owns the answer: mark the chosen option, and move it first.
      questions = questions.map((question) => {
        if (!question.options.some((candidate) => candidate.key === message.event.key)) return question;
        const marked = question.options.map((candidate) => ({ ...candidate, chosen: candidate.key === message.event.key }));
        return { ...question, options: [...marked.filter((candidate) => candidate.chosen), ...marked.filter((candidate) => !candidate.chosen)] };
      });
    }
    const response = {
      view: { questions }, effects: [], cancellations: [],
      ...(message.kind === "Initialize" ? { handshake: { kind: "Accepted", protocol: { major: 1, minor: 5 }, contract: { ...CORE_CONTRACT_IDENTITY }, capabilities: [] } } : {}),
    };
    return decodeEngineResponse(JSON.stringify(response), "nested-lists engine");
  },
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const checks = [];
const expect = (name, ok, detail) => checks.push({ name, ok, detail: JSON.stringify(detail) });
const labelsByQuestion = () => Array.from(document.querySelectorAll("#questions fieldset"), (fieldset) =>
  [fieldset.querySelector("legend").textContent, ...Array.from(fieldset.querySelectorAll("label span"), (span) => span.textContent)]);

await new BrowserKernel(engine, document, { report: (event) => { if (event.kind === "BridgeError") errors.push(event.detail); } }).start();

expect("each question's options render inside that question's own fieldset", JSON.stringify(labelsByQuestion()) === JSON.stringify([["Colour?", "Red", "Blue", "Green"], ["Size?", "Small", "Large"]]), labelsByQuestion());
expect("the kernel reported no bridge error", errors.length === 0, errors);

const firstLabels = () => Array.from(document.querySelector("#questions fieldset")?.querySelectorAll("label") ?? []);
const green = firstLabels()[2];
const radio = green?.querySelector("input");
radio?.click();
await settle();
expect("a real click on an inner radio carries the inner item's key", events.at(-1)?.name === "answer" && events.at(-1)?.key === "q1:green", events.at(-1) ?? null);
expect("the inner list reordered by moving the clicked row, not recreating it", green !== undefined && firstLabels()[0] === green, labelsByQuestion());
expect("inner bindings follow the inner item: the chosen radio is checked", radio?.checked === true && radio?.name === "q1", { checked: radio?.checked, name: radio?.name });
expect("the other question's rows were untouched", JSON.stringify(labelsByQuestion()[1]) === JSON.stringify(["Size?", "Small", "Large"]), labelsByQuestion());

window.__limenPackResult = { pack: "core-nested-lists", checks };
