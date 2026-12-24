import type { Preset } from '@buildkit/framing';
import type { ContainerSpec } from '@/tools/drawing/model/deps';
import { kitOf } from './drawing';

/**
 * The presets that come with the app: generators in the language everybody can write, and things as
 * they were kept. Their texts are English; `i18n/presets` has them in other languages.
 *
 * Rafters, posts and piles are not asked for: the verbs work out the cheapest that hold the loads of the
 * place with the margin of safety that is asked for.
 */
export type View = '2d' | '3d';
export interface BuiltIn extends Preset {
  /** Where it is offered: a roof is nothing to put into a drawing from above. */
  readonly views: readonly View[];
}

const BOTH: readonly View[] = ['2d', '3d'];
const SPACE: readonly View[] = ['3d'];
const FEET: Readonly<Record<string, ContainerSpec['label']>> = { 10: '10′', 20: '20′', 40: '40′' };
const SIZES = `{ of: ${JSON.stringify(FEET)} }`;

const generator = (id: string, name: string, views: readonly View[], source: string): BuiltIn => ({
  id,
  name,
  views,
  makes: { kind: 'script', source: source.trim() },
});

const ROOF = `
const on = ask("On", selected()[0], { thing: ["container", "house"] });
const shape = ask("Shape", "gable", { of: { gable: "Two slopes", mono: "One slope", canopy: "Over the yard too" } });
const pitch = ask("Pitch, °", shape === "gable" ? 30 : 8, { min: 3, max: 60 });
const safety = ask("Margin of safety", 1, { min: 1, max: 3 });
roof({ on: on || "new:20-standard", shape, pitch, safety });
`;

const TERRACE = `
const at = ask("Beside", selected()[0], { thing: ["container", "house"] });
const side = at ? ask("Sides", "front", { of: { front: "Front", corner: "Front and right", three: "All but the back", all: "All round" } }) : "front";
const length = at ? undefined : ask("Length", 4000, { unit: "mm", min: 1000, max: 20000 });
const width = ask("Width", at ? 2000 : 3000, { unit: "mm", min: 600, max: 10000 });
const safety = ask("Margin of safety", 1, { min: 1, max: 3 });
const SIDES = { front: ["front"], corner: ["front", "right"], three: ["left", "front", "right"], all: ["front", "right", "back", "left"] };
if (at) terrace({ around: at, sides: SIDES[side], width, safety });
else terrace({ length, width, safety });
`;

const HOUSE = `
const length = ask("Length", 6000, { unit: "mm", min: 2000, max: 20000 });
const width = ask("Width", 4000, { unit: "mm", min: 2000, max: 12000 });
const wall = ask("Walls", "frame", { of: { frame: "Frame", timber: "Timber", masonry: "Masonry" } });
const warm = ask("With insulation", false);
const roofed = ask("With a roof", true);
const safety = ask("Margin of safety", 1, { min: 1, max: 3 });
const { id } = house({ length, width, wall, warm, safety, middle: true });
if (roofed) roof({ on: id, shape: "gable", safety });
`;

const CONTAINERS = `
const count = ask("How many in a row", 1, { whole: true, min: 1, max: 6 });
const sizes = [];
for (let i = 1; i <= count; i++) sizes.push(ask("Container " + i, "20", ${SIZES}));
const piles = ask("On piles", true);
const usual = drawing().defaults;
const head = piles ? ask("Pile head", usual.head, { unit: "mm", min: 50, max: 1000 }) : usual.head;
const inset = piles ? ask("From the edge to the head", usual.inset, { unit: "mm", min: 0, max: 500 }) : usual.inset;
if (piles) defaults({ head, inset });
containerRow({ sizes, piles, head, inset, at: freeSpot() });
`;

const PILES = `
const columns = ask("Columns", 3, { whole: true, min: 1, max: 20 });
const rows = ask("Rows", 2, { whole: true, min: 1, max: 20 });
const stepX = ask("Step along", 3000, { unit: "mm", min: 100, max: 50000 });
const stepY = ask("Step across", 2500, { unit: "mm", min: 100, max: 50000 });
const head = ask("Pile head", drawing().defaults.head, { unit: "mm", min: 50, max: 1000 });
defaults({ head });
pileGrid({ columns, rows, stepX, stepY, head, at: freeSpot() });
`;

const LOOP = `
const kind = ask("Pipes", "holes", { of: { holes: "In deep holes", field: "Under the frost" } });
loop({ kind });
`;

const SHELTER = `
const size = ask("Container", "20", ${SIZES});
const shape = ask("Shape", "gable", { of: { gable: "Two slopes", mono: "One slope" } });
const above = ask("Above the ground", 300, { unit: "mm", min: 100, max: 1500 });
const safety = ask("Margin of safety", 1, { min: 1, max: 3 });
const [x, y, z] = freeSpot();
const box = container({ size, at: [x, y, z + above] });
roof({ on: box, shape, safety });
// they carry the roof too
piles({ under: box, safety });
`;

const WORKBENCH = `
const length = ask("Length", 1800, { unit: "mm", min: 800, max: 2400, along: "x" });
const width = ask("Width", 600, { unit: "mm", min: 400, max: 1200, along: "y" });
const height = ask("Height", 900, { unit: "mm", min: 500, max: 1200, along: "z" });
const wood = ask("Wood", usual().stud, { material: "stick" });
// the thickest board of the usual kind
const boards = materials(usual().sheathing.split("-").slice(0, 2).join("-") + "-").sort((a, b) => b.thickness - a.thickness);
const top = ask("Top", boards[0].id, { material: "sheet" });
const of = (id) => materials(id).find((m) => m.id === id);
const t = of(wood).width, d = of(wood).height;
const [x, y, z] = freeSpot();
const under = z + height - of(top).thickness;
const ids = [];
const stick = (role, from, to) => ids.push(add({ role, material: wood, from, to }));
for (const side of [0, 1]) {
  const front = y + (side ? width - t / 2 : t / 2);
  const leg = y + (side ? width - 1.5 * t : 1.5 * t);
  const end = x + (side ? length - t / 2 : t / 2);
  stick("beam", [x, front, under - d / 2], [x + length, front, under - d / 2]);
  stick("beam", [end, y + t, under - d / 2], [end, y + width - t, under - d / 2]);
  for (const at of [x + t + d / 2, x + length - t - d / 2]) stick("post", [at, leg, z], [at, leg, under]);
}
const corners = [[x, y, under], [x + length, y, under], [x + length, y + width, under], [x, y + width, under]];
ids.push(add({ role: "surface", material: top, points: corners, countsAs: "none" }));
group(ids, "Workbench");
`;

/** A middling car. Its size is an estimate of ours, not from a standard. */
const [CAR_LENGTH, CAR_WIDTH] = [4600, 1850]; // mm
const CAR = kitOf({
  doc: { points: [], lines: [], constraints: [], elements: [] },
  backgrounds: [
    {
      id: 'car',
      name: 'Car',
      offset: { x: 0, y: 0 },
      rotation: 0,
      visible: true,
      locked: true,
      shapes: [
        { kind: 'rect', x: 0, y: 0, w: CAR_LENGTH, h: CAR_WIDTH, style: 'outline', title: 'Car' },
        // windscreen, rear window and the roof between them
        { kind: 'rect', x: 1300, y: 150, w: 600, h: CAR_WIDTH - 300, style: 'detail' },
        { kind: 'rect', x: 1900, y: 150, w: 1500, h: CAR_WIDTH - 300, style: 'detail' },
        { kind: 'rect', x: 3400, y: 150, w: 500, h: CAR_WIDTH - 300, style: 'detail' },
      ],
    },
  ],
});

/** What a new generator begins with: short, and it works. */
export const EXAMPLE = `
const length = ask("Length", 6000, { unit: "mm", min: 1000, max: 30000, along: "x" });
const posts = ask("Posts", 4, { whole: true, min: 2, max: 30 });
const { post, stud } = usual();
const [x, y, z] = freeSpot();
const step = length / (posts - 1);
for (let i = 0; i < posts; i++) add({ role: "post", material: post, from: [x + i * step, y, z], to: [x + i * step, y, z + 1200] });
add({ role: "beam", material: stud, from: [x, y, z + 1275], to: [x + length, y, z + 1275] });
`.trim();

export const BUILT_IN: readonly BuiltIn[] = [
  generator('roof', 'Roof', SPACE, ROOF),
  generator('house', 'House', SPACE, HOUSE),
  generator('terrace', 'Terrace', SPACE, TERRACE),
  generator('container', 'Container', BOTH, CONTAINERS),
  generator('piles', 'Piles', BOTH, PILES),
  generator('loop', 'Heat from the ground', SPACE, LOOP),
  generator('shelter', 'Container on piles, with a roof', SPACE, SHELTER),
  generator('workbench', 'Workbench', SPACE, WORKBENCH),
  { id: 'car', name: 'Car', views: ['2d'], makes: { kind: 'objects', objects: CAR } },
];
