-- 001_init: schema completo do MVP (ARCHITECTURE.md › Modelo de dados).
-- Criado em F01; F02–F06 usam estas tabelas sem precisar de novas migrations.

CREATE TABLE users (
  id            text PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('participant', 'organizer')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id            text PRIMARY KEY,
  organizer_id  text NOT NULL REFERENCES users(id),
  name          text NOT NULL,
  venue         text NOT NULL,
  starts_at     timestamptz NOT NULL,
  capacity      integer NOT NULL CHECK (capacity >= 1),
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz,
  cancelled_at  timestamptz
);
CREATE INDEX events_organizer_idx ON events (organizer_id);
CREATE INDEX events_status_starts_idx ON events (status, starts_at);

CREATE TABLE tickets (
  id             text PRIMARY KEY,
  event_id       text NOT NULL REFERENCES events(id),
  user_id        text REFERENCES users(id),
  buyer_email    text NOT NULL,
  code           text NOT NULL UNIQUE,
  status         text NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents    integer NOT NULL,
  channel        text NOT NULL CHECK (channel IN ('web', 'partner')),
  card_last4     text,
  checked_in_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_idx ON tickets (user_id);

CREATE TABLE payment_attempts (
  id            bigserial PRIMARY KEY,
  ticket_id     text NOT NULL UNIQUE REFERENCES tickets(id),
  outcome       text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  due_at        timestamptz NOT NULL,
  processed_at  timestamptz
);
CREATE INDEX payment_attempts_due_idx ON payment_attempts (due_at) WHERE processed_at IS NULL;

-- Tabela do connect-pg-simple (node_modules/connect-pg-simple/table.sql).
CREATE TABLE "session" (
  "sid"    varchar NOT NULL COLLATE "default",
  "sess"   json NOT NULL,
  "expire" timestamp(6) NOT NULL,
  CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX "IDX_session_expire" ON "session" ("expire");
