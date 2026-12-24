import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';

/** No more room than this is held for what is no longer there, px: as much as the fields of one stick take. */
const MOST = 540;

/**
 * Holds its height while what is inside changes with `by`, so that what lies below does not jump up
 * and down from one selection to the next. It lets go when `isEmpty`, and when something in it is folded.
 */
export function Steady({ by, isEmpty, children }: { by: unknown; isEmpty: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.style.minHeight = isEmpty ? '' : `${Math.min(height.current, MOST)}px`;
    height.current = isEmpty || !el ? 0 : el.getBoundingClientRect().height;
  }, [by, isEmpty]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => (height.current = el.getBoundingClientRect().height));
    const letGo = () => (el.style.minHeight = '');
    seen.observe(el);
    // of a fold; it does not bubble
    el.addEventListener('toggle', letGo, true);
    return () => {
      seen.disconnect();
      el.removeEventListener('toggle', letGo, true);
    };
  }, []);
  return (
    <div ref={box} className="grid shrink-0 empty:hidden">
      {children}
    </div>
  );
}
