import { BSA, BSI, H_TIES, LUS, POST_CAPS, WBR, type HangerEntry, type Rating } from '@buildkit/norms';
import { INCH } from '@buildkit/geometry/units';
import type { Localized } from './materials';

/**
 * Steel that joins sticks and is bought by the piece, with the nails or bolts it is made for. Few on
 * purpose: only what the frames here need and what a maker's table was read for. Strengths live in `norms`.
 *
 * - `hanger`: a joist sits in it at the side of its beam;
 * - `angle`: an angle bracket between a stick and what it stands or lies on;
 * - `tie`: a small bent strap from a rafter to its beam;
 * - `cap`: a pair of plates over a post and the beam on it;
 * - `shoe`: a U on the head of a pile, bolted through the post in it.
 */
export const CONNECTOR_FAMILIES = ['hanger', 'angle', 'tie', 'cap', 'shoe'] as const;
export type ConnectorFamily = (typeof CONNECTOR_FAMILIES)[number];

/** `ringNail`: a nail with rings on its shank, made for steel plates; `plateScrew`: a round-head screw for them; `nail`: a plain one. */
export type ConnectorNail = 'ringNail' | 'plateScrew' | 'nail' | 'bolt';

/** Sizes in mm. */
export interface Connector {
  readonly id: string;
  readonly family: ConnectorFamily;
  readonly name: Localized;
  /** Between its sides for a hanger, a cap and a shoe; its own width for an angle and a tie. */
  readonly wide: number;
  /** Height of its sides, or the leg of an angle. */
  readonly tall: number;
  readonly steel: number;
  readonly nails: {
    readonly what: ConnectorNail;
    readonly d: number;
    readonly length: number;
    /** In what is held, and in what holds it. */
    readonly count: readonly [held: number, holder: number];
  };
  /** By its maker; null where its bolts are counted as any others are. */
  readonly rating: Rating | null;
  /** Whose makers' tables it goes with. */
  readonly sold: Rating['by'];
}

const RING = { what: 'ringNail', d: 4 } as const;
const metricHanger = (doc: 'bsa' | 'bsi', clause: string, [size, h]: [string, HangerEntry & { readonly holds: number }]): Connector => ({
  id: `hanger-${size}`,
  family: 'hanger',
  name: { en: `Joist hanger ${size.replace('x', '×')}`, ru: `Опора бруса ${size.replace('x', '×')}` },
  wide: h.wide,
  tall: h.tall,
  steel: BSA.steel.value,
  nails: { ...RING, length: h.wide < 100 ? 40 : 60, count: [h.nails[1], h.nails[0]] },
  rating: { by: 'characteristic', kN: h.holds, ref: { doc, clause } },
  sold: 'characteristic',
});
const americanHanger = (
  [model, h]: [string, HangerEntry & { readonly firm: number; readonly light: number }],
  nail: { readonly d: number; readonly length: number },
): Connector => ({
  id: `hanger-${model}`,
  family: 'hanger',
  name: { en: `Joist hanger ${model}`, ru: `Опора балки ${model}` },
  wide: h.wide,
  tall: h.tall,
  steel: GAUGE_18,
  nails: { what: 'nail', ...nail, count: [h.nails[1], h.nails[0]] },
  rating: { by: 'allowable', firm: h.firm, light: h.light, ref: { doc: 'lus', clause: LUS.single.clause } },
  sold: 'allowable',
});
const GAUGE_18 = 1.2; // mm
const inches = (d: number, length: number) => ({ d: Math.round(d * INCH * 100) / 100, length: Math.round(length * INCH) });

const angles = Object.entries(WBR.angles.value).map(([wide, a]): Connector => ({
  id: `angle-${wide}`,
  family: 'angle',
  name: { en: `Angle bracket ${a.leg}×${a.leg}×${wide}`, ru: `Уголок усиленный ${a.leg}×${a.leg}×${wide}` },
  wide: Number(wide),
  tall: a.leg,
  steel: a.steel,
  nails: { what: 'plateScrew', d: 5, length: 40, count: [a.up, a.flat] },
  rating: { by: 'characteristic', kN: a.holds, short: true, ref: { doc: 'wbr', clause: WBR.angles.clause } },
  sold: 'characteristic',
}));

const { h25a } = H_TIES;
const { ac6, light } = POST_CAPS;
/** Bent of flat bar, its bolts seven of their Ø from the end of the post and four from each other: own sizes, for the usual posts. */
const SHOE_STEEL = 5;
const shoe = (wide: number, sold: Rating['by'], size: string, bolts: 2 | 4): Connector => ({
  id: `shoe-${size.replace('×', 'x')}-${bolts}`,
  family: 'shoe',
  name: { en: `U bracket for a ${size} post, ${bolts} bolts`, ru: `П-образный держатель столба ${size}, ${bolts} болта` },
  wide,
  tall: bolts === 2 ? 160 : 260,
  steel: SHOE_STEEL,
  nails: { what: 'bolt', d: 12, length: Math.ceil((wide + 2 * SHOE_STEEL + 20) / 10) * 10, count: [bolts, 0] },
  rating: null,
  sold,
});

/** Every connector, the smaller ones of a family first. */
export const CONNECTORS: readonly Connector[] = [
  ...Object.entries(BSA.hangers.value).map((h) => metricHanger('bsa', BSA.hangers.clause, h)),
  ...Object.entries(BSI.hangers.value).map((h) => metricHanger('bsi', BSI.hangers.clause, h)),
  ...Object.entries(LUS.single.value).map((h) => americanHanger(h, inches(0.148, 3))),
  ...Object.entries(LUS.double.value).map((h) => americanHanger(h, inches(0.162, 3.5))),
  ...angles,
  {
    id: 'tie-H2.5A',
    family: 'tie',
    name: { en: 'Hurricane tie H2.5A', ru: 'Ветровое крепление стропила H2.5A' },
    wide: 38,
    tall: 100,
    steel: GAUGE_18,
    nails: { what: 'nail', ...inches(0.131, 2.5), count: [h25a.value.nails[0], h25a.value.nails[1]] },
    rating: { by: 'allowable', firm: h25a.value.firm, light: h25a.value.light, ref: { doc: 'hTies', clause: h25a.clause } },
    sold: 'allowable',
  },
  {
    id: 'cap-AC6',
    family: 'cap',
    name: { en: 'Post cap AC6, a pair', ru: 'Крепление балки на столбе AC6, пара' },
    wide: ac6.value.wide,
    tall: 200,
    steel: GAUGE_18,
    nails: { what: 'nail', ...inches(0.162, 3.5), count: [ac6.value.nails[0], ac6.value.nails[1]] },
    rating: {
      by: 'allowable',
      firm: ac6.value.firm,
      light: Math.round(ac6.value.firm * light.value),
      ref: { doc: 'postCaps', clause: ac6.clause },
    },
    sold: 'allowable',
  },
  ...([2, 4] as const).flatMap((bolts) => [
    ...[90, 100, 120, 140, 150].map((mm) => shoe(mm, 'characteristic', `${mm}×${mm}`, bolts)),
    shoe(3.5 * INCH, 'allowable', '4×4', bolts),
    shoe(5.5 * INCH, 'allowable', '6×6', bolts),
  ]),
];
const BY_ID = new Map(CONNECTORS.map((c) => [c.id, c]));
export const connectorOf = (id: string | undefined): Connector | undefined => (id === undefined ? undefined : BY_ID.get(id));
