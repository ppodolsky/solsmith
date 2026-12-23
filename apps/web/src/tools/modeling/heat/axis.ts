import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { currentLocale } from '@/i18n';

/** Width of an element, so that a drawing keeps the size of its text on any screen. */
export function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setWidth(el.clientWidth));
    seen.observe(el);
    setWidth(el.clientWidth);
    return () => seen.disconnect();
  }, []);
  return [ref, width];
}

/** Names of the months: "Jan", or in one letter where there is no room. */
export const months = (style: 'narrow' | 'short' | 'long'): string[] => {
  const f = new Intl.DateTimeFormat(currentLocale(), { month: style, timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, m) => f.format(new Date(Date.UTC(2024, m, 15))));
};

/** Round numbers for an axis from 0 to over `most`. */
export function ticks(most: number, count = 3): number[] {
  if (!(most > 0)) return [0];
  const raw = most / count;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(most / step - 1e-9) + 1 }, (_, i) => i * step);
}
