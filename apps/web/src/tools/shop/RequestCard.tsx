import { Check, Copy, Mail, Send } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { fmt } from '@/lib/format';
import type { Product } from './catalog';
import { contactLinks, shopContact } from './contact';

const SIZES = ['20', '40', 'other'] as const;

/** Writes the request for the visitor, who sends it from their own Telegram or mail. */
export function RequestCard({ product }: { product: Product }) {
  const { t } = useTranslation('shop');
  const [use, setUse] = useState('');
  // a link from a model says how many it needs
  const asked = useSearchParams()[0].get('sets') ?? '';
  const [quantity, setQuantity] = useState(/^[1-9]\d{0,3}$/.test(asked) ? asked : '4');
  const [size, setSize] = useState<(typeof SIZES)[number]>('20');
  const [copied, setCopied] = useState(false);

  const count = /^\d{1,4}$/.test(quantity) ? Number(quantity) : 0;
  const ready = use.trim() !== '' && count > 0;
  const name = t(`products.${product.id}.name`);
  const total = fmt(count * product.price, 0);
  const message = t('request.message', {
    name,
    use: use.trim(),
    quantity: String(count),
    size: t(`request.sizes.${size}`),
    total,
  });
  const links = contactLinks(shopContact, t('request.subject', { name }), message);
  const open = links.telegram !== null || links.email !== null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('request.title')}</h2>
        </CardTitle>
        <CardDescription>{t(`request.intro.${product.availability}`)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4" onChange={() => setCopied(false)}>
        <FieldRow cols={1}>
          <Field label={t('request.use')} htmlFor="shop-use">
            <Input
              id="shop-use"
              value={use}
              maxLength={300}
              placeholder={t('request.usePlaceholder')}
              onChange={(e) => setUse(e.target.value)}
            />
          </Field>
        </FieldRow>
        <FieldRow cols={2}>
          <Field label={t('request.quantity')} htmlFor="shop-quantity">
            <Input
              id="shop-quantity"
              inputMode="numeric"
              value={quantity}
              aria-invalid={count === 0}
              onChange={(e) => setQuantity(e.target.value.trim())}
            />
          </Field>
          <Field label={t('request.container')} htmlFor="shop-size">
            <NativeSelect id="shop-size" value={size} onChange={(e) => setSize(e.target.value as typeof size)}>
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {t(`request.sizes.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </FieldRow>
        <div className="flex items-baseline justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">{t('request.total')}</span>
          <span className="font-mono text-base font-semibold">{t('price', { value: total })}</span>
        </div>
        {open ? (
          <div className="flex flex-wrap gap-2">
            {links.telegram && (
              <Button asChild={ready} disabled={!ready} className="flex-1">
                {ready ? (
                  <a href={links.telegram} target="_blank" rel="noreferrer">
                    <Send /> {t('request.telegram')}
                  </a>
                ) : (
                  <>
                    <Send /> {t('request.telegram')}
                  </>
                )}
              </Button>
            )}
            {links.email && (
              <Button asChild={ready} disabled={!ready} variant={links.telegram ? 'outline' : 'default'} className="flex-1">
                {ready ? (
                  <a href={links.email}>
                    <Mail /> {t('request.email')}
                  </a>
                ) : (
                  <>
                    <Mail /> {t('request.email')}
                  </>
                )}
              </Button>
            )}
            <Button variant="ghost" className="w-full" disabled={!ready} onClick={() => void copy()}>
              {copied ? <Check /> : <Copy />} {copied ? t('request.copied') : t('request.copy')}
            </Button>
          </div>
        ) : (
          <p className="rounded-md bg-muted px-3 py-2 text-sm">{t('request.closed')}</p>
        )}
        {open && <p className="text-xs text-muted-foreground">{t('request.privacy')}</p>}
      </CardContent>
    </Card>
  );
}
