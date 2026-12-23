import type { Label as LabelId } from "@/lib/types";

export const LABEL_WORD: Record<LabelId, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };

const STYLE: Record<LabelId, string> = {
  confirmed: "bg-confirmed-bg text-confirmed-fg",
  unclear: "bg-unclear-bg text-unclear-fg",
  missing: "border-[1.5px] border-dashed border-missing-border text-missing-fg",
};

/** Finding label. Always shows the word, never colour alone. */
export function Label({ label }: { label: LabelId }) {
  return <span className={`inline-flex shrink-0 rounded-pill px-[10px] py-1 text-caps whitespace-nowrap uppercase ${STYLE[label]}`}>{LABEL_WORD[label]}</span>;
}
