import { checkMesh, type Body, type MeshCheck } from '@buildkit/mesh';

const checks = new WeakMap<object, MeshCheck>();
/** A mesh never changes in place, so it is checked once. */
export function checkOf(b: Body): MeshCheck {
  let c = checks.get(b.mesh);
  if (!c) checks.set(b.mesh, (c = checkMesh(b.mesh)));
  return c;
}
