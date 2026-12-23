import { entry } from './entry';

/** EN 1997-1 leaves safety factors to each country: these are what this app keeps, see `DOCS.en1997`. */
export const EN1997 = {
  share: entry('7.6.2.3, 7.6.3.3', 'part of the strength of the soil used by a pile that is pressed, and pulled', { down: 0.5, up: 0.4 }),
};
