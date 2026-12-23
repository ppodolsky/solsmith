import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../i18n';
import { PRODUCTS } from './catalog';
import { contactLinks } from './contact';

describe('shop catalog', () => {
  it('has every product image in every language', () => {
    const dir = path.resolve(import.meta.dirname, '../../../public/shop');
    const files = PRODUCTS.flatMap((p) => LANGUAGES.flatMap((l) => p.images.map((i) => `${p.id}/${i}-${l.code}.jpg`)));
    expect(files.filter((f) => !existsSync(path.join(dir, f)))).toEqual([]);
  });

  it('has unique ids and whole prices', () => {
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length);
    expect(PRODUCTS.every((p) => Number.isInteger(p.price) && p.price > 0)).toBe(true);
  });
});

describe('contact links', () => {
  const text = 'Что: камера & свет\nВес: 5 кг?';

  it('carries the message intact', () => {
    const l = contactLinks({ telegram: '@some_shop', email: 'a@example.com' }, 'Тема', text);
    expect(l.telegram).toMatch(/^https:\/\/t\.me\/some_shop\?text=/);
    expect(new URL(l.telegram!).searchParams.get('text')).toBe(text);
    expect(new URL(l.email!).searchParams.get('body')).toBe(text);
    expect(new URL(l.email!).searchParams.get('subject')).toBe('Тема');
  });

  it('gives nothing for a missing or malformed contact', () => {
    expect(contactLinks({}, 's', 'm')).toEqual({ telegram: null, email: null });
    expect(contactLinks({ telegram: 'a/b?c', email: 'x@y.z?bcc=q@r.s' }, 's', 'm')).toEqual({ telegram: null, email: null });
  });
});
