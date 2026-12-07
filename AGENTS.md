# AGENTS.md — Buildbook sync

This project has two repositories:

- **Creativity-Labs/SGIDialBoXX** (this repo): firmware, CAD source
  (`enclosure/3mf/SGI-DialBox-10mm-aperture-laterali.3mf`), STLs
  (`enclosure/stl/`), `hardware/BOM.csv`, schematics (`hardware/*.svg`),
  long-form docs (`docs/assembly.md`).
- **Creativity-Labs/buildbook**: static assembly planner. The dial box project
  lives in `builds/dialbox-sgi/build.json` and is published at
  <https://creativity-labs.github.io/buildbook/>.

The planner is the build guide a person follows: it must never disagree with the
CAD or the BOM.

## When to update the planner

Any change to `enclosure/` (parameters, STL geometry), `hardware/BOM.csv`,
dimensions, wiring, part quantities or assembly order.

## What to update in buildbook: builds/dialbox-sgi/

1. Copy changed STLs into `stl/` with the same filenames.
2. `parts[]`: one entry per printed part family (file, qty, color, group, from,
   info). Repeated parts use `instances[]`.
3. Placement: printed parts are already in **assembly coordinates**
   (cap 0…4.8, shell 2.4…35.4, knob parts at z = 18.4, flush with the front). The design is the flat
   2×4 shell: there are no lid STLs. The `lid` block (`rx: 180`) is only used to
   flip the `led` proxy dome upward (`orient: "lid"`); it does not transform
   printed parts. If a position changes, recompute every instance from the
   3MF — do not eyeball it.
4. `hardware[]`: proxies (`insert`, `screw`, `grub`, `led`, `encoder`, `board`,
   `de9`, `foot`, `wire`) with qty, from, enter, instances `{p, axis}`.
5. `steps[]`: title, text, tip, check[], offsets, rot, camera. Text describes what
   the builder does, not electronics theory.
6. `bom[]`: sections and quantities must match `hardware/BOM.csv` exactly.
7. `schematics[]`: absolute URLs to the source SVGs in this repo; never copy them.
8. Bump `rev` on any user-visible change.

## Rules

- **English only** in buildbook: no Italian strings anywhere.
- `build.json` is data; `app.js` is the engine. Touch `app.js` only if the schema
  cannot express the change; keep it project-agnostic.
- Do not duplicate `docs/assembly.md`: the steps live in `build.json`, the
  markdown stays the long-form reference.

## Verify

- `./serve.sh`, then open
  <http://localhost:8791/planner.html?build=dialbox-sgi> (use
  `PORT=8899 ./serve.sh` if 8791 is taken).
- Walk all steps with the arrow keys; toggle X-ray and Exploded; click parts.
- No part in the wrong position, no JS errors in the diagnostics chip.
- Run the T1/T2 checks if wiring changed.

## Ship

Commit to `main` and push both repos. The buildbook Pages deploy runs on push.
If Pages is not enabled: Settings → Pages → Source: GitHub Actions.
