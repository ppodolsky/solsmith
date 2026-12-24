/**
 * The customary units, by their definitions: the one place of the whole project where they have a
 * size. Inside the code, files, commands and queries everything is in SI units; a customary unit is
 * met only where something is read (what a person types, a foreign file, a table of a standard) and
 * where something is shown.
 *
 * Each is what one of it is in the SI unit named beside it: multiply to read, divide to show.
 */

/** mm. */
export const INCH = 25.4;
export const FOOT = 304.8;
export const YARD = 914.4;
/** The foot of older American surveys, mm. */
export const SURVEY_FOOT = 1_200_000 / 3937;
/** m. */
export const FT = 0.3048;
export const MILE = 1609.344;
/** m². */
export const FT2 = FT ** 2;
/** m³. */
export const FT3 = FT ** 3;
export const YD3 = 27 * FT3;
/** 1 ft × 1 ft × 1 in, m³. */
export const BOARD_FOOT = FT3 / 12;
/** Of the USA, 231 cubic inches, l. */
export const GALLON = 3.785411784;

/** kg. */
export const POUND = 0.45359237;
export const OUNCE = POUND / 16;
/** kg/m, of a pound to the foot. */
export const LB_FT = POUND / FT;
/** Weight of a pound under standard gravity, N. */
export const LBF = POUND * 9.80665;
/** MPa. */
export const PSI = LBF / INCH ** 2;
/** kPa. */
export const PSF = LBF / FT2 / 1000;
/** Pa, of an inch of water at 4 °C. */
export const IN_WG = 249.08891;
/** kN/m, of a pound of force to the foot. */
export const PLF = LBF / FT / 1000;
/** m/s. */
export const MPH = 0.44704;

/** °C in a step of a °F, and where °F begins. */
export const DEGREE_F = 5 / 9;
export const ZERO_F = 32;
/** W, of a BTU (International Table) an hour. */
export const BTU_H = 1055.05585262 / 3600;
/** W/(m²·K), of a BTU/(h·ft²·°F); also m²·K/W by which an American R-value is divided to give R. */
export const U_US = BTU_H / FT2 / DEGREE_F;
/** m³/h, of a cubic foot a minute. */
export const CFM = 60 * FT3;

/**
 * A size in inches, mm. A 64th of an inch is 0.396875 mm, six decimals, so every fraction on a rule
 * comes out exact, and only the noise of the multiplication goes.
 */
export const inches = (n: number): number => Math.round(n * INCH * 1e6) / 1e6;
