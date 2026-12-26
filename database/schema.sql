-- QueueEase PostgreSQL Schema
-- Works on PostgreSQL 12+ (no extra extensions required).

CREATE TABLE IF NOT EXISTS services (
  id SERIAL PRIMARY KEY,
  code VARCHAR(10) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  avg_service_minutes INTEGER NOT NULL DEFAULT 5
    CHECK (avg_service_minutes > 0 AND avg_service_minutes <= 120),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'staff'
    CHECK (role IN ('staff', 'admin')),
  service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Holds the latest issued token number per service per day.
-- Updating this row inside a transaction locks it so two concurrent
-- requests can NEVER receive the same token number.
CREATE TABLE IF NOT EXISTS daily_counters (
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  queue_date DATE NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  PRIMARY KEY (service_id, queue_date)
);

CREATE TABLE IF NOT EXISTS tokens (
  id BIGSERIAL PRIMARY KEY,
  public_id UUID NOT NULL UNIQUE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  queue_date DATE NOT NULL,
  token_number INTEGER NOT NULL CHECK (token_number > 0),
  display_code VARCHAR(30) NOT NULL,
  visitor_name VARCHAR(80) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'serving', 'skipped', 'completed', 'cancelled')),
  served_by INTEGER REFERENCES staff_users(id) ON DELETE SET NULL,
  recall_count INTEGER NOT NULL DEFAULT 0 CHECK (recall_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  called_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  -- Second database-level safeguard against duplicate numbers on the same day.
  CONSTRAINT uq_tokens_service_date_number UNIQUE (service_id, queue_date, token_number),
  CONSTRAINT uq_tokens_service_date_code UNIQUE (service_id, queue_date, display_code)
);

CREATE INDEX IF NOT EXISTS idx_tokens_service_date_status
  ON tokens (service_id, queue_date, status, token_number);

CREATE INDEX IF NOT EXISTS idx_tokens_queue_date
  ON tokens (queue_date);

CREATE INDEX IF NOT EXISTS idx_tokens_created_at
  ON tokens (created_at);
