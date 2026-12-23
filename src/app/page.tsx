"use client";

/*
 * ScopeLock: paste a request, review the findings, then guard the locked brief.
 * All state lives here in React; nothing is stored on a server.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { AppHeader, type Step, type StatusTone } from "@/components/AppHeader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { GuardScreen, type Update } from "@/components/GuardScreen";
import { PasteScreen } from "@/components/PasteScreen";
import { ReviewScreen } from "@/components/ReviewScreen";
import { buildBrief, buildChecklist, buildQuestions } from "@/lib/analyze";
import type { AiInfo, Analysis, GuardResult, Label } from "@/lib/types";
import { ApiError, postJson } from "@/ui/api";
import { plural, projectTypeLabel, withoutMissing, type UiFinding } from "@/ui/text";

type Health = "configured" | "not_configured" | "unknown";

/** Header status: the last response says more than /api/health (model name, rate limits, fallbacks). */
function aiStatus(health: Health | null, last: { mode: Analysis["mode"]; ai: AiInfo } | null): { text: string; tone: StatusTone } {
  if (last) {
    if (last.mode === "rules-only") return { text: last.ai.rateLimited ? "AI busy · rules only" : "Rules only", tone: "fallback" };
    const model = last.ai.model ? ` · ${last.ai.model}` : "";
    return last.ai.rateLimited ? { text: `AI was busy, retried${model}`, tone: "fallback" } : { text: `AI ready${model}`, tone: "ready" };
  }
  if (health === "configured") return { text: "AI ready", tone: "ready" };
  if (health === "not_configured") return { text: "Rules only", tone: "fallback" };
  return { text: health === "unknown" ? "AI status unknown" : "Checking AI…", tone: "unknown" };
}

function errorText(e: unknown): string {
  return e instanceof ApiError ? e.message : "Something went wrong. Try again.";
}

export default function Home() {
  const [step, setStep] = useState<Step>("paste");
  const [health, setHealth] = useState<Health | null>(null);
  const [last, setLast] = useState<{ mode: Analysis["mode"]; ai: AiInfo } | null>(null);
  const [pending, setPending] = useState<"analyze" | "guard" | null>(null);
  const [slow, setSlow] = useState(false);
  const [announce, setAnnounce] = useState("");
  const nextId = useRef(1);

  const [projectName, setProjectName] = useState("");
  const [text, setText] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [findings, setFindings] = useState<UiFinding[]>([]);

  const [version, setVersion] = useState(0);
  const [lockedAt, setLockedAt] = useState<Date | null>(null);
  const [message, setMessage] = useState("");
  const [guardError, setGuardError] = useState("");
  const [guard, setGuard] = useState<GuardResult | null>(null);
  const [handled, setHandled] = useState<Record<string, "applied" | "ignored">>({});
  const [reply, setReply] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setHealth(d?.ai === "configured" ? "configured" : d?.ai === "not_configured" ? "not_configured" : "unknown"))
      .catch(() => live && setHealth("unknown"));
    return () => {
      live = false;
    };
  }, []);

  // After 8 s, say the AI may be retrying (the routes allow up to 45 s for the AI step).
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [pending]);

  // The brief, checklist and questions follow the findings as the freelancer edits them.
  const projectType = analysis?.projectType ?? "other";
  const brief = useMemo(() => buildBrief(findings, projectType), [findings, projectType]);
  const checklist = useMemo(() => buildChecklist(findings, projectType), [findings, projectType]);
  const questions = useMemo(() => buildQuestions(findings, projectType), [findings, projectType]);
  const title = projectName.trim() || projectTypeLabel(projectType);
  // Relabels and edits set `edited`; points added from a call or a later message set `origin`.
  const hasEdits = findings.some((f) => f.edited || f.origin);

  function submitRequest() {
    if (analysis && hasEdits) setConfirmDiscard(true);
    else analyze();
  }

  async function analyze() {
    setPending("analyze");
    setSlow(false);
    setAnalyzeError("");
    try {
      const a = await postJson<Analysis>("/api/analyze", { text });
      setAnalysis(a);
      setFindings(a.findings);
      setLast({ mode: a.mode, ai: a.ai });
      setVersion(0);
      setGuard(null);
      setMessage("");
      setStep("review");
      const n = (l: Label) => a.findings.filter((f) => f.label === l).length;
      setAnnounce(
        `Marked up: ${n("confirmed")} confirmed, ${n("unclear")} unclear, ${n("missing")} missing.${a.mode === "rules-only" ? " Rule checks only: the AI step didn’t finish." : ""}`,
      );
    } catch (e) {
      setAnalyzeError(errorText(e));
    } finally {
      setPending(null);
    }
  }

  async function check() {
    if (!analysis) return;
    setPending("guard");
    setSlow(false);
    setGuardError("");
    try {
      const r = await postJson<GuardResult>("/api/guard", { projectType: analysis.projectType, brief, message });
      setGuard(r);
      setReply(r.replyDraft);
      setHandled({});
      setLast({ mode: r.mode, ai: r.ai });
      setAnnounce(`${plural(r.asks.length, "ask")} found.${r.mode === "rules-only" ? " Rule checks only: the AI step didn’t finish." : ""}`);
    } catch (e) {
      setGuardError(errorText(e));
    } finally {
      setPending(null);
    }
  }

  function saveFinding(id: string, label: Label, value: string) {
    setFindings((fs) => fs.map((f) => (f.id === id ? { ...f, label, value, edited: f.edited || f.label !== label || f.value !== value } : f)));
  }

  function addCall(f: Pick<UiFinding, "dimension" | "label" | "value">) {
    // source is required by the Finding type and not shown; origin says where it really came from.
    const added: UiFinding = { ...f, id: `call-${nextId.current++}`, quote: null, span: null, note: "Added from a call.", source: "rules", origin: "call" };
    setFindings((fs) => [...withoutMissing(fs, f.dimension), added]);
    setAnnounce(`Added to findings: ${f.value}`);
  }

  function lock() {
    setVersion((v) => v + 1);
    setLockedAt(new Date());
    setGuard(null);
    setGuardError("");
    setStep("guard");
  }

  function apply(u: Update) {
    const ask = guard?.asks.find((a) => a.id === u.askId);
    const added: UiFinding = {
      id: `message-${nextId.current++}`,
      dimension: u.dimension,
      label: "confirmed",
      value: ask?.ask ?? u.quote,
      quote: u.quote, // the client's words from the later message; no span, as it isn't in the original request
      span: null,
      note: "From a later client message.",
      source: ask?.source ?? "rules",
      origin: "message",
    };
    setFindings((fs) => [...withoutMissing(fs, u.dimension), added]);
    setVersion((v) => v + 1);
    setHandled((h) => ({ ...h, [u.askId]: "applied" }));
    setAnnounce(`Brief updated to version ${version + 1}.`);
  }

  const status = aiStatus(health, last);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <AppHeader step={step} status={status.text} tone={status.tone} />
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      {step === "paste" || !analysis ? (
        <PasteScreen
          projectName={projectName}
          onProjectName={setProjectName}
          text={text}
          onText={setText}
          onSubmit={submitRequest}
          loading={pending === "analyze"}
          slow={slow}
          error={analyzeError}
          onBackToReview={analysis ? () => setStep("review") : undefined}
        />
      ) : step === "review" ? (
        <ReviewScreen
          title={title}
          analysis={analysis}
          findings={findings}
          brief={brief}
          checklist={checklist}
          questions={questions}
          onSaveFinding={saveFinding}
          onAddCall={addCall}
          onBack={() => setStep("paste")}
          onLock={lock}
        />
      ) : (
        <GuardScreen
          title={title}
          brief={brief}
          version={version}
          lockedAt={lockedAt}
          message={message}
          onMessage={setMessage}
          onCheck={check}
          loading={pending === "guard"}
          slow={slow}
          error={guardError}
          result={guard}
          handled={handled}
          onApply={apply}
          onIgnore={(u) => setHandled((h) => ({ ...h, [u.askId]: "ignored" }))}
          reply={reply}
          onReply={setReply}
          onUnlock={() => {
            setGuard(null);
            setStep("review");
          }}
        />
      )}
      {confirmDiscard && (
        <ConfirmDialog
          title="Discard your changes?"
          cancelLabel="Keep my changes"
          confirmLabel="Discard and mark up again"
          onConfirm={analyze}
          onClose={() => setConfirmDiscard(false)}
        >
          <p>
            You relabelled, edited or added findings. Marking up the request again replaces all findings{version > 0 ? ", the brief and its locked versions" : " and the brief"}{" "}
            with a fresh analysis.
          </p>
          <p className="mt-2">To keep them, choose “Keep my changes”, then “Back to review”.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
