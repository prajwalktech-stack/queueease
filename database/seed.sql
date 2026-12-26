-- QueueEase Sample Data
-- Safe to re-run: all inserts use ON CONFLICT DO NOTHING.
-- Note: Staff login accounts with bcrypt-hashed passwords are created by
--       backend/scripts/initDb.js (run `npm run db:init` inside backend/).

INSERT INTO services (code, name, description, avg_service_minutes)
VALUES
  ('GEN', 'General Clinic', 'Routine consultations and check-ups', 6),
  ('DEN', 'Dental Desk', 'Dental examinations and follow-ups', 10),
  ('REG', 'Registrar Office', 'Transcripts, ID cards, and enrollment forms', 5),
  ('ACC', 'Accounts Office', 'Fee payments, receipts, and scholarships', 4)
ON CONFLICT (code) DO NOTHING;

-- Seed sample tokens across the last 2 days and today so Reports,
-- Display Screen, and Staff Dashboard have realistic data right away.
WITH svc AS (
  SELECT id, code FROM services
),
sample_rows AS (
  SELECT
    v.public_id::uuid AS public_id,
    s.id AS service_id,
    (CURRENT_DATE + v.day_offset)::date AS queue_date,
    v.token_number,
    s.code || '-' || LPAD(v.token_number::text, 3, '0') AS display_code,
    v.visitor_name,
    v.status,
    (CURRENT_DATE + v.day_offset + make_interval(hours => v.created_hour, mins => v.created_min))::timestamptz AS created_at,
    CASE
      WHEN v.called_offset_min IS NOT NULL
      THEN (CURRENT_DATE + v.day_offset + make_interval(hours => v.created_hour, mins => v.created_min + v.called_offset_min))::timestamptz
      ELSE NULL
    END AS called_at,
    CASE
      WHEN v.completed_offset_min IS NOT NULL
      THEN (CURRENT_DATE + v.day_offset + make_interval(hours => v.created_hour, mins => v.created_min + v.completed_offset_min))::timestamptz
      ELSE NULL
    END AS completed_at
  FROM (
    VALUES
      -- Two days ago
      ('11111111-1111-4111-8111-000000000001', 'GEN', -2, 1, 'Aarav Mehta',    'completed', 9,  10, 6,  13),
      ('11111111-1111-4111-8111-000000000002', 'GEN', -2, 2, 'Priya Nair',     'completed', 9,  15, 9,  17),
      ('11111111-1111-4111-8111-000000000003', 'GEN', -2, 3, 'Rohan Verma',    'completed', 10, 5,  11, 19),
      ('11111111-1111-4111-8111-000000000004', 'GEN', -2, 4, 'Sneha Iyer',     'skipped',   10, 20, 12, NULL),
      ('11111111-1111-4111-8111-000000000005', 'REG', -2, 1, 'Karthik Rao',    'completed', 11, 0,  5,  10),
      ('11111111-1111-4111-8111-000000000006', 'REG', -2, 2, 'Meera Joshi',    'completed', 11, 10, 8,  14),
      ('11111111-1111-4111-8111-000000000007', 'ACC', -2, 1, 'Vikram Singh',   'completed', 14, 0,  4,  9),
      -- Yesterday
      ('11111111-1111-4111-8111-000000000008', 'GEN', -1, 1, 'Ananya Sharma',  'completed', 9,  30, 5,  12),
      ('11111111-1111-4111-8111-000000000009', 'GEN', -1, 2, 'Dev Patel',      'completed', 10, 0,  10, 17),
      ('11111111-1111-4111-8111-000000000010', 'GEN', -1, 3, 'Ishita Das',     'completed', 10, 12, 14, 21),
      ('11111111-1111-4111-8111-000000000011', 'DEN', -1, 1, 'Arjun Kulkarni', 'completed', 10, 30, 8,  19),
      ('11111111-1111-4111-8111-000000000012', 'DEN', -1, 2, 'Kavya Menon',    'completed', 11, 0,  12, 22),
      ('11111111-1111-4111-8111-000000000013', 'REG', -1, 1, 'Nikhil Gupta',   'completed', 11, 15, 6,  11),
      ('11111111-1111-4111-8111-000000000014', 'ACC', -1, 1, 'Divya Reddy',    'completed', 15, 0,  7,  12),
      ('11111111-1111-4111-8111-000000000015', 'ACC', -1, 2, 'Rahul Bansal',   'cancelled', 15, 20, NULL, NULL),
      -- Today (live queue)
      ('11111111-1111-4111-8111-000000000016', 'GEN',  0, 1, 'Neha Kapoor',    'completed', 9,  0,  4,  10),
      ('11111111-1111-4111-8111-000000000017', 'GEN',  0, 2, 'Siddharth Jain', 'serving',   9,  10, 6,  NULL),
      ('11111111-1111-4111-8111-000000000018', 'GEN',  0, 3, 'Pooja Bhat',     'waiting',   9,  18, NULL, NULL),
      ('11111111-1111-4111-8111-000000000019', 'GEN',  0, 4, 'Amit Malhotra',  'waiting',   9,  24, NULL, NULL),
      ('11111111-1111-4111-8111-000000000020', 'REG',  0, 1, 'Tanvi Deshmukh', 'serving',   9,  15, 3,  NULL),
      ('11111111-1111-4111-8111-000000000021', 'REG',  0, 2, 'Manish Tiwari',  'waiting',   9,  22, NULL, NULL),
      ('11111111-1111-4111-8111-000000000022', 'ACC',  0, 1, 'Ritu Choudhary', 'waiting',   9,  30, NULL, NULL)
  ) AS v(
    public_id,
    service_code,
    day_offset,
    token_number,
    visitor_name,
    status,
    created_hour,
    created_min,
    called_offset_min,
    completed_offset_min
  )
  JOIN svc s ON s.code = v.service_code
)
INSERT INTO tokens (
  public_id,
  service_id,
  queue_date,
  token_number,
  display_code,
  visitor_name,
  status,
  created_at,
  called_at,
  completed_at
)
SELECT
  public_id,
  service_id,
  queue_date,
  token_number,
  display_code,
  visitor_name,
  status,
  created_at,
  called_at,
  completed_at
FROM sample_rows
ON CONFLICT (public_id) DO NOTHING;

-- Keep daily_counters aligned with the seeded tokens so the next token
-- issued today continues cleanly (e.g., GEN-005, REG-003, ACC-002).
INSERT INTO daily_counters (service_id, queue_date, last_number)
SELECT service_id, queue_date, MAX(token_number)
FROM tokens
GROUP BY service_id, queue_date
ON CONFLICT (service_id, queue_date)
DO UPDATE SET last_number = GREATEST(daily_counters.last_number, EXCLUDED.last_number);
