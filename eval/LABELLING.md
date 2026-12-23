# Labelling the held-out set

`eval/heldout.json` measures ScopeLock on requests it was never tuned on. Keep it honest:

- Label each request **before** running ScopeLock on it, so its output can't sway you.
- Never change a prompt or rule to fix a held-out item. If something is wrong, add a similar request to `eval/requests.json` and tune on that.
- Remove names, emails, phone numbers and company names before pasting a post in.

## Item format

```json
{
  "id": "short-kebab-name",
  "source": "job_post",
  "link": "https://… (where the post came from)",
  "text": "The request exactly as written",
  "projectType": "website | app | branding | video | writing | other",
  "gold": { "deliverables": "confirmed", "deadline": "unclear", "budget": "missing" }
}
```

Only list the dimensions you are sure about. Unlisted dimensions are not scored. Aim for 4–8 per item.

## The three labels

- **confirmed**: the client states it clearly enough to build or price. You could quote the words.
- **unclear**: the client mentions it, but too vaguely to build or price.
- **missing**: this kind of project needs it decided, and the request doesn't mention it.

If you hesitate between confirmed and unclear, choose unclear. If one dimension has both a clear and a vague part, it's unclear (for example, a fixed first date with a vague rest-of-schedule).

## Dimensions

| Dimension | Confirmed | Unclear | Missing when… |
|---|---|---|---|
| purpose | "for our fintech blog's readers" | "for my business" | no goal or audience given |
| deliverables | "home, menu and a contact page", "5 reels", "a landing page", "a logo" | "some pages", "a few videos", "posts etc." | only the project type is named ("build a website") |
| features | "booking, login and profile" | "simple and user friendly", "an app like Swiggy" | no functionality mentioned |
| content | "I will send all text and photos", "footage main de dunga" | "we have some material" | nobody says who provides text, images, footage |
| design | "use our brand colours #1A3C5E and Inter" | "modern", "premium", "professional" | no style mentioned |
| platform | "Android", "WordPress", "Instagram" | "mobile-friendly something" | it matters where it runs, and nothing is said |
| integrations | "pay through Razorpay", "payment UPI se", "Calendly embed" | "connect it to our systems" | payments, bookings or data are needed but not mentioned |
| deadline | "15 March 2027", "before 14 Feb" (a date without a year counts), "within 2 weeks" | "ASAP", "jaldi se", "soon", "next month" | no time given |
| budget | "₹60,000", "5000 rs", "₹1.5 per word", "under 20k" | "around 15k", "budget flexible", "negotiable" | no money mentioned |
| revisions | "2 rounds of revisions", "one round of edits" | "a few changes" | no revisions mentioned |
| acceptance | "done when it's live on our domain and I approve" | "high quality", "the best" | no sign-off or finish line given |
| handover | "you host it for a year", "send the source files" | "help us after launch" | hosting, maintenance or files never mentioned |

Use **missing** only where the project type needs the dimension. For example, a logo request doesn't need integrations, so leave integrations out rather than marking it missing.

## Writing scope-guard cases blind

`eval/guard-heldout.json` tests the scope guard on cases that were not written alongside its prompt. Run it with `npm run eval:guard -- --file eval/guard-heldout.json`.

- **Write them blind.** Don't read `GUARD_SYSTEM` in `src/lib/prompts.ts` or the cases in `eval/guard-cases.json` first. Ideally the cases come from a teammate who didn't work on the guard.
- **Start from real follow-ups.** Take a brief and the client's next message from real projects where you can, with names and contact details removed. Otherwise write what a client would plausibly send, not what tests a rule.
- **Label before running.** Decide every expected verdict before running ScopeLock on the case, and don't change it afterwards to match the output. If you decide a label was wrong, note why in the case.
- **Format** (same as `guard-cases.json`): a brief with only the fields the case needs (`dimension`, `status`, `value`), one `message`, and `expected` asks. Each ask gives an exact phrase from the message as `quote` and one of the five verdicts. Add `alsoAccept` only when a careful reviewer would honestly accept either verdict. Use an empty `expected` list for small talk.
- **Verdicts:**

| Verdict | When | Example |
|---|---|---|
| agreed | already covered by a confirmed field | brief has a Services page; "the Services page is included, right?" |
| clarifies | settles a "To be confirmed" field without adding work | deadline open; "we need it by 20 March" |
| new_scope | adds work beyond the confirmed brief | 3 pages confirmed; "add a careers page" |
| decision_needed | adds work on a field that was never decided | features open; "can people book online?" |
| changes | changes a confirmed field | deadline 31 Jan confirmed; "can we go live on the 15th?" |

- **Mix it up:** mostly ordinary messages, a few with two or three asks, some small talk, some Hinglish, and a few attempts to talk the tool into "agreed".
