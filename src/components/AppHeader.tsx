export type Step = "paste" | "review" | "guard";
export type StatusTone = "ready" | "fallback" | "unknown";

const STEPS: { id: Step; name: string }[] = [
  { id: "paste", name: "Paste request" },
  { id: "review", name: "Review" },
  { id: "guard", name: "Scope guard" },
];

const DOT: Record<StatusTone, string> = { ready: "bg-accent", fallback: "bg-unclear-fg", unknown: "bg-missing-border" };

/** Top bar: brand, the three steps (current one highlighted) and the AI status from /api/health and the last response. */
export function AppHeader({ step, status, tone }: { step: Step; status: string; tone: StatusTone }) {
  return (
    <header className="flex min-h-16 w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border bg-surface px-4 py-2 sm:px-8">
      <div className="flex items-center gap-[10px]">
        <span aria-hidden className="flex size-7 items-center justify-center rounded-sm bg-ink font-display text-base font-bold text-inverse">
          S
        </span>
        <span className="font-display text-xl font-bold text-ink">ScopeLock</span>
      </div>
      <nav aria-label="Steps">
        <ol className="flex flex-wrap items-center gap-1 text-small">
          {STEPS.map((s, i) => {
            const current = s.id === step;
            return (
              <li
                key={s.id}
                aria-current={current ? "step" : undefined}
                className={`flex items-center gap-2 rounded-pill px-3 py-1.5 whitespace-nowrap ${current ? "bg-accent-soft font-medium text-ink" : "text-muted"}`}
              >
                <span className={current ? "text-accent" : "font-medium"}>{i + 1}</span>
                {s.name}
              </li>
            );
          })}
        </ol>
      </nav>
      <p className="flex items-center gap-2 rounded-pill bg-surface-sunken px-3 py-1.5 text-small whitespace-nowrap text-muted">
        <span aria-hidden className={`size-2 rounded-full ${DOT[tone]}`} />
        {status}
      </p>
    </header>
  );
}
