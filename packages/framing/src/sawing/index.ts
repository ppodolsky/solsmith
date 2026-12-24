/**
 * How to saw what is bought: pieces of one shape under one mark, the lines on every stick, the numbers
 * of every piece and the order of work. `order` decides what to buy; this says what to do with it.
 */
export { piecesCsv, type PiecesCsv } from './csv';
export { askedByJoints } from './cutouts';
export { inTwelve, markOf, type Blank } from './blank';
export { type PieceKind, type SawnOut, type Way } from './kinds';
export { marksOf, placedOutline, sawPlans, TRIM, type PlacedPiece, type SawLine, type SawnStick, type SawPlan } from './map';
export { folded, pieceFacts, type CutoutFacts, type Folded, type PieceFacts, type Side } from './drawing';
export { SAW_TURNS, workOf, type SawWork } from './work';
export { type Slants, type Flip } from './flips';
