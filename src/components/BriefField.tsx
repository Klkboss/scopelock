import type { BriefField as BriefFieldData } from "@/lib/types";

/** One brief field: the confirmed value, or "To be confirmed". "stacked" puts the title above the value (Scope guard). */
export function BriefField({ field, layout = "row" }: { field: BriefFieldData; layout?: "row" | "stacked" }) {
  const open = field.status !== "confirmed";
  return (
    <div className={`flex border-b border-border ${layout === "row" ? "gap-4 py-[10px]" : "flex-col gap-0.5 pb-3"}`}>
      <dt className={`text-small font-medium text-muted ${layout === "row" ? "w-[140px] shrink-0" : ""}`}>{field.title}</dt>
      <dd className={`min-w-0 flex-1 text-base ${open ? "font-semibold text-unclear-fg" : "text-ink"}`}>{field.value}</dd>
    </div>
  );
}
