import type { Work } from '@buildkit/script';

/** Longer than this at a time, and the page is felt to stop, ms. */
const TURN = 12;

/** Does long work in short turns, so that the page stays alive; null once `isOver` says that nobody wants it any more. */
export async function inTurns<T>(work: Work<T>, isOver = () => false): Promise<T | null> {
  for (;;) {
    const until = performance.now() + TURN;
    do {
      const { done, value } = work.next();
      if (done) return value;
    } while (performance.now() < until);
    await new Promise((next) => {
      setTimeout(next);
    });
    if (isOver()) return null;
  }
}
