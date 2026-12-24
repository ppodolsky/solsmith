/** Where air goes in a house or a container: ducts, vents and leaks as they are drawn, wind and warmth. */
export * from './report';
export { AIR_DAYS, flowsOn, WALL_SIDES, WINDOWS, type AirDay, type Flows, type Passage, type Situation, type WindowState } from './flows';
export { ductsOf as ductSetsOf, runsAt, wattsOf, type Drive, type Ducts, type Outlet as DuctEnd, type Riser } from './system';
export type { AtticSpace, ClosedSpace, ClosedState, CrawlSpace, GapSpace } from './closed';
export { THROUGH, type HoleNeeded, type Through } from './holes';
export { usualDucts, zonesOf } from './propose';
