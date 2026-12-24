import { entry } from './entry';

/** AWC DCA 6: how to build a wooden deck, the most used guide to posts, beams and joists outdoors. */
export const DCA6 = {
  beamToPost: entry('F 8A', 'through bolts with washers where a beam bears on a post: Ø and count', { d: 12, count: 2 }),
  notchedPost: entry('F 8A', 'mm of a post that stay beside a beam let into it, at least', 64),
  besidePost: entry(
    'Post requirements, F 9',
    'bolts alone may not carry a beam at the side of a post; what it has to bear on',
    'a notch in the post, or a post cap',
  ),
  hangers: entry(
    'Joist hangers',
    'of the height of the beam, how high a hanger on it is at least; here of the joist when that is lower',
    0.6,
  ),
  boltEdges: entry('F 8A', 'mm: bolts from the top and from the bottom of the beam, at least', { top: 51, bottom: 19 }),
  beamPlies: entry('F 4', 'planks made into a beam: screws at least so long, mm, staggered in two rows with so much between', {
    long: 76,
    every: 406,
  }),
  brace: entry('F 10', 'braces at corner posts taller than, mm, and where they meet post and beam from the corner', {
    from: 610,
    leg: 610,
  }),
  deckBoard: entry('Decking requirements', 'screws in each board on each joist, and mm between boards', { count: 2, gap: 3 }),
} as const;
