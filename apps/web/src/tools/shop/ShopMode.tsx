import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Language } from '@/i18n';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { imageUrl, PRODUCTS, type Product } from './catalog';
import { RequestCard } from './RequestCard';

const SPECS = ['plate', 'holes', 'material', 'screw', 'fits', 'includes'] as const;
const USES = ['light', 'camera', 'sign', 'post', 'roof'] as const;

function Price({ product, className }: { product: Product; className?: string }) {
  const { t } = useTranslation('shop');
  return <span className={cn('font-mono font-semibold', className)}>{t('price', { value: fmt(product.price, 0) })}</span>;
}

function Catalog() {
  const { t, i18n } = useTranslation('shop');
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-1 max-w-prose text-muted-foreground">{t('intro')}</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PRODUCTS.map((p) => (
          <li key={p.id}>
            <Link
              to={`/shop/catalog/${p.id}`}
              className="group block h-full overflow-hidden rounded-xl border bg-card shadow-sm transition-colors outline-none hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <img src={imageUrl(p, p.images[0]!, i18n.language as Language)} alt="" className="aspect-4/3 w-full object-cover" />
              <div className="space-y-2 p-4">
                <h2 className="leading-snug font-semibold group-hover:text-primary">{t(`products.${p.id}.name`)}</h2>
                <p className="text-sm text-muted-foreground">{t(`products.${p.id}.summary`)}</p>
                <div className="flex items-center justify-between pt-1">
                  <Price product={p} />
                  <Badge variant="secondary">{t(`availability.${p.availability}`)}</Badge>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Gallery({ product }: { product: Product }) {
  const { t, i18n } = useTranslation('shop');
  const [current, setCurrent] = useState(product.images[0]!);
  const src = (i: typeof current) => imageUrl(product, i, i18n.language as Language);
  return (
    <div>
      <img
        src={src(current)}
        alt={t(`products.${product.id}.images.${current}`)}
        className="aspect-4/3 w-full rounded-xl border bg-white object-contain"
      />
      <div className="mt-2 grid grid-cols-4 gap-2">
        {product.images.map((i) => (
          <button
            key={i}
            type="button"
            aria-label={t(`products.${product.id}.images.${i}`)}
            aria-pressed={i === current}
            onClick={() => setCurrent(i)}
            className={cn(
              'overflow-hidden rounded-md border-2 bg-white outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              i === current ? 'border-primary' : 'border-transparent hover:border-border',
            )}
          >
            <img src={src(i)} alt="" className="aspect-4/3 w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductPage({ product }: { product: Product }) {
  const { t } = useTranslation('shop');
  const text = `products.${product.id}` as const;
  return (
    <>
      <Link to="/shop/catalog" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {t('back')}
      </Link>
      {/* phones: gallery, price and request, details; wide screens: price and request in a side column */}
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
        <Gallery product={product} />
        <div className="space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div>
            <Badge variant="secondary">{t(`availability.${product.availability}`)}</Badge>
            <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-tight">{t(`${text}.name`)}</h1>
            <div className="mt-2 flex items-baseline gap-2">
              <Price product={product} className="text-2xl" />
              <span className="text-sm text-muted-foreground">{t('perSet')}</span>
            </div>
            <p className="mt-3">{t(`${text}.description`)}</p>
          </div>
          <div className="flex gap-3 rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
            <p>{t(`${text}.notice`)}</p>
          </div>
          <RequestCard product={product} />
        </div>
        <Details product={product} />
      </div>
    </>
  );
}

function Details({ product }: { product: Product }) {
  const { t } = useTranslation('shop');
  const text = `products.${product.id}` as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('specs')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y text-sm">
          {SPECS.map((s) => (
            <div key={s} className="grid gap-x-4 py-2 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr]">
              <dt className="text-muted-foreground">{t(`${text}.specs.${s}.label`)}</dt>
              <dd>{t(`${text}.specs.${s}.value`)}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-6 text-sm font-semibold">{t('uses')}</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {USES.map((u) => (
            <li key={u}>{t(`${text}.uses.${u}`)}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Catalog at #/shop/catalog, one product at #/shop/catalog/<id>. */
export default function ShopMode() {
  const { itemId } = useParams();
  const product = PRODUCTS.find((p) => p.id === itemId);
  return <div className="mx-auto max-w-6xl px-3 py-6 sm:px-5">{product ? <ProductPage product={product} /> : <Catalog />}</div>;
}
