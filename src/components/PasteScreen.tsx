"use client";

import Image from "next/image";
import { useRef, useState, type ChangeEvent } from "react";
import { MAX_REQUEST_CHARS } from "@/lib/types";
import { SAMPLES } from "@/ui/samples";
import { Banner } from "./Banner";
import { Button } from "./Button";

const HOW = [
  ["1  Mark up", "Each point is labelled Confirmed, Unclear or Missing, with the client’s exact words beside it."],
  ["2  Lock", "Edit the brief, add what you heard on a call, then lock it as what you both agreed."],
  ["3  Guard", "Paste the client’s later messages to catch new work before you do it for free."],
];

export function PasteScreen({
  projectName,
  onProjectName,
  text,
  onText,
  onSubmit,
  loading,
  slow,
  error,
  onBackToReview,
}: {
  projectName: string;
  onProjectName: (name: string) => void;
  text: string;
  onText: (text: string) => void;
  onSubmit: () => void;
  loading: boolean;
  /** The request has been running for a while (the AI may be retrying). */
  slow: boolean;
  error: string;
  /** Set when a reviewed request already exists, so the freelancer can go back without marking up again. */
  onBackToReview?: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState("");
  const tooLong = text.length > MAX_REQUEST_CHARS;
  const empty = !text.trim();

  async function readFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be picked again
    if (!file) return;
    if (!/\.txt$/i.test(file.name)) {
      setFileError("Only .txt files for now. Copy the text from a PDF or Word file and paste it in.");
      return;
    }
    setFileError("");
    onText(await file.text());
  }

  return (
    <main className="mx-auto flex w-full max-w-[880px] flex-col gap-8 px-4 pt-16 pb-20">
      <div className="flex flex-col gap-3">
        <p className="text-caps text-accent uppercase">For freelancers and small studios</p>
        <h1 className="font-display text-display font-bold text-ink">
          Paste the client’s message. See exactly what they asked for, and what they didn’t.
        </h1>
        <p className="text-body">
          ScopeLock labels every point Confirmed, Unclear or Missing, quotes the client’s own words, and drafts a brief and the questions to send back. It
          never fills a gap with a guess.
        </p>
      </div>

      <form
        className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-(--space-24) shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!empty && !tooLong && !loading) onSubmit();
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="project-name" className="font-semibold text-ink">
            Project name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="project-name"
            value={projectName}
            onChange={(e) => onProjectName(e.target.value)}
            maxLength={80}
            placeholder="For example: Bakery website"
            className="w-full rounded-[10px] border-2 border-border bg-paper px-4 py-2 text-base text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:max-w-[400px]"
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="request" className="font-semibold text-ink">
            Client’s request
          </label>
          <Button variant="ghost" onClick={() => fileInput.current?.click()}>
            Upload .txt
          </Button>
          <input ref={fileInput} type="file" accept=".txt,text/plain" className="hidden" onChange={readFile} aria-label="Upload a .txt file" tabIndex={-1} />
        </div>
        <textarea
          id="request"
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder="Paste the message from WhatsApp, email or a job post…"
          aria-describedby="request-count request-privacy"
          aria-invalid={tooLong}
          className="h-[200px] w-full resize-y rounded-[10px] border-2 border-border bg-paper p-4 text-request text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sample requests">
            <span className="text-small text-muted">Try a sample:</span>
            {SAMPLES.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => onText(s.text)}
                className="rounded-pill border border-missing-border px-3 py-[5px] text-small text-ink hover:bg-surface-sunken"
              >
                {s.name}
              </button>
            ))}
          </div>
          <p id="request-count" className={`text-small ${tooLong ? "font-medium text-new-scope-fg" : "text-muted"}`}>
            {text.length.toLocaleString("en-IN")} / {MAX_REQUEST_CHARS.toLocaleString("en-IN")}
            <span className="sr-only"> characters</span>
          </p>
        </div>

        {tooLong && <Banner tone="error" title={`Keep the request under ${MAX_REQUEST_CHARS.toLocaleString("en-IN")} characters.`} />}
        {fileError && <Banner tone="error" title={fileError} />}
        {error && <Banner tone="error" title={error}>Your text is still here.</Banner>}
        {loading && (
          <Banner tone="loading" title="Reading the request and checking every quote…">
            {slow && "Still working. If the AI service is busy, ScopeLock waits and retries. Your request is not lost."}
          </Banner>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id="request-privacy" className="flex items-center gap-2 text-small text-muted">
            <Image src="/icons/lock.svg" alt="" width={16} height={16} unoptimized />
            Emails and phone numbers are masked before analysis
          </p>
          <div className="flex flex-wrap gap-3">
            {onBackToReview && (
              <Button variant="secondary" onClick={onBackToReview} disabled={loading}>
                Back to review
              </Button>
            )}
            <Button type="submit" disabled={empty || tooLong || loading}>
              {loading ? "Marking up…" : "Mark up request"}
            </Button>
          </div>
        </div>
      </form>

      <ol className="grid gap-4 sm:grid-cols-3">
        {HOW.map(([title, body]) => (
          <li key={title} className="flex flex-col gap-2 border-t-3 border-accent pt-4">
            <h2 className="font-display text-h2 font-medium whitespace-pre text-ink">{title}</h2>
            <p className="text-small text-body">{body}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
