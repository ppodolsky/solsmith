/**
 * Reading and writing ZIP (PKWARE APPNOTE 6.3.x), for 3MF packages: stored and deflated entries,
 * no encryption and no ZIP64. Compression is the platform's own (`CompressionStream`).
 */
export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipError';
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Unpacked entries larger than this are refused: a crafted file can expand a thousandfold. */
const MAX_ENTRY = 512 * 1024 * 1024;

export interface ZipReader {
  readonly names: readonly string[];
  /** The entry's bytes, or null when there is none by that name. */
  read(name: string): Promise<Uint8Array | null>;
}

export function openZip(data: Uint8Array): ZipReader {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new ZipError('not a ZIP archive');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new ZipError('ZIP64 is not supported');
  const entries = new Map<string, { method: number; crc: number; packed: number; size: number; offset: number }>();
  const text = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > data.length || v.getUint32(at, true) !== 0x02014b50) throw new ZipError('damaged directory');
    const [name, extra, comment] = [v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true)];
    if (v.getUint16(at + 8, true) & 1) throw new ZipError('encrypted');
    entries.set(text.decode(data.subarray(at + 46, at + 46 + name)), {
      method: v.getUint16(at + 10, true),
      crc: v.getUint32(at + 16, true),
      packed: v.getUint32(at + 20, true),
      size: v.getUint32(at + 24, true),
      offset: v.getUint32(at + 42, true),
    });
    at += 46 + name + extra + comment;
  }
  return {
    names: [...entries.keys()],
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (e.size > MAX_ENTRY) throw new ZipError(`${name} is too large`);
      if (e.offset + 30 > data.length || v.getUint32(e.offset, true) !== 0x04034b50) throw new ZipError(`${name} is damaged`);
      const from = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
      const packed = data.subarray(from, from + e.packed);
      if (packed.length !== e.packed) throw new ZipError(`${name} is cut short`);
      let out: Uint8Array;
      if (e.method === 0) out = packed;
      else if (e.method === 8) out = await inflate(packed, e.size, name);
      else throw new ZipError(`${name}: compression method ${e.method} is not supported`);
      if (out.length !== e.size || crc32(out) !== e.crc) throw new ZipError(`${name} is damaged`);
      return out;
    },
  };
}

async function inflate(packed: Uint8Array, size: number, name: string): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  let n = 0;
  const reader = pipe(packed, new DecompressionStream('deflate-raw')).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out.subarray(0, n);
      if (n + value.length > size) throw new ZipError(`${name} is damaged`);
      out.set(value, n);
      n += value.length;
    }
  } catch (e) {
    void reader.cancel().catch(() => {});
    throw e instanceof ZipError ? e : new ZipError(`${name} is damaged`);
  }
}

interface ByteTransform {
  readonly readable: unknown;
  readonly writable: unknown;
}

const pipe = (data: Uint8Array, through: ByteTransform): ReadableStream<Uint8Array> =>
  new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>);

export async function writeZip(entries: readonly { readonly name: string; readonly data: Uint8Array }[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const packed = new Uint8Array(
      await new Response(pipe(e.data, new CompressionStream('deflate-raw')) as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer(),
    );
    const crc = crc32(e.data);
    const fields = (v: DataView, at: number) => {
      v.setUint16(at, 20, true);
      v.setUint16(at + 2, 0x0800, true); // UTF-8 names
      v.setUint16(at + 4, 8, true); // deflate
      v.setUint16(at + 8, ((2026 - 1980) << 9) | (1 << 5) | 1, true); // a fixed date: the same model gives the same file
      v.setUint32(at + 10, crc, true);
      v.setUint32(at + 14, packed.length, true);
      v.setUint32(at + 18, e.data.length, true);
      v.setUint16(at + 22, name.length, true);
    };
    const local = new Uint8Array(30 + name.length);
    let v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true);
    fields(v, 4);
    local.set(name, 30);
    const dir = new Uint8Array(46 + name.length);
    v = new DataView(dir.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    fields(v, 6);
    v.setUint32(42, offset, true);
    dir.set(name, 46);
    parts.push(local, packed);
    directory.push(dir);
    offset += local.length + packed.length;
  }
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, entries.length, true);
  v.setUint16(10, entries.length, true);
  v.setUint32(
    12,
    directory.reduce((s, d) => s + d.length, 0),
    true,
  );
  v.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...parts, ...directory, end] as Uint8Array<ArrayBuffer>[]).arrayBuffer());
}
