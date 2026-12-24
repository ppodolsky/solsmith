import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { Kernel } from '@buildkit/mesh/kernel';

let loading: Promise<Kernel> | null = null;

/** The solid modelling kernel, fetched when it is first needed. */
export function kernel(): Promise<Kernel> {
  loading ??= import('@buildkit/mesh/kernel')
    .then((m) => m.loadKernel(wasmUrl))
    .catch((e: unknown) => {
      loading = null; // offline the first time: let the next try load it
      throw e;
    });
  return loading;
}
