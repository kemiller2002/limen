# Work Queue

| ID | Work | Status | Tags | Priority |
|---|---|---|---|---|
| GH-57 | GH-57 | complete |  |  |
| LIMEN-UPGRADE-2026-09-21 | Reconcile Limen self-hosting with current Echelon capabilities | complete | tooling,limen,ordo,ros | high |
| ROS-INSTALL-1-2-1 | ROS-INSTALL-1-2-1 | complete |  |  |
| WI-0001 | Release npm version 0.4.1 with ROS attribution | complete | npm, release | high |
| WI-0002 | Documentation audit and reconstruction: rewrite README/AGENTS, add docs/ set, six verified examples, docs+example CI verification | complete | docs, examples, ci | high |
| WI-0003 | Limen productization: name the kernel Limen in human-facing surfaces, rewrite README/AGENTS front door, preserve compatibility-sensitive identifiers | complete | limen, naming, docs | high |
| WI-0004 | Fix kernel silent-failure defects P-1/P-2, packaging D-9, transport clarity A-1; publish evidence findings | complete | limen, defect, evidence | high |
| WI-0005 | Limen showcase site: Echelon Foundry identity, interactive demos driven by real Limen, Pages deployment | complete | limen, site, pages | high |
| WI-0006 | Standardized Echelon lifecycle CLI: F# core + npm bootstrap for init/status/verify/upgrade/doctor | complete | tooling | high |
| WI-0007 | Document the lifecycle conversion: CLI reference, installation and ownership, conversion report | complete | documentation | medium |
| WI-0008 | Make --verbose meaningful on verify, init and upgrade | complete | tooling | low |
| WI-0009 | Record cross-platform CI results in the CLI documentation | complete | documentation | low |
| WI-0010 | Release 0.5.0: first release carrying the Limen lifecycle CLI | complete | release | high |
| WI-0011 | Record the hosted-sandbox git and toolchain limits in CLAUDE.md | complete | documentation | medium |
| WI-0012 | Fix the release workflow: npm pack --pack-destination needs the directory to exist | complete | tooling | high |
| WI-0013 | Release 0.5.1: republish after the v0.5.0 pack failure | complete | release | high |
| WI-0014 | Add Clipboard and Navigation browser capabilities to the Limen protocol and kernel | complete | capability, protocol | medium |
| WI-0015 | Add clipboard, routing and npm-minimal examples with per-example READMEs | complete | examples, documentation | medium |
| WI-0016 | Documentation: mental model, where-code-goes, quick start, traces, routing and clipboard guides | complete | documentation | medium |
| WI-0017 | npm packaging: ship documentation and a minimal example, verify tarball contents, add a clean-room consumer check | complete | packaging | medium |
| WI-0018 | Surface the new capabilities and documents on the Limen site, and record the usability report | complete | documentation, site | medium |
| WI-0019 | Sweep the documents the new capabilities made stale, add BrowserLocation.origin, and guard against the recurrence | complete | documentation, protocol | medium |
| WI-0020 | Record the decision to defer Playwright adoption rather than leave it an open question | complete | documentation | medium |
| WI-0021 | Release as 0.6.1: the v0.6.0 tag was pushed at the pre-merge commit and cannot be re-pointed | complete | release | medium |
| WI-0022 | Rework the Limen site around product value, architectural clarity, verified evidence, and honest WASM status | complete | limen, site, evidence, documentation | high |
| WI-0023 | Define and implement federated multi-WASM modules with typed transitions | complete | limen, wasm, federation, architecture | high |
| WI-0024 | Complete GitHub repository rename from typescript-wasm-kernel to Limen | complete | limen, rename, repository, documentation, pages | high |
| WI-0025 | Demonstrate federation with two independent F# WebAssembly modules | complete | limen, wasm, federation, fsharp, existence-proof | high |
| WI-0026 | Add federation failure isolation and diagnostics | complete | limen, wasm, federation, diagnostics, resilience | high |
| WI-0027 | Ignore federation WASM publish outputs so ros validate passes after a build | complete | build,mechanical | medium |
| WI-0028 | GH-16 LCP-002: versioned capability extension architecture (neutral contract source, TS generation, fingerprint handshake, generic capability envelope) | complete | limen,gh-16,lcp-002,core,contract | high |
| WI-0029 | Repair ROS validation findings from WI-0028: DF identifier format and invalid telemetry classification | complete | ros,mechanical | medium |
| WI-0030 | Bring the federation envelope protocol (src/federation.ts) under the language-neutral contract; it is a second wire protocol defined only in TypeScript (carried from GH-16 / DF-LIMEN-2026-0001) | complete | carried-obligation | medium |
| WI-0031 | Duplicate in-flight correlation id overwrites the kernel's AbortController (Http and Capability effects); add a negative conformance vector and a defined outcome (GH-32) | complete | carried-obligation | medium |
| WI-0032 | ROS 3.1.3 'work start --classification' accepts values that 'validate' rejects (e.g. boundary-change); report upstream to repository-operating-system | captured | carried-obligation | medium |
| WI-0033 | GH-52: deterministic F#/C#/Rust contract generation, cross-language fingerprint agreement, shared semantic vectors | complete | limen,gh-52,contract,guardrail | high |
| WI-0034 | GH-53: enforce dependency directions (layer map + import checker) and work-item path scope (scope manifests + commit-level check), guardrail self-modification protection | complete | limen,gh-53,guardrail,governance | high |
| WI-0035 | GH-54: restricted handwritten TypeScript boundary checker (compiler-API based) with failing fixtures; remove existing escape hatches from Core and the core WASM transport | complete | limen,gh-54,guardrail | high |
| WI-0036 | GH-55: guest compiler enforcement — added-variant compile pressure in F#/C#/Rust, Roslyn analyzer for C# closed-union handling and escape hatches, C# enum Match | complete | limen,gh-55,guardrail,guests | high |
| WI-0037 | GH-17 LCP-001: minimal F#, C# and Rust WASM engines on the generated contract — guest handshake, shared session vectors, generic .NET and raw-wasm host transports, real-browser proof of Http/Storage/Clipboard/Navigation per guest | complete | limen,gh-17,lcp-001,wasm,guests | high |
| WI-0038 | GH-17 follow-up: move the product site's F# engine off its handwritten Protocol.fs onto the generated F# binding and guest handshake | complete | limen,gh-17,site,fsharp | high |
| WI-0039 | GH-32 part 1 (LCP-029/031): fake host with deterministic clock/location/outcomes, and redacted trace + replay tooling outside Core | complete | limen,gh-32,tooling,conformance | high |
| WI-0040 | Federation WASM projects publish into their own project directory, so repeated local builds nest publish/publish/... until MSB3030; exclude publish/** from their items | complete | build,site,federation | medium |
| WI-0041 | GH-32 part 2 / GH-51 §7: opaque-handle lifecycle support for capability packs, a handle fixture capability, and a generic provider conformance suite with negative cases | complete | limen,gh-32,gh-51,conformance,handles | high |
| WI-0042 | Performance baselines: projection, lists, forms, guests, minimal-consumer size (GH-19) | complete |  | medium |
| WI-0043 | Projection: skip writes to bindings whose value is unchanged (evidence: list-10k noop = 10000 DOM mutations, 22.8ms; bench baseline 2026-09-29, GH-19) | complete |  | medium |
| WI-0044 | Keyed lists: removing a row must not move every following row (evidence: list remove = 2x mutations of insert; GH-19) | complete |  | medium |
| WI-0045 | Generated TS decoder throughput: strict decode is 10x JSON.parse for a 10k-row view (17.1ms vs 1.7ms) without weakening strictness (GH-19) | complete |  | medium |
| WI-0046 | F# guest payload: 26 MB and 188 requests vs C# 5.4 MB because FSharp.Core is published untrimmed; find a trim-clean path with no warning suppression (GH-19) | complete |  | medium |
| WI-0047 | Minimal-consumer import surface: package root loads the reference engine and federation; the kernel loads the whole core codec to decode one handshake (GH-19) | complete |  | medium |
| WI-0048 | Guardrail: strict compiler config for the benchmark page (tsconfig.bench.json) (GH-19) | complete |  | medium |
| WI-0049 | Static HTML/projection/event contract validation: adjacent view contracts, checker, engine conformance (GH-48) | complete |  | medium |
| WI-0050 | Guardrail: check:views — every bound page against its view contract, a required npm test gate (GH-48) | complete |  | medium |
| WI-0051 | Binding security: forbidden targets, URL scheme policy, Trusted Types/strict CSP smoke, diagnostics redaction (GH-18) | complete |  | medium |
| WI-0052 | Guardrail: check:views runs the built checker from dist/ (the checker now shares the kernel's binding policy module) (GH-18) | complete |  | medium |
| WI-0053 | Raise kernel payload budgets for the binding security policy (+2.1 KB gzip, GH-18) | complete |  | medium |
| WI-0054 | Guardrail: build-guests-site copies the guest host stylesheet (strict CSP, GH-18) | complete |  | medium |
| WI-0055 | Guardrail: CI runs smoke:security (strict CSP + Trusted Types, kernel and guests) as a required step (GH-18) | complete |  | medium |
| WI-0056 | Focus, selection and scroll capability pack: contract, provider, conformance, real-browser proof (GH-23) | complete |  | medium |
| WI-0057 | Guardrail: register the limen.focus contract unit and its generated TS/F#/C#/Rust bindings (GH-23) | complete |  | medium |
| WI-0058 | Guardrail: CI runs smoke:packs (every capability pack in Chromium under strict CSP) as a required step (GH-23) | complete |  | medium |
| WI-0059 | Language-neutral routing semantics (shared vectors) with the F# reference engine library (GH-20) | complete |  | medium |
| WI-0060 | Language-neutral form-state semantics (scenario vectors) with the F# reference engine library (GH-21) | complete |  | medium |
| WI-0061 | Kernel form-control values: checkbox checked state, radio groups, select-multiple values and submitter identity reach the engine (GH-21, found while defining form semantics) | complete |  | medium |
| WI-0062 | Language-neutral async-resource and optimistic-mutation semantics with the F# reference engine library (GH-22) | complete |  | medium |
| WI-0063 | Scheduling capability pack: timeout, animation frame, idle; typed, cancellable, exactly-once (GH-24) | complete |  | medium |
| WI-0064 | Guardrail: register the limen.schedule contract unit and its generated bindings (GH-24) | complete |  | medium |
| WI-0065 | Measurement and observer capability pack: rects, viewport, resize and visibility subscriptions, removed targets (GH-25) | complete |  | medium |
| WI-0066 | Guardrail: register the limen.measure contract unit and its generated bindings (GH-25) | complete |  | medium |
| WI-0067 | Kernel: data-on=input does not report uncommitted IME composition text; the committed value is reported at compositionend (GH-29) | complete |  | medium |
| WI-0068 | Rich browser event facts capability pack: opt-in keyboard, pointer, drag, composition, selection and input facts with declarative listener mechanics (GH-29) | complete |  | medium |
| WI-0069 | Guardrail: register the limen.events contract unit and its generated bindings (GH-29) | complete |  | medium |
| WI-0070 | Accessible interaction reference patterns (Forma proofs): tabs, menu, listbox, combobox, tree, grid, dialog over generic focus and event mechanics (GH-31) | complete |  | medium |
| WI-0071 | Kernel: HTML boolean attributes (inert, required, readonly, multiple, ...) are toggled by presence, never set to the string "false" (GH-31, found building the dialog pattern) | complete |  | medium |
| WI-0072 | Overlay and top-layer capability pack, native-first: dialog showModal/close, popover show/hide, dismissal facts, anchored placement fallback (GH-49) | complete |  | medium |
| WI-0073 | Guardrail: register the limen.overlay contract unit and its generated bindings (GH-49) | complete |  | medium |
| WI-0074 | Fix: smoke:packs must build the examples it serves (patterns page never reported in CI) (GH-31) | complete |  | medium |
| WI-0075 | Realtime capability pack: WebSocket and Server-Sent Events lifecycle facts, connection identity, explicit close, engine-directed reconnect only (GH-26) | complete |  | medium |
| WI-0076 | Guardrail: register the limen.realtime contract unit and its generated bindings (GH-26) | complete |  | medium |
| WI-0077 | User-mediated file capability pack: native input selection as facts, opaque file ids, bounded chunked reads, gesture-gated picker, download (GH-27) | complete |  | medium |
| WI-0078 | Guardrail: register the limen.files contract unit and its generated bindings (GH-27) | complete |  | medium |
| WI-0079 | IndexedDB structured-storage capability pack: engine-declared versioned schema, atomic transactions with typed outcomes, compare-and-put, version/schema/quota/unavailable outcomes (GH-28) | complete |  | medium |
| WI-0080 | Guardrail: register the limen.store contract unit and its generated bindings (GH-28) | complete |  | medium |
| WI-0081 | Governed third-party widget and custom-element adapter pack: identity and version, mount/update/command/unmount lifecycle, JSON-only facts, fault isolation, reference Web Component adapter and widget stub (GH-30) | complete |  | medium |
| WI-0082 | Guardrail: register the limen.adapters contract unit and its generated bindings (GH-30) | complete |  | medium |
| WI-0083 | Core HTTP profile, protocol 1.3 additive: text/base64/none response representations, response-header allowlist, explicit credentials, HEAD/OPTIONS, same-origin XSRF cookie-to-header binding; JSON default and OutcomeUnknown unchanged (GH-47) | complete |  | medium |
| WI-0084 | Guardrail: compile-pressure consumers name HttpFailureReason too-large (protocol 1.3, GH-47) | complete |  | medium |
| WI-0085 | Re-baseline payload budgets after the Core HTTP profile (protocol 1.3): about 1.7 KB gzip on every profile that loads the kernel (GH-47, GH-19) | complete |  | medium |
| WI-0086 | HTTP transfer profile pack: opt-in upload/download progress facts, uploads of picked files by opaque id and multipart, four-outcome semantics with OutcomeUnknown intact (GH-47) | complete |  | medium |
| WI-0087 | Guardrail: register the limen.transfer contract unit and its generated bindings (GH-47) | complete |  | medium |
| WI-0088 | HTTP engine library: pure interceptor composition, retry decisions that never blind-retry non-idempotent unknown outcomes, ETag revalidation cache, polling decisions; language-neutral vectors and F# reference (GH-47) | complete |  | medium |
| WI-0089 | Fix: a malformed projection partially mutated the view (texts applied before a later data-each/data-if/value error threw); validate the whole projection, including templates not yet mounted, before applying any of it (GH-50) | complete |  | medium |
| WI-0090 | Kernel lifecycle: read-only status and dispose() (removes every kernel listener, aborts in-flight effects, silences the kernel) so a host can restart safely (GH-50) | complete |  | medium |
| WI-0091 | Optional fatal-fallback host: mechanical host health, a static generic failure surface with a stable redacted error id, explicit restart and reload, bounded repeated restarts, federation unchanged (GH-50) | complete |  | medium |
| WI-0092 | Route/workflow-driven lazy federation loading: ensure with dependencies, explicit loading/ready/faulted/blocked, release with snapshot and deterministic restore, retry only on request (GH-33) | complete |  | medium |
| WI-0093 | Resource-hint and View Transition capability pack: idempotent preconnect/preload/modulepreload/prefetch, engine-labelled view transitions around the next projection, unsupported fallback (GH-34) | complete |  | medium |
| WI-0094 | Guardrail: register the limen.presentation contract unit and its generated bindings (GH-34) | complete |  | medium |
| WI-0095 | Environment evidence and native formatting pack: locale, languages, time zone, direction, opt-in preferences, change facts, typed Intl formatting for a supplied locale and time zone (GH-35) | complete |  | medium |
| WI-0096 | Guardrail: register the limen.environment contract unit and its generated bindings (GH-35) | complete |  | medium |
| WI-0097 | Localization engine library: BCP 47 negotiation, direction from language or script, message catalogues with fallback, placeholders and plural categories; language-neutral vectors and F# reference (GH-35) | complete |  | medium |
| WI-0098 | State-safe hot reload and fast edit loop: CSS swap in place, HTML remount, engine replacement restored only from an exactly compatible versioned snapshot, otherwise reset or full reload; dev server change stream (GH-36) | complete |  | medium |
| WI-0099 | Virtualization evidence gate: record that the #19 baseline does not justify virtualization (update cost is dominated by rewriting unchanged bindings and strict decoding), with the re-measurement that would reopen it; no runtime change (GH-37) | complete |  | medium |
| WI-0100 | Page, connectivity and browser lifecycle evidence pack: online/offline, visibility, pagehide/pageshow with persisted (bfcache), freeze/resume, advisory connection facts, prerendering; cancellable subscriptions (GH-43) | complete |  | medium |
| WI-0101 | Guardrail: register the limen.lifecycle contract unit and its generated bindings (GH-43) | complete |  | medium |
| WI-0102 | Offline outbox engine library: persisted pending operations, connectivity-gated ordered dispatch, conflict and OutcomeUnknown requiring engine reconciliation, reload makes in-flight unknown; language-neutral vectors and F# reference (GH-40) | complete |  | medium |
| WI-0103 | Core Http: a thrown fetch for a non-safe method is OutcomeUnknown(connection-lost), not a retryable Failure(network); protocol 1.4 (GH-40, found while proving the offline outbox) | complete |  | medium |
| WI-0104 | Guardrail: compile-pressure consumers name OutcomeUnknownReason (protocol 1.4) (GH-40) | complete |  | medium |
| WI-0105 | Re-baseline the minimal-consumer payload budget after protocol 1.4 (GH-40) | complete |  | medium |
| WI-0106 | Offline and application-update pack with an optional service worker: host-declared workers, explicit update-ready/activate lifecycle, cached shell; offline reference page proving cold offline launch, persisted outbox reconciliation, conflict, unknown outcome and the update path (GH-40) | complete |  | medium |
| WI-0107 | Guardrail: register the limen.offline contract unit and its generated bindings (GH-40) | complete |  | medium |
| WI-0108 | Worker-hosted WASM engines: a language-neutral dedicated-worker transport and worker host, F#, C# and Rust engines in a worker through the unchanged kernel, explicit worker faults and termination, and startup, latency, large-message and responsiveness measurements deciding the recommendation (GH-41) | complete |  | medium |
| WI-0109 | Guardrail: type-check the minimal-engine worker composition root (tsconfig.guests.json) (GH-41) | complete |  | medium |
| WI-0110 | Permission-sensitive capability pattern and geolocation pack: shared permission/availability/gesture conventions, denied vs unavailable, revocation facts (GH-42) | complete |  | medium |
| WI-0111 | Browser credentials (WebAuthn passkeys) pack under the permission pattern: create/get, gesture-required, verification left to the engine and server (GH-42) | complete |  | medium |
| WI-0112 | Guardrail: register the limen.geolocation and limen.credentials contract units and bindings (GH-42) | complete |  | medium |
| WI-0113 | Opaque high-performance rendering adapter pattern: a Canvas scatter-plot adapter behind the governed adapter contract, pointer/focus/resize integration, fault isolation, and a trace proving bounded cross-boundary chatter (GH-45) | complete |  | medium |
| WI-0114 | Cross-context coordination pack: same-origin channels (BroadcastChannel, SharedWorker hub), Web Locks with steal and loss facts, exact-origin frame messaging, validated JSON, context closure (GH-46) | complete |  | medium |
| WI-0115 | Guardrail: register the limen.coordination contract unit and bindings (GH-46) | complete |  | medium |
| WI-0116 | Core: the kernel binds <head> as well as <body>, so route-specific document metadata (title, description, robots, canonical) is a projection on the client as on the server (GH-38) | complete |  | medium |
| WI-0117 | Re-baseline the kernel-with-handles payload budget after head binding and the metadata policy (GH-38) | complete |  | medium |
| WI-0118 | Guardrail: a renderer layer (src/renderer) that may import the contract and the kernel's pure binding policy, never the BrowserKernel (GH-38) | complete |  | medium |
| WI-0119 | Optional server and static renderer: the same engine and projection render semantic HTML (head metadata included) for SSR and SSG, with browser-only capabilities explicitly absent on the server (GH-38) | complete |  | medium |
| WI-0120 | Core manifest and physical source boundary (kemiller2002/limen#60): architecture/core.json names the architecture version, Core paths, entrypoints, export families, dependencies, the six binding primitives, the four built-in capability families and the seven canonical concept ids; the architecture checker consumes it; every runtime path maps to exactly one layer; negative fixtures | complete |  | medium |
| WI-0121 | Remove federation and the reference engine from the root Core surface (kemiller2002/limen#61): explicit ./federation and ./reference-engine subpaths, a minimal root consumer whose transitive graph excludes every optional layer, migration record, docs | complete |  | medium |
| WI-0122 | Core complexity-budget report and CI gate (kemiller2002/limen#62): deterministic report of Core size, exports, variants, primitives, families, dependencies, concepts and the minimal graph; reference baseline at 9a835cc; approved baseline; hard gates and 10% review triggers with failing fixtures | complete |  | medium |
| WI-0123 | Core Admission record and minimal-agent learning contract (kemiller2002/limen#63): admission template with 15 required fields, admission validation, canonical Core mental model, AGENTS reading order, docs check that optional systems never become required learning | complete |  | medium |
| WI-0124 | Reconcile the frozen Core boundary with kemiller2002/limen#15, #16, #18, #19, #47, #51, #53 (kemiller2002/limen#59): docs/ROADMAP.md stops listing optional capability breadth as deferred kernel responsibility and records where each related issue now stands against the manifest, budget and admission rule | complete |  | medium |
| WI-0125 | Prove the minimal F#, C# and Rust WebAssembly consumers use the Core contract without optional subsystems (kemiller2002/limen#59): their host's module graph is Core plus the WASM host adapters, no capability pack is registered, and no minimal engine requests an optional capability | complete |  | medium |
| WI-0126 | Verify and close the hard Core boundary (kemiller2002/limen#59): every acceptance criterion and negative test is met by WI-0120..WI-0125; the one open decision (CA-0001, pre-freeze growth) belongs to the repository owner | complete |  | medium |
| WI-0127 | Guardrail: the learning contract's optional documents are path patterns, not a list, so a new optional subsystem document is banner-checked without a manifest edit (kemiller2002/limen#63) | complete |  | medium |
| WI-0128 | Core Admission proposal CA-0002 (kemiller2002/limen#39): the kernel adopts a server-rendered data-if root or data-each row instead of cloning its template; recorded pending for the owner, since hydration is outside Core under #59 and feature work cannot approve it | complete |  | medium |
| WI-0129 | Media capture and recording capability pack (kemiller2002/limen#44, LCP-038): camera and microphone under the permission pattern, opaque capture and recording ids, previews into named video elements, bounded recording reads, explicit denied/device-unavailable/ended/cancelled outcomes and cleanup | complete |  | medium |
| WI-0130 | Guardrail: register the limen.media contract unit and its F#, C# and Rust bindings (kemiller2002/limen#44) | complete |  | medium |
| WI-0131 | Guardrail: the Core Admission test's mismatched-id fixture used CA-0002, which is now a real record; use an id no record will take (kemiller2002/limen#63) | complete |  | medium |
| WI-0132 | WebRTC peer connection capability pack (kemiller2002/limen#44, LCP-038): opaque connection ids, offer/answer/ICE as requests and facts relayed by the engine (signaling meaning stays the engine's), local tracks from the media pack through an accessor the application passes explicitly, remote media previewed into named video elements, connection state as facts, and explicit close and teardown | complete |  | medium |
| WI-0133 | Guardrail: register the limen.peer contract unit and its F#, C# and Rust bindings (kemiller2002/limen#44) | complete |  | medium |
| WI-0134 | Guardrail: contract-gen rejects a union field named like another variant of the same union, which generates C# that does not compile (found with limen.media under kemiller2002/limen#44) | complete |  | medium |
| WI-0135 | Re-baseline the kernel-only payload budget after WI-0043 (compare-before-write, +80 B gzip) put it 56 bytes over (GH-19) | complete |  | medium |
| WI-0136 | Re-baseline every kernel-loading payload profile after WI-0043/WI-0044 put kernel-with-files 31 bytes over a budget recorded before ~3 KB of in-budget kernel growth (GH-19) | complete |  | medium |
| WI-0137 | Record the owner's decisions: CA-0001 and CA-0002 approved (GH-63, GH-39) | complete |  | medium |
| WI-0138 | Kernel adopts server-rendered data-limen-if / data-limen-key markup on first mount (CA-0002, GH-39) | complete |  | medium |
| WI-0139 | Core Admission CA-0003 (pending): generate the handshake decoders as their own Core codec module so the kernel stops loading the whole core codec (WI-0047 codec half, GH-19) | complete |  | medium |
| WI-0140 | Record why the F# guest cannot be trimmed without suppression yet (WI-0046 findings, GH-19) | complete |  | medium |
| WI-0141 | Federation host decodes module output with the generated codec, and the site's F# federation modules use the generated F# bindings instead of hand-built JSON (follow-up to WI-0030; needs the site's WebAssembly build) | complete |  | medium |
| WI-0142 | Implement CA-0003 (approved): a handshake-only generated Core codec, so the kernel stops loading the whole core codec (WI-0047 codec half, GH-19) | complete |  | medium |
| WI-0143 | Trimmed F# guest: reflection-free, printf-free F#, full trim mode, and the owner-approved IL2040 exception declared in guardrails (WI-0046, GH-19) | complete |  | medium |
| WI-0146 | Consumer verify integrity: explicit not-configured verdict, rule parity with Limen's own guardrails, one browser-token source, in-repo self-verify version, pinned consumer invocation, handwritten TS and federation engine coverage | complete |  | medium |
| WI-0147 | Release 0.7.0: bump package version, date the changelog, move the self-installation record | complete |  | medium |
| WI-0148 | Pages smoke waits for the F# WASM DOM marker on the wall clock: headless Chrome's virtual-time budget expires while the .NET runtime is still compiling off the main thread on a slow runner (release 0.7.0 Pages failure) | complete |  | medium |
| WI-0149 | Rename npm package to @echelon-foundry/limen before 0.7.0 is first published | complete |  | medium |
| WI-0150 | Form submit flush follows native form-data-set semantics: no unchecked radios/checkboxes, disabled controls or buttons (GH-80) | complete |  | medium |
| WI-0151 | Publish workflow: workflow_dispatch path that verifies, tags and publishes a released commit (owner-requested) | complete |  | medium |
| WI-0152 | Move limen to Praxis 3.7.1 (ROS -> Praxis rename) and Ordo 1.4.0 | complete | praxis, ordo, toolchain | medium |
| WI-0153 | Move limen to Ordo 1.4.1 | complete | ordo, toolchain | medium |
| WI-0154 | Move limen to Praxis 3.7.2, Ordo 1.4.2, Visual Engineering 1.0.1 and adopt Conditor | complete | praxis, ordo, toolchain | medium |
| WI-0155 | Move limen to Ordo 1.5.0 via echelon-current 1.2.0 (conditor upgrade --current) | complete |  | medium |
| WI-0156 | Requirements and backlog for Limen IndexedDB durable storage (LCP-018 extension): generic store pack, functional F# API, Arca queue-store adapter placement, decision record | complete | limen, indexeddb, requirements, lcp-018 | high |
| WI-0157 | IndexedDB 1: store pack application namespaces and size policy (LCP-043, LCP-048, LCP-050, LCP-069) | complete | limen, indexeddb, lcp-018 | high |
| WI-0158 | IndexedDB 2: store pack compound key paths, count and range delete (LCP-043, LCP-047, LCP-054) | complete | limen, indexeddb, lcp-018 | high |
| WI-0159 | IndexedDB 3: store pack durability and availability evidence - persist, estimate, connection loss, creation evidence, availability classification (LCP-061..LCP-064) | complete | limen, indexeddb, lcp-018 | high |
| WI-0160 | IndexedDB 4: language-neutral store conformance vectors; the TypeScript pack passes them, with multi-tab, quota and interruption scenarios in Chromium (LCP-051..LCP-053, LCP-057, LCP-058, LCP-075, LCP-077) | complete | limen, indexeddb, lcp-018 | high |
| WI-0161 | IndexedDB 5: store pack real-browser runs in WebKit as well as Chromium (LCP-076) | complete | limen, indexeddb, lcp-018 | high |
| WI-0162 | IndexedDB 6: publish Limen's F# contract bindings as a consumable package, released as Sigstore-attested NuGet release assets (LCP-044, LCP-079) | complete | limen, indexeddb, lcp-018 | high |
| WI-0163 | IndexedDB 7: functional F# store API (Limen.Store engine library): schema values, codecs, Result outcomes, migration planner, structured errors and diagnostics (LCP-045, LCP-049, LCP-053, LCP-055..LCP-057, LCP-072, LCP-073) | complete | limen, indexeddb, lcp-018 | high |
| WI-0164 | IndexedDB 8: F# in-memory store fake with the same contract, and the F# conformance runner over the shared vectors (LCP-074, LCP-075) | complete | limen, indexeddb, lcp-018 | medium |
| WI-0165 | IndexedDB 9: store performance baseline and budgets in Chromium and WebKit (LCP-078) | complete | limen, indexeddb, lcp-018 | medium |
| WI-0166 | IndexedDB 10: release Limen 0.8.0 with the F# store packages, echelon-registry entry and Conditor consumption proof; consumer and privacy guidance in docs/41 (LCP-068, LCP-070, LCP-071, LCP-079, LCP-080) | complete | limen, indexeddb, lcp-018 | medium |
| WI-0167 | URL state 0: requirements, decision record and backlog for navigable state in the URL (routing / URL-state module, Limen 0.9.0) | complete | limen, routing, requirements, lcp-005 | high |
| WI-0168 | URL state 1: routing semantics v2 and the F# library (typed definitions, view parameter types, defaults and canonical form, refine, outcomes, typed codec, legacy entries, reserved names, return targets, locations, links, inventory) | complete | limen, routing, url-state, lcp-005 | high |
| WI-0169 | URL state 2: the TypeScript routing library @echelon-foundry/limen/routing and the route inventory schema | complete | limen, routing, url-state, lcp-005 | high |
| WI-0170 | URL state 3: browser proof on a GitHub-Pages-like static server in Chromium and WebKit; examples/08-routing on the module | complete | limen, routing, url-state, lcp-005 | high |
| WI-0171 | URL state 4: EchelonFoundry.Limen.Routing as an attested F# package; docs/31 guidance (privacy, hash mode, outcomes, sign-in) | complete | limen, routing, url-state, lcp-005 | high |
| WI-0172 | URL state 5: release Limen 0.9.0 with the routing module, the echelon-registry entry and verification | complete | limen, routing, url-state, lcp-005 | high |
| WI-0173 | Implement Limen runtime version registry and diagnostics | complete |  | medium |
| WI-0174 | Correct Limen runtime verification for unloaded capability-only pages | complete |  | medium |
| WI-0175 | Record LIM-HTTP-001 intake: explicit cache mode on the Http effect (Praxis source input) | complete |  | medium |
| WI-0176 | Restore browser CI compatibility with a supported Ubuntu runner | complete |  | high |
| WI-0177 | EII-A: .NET WebAssembly interpreter frame-size compatibility check for guest assemblies (.praxis/inbox/documents/2026-10-28-EII-A-interpreter-frame-check.md) | complete |  | high |
| WI-0178 | Priority Five: document running limen wasm-check before browser integration tests (Echelon development speed optimization) | complete |  | medium |
| WI-0179 | Upgrade to echelon-current 1.42.0 (praxis 3.7.2 -> 3.25.0, ordo 1.5.0 -> 1.20.0) | complete |  | medium |
| WI-0180 | Shipped minimal example depends on @echelon-foundry/limen ^0.9.1, not ^0.7.0 | complete |  | medium |
| WI-0181 | Upgrade to echelon-current 1.43.0 (Praxis 3.26.0) | complete |  | medium |
| WI-0182 | Update agent docs to Praxis 3.25+ work command forms (backlog-transition --action ready, start/complete --id --occurred-at) | complete |  | medium |
| WI-0183 | Adopt UI-LAYOUT-INTERACTION@1.0.0 conformance for the product site: site fixes, test/ui-conformance suite, evidence (GH-107; supersedes #109's WI-0173 which collided with main) | complete |  | medium |
| WI-0184 | Guardrail: run the UI conformance suite as a blocking step of the Pages build, pinned to ubuntu-24.04 for Playwright (GH-107; supersedes #109's WI-0174 which collided with main) | complete |  | medium |
| WI-0185 | Adopt the shared Echelon release v2 contract (echelon.release/v2) for the npm package: release input, registry release-contract action in publish.yml, schema-validated in CI; supersedes PR #75 | complete |  | medium |
| WI-0187 | Pin workflow actions to commits, in installed workflows too | complete |  | medium |
| WI-0188 | Fix five kernel and renderer defects: XSRF token on redirects, text lost on submit, unsent requests, render time limit, repeated list keys | complete |  | high |
