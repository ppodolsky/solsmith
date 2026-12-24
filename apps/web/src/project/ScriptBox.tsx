/** Where a script is written. */
export function ScriptBox(p: { label: string; value: string; onValue: (source: string) => void; rows: number; placeholder?: string }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {p.label}
      <textarea
        value={p.value}
        onChange={(e) => p.onValue(e.target.value)}
        rows={p.rows}
        spellCheck={false}
        autoCapitalize="off"
        placeholder={p.placeholder}
        className="w-full rounded-md border bg-transparent px-3 py-2 font-mono text-base font-normal shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-xs"
      />
    </label>
  );
}
