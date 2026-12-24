import { entry } from './entry';

/** EN 1990 with the recommended values. */
export const EN1990 = {
  permanent: entry('T A1.2(B)', 'γG of own weight', 1.35),
  variable: entry('T A1.2(B)', 'γQ of snow, wind and people', 1.5),
  holds: entry('T A1.2(A)', 'of own weight where it helps', 0.9),
  second: entry('T A1.1', 'ψ0 of the second load; snow gets 0.5 below 1000 m outside the Nordic countries: the larger is safe everywhere', {
    snow: 0.7,
    wind: 0.6,
  }),
  live: entry('T A1.1', 'ψ0 of people on floors, and of things kept there', { people: 0.7, stored: 1 }),
  lasts: entry('T A1.1', 'ψ2: the part that is always there of people, of a crowd, of things kept, and of snow', {
    people: 0.3,
    crowd: 0.6,
    stored: 0.8,
    snow: 0.2,
  }),
};
