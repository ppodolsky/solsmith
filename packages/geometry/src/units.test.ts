import { describe, expect, it } from 'vitest';
import { BOARD_FOOT, BTU_H, CFM, FOOT, FT2, FT3, INCH, inches, LB_FT, LBF, MPH, OUNCE, PLF, PSF, PSI, U_US, YARD, YD3 } from './units';

describe('customary units', () => {
  it('are what the handbooks have them for', () => {
    // NIST SP 811, appendix B, to the digits it prints
    const book: readonly (readonly [number, number])[] = [
      [LBF, 4.448222],
      [PSI * 1000, 6.894757],
      [PSF * 1000, 47.88026],
      [PLF * 1000, 14.5939],
      [LB_FT, 1.488164],
      [OUNCE * 1000, 28.34952],
      [BTU_H, 0.2930711],
      [U_US, 5.678263],
      [CFM, 1.699011],
      [MPH, 0.44704],
      [FT2, 0.09290304],
      [FT3, 0.02831685],
      [YD3, 0.7645549],
      [BOARD_FOOT, 0.002359737],
    ];
    for (const [is, said] of book) expect(Math.abs(is / said - 1)).toBeLessThan(5e-6);
  });

  it('fit each other', () => {
    expect([12 * INCH, YARD / 3].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([FOOT, FOOT]);
    expect(PSF * 144).toBeCloseTo(PSI * 1000, 12);
  });

  it('make sizes in inches exact, down to 1/64', () => {
    expect([1.5, 5.5, 7 / 16, 15 / 32, 23 / 32, 48].map(inches)).toEqual([38.1, 139.7, 11.1125, 11.90625, 18.25625, 1219.2]);
    for (let n = 0; n < 64 * 200; n += 7) expect(inches(n / 64)).toBe(Number(((n * 254) / 640).toFixed(6)));
  });
});
