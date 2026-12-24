import { afterEach } from 'vitest';

// a test that calculates for long gives no sign of life: between two of them the runner has to hear from it
// taken here, as tests with a clock of their own replace the global one
const soon = setImmediate;
afterEach(
  () =>
    new Promise<void>((done) => {
      soon(done);
    }),
);
