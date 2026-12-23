"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { MAX_MESSAGE_CHARS, type BriefField as BriefFieldData, type GuardResult } from "@/lib/types";
import { dimensionTitle, plural } from "@/ui/text";
import { Banner, ResultBanners } from "./Banner";
import { BriefField } from "./BriefField";
import { Button, CopyButton } from "./Button";
import { GuardAskRow } from "./GuardAskRow";

const CARD = "flex flex-col gap-4 rounded-lg border border-border bg-surface p-(--space-24) shadow-card";

export type Update = GuardResult["suggestedUpdates"][number];

export function GuardScreen({
  title,
  brief,
  version,
  lockedAt,
  message,
  onMessage,
  onCheck,
  loading,
  slow,
  error,
  result,
  handled,
  onApply,
  onIgnore,
  reply,
  onReply,
  onUnlock,
}: {
  /** The project name, or the project type when none was given. */
  title: string;
  brief: BriefFieldData[];
  version: number;
  lockedAt: Date | null;
  message: string;
  onMessage: (m: string) => void;
  onCheck: () => void;
  loading: boolean;
  slow: boolean;
  error: string;
  result: GuardResult | null;
  /** What the freelancer did with each suggested update, by askId. */
  handled: Record<string, "applied" | "ignored">;
  onApply: (u: Update) => void;
  onIgnore: (u: Update) => void;
  reply: string;
  onReply: (r: string) => void;
  onUnlock: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const confirmed = brief.filter((f) => f.status === "confirmed");
  const open = brief.filter((f) => f.status !== "confirmed");
  const tooLong = message.length > MAX_MESSAGE_CHARS;
  const empty = !message.trim();
  const paid = result?.asks.filter((a) => a.verdict === "new_scope" || a.verdict === "decision_needed").length ?? 0;
  const asksById = new Map(result?.asks.map((a) => [a.id, a]));

  return (
    <main className="flex w-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 px-4 pt-7 pb-5 sm:px-8">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 ref={heading} tabIndex={-1} className="font-display text-h1 font-bold text-ink focus:outline-none">
              {title}
            </h1>
            <span className="flex items-center gap-1.5 rounded-pill bg-ink px-[10px] py-1 text-caps text-inverse uppercase">
              <Image src="/icons/lock-inverse.svg" alt="" width={12} height={12} unoptimized />
              Brief locked · version {version}
            </span>
          </div>
          <p className="text-small text-muted">
            Locked{lockedAt && ` ${lockedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`} · later client messages are checked against this version
          </p>
        </div>
        <Button variant="secondary" onClick={onUnlock}>
          Unlock and edit brief
        </Button>
      </div>

      <div className="grid items-start gap-6 px-4 pb-10 sm:px-8 xl:grid-cols-[400px_minmax(0,1fr)]">
        <section aria-labelledby="agreed-heading" className={CARD}>
          <h2 id="agreed-heading" className="font-display text-h2 font-medium text-ink">
            Agreed brief
          </h2>
          {confirmed.length === 0 ? (
            <p className="text-small text-muted">Nothing is confirmed yet.</p>
          ) : (
            <dl className="flex flex-col gap-4">
              {confirmed.map((f) => (
                <BriefField key={f.dimension} field={f} layout="stacked" />
              ))}
            </dl>
          )}
          {open.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-caps text-unclear-fg uppercase">Still to be confirmed</h3>
              <p className="text-small text-body">{open.map((f) => f.title).join(", ")}</p>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6">
          <form
            className={CARD}
            onSubmit={(e) => {
              e.preventDefault();
              if (!empty && !tooLong && !loading) onCheck();
            }}
          >
            <label htmlFor="message" className="font-display text-h2 font-medium text-ink">
              Client’s new message
            </label>
            <textarea
              id="message"
              value={message}
              onChange={(e) => onMessage(e.target.value)}
              rows={3}
              placeholder="Paste the client’s later message…"
              aria-describedby="message-help message-count"
              aria-invalid={tooLong}
              className="w-full resize-y rounded-[10px] border border-border bg-paper px-4 py-[14px] text-request text-ink placeholder:text-muted focus:border-2 focus:border-accent focus:px-[15px] focus:py-[13px] focus:outline-none"
            />
            {tooLong && <Banner tone="error" title={`Keep the message under ${MAX_MESSAGE_CHARS.toLocaleString("en-IN")} characters.`} />}
            {error && <Banner tone="error" title={error}>Your message is still here.</Banner>}
            {loading && (
              <Banner tone="loading" title="Checking each ask against the locked brief…">
                {slow && "Still working. If the AI service is busy, ScopeLock waits and retries. Your message is not lost."}
              </Banner>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="message-help" className="text-small text-muted">
                Small talk and thanks are ignored. Contact details are masked.{" "}
                <span id="message-count" className={tooLong ? "font-medium text-new-scope-fg" : ""}>
                  {message.length.toLocaleString("en-IN")} / {MAX_MESSAGE_CHARS.toLocaleString("en-IN")}
                  <span className="sr-only"> characters</span>
                </span>
              </p>
              <Button type="submit" variant="dark" disabled={empty || tooLong || loading}>
                {loading ? "Checking…" : "Check against the brief"}
              </Button>
            </div>
          </form>

          {result && (
            <>
              <section aria-labelledby="asks-heading" className={CARD}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="asks-heading" className="font-display text-h2 font-medium text-ink">
                    What this message asks for
                  </h2>
                  <p className="text-small text-muted">
                    {plural(result.asks.length, "ask")}
                    {paid > 0 && ` · ${paid} need${paid === 1 ? "s" : ""} a price before you start`}
                  </p>
                </div>
                <ResultBanners
                  mode={result.mode}
                  ai={result.ai}
                  warnings={result.warnings}
                  rulesOnlyBody="Rule checks flag each request for you to check instead of judging it. Try again in a minute for a full check."
                />
                {result.asks.length === 0 ? (
                  <p className="text-small text-muted">This message doesn’t ask for any work.</p>
                ) : (
                  <ul className="flex flex-col gap-4">
                    {result.asks.map((a) => (
                      <GuardAskRow key={a.id} ask={a} />
                    ))}
                  </ul>
                )}
                {result.suggestedUpdates.map((u) => {
                  const state = handled[u.askId];
                  if (state === "ignored") return null;
                  return (
                    <div key={u.askId} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-accent-soft px-4 py-[14px]">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 font-semibold">
                        <p className="text-caps text-accent uppercase">{state === "applied" ? "Added to the brief" : "Suggested brief update"}</p>
                        <p className="text-ink">
                          {dimensionTitle(u.dimension)} → {asksById.get(u.askId)?.ask ?? u.quote}, from “{u.quote}”
                        </p>
                      </div>
                      {state !== "applied" && (
                        <div className="flex gap-2">
                          <Button variant="ghost" onClick={() => onIgnore(u)}>
                            Ignore
                          </Button>
                          <Button onClick={() => onApply(u)}>Apply to brief</Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>

              <section aria-labelledby="reply-heading" className={CARD}>
                <label id="reply-heading" htmlFor="reply" className="font-display text-h2 font-medium text-ink">
                  Drafted reply
                </label>
                <textarea
                  id="reply"
                  value={reply}
                  onChange={(e) => onReply(e.target.value)}
                  rows={Math.max(4, reply.split("\n").length + 1)}
                  placeholder="No reply was drafted. Write your own here."
                  aria-describedby="reply-note"
                  className="w-full resize-y rounded-[10px] bg-surface-sunken p-4 text-base text-ink placeholder:text-muted"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p id="reply-note" className="text-small text-muted">
                    ScopeLock never sends messages for you. Edit it, then send it yourself.
                  </p>
                  <CopyButton label="Copy reply" variant="dark" text={reply} disabled={!reply.trim()} />
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
