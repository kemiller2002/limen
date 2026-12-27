/// The exact content of every file Limen installs.
///
/// These are held as data, not written inline at the point of use, for two
/// reasons: the planner needs the content in order to hash it before deciding
/// whether anything would change, and a test can assert on the bytes without
/// running an installation.
///
/// Nothing here embeds the CLI version. If it did, every release would mark
/// every installed file as changed and turn a routine upgrade into a diff.
module Limen.Core.Assets

/// The CI integration `init` registers.
///
/// It runs the CLI pinned to the version the repository records in its
/// installation manifest (`installedVersion` in `.echelon/limen.json`), read at
/// run time. An unpinned `npx` would float to whatever was published last, and
/// `--strict` would then fail every repository whose installation lags the
/// newest release (LIMEN011) for no change of its own. Reading the pin at run
/// time keeps the version out of this file's content, so a release does not
/// mark every installed copy as changed; `limen upgrade` moves the pin.
///
/// Releases before 0.7.0 were published as `Paths.legacyPackageName` and
/// installed an unpinned copy naming it. `upgrade` replaces such a copy with
/// this one like any other unedited tool-owned file — the manifest records the
/// hash of the copy the old release wrote — so the rename needs no migration
/// of its own (LifecycleTests: the "legacy-name workflow" cases).
let workflow =
    """# Installed and maintained by Limen (@echelon-foundry/limen).
# Edit freely — once changed, `limen upgrade` will stop rewriting it and will
# tell you what the current tool-owned version would have been.
name: Limen verify

on:
  push:
  pull_request:

permissions:
  contents: read

jobs:
  limen-verify:
    runs-on: ubuntu-latest
    steps:
      - name: Check out repository
        uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4

      - name: Set up Node.js
        uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: 22

      - name: Read the Limen version this repository records
        id: limen
        run: echo "version=$(node -p "require('./.echelon/limen.json').installedVersion")" >> "$GITHUB_OUTPUT"

      - name: Verify the Limen boundary with that version
        run: npx --yes "@echelon-foundry/limen@${{ steps.limen.outputs.version }}" verify --strict
"""

/// Every tool-owned asset, as (path, content, ownership).
///
/// `init` and `upgrade` both plan from this list, so the two cannot drift.
let managed =
    [ Paths.workflow, workflow, Types.ToolOwned ]
