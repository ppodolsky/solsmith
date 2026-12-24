import { FOOT, INCH } from '@buildkit/geometry/units';
import { isEmpty, weld, type Mesh } from '../mesh';
import { compose, IDENTITY, scaling, transformMesh, type Matrix } from '../transform';
import { openZip, writeZip, ZipError, type ZipReader } from '../zip';
import { ImportError, MAX_TRIANGLES, type Imported, type ImportNote, type NamedMesh } from './types';
import { eachTag, escapeXml, unescapeXml } from './xml';

/** Units of the 3MF core specification, in millimetres. */
const UNITS: Readonly<Record<string, number>> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: INCH, foot: FOOT, meter: 1000 };

interface ComponentRef {
  readonly path: string;
  readonly id: string;
  readonly transform: Matrix;
}

interface ObjectDef {
  readonly name: string;
  readonly type: string;
  readonly mesh: Mesh | null;
  readonly components: readonly ComponentRef[];
}

interface ModelPart {
  readonly unit: number;
  readonly objects: ReadonlyMap<string, ObjectDef>;
  readonly items: readonly ComponentRef[];
}

/**
 * Reads the build of a 3MF package: every item with its transforms applied, in millimetres. Follows
 * components into other model parts (production extension, as Bambu Studio and Orca write them).
 */
export async function read3mf(data: Uint8Array, name: string): Promise<Imported> {
  try {
    return await readPackage(openZip(data), name);
  } catch (e) {
    if (e instanceof ZipError) throw new ImportError('damaged', e.message);
    throw e;
  }
}

async function readPackage(zip: ZipReader, fileName: string): Promise<Imported> {
  const notes = new Set<ImportNote>();
  const byName = new Map(zip.names.map((n) => [`/${n.replace(/^\/+/, '')}`.toLowerCase(), n]));
  const text = async (path: string): Promise<string | null> => {
    const entry = byName.get(path.toLowerCase());
    const bytes = entry == null ? null : await zip.read(entry);
    return bytes && new TextDecoder().decode(bytes);
  };

  const parts = new Map<string, Promise<ModelPart>>();
  const part = (path: string): Promise<ModelPart> => {
    const key = path.toLowerCase();
    let p = parts.get(key);
    if (!p) {
      p = text(path).then((xml) => {
        if (xml == null) throw new ImportError('damaged', `${path} is missing`);
        return parseModel(xml, path, notes);
      });
      parts.set(key, p);
    }
    return p;
  };

  const rootPath = (await rootModel(text)) ?? '/3D/3dmodel.model';
  const root = await part(rootPath);
  const slicer = slicerParts((await text('/Metadata/model_settings.config')) ?? '');
  const bodies: NamedMesh[] = [];
  let total = 0;
  let visits = 0;

  /** Meshes under an object, moved by `m`; `sub` says what the slicer made of each component. */
  const collect = async (ref: ComponentRef, m: Matrix, depth: number, sub: ReadonlyMap<string, string>): Promise<Mesh[]> => {
    if (depth > 32 || ++visits > 100_000) throw new ImportError('damaged', 'components refer to each other');
    const o = (await part(ref.path)).objects.get(ref.id);
    if (!o) throw new ImportError('damaged', `object ${ref.id} is missing`);
    if (o.type === 'support' || o.type === 'other') {
      notes.add('supportsSkipped');
      return [];
    }
    const at = compose(ref.transform, m);
    if (o.mesh) {
      if ((total += o.mesh.triangles.length / 3) > MAX_TRIANGLES) throw new ImportError('tooBig', '');
      return [transformMesh(o.mesh, at)];
    }
    const out: Mesh[] = [];
    for (const c of o.components) {
      const kind = sub.get(c.id);
      if (kind === 'modifier_part') notes.add('modifiersSkipped');
      else if (kind?.startsWith('support')) notes.add('supportsSkipped');
      else {
        if (kind === 'negative_part') notes.add('negativeParts');
        out.push(...(await collect(c, at, depth + 1, sub)));
      }
    }
    return out;
  };

  const toMm = scaling([root.unit, root.unit, root.unit]);
  for (const item of root.items) {
    const info = item.path === rootPath ? slicer.get(item.id) : undefined;
    const meshes = await collect(item, toMm, 0, info?.parts ?? new Map());
    const o = (await part(item.path)).objects.get(item.id);
    const label = info?.name || o?.name || fileName;
    const solid = meshes.filter((mesh) => !isEmpty(mesh));
    if (!solid.length) notes.add('emptyObjects');
    solid.forEach((mesh, i) => bodies.push({ name: solid.length > 1 ? `${label} ${i + 1}` : label, mesh }));
  }
  if (!bodies.length) throw new ImportError('empty', 'nothing to print');
  return { bodies, notes: [...notes] };
}

/** The start part named by the package relationships. */
async function rootModel(text: (path: string) => Promise<string | null>): Promise<string | null> {
  let target: string | null = null;
  eachTag((await text('/_rels/.rels')) ?? '', (t) => {
    if (t.name === 'Relationship' && t.attr('Type')?.endsWith('/3dmodel')) target ??= unescapeXml(t.attr('Target') ?? '');
  });
  return target && (target as string).replace(/^\/*/, '/');
}

/** Object names and part kinds that Bambu Studio and Orca keep beside the model. */
function slicerParts(xml: string): Map<string, { name: string; parts: Map<string, string> }> {
  const out = new Map<string, { name: string; parts: Map<string, string> }>();
  let object: { name: string; parts: Map<string, string> } | null = null;
  let inPart = false;
  eachTag(xml, (t) => {
    if (t.name === 'object' && !t.closing) out.set(t.attr('id') ?? '', (object = { name: '', parts: new Map() }));
    else if (t.name === 'object') object = null;
    else if (t.name === 'part') {
      inPart = !t.closing && !t.selfClosing;
      if (!t.closing) object?.parts.set(t.attr('id') ?? '', t.attr('subtype') ?? '');
    } else if (t.name === 'metadata' && object && !inPart && t.attr('key') === 'name') object.name = unescapeXml(t.attr('value') ?? '');
  });
  return out;
}

const KNOWN_EXTENSIONS = new Set([
  'http://schemas.microsoft.com/3dmanufacturing/production/2015/06',
  'http://schemas.microsoft.com/3dmanufacturing/material/2015/02',
  'http://schemas.microsoft.com/3dmanufacturing/slice/2015/07',
]);

function parseModel(xml: string, path: string, notes: Set<ImportNote>): ModelPart {
  const objects = new Map<string, ObjectDef>();
  const items: ComponentRef[] = [];
  let unit = 1;
  let open: {
    id: string;
    name: string;
    type: string;
    components: ComponentRef[];
    positions: number[];
    triangles: number[];
    hasMesh: boolean;
  } | null = null;
  const ref = (t: { attr(n: string): string | undefined }): ComponentRef => {
    const id = t.attr('objectid');
    if (!id) throw new ImportError('damaged', 'a reference has no object');
    return { id, path: t.attr('path')?.replace(/^\/*/, '/') ?? path, transform: matrix(t.attr('transform')) };
  };
  eachTag(xml, (t) => {
    if (t.closing) {
      if (t.name === 'object' && open) {
        objects.set(open.id, { ...open, mesh: open.hasMesh ? meshOf(open.positions, open.triangles) : null });
        open = null;
      }
      return;
    }
    switch (t.name) {
      case 'model': {
        const u = UNITS[t.attr('unit') ?? 'millimeter'];
        if (!u) throw new ImportError('damaged', `unit ${t.attr('unit')}`);
        unit = u;
        for (const prefix of (t.attr('requiredextensions') ?? '').split(/\s+/).filter(Boolean)) {
          const uri = new RegExp(`xmlns:${prefix.replace(/[^\w.-]/g, '')}\\s*=\\s*["']([^"']*)["']`).exec(xml)?.[1];
          if (!uri || !KNOWN_EXTENSIONS.has(uri)) throw new ImportError('extension', uri ?? prefix);
        }
        break;
      }
      case 'object':
        open = {
          id: t.attr('id') ?? '',
          name: unescapeXml(t.attr('name') ?? ''),
          type: t.attr('type') ?? 'model',
          components: [],
          positions: [],
          triangles: [],
          hasMesh: false,
        };
        if (t.selfClosing) open = null;
        break;
      case 'mesh':
        if (open) open.hasMesh = true;
        break;
      case 'vertex':
        open?.positions.push(Number(t.attr('x')), Number(t.attr('y')), Number(t.attr('z')));
        break;
      case 'triangle':
        open?.triangles.push(Number(t.attr('v1')), Number(t.attr('v2')), Number(t.attr('v3')));
        if (open && open.triangles.length > MAX_TRIANGLES * 3) throw new ImportError('tooBig', '');
        break;
      case 'component':
        open?.components.push(ref(t));
        break;
      case 'item':
        items.push(ref(t));
        break;
      case 'beamlattice':
        notes.add('beamLattice');
        break;
      case 'colorgroup':
      case 'basematerials':
      case 'texture2dgroup':
        notes.add('colours');
        break;
    }
  });
  return { unit, objects, items };
}

function meshOf(positions: number[], triangles: number[]): Mesh {
  const n = positions.length / 3;
  if (positions.some((v) => !Number.isFinite(v))) throw new ImportError('damaged', 'a coordinate is not a number');
  if (triangles.some((v) => !(Number.isInteger(v) && v >= 0 && v < n))) throw new ImportError('damaged', 'a triangle points nowhere');
  return weld({ positions: Float64Array.from(positions), triangles: Uint32Array.from(triangles) });
}

function matrix(text: string | undefined): Matrix {
  if (!text) return IDENTITY;
  const v = text.trim().split(/\s+/).map(Number);
  if (v.length !== 12 || v.some((x) => !Number.isFinite(x))) throw new ImportError('damaged', `transform ${text}`);
  return v as unknown as Matrix;
}

const num = (v: number): string => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};

/** A core-specification 3MF in millimetres, one object per body. */
export async function write3mf(bodies: readonly NamedMesh[], title = ''): Promise<Uint8Array> {
  const xml: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n',
    `<metadata name="Title">${escapeXml(title)}</metadata>\n<resources>\n`,
  ];
  bodies.forEach(({ name, mesh }, i) => {
    xml.push(`<object id="${i + 1}" type="model" name="${escapeXml(name)}"><mesh><vertices>\n`);
    const p = mesh.positions;
    for (let k = 0; k < p.length; k += 3) xml.push(`<vertex x="${num(p[k]!)}" y="${num(p[k + 1]!)}" z="${num(p[k + 2]!)}"/>\n`);
    xml.push('</vertices><triangles>\n');
    const t = mesh.triangles;
    for (let k = 0; k < t.length; k += 3) xml.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>\n`);
    xml.push('</triangles></mesh></object>\n');
  });
  xml.push('</resources>\n<build>\n', ...bodies.map((_, i) => `<item objectid="${i + 1}"/>\n`), '</build>\n</model>\n');
  const enc = new TextEncoder();
  return writeZip([
    {
      name: '[Content_Types].xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
    },
    {
      name: '_rels/.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
    },
    { name: '3D/3dmodel.model', data: enc.encode(xml.join('')) },
  ]);
}
