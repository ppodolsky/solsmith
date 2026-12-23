import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { Library } from './Library';
import { useJudged, useRegulated, useSite } from './site';
import { SiteCard } from './SiteCard';
import { SurfaceCard } from './SurfaceCard';

/** What building codes put on every roof, wall, floor and fence of the model, and whether roofs bear it. */
export default function LoadsMode() {
  const { t } = useTranslation('loads');
  const site = useSite();
  const surfaces = useRegulated();
  const judged = useJudged();
  return (
    // on a phone the site comes first: nothing can be said before it is known
    <div className="touch-targets mx-auto grid max-w-[1400px] gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
      <div className="lg:col-start-2 lg:row-start-1">
        <SiteCard />
      </div>
      <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {surfaces.length === 0 && (
          <div className="space-y-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
            <Button asChild>
              <Link to="/modeling/design">{t('toModel')}</Link>
            </Button>
          </div>
        )}
        {judged.map((j) => (
          <SurfaceCard key={j.r.id} {...j} />
        ))}
      </div>
      <div className="space-y-1 px-4 lg:col-start-2 lg:row-start-2">
        <p role="note" className="pb-2 text-sm">
          {t('engineer')}
        </p>
        <Fold title={t('notCounted')}>
          <p className="text-muted-foreground">{t('about')}</p>
        </Fold>
        <Library code={site?.code ?? null} />
      </div>
    </div>
  );
}
