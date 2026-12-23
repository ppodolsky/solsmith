import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** Something not everybody needs, one tap away; `note` says in a few words what is inside or chosen. */
export function Fold({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <details className="group text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 font-medium [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          {title} {note && <span className="font-normal text-muted-foreground">{note}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 pt-2 pb-1">{children}</div>
    </details>
  );
}

/** A card that says what is in it and opens on a tap. */
export function FoldCard({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card px-4 py-3 text-card-foreground shadow-sm">
      <Fold title={<h2 className="inline font-semibold">{title}</h2>} note={note}>
        {children}
      </Fold>
    </section>
  );
}
