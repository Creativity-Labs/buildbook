# Buildbook

A static assembly planner in the spirit of the KWS Rack Planner, but generic:
each project is a `build.json` plus its 3D models. The app renders the exploded
assembly, the bill of materials, animated build steps and a printable sheet.

Current project: **SGI Dial Box** (`builds/dialbox-sgi/`), generated from the
`Creativity-Labs/SGIDialBoXX` repository (parametric CAD, STLs, BOM, schematics).

## Run

```sh
./serve.sh              # http://localhost:8791
PORT=8899 ./serve.sh    # if 8791 is already taken
```

No build step: native ES modules, three.js vendored in `vendor/`. A static
server is required (`file://` will not load modules or STLs).

- `/` — project home (`home.js`, reads `builds/index.json`)
- `/planner.html?build=<id>` — project planner

## Viewing a single part

- Click a printed part in the 3D assembly: the card offers **View 3D** (in-page
  viewer) and **3dfx ↗** (opens <https://3dfx.drkz.org> with that STL).
- Bill of materials: every `.stl` row has a **3D** button (in-page) and a
  **3dfx** button (external viewer); the filename still downloads the file.
- The in-page viewer is derived from 3dfx: Z-up, orbit/zoom, wireframe, spin,
  mm bounding box and triangle count.
- The 3dfx hand-over uses `postMessage` (`?src=buildbook` → `3dfx:ready` →
  `buildbook:load`), so it also works when Buildbook runs on localhost, which
  the 3dfx server cannot reach. 3dfx also accepts a direct
  `https://3dfx.drkz.org/?url=<encoded stl url>` link (GitHub Pages or any
  `*.drkz.org` host; other hosts are refused).

## Layout

```
buildbook/
├── index.html / home.js / planner.html / app.js / style.css
├── vendor/                 # three.js + OrbitControls + STLLoader + spacemouse kit
├── .nojekyll
├── .github/workflows/      # GitHub Pages deploy on push to main
└── builds/
    ├── index.json
    └── dialbox-sgi/
        ├── build.json      # parts, hardware, steps, BOM, schematics, downloads
        └── stl/            # geometries, already in assembly coordinates
```

## build.json schema

```jsonc
{
  "id": "<id>",
  "title": "…",
  "subtitle": "…",
  "rev": "rev A",
  "source": "…",
  "blurb": "one line in the header",
  "view": { "pos": [x,y,z], "target": [x,y,z] },
  "downloads": [ { "label": "All STLs (ZIP)", "href": "project-stl.zip", "note": "…" } ],
  "parts": [
    {
      "id": "panel_upper", "name": "Upper panel", "file": "stl/panel_upper.stl",
      "qty": 1, "color": "#dedede", "group": "panel",
      "from": 2,                 // first step where it appears
      "position": [0,0,0],       // assembly coordinates
      "info": "…"
    },
    {
      "id": "knob", "file": "stl/knob.stl", "qty": 8,
      "instances": [[x,y,z], …]  // repeated parts
    }
  ],
  "hardware": [
    {
      "id": "screw", "name": "M3 × 12", "spec": "…", "qty": 4,
      "group": "panel", "from": 8, "enter": [0,0,28],
      "proxy": { "kind": "screw" },
      "instances": [ { "p": [x,y,z], "axis": [0,-1,0] } ]
    }
  ],
  "steps": [
    {
      "n": 1, "title": "…", "tag": "print",
      "text": "…", "tip": "…",
      "check": ["…", "…"],
      "offsets": { "panel": [0,-45,0] },
      "rot": { "panel": 180 },
      "camera": { "pos": [x,y,z], "target": [x,y,z] }
    }
  ],
  "bom": [ { "section": "…", "items": [ { "qty": 1, "name": "…", "note": "…" } ] } ],
  "schematics": [ { "title": "…", "src": "https://…/schema.svg", "note": "…" } ]
}
```

Hardware proxies: `insert`, `screw`, `grub`, `led`, `encoder`, `board`, `de9`,
`foot`, `wire`. Proxy axes are local **+Y**, except `encoder` and `led`, which
use **+Z** and are oriented with `"orient": "lid"` (a group transform).

## Adding a project

1. Create `builds/<id>/` and copy the STLs in **assembly coordinates**.
2. Write `build.json`.
3. Add the id to `builds/index.json`.
4. Open `?build=<id>`, walk every step, toggle X-ray and Exploded, click parts.
5. Check the diagnostics chip (bottom right): no JS errors.

Nothing to compile. The GitHub Actions workflow publishes the root on every push
to `main`.

## Sync rule

The planner is the build guide a person follows: it must never disagree with the
CAD or the BOM.

When `enclosure/`, `hardware/BOM.csv`, dimensions, wiring, quantities or the
assembly order change:

- copy the STLs into `stl/` with the same filenames;
- update `parts[]` (file, qty, color, group, from, info; `instances[]` for repeats);
- recompute placement from the CAD, never by eye;
- update `hardware[]` (qty, from, enter, instances with p/axis);
- update `steps[]` text/tip/check/offsets/rot/camera;
- make `bom[]` sections and quantities match `hardware/BOM.csv` exactly;
- point `schematics[]` at the source SVGs (absolute URLs), never copy them;
- bump `rev` on any user-visible change.

All buildbook content is **English only**. `build.json` is data; `app.js` is the
engine — only touch it if the schema cannot express the change, and keep it
project-agnostic. Do not duplicate `docs/assembly.md`: steps live in
`build.json`, the markdown stays the long-form reference.

## Verify

```sh
./serve.sh
# open http://localhost:8791/planner.html?build=dialbox-sgi
```

Walk all steps with the arrow keys, toggle X-ray and Exploded, click parts. No
part in the wrong position, no JS errors in the diagnostics chip. Run the T1/T2
checks if wiring changed.

## Publish

Commit to `main` and push. The Pages workflow deploys the site. If Pages is not
enabled: Settings → Pages → Source: **GitHub Actions**.
