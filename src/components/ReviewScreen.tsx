"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { DIMENSIONS } from "@/lib/dimensions";
import { LABELS, type Analysis, type BriefField as BriefFieldData, type ChecklistItem, type Label as LabelId, type Question } from "@/lib/types";
import { briefMarkdown, plural, projectTypeLabel, questionsList, questionsWhatsApp, segmentText, type UiFinding } from "@/ui/text";
import { ResultBanners } from "./Banner";
import { BriefField } from "./BriefField";
import { Button, CopyButton } from "./Button";
import { FindingRow } from "./FindingRow";
import { LABEL_WORD, Label } from "./Label";

const CARD = "flex flex-col gap-4 rounded-lg border border-border bg-surface p-(--space-24) shadow-card";
const SOURCE: Record<Analysis["projectTypeSource"], string> = { rules: "keywords", model: "AI", default: "no clear match" };

type Filter = "all" | LabelId;

/** The request with each Confirmed/Unclear quote marked. Overlapping quotes are split into separate pieces. */
function RequestText({ text, findings, selectedId, onSelect }: { text: string; findings: UiFinding[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const spans = findings.filter((f) => f.span && f.label !== "missing").map((f) => ({ id: f.id, ...f.span! }));
  const segments = segmentText(text.length, spans);

  return (
    <p className="text-request whitespace-pre-wrap text-ink">
      {segments.map((seg) => {
        const piece = text.slice(seg.start, seg.end);
        if (seg.ids.length === 0) return <span key={seg.start}>{piece}</span>;
        // Shortest quote first, so a click on nested quotes picks the most specific one, then cycles.
        const ids = [...seg.ids].sort((a, b) => spanLength(byId.get(a)!) - spanLength(byId.get(b)!));
        const selected = selectedId !== null && ids.includes(selectedId);
        const shown = byId.get(selected ? selectedId! : ids[0])!;
        const unclear = selected ? shown.label === "unclear" : ids.some((id) => byId.get(id)!.label === "unclear");
        const next = ids[(ids.indexOf(selectedId ?? "") + 1) % ids.length];
        const words = ids.map((id) => `${LABEL_WORD[byId.get(id)!.label]}: ${byId.get(id)!.value}`).join("; ");
        return (
          <mark
            key={seg.start}
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`“${piece}”. ${words}. Show finding.`}
            data-label={unclear ? "unclear" : "confirmed"}
            onClick={() => onSelect(next)}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(next);
              }
            }}
            className={`cursor-pointer rounded-[3px] font-semibold underline decoration-[3px] underline-offset-4 ${
              unclear ? "text-unclear-fg decoration-unclear-line" : "text-confirmed-fg decoration-confirmed-line"
            } ${selected ? (unclear ? "bg-unclear-bg" : "bg-confirmed-bg") : "bg-transparent"}`}
          >
            {piece}
          </mark>
        );
      })}
    </p>
  );
}

function spanLength(f: UiFinding): number {
  return f.span ? f.span.end - f.span.start : Infinity;
}

function AddCallForm({ onAdd, onClose }: { onAdd: (f: Pick<UiFinding, "dimension" | "label" | "value">) => void; onClose: () => void }) {
  const [dimension, setDimension] = useState(DIMENSIONS[0].id);
  const [label, setLabel] = useState<LabelId>("confirmed");
  const [value, setValue] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    onAdd({ dimension, label, value: value.trim() });
    onClose();
  }

  return (
    <form onSubmit={submit} aria-label="Add what the client said on a call" className="flex w-full flex-col gap-3 rounded-md border border-border bg-paper p-4">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-small font-medium text-muted">
          Point
          <select value={dimension} onChange={(e) => setDimension(e.target.value as typeof dimension)} className="rounded-sm border border-missing-border bg-surface px-2 py-1.5 text-base font-normal text-ink">
            {DIMENSIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-small font-medium text-muted">
          Label
          <select value={label} onChange={(e) => setLabel(e.target.value as LabelId)} className="rounded-sm border border-missing-border bg-surface px-2 py-1.5 text-base font-normal text-ink">
            {LABELS.filter((l) => l !== "missing").map((l) => (
              <option key={l} value={l}>
                {LABEL_WORD[l]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-small font-medium text-muted">
        What the client said
        <textarea
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={2}
          placeholder="For example: Deadline is 10 January"
          className="rounded-sm border border-missing-border bg-surface px-3 py-2 text-base font-normal text-ink placeholder:text-muted"
        />
      </label>
      <p className="text-small text-muted">There’s no written quote for this, so it’s marked “From a call”.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={!value.trim()}>
          Add to findings
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function ReviewScreen({
  title,
  analysis,
  findings,
  brief,
  checklist,
  questions,
  onSaveFinding,
  onAddCall,
  onBack,
  onLock,
}: {
  /** The project name, or the project type when none was given. */
  title: string;
  analysis: Analysis;
  findings: UiFinding[];
  brief: BriefFieldData[];
  checklist: ChecklistItem[];
  questions: Question[];
  onSaveFinding: (id: string, label: LabelId, value: string) => void;
  onAddCall: (f: Pick<UiFinding, "dimension" | "label" | "value">) => void;
  onBack: () => void;
  onLock: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);

  useEffect(() => heading.current?.focus(), []);

  const counts = { all: findings.length, confirmed: 0, unclear: 0, missing: 0 };
  for (const f of findings) counts[f.label]++;
  const shown = filter === "all" ? findings : findings.filter((f) => f.label === filter);
  const { ai, masked } = analysis;
  const maskedNote =
    masked.emails + masked.phones === 0
      ? "nothing to mask"
      : `${[masked.emails && plural(masked.emails, "email"), masked.phones && plural(masked.phones, "phone number")].filter(Boolean).join(" and ")} masked`;
  const quoted = analysis.findings.filter((f) => f.quote).length;

  function selectFromText(id: string) {
    setSelectedId(id);
    const f = findings.find((x) => x.id === id);
    if (f && filter !== "all" && f.label !== filter) setFilter("all");
    requestAnimationFrame(() => {
      const row = document.getElementById(`finding-${id}`);
      row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      row?.querySelector("button")?.focus({ preventScroll: true });
    });
  }

  return (
    <main className="flex w-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 px-4 pt-7 pb-5 sm:px-8">
        <div className="flex flex-col gap-2">
          <h1 ref={heading} tabIndex={-1} className="font-display text-h1 font-bold text-ink focus:outline-none">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-small">
            {(["confirmed", "unclear", "missing"] as const).map((l) => (
              <span key={l} className="flex items-center gap-1.5 font-medium text-ink">
                <Label label={l} />
                {counts[l]}
              </span>
            ))}
            <span className="text-muted">
              · {analysis.mode === "model+rules" ? "AI + rule checks" : "Rule checks only"} · {maskedNote}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={onBack}>
            Edit request
          </Button>
          <Button onClick={onLock}>Lock brief and continue</Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4 sm:px-8 empty:hidden">
        <ResultBanners
          mode={analysis.mode}
          ai={ai}
          warnings={analysis.warnings}
          rulesOnlyBody="Vague words, dates, budgets and missing items are still checked. Try again in a minute for a full analysis."
        />
      </div>

      <div className="grid items-start gap-6 px-4 pb-10 sm:px-8 xl:grid-cols-[380px_minmax(0,1fr)_440px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="request-heading" className={CARD}>
            <h2 id="request-heading" className="font-display text-h2 font-medium text-ink">
              Client’s request
            </h2>
            <RequestText text={analysis.maskedText} findings={findings} selectedId={selectedId} onSelect={selectFromText} />
            <div className="flex flex-wrap items-center gap-2">
              <Label label="confirmed" />
              <Label label="unclear" />
              <span className="text-small text-muted">Client’s exact words</span>
            </div>
            <p className="rounded-sm bg-surface-sunken p-3 text-small text-body">
              Emails and phone numbers are masked before anything is sent to the AI. Nothing is stored on our servers.
            </p>
          </section>

          <section aria-labelledby="checked-heading" className={`${CARD} gap-3`}>
            <h2 id="checked-heading" className="font-display text-h2 font-medium text-ink">
              How this was checked
            </h2>
            <dl className="flex flex-col gap-3 text-small">
              {[
                ["Project type", `${projectTypeLabel(analysis.projectType)} (${SOURCE[analysis.projectTypeSource]})`],
                ["Mode", analysis.mode === "model+rules" ? "AI + rule checks" : "Rule checks only"],
                ["AI model", ai.model ?? "Not configured"],
                ["AI calls", `${plural(ai.attempts, "call")}${ai.rateLimited ? " (rate limited, retried)" : ""}`],
                ["Quotes checked", `${quoted} of ${quoted} found in the request`],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-3">
                  <dt className="w-[110px] shrink-0 text-muted">{k}</dt>
                  <dd className="min-w-0 flex-1 font-medium text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex gap-3">
                <dt className="w-[110px] shrink-0 text-muted">Warnings</dt>
                <dd className="min-w-0 flex-1 font-medium text-ink">
                  {analysis.warnings.length === 0 ? (
                    "None"
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {analysis.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>
            <p className="text-small text-muted">If the AI is busy or fails, ScopeLock still runs its rule checks and says so here.</p>
          </section>
        </div>

        <section aria-labelledby="findings-heading" className={`${CARD} min-w-0`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="findings-heading" className="font-display text-h2 font-medium text-ink">
              Findings
            </h2>
            <div role="group" aria-label="Filter findings" className="flex gap-1 rounded-[10px] bg-surface-sunken p-[3px]">
              {(["all", ...LABELS] as Filter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`rounded-[7px] px-[10px] py-1 text-small whitespace-nowrap ${filter === f ? "bg-surface font-medium text-ink" : "text-muted hover:text-ink"}`}
                >
                  {f === "all" ? "All" : LABEL_WORD[f]} {counts[f]}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="text-small text-muted">No {filter === "all" ? "" : LABEL_WORD[filter as LabelId]} findings.</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {shown.map((f) => (
                <FindingRow
                  key={f.id}
                  finding={f}
                  selected={selectedId === f.id}
                  onSelect={() => setSelectedId(selectedId === f.id ? null : f.id)}
                  onSave={(label, value) => onSaveFinding(f.id, label, value)}
                />
              ))}
            </ul>
          )}
          {adding ? (
            <AddCallForm
              onAdd={onAddCall}
              onClose={() => {
                setAdding(false);
                requestAnimationFrame(() => addButton.current?.focus());
              }}
            />
          ) : (
            <div>
              <Button ref={addButton} variant="secondary" onClick={() => setAdding(true)}>
                + Add what the client said on a call
              </Button>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="brief-heading" className={CARD}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="brief-heading" className="font-display text-h2 font-medium text-ink">
                Draft brief
              </h2>
              <CopyButton label="Copy" text={briefMarkdown(title, brief, checklist)} />
            </div>
            <p className="text-small text-muted">Only what the client confirmed. Everything else stays “To be confirmed”.</p>
            <dl className="flex flex-col">
              {brief.map((field) => (
                <BriefField key={field.dimension} field={field} />
              ))}
            </dl>
            {checklist.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-caps text-muted uppercase">Deliverables checklist</h3>
                <ul className="flex flex-col gap-2">
                  {checklist.map((c) => (
                    <li key={c.id} className={`flex items-center gap-[10px] ${c.status === "confirmed" ? "text-ink" : "font-semibold text-unclear-fg"}`}>
                      <span
                        aria-hidden
                        className={`size-4 shrink-0 rounded-[4px] border-[1.5px] ${c.status === "confirmed" ? "border-solid border-confirmed-fg" : "border-dashed border-muted"}`}
                      />
                      {c.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section aria-labelledby="questions-heading" className={CARD}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="questions-heading" className="font-display text-h2 font-medium text-ink">
                Questions for the client
              </h2>
              <span className="text-small font-medium text-muted">{questions.length}</span>
            </div>
            {questions.length === 0 ? (
              <p className="text-small text-muted">Nothing left to ask: every point is confirmed.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {questions.map((q, i) => (
                  <li key={q.id} className="flex gap-[10px]">
                    <span className="w-[14px] shrink-0 text-small font-medium text-accent">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-ink">{q.text}</span>
                  </li>
                ))}
              </ol>
            )}
            {/* Kept on one line at the 440px three-column width; the ghost button drops its side padding to fit. */}
            <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
              <CopyButton label="Copy questions" variant="dark" text={questionsList(questions)} disabled={questions.length === 0} />
              <CopyButton label="Copy as WhatsApp message" text={questionsWhatsApp(questions)} disabled={questions.length === 0} className="px-2!" />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
