/** Work in small steps: whoever runs it can do something else in between. */
export type Work<T> = Generator<void, T, void>;

/** Thrown where a script has to wait for long work, to those who said that they will run it again. */
class Pause extends Error {
  constructor(readonly work: Work<unknown>) {
    super('waits for long work');
  }
}
export const isPause = (e: unknown): boolean => e instanceof Pause;

/** A script that has to wait more often than this does the rest in one go. */
const PAUSES = 100;
let canPause = false;

/**
 * Runs something with long work in it so that a page stays alive. What is long is thrown out of it,
 * done bit by bit by `finish`, and all of it is run again: by then the answer is known. So it must do
 * the same every time, as scripts do, and remember what it has worked out.
 */
export async function patiently<T>(run: () => T, finish: (work: Work<unknown>) => Promise<unknown>): Promise<T> {
  for (let i = 0; ; i++) {
    let work;
    try {
      canPause = i < PAUSES;
      return run();
    } catch (e) {
      if (!(e instanceof Pause)) throw e;
      ({ work } = e);
    } finally {
      canPause = false;
    }
    await finish(work);
  }
}

let spent = 0;
/** ms that went into long work so far, which are not those of the script that waits for it. */
export const timeWorked = (): number => spent;

/** The outcome of long work: at once, or where somebody has the patience, the next time it is asked for. */
export function outcome<T>(work: Work<T>): T {
  const from = Date.now();
  for (;;) {
    const { done, value } = work.next();
    if (done) {
      spent += Date.now() - from;
      return value;
    }
    if (canPause) throw new Pause(work); // nothing is wrong: nobody but `patiently` catches it
  }
}
