# Course Assistant

An Airtribe chat bot that turns visitors into sales leads, raises support tickets for enrolled learners, and re-engages past visitors with outbound nudges. A simple chat UI, an admin view, and a per-message debug panel.

**Live demo:** _add Vercel URL_

> **Before you try it, read [Limitations](#limitations).** The bot runs on Gemini's **free tier**: the main model allows about 20 requests a day, and free models are sometimes overloaded, so replies can be slow or ask you to resend. This is a limit of the API key, not of the code.

**Contents:** [Stack](#stack) · [Design](#design-the-llm-understands-the-code-decides) · [Setup](#setup) · [Failure handling](#failure-handling) · [Debuggability & traceability](#debuggability--traceability) · [Data model](#data-model) · [How I used AI coding agents](#how-i-used-ai-coding-agents) · [Limitations](#limitations)

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router), React 19, Tailwind 4: UI and API routes in one app |
| Database | PostgreSQL (local or Neon), raw SQL via `pg` |
| LLM | Gemini `gemini-3.5-flash`, falling back to `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite`; JSON-schema output. Claude or OpenAI keys also work (see [Setup](#setup)) |
| Validation | Zod for every LLM response and API request |
| Logging | pino (structured JSON) + a `bot_decisions` table |
| Tests | Vitest (120 unit tests for the rules) |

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

## Setup

**You need:** Node.js 20 or newer, a PostgreSQL database (local, or a free [Neon](https://neon.tech) project), and an LLM API key (Gemini is free at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)).

Run every command below from the project's root folder (`course-assistant/`, the one with `package.json`).

**1. Get the code**

```bash
git clone https://github.com/utkarshpratap0912/course-assistant.git
cd course-assistant
```

**2. Install dependencies**

```bash
npm install --legacy-peer-deps
```

`--legacy-peer-deps` is needed because of a version-range conflict between vitest 5 and `@types/node`. It is harmless.

**3. Create your environment file**

```bash
cp .env.example .env.local
```

Open `.env.local` and fill in:

- `DATABASE_URL`: your Postgres connection string.
  - Local: create the database first with `createdb airtribe_chatbot`, then use `postgresql://postgres:yourpassword@localhost:5432/airtribe_chatbot`. URL-encode special characters in the password (e.g. `@` → `%40`).
  - Neon: paste the connection string from the Neon dashboard.
- One LLM key:
  - `GEMINI_API_KEY`: the default, used by everything tested so far.
  - Or `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`: the bot uses whichever key is set. With more than one key, `LLM_PROVIDER=gemini|anthropic|openai` chooses.

`.env.local` is git-ignored, so your keys never get committed.

**4. Create the tables and sample data**

```bash
npm run db:setup
```

This creates the tables, loads the program catalog, and seeds sample contacts: learners **Priya**, **Rahul** and **Ananya**, and visitors **Riya**, **Karan**, **Sneha** and **Amit**. It is safe to re-run. `npm run db:reset` wipes everything and starts over.

**5. Start the app**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the chat. The **Admin dashboard** link at the top leads to Leads, Tickets and Outbound nudges. Server logs appear in this terminal. After changing `.env.local`, stop the server (Ctrl+C) and start it again.

**6. Run the tests (optional)**

```bash
npm test
```

Runs the unit tests for the rules engine. They need no database or API key.

**Deploy (Vercel + Neon):** import the repo in Vercel, set `DATABASE_URL` (Neon pooled) and `GEMINI_API_KEY` as environment variables, and run `npm run db:setup` once against Neon.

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

## How I used AI coding agents

<!-- Edit this section in your own words. -->
- **Planning:** read the assignment brief, came up with a stack list and architecture. Validated with Claude Code with it's take on the stack, architecture and data model before any code was written. Decisions included raw SQL over an ORM, Gemini on the free tier, and Zod as the "Pydantic" for structured LLM output.
- **Building:** a first agent (Claude Sonnet) was used to assist in building the end-to-end skeleton and an API-level test script. That test run surfaced real issues: a deprecated model name, and Gemini emitting `undefined`/`null` that broke validation.
- **Reviewing:** a second agent (Claude Opus) was used to review the code against the brief and found some short-comings such as LLM taking decisions which could be deterministically decided by the code. Later, such scenarios were taken care by making the code pieces more deterministic in nature.
- **Steering the fix:** Along with carrying out manual test runs my self, I aslo asked claude code to carry out tests on it's own to cover edge case scenarios.

## Limitations

**LLM (read before testing):**
- **Free-tier quota:** Gemini 3.5 Flash allows about **20 requests a day**. A normal message uses 1 request, a program question up to 4. After that the bot switches to the Flash-Lite models until the quota resets.
- **Free-tier overload:** free models are sometimes overloaded (HTTP 503). Replies can then take 5–20 seconds, or the bot asks you to send the message again. Just resend.
- **Speed:** about 3–4 s per message on Flash (1–2 s on Flash-Lite); program questions take longer because the answer is checked before it's sent.
- **The fix is the key, not the code:** a paid Gemini key/ or a paid OpenAI/Anthropic key removes these limits. Only the key changes, plus the price in `lib/bot/pricing.ts` for cost tracking.
  - *PS:* the end-to-end flow has been tested only with Gemini so far. The code also supports OpenAI and Anthropic keys (set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` instead), but due to the lack of an actual OpenAI or Anthropic key, no end-to-end test has been run with them.

**Other:**
- The admin view has no login (out of scope).
- Ticket status (resolve/close) can't be changed from the UI. Deliberately kept like this to emphasise more on the chatbot functionalities.
