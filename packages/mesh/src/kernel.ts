import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { compact, type Mesh, type Triple } from './mesh';

/**
 * Solid operations on closed meshes, by Manifold (Apache-2.0, WebAssembly). Import this module
 * lazily: it brings the kernel's loader, and `loadKernel` fetches the binary.
 */
export type BooleanOp = 'union' | 'subtract' | 'intersect';

export class KernelError extends Error {
  /** `input`: a mesh is not a closed solid. `empty`: nothing is left. `apart`: nothing to take away. */
  readonly code: 'input' | 'empty' | 'apart' | 'failed';
  constructor(code: KernelError['code'], message: string) {
    super(message);
    this.name = 'KernelError';
    this.code = code;
  }
}

export interface Kernel {
  /** The first body with every other one added, taken away or kept in common. */
  boolean: (op: BooleanOp, bodies: readonly Mesh[]) => Mesh;
  /** Both sides of a plane, `above` being where the normal points; a side can be empty. */
  cut: (mesh: Mesh, normal: Triple, offset: number) => { above: Mesh; below: Mesh };
}

/** `wasmUrl`: where the app serves manifold.wasm; left out in Node, which finds it by itself. */
export async function loadKernel(wasmUrl?: string): Promise<Kernel> {
  const { default: init } = await import('manifold-3d');
  const lib = await (wasmUrl ? init({ locateFile: () => wasmUrl }) : init());
  lib.setup();
  return kernel(lib);
}

function kernel(lib: ManifoldToplevel): Kernel {
  const solid = (m: Mesh): Manifold => {
    let s: Manifold;
    try {
      s = new lib.Manifold(new lib.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: m.triangles }));
    } catch (e) {
      throw new KernelError('input', (e as Error).message);
    }
    if (s.status() !== 'NoError' || s.isEmpty()) {
      const why = s.status();
      s.delete();
      throw new KernelError('input', why);
    }
    return s;
  };
  const back = (s: Manifold): Mesh => {
    const m = s.getMesh();
    const positions = new Float64Array((m.vertProperties.length / m.numProp) * 3);
    for (let i = 0; i < positions.length / 3; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = m.vertProperties[i * m.numProp + k]!;
    // points split for their properties are one point again
    const to = new Map<number, number>();
    (m.mergeFromVert as Uint32Array | undefined)?.forEach((v, i) => to.set(v, m.mergeToVert[i]!));
    const triangles = Uint32Array.from(m.triVerts, (v) => to.get(v) ?? v);
    return compact(positions, triangles);
  };
  /** Frees everything made along the way: WASM memory is not garbage collected. */
  const scoped = <T>(work: (keep: <M extends Manifold>(m: M) => M) => T): T => {
    const made: Manifold[] = [];
    try {
      return work((m) => {
        made.push(m);
        return m;
      });
    } catch (e) {
      if (e instanceof KernelError) throw e;
      throw new KernelError('failed', (e as Error).message);
    } finally {
      for (const m of made) m.delete();
    }
  };

  return {
    boolean: (op, bodies) =>
      scoped((keep) => {
        const all = bodies.map((b) => keep(solid(b)));
        if (op === 'subtract' && !all.slice(1).some((b) => !keep(lib.Manifold.intersection(all[0]!, b)).isEmpty()))
          throw new KernelError('apart', 'the bodies do not overlap');
        const name = ({ union: 'union', subtract: 'difference', intersect: 'intersection' } as const)[op];
        const out = keep(lib.Manifold[name](all));
        if (out.status() !== 'NoError') throw new KernelError('failed', out.status());
        if (out.isEmpty()) throw new KernelError('empty', 'nothing is left');
        return back(out);
      }),
    cut: (mesh, normal, offset) =>
      scoped((keep) => {
        const [above, below] = keep(solid(mesh)).splitByPlane([...normal], offset);
        keep(above);
        keep(below);
        return { above: back(above), below: back(below) };
      }),
  };
}
