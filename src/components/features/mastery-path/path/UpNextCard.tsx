import type { JourneyViewModel } from "@/lib/services/path-view-model";

interface Props {
  items: JourneyViewModel["upNext"];
}

export function UpNextCard({ items }: Props) {
  return (
    <div className="rounded-xl bg-black/45 p-4 ring-1 ring-white/10 backdrop-blur-md">
      <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
        Up Next
      </div>
      <ul className="mt-2 space-y-2">
        {items.length === 0 && (
          <li className="text-[12px] text-white/55">Nothing scheduled yet.</li>
        )}
        {items.map((item) => (
          <li
            key={`${item.rank}-${item.name}`}
            className="flex items-center gap-2 text-[13px]"
          >
            <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-white/80">
              {item.rank}
            </span>
            <span className="truncate font-medium text-white/90">
              {item.name}
            </span>
            <span className="ml-auto whitespace-nowrap text-[11px] tabular-nums text-white/55">
              {item.estimatedMinutes} min
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
