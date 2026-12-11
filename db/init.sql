-- Smart Queue API schema
DO $$ BEGIN
  CREATE TYPE customer_status AS ENUM ('Waiting', 'Serving', 'Completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS customers (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100)    NOT NULL,
  status      customer_status NOT NULL DEFAULT 'Waiting',
  created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  served_at   TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

-- Fast lookup of waiting customers in FIFO order
CREATE INDEX IF NOT EXISTS idx_customers_waiting
  ON customers (created_at, id) WHERE status = 'Waiting';
