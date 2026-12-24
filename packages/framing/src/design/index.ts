/**
 * Designs worked out for the loads of a place: the cheapest that holds. A `Plan` says what is open
 * about a thing, `search` finds the sizes with the judge that every model goes through, and `prices`
 * tell what they come to.
 */
export * from './plan';
export * from './search';
export * from './limits';
export { faults, holds, Measure, type Design } from './measure';
export * from './roof';
export { HOUSE_FREE, houseFree } from './house';
export { PILES_FREE } from './piles';
export { TERRACE_FREE } from './terrace';
export { drawnPlan, nothingLeft, refitted, whyLeft, type Drawn, type DrawnChoice, type LeftWhy } from './drawn';
export * from './work';
export { JointTrial, type JointWay, type JointWays, type WhyBest } from './joints';
