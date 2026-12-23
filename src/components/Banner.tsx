import Image from "next/image";
import type { ReactNode } from "react";

export type BannerTone = "info" | "warning" | "error" | "loading";

const TONES: Record<BannerTone, { box: string; title: string }> = {
  info: { box: "bg-accent-soft", title: "font-medium text-accent" },
  warning: { box: "bg-unclear-bg", title: "font-medium text-unclear-fg" },
  error: { box: "bg-new-scope-bg", title: "font-medium text-new-scope-fg" },
  loading: { box: "border border-border bg-surface", title: "text-body" },
};

/** Status message from the UI states frame: busy, rules only, input error, rate limited, loading. */
export function Banner({ tone, title, children }: { tone: BannerTone; title: string; children?: ReactNode }) {
  const t = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex w-full items-start gap-3 rounded-[10px] px-4 py-3 text-small ${t.box}`}>
      {tone === "loading" && (
        <Image src="/icons/spinner.svg" alt="" width={16} height={16} unoptimized className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={t.title}>{title}</p>
        {children && <div className="text-body">{children}</div>}
      </div>
    </div>
  );
}

/** The fallback and warning banners for an API result. Never hides a fallback or a warning. */
export function ResultBanners({
  mode,
  ai,
  warnings,
  rulesOnlyBody,
}: {
  mode: "model+rules" | "rules-only";
  ai: { attempts: number; rateLimited: boolean };
  warnings: string[];
  rulesOnlyBody: string;
}) {
  const list = warnings.length > 0 && (
    <ul className="mt-1 list-disc pl-5">
      {warnings.map((w) => (
        <li key={w}>{w}</li>
      ))}
    </ul>
  );
  return (
    <>
      {ai.rateLimited && mode === "model+rules" && (
        <Banner tone="info" title="The AI service was busy">
          ScopeLock waited and retried, and the AI step finished.
        </Banner>
      )}
      {mode === "rules-only" ? (
        <Banner tone="warning" title={ai.attempts === 0 ? "Rules only: the AI step didn’t run" : "Rules only: the AI step didn’t finish"}>
          <p>{rulesOnlyBody}</p>
          {list}
        </Banner>
      ) : (
        warnings.length > 0 && (
          <Banner tone="warning" title="Check these notes">
            {list}
          </Banner>
        )
      )}
    </>
  );
}
