import { createContext } from 'react';
import type { SnapContext } from '@buildkit/cad';

/** Reference geometry (background drawings) for snapping, shared with the canvas' handles. */
export const Reference = createContext<SnapContext['reference']>(undefined);
