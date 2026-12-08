-- Airtribe Chatbot — database schema (idempotent)

-- The program catalog. `name` is the short key stored on contacts and leads.
-- The bot answers program questions from this table in two tiers: `summary`
-- first, and `details` only when the summary doesn't answer the question.
-- Rows are loaded by scripts/programs.sql.
CREATE TABLE IF NOT EXISTS programs (
  name       TEXT PRIMARY KEY,              -- e.g. 'Product Management'
  title      TEXT NOT NULL,                 -- official name, e.g. 'AI-First Product Management'
  summary    TEXT NOT NULL,                 -- a few sentences: who, how long, when, how much
  details    TEXT NOT NULL,                 -- everything we know: curriculum, schedule, fees, support
  url        TEXT,
  source     TEXT NOT NULL,                 -- where the content came from
  as_of      DATE NOT NULL,                 -- when it was collected
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A contact is identified by phone number, like a WhatsApp sender.
-- Lead details collected over chat are stored here as they arrive, so they are
-- never asked for twice, even across conversations (e.g. after a nudge).
CREATE TABLE IF NOT EXISTS contacts (
  id                 SERIAL PRIMARY KEY,
  name               TEXT NOT NULL,
  phone              TEXT NOT NULL UNIQUE,  -- normalized E.164, e.g. +919876543210
  type               TEXT NOT NULL DEFAULT 'visitor' CHECK (type IN ('visitor', 'learner')),
  enrolled_program   TEXT REFERENCES programs(name),
  cohort             TEXT,
  interested_program TEXT REFERENCES programs(name),
  email              TEXT,
  years_exp          NUMERIC(4,1) CHECK (years_exp >= 0 AND years_exp <= 60),
  occupation         TEXT,                  -- "current role", e.g. "Software Engineer at Acme"
  career_goal        TEXT,                  -- where they want to go next; used to recommend a program
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'not_interested', 'converted')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversations (
  id            SERIAL PRIMARY KEY,
  contact_id    INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  mode          TEXT NOT NULL DEFAULT 'inbound' CHECK (mode IN ('inbound', 'outbound')),
  active_flow   TEXT CHECK (active_flow IN ('lead', 'ticket')),   -- which flow the bot is in the middle of
  clarify_asked BOOLEAN NOT NULL DEFAULT FALSE,                   -- one clarifying question per vague issue
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'bot')),
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leads (
  id              SERIAL PRIMARY KEY,
  contact_id      INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  full_name       TEXT NOT NULL,
  email           TEXT NOT NULL,
  phone           TEXT NOT NULL,
  program         TEXT NOT NULL REFERENCES programs(name),
  years_exp       NUMERIC(4,1) NOT NULL CHECK (years_exp >= 0 AND years_exp <= 60),
  occupation      TEXT NOT NULL,
  career_goal     TEXT,
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'enrolled', 'dropped')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (contact_id, program)              -- one lead per contact per program
);

-- Ticket IDs are 8-digit numbers starting with 100 (e.g. 10007919), not 1, 2, 3: easy
-- to read out on a call, and they don't reveal how many tickets exist. They come from a
-- counter scrambled by a multiplicative permutation (counter x 7919 mod 100000; 7919 is
-- prime and coprime to 100000), so they look random yet can never collide and need no
-- retry. Capacity: 100,000 tickets, after which the primary key rejects a repeat.
CREATE SEQUENCE IF NOT EXISTS ticket_no_seq;
CREATE OR REPLACE FUNCTION next_ticket_id() RETURNS integer LANGUAGE sql AS $$
  SELECT (10000000 + (nextval('ticket_no_seq') * 7919) % 100000)::integer
$$;

CREATE TABLE IF NOT EXISTS tickets (
  id              INTEGER PRIMARY KEY DEFAULT next_ticket_id(),
  contact_id      INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CONSTRAINT tickets_category_check
                  CHECK (category IN ('Login', 'Access', 'Payment', 'Recording', 'Enrollment', 'Other')),
  summary         TEXT NOT NULL,
  details         TEXT NOT NULL,            -- learner's own words, appended on every update
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One open ticket per issue (category) per conversation, enforced by the database.
CREATE UNIQUE INDEX IF NOT EXISTS uq_open_ticket_per_issue
  ON tickets (conversation_id, category)
  WHERE status IN ('open', 'in_progress');

-- One row per bot turn: what the LLM understood, what the code decided, and why.
CREATE TABLE IF NOT EXISTS bot_decisions (
  id               SERIAL PRIMARY KEY,
  request_id       TEXT,
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_message_id  INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  bot_message_id   INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  intent           TEXT,
  extracted        JSONB,
  state_before     JSONB,
  action           TEXT NOT NULL,
  action_reason    TEXT,
  reply_source     TEXT,
  missing_fields   JSONB,
  invalid_fields   JSONB,
  lead_id          INTEGER,
  ticket_id        INTEGER,
  model            TEXT,
  llm_prompt       TEXT,
  llm_raw_response TEXT,
  llm_latency_ms   INTEGER,
  llm_attempts     INTEGER,
  prompt_tokens    INTEGER,
  output_tokens    INTEGER,
  total_latency_ms INTEGER,
  error            TEXT,
  retrieval        JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Columns added after the first version: brings an existing database up to date.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS career_goal TEXT;
ALTER TABLE leads    ADD COLUMN IF NOT EXISTS career_goal TEXT;
ALTER TABLE bot_decisions ADD COLUMN IF NOT EXISTS retrieval JSONB;  -- program Q&A trace: tiers, checks, LLM calls
-- LLM usage for the whole turn (understanding + any program-answer calls), and its
-- cost in USD computed with lib/bot/pricing.ts at the time (NULL = model price unknown).
ALTER TABLE bot_decisions ADD COLUMN IF NOT EXISTS llm_calls           INTEGER;
ALTER TABLE bot_decisions ADD COLUMN IF NOT EXISTS total_prompt_tokens INTEGER;
ALTER TABLE bot_decisions ADD COLUMN IF NOT EXISTS total_output_tokens INTEGER;
ALTER TABLE bot_decisions ADD COLUMN IF NOT EXISTS cost_usd            NUMERIC(12, 6);
-- Backfill turns logged before usage was tracked (all ran on the free tier, so $0).
UPDATE bot_decisions d SET
  llm_calls = 1 + COALESCE(jsonb_array_length(d.retrieval->'steps'), 0),
  total_prompt_tokens = COALESCE(d.prompt_tokens, 0)
    + COALESCE((SELECT SUM((s->>'prompt_tokens')::int) FROM jsonb_array_elements(d.retrieval->'steps') s), 0),
  total_output_tokens = COALESCE(d.output_tokens, 0)
    + COALESCE((SELECT SUM((s->>'output_tokens')::int) FROM jsonb_array_elements(d.retrieval->'steps') s), 0),
  cost_usd = 0
WHERE d.llm_calls IS NULL AND d.model IS NOT NULL;
-- Program columns used to be fixed CHECK lists; they now reference the programs table
-- (the foreign keys are added in programs.sql, once the rows exist).
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_enrolled_program_check;
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_interested_program_check;
ALTER TABLE leads    DROP CONSTRAINT IF EXISTS leads_program_check;
-- Ticket categories Access and Enrollment were added after the first version.
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_category_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_category_check
  CHECK (category IN ('Login', 'Access', 'Payment', 'Recording', 'Enrollment', 'Other'));
-- Tickets used to be numbered 1, 2, 3 (SERIAL): switch to 8-digit ids and renumber old
-- ones, keeping the decision log pointing at the right ticket.
ALTER TABLE tickets ALTER COLUMN id SET DEFAULT next_ticket_id();
DO $$
DECLARE r RECORD; new_id INTEGER;
BEGIN
  FOR r IN SELECT id FROM tickets WHERE id < 10000000 ORDER BY id LOOP
    new_id := next_ticket_id();
    UPDATE tickets SET id = new_id WHERE id = r.id;
    UPDATE bot_decisions SET ticket_id = new_id WHERE ticket_id = r.id;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_contact ON conversations(contact_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_leads_contact         ON leads(contact_id);
CREATE INDEX IF NOT EXISTS idx_tickets_conversation  ON tickets(conversation_id);
CREATE INDEX IF NOT EXISTS idx_decisions_conversation ON bot_decisions(conversation_id, created_at);
