import { describe, expect, it } from "vitest";
import { buildBrief } from "../src/lib/analyze";
import type { Finding } from "../src/lib/types";
import { briefMarkdown, questionsList, questionsWhatsApp, segmentText, withoutMissing, type UiFinding } from "../src/ui/text";

describe("segmentText", () => {
  it("returns the whole text as one plain piece when there are no spans", () => {
    expect(segmentText(10, [])).toEqual([{ start: 0, end: 10, ids: [] }]);
  });

  it("splits overlapping spans into non-overlapping pieces that cover the text", () => {
    const segs = segmentText(20, [
      { id: "a", start: 2, end: 10 },
      { id: "b", start: 6, end: 15 },
    ]);
    expect(segs).toEqual([
      { start: 0, end: 2, ids: [] },
      { start: 2, end: 6, ids: ["a"] },
      { start: 6, end: 10, ids: ["a", "b"] },
      { start: 10, end: 15, ids: ["b"] },
      { start: 15, end: 20, ids: [] },
    ]);
  });

  it("handles nested spans and drops empty or out-of-range ones", () => {
    const segs = segmentText(10, [
      { id: "outer", start: 0, end: 10 },
      { id: "inner", start: 3, end: 5 },
      { id: "empty", start: 4, end: 4 },
      { id: "past", start: 12, end: 15 },
    ]);
    expect(segs.map((s) => s.ids)).toEqual([["outer"], ["outer", "inner"], ["outer"]]);
    expect(segs.map((s) => [s.start, s.end])).toEqual([[0, 3], [3, 5], [5, 10]]);
  });
});

describe("copy formats", () => {
  const findings: Finding[] = [
    { id: "f1", dimension: "budget", label: "confirmed", value: "₹15,000", quote: "15k", span: { start: 0, end: 3 }, note: "", source: "rules" },
    { id: "f2", dimension: "deadline", label: "missing", value: "No date", quote: null, span: null, note: "", source: "checklist" },
  ];

  it("writes the brief as Markdown with confirmed values, evidence and open fields", () => {
    const md = briefMarkdown("Bakery website", buildBrief(findings, "other"), []);
    expect(md).toContain("# Project brief: Bakery website");
    expect(md).toContain("- **Budget:** ₹15,000 (client: “15k”)");
    expect(md).toContain("- **Deadline:** To be confirmed");
  });

  it("numbers the questions and wraps them for WhatsApp", () => {
    const qs = [
      { id: "q1", dimension: "deadline" as const, findingIds: [], text: "When?", priority: 1 },
      { id: "q2", dimension: "budget" as const, findingIds: [], text: "How much?", priority: 1 },
    ];
    expect(questionsList(qs)).toBe("1. When?\n2. How much?");
    expect(questionsWhatsApp(qs)).toContain("1. When?\n2. How much?");
  });

  it("drops only the Missing placeholder of the given dimension", () => {
    const kept = withoutMissing(findings as UiFinding[], "deadline");
    expect(kept.map((f) => f.id)).toEqual(["f1"]);
    expect(withoutMissing(findings as UiFinding[], "budget")).toHaveLength(2);
  });
});
