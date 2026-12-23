import type { GuardAsk } from "@/lib/types";
import { Verdict } from "./Verdict";

/** One thing the client's later message asks for, with its verdict, the client's words and the reason. */
export function GuardAskRow({ ask }: { ask: GuardAsk }) {
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
      <div className="flex items-center gap-3">
        <Verdict verdict={ask.verdict} />
        <p className="min-w-0 flex-1 font-semibold text-ink">{ask.ask}</p>
      </div>
      {ask.quote ? (
        <blockquote className="text-body italic">“{ask.quote}”</blockquote>
      ) : (
        <p className="text-small text-muted">No exact quote from the message.</p>
      )}
      <p className="text-small text-muted">{ask.reason}</p>
    </li>
  );
}
