import type { ReasoningChain as ReasoningChainData } from "@/lib/types/path";

import { ReasoningRow } from "./ReasoningRow";

/**
 * ReasoningChain — the layered reveal of which agents weighed in.
 *
 * Each row is one signal, one agent. Hairline rules between rows
 * (border-border at 50% opacity) for magazine-grade structure without
 * the heaviness of full borders.
 */
export function ReasoningChain({ chain }: { chain: ReasoningChainData }) {
  return (
    <div className="flex flex-col gap-3">
      <h3
        className="
          text-[11px] font-medium uppercase tracking-[0.14em]
          text-muted-foreground
        "
      >
        How Atlas decided
      </h3>
      <p className="text-base font-medium text-foreground">{chain.summary}</p>
      <ul className="mt-2 flex flex-col divide-y divide-border/50">
        {chain.rows.map((row, i) => (
          <li key={`${row.agentId}-${i}`} className="py-2.5 first:pt-0 last:pb-0">
            <ReasoningRow row={row} />
          </li>
        ))}
      </ul>
    </div>
  );
}
