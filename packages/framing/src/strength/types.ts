import type { Ref } from '@buildkit/norms';

/**
 * Whether a roof holds: the load goes from the battens and rafters down through whatever they touch
 * to posts, piles, walls or a container, and all of it is checked under the code of the site, down
 * to the soil and its frost. Joints and footings are not in the model, so what they need is worked
 * out instead. The little that cannot be is listed with the force it has to take, never passed over.
 */
export interface Verdict {
  /** `go`: all that was checked holds. `no`: something does not. `unclear`: not everything could be checked. */
  readonly state: 'go' | 'no' | 'unclear';
  readonly parts: readonly PartVerdict[];
  readonly doubts: readonly { readonly code: Doubt; readonly ids: readonly string[] }[];
  readonly needs: readonly Need[];
  readonly asks: readonly Ask[];
  /** What lifts the worst pile off its post, kN; null without piles. */
  readonly pileUp: number | null;
  /** What the site has to tell before the rest can be checked. */
  readonly wants: readonly ('soil' | 'frost')[];
}

export type PartKind = 'batten' | 'rafter' | 'beam' | 'post' | 'stud' | 'wall' | 'pile' | 'box';
/**
 * `crushing`: where a stick lies on another. Of a pile: `soil` presses back on it, `pull` holds it
 * down against wind and `heave` against frost, `depth` and `frost` say how deep the blade has to be,
 * `shaft`, `blade` and `side` are its own steel. Of a container: a `corner` post, its `wall`, `sway`.
 * `rack`: wind pushes the walls of a house over in their own plane.
 */
export type CheckKind =
  | 'bending'
  | 'shear'
  | 'sag'
  | 'compression'
  | 'crushing'
  | 'soil'
  | 'pull'
  | 'depth'
  | 'frost'
  | 'heave'
  | 'shaft'
  | 'blade'
  | 'side'
  | 'corner'
  | 'wall'
  | 'sway'
  | 'rack';

export interface Check {
  readonly kind: CheckKind;
  /** Of what is allowed: 1 is the limit. */
  readonly use: number;
  /** MPa of a stick; for `sag` the part of the span it goes down by: 200 for 1/200; mm of depths; else kN, for `wall` and `rack` per m. */
  readonly value: number;
  readonly allowed: number;
  readonly how: string;
  readonly ref: Ref;
}

/** All parts of a kind and a size, by the one worst off. */
export interface PartVerdict {
  readonly kind: PartKind;
  /** Empty for a container and for walls as a whole. */
  readonly material: string;
  readonly count: number;
  /** The worst one. */
  readonly id: string;
  readonly use: number;
  readonly checks: readonly Check[];
  /** Its longest span, the free height of a post, or how deep the blade of a pile is, mm. */
  readonly span: number;
  /** When it fails: the smallest one of the catalogue that would do under the same forces; null when none would. */
  readonly better?: string | null;
  /** When it fails: rafters no further apart than this, or supports of a beam, mm. */
  readonly closer?: number;
  /** When a pile fails: how long `better` has to be, and this one, mm, and how many would do instead of `count`. */
  readonly betterLength?: number;
  readonly longer?: number;
  readonly more?: number;
}

/**
 * `spread`: rafters lean on each other and nothing ties them, so they push the walls apart (this is
 * a no). The rest leave the verdict open. `loose`: rests on fewer than two things. `material`: a
 * section or grade the code's tables do not have. `floats`: a post with nothing under it. `soil`:
 * peat or fill, which no table has. `stacked`: lies along another beam. `highTie`: ties sit too high
 * to be reckoned with here. `roofSheet`: a post stands on the roof sheet of a container, away from
 * its rails. `studs`: a wall with none to be seen. `openSide`: fewer than two sheathed walls against
 * wind from one side. `permafrost`: the ground may never thaw there. `valley`: snow gathers between two slopes, and no load here has it.
 */
export type Doubt =
  | 'spread'
  | 'bearers'
  | 'loose'
  | 'material'
  | 'floats'
  | 'soil'
  | 'stacked'
  | 'highTie'
  | 'roofSheet'
  | 'studs'
  | 'openSide'
  | 'valley'
  | 'permafrost';

/**
 * What the model does not show and what it has to be, for the worst place; forces in kN, for `sheet`
 * in kPa. `screws`: rafters to beams; `battens` to rafters; `straps`: beams to posts; `clamps` of a
 * container, `anchor`: what holds a roof on it when it has none; `ties` to rafters; `braces` between
 * posts; square `footing` under posts and `corner` of a container; `strip` under walls; `sheet`: roofing.
 */
export interface Need {
  readonly kind: 'screws' | 'battens' | 'straps' | 'clamps' | 'anchor' | 'ties' | 'braces' | 'footing' | 'corner' | 'strip' | 'sheet';
  readonly down: number;
  readonly up: number;
  /** Screws or bolts in each place, clamps in all. */
  readonly pieces?: number;
  /** Side of a footing, width of a strip, or how far apart sheets are held, mm. */
  readonly size?: number;
  /** How deep a footing goes, mm; left out when frost is not known. */
  readonly deep?: number;
}

/** What only an engineer can confirm, with the force on the worst one, kN. */
export interface Ask {
  readonly kind: 'pile' | 'ground' | 'box' | 'wall';
  readonly count: number;
  readonly down: number;
  readonly up: number;
}

/** kN, neither below zero: pressing down, and lifting off. */
export interface Force {
  readonly down: number;
  readonly up: number;
}

export const worstOf = (checks: readonly Check[]): number => Math.max(0, ...checks.map((c) => c.use));
export const most = <T>(list: readonly T[], of: (t: T) => number): T => list.reduce((a, b) => (of(b) > of(a) ? b : a));
