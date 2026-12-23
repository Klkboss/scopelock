import type { Verdict as VerdictId } from "@/lib/types";

const VERDICTS: Record<VerdictId, { word: string; style: string }> = {
  agreed: { word: "Agreed", style: "bg-agreed-bg text-agreed-fg" },
  clarifies: { word: "Answers open item", style: "bg-confirmed-bg text-confirmed-fg" },
  new_scope: { word: "New scope", style: "bg-new-scope-bg text-new-scope-fg" },
  decision_needed: { word: "Decision needed", style: "bg-unclear-bg text-unclear-fg" },
  changes: { word: "Changes brief", style: "bg-changes-bg text-changes-fg" },
  review: { word: "Check this", style: "border-[1.5px] border-dashed border-missing-border text-missing-fg" },
};

/** Scope-guard verdict. Always shows the word, never colour alone. */
export function Verdict({ verdict }: { verdict: VerdictId }) {
  const v = VERDICTS[verdict];
  return <span className={`inline-flex shrink-0 rounded-pill px-[10px] py-1 text-caps whitespace-nowrap uppercase ${v.style}`}>{v.word}</span>;
}
