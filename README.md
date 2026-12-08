# Course Assistant

An Airtribe chat bot that turns visitors into sales leads, raises support tickets for enrolled learners, and re-engages past visitors with outbound nudges. A simple chat UI, an admin view, and a per-message debug panel.

**Live demo:** _add Vercel URL_

> **Before you try it, read [Limitations](#limitations).** The bot runs on Gemini's **free tier**: the main model allows about 20 requests a day, and free models are sometimes overloaded, so replies can be slow or ask you to resend. This is a limit of the API key, not of the code.

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router), React 19, Tailwind 4: UI and API routes in one app |
| Database | PostgreSQL (local or Neon), raw SQL via `pg` |
| LLM | Gemini `gemini-3.5-flash`, falling back to `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite`; JSON-schema output |
| Validation | Zod for every LLM response and API request |
| Logging | pino (structured JSON) + a `bot_decisions` table |
| Tests | Vitest (110 unit tests for the rules) |

## Design: the LLM understands, the code decides

```
message ─► load state ─► LLM: understand ─► code: decide ─► one DB transaction ─► reply
           (contact,      (intent, details,   (pure function,   (messages, contact,
            history,       status check,       unit-tested)      lead/ticket, log)
            tickets)       short reply)
```

- **LLM** (`lib/bot/understand.ts`): returns schema-checked JSON (intent, details in the message, issue summary and category, a short reply). It never decides what gets saved.
- **Code** (`lib/bot/decide.ts`): a pure function that applies the rules and chooses the reply. Anything that changes data (lead created, ticket raised, opted out) is confirmed with a code template, so the bot never claims something that didn't happen.

| Rule | How |
|---|---|
| Lead = name, phone, email, program, years, role | Missing fields computed from the contact record; details saved as they arrive, so nothing is asked twice (even after a nudge) |
| Validate email and phone | `lib/bot/fields.ts`; invalid values are re-asked, never saved |
| No duplicate leads / tickets | Code checks + `UNIQUE (contact_id, program)` + one open ticket per (conversation, category) |
| Vague issue → one question | `clarify_asked` flag; then the ticket is filed anyway |
| More context → same ticket | Updates the open ticket unless it's clearly a new issue |
| Ticket categories | Login, Access, Payment, Recording, Enrollment, Other (each defined in the prompt) |
| Who can be nudged, and with what | Active visitors only; never learners, leads, opted-out contacts, or someone with an unanswered nudge. The admin view shows each visitor's stage (`lib/nudge.ts`): someone who already said they're interested is nudged only for the details still missing, not asked again if they're interested |
| Edge cases | "Any update?" answered from the DB; "call me" = a lead; "maybe later" ≠ opt-out; "which course suits me?" asks background and goals, then recommends with a reason |

**Program questions** are answered from the `programs` table, never from the model's memory: answer from the summary → if not enough, from the full details → an independent check that the answer is complete and only uses that data. An answer that fails the check is never sent. Content comes from Airtribe's program pages (8 Dec 2026). Airtribe has no Data Analytics page, so that curriculum is modelled on Google's Data Analytics certificate, without fees or dates.

## Failure handling

- **LLM down, overloaded or out of quota:** 10s timeout, up to 3 attempts across the model list. A model out of daily quota is skipped until it resets. If every attempt fails, a polite "please send that again".
- **Unexpected LLM output:** schema-constrained and Zod-validated; a failure is handled like the case above.
- **Half-saved data:** each turn is one transaction; any error rolls everything back.
- **Races:** turns in a conversation are serialized with a row lock; database constraints stop duplicates.

## Debuggability & traceability

Every bot turn (including greetings and nudges) writes one **`bot_decisions`** row, shown in the chat's **Debug** panel:

| Question | Where to look |
|---|---|
| What did the user say, and what did the LLM understand? | `intent`, `extracted` (details, issue, status check) |
| What did the code decide, and why? | `action`, `action_reason`, `missing_fields`, `invalid_fields`, `state_before` |
| What exactly was sent to the LLM, and what came back? | `llm_prompt`, `llm_raw_response`, `model`, `llm_attempts`, `error` |
| How was a program question answered? | `retrieval`: every step's prompt, raw output, verdict, model, latency |
| Cost and speed | token counts, `cost_usd` (`lib/bot/pricing.ts`), `llm_latency_ms`, `total_latency_ms` |
| Which lead or ticket did it touch? | `lead_id`, `ticket_id` |

**Server logs** go to stdout through pino (`lib/logger.ts`): readable in the terminal running `npm run dev`, JSON in production (Vercel → Logs). They are not written to files in the repo. Every line from a chat turn carries the same `requestId` as its `bot_decisions` row, so a log line and the full decision can be matched. One turn (shortened):

```
INFO: LLM understood message   requestId: "8d82f872…", intent: "lead", attempts: 2, latencyMs: 2238
INFO: Turn complete            requestId: "8d82f872…", action: "collect_lead", totalMs: 2522
```

```sql
SELECT action, action_reason, invalid_fields, model, llm_attempts
FROM bot_decisions WHERE request_id = '8d82f872-b619-46e2-8601-ae4bc365c38c';
-- collect_lead | Invalid value for email; asking again | ["email"] | gemini-3.5-flash-lite | 2
```

## Data model

```
programs       name, title, summary, details, source            (contacts and leads reference it)
contacts       name, phone (unique, normalized), type visitor|learner, program/cohort,
               lead details collected so far, status active|not_interested|converted
conversations  contact, mode inbound|outbound, active_flow, clarify_asked
messages       conversation, role user|bot, content
leads          contact, program, the 6 details          UNIQUE (contact_id, program)
tickets        8-digit id, contact, conversation, category, summary, details, status
bot_decisions  one row per bot turn (above)
```

## Setup

```bash
npm install --legacy-peer-deps   # vitest 5 / @types/node peer-range conflict
cp .env.example .env.local       # set DATABASE_URL and GEMINI_API_KEY
npm run db:setup                 # tables, program catalog, seed contacts (db:reset to start over)
npm run dev                      # http://localhost:3000
npm test
```

Postgres: local (`createdb airtribe_chatbot`) or a free [Neon](https://neon.tech) project. Gemini key: free at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).

**Deploy (Vercel + Neon):** import the repo in Vercel, set `DATABASE_URL` (Neon pooled) and `GEMINI_API_KEY`, and run `npm run db:setup` once against Neon.

## Try it

Seeded: learners **Priya**, **Rahul**, **Ananya**; visitors **Riya**, **Karan**, **Sneha**, **Amit** (some with details on file).

1. **Lead:** *+ New Chat* → "Hi, I want to know about your PM course" → "yes" → a bad email, then a good one → your role. Check **Admin → Leads**.
2. **Ticket:** open Priya → "it's not working" → "I can't see yesterday's session recording" → "it was the Saturday session" (same ticket) → "any update?" → "also my EMI payment failed" (new ticket).
3. **Nudge:** **Admin → Outbound Nudges** → nudge Riya → reply "yes" (asks only what's missing). Nudge Karan → "not interested, don't message me" → he can't be nudged again.
4. **Debug** on any chat shows each decision. The mic button types by voice (browser speech API, Chrome/Edge/Safari).

## How I used AI coding agents

<!-- Edit this section in your own words. -->
- **Planning:** read the brief with Claude Code and agreed the stack, architecture and data model before any code was written. Decisions included raw SQL over an ORM, Gemini on the free tier, and Zod as the "Pydantic" for structured LLM output.
- **Building:** a first agent (Claude Sonnet) built the end-to-end skeleton and an API-level test script. That test run surfaced real issues: a deprecated model name, and Gemini emitting `undefined`/`null` that broke validation.
- **Reviewing:** a second agent (Claude Opus) reviewed the code against the brief and found that the LLM was making business decisions (creating leads and tickets) and the code only checked them afterwards. Details shared earlier also weren't stored, so "don't ask again" depended on luck. It also found edge-case bugs: "3 years" producing NaN in an integer column, unnormalized phones and programs creating duplicates, no LLM timeout, a misleading "ticket updated" reply when none existed, and `.env.example` being git-ignored.
- **Steering the fix:** I asked for the rules engine to become a pure, unit-tested function, with the database constraints as a second line of defence, and verified it end to end against the live LLM. That run caught two more issues that were then fixed: Gemini dropping optional schema fields, and a timeout misreported as a rate limit.

## Limitations

**LLM (read before testing):**
- **Free-tier quota:** Gemini 3.5 Flash allows about **20 requests a day**. A normal message uses 1 request, a program question up to 4. After that the bot switches to the Flash-Lite models until the quota resets.
- **Free-tier overload:** free models are sometimes overloaded (HTTP 503). Replies can then take 5–20 seconds, or the bot asks you to send the message again. Just resend.
- **Speed:** about 3–4 s per message on Flash (1–2 s on Flash-Lite); program questions take longer because the answer is checked before it's sent.
- **The fix is the key, not the code:** a paid Gemini key/ or a paid OpenAI/Anthropic key removes these limits. Only the key changes, plus the price in `lib/bot/pricing.ts` for cost tracking.

**Other:**
- The admin view has no login (out of scope).
- Ticket status (resolve/close) can't be changed from the UI. Deliberately kept like this to emphasise more on the chatbot functionalities.
