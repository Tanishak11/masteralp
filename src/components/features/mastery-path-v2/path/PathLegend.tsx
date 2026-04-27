export function PathLegend() {
  const items: { color: string; label: string; ring?: boolean }[] = [
    { color: "rgb(99,102,241)", label: "Today's focus", ring: true },
    { color: "rgb(16,185,129)", label: "Mastered" },
    { color: "rgb(226,232,240)", label: "Not started" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-2 text-xs text-muted-foreground">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-2">
          <span
            className="inline-block h-3 w-3 rounded-full"
            style={{
              background: it.color,
              boxShadow: it.ring ? "0 0 0 4px rgba(99,102,241,0.18)" : undefined,
            }}
          />
          <span>{it.label}</span>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <span className="inline-block h-px w-6 border-t border-dashed border-muted-foreground/60" />
        <span>Prerequisite</span>
      </div>
    </div>
  );
}
