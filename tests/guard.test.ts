import { describe, expect, it } from "vitest";
import { draftReply, guardMessage, reconcileVerdict } from "../src/lib/guard";
import type { BriefField } from "../src/lib/types";
import { fakeSleep, httpError, json, scriptedLlm } from "./helpers";

const brief: BriefField[] = [
  { dimension: "deliverables", title: "Deliverables", value: "Three pages: Home, Menu, Contact", status: "confirmed", evidence: ["home, menu and a contact page"] },
  { dimension: "features", title: "Features", value: "To be confirmed", status: "to_be_confirmed", evidence: [] },
  { dimension: "integrations", title: "Integrations and data", value: "To be confirmed", status: "to_be_confirmed", evidence: [] },
  { dimension: "deadline", title: "Deadline", value: "To be confirmed", status: "to_be_confirmed", evidence: [] },
];

const message = "Looks great! Can you also add a blog and online ordering? We need it live by Friday.";

describe("reconcileVerdict", () => {
  it("only allows 'agreed' for confirmed fields", () => {
    expect(reconcileVerdict("agreed", "confirmed").verdict).toBe("agreed");
    expect(reconcileVerdict("agreed", "to_be_confirmed").verdict).toBe("decision_needed");
    expect(reconcileVerdict("agreed", undefined).verdict).toBe("review");
  });

  it("matches new work to whether the field was open or confirmed", () => {
    expect(reconcileVerdict("new_scope", "to_be_confirmed").verdict).toBe("decision_needed");
    expect(reconcileVerdict("decision_needed", "confirmed").verdict).toBe("new_scope");
    expect(reconcileVerdict("changes", "to_be_confirmed").verdict).toBe("clarifies");
    expect(reconcileVerdict("clarifies", "confirmed").verdict).toBe("review");
  });
});

describe("guardMessage with the model", () => {
  it("classifies the deck's example and drafts a reply", async () => {
    const llm = scriptedLlm([
      json({
        asks: [
          { ask: "Add a blog", quote: "add a blog", dimension: "deliverables", verdict: "new_scope", reason: "Not one of the three pages." },
          { ask: "Online ordering", quote: "online ordering", dimension: "integrations", verdict: "new_scope", reason: "Never discussed." },
          { ask: "Go live by Friday", quote: "We need it live by Friday", dimension: "deadline", verdict: "clarifies", reason: "Deadline was open." },
          { ask: "Make it free", quote: "make it free of charge", dimension: "budget", verdict: "agreed", reason: "" },
        ],
      }),
    ]);
    const r = await guardMessage({ projectType: "website", brief, message }, { llm });
    expect(r.asks.map((a) => a.verdict)).toEqual(["new_scope", "decision_needed", "clarifies", "review"]);
    for (const a of r.asks) {
      if (a.quote) expect(r.maskedMessage.slice(a.span!.start, a.span!.end)).toBe(a.quote);
    }
    expect(r.asks[3].quote).toBeNull();
    expect(r.suggestedUpdates).toEqual([{ dimension: "deadline", quote: "We need it live by Friday", askId: "a3" }]);
    expect(r.replyDraft).toContain("Add a blog: this wasn’t part of the agreed scope");
    expect(r.replyDraft).toContain("Online ordering: we hadn’t decided this yet");
    expect(r.replyDraft).not.toContain("free");
    expect(r.ai).toEqual({ attempts: 1, rateLimited: false, model: "fake-model" });
  });

  it("reports a rate-limited call that a retry got past", async () => {
    const llm = scriptedLlm([httpError(429), json({ asks: [] })]);
    const r = await guardMessage({ projectType: "website", brief, message }, { llm, sleep: fakeSleep() });
    expect(r.mode).toBe("model+rules");
    expect(r.ai).toEqual({ attempts: 2, rateLimited: true, model: "fake-model" });
  });
});

describe("guardMessage in rules-only mode", () => {
  it("flags request sentences for review and spots an open deadline being settled", async () => {
    const r = await guardMessage({ projectType: "website", brief, message }, { llm: null });
    expect(r.mode).toBe("rules-only");
    expect(r.ai).toEqual({ attempts: 0, rateLimited: false, model: null });
    expect(r.asks.map((a) => a.quote)).toEqual(["Can you also add a blog and online ordering?", "We need it live by Friday."]);
    expect(r.asks[0].verdict).toBe("review");
    expect(r.asks[1]).toMatchObject({ dimension: "deadline", verdict: "clarifies" });
  });

  it("drafts no reply when everything needs review", () => {
    expect(draftReply([])).toBe("");
  });
});
