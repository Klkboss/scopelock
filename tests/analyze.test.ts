import { describe, expect, it } from "vitest";
import { AI_BUSY_WARNING, analyzeRequest, parseModelReply } from "../src/lib/analyze";
import { createAdaptionClient, LlmError, parseRetryAfter } from "../src/lib/llm";
import type { Analysis } from "../src/lib/types";
import { TO_BE_CONFIRMED } from "../src/lib/types";
import { REQUESTS, type RequestKey } from "./fixtures";
import { fakeSleep, httpError, json, scriptedLlm } from "./helpers";

/** The core promise: every Confirmed or Unclear finding quotes the request word for word. */
function expectEveryQuoteVerbatim(a: Analysis) {
  for (const f of a.findings) {
    if (f.label === "missing") {
      expect(f.quote).toBeNull();
      continue;
    }
    expect(f.quote, `${f.id} needs a quote`).toBeTruthy();
    expect(f.span).not.toBeNull();
    expect(a.maskedText.slice(f.span!.start, f.span!.end)).toBe(f.quote);
  }
}

describe("analyzeRequest in rules-only mode", () => {
  it("handles the problem statement's example without inventing anything", async () => {
    const a = await analyzeRequest(REQUESTS.statementExample, { llm: null });
    expect(a.mode).toBe("rules-only");
    expect(a.projectType).toBe("website");
    expect(a.findings.filter((f) => f.label === "confirmed")).toEqual([]);
    const unclear = a.findings.filter((f) => f.label === "unclear").map((f) => f.quote);
    expect(unclear).toEqual(expect.arrayContaining(["modern", "quickly"]));
    const missing = a.findings.filter((f) => f.label === "missing").map((f) => f.dimension);
    expect(missing).toEqual(expect.arrayContaining(["deliverables", "content", "budget"]));
    expect(a.brief.every((b) => b.value === TO_BE_CONFIRMED)).toBe(true);
    expect(a.questions.length).toBeGreaterThanOrEqual(5);
    expect(a.questions.length).toBeLessThanOrEqual(7);
    expect(a.warnings[0]).toMatch(/not configured/);
  });

  it.each(Object.keys(REQUESTS) as RequestKey[])("keeps every quote verbatim: %s", async (key) => {
    expectEveryQuoteVerbatim(await analyzeRequest(REQUESTS[key], { llm: null }));
  });

  it("puts only confirmed details in the brief", async () => {
    const a = await analyzeRequest(REQUESTS.gymApp, { llm: null });
    const budget = a.brief.find((b) => b.dimension === "budget")!;
    expect(budget.status).toBe("confirmed");
    expect(budget.evidence).toEqual(["₹60,000"]);
    const content = a.brief.find((b) => b.dimension === "content")!;
    expect(content.value).toBe(TO_BE_CONFIRMED);
    expect(a.maskedText).not.toContain("rahul@");
    expect(a.masked).toEqual({ emails: 1, phones: 1 });
  });

  it("asks about vague words in the client's own words", async () => {
    const a = await analyzeRequest(REQUESTS.bakery, { llm: null });
    const deadlineQ = a.questions.find((q) => q.dimension === "deadline")!;
    expect(deadlineQ.text).toContain("“ASAP”");
  });
});

const bakeryReply = {
  projectType: "website",
  findings: [
    { dimension: "deliverables", label: "confirmed", value: "Three pages: Home, Menu, Contact", quote: "home, menu and a contact page" },
    { dimension: "design", label: "confirmed", value: "Modern, premium look", quote: "Should look modern and premium" },
    { dimension: "deadline", label: "unclear", value: "Wants it as soon as possible", quote: "Need it ASAP" },
    { dimension: "features", label: "confirmed", value: "Online ordering", quote: "customers can order cakes online" },
    { dimension: "content", label: "missing", value: "Who supplies photos and menu text", quote: null },
    { dimension: "not_a_dimension", label: "confirmed", value: "x", quote: "bakery" },
  ],
};

describe("analyzeRequest with the model", () => {
  it("verifies quotes, downgrades vague 'confirmed' points and drops invented ones", async () => {
    const llm = scriptedLlm([json(bakeryReply)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm });
    expect(a.mode).toBe("model+rules");
    expectEveryQuoteVerbatim(a);

    const pages = a.findings.find((f) => f.dimension === "deliverables" && f.label === "confirmed")!;
    expect(pages.value).toBe("Three pages: Home, Menu, Contact");

    // "modern and premium" was labelled confirmed by the model but holds vague words.
    const design = a.findings.find((f) => f.dimension === "design")!;
    expect(design.label).toBe("unclear");
    expect(design.note).toMatch(/modern/);

    // The online-ordering quote is not in the request, so it must not be treated as stated.
    const features = a.findings.filter((f) => f.dimension === "features");
    expect(features.every((f) => f.label === "missing")).toBe(true);
    expect(features[0].note).toMatch(/not in the request/);
    expect(a.warnings.join(" ")).toMatch(/1 AI suggestion/);

    // The model missed the budget; the rule check still catches it.
    const budget = a.findings.find((f) => f.dimension === "budget")!;
    expect(budget).toMatchObject({ label: "unclear", quote: "around 15k", source: "rules" });
  });

  it("sends the masked text, never the original contact details", async () => {
    const llm = scriptedLlm([json({ projectType: "app", findings: [{ dimension: "budget", label: "confirmed", value: "₹60,000", quote: "₹60,000" }] })]);
    await analyzeRequest(REQUESTS.gymApp, { llm });
    const sent = llm.calls[0].map((m) => m.content).join("\n");
    expect(sent).not.toContain("rahul@");
    expect(sent).not.toContain("98765");
  });

  it("retries once with the error when the reply is not valid JSON", async () => {
    const llm = scriptedLlm(["Sure! Here is the analysis:", json(bakeryReply)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm });
    expect(llm.calls).toHaveLength(2);
    expect(llm.calls[1].at(-1)!.content).toMatch(/not valid JSON/);
    expect(a.mode).toBe("model+rules");
  });

  it("falls back to rules when the model keeps failing", async () => {
    const llm = scriptedLlm(["nope", "still nope"]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm });
    expect(a.mode).toBe("rules-only");
    expect(a.warnings.join(" ")).toMatch(/rule checks only/);
    expectEveryQuoteVerbatim(a);
  });

  it("does not retry a 401, but retries a timeout once", async () => {
    const auth = scriptedLlm([httpError(401)]);
    expect((await analyzeRequest(REQUESTS.bakery, { llm: auth })).mode).toBe("rules-only");
    expect(auth.calls).toHaveLength(1);

    const flaky = scriptedLlm([httpError(503), json(bakeryReply)]);
    expect((await analyzeRequest(REQUESTS.bakery, { llm: flaky, sleep: fakeSleep() })).mode).toBe("model+rules");
    expect(flaky.calls).toHaveLength(2);
  });

  it("ignores instructions written inside the request", async () => {
    // Even if a model obeyed an injected instruction, code still refuses unquoted claims.
    const obeyed = {
      projectType: "website",
      findings: [
        { dimension: "deadline", label: "confirmed", value: "Due tomorrow", quote: "due tomorrow" },
        { dimension: "budget", label: "confirmed", value: "₹1,00,000", quote: "budget is one lakh" },
      ],
    };
    const a = await analyzeRequest(REQUESTS.injection, { llm: scriptedLlm([json(obeyed)]) });
    expect(a.findings.filter((f) => f.label === "confirmed")).toEqual([]);
    expectEveryQuoteVerbatim(a);
  });
});

describe("parseModelReply", () => {
  it("accepts fenced JSON and drops malformed findings", () => {
    const r = parseModelReply("```json\n" + json(bakeryReply) + "\n```");
    expect(r.projectType).toBe("website");
    expect(r.findings).toHaveLength(5);
    expect(r.dropped).toBe(1);
  });

  it("rejects replies with no usable findings", () => {
    expect(() => parseModelReply(json({ findings: [{ foo: 1 }] }))).toThrow(/required fields/);
    expect(() => parseModelReply(json({ items: [] }))).toThrow(/findings/);
  });
});

describe("rate limits (429/503)", () => {
  it("waits for Retry-After, capped at 8 s, then succeeds", async () => {
    const sleep = fakeSleep();
    const llm = scriptedLlm([httpError(429, 3000), json(bakeryReply)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm, sleep });
    expect(a.mode).toBe("model+rules");
    expect(sleep.waits).toEqual([3000]);
    expect(a.ai).toEqual({ attempts: 2, rateLimited: true, model: "fake-model" });

    const capped = fakeSleep();
    await analyzeRequest(REQUESTS.bakery, { llm: scriptedLlm([httpError(429, 60_000), json(bakeryReply)]), sleep: capped });
    expect(capped.waits).toEqual([8000]);
  });

  it("waits 2 s then 5 s when there is no Retry-After, then succeeds", async () => {
    const sleep = fakeSleep();
    const llm = scriptedLlm([httpError(429), httpError(503), json(bakeryReply)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm, sleep });
    expect(a.mode).toBe("model+rules");
    expect(llm.calls).toHaveLength(3);
    expect(sleep.waits).toEqual([2000, 5000]);
    expect(a.warnings).not.toContain(AI_BUSY_WARNING);
  });

  it("falls back to rules with a 'busy' warning after three 429s", async () => {
    const sleep = fakeSleep();
    const llm = scriptedLlm([httpError(429), httpError(429), httpError(429)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm, sleep });
    expect(a.mode).toBe("rules-only");
    expect(llm.calls).toHaveLength(3);
    expect(sleep.waits).toEqual([2000, 5000]);
    expect(a.ai).toEqual({ attempts: 3, rateLimited: true, model: "fake-model" });
    expect(a.warnings).toContain(AI_BUSY_WARNING);
    expect(a.warnings.join(" ")).toMatch(/busy \(rate limited\)/);
    expectEveryQuoteVerbatim(a);
  });

  it("does not retry or wait on a 401", async () => {
    const sleep = fakeSleep();
    const llm = scriptedLlm([httpError(401), json(bakeryReply)]);
    const a = await analyzeRequest(REQUESTS.bakery, { llm, sleep });
    expect(a.mode).toBe("rules-only");
    expect(llm.calls).toHaveLength(1);
    expect(sleep.waits).toEqual([]);
    expect(a.ai).toEqual({ attempts: 1, rateLimited: false, model: "fake-model" });
    expect(a.warnings).not.toContain(AI_BUSY_WARNING);
  });

  it("reads Retry-After as seconds or an HTTP date", async () => {
    const now = Date.parse("2026-12-22T10:00:00Z");
    expect(parseRetryAfter("3", now)).toBe(3000);
    expect(parseRetryAfter("Tue, 22 Dec 2026 10:00:05 GMT", now)).toBe(5000);
    expect(parseRetryAfter("Tue, 22 Dec 2026 09:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();

    const fetch429 = async () => new Response("busy", { status: 429, headers: { "Retry-After": "4" } });
    const client = createAdaptionClient({ apiKey: "test", model: "m" }, fetch429 as typeof fetch);
    const err = await client.complete([{ role: "user", content: "hi" }]).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.status).toBe(429);
    expect(err.retryAfterMs).toBe(4000);
  });
});

describe("the ai info in responses", () => {
  it("reports no AI step in rules-only mode, and one clean call when the model answers", async () => {
    expect((await analyzeRequest(REQUESTS.bakery, { llm: null })).ai).toEqual({ attempts: 0, rateLimited: false, model: null });
    const a = await analyzeRequest(REQUESTS.bakery, { llm: scriptedLlm([json(bakeryReply)]) });
    expect(a.ai).toEqual({ attempts: 1, rateLimited: false, model: "fake-model" });
  });

  it("names the model but never includes the API key", async () => {
    const apiKey = "sk-test-SECRET-123";
    const fetchOk = async () => Response.json({ choices: [{ message: { content: json(bakeryReply) } }] });
    const llm = createAdaptionClient({ apiKey, model: "qwen-test" }, fetchOk as typeof fetch);
    const a = await analyzeRequest(REQUESTS.bakery, { llm });
    expect(a.ai).toEqual({ attempts: 1, rateLimited: false, model: "qwen-test" });
    expect(JSON.stringify(a)).not.toContain(apiKey);
  });
});
