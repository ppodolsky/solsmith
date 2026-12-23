import { cn } from '@/lib/utils';

/** A sentence set apart by a coloured edge. */
export function Note({ tone = 'info', children }: { tone?: 'info' | 'ok' | 'warn' | 'err'; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-r-md border-l-[3px] px-3.5 py-2.5 text-sm',
        tone === 'info' && 'border-primary bg-primary/6',
        tone === 'ok' && 'border-ok bg-ok/8',
        tone === 'warn' && 'border-warn bg-warn/10',
        tone === 'err' && 'border-err bg-err/8',
      )}
    >
      {children}
    </div>
  );
}
