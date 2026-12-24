/** Of values that come to the same, only the first. */
export const distinct = <T>(values: readonly T[], what: (v: T) => unknown): T[] => {
  const seen = new Set<unknown>();
  return values.filter((v) => !seen.has(what(v)) && seen.add(what(v)));
};
