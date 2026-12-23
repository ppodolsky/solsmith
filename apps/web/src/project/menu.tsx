import { lazy, Suspense } from 'react';

const LazyMenu = lazy(() => import('./ProjectMenu').then((m) => ({ default: m.ProjectMenu })));

/** The project menu of both views; it comes with them, so that the rest of the app does not carry the project along. */
export const ProjectMenu = () => (
  <Suspense>
    <LazyMenu />
  </Suspense>
);
