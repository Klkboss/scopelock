import { describe, expect, it } from "vitest";
import { maskContacts } from "../src/lib/mask";
import { verifyQuote } from "../src/lib/quote";
import { budgetRules, countRules, deadlineRules } from "../src/lib/rules";
import { findVagueTerms } from "../src/lib/vague";
import { detectProjectType } from "../src/lib/dimensions";
import { REQUESTS } from "./fixtures";

describe("maskContacts", () => {
  it("masks emails and phone numbers", () => {
    const r = maskContacts(REQUESTS.gymApp);
    expect(r.emails).toBe(1);
    expect(r.phones).toBe(1);
    expect(r.text).toContain("Contact [email] or [phone].");
    expect(r.text).not.toContain("rahul@");
  });

  it("leaves dates and amounts alone", () => {
    const r = maskContacts("Deliver by 25/12/2026, budget ₹60,000, call 2026-12-25.");
    expect(r.phones).toBe(0);
    expect(r.text).toContain("25/12/2026");
    expect(r.text).toContain("₹60,000");
  });
});

describe("findVagueTerms", () => {
  it("finds English and Hinglish terms as whole words", () => {
    const terms = findVagueTerms(REQUESTS.bakery).map((m) => m.text.toLowerCase());
    expect(terms).toEqual(["modern", "premium", "asap"]);
    const hinglish = findVagueTerms(REQUESTS.hinglishReels).map((m) => m.text.toLowerCase());
    expect(hinglish).toContain("jaldi se");
    expect(hinglish).not.toContain("jaldi");
  });

  it("does not match inside other words", () => {
    expect(findVagueTerms("The breakfast menu, a classic layout")).toEqual([]);
  });

  it("returns spans that point at the term", () => {
    for (const m of findVagueTerms(REQUESTS.bakery)) {
      expect(REQUESTS.bakery.slice(m.span.start, m.span.end)).toBe(m.text);
    }
  });
});

describe("verifyQuote", () => {
  const src = REQUESTS.bakery;

  it("accepts exact quotes, ignoring case, curly quotes and spacing", () => {
    const r = verifyQuote(src, "“Home,  menu and a contact page”");
    expect(r.status).toBe("exact");
    expect(r.quote).toBe("home, menu and a contact page");
    expect(src.slice(r.span!.start, r.span!.end)).toBe(r.quote);
  });

  it("snaps a slightly wrong quote to the source's own words", () => {
    const r = verifyQuote(src, "home, menu and contact page");
    expect(r.status).toBe("snapped");
    expect(r.quote).toBe("home, menu and a contact page");
  });

  it("rejects quotes that are not in the source", () => {
    expect(verifyQuote(src, "online ordering with payments").status).toBe("not_found");
    expect(verifyQuote(src, null).status).toBe("not_found");
    expect(verifyQuote(src, "").status).toBe("not_found");
  });
});

describe("rules", () => {
  it("treats approximate budgets as unclear and exact ones as confirmed", () => {
    const [approx] = budgetRules(REQUESTS.bakery);
    expect(approx.label).toBe("unclear");
    expect(approx.quote).toBe("around 15k");
    const [exact] = budgetRules(REQUESTS.gymApp);
    expect(exact.label).toBe("confirmed");
    expect(exact.quote).toBe("₹60,000");
    const [rs] = budgetRules(REQUESTS.logo);
    expect(rs.quote).toBe("5000 rs");
  });

  it("does not read follower counts as budgets", () => {
    expect(budgetRules(REQUESTS.socialFollowers)).toEqual([]);
  });

  it("finds dates and counts", () => {
    expect(deadlineRules(REQUESTS.gymApp).map((f) => f.quote)).toEqual(["15 March 2027"]);
    expect(deadlineRules("Can you finish within 2 weeks?")[0].quote).toBe("within 2 weeks");
    const counts = countRules(REQUESTS.gymApp).map((f) => [f.dimension, f.quote]);
    expect(counts).toEqual([
      ["deliverables", "4 screens"],
      ["revisions", "2 rounds of revisions"],
    ]);
  });
});

describe("detectProjectType", () => {
  it("recognises common project types", () => {
    expect(detectProjectType(REQUESTS.bakery).type).toBe("website");
    expect(detectProjectType(REQUESTS.gymApp).type).toBe("app");
    expect(detectProjectType(REQUESTS.logo).type).toBe("branding");
    expect(detectProjectType(REQUESTS.hinglishReels).type).toBe("video");
  });
});

describe("revision counts", () => {
  it("reads common ways of writing revision rounds", () => {
    const quotes = (t: string) => countRules(t).filter((f) => f.dimension === "revisions").map((f) => f.quote);
    expect(quotes("One round of edits included.")).toEqual(["One round of edits"]);
    expect(quotes("Fixed price with 2 revision rounds.")).toEqual(["2 revision rounds"]);
    expect(quotes("3 revisions")).toEqual(["3 revisions"]);
  });
});
