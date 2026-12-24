import { entry } from '../entry';

/** What homes use and give off by those who count them, and what boilers make of their fuel. */

/** US homes in 2020: EIA, Residential Energy Consumption Survey, tables CE1.1 and CE3.1. */
export const RECS = {
  heat: entry('T CE1.1, CE3.1', 'kWh for rooms and hot water in a year for each m² of floor, by climate', {
    cold: 111,
    mixed: 72.6,
    dry: 51.8,
    hot: 36.3,
    marine: 79.7,
  }),
} as const;

/** Canada, 2023: Natural Resources Canada, Comprehensive Energy Use Database. */
export const CEUD = {
  heat: entry('residential T 40', 'kWh for rooms and hot water in a year for each m² of a detached house', 140),
} as const;

/** England and Wales: National Energy Efficiency Data-Framework, 2019. */
export const NEED = {
  heat: entry('annex D', 'kWh of gas in a year for each m² of a typical house', 130),
} as const;

/** Ember by way of Our World in Data: CO₂ of electricity in 2025. */
export const EMBER = {
  carbon: entry('2025', 'g of CO₂ and the like for a kWh of electricity', {
    Russia: 450,
    Germany: 330,
    Poland: 589,
    Finland: 57,
    Czechia: 401,
    Denmark: 114,
    France: 41,
    Latvia: 139,
    Netherlands: 254,
    Norway: 28,
    'United Kingdom': 217,
    'United States': 384,
    Canada: 191,
    Europe: 210,
  }),
} as const;

/** Boilers, by the higher heating value, as gas is sold. */
export const BOILERS = {
  gas: entry('EU 813/2013 asks for 0.86, ISE counts with 0.9', 'share of its fuel that a condensing gas boiler gives over a year', 0.9),
  pellets: entry('EU 2015/1189, annex II', 'the same of a boiler for wood up to 20 kW, at least', 0.75),
  lower: entry('DIN V 18599-1, from memory', 'lower heating value of a kWh of gas by the higher one', 1 / 1.11),
} as const;
