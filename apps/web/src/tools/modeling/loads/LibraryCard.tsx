import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DOCS, type CodeId, type NormDoc } from '@buildkit/norms';
import { Badge } from '@/components/ui/badge';
import { useMaterialLanguage } from '../model/derived';
import { Section } from '../ui';
import { useLoadUnits } from './site';

/** The documents behind the numbers: of the chosen code first, the rest folded away. */
export function LibraryCard({ code }: { code: CodeId | null }) {
  const { t } = useTranslation('loads');
  const all = Object.values(DOCS);
  const mine = all.filter((d) => d.code === (code ?? 'au'));
  return (
    <Section title={t('docs.title')}>
      <p className="text-xs text-muted-foreground">{t('docs.hint')}</p>
      <List docs={mine} />
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t('docs.others')}</summary>
        <List docs={all.filter((d) => !mine.includes(d))} />
      </details>
    </Section>
  );
}

function List({ docs }: { docs: readonly NormDoc[] }) {
  const { t } = useTranslation('loads');
  const lang = useMaterialLanguage();
  const { clause } = useLoadUnits();
  return (
    <ul className="divide-y">
      {docs.map((d) => (
        <li key={d.id} className="space-y-1 py-3 text-sm">
          <a
            href={d.url}
            target="_blank"
            rel="noreferrer"
            aria-label={t('docs.open', { name: d.number })}
            className="inline-flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline"
          >
            {d.number} <ExternalLink className="size-3.5" />
          </a>
          <p>{d.title[lang]}</p>
          <p className="text-xs text-muted-foreground">{d.edition[lang]}</p>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">{t(`docs.read.${d.use}`)}</Badge>
            <Badge variant="outline">{t(d.free ? 'docs.free' : 'docs.paid')}</Badge>
          </div>
          {d.use !== 'none' && (
            <p className="text-xs text-muted-foreground">
              {t('docs.covers')}: {d.clauses.map((c) => `${t(`docs.about.${c.about}`)} — ${clause(c.clause)}`).join('; ')}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
