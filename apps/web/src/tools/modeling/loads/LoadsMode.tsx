import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { NotStructural } from '../ui';
import { LibraryCard } from './LibraryCard';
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
    <div className="touch-targets mx-auto grid max-w-[1600px] gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* on a phone the site comes first: nothing can be said before it is known */}
      <aside className="space-y-4 lg:order-last">
        <SiteCard />
        <NotStructural>{t('about')}</NotStructural>
        <div className="max-lg:hidden">
          <LibraryCard code={site?.code ?? null} />
        </div>
      </aside>
      <div className="min-w-0 space-y-4">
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
        <div className="lg:hidden">
          <LibraryCard code={site?.code ?? null} />
        </div>
      </div>
    </div>
  );
}
