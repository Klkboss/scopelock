# ScopeLock

Turn a vague client request into an honest brief, then keep the project inside it.

ScopeLock is Team NOVA’s entry for the BriefReady problem statement. Paste one client request and get:

- every point labelled **Confirmed**, **Unclear** or **Missing**, with the client’s own words quoted for Confirmed and Unclear points
- an editable brief and checklist that use confirmed details only; everything else reads **To be confirmed**
- 5–7 prioritised questions to send to the client
- a **scope guard**: once the brief is agreed, paste a later client message to see what is already agreed, what settles an open item, and what is new work that needs a quote

## How it works

```
request ─► mask emails/phones ─► rule checks (vague words, dates, budgets, counts, project type)
                               └► Adaption model ─► JSON ─► schema check (zod) ─► quote check
                                        │ (one retry with the error; rules-only if it still fails)
findings = model findings with verified quotes + rule findings + checklist gaps (12 dimensions)
          ─► questions, brief, checklist (built in code from the findings)
```

Trust rules, enforced in code rather than in the prompt:

1. **No quote, no Confirmed.** Every quote is checked against the request (`src/lib/quote.ts`). Small misquotes are snapped to the request’s exact words with `fastest-levenshtein`; anything else is not treated as stated.
2. **The checklist decides what is Missing.** Each project type (website, app, branding, video, writing, other) lists the decisions it needs across 12 brief dimensions (`src/lib/dimensions.ts`).
3. **Vague words can’t be Confirmed.** A confirmed point containing “modern”, “ASAP”, “jaldi se” and similar terms becomes Unclear (`src/lib/vague.ts`).
4. **Rules run even if the AI fails.** Without a key, or when the AI step still fails after its retries (see Reliability), the rule checks still produce a partial brief, and the response says so (`mode: "rules-only"`).
5. **Scope-guard verdicts are checked against the brief.** “Agreed” needs a confirmed field; new work on an open field becomes “Decision needed” (`src/lib/guard.ts`).

## Run it

Requires Node.js 20 or later.

```bash
npm install
cp .env.example .env.local      # then add your Adaption key
npm run models                  # lists model ids your key can use; put one in ADAPTION_MODEL
npm run dev                     # http://localhost:3000
npm test                        # unit tests (no network, no key needed)
npx playwright install chromium # once, for the end-to-end tests
npm run test:e2e                # Playwright tests and axe checks (builds the app; the API is mocked)
```

Without `ADAPTION_API_KEY` and `ADAPTION_MODEL` the app runs in rules-only mode.

## Evaluation

```bash
npm run eval                               # with the Adaption model from .env.local
npm run eval -- --rules                    # rule checks only, no network
npm run eval -- --file eval/heldout.json   # the held-out set (see eval/LABELLING.md)
npm run eval:guard                         # scope-guard cases (add -- --rules for rules only)
npm run eval:guard -- --file eval/guard-heldout.json   # held-out guard cases
```

Both eval scripts accept `--delay <ms>` to pause between cases. If a case still falls back because the AI service is rate limited, the script pauses 30 s and runs that case again (up to 3 times), so the scores measure the model rather than the rate limit. `casesRerunAfterRateLimit` in the summary says how often that happened.

`eval/requests.json` holds hand-labelled requests: for each one, the status a careful reviewer gives each brief dimension. The script reports:

| Metric | Meaning | Target |
|---|---|---|
| `unquotedFindings` | Confirmed or Unclear findings whose quote is not in the request | 0 |
| `falseConfirmed` | Dimensions marked Confirmed that a reviewer marked Unclear or Missing | 0 |
| `dimensionAgreement` | Share of dimension statuses that match the reviewer | as high as possible |
| `projectTypeAccuracy` | Correct project type | |
| `aiFallbacks` | Requests where the AI step failed and rules took over | 0 |

Results are saved to `eval/results-<mode>.json`. On the 12 synthetic requests (62 labelled dimensions):

| Mode | Unquoted | False Confirmed | Agreement | Project type | AI fallbacks | Median latency |
|---|---|---|---|---|---|---|
| Rule checks only | 0 | 0 | 74.2% | 100% | n/a | ~1 ms |
| `qwen4-35b-a3b` + rules | 0 | 0 | 98.4% | 100% | 0 | ~2.9 s |

The rules miss details the client states in words (for example a list of pages); the model fills them in. Two full model runs at temperature 0 gave identical per-dimension results. The one remaining mismatch is finance-blogs’ deadline: ScopeLock flags “the rest weekly after that” as Unclear (no final date), where the reviewer marked it Confirmed. Prompt rules were tuned on these same 12 requests, so treat 98.4% as an upper bound until a held-out set is labelled.

**Held-out set.** `eval/heldout.json` is for real job posts, labelled by hand by following `eval/LABELLING.md` and never used for tuning. It is empty until we add posts.

**Scope guard.** `eval/guard-cases.json` holds 20 hand-labelled cases. Each one is a locked brief, one later client message and the expected verdict for each ask (22 asks across all five verdicts, including a prompt-injection attempt, plus two small-talk messages that should produce no asks). `npm run eval:guard` reports `unquotedAsks` (target 0), `verdictAccuracy` (also without cases marked `tuned`), `newScopeRecall` and `paidWorkCaught` (new_scope or decision_needed caught as either; both target 80%+) and `spuriousAsks`, and saves `eval/results-guard-<mode>.json`. Rule mode flags requests for review instead of judging them, so it scores 4.5% here by design.

| Mode | Unquoted asks | Verdict accuracy | Without tuned cases | New-scope recall | Paid work caught | Spurious asks | AI fallbacks | Median latency |
|---|---|---|---|---|---|---|---|---|
| Rule checks only | 0 | 4.5% | 0.0% | 0% | 0% | 0 | n/a | ~1 ms |
| `qwen4-35b-a3b` + rules | 0 | 100% | 100% | 100% | 100% | 0 | 0 | ~0.8 s |

Three model runs at temperature 0 gave the same asks and verdicts, and the code's verdict checks never had to correct the model. **Caveat:** the 20 cases were written by the team alongside the guard prompt, and one case (`tuned`) directly shaped it, so expect lower numbers on new messages. Held-out results (`eval/guard-heldout.json`, written blind as described in `eval/LABELLING.md`) are pending.

### Model choice

We tried five of the models our key can use. Agreement is `dimensionAgreement` on the 12 requests above. For each model, we used the full eval where we ran one, and a single test request (the bakery request) otherwise.

| Model | Agreement | Median latency | JSON behaviour | Verdict |
|---|---|---|---|---|
| `qwen4-35b-a3b` | 96.8% before prompt changes, 98.4% after | 2.9 s (full eval) | Clean JSON, accepts `response_format`, about 300 reasoning tokens per request | **Chosen**: most accurate and fastest |
| `gemma-4-31b-it` | 95.2% (prompt before changes) | 5.2 s (full eval) | Valid JSON, accepts `response_format`; wraps replies in code fences without it | Runner-up: slower and less accurate ([results](eval/results-model-gemma-4-31b-it.json)) |
| `gemma-4-26b-a4b-it` | not measured | ~2.7 s (one request) | Valid JSON, accepts `response_format`; wraps replies in code fences without it | Not run on the full eval; a possible fast fallback |
| `glm-5.3-flash` | not measured | 13–20 s (one request) | Valid JSON after 800–1,000 reasoning tokens | Too slow for an interactive tool |
| `deepseek-v4.1-flash-1017` | not measured | ~11 s (one request) | With `response_format` it used the whole 2,500-token budget on reasoning and returned an empty reply; without it, valid JSON | Rejected: slow, and fails with JSON mode |

## API

| Route | Body | Returns |
|---|---|---|
| `POST /api/analyze` | `{ "text": "<request, max 6000 chars>" }` | `Analysis` (see `src/lib/types.ts`) |
| `POST /api/guard` | `{ "projectType", "brief": BriefField[], "message": "<max 3000 chars>" }` | `GuardResult` |
| `GET /api/health` | | whether the AI step is configured |

## UI

One page, three steps, all state in React (nothing is stored on the server). Design source: the team's Figma file (tokens, components, three screens and a UI-states frame).

1. **Paste request.** Give the project an optional name (used as the page title, otherwise the project type), then paste or upload a `.txt` (PDF and Word are a later improvement), or try one of three samples. A counter enforces the 6,000-character limit before anything is sent. If you come back here after relabelling, editing or adding findings, marking up again asks first (an accessible dialog), and “Back to review” returns without losing anything.
2. **Review.** The masked request with each Confirmed (blue) or Unclear (amber) quote marked; overlapping quotes are split into separate pieces. Clicking a finding highlights its words and clicking the words selects the finding. Filter by label, relabel or edit any finding inline (“Edited by you”), or add what the client said on a call (“From a call”). The brief, checklist and questions are rebuilt in the browser with `buildBrief`, `buildChecklist` and `buildQuestions` from `src/lib/analyze.ts`. Copy the brief as Markdown and the questions as a numbered list or a WhatsApp message. “How this was checked” shows the project type, mode, model, AI calls and every warning.
3. **Scope guard.** Lock the brief, paste a later client message and check it. Each ask shows its verdict, the client's words and the reason. A suggested update can be applied (the brief's version goes up) or ignored. The reply draft is editable and copyable; ScopeLock never sends messages.

Rules-only mode, warnings, rate limiting and HTTP 400/429 errors are always shown, never hidden. Labels and verdicts always show their word, not colour alone; everything works from the keyboard, and results are announced to screen readers. The end-to-end tests run axe (`@axe-core/playwright`) on all three screens and the dialog, and fail on any serious or critical issue. Three columns at 1280 px and wider, stacked below.

## Privacy and security

- Emails and phone numbers are masked before anything is sent to the model, and the UI shows the masked text.
- Nothing is stored on the server. Request text is never logged; errors log only their type.
- The API key stays on the server (`ADAPTION_API_KEY`, never `NEXT_PUBLIC_`).
- Inputs are size-capped and requests are rate-limited per IP.
- The request is passed to the model as data between markers, and the prompt tells the model to ignore instructions inside it. Code still rejects any claim without a verified quote.

## Reliability

- **Rate limits.** On HTTP 429 or 503 from the AI service, ScopeLock waits and retries up to twice: it follows the service's `Retry-After` header when one is sent (capped at 8 s), and otherwise waits 2 s, then 5 s. Other server errors and timeouts get one immediate retry; other 4xx errors (such as a bad key) are not retried. An unusable reply gets one retry with the validation error.
- **Time budget.** The AI step for one request, waits included, stays within 45 s (the routes allow 60 s): each call's timeout is cut to the time left, and no retry starts with less than 5 s remaining.
- **Fallback.** If the model still can't be used, the rule checks produce the result (`mode: "rules-only"`). After rate limiting, the warning says the AI service is busy, so the user knows to try again shortly. Every trust rule above still applies in that mode.
- **What happened, per response.** Every `Analysis` and `GuardResult` carries `ai: { attempts, rateLimited, model }`: how many calls were made to the AI service, whether any was rate limited (even if a retry then worked), and the model id (never the key). The UI can use `rateLimited` to say the AI was busy, and the eval scripts print `attempts` for each case.

## Project structure

```
src/lib/        analysis engine (Kushagra)
  types.ts        shared types and API schemas
  dimensions.ts   12 brief dimensions, project types, questions
  mask.ts         contact masking
  vague.ts        vague-term lexicon (English and Hinglish)
  rules.ts        date, budget and count extraction
  quote.ts        quote verification
  llm.ts          Adaption client (OpenAI-compatible chat completions)
  prompts.ts      model prompts
  analyze.ts      the analysis pipeline, questions, brief, checklist
  guard.ts        scope guard and reply draft
src/app/api/    route handlers
src/app/        page.tsx (the three-step UI and its state), layout.tsx (fonts), globals.css (Figma tokens)
src/components/ UI (Uday)
  AppHeader, Button (and CopyButton), Label, Verdict, Banner (and ResultBanners), ConfirmDialog,
  FindingRow, BriefField, GuardAskRow, PasteScreen, ReviewScreen, GuardScreen
src/ui/         UI helpers: API client, quote highlighting, copy formats, sample requests
public/icons/   icons exported from Figma
tests/          Vitest tests and sample requests
e2e/            Playwright tests with the API mocked (playwright.config.ts)
scripts/        eval.ts, eval-guard.ts, list-models.mjs, common.ts (env loading, flags, eval reruns)
eval/           labelled sets, labelling guide and saved results
```

## Team

- **Kushagra Chauhan**: AI pipeline, rule engine, quote verification, scope guard, evaluation
- **Uday Chahal**: product, frontend and UX (review interface, editing, export, accessibility, deployment)

## Disclosures

- **Boilerplate:** created with `create-next-app` (Next.js, TypeScript, Tailwind CSS, ESLint). `AGENTS.md` is generated by Next.js.
- **Libraries:** Next.js, React, zod, fastest-levenshtein, Vitest, Playwright, axe-core (via @axe-core/playwright), server-only. Fonts: Inter and Space Grotesk via `next/font`. See `package.json`.
- **AI model:** Adaption’s hosted models through their OpenAI-compatible API (we use `qwen4-35b-a3b`), used at runtime for extraction and the scope guard.
- **AI assistance:** parts of this code were written with help from Claude (Anthropic), then reviewed, tested and committed by the team.
- **Reused work:** none. All code was written during this event’s build window. Sample requests in `tests/fixtures.ts` were written for this project.
