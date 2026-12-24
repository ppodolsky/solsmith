import { add, cross, dot, scale, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { besideOnes, hungIn, hungOnes, splicedOnes } from './ends';
import { memberFrame, memberLength } from '../model/geometry';
import { isPad, isPileMaterial, isWood, type Material, type StickMaterial } from '../materials/materials';
import type { FramingModel, Member, Role } from '../model/model';

/**
 * Where sticks meet, by what they do there. `first` is what the fastener goes through, `second`
 * what it ends in: a rafter and its beam, a plate and the end of a stud.
 */
export const JOINT_KINDS = [
  'pile', // the plate on the head of a pile to the post or beam on it
  'joist', // joist on a beam or a plate
  'hung', // joist at the side of what bears it, with nothing under it
  'rim', // joist across the ends of others
  'sole', // bottom plate of a wall to the floor
  'stud', // stud between plates, or on a header or a sill
  'studs', // studs side by side
  'header', // header or sill between studs
  'plates', // one plate on another
  'cleat', // upright piece beside a beam, which ties it down
  'plies', // boards of one beam side by side
  'side', // beam beside a post that goes on above it
  'beam', // beam on a post, or a post on a beam
  'rafter', // rafter on a beam or a plate
  'ridge', // rafter against the ridge board
  'tie', // tie beside a rafter
  'splice', // the piece over a joint of a tie
  'counter', // batten along a rafter
  'batten', // batten across rafters
  'fascia', // board on the ends of rafters
  'deck', // board of a terrace on what bears it
  'guard', // post of a railing beside the frame
  'rail', // pieces of a railing
  'step', // tread between the sloped boards of stairs, and those to the frame
  'other', // any other two sticks
  'steel', // anything with steel in it: welded or bolted by a drawing
] as const;
export type JointKind = (typeof JOINT_KINDS)[number];

export interface Joint {
  readonly id: string;
  readonly kind: JointKind;
  readonly first: Member;
  /** Null for a floor under a wall. */
  readonly second: Member | null;
  /** The middle of where they touch, and from `first` into `second`. */
  readonly at: Vec3;
  readonly dir: Vec3;
  /** Along the joint, and how long it is, mm; 0 where they cross. */
  readonly along: Vec3;
  readonly run: number;
  /** What lies between them, mm: a sheet under counter-battens. */
  readonly gap: number;
  /** Boards side by side that the post or the pile bears as one beam, or that hang in one place; `first` or `second` is one of them. */
  readonly plies?: number;
  /** Of a beam beside a post: mm from the middle of the post to the nearest end of any of its boards, back and on along the beam. */
  readonly ends?: readonly [back: number, on: number];
  /** Of a beam that meets another one end to end over its post. */
  readonly isSpliced?: boolean;
  /** Fastened through its side, slanted, because `first` is too thick to go through. */
  readonly slanted: boolean;
}

type Find = (id: string) => Material | undefined;

/** A stick as a box: its middle, its axes, and half of its size along each. */
export interface Block {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly mid: Vec3;
  readonly axes: readonly [along: Vec3, up: Vec3, side: Vec3];
  readonly half: readonly [number, number, number];
}
export function blockOf(m: Member, mat: StickMaterial): Block {
  const f = memberFrame(m);
  return {
    m,
    mat,
    mid: scale(add(m.start, m.end), 0.5),
    axes: [f.dir, f.up, f.side],
    half: [memberLength(m) / 2, mat.height / 2, mat.width / 2],
  };
}
/** From the middle of a block to its face, along `n`. */
export const reach = (b: Block, n: Vec3): number => b.axes.reduce((s, a, i) => s + Math.abs(dot(a, n)) * b.half[i]!, 0);
/** The same across the stick only: how thick it is where something goes through it. */
export const thickness = (b: Block, n: Vec3): number => 2 * [1, 2].reduce((s, i) => s + Math.abs(dot(b.axes[i]!, n)) * b.half[i]!, 0);

const TOUCH = 5; // mm between two sticks that still touch: a membrane, a rounding
const SHARED = 8; // mm that their sides have to share, so that corners do not count

interface Touch {
  readonly n: Vec3;
  readonly gap: number;
}
/**
 * The way from one block to the other when they touch or cut into each other, `between` them being
 * no more than so many mm; null when they do not. `resting`: one of them lies on the other, so that
 * where it lies over the end of a beam the way is still down, though out at the side is shorter.
 */
export function touching(a: Block, b: Block, between = TOUCH, resting = false): Touch | null {
  const d = sub(b.mid, a.mid);
  const gapOf = (n: Vec3): Touch => ({ n, gap: Math.abs(dot(d, n)) - reach(a, n) - reach(b, n) });
  const gaps = [...a.axes, ...b.axes].map(gapOf);
  let near = gaps.reduce((p, q) => (q.gap > p.gap + 1e-6 ? q : p));
  if (resting && Math.abs(near.n.z) < 0.5)
    near = gaps.find(({ n, gap }) => Math.abs(n.z) > 0.5 && -gap < 0.5 * Math.min(thickness(a, n), thickness(b, n))) ?? near;
  if (near.gap > between) return null;
  if (gaps.some(({ n, gap }) => Math.abs(dot(n, near.n)) < 0.9 && gap > -SHARED)) return null;
  // sticks askew can pass each other with their edges only
  const isApart = a.axes.some((p) => b.axes.some((q) => gapOf(unit(cross(p, q)) ?? near.n).gap > between));
  return isApart ? null : { n: scale(near.n, dot(d, near.n) < 0 ? -1 : 1), gap: Math.max(0, near.gap) };
}

const clamp = (v: number, by: number) => Math.min(by, Math.max(-by, v));

/** The middle of the place where two blocks touch, on the face of `a` towards `b`. */
function meeting(a: Block, b: Block, n: Vec3): { at: Vec3; along: Vec3; run: number } {
  const [u, v] = [a.axes[0], b.axes[0]];
  const d = sub(b.mid, a.mid);
  const c = dot(u, v);
  let [s, t]: [number, number] = [0, 0]; // along a, along b
  let run = 0;
  if (Math.abs(c) > 0.99) {
    const mid = dot(d, u);
    const [from, to] = [Math.max(-a.half[0], mid - b.half[0]), Math.min(a.half[0], mid + b.half[0])];
    [s, run] = [(from + to) / 2, to - from];
    t = clamp((s - mid) * Math.sign(c), b.half[0]);
  } else {
    s = clamp((dot(d, u) - c * dot(d, v)) / (1 - c * c), a.half[0]);
    t = clamp(c * s - dot(d, v), b.half[0]);
    s = clamp(dot(d, u) + c * t, a.half[0]);
  }
  const [p, q] = [add(a.mid, scale(u, s)), add(b.mid, scale(v, t))];
  const between = scale(add(p, q), 0.5);
  const face = dot(a.mid, n) + dot(sub(p, a.mid), n) + thickness(a, n) / 2 + (Math.abs(dot(u, n)) > 0.9 ? a.half[0] - Math.abs(s) : 0);
  return { at: add(between, scale(n, face - dot(between, n))), along: u, run };
}

type Rule = readonly [first: readonly Role[], second: readonly Role[], kind: JointKind];
const BEAMS = ['beam', 'plate'] as const;
/** What goes through what; the first that fits is taken. */
const RULES: readonly Rule[] = [
  [['pile'], ['post', 'beam', 'plate', 'joist', 'rafter', 'stick', 'sill'], 'pile'],
  [['ridge'], ['rafter'], 'ridge'],
  [['rafter'], BEAMS, 'rafter'],
  [['tie'], ['rafter'], 'tie'],
  [['tie'], ['tie'], 'splice'],
  [['batten'], ['counterBatten', 'rafter'], 'batten'],
  [['counterBatten'], ['rafter'], 'counter'],
  [['fascia'], ['rafter', 'joist'], 'fascia'],
  [['decking'], ['joist', 'beam'], 'deck'],
  [['rail'], ['rail'], 'rail'],
  [['rail'], ['joist', 'fascia', 'beam'], 'guard'],
  [['step'], ['step', 'joist', 'fascia', 'beam'], 'step'],
  [BEAMS, ['post'], 'beam'],
  [['plate', 'header', 'sill'], ['stud'], 'stud'],
  [['stud'], ['stud'], 'studs'],
  [['plate'], ['plate'], 'plates'],
  [['joist'], ['joist'], 'rim'],
  [['joist'], BEAMS, 'joist'],
  [['batten'], BEAMS, 'batten'],
  [['stick'], [...BEAMS, 'post', 'stick', 'rafter', 'joist'], 'other'],
  [['beam'], BEAMS, 'other'],
  [['rafter'], ['rafter'], 'other'],
  [['joist'], ['rafter'], 'other'],
  [['rafter', 'joist'], ['post', 'stud'], 'other'],
  [['post'], ['joist'], 'other'],
  [['stud'], BEAMS, 'other'],
];
const THICK = 60; // mm: a plate that a nail still goes through
const STRAPPED = 90; // mm: a beam as high as that has room for bolts
const SCREWED = 120; // mm: thicker sticks are not screwed right through
/** What is made of boards side by side when they touch along their length. */
const PLIED: readonly Role[] = ['joist', 'beam'];
const RESTING: readonly Role[] = ['rafter', 'joist'];
const BATTENS: readonly Role[] = ['batten', 'counterBatten'];

/** Whether a beam goes past the side of a post that stands higher than it. */
const goesPast = (beam: Block, post: Block, n: Vec3): boolean =>
  beam.m.role === 'beam' &&
  Math.abs(beam.axes[0].z) < 0.1 &&
  Math.abs(post.axes[0].z) > 0.99 &&
  Math.abs(dot(beam.axes[0], n)) < 0.3 &&
  post.mid.z + post.half[0] > beam.mid.z + reach(beam, Z) + TOUCH;

/** What two sticks make where they touch; null when nobody fastens them to each other: what is on slabs only lies there. */
function jointOf(a: Block, b: Block, sheet: number): Joint | null {
  if (isPad(a.mat) || isPad(b.mat)) return null;
  const has = (roles: readonly Role[]) => roles.includes(a.m.role) || roles.includes(b.m.role);
  const touch = touching(a, b, TOUCH + (has(BATTENS) && has(['rafter']) ? sheet : 0), has(RESTING));
  if (!touch) return null;
  const { n } = touch;
  const parallel = Math.abs(dot(a.axes[0], b.axes[0])) > 0.99;
  // pieces of one line end to end: both are fastened to what is under the joint; a post is, to its pile
  if (parallel && a.m.role !== 'pile' && b.m.role !== 'pile' && Math.abs(dot(n, a.axes[0])) > 0.9) return null;
  for (const [firsts, seconds, rule] of RULES) {
    const asSaid = firsts.includes(a.m.role) && seconds.includes(b.m.role);
    if (!asSaid && !(firsts.includes(b.m.role) && seconds.includes(a.m.role))) continue;
    let [first, second, dir]: [Block, Block, Vec3] = asSaid ? [a, b, n] : [b, a, scale(n, -1)];
    let kind = rule;
    let slanted = false;
    const isLevel = Math.abs(dir.z) < 0.5;
    const swap = () => ([first, second, dir] = [second, first, scale(dir, -1)]);
    if (kind === 'stud' && isLevel) {
      // the end of a header or a sill against a stud: through the stud
      if (first.m.role === 'plate') return null;
      kind = 'header';
      swap();
    } else if (kind === 'stud' && first.m.role === 'header' && dir.z < 0)
      return null; // the stud under it only bears it
    else if (kind === 'stud' && thickness(first, dir) > THICK) {
      swap();
      slanted = true;
    } else if (parallel && isLevel && PLIED.includes(first.m.role) && first.m.role === second.m.role) kind = 'plies';
    else if (kind === 'rim') {
      if (parallel) return null;
      // through the one that lies across the end of the other
      if (Math.abs(dot(first.axes[0], dir)) > 0.9) swap();
    } else if (kind === 'studs') {
      if (!parallel) return null;
      if (thickness(first, dir) > thickness(second, dir)) swap(); // through the thinner way
    } else if (kind === 'ridge' || kind === 'fascia') {
      // square to the board, whatever way the rafter comes at it
      const face = first.axes[thickness(first, first.axes[1]) < thickness(first, first.axes[2]) ? 1 : 2];
      dir = scale(face, dot(face, dir) < 0 ? -1 : 1);
    } else if (kind === 'rafter' || kind === 'joist') slanted = isLevel;
    else if (kind === 'other' && isLevel && Math.abs(first.axes[0].z) > 0.9 && second.m.role !== 'stick') kind = 'cleat';
    else if (kind === 'other')
      // nobody drives a screw along the whole of a stick
      slanted = Math.abs(dot(first.axes[0], dir)) > 0.7 || thickness(first, dir) > SCREWED;
    else if (kind === 'deck' || kind === 'guard') {
      // a board is laid on what bears it, and a post stands beside it
      if (isLevel !== (kind === 'guard') || Math.abs(dot(second.axes[0], dir)) > 0.9) return null;
    } else if (kind === 'rail') {
      // posts that stand side by side at a corner
      if (parallel && isLevel && Math.abs(first.axes[0].z) > 0.9) return null;
      // through the thinner of them; the end of a bar is held at its side already
      if (Math.abs(dot(first.axes[0], dir)) > 0.9 || Math.abs(dot(second.axes[0], dir)) > 0.9) return null;
      if (thickness(first, dir) > thickness(second, dir)) swap();
    } else if (kind === 'step') {
      if (parallel) return null;
      if (second.m.role === 'step') {
        if (Math.abs(dot(first.axes[0], dir)) > 0.9) swap();
      } else slanted = true;
    } else if (kind === 'plates' && isLevel)
      return null; // at a corner of walls the plates above lap over it
    else if (kind === 'beam' && isLevel) {
      // at the side of a post, not on it
      kind = goesPast(first, second, dir) ? 'side' : 'other';
      slanted = kind === 'other' && thickness(first, dir) > SCREWED;
    } else if (kind === 'beam') {
      const lying = Math.abs(first.axes[0].z) < 0.5 ? first : second;
      // no room for bolts in a plate that lies flat: the post is fastened to it through its sides
      if (thickness(lying, dir) < STRAPPED) {
        if (lying === first) swap();
        slanted = true;
      }
    }
    if (!isWood(second.mat) || !(isWood(first.mat) || first.mat.deck || isPileMaterial(first.mat))) kind = 'steel';
    const { at, along, run } = meeting(first, second, dir);
    const isEndOn = Math.abs(dot(first.axes[0], dir)) > 0.9;
    return {
      id: `${first.m.id}/${second.m.id}`,
      kind,
      first: first.m,
      second: second.m,
      at,
      dir,
      along,
      run: isEndOn || !parallel ? 0 : run,
      gap: touch.gap,
      slanted,
    };
  }
  return null;
}

/** Every place of a model where sticks are fastened to each other. */
export function jointsOf(model: Pick<FramingModel, 'items'>, find: Find): Joint[] {
  // roof sheets lie under battens, which are screwed through them
  const sheet = Math.max(
    0,
    ...model.items.map((i) => {
      const mat = i.kind === 'panel' && i.role === 'sheathing' ? find(i.material) : undefined;
      return mat?.kind === 'sheet' ? mat.thickness : 0;
    }),
  );
  const blocks = model.items
    .flatMap((i) => {
      const mat = i.kind === 'member' ? find(i.material) : undefined;
      return i.kind === 'member' && mat?.kind === 'stick' && memberLength(i) > 1 ? [blockOf(i, mat)] : [];
    })
    .map((b) => {
      const by = vec(reach(b, X), reach(b, Y), reach(b, Z));
      const edge = (side: 1 | -1) => {
        const at = (from: number, far: number) => from + side * far + side * TOUCH + side * sheet;
        return vec(at(b.mid.x, by.x), at(b.mid.y, by.y), at(b.mid.z, by.z));
      };
      return { b, from: edge(-1), to: edge(1) };
    })
    .sort((p, q) => p.from.x - q.from.x);
  const found: Joint[] = [];
  blocks.forEach(({ b, from, to }, i) => {
    for (let k = i + 1; k < blocks.length && blocks[k]!.from.x <= to.x; k++) {
      const other = blocks[k]!;
      // most pairs are nowhere near each other
      if (other.from.y > to.y || other.to.y < from.y || other.from.z > to.z || other.to.z < from.z) continue;
      const joint = jointOf(b, other.b, sheet);
      if (joint) found.push(joint);
    }
  });
  const all = splicedOnes(asOne(besideOnes(hungOnes(found))));
  return [...all, ...solesOf(blocks.map((x) => x.b), all)]; // prettier-ignore
}
const [X, Y, Z] = [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)];

/** Boards of one beam bear on a post or a pile together: one joint for all of them, in the middle. */
function asOne(joints: readonly Joint[]): readonly Joint[] {
  const beside = new Set(
    joints.flatMap((j) => (j.kind === 'plies' ? [`${j.first.id}/${j.second!.id}`, `${j.second!.id}/${j.first.id}`] : [])),
  );
  if (!beside.size) return joints;
  // what bears in one place, and the boards there that belong together
  const places = new Map<string, Joint[][]>();
  const boardIn = (j: Joint): Member => (j.kind === 'hung' ? hungIn(j) : j.kind === 'pile' || !isLying(j.first) ? j.second! : j.first);
  const rest = joints.filter((j) => {
    if (!TOGETHER.includes(j.kind) || !isLying(boardIn(j))) return true;
    const board = boardIn(j);
    const key = `${j.kind} ${board === j.first ? j.second!.id : j.first.id}`;
    const all = places.get(key) ?? [];
    const [own, others] = [[j], [] as Joint[][]];
    for (const one of all) (one.some((k) => beside.has(`${boardIn(k).id}/${board.id}`)) ? own : (others.push(one), [])).push(...one);
    places.set(key, [...others, own]);
    return false;
  });
  return [...rest, ...[...places.values()].flat().map((one) => middleOf(one, boardIn))];
}
const TOGETHER: readonly JointKind[] = ['beam', 'pile', 'hung'];
const isLying = ({ start, end }: Member) => Math.abs(end.z - start.z) < 1;
/** The joint of boards side by side as that of one beam; those that meet end to end over it are one board. */
function middleOf(one: readonly Joint[], boardIn: (j: Joint) => Member): Joint {
  const [j] = one as [Joint];
  const board = boardIn(j);
  // a hung joist ends where the joint is, the rest lies over it
  const across = unit(cross(sub(board.end, board.start), j.kind === 'hung' ? Z : j.dir))!;
  const lines = [...new Set(one.map((k) => Math.round(dot(boardIn(k).start, across))))];
  if (lines.length < 2) return j;
  const middle = (Math.min(...lines) + Math.max(...lines)) / 2;
  return { ...j, at: add(j.at, scale(across, middle - dot(j.at, across))), plies: lines.length };
}
const DOWN = { x: 0, y: 0, z: -1 };

/** Bottom plates of walls: with studs on them and no wood under them to be fastened to. */
function solesOf(blocks: readonly Block[], joints: readonly Joint[]): Joint[] {
  const over = new Set(joints.filter((j) => j.kind === 'stud' && j.dir.z > 0).map((j) => j.first.id));
  const lying = new Set(
    joints.filter((j) => j.kind !== 'stud' && j.kind !== 'rafter').flatMap((j) => (j.dir.z < 0 ? [j.first.id] : [j.second!.id])),
  );
  return blocks
    .filter((b) => b.m.role === 'plate' && over.has(b.m.id) && !lying.has(b.m.id))
    .map((b) => ({
      id: `${b.m.id}/`,
      kind: 'sole',
      first: b.m,
      second: null,
      at: add(b.mid, scale(DOWN, thickness(b, DOWN) / 2)),
      dir: DOWN,
      along: b.axes[0],
      run: 2 * b.half[0],
      gap: 0,
      slanted: false,
    }));
}

/** A stick of a joint as a box; joists side by side in one hanger as one thick joist, boards of a beam beside a post as one beam. */
export function blockIn(j: Joint, m: Member | null, find: Find): Block | null {
  const mat = m ? find(m.material) : undefined;
  if (!m || mat?.kind !== 'stick') return null;
  const b = blockOf(m, mat);
  if (j.kind === 'side' && j.plies && m === j.first) {
    const out = Math.abs(dot(b.axes[1], j.dir)) > 0.7 ? 1 : 2;
    const half = b.half.map((h, k) => (k === out ? h * j.plies! : h)) as [number, number, number];
    return { ...b, half, mid: add(b.mid, scale(j.dir, b.half[out] - half[out])) };
  }
  if (j.kind !== 'hung' || !j.plies || m !== hungIn(j)) return b;
  const i = Math.abs(b.axes[1].z) < Math.abs(b.axes[2].z) ? 1 : 2;
  const side = b.axes[i];
  const half = b.half.map((h, k) => (k === i ? h * j.plies! : h)) as [number, number, number];
  return { ...b, half, mid: add(b.mid, scale(side, dot(sub(j.at, b.mid), side))) };
}
