# Solsmith

> **Solsmith has moved to https://solsmith.machinelibrary.ai.** This repository is the last version from before the move and is
> not developed any more; its address shows only `moved/`, which takes along what a browser keeps here.

CAD and simulation for building, by **Martian Forge Company**: draw what is to be built, stand it on the real land,
and see beforehand what the builders would meet — whether it holds, how deep the piles go, how much soil is moved,
what to order, and how to put it together step by step. It runs in the browser. **2D drawing** makes dimensioned plans — lines, rectangles, circles, texts, piles, all held by geometric constraints — from a
blank sheet or from presets (shipping containers, pile grids). Piles can then be set out on site with a
tape: what to measure next, which piles to move and where, minimal move plans, misread detection.
**3D modeling** builds anything from sticks and sheets in the standard sizes of a country, from scratch or from
presets (roof, house, terrace, container, piles, heat from the ground), puts it on a survey of the land, checks it under snow and
wind by the code of the country, tells how warm and dry a house will be, and turns it into volumes, a cutting plan and an order list. It also opens, edits and saves models for 3D printing.

Live: https://ppodolsky.github.io/solsmith/ · works offline once opened (installable PWA).

> Formerly Buildkit. Saved data, project files and package names keep the old `buildkit` identifiers, so
> existing sketches and files still open. Don't rename them. For the same reason sketches of the drawing
> tool are stored under its first name, `piles`, and `#/piles/…` links lead to `#/drawing/…`;
> likewise 3D projects are stored as `framing`, and `#/framing/…` leads to `#/modeling/…`.

## Quick start

```bash
corepack enable          # pnpm (version pinned in package.json)
pnpm install
pnpm dev                 # http://localhost:5173
pnpm check               # format, lint, typecheck, unit tests
pnpm build && pnpm e2e   # production build + browser tests (desktop + phone)
```

Local browser tests can use an installed Google Chrome: `PW_CHANNEL=chrome pnpm e2e`
(otherwise `pnpm --filter @buildkit/web exec playwright install chromium` once).

## How it is layered

Each layer knows only those above it in this list; ESLint keeps it so (`LAYERS` in `eslint.config.js`).

| Layer      | Knows                                                                                                                                    | Does not know                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `geometry` | points, rings, rigid transforms                                                                                                          | what anything is made of     |
| `physics`  | matter (densities, stiffness, soils), mechanics (beams, sections, blades in soil), statics (how a load goes down through bodies)         | roofs, building codes, shops |
| `norms`    | what a code asks for: loads, strengths that may be used, frost depths, nailing tables, and the documents behind them                     | what is being built          |
| `framing`  | the building: materials to buy, the model, joints, guide, order; turns itself into bodies for `physics` and judges the forces by `norms` | screens                      |
| `apps/web` | screens, projects, accounts                                                                                                              | how anything is calculated   |

Numbers live in dictionaries, not in formulas: a law of nature or a property of matter in `physics/src/matter`, a clause of
a document in `norms/src/library` (each entry with its source), a size from a shop in `framing/src/materials`.

- **Loads** — `norms`: a surface is a roof, a canopy, a wall, a floor or a fence, and a code turns that and the site
  into loads. Built in: SP 20.13330 (Russia), Eurocode (recommended values), IBC with ASCE 7 (USA) and NBC (Canada).
  Every load carries its formula and its table or clause; `library/docs.ts` lists the documents, with the edition used
  and what was read first-hand. `framing/src/strength/regulated.ts` finds the surfaces in the model, weighs them and
  shares roofs out between posts; what a surface is can be set by hand (`Panel.is`).
  To add a code: write `codes/<id>.ts` with a `Code`, list its documents, add its texts under `loads.site`, and write
  `timber/<id>.ts` with its grades, strengths and limits of sagging.
- **Land** — `terrain` turns a survey (points, grids, LandXML, DXF, scans) into a grid of levels;
  `Land.at/turn/zero` say which spot of it is 0, 0, 0 of the project. Without one the ground is level 0. Everything
  asks `groundOf(model)` (or `firmGroundOf`, which leaves out fresh fill) for the ground: loads, piles, posts. A level
  place (`Land.pad`) is dug and filled with banks; `earthworkOf` counts the soil. `model/stands.ts` fits piles and posts.
- **Verdict** — `framing/src/strength`: `bodies.ts` turns the model into bars, posts and blocks; `physics/src/statics`
  finds what rests on what (`Contacts`) and follows the load from battens to the ground (`follow`); `judge.ts` checks
  timber, steel, walls and screw piles against the code and frost, and says go, no-go or, when a part could not be
  checked, neither. A margin of safety (`margin` of the site, `safety` of a thing) is held to by `safety.ts`. What joints and footings have to be it
  works out (`needs`); the little that is left it lists with the forces (`asks`).

- **Heat** — a house is made with all of its layers (`generate/pies.ts`: frame, timber or masonry walls on an insulated
  Swedish slab, a Finnish foundation or joists) and `heat/fit.ts` makes the insulation as thick as the code of the place
  asks, and dry. `heat/envelope.ts` and `stack.ts` read the layers back from the 3D model, so what is changed by hand
  counts; `report.ts` puts together heat loss (ISO 6946, ISO 13370, SP 50), water inside the layers month by month
  (ISO 13788), windows by their glass, frame and size (EN 673, ISO 10077-1), air with or
  without a recuperator, its ice and fans counted (`airing.ts`), sun by latitude and in the rooms (`sunlight.ts`), and a heat pump on
  pipes in the ground over 25 years (`ground.ts`). The laws are in `physics/src/heat`, what a country asks for in
  `norms/src/warm.ts`, its weather in `norms/src/library/climate`.
- **Energy** — `energy/report.ts` says what a house takes in a year and what that costs, by what warms it, with the class
  of its country: Russia by SP 50.13330 (letters of the 2012 edition), the EU by the scale of Germany's GEG, others beside
  usual homes there. `ways.ts` lists what could be better, and `improve.ts` tries each on the model itself, in turns, and
  puts the best together. Scales, CO₂ and boilers are in `norms`, prices of energy and of machines in `prices/energy.ts`.
- **Air** — `physics/src/air` solves a network of openings, cracks, ducts and fans for pressures and flows, with wind
  pressure by the angle and the land around. `framing/src/air` reads what is drawn (windows, vents, ducts, leaks) and says
  whether fresh air is enough by the code, where it goes on a calm, a cold, a windy and a summer day, what a fan has to
  push, which holes ducts need and whether closed spaces dry. `generate/ducts.ts` lays ducts in a house and grilles in a
  container; rooms are a proposal, as no partitions are drawn: the house is one space. The laws of each country are in
  `norms/src/vents.ts`, the wind by month in its climate tables.

### Units

Everything inside — code, files, commands, queries — is in SI units, one for each quantity:

| Quantity                | In           | Quantity               | In                              |
| ----------------------- | ------------ | ---------------------- | ------------------------------- |
| length of a thing       | mm           | temperature            | °C                              |
| depth of frost          | m            | heat flow, energy      | W, kWh                          |
| area, volume            | m², m³       | heat resistance, U     | m²·K/W, W/(m²·K)                |
| mass, mass along        | kg, kg/m     | air, water in a wall   | m³/h, g/m²                      |
| force, pressure, stress | kN, kPa, MPa | wind, as a code has it | m/s (EU, USA), kPa (RU, Canada) |

Feet, pounds, psf, °F and the like are met in three places only: where something typed, a foreign file or a standard is
read; where something is shown; and in tables of `norms/src/library` that keep the units their standard prints (so they
can be checked against it) and are converted where they are read out. Formulas quoted from such a standard (`how`) keep
its units too, and name them.

- `geometry/src/units.ts` has the exact size of every customary unit; ESLint refuses such a number anywhere else.
- `useUnits()` (`tools/modeling/model/units.ts`) shows every quantity, in the units of the project's preset. How numbers
  are rounded is written there: once, at the very end; what was typed comes back as typed. `QuantityInput` and
  `LengthInput` are fields that keep SI.
- Goods have their exact size (`inches(7 / 16)`), and what they are sold as (`2×6`, `R-19`) is their name.
- What a dialog offers in feet is round in inches (`generate/round.ts`) and is said in its command; a command by itself
  keeps its millimetres, because stored histories replay it.
- The drawing tool and 3D printing are in millimetres for everybody, and say so.

## Repository layout

```
packages/                     framework-free TypeScript, unit-tested (Vitest)
  geometry/                   vectors (2D and `vec3`), rings, rigid transforms, small dense linear algebra
  physics/                    matter, mechanics and statics: how things behave, whatever a code says about them
  sketch/                     2D geometric constraint solver (CAD sketch): fix, distance, ΔX/ΔY,
                              horizontal/vertical, angle, ratio, on-line; DOF + conflicts
  survey/                     distance networks: least-squares adjustment, rigidity,
                              blunder detection (data snooping), next-measurement advisor
  cad/                        generic 2D CAD document: points, lines, constraints, elements on points
                              (circles, texts, or a tool's own such as piles);
                              snapping, dragging through the solver, selection actions, drawings
  interop/                    CAD import / export: DXF, SolveSpace, FreeCAD, SVG, survey point CSV
  pile-field/                 the pile-field domain: container catalog (ISO 668), pile sketches and
                              the containers on piles and pile grids, measurements, minimal-moves placement
                              search, plan pipeline, ordered set-out instructions
  framing/                    the building
    materials/                standard sizes by country, sheets, piles, hardware, containers
    model/                    the document, its geometry, the ground under it, ways to change it
    generate/                 roofs, houses, terraces, containers, piles
    strength/                 loads on it and whether it stands
    joints/  assembly/        what holds the parts together; the step-by-step guide
    protect/                  where wood gets wet, and what is put on it against that
    order/                    which lengths to buy and what fits in each, order list
    sawing/                   the cutting map: marks of pieces, lines on every stick, drawings, order of work
    prices/                   what things usually cost in each country, and the work
    design/                   the cheapest sizes that hold: for what is made, and for anything drawn (`drawn.ts`)
    script/  file/            the verbs that build; the project as a file and as text
    presets/                  objects that are kept, and scripts that ask for sizes and make them
  script/                     commands, their history, and scripts that give them
  terrain/                    the surface of the land from a survey: levels, contours, cut and fill
  norms/                      building codes: loads of snow, wind, people and own weight on a surface, the
                              library of the documents behind them
  mesh/                       triangle meshes for 3D printing: STL / OBJ / 3MF in and out, checks,
                              transforms, solid operations (Manifold, WebAssembly)
apps/web/                     the React app
  src/app/                    shell, routing, theme, tool registry, sketch library, accounts (backend/)
  src/cad/                    the CAD editor (canvas, glyphs, constraint rows) any tool can use
  src/components/ui/          shadcn/ui components (Radix + Tailwind) — generated, keep as is
  src/components/             app-level form helpers (NumberInput, NativeSelect)
  src/drawing/                drawing kit: world-mm viewport (pan/zoom/pinch/fit), primitives
  src/stage/                  3D view (three.js, loaded only when a 3D mode opens)
  src/project/                the open project, seen in 2D and in 3D: its language, history, library, menu
    presets/                  the one collection of presets, its card, forms and the generator editor
  src/tools/<tool>/           one folder per tool (feature): model, drawing, modes
    drawing/model/            types of the drawing, parsing of saved data, actions, derived hooks
    drawing/piles/            pile layers (heads, marks, set-out lines) and card diagrams
    drawing/design/           Design mode — toolbar, inspector, layers, pile list
    drawing/fieldwork/        Field work mode — measurements, advisor, plan, move cards
    modeling/design/          Design mode — draw sticks and surfaces, roof / house / container dialogs
    modeling/site/            Site mode — the land from a survey, piles fitted to it, a level place
    modeling/assembly/        Assembly mode — the guide step by step, joints and what fastens them
    modeling/wood/            the card, the line and the link about the protection of wood
    modeling/order/           Order mode — order list, prices, CSV
    modeling/sawing/          the cutting map in Order mode: sticks, drawings of pieces, on paper, ticks
    modeling/loads/           Loads mode — site, loads on every surface and post, library of codes
    modeling/print/           3D print mode — open, check, edit and save models
  e2e/                        Playwright tests (desktop + phone)
```

### Layer rules

- `packages/*` never import React, Zustand or app code (enforced by ESLint). Everything that
  computes is a pure function over plain data — easy to test, and ready to move into a Web Worker
  if it ever gets heavy.
- `geometry` ← `physics` ← `norms` ← `framing`, see above.
- `geometry` ← `sketch`, `survey` ← `cad`, `interop` ← `pile-field` ← `apps/web`. New tools reuse `geometry`, `sketch`
  and `survey` and add their own domain package.
- `framing` also stands on `terrain`, `script` and the container catalog of `pile-field`; `mesh` knows only `geometry`.
- Inside the app, a tool talks to the shell only through its `ToolDescriptor` (`app/registry.ts`).

## Lint rules

`pnpm lint` is strict: typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked`, no warnings, and no
`eslint-disable` without a use. A function has at most 120 lines, 6 parameters and a complexity of 20. Older code that is over that is
counted in `eslint-suppressions.json`: a new case fails, and so does a count that is too high. After making such
code simpler, run `pnpm lint --prune-suppressions`.

## Conventions

- **Interface:** simple and intuitive, the answer first, little text; the rules are in [CLAUDE.md](CLAUDE.md).
- **Units:** SI, lengths in millimetres (see Units above); angles in degrees, counter-clockwise positive.
- **Coordinates:** X along the containers, Y across, **Y up** (CAD convention). Drawings map world
  → screen in `drawing/view.ts`; shapes are drawn in screen space so lines stay crisp and text
  upright at any zoom.
- **Identity:** entities have stable `id`s; `label`s are for people and can be renamed freely.
- **Colours:** use the theme tokens (`--draw-*`, `--ok/--warn/--err/--move`, shadcn tokens) — never
  hard-coded colours — so light/dark themes just work.

## Domain model (2D drawing)

- **Design** — a `CadDocument`: `points` (stable `id`, solved position), `lines` between them,
  `constraints` (`@buildkit/sketch`) and `elements` on points: circles, texts and piles (a `label` and a
  field-work role `measure | derive`). `solveSketch()` is a
  Levenberg–Marquardt solver from the current positions with per-coordinate damping (free
  directions don't move; dragging pulls a point as far as constraints allow); it reports DOF, fully
  determined points and conflicting constraints. Stored positions are always the solved ones.
  `generateDesign()` builds a fully constrained sketch from containers joined end to end, `pileGrid()`
  one from columns, rows and spacings.
- **Field work** — `Measurement { a, b, reading, correctionA, correctionB }` (corrections: fixed
  extra tape length at either end, subtracted). `computePlan()` = adjustment → rigidity check →
  blunder test → minimal-moves rigid placement (proven by branch-and-bound) → move order.
  Piles marked `derive` are either measured too, or set out afterwards (`setoutPlan()`): in an order
  where each uses only piles already in place — on the string between the two piles it lies between,
  or by swinging two tapes from its constraint partners / nearest placed piles. `suggestNext()` picks
  the most useful next pair to measure.

## State: one project, one language, one history

`src/project` holds the open project (`Whole`): what stands on the site in 3D, and its drawing from above with the
relations and field measurements that only a drawing has. Piles and containers are in both; `language.ts` brings the
other side in step after every command (`above.ts` says how a drawing maps to the model and back).

- **Everything has a pose** — generators build in axes of their own; `model/pose.ts` mirrors, turns and moves the result.
  Whatever was made keeps where it stands as `place` among its choices, so it stays there when it is made again, and
  `generate/carry.ts` is the one way to move, turn and mirror things: a roof and piles go with what they were made for.
- **What is changed by hand stays** — `generate/byhand.ts` compares a thing with what its choices make, and does the same
  to the pieces that come in place of those when it is made again. Nothing is stored for it.
- **Every change is a command** — `store.do([act('move', …)])`. `tools/*/model/actions.ts` turn what hands do into
  commands; the verbs are in `packages/framing/src/script` (building) and `project/drawing.ts` (drawing, field work).
- **Undo goes along the log** (`packages/script`, `Timeline`): the state at any step is made again from the
  commands. Typing and dragging join into one step. Only the 3D print bed keeps an undo of its own: its meshes are
  too big for a log.
- **Scripts** are a small, safe subset of JavaScript (`packages/script/src/run.ts`; nothing is `eval`ed) with the same
  verbs: `spread("beam", { times: 2 })`. People run them under "History and scripts", an assistant through
  `window.solsmith` (`run`, `help`, `history`, `undo`, `redo`). `projectManual()` writes the manual out of the verbs.
- **As text** — `writeProject()` gives the project in plain words and numbers, `readFile()` reads that and the files of
  all earlier versions.
- It is saved to `localStorage`. What cannot be read is kept under `<key>/unreadable` instead of being overwritten;
  `sessions.ts` takes over what versions with a separate drawing and model left open.

Derived data (`useDesign`, `useFieldwork`, `useTakeoff`) is memoised from the store. UI-only state (selection, current
tool) lives in `src/cad/editor.ts` and `tools/modeling/model/editor.ts` and is neither saved nor undoable.

### Presets

A preset is a named entry of one collection, and it is one of two things (`packages/framing/src/presets`):

- **objects** that were kept: a part of a project in the words of a project file, with the user's own materials it is
  made of and, if it was taken from the drawing, its points and relations. `takeObjects()` takes them out of a model,
  the verb `put` puts them in, with new ids. Roofs stay on their houses and can still be made again with other choices.
- **a generator**: a script that asks for what it needs.

  ```js
  const length = ask("Length", 6000, { unit: "mm", min: 1000, max: 30000 });
  const posts = ask("Posts", 4, { whole: true, min: 2, max: 30 });
  if (ask("With a rail", true)) add({ role: "beam", … });
  ```

  There is no other description of its form: the script is run on the open project without changing it, and what it asks
  on the way becomes the fields, so a question may depend on an earlier answer. `ask` takes a length (`unit: "mm"`), a
  number, `true` / `false`, a list (`of`), a `material` or a `thing` of the project (`presets/ask.ts`).

In 3D it is one command, `make("Workbench", { Length: 2000 })`, and what it made is one thing afterwards: `model.recipes` keeps
its script, the answers and how it came out, so `remake("Workbench", { Length: 2400 })` makes it again where it stands, with
what was changed by hand (`script/recipe.ts`). Only `script/play.ts` runs the script; the plain commands that came out go into
the history inside of `make`. So undo, reopening and saved files need neither the preset nor its interpreter, and changing or
deleting a preset changes no project. A length asked with `along: "x"` can be pulled at in the drawing (`script/pull.ts`), like
those of houses, roofs and piles.

Those of the app are in `project/presets/built-in.ts`, in English; `i18n/presets.ts` puts their quoted words into other
languages. Roof, house, terrace, container, piles and loop have a dialog of their own in 3D (`FORMS` in
`tools/modeling/design/PresetsCard.tsx`); any other entry gets the form made of its questions. The user's own are in the library
under the tool id `piles-template`, which is what they were called when they could only keep a drawing; entries from that
time are read as objects. As a file a preset is JSON with `solsmithPreset`, checked like any file; `solsmith` in it is the
`WORLD_VERSION` it was written in, for later versions to convert it. A script from somebody else only ever runs in the interpreter of `packages/script`.

The standard sizes of a country (`materials/presets`) are another thing: what is sold there, not something to put in.

## Sketch library and accounts

Every sketch is saved by name on the device (`app/library.ts`, `LocalLibrary`): instant and offline.
Accounts are optional: with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set at build time people
can sign in, and `syncedLibrary()` keeps the device and their rows of the `sketches` table
(`supabase/migrations`, protected by row-level security) in step in the background:

- `updatedAt` changes only when the content does, never because a sketch was opened;
- a write names the version it replaces (`update … where updated_at = …`), so a device that was away
  can't overwrite newer work; if both sides changed, both versions are kept;
- a deleted sketch leaves a marker (`summary = '#deleted'`), so other devices don't bring it back;
- sketches of another account on the same device are hidden and never uploaded.

Projects are saved by `project/library.ts`, under the tool ids `framing` (also for new ones) and `piles` (older drawings).
A tool saves with `library.save()` and joins the sync with `registerSync()` (`app/sketches.ts`).

## Languages

`apps/web/src/i18n`: i18next with typed resources — English (`locales/en`) is the source; each
other language (`locales/ru`, …) is typed `Translation<typeof en>`, so a missing key fails the
build, and a unit test checks keys, plural forms (Russian: one / few / many / other) and
`{{placeholders}}`. The language comes from the user's choice (globe menu, saved per device), else
the browser. Numbers and dates follow it (`fmt()` → `5 858,5` in Russian; inputs accept a comma).
Components use `useTranslation('<namespace>')`; framework-free packages stay English and the app
translates their output by id (selection actions, constraint kinds, snap labels); import / export
messages are translated in `i18n/interop.ts`, where a test finds any that lacks a translation.

To add a language: add it to `LANGUAGES` in `i18n/index.ts`, copy `locales/en` to `locales/<code>`
as `Translation<…>` files, translate, and register it in `i18n/index.ts`.

## 3D modeling

`tools/modeling` calculates quantities, loads and, **for roofs and what carries them only**, whether they hold.
Soil goes by its kind, not by a survey. Floors, notches and holes, tested loads of clamps, earthquakes and ice are not
covered, and the pages say so: an engineer has to check the design before anybody builds it.

- **Model** — `packages/framing/src/model/model.ts`: members (a line with a section), panels (a polygon with a
  sheet or covering) and boxes (containers). Millimetres, X along the building, Y across, **Z up**. The
  generators (`generateRoof`, `generateHouse`) make the same ordinary parts that are drawn by hand.
- **Steel, piles and hardware** — steel sections by EN, GOST, AISC and AS/NZS (`materials/presets/steel.ts`), screw, tube and
  concrete piles by Russian and US standards (`materials/presets/piles.ts`), clamps for container corner fittings, rail
  brackets and bolts (`materials/parts.ts`). A roof over a container lies on it, tied down
  to those clamps, or stands beside it on long posts; canopy posts stand on piles.
- **Terraces** — one generator (`generate/terrace.ts`) for any outline with square corners and whatever stands in it. An
  `Obstacle` (`generate/obstacles.ts`) is only an outline in plan over some heights, found from the shapes of the model, so it
  needs no code for what is there. `frameAround()` (`generate/around.ts`) frames round them. "Beside" something is `round()`
  in `generate/region.ts`, which gives an outline; what a container or a house wants (a level, room for doors) is data from
  `generate/bases.ts`. After every command `reframed()` (`script/build.ts`, by way of `after` of the language) frames a
  deck anew when something came into its place or left it. A deck may take part of a side (`startGap`, `endGap`), may hang on
  the posts of a roof in its way, and stands on piles or on slabs laid on gravel (`generate/pads.ts`, judged by
  `strength/pads.ts`: soil under them, the largest and highest deck a code lets stand so, and nothing tied to a building).
- **2D ⇄ 3D** — one project seen two ways, see "State". `model/plan.ts` keeps what only one side knows (levels and pile
  lengths in 3D, relations in 2D).
- **Standard sizes** — `packages/framing/src/materials/presets`: Russia, Europe, USA, Canada, UK, Australia. Every
  material names its source, or is marked as typical. A size that people add,
  or a whole preset of their own, travels inside the project file. Material ids are saved in projects:
  never rename or reuse one.
- **Prices** — `packages/framing/src/prices`: what things usually cost in each country a preset is for, every one with who
  says so, when it was seen and whether it was found on the page, only in a list, or is an estimate. A price that people type
  always wins; a total with a usual one in it is "about", and what nobody has a price for is said, never counted as free.
- **Sizes that are worked out** — `packages/framing/src/design`: a `Plan` says in one place what is open about a thing (steps that repeat,
  sizes that follow from forces) and `search` finds the cheapest that holds. Whether it holds is asked of the same judge as
  everywhere (`tried()` in `strength/judge.ts` finds the forces once and tries other sizes under them); what no force would
  forbid but nobody would build is in `limits.ts`. Roofs, frame houses, terraces and piles under a container are made this way as soon as
  snow and wind are known; before, in the usual sizes.
  - `safety` is the one thing to say about strength: 1, as the code asks, unless the project (`site({ safety: 1.25 })`, kept as
    `margin: 0.25`) or the thing itself (`roof({ safety: 1.5 })`) asks for more; the higher one counts, and the judge holds
    each thing to its own (`strength/safety.ts`). `safety: null` gives the usual sizes, `"auto"` works out one size,
    `designs("Roof")` compares a few.
  - The history keeps the sizes that came out and which of them were worked out (`auto`), so it leads to the same thing when
    prices change. Commands from before `WORLD_VERSION` 7 are read with `safety: null` (`commandNow()`).
  - A search goes in small steps: `patiently()` runs a script that has to wait for one so that the page stays alive, and what
    was worked out lately is remembered, wherever on level ground it stands.
- **Order** — `takeoff()`: cut lengths are packed into stock lengths with the saw cut counted; surfaces
  become sheets, rolls or square metres with waste. What fits no stock length is reported, not hidden.
- **3D print** — `packages/mesh`: `readMeshFile()` treats files as untrusted (size limits, own errors).
  Solid operations need closed meshes and refuse others. Models are kept in IndexedDB.
- three.js, the solid kernel and the tool's texts load with the tool, so the other tools stay small.
  The service worker keeps them for offline use.

To add a country: a file in `materials/presets/`, an entry in its `index.ts` and its name in
`locales/*/framing.ts`. Tests check ids, sizes and sources.

### Joints and the assembly guide

`packages/framing/src/joints/` finds where sticks touch (`touch.ts`), names the joint by their roles, and fastens it (`fixing.ts`):
nails by the tables of the code for houses, screws and bolts as many as the wind and snow of the Loads tab need. `place.ts` puts every
one of them in space, for the 3D view, the drawings and the order list. The user changes a kind of joint, not one of them; only what
was changed is saved (`joints` of the model, `joint("rafter", { by: "screws", d: 8, count: 3 })` in scripts).

Steel that is bought by the piece (hangers, angles, ties, post caps, U brackets) is in `materials/connectors.ts`, its strength by the
makers' tables in `packages/norms/src/library/connectors.ts`; `connect.ts` says what fits where. What has to be sawn for a joint is
found in `cut.ts` from sticks drawn into each other, no deeper than the code lets it; `cutoutsFor()` gives it stick by stick. A beam
that goes past the side of a post is in `side.ts`. `design/joints.ts` tries every way of a kind in `WAYS` and says which is best and
why: it holds, then it costs least with the work. In scripts that is `ways("rafter")` and `join("all")`. A new connector is a row in
the dictionary and one in `CONNECTORS`; one of a new shape also needs its room in `connect.ts` and its picture in `connected.ts`.

`assembly/guide.ts` puts the parts in the order of building, with the sizes to keep; its numbers come from the dictionaries of
`packages/norms/src/library`. The words are in `i18n/locales/*/assembly.ts`, one line to an instruction, and `assembly/words.ts` says
which sizes a line needs: without them it is left out. A new step is a kind in `STEP_KINDS`, its lines in `LINES` and their texts.

### Sawing

`order/packing.ts` decides what to buy; neighbours with slanted ends share a cut, and that never buys more than laying them tip to tip.
`packages/framing/src/sawing/` says how to saw it. Sticks of one shape, however they were drawn, are one kind with a mark (`kinds.ts`):
a letter for the section, a number for the shape, long ones first. Marks follow from the model, so they can change when it does.
`map.ts` puts the lines of every stick on marks of a tape, all measured from one end, rounded so that no piece is short; what a stick
has over goes into squaring its crooked end (10 mm), unless `settings.trim` asks to buy for that. What joints want sawn out comes in as
`Cutouts` through `cutoutsFor` (`joints`): bodies, drawings, the map, the guide and scripts (`cuts()`) all ask there. Ticks of what
is sawn stay on the device, by shape. Sheets have no map: only their area is counted.

### Wood protection

`packages/framing/src/protect/` reads off the model where each piece of wood stands (`place.ts`: rain, ground, concrete, a dry
room; as use classes of EN 335), gives it what the code of the country asks for there (`needs.ts`), and counts litres and cans
(`amounts.ts`). Rates, drying and renewal are in `physics/src/matter/coatings.ts`, clauses in `norms/src/library/wood.ts`, cans in
`framing/src/materials/coatings.ts`. What is left to taste is `protect` of the model: `protect({ outside: "visible", inside: "bare" })`,
`protect({ of: "fascia", with: "paint" })` for some pieces, `protect(null)` for none. New projects start with it; those saved
before it do not have it, so their order and guide stay as they were and the card only says what is missing. Strength does not
read these classes: `norms` takes one moisture for all wood of a country.

## Shop

`tools/shop` is a small catalog. It has no cart, payments or database: the request form writes a
message that the visitor sends from their own Telegram or mail, so the site stores no personal data.

- **Contact:** `VITE_SHOP_TELEGRAM` (username) and / or `VITE_SHOP_EMAIL` in `apps/web/.env`. They are
  public. With neither set, the page says requests are not open yet.
- **Bot (optional):** `supabase/functions/shop-bot` is a Telegram bot connected to the owner's Business
  account. It confirms requests on the owner's behalf, ignores every other chat message and stores
  nothing. Create it in @BotFather with Secretary Mode on, then run
  `supabase/functions/shop-bot/setup.sh <project-ref>`. It recognises a request by the first words of
  `request.message` in `locales/*/shop.ts`; a unit test keeps the two in step.
- **A new product:** add it to `catalog.ts`, its texts to `locales/*/shop.ts` under `products.<id>`, and
  its images as `public/shop/<id>/<image>-<language>.jpg` (4:3). A unit test checks the images exist.
  With `part` set, that part of a 3D model links to the product from the order and the design.

## Adding things

- **A preset:** an entry in `project/presets/built-in.ts`, its words in `i18n/presets.ts`, an icon in `PresetsCard.tsx`; tests run
  it on the standard sizes of every country.
- **A new constraint type:** add it to `packages/sketch/src/constraints.ts` (residuals + points), a
  glyph in `apps/web/src/cad/glyphs.tsx`, metadata in `src/cad/meta.ts`, and a selection
  action in `packages/cad/src/actions.ts` if it is created from a selection.
- **A new mode for the drawing tool:** add a component under `tools/drawing/<mode>/` and an entry in
  `tools/drawing/index.ts` → it gets a route (`#/drawing/<mode>`) and a tab in the top bar.
- **A new tool:** create `tools/<tool>/index.ts` exporting a `ToolDescriptor` (modes are lazily
  loaded), add it to `app/tools.ts`, and put its domain logic in a new `packages/<tool>` package
  with tests.
- **A UI component:** `pnpm dlx shadcn@latest add <name>` inside `apps/web` (then make sure imports
  use `@/lib/utils`).
- **A drawing:** render inside `<Viewport content={box}>`; use `useView()`/`toScreen()` and the
  primitives (`Poly`, `Seg`, `Dot`, `Label`, `Cross`, `Badge`, `ScreenArrow`).

## CI / deployment

`.github/workflows/ci.yml` runs format check, lint, typecheck, unit tests, build and the browser
tests on every push and pull request; pushes to `main` deploy `apps/web/dist` to GitHub Pages.
The build reads `BASE_PATH` (the Pages sub-path); routing is hash-based, so static hosting needs no
rewrites.
