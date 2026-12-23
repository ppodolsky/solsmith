import type { DragEventHandler, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A drawing with its panel: tools across the top, then the drawing and the panel side by side, level at
 * the top and the bottom. On a phone they follow one another, and `className` sizes the tools and drawing.
 */
export function Workbench({
  tools,
  stage,
  panel,
  className,
  onDragOver,
  onDrop,
}: {
  tools: ReactNode;
  stage: ReactNode;
  panel: ReactNode;
  className?: string;
  onDragOver?: DragEventHandler;
  onDrop?: DragEventHandler;
}) {
  return (
    <div className="mx-auto grid h-full max-w-[1600px] grid-cols-1 gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-y-2">
      <section className={cn('flex flex-col gap-2 lg:contents', className)} onDragOver={onDragOver} onDrop={onDrop}>
        <div className="flex flex-col gap-2 lg:col-span-2">{tools}</div>
        <div className="min-h-0 flex-1 rounded-xl border bg-card p-1 shadow-sm">{stage}</div>
      </section>
      <aside className="flex flex-col gap-4 lg:overflow-y-auto">{panel}</aside>
    </div>
  );
}
