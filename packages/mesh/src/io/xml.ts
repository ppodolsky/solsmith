/** One start tag. `name` and attribute names come without their namespace prefix. */
export interface Tag {
  readonly name: string;
  readonly closing: boolean;
  readonly selfClosing: boolean;
  attr: (name: string) => string | undefined;
}

const local = (n: string) => n.slice(n.indexOf(':') + 1);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export const unescapeXml = (s: string): string =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all;
    const code = Number.parseInt(hex ?? dec!, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

export const escapeXml = (s: string): string =>
  s
    // characters XML 1.0 cannot hold at all
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Walks the tags of an XML text. 3MF puts everything in attributes, and its meshes are megabytes of
 * tiny tags, so this skips text, comments and declarations and builds no tree.
 */
export function eachTag(xml: string, visit: (t: Tag) => void): void {
  for (let i = xml.indexOf('<'); i >= 0; i = xml.indexOf('<', i)) {
    if (xml.startsWith('<!--', i)) i = xml.indexOf('-->', i);
    else if (xml.startsWith('<![CDATA[', i)) i = xml.indexOf(']]>', i);
    else if (xml[i + 1] === '?' || xml[i + 1] === '!') i = xml.indexOf('>', i);
    else {
      const end = tagEnd(xml, i);
      if (end < 0) return;
      const closing = xml[i + 1] === '/';
      const selfClosing = xml[end - 1] === '/';
      const body = xml.slice(i + (closing ? 2 : 1), selfClosing ? end - 1 : end);
      const name = /^[^\s/>]+/.exec(body)?.[0] ?? '';
      let attrs: Map<string, string> | null = null;
      visit({
        name: local(name),
        closing,
        selfClosing,
        attr(key) {
          if (!attrs) {
            attrs = new Map();
            for (const m of body.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs.set(local(m[1]!), m[2] ?? m[3]!);
          }
          return attrs.get(key);
        },
      });
      i = end;
    }
    if (i < 0) return;
  }
}

/** The closing ">" of the tag at `i`, not one inside a quoted value. */
function tagEnd(xml: string, start: number): number {
  let i = start;
  let end = xml.indexOf('>', i);
  for (let quote = firstQuote(xml, i, end); quote >= 0; quote = firstQuote(xml, i, end)) {
    const close = xml.indexOf(xml[quote]!, quote + 1);
    if (close < 0) return -1;
    if (close > end) end = xml.indexOf('>', close);
    if (end < 0) return -1;
    i = close + 1;
  }
  return end;
}

function firstQuote(xml: string, from: number, to: number): number {
  for (let k = from; k < to; k++) if (xml[k] === '"' || xml[k] === "'") return k;
  return -1;
}
