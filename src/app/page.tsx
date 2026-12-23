"use client";

/*
 * Developer test page for the analysis engine and scope guard.
 * Uday's three-pane review UI replaces this page; the API it calls stays the same.
 */

import { useState } from "react";
import type { Analysis, GuardResult, Label, Verdict } from "@/lib/types";

const SAMPLES: Record<string, string> = {
  Statement: "Build a modern website quickly.",
  Bakery:
    "Hi! Need a website for my bakery: home, menu and a contact page. Should look modern and premium. Need it ASAP, budget around 15k.",
  Hinglish:
    "Bhai mujhe 5 reels chahiye apne cafe ke Instagram ke liye, jaldi se. Budget lagbhag 3k hai. Footage main de dunga.",
};

const LABEL_STYLE: Record<Label, string> = {
  confirmed: "bg-blue-100 text-blue-900",
  unclear: "bg-amber-100 text-amber-900",
  missing: "border-2 border-dashed border-slate-500 text-slate-700",
};
const LABEL_TEXT: Record<Label, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };
const VERDICT_TEXT: Record<Verdict, string> = {
  agreed: "Agreed",
  clarifies: "Answers an open item",
  new_scope: "New scope",
  decision_needed: "Decision needed",
  changes: "Changes the brief",
  review: "Check this",
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

function Highlighted({ analysis }: { analysis: Analysis }) {
  const spans = analysis.findings
    .filter((f) => f.span)
    .map((f) => ({ ...f.span!, label: f.label }))
    .sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    parts.push(analysis.maskedText.slice(at, s.start));
    parts.push(
      <mark key={s.start} className={`rounded px-0.5 ${s.label === "confirmed" ? "bg-blue-100" : "bg-amber-100"}`}>
        {analysis.maskedText.slice(s.start, s.end)}
      </mark>,
    );
    at = s.end;
  }
  parts.push(analysis.maskedText.slice(at));
  return <p className="whitespace-pre-wrap leading-8">{parts}</p>;
}

export default function Home() {
  const [text, setText] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [message, setMessage] = useState("");
  const [guard, setGuard] = useState<GuardResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function analyze() {
    setBusy(true);
    setError("");
    setGuard(null);
    try {
      setAnalysis(await post<Analysis>("/api/analyze", { text }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!analysis) return;
    setBusy(true);
    setError("");
    try {
      setGuard(await post<GuardResult>("/api/guard", { projectType: analysis.projectType, brief: analysis.brief, message }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const questionsText = analysis?.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n") ?? "";

  return (
    <main className="mx-auto w-full max-w-6xl p-6 space-y-6">
      <header>
        <h1 className="text-3xl font-bold">ScopeLock</h1>
        <p className="text-slate-600">Developer test page for the analysis engine. The review UI replaces this page.</p>
      </header>

      <section className="space-y-3">
        <label htmlFor="req" className="font-semibold">
          Client request
        </label>
        <textarea
          id="req"
          className="w-full h-36 rounded-lg border border-slate-300 bg-white p-3"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={6000}
        />
        <div className="flex flex-wrap gap-2 items-center">
          {Object.entries(SAMPLES).map(([name, sample]) => (
            <button key={name} className="rounded border border-slate-400 px-3 py-1 text-sm" onClick={() => setText(sample)}>
              Sample: {name}
            </button>
          ))}
          <button
            className="ml-auto rounded bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={analyze}
            disabled={busy || !text.trim()}
          >
            {busy ? "Working…" : "Mark up request"}
          </button>
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </section>

      {analysis && (
        <>
          <p className="text-sm text-slate-600">
            Type: <b>{analysis.projectType}</b> ({analysis.projectTypeSource}) · Mode: <b>{analysis.mode}</b> · Masked:{" "}
            {analysis.masked.emails} emails, {analysis.masked.phones} phones
          </p>
          {analysis.warnings.map((w) => (
            <p key={w} className="rounded bg-amber-50 p-2 text-sm text-amber-900">{w}</p>
          ))}

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-xl bg-white p-4">
              <h2 className="mb-2 font-semibold">Request (contact details masked)</h2>
              <Highlighted analysis={analysis} />
            </section>
            <section className="rounded-xl bg-white p-4">
              <h2 className="mb-2 font-semibold">Findings</h2>
              <ul className="space-y-2">
                {analysis.findings.map((f) => (
                  <li key={f.id} className="flex gap-3 items-start">
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${LABEL_STYLE[f.label]}`}>
                      {LABEL_TEXT[f.label]}
                    </span>
                    <span className="text-sm">
                      <b>{f.dimension}</b>: {f.value}
                      {f.quote && <span className="text-slate-500"> · “{f.quote}”</span>}
                      {f.note && <span className="block text-slate-500">{f.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-xl bg-white p-4">
              <h2 className="mb-2 font-semibold">Brief</h2>
              <dl className="space-y-1 text-sm">
                {analysis.brief.map((b) => (
                  <div key={b.dimension} className="flex gap-2">
                    <dt className="w-44 shrink-0 font-semibold">{b.title}</dt>
                    <dd className={b.status === "confirmed" ? "" : "font-semibold text-amber-800"}>{b.value}</dd>
                  </div>
                ))}
              </dl>
              <h3 className="mt-4 mb-1 font-semibold">Checklist</h3>
              <ul className="list-disc pl-5 text-sm">
                {analysis.checklist.map((c) => (
                  <li key={c.id}>{c.text}</li>
                ))}
              </ul>
            </section>
            <section className="rounded-xl bg-white p-4">
              <div className="mb-2 flex items-center">
                <h2 className="font-semibold">Questions for the client</h2>
                <button className="ml-auto rounded border px-2 py-1 text-sm" onClick={() => navigator.clipboard.writeText(questionsText)}>
                  Copy
                </button>
              </div>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {analysis.questions.map((q) => (
                  <li key={q.id}>{q.text}</li>
                ))}
              </ol>
            </section>
          </div>

          <section className="space-y-3 rounded-xl bg-white p-4">
            <h2 className="font-semibold">Scope guard: paste a later message from the client</h2>
            <textarea
              aria-label="Later client message"
              className="w-full h-24 rounded-lg border border-slate-300 p-3"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={3000}
            />
            <button
              className="rounded bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
              onClick={check}
              disabled={busy || !message.trim()}
            >
              Check against the brief
            </button>
            {guard && (
              <div className="space-y-3">
                {guard.warnings.map((w) => (
                  <p key={w} className="rounded bg-amber-50 p-2 text-sm text-amber-900">{w}</p>
                ))}
                <ul className="space-y-1 text-sm">
                  {guard.asks.map((a) => (
                    <li key={a.id}>
                      <b>{VERDICT_TEXT[a.verdict]}</b>: {a.ask}
                      {a.quote && <span className="text-slate-500"> · “{a.quote}”</span>}
                      <span className="block text-slate-500">{a.reason}</span>
                    </li>
                  ))}
                </ul>
                {guard.replyDraft && (
                  <pre className="whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm">{guard.replyDraft}</pre>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
