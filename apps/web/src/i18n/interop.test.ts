import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { translateWarning } from './interop';

const src = path.resolve(import.meta.dirname, '../../../../packages/interop/src');

/** Written into the DXF file itself. */
const NOT_SHOWN = /units: millimetres/;

/** Every message the converters can produce, with sample values in place of its `${…}` parts. */
function messages(): string[] {
  const out: string[] = [];
  for (const f of readdirSync(src).filter((f) => f.endsWith('.ts') && !f.includes('.test'))) {
    const code = readFileSync(path.join(src, f), 'utf8').replace(/^\s*\/?\*.*$/gm, ''); // comments quote messages too
    for (const [, body] of code.matchAll(/`((?:[^`$]|\$(?!\{)|\$\{(?:[^`{}]|`[^`]*`)*\})*)`/g))
      if (/ — |\(s\) not drawn|\(s\) dropped/.test(body!) && !body!.includes('${why}') && !NOT_SHOWN.test(body!))
        out.push(
          body!
            .replace(/entit\$\{[^}]*\}/, 'ies')
            .replace(/\$\{type === 'INSERT'[^}]*\}/, '')
            .replace(/\$\{[^{}]*\}/g, '3'),
        );
    for (const [, why] of code.matchAll(/skip\(c, '([^']*)'\)/g)) out.push(`constraint 3 (RATIO) ${why} — dropped`);
    for (const [, text] of code.matchAll(/'([^'\n{}]* — [^'\n{}]*)'/g)) if (!NOT_SHOWN.test(text!)) out.push(text!);
  }
  return out.map((m) => m.replace(/^3 3 ies/, '3 ARC entities'));
}

describe('import / export messages', () => {
  it('all have a Russian wording', () => {
    const all = messages();
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter((m) => !/[а-я]/i.test(translateWarning(m, 'ru')))).toEqual([]);
  });

  it('keep their details, and stay as they are in English', () => {
    const text = '18 constraint(s) dropped — DXF stores geometry only';
    expect(translateWarning(text, 'ru')).toBe('Ограничения не сохранены (18): в DXF есть только геометрия');
    expect(translateWarning(text, 'en')).toBe(text);
  });
});
