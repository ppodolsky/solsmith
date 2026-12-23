import { Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { productFor } from './catalog';

/** Where to get a part of the model that we make ourselves; nothing for any other part. `sets` goes into the request. */
export function ShopLink({ part, sets }: { part: string; sets: number }) {
  const { t } = useTranslation('shop');
  const product = productFor(part);
  if (!product) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-normal text-muted-foreground">
      <Link
        to={`/shop/catalog/${product.id}?sets=${sets}`}
        className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
      >
        <Store className="size-3.5" /> {t('link')}
      </Link>
      <span>
        {t(`availability.${product.availability}`)}. {t(`products.${product.id}.caution`)}
      </span>
    </p>
  );
}
